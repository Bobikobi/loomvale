/**
 * What the night pool sends the graphics card to light its bodies there (pool-body-gl.ts, `hold=bodycard`): one page of bytes a drawing, written here by the processor and sent once,
 * whatever the number of bodies. A body's block holds the numbers the processor's fill reads for it (pool-casters.ts rasterCaster, readyLights, lightBody, bodyTexels): where it stands,
 * its lights in reach, the sheet's column and row under each texel's taps, its outline after the covers when a cover took a texel, and her shade's share when it stands in one. The
 * lights' level and colour tables are written once a drawing, for all the bodies that read them.
 *
 * Every number goes bit for bit: a float as its four bytes, a whole number as its four bytes, one texel of the page each (the card reads them back with `uintBitsToFloat`), so the card
 * works with the values the processor holds and rounds nothing on the way. A page written on a machine whose bytes run the other way would be read wrong: `littleEndian` says which, and
 * the pool keeps the processor's road there.
 *
 * The page has a fixed size and is never made again: a body that does not fit in what is left of it, or in the shared targets' cells, is not written (`add` gives undefined) and the pool
 * fills it on the processor in that drawing.
 */
import { CASTER_LIGHT, bodyHigh, bodyMean } from './light';
import type { CasterRaster, CasterView, ReadyLight, SheetMaps } from './pool-casters';
import { glowTexel } from './pool-casters';

/** The page's side in texels (four bytes each): 4 MB, of which a drawing sends the rows it wrote. */
export const PAGE_W = 1024;
export const PAGE_H = 1024;
/** The shared target of the first pass: a body's cell is its width by its height (each texel's top and share, sixteen bits each, `P1_STEPS` steps to 1); twice as wide for a piece in parts, whose odd columns say which part the texel is. */
export const P1_W = 2048;
export const P1_H = 1024;
/** The shared target of the row sums: a body's cell is two columns a part by its height. */
export const S1_W = 256;
export const S1_H = 2048;
/** The bodies a drawing can light on the card, and the parts a piece may stand in: the sums' last target is one row a body, two texels a part. */
export const MAX_BODIES = 256;
export const MAX_PARTS = 16;
/** The lights in reach of one body the card reads (as gpu-body-light.ts). */
export const MAX_LIGHTS = 32;
/** The texels of a body's head and of one light in it. */
export const HEAD = 40;
export const LIGHT = 24;
/** Where the taps of a texel lie in it (pool-casters.ts rasterCaster). */
const TAP_AT = [0.15, 0.5, 0.85] as const;

/** The head's texels, from the block's first. */
export const H = {
  x: 0, y: 1, w: 2, h: 3, foot: 4, flags: 5, aw: 6, ah: 7, nw: 8, nh: 9, lights: 10, allLights: 11, base: 12, high: 15, mean: 16, tint: 17, burn: 20, poolBase: 21, glow: 24,
  tablesAt: 27, maskAt: 28, keepAt: 29, partsAt: 30, parts: 31, p1x: 32, p1y: 33, s1x: 34, s1y: 35, index: 36, lightsAt: 37,
} as const;
/** A light's texels, from its first. */
export const L = {
  x: 0, y: 1, gx: 2, gy: 3, gh: 4, dc: 5, mean: 6, tableLen: 7, own: 8, fy: 9, baseLen: 10, top: 11, half: 12, mid: 14, midx: 15, sx: 16, tableAt: 17, baseAt: 18, lutAt: 19, of: 20,
} as const;
/** The head's flags. `window`: one of its lights is a lit window of its own. */
export const F = { lying: 1, flip: 2, full: 4, colours: 8, flags: 16, parts: 32, rim: 64, glass: 128, keep: 256, mask: 512, window: 1024 } as const;
/** The first pass keeps a texel's top and share in sixteen bits each: the most it holds (a level is at most 1, a share at most CASTER_LIGHT.built.high of it) and its steps to 1. */
export const P1_MOST = 4;
export const P1_STEPS = 65535 / P1_MOST;

/** True where a typed array's bytes run low byte first, as the card reads the page. */
export const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/** What a body adds to the plain fill (as gpu-body-light.ts BodyMore). */
export interface BodyMore {
  rim: boolean;
  glass?: { tint: readonly number[]; burn: number };
  poolBase: readonly number[];
  flameBase?: readonly number[];
  keep?: Float32Array;
  twin?: number;
  built?: boolean;
}

/** One body to light: as GpuBodyLight.light takes it. `covered` when a cover took a texel of `r.mask`, which is then sent. */
export interface BodyAsk {
  v: CasterView;
  maps: SheetMaps;
  r: CasterRaster;
  ready: readonly ReadyLight[];
  luts: readonly Uint8Array[];
  base: readonly number[];
  passes: number;
  art: number;
  landOx: number;
  landOy: number;
  covered: boolean;
  more: BodyMore;
}

/** Where a written body lies: its block's first texel in the page, its place among the drawing's bodies and its cells in the shared targets. */
export interface BodyAt {
  at: number;
  index: number;
  p1: readonly [number, number];
  s1: readonly [number, number];
  parts: number;
}

/** Cells laid in rows along a fixed rectangle, emptied every drawing. */
export class Shelf {
  private x = 0;
  private y = 0;
  private high = 0;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {}

  reset(): void {
    this.x = this.y = this.high = 0;
  }

  /** The corner of a free cell of `w` x `h`, or undefined when none is left. */
  take(w: number, h: number): [number, number] | undefined {
    if (w > this.w || h > this.h) return undefined;
    if (this.x + w > this.w) {
      if (this.y + this.high + h > this.h) return undefined;
      this.y += this.high;
      this.x = this.high = 0;
    } else if (this.y + h > this.h) return undefined;
    const at: [number, number] = [this.x, this.y];
    this.x += w;
    if (h > this.high) this.high = h;
    return at;
  }

  /** As it stood before the last `take`s: a body that did not fit elsewhere gives its cell back. */
  mark(): readonly [number, number, number] {
    return [this.x, this.y, this.high];
  }

  back(m: readonly [number, number, number]): void {
    [this.x, this.y, this.high] = m;
  }
}

/** The page of one drawing. */
export class BodyPage {
  readonly bytes = new Uint8Array(PAGE_W * PAGE_H * 4);
  private readonly i32 = new Int32Array(this.bytes.buffer);
  private readonly f32 = new Float32Array(this.bytes.buffer);
  /** the next free texel: row 0 names each body's block */
  private next = PAGE_W;
  /** the bodies written */
  count = 0;
  private readonly p1 = new Shelf(P1_W, P1_H);
  private readonly s1 = new Shelf(S1_W, S1_H);
  /** the tables written in this drawing, by the array they came from */
  private readonly tables = new Map<Float32Array | Uint8Array, number>();

  /** A new drawing: nothing of the last one is read again. */
  begin(): void {
    this.next = PAGE_W;
    this.count = 0;
    this.p1.reset();
    this.s1.reset();
    this.tables.clear();
  }

  /** The rows a drawing must send. */
  rows(): number {
    return Math.ceil(this.next / PAGE_W);
  }

  private level(t: Float32Array): number {
    let at = this.tables.get(t);
    if (at === undefined) {
      at = this.next;
      this.f32.set(t, at);
      this.next += t.length;
      this.tables.set(t, at);
    }
    return at;
  }

  /** A colour table (three bytes a step) as a texel a step. */
  private colour(t: Uint8Array): number {
    let at = this.tables.get(t);
    if (at === undefined) {
      at = this.next;
      const n = t.length / 3;
      const b = this.bytes;
      for (let i = 0, o = at * 4; i < n; i++, o += 4) {
        b[o] = t[i * 3]!;
        b[o + 1] = t[i * 3 + 1]!;
        b[o + 2] = t[i * 3 + 2]!;
        b[o + 3] = 255;
      }
      this.next += n;
      this.tables.set(t, at);
    }
    return at;
  }

  /** Writes a body. undefined, and nothing written, when it does not fit the page, a target's cell or the card's counts: the processor fills it. */
  add(a: BodyAsk): BodyAt | undefined {
    const { r, v, maps, more } = a;
    const { w, h } = r;
    const all = a.ready.length;
    const lit: number[] = [];
    for (let k = 0; k < all; k++) if (!a.ready[k]!.out) lit.push(k);
    const n = lit.length;
    const nb = r.bodies?.length ?? 1;
    if (this.count >= MAX_BODIES || n > MAX_LIGHTS || nb > MAX_PARTS) return undefined;
    const keep = more.keep;
    // the most it can take: its own block, and every table as if none were written yet
    let need = HEAD + n * LIGHT + (r.bodies ? (n + 1) * nb * 2 : 0) + 3 * (w + h) + (a.covered ? Math.ceil((w * h) / 4) : 0) + (keep ? w * h * all : 0);
    for (const k of lit) {
      const l = a.ready[k]!;
      need += l.table.length + (l.base?.length ?? 0) + a.luts[k]!.length / 3;
    }
    if (this.next + need > PAGE_W * PAGE_H) return undefined;
    const m1 = this.p1.mark();
    const p1 = this.p1.take(r.bodies ? w * 2 : w, h);
    if (!p1) return undefined;
    const s1 = this.s1.take(nb * 2, h);
    if (!s1) {
      this.p1.back(m1);
      return undefined;
    }
    const { i32, f32 } = this;
    const at = this.next;
    const lightsAt = at + HEAD;
    let o = lightsAt + n * LIGHT;
    const partsAt = r.bodies ? o : -1;
    if (r.bodies) o += (n + 1) * nb * 2;
    const tablesAt = o;
    o += 3 * (w + h);
    const maskAt = a.covered ? o : -1;
    if (a.covered) o += Math.ceil((w * h) / 4);
    const keepAt = keep ? o : -1;
    if (keep) o += w * h * all;
    this.next = o;
    i32[this.count] = at;
    i32[at + H.x] = r.x;
    i32[at + H.y] = r.y;
    i32[at + H.w] = w;
    i32[at + H.h] = h;
    i32[at + H.foot] = r.foot;
    const lampLit = more.glass !== undefined;
    i32[at + H.flags] =
      (r.lying ? F.lying : 0) | (v.flipX ? F.flip : 0) | (maps.full ? F.full : 0) | (maps.colours ? F.colours : 0) | (maps.glow || maps.glass ? F.flags : 0) | (r.bodies ? F.parts : 0) |
      (more.rim ? F.rim : 0) | (lampLit ? F.glass : 0) | (keep ? F.keep : 0) | (a.covered ? F.mask : 0) | (lit.some((k) => a.ready[k]!.own && a.ready[k]!.base) ? F.window : 0);
    i32[at + H.aw] = maps.aw;
    i32[at + H.ah] = maps.ah;
    i32[at + H.nw] = maps.nw;
    i32[at + H.nh] = maps.nh;
    i32[at + H.lights] = n;
    i32[at + H.allLights] = all;
    for (let c = 0; c < 3; c++) {
      f32[at + H.base + c] = a.base[c]!;
      f32[at + H.tint + c] = more.glass?.tint[c] ?? 0;
      f32[at + H.poolBase + c] = more.poolBase[c]!;
    }
    f32[at + H.high] = bodyHigh(more.built);
    f32[at + H.mean] = bodyMean(more.twin ?? 1, more.built);
    f32[at + H.burn] = more.glass?.burn ?? 0;
    const gt = glowTexel(more.flameBase ?? more.poolBase, a.passes);
    f32[at + H.glow] = gt & 0xff;
    f32[at + H.glow + 1] = (gt >>> 8) & 0xff;
    f32[at + H.glow + 2] = (gt >>> 16) & 0xff;
    i32[at + H.tablesAt] = tablesAt;
    i32[at + H.maskAt] = maskAt;
    i32[at + H.keepAt] = keepAt;
    i32[at + H.partsAt] = partsAt;
    i32[at + H.parts] = nb;
    i32[at + H.p1x] = p1[0];
    i32[at + H.p1y] = p1[1];
    i32[at + H.s1x] = s1[0];
    i32[at + H.s1y] = s1[1];
    i32[at + H.index] = this.count;
    i32[at + H.lightsAt] = lightsAt;
    // the sheet's column and row under each texel's taps (rasterCaster's tables, worked out the same way)
    for (let t = 0; t < 3; t++) {
      for (let i = 0; i < w; i++) {
        let fu = (a.landOx + (r.x + i + TAP_AT[t]!) / a.art - v.bx) / v.bw;
        if (v.flipX) fu = 1 - fu;
        const px = Math.floor(v.cutX + fu * v.cutW);
        i32[tablesAt + t * w + i] = fu < 0 || fu >= 1 || px < 0 || px >= maps.aw ? -1 : px;
      }
      for (let j = 0; j < h; j++) {
        const fv = (a.landOy + (r.y + j + TAP_AT[t]!) / a.art - v.by) / v.bh;
        const py = Math.floor(v.cutY + fv * v.cutH);
        i32[tablesAt + 3 * w + t * h + j] = fv < 0 || fv >= 1 || py < 0 || py >= maps.ah ? -1 : py;
      }
    }
    if (a.covered) {
      const bytes = w * h;
      this.bytes.set(r.mask.subarray(0, bytes), maskAt * 4);
      // the last texel's spare bytes are the last drawing's
      this.bytes.fill(0, maskAt * 4 + bytes, (maskAt + Math.ceil(bytes / 4)) * 4);
    }
    if (keep) f32.set(keep.subarray(0, w * h * all), keepAt);
    lit.forEach((k, q) => {
      const l = a.ready[k]!;
      const la = lightsAt + q * LIGHT;
      f32[la + L.x] = l.x;
      f32[la + L.y] = l.y;
      f32[la + L.gx] = l.gx;
      f32[la + L.gy] = l.gy;
      f32[la + L.gh] = l.gh;
      f32[la + L.dc] = l.dc;
      f32[la + L.mean] = l.mean;
      i32[la + L.tableLen] = l.table.length;
      i32[la + L.own] = l.own ? (l.base ? 2 : 1) : 0;
      f32[la + L.fy] = l.fy ?? 0;
      i32[la + L.baseLen] = l.base?.length ?? 0;
      f32[la + L.top] = l.top ?? 0;
      f32[la + L.half] = l.half?.[0] ?? 0;
      f32[la + L.half + 1] = l.half?.[1] ?? 0;
      f32[la + L.mid] = l.mid ?? 0;
      f32[la + L.midx] = l.midx ?? 0;
      f32[la + L.sx] = l.sx ?? 1;
      i32[la + L.tableAt] = this.level(l.table);
      i32[la + L.baseAt] = l.base ? this.level(l.base) : -1;
      i32[la + L.lutAt] = this.colour(a.luts[k]!);
      i32[la + L.of] = k;
      if (r.bodies)
        l.parts!.forEach((p, b) => {
          f32[partsAt + (q * nb + b) * 2] = p.dc;
          f32[partsAt + (q * nb + b) * 2 + 1] = p.mean;
        });
    });
    r.bodies?.forEach((b, k) => {
      i32[partsAt + (n * nb + k) * 2] = b.i0;
      i32[partsAt + (n * nb + k) * 2 + 1] = b.i1;
    });
    return { at, index: this.count++, p1, s1, parts: nb };
  }
}

/** The constants of the rule the card's programs are written with (light.ts CASTER_LIGHT), beside the page's own. */
export const RULE = { relief: CASTER_LIGHT.relief, gain: CASTER_LIGHT.gain, low: CASTER_LIGHT.low, foLow: CASTER_LIGHT.foLow, foHigh: CASTER_LIGHT.foHigh } as const;
