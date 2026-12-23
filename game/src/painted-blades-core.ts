/**
 * The valley's blades, the pure part (no Phaser): the world-fixed field, the lean frames and the rule that keeps a blade off what stands in it. The look is the owner's pick of 06.12
 * ("grass LIKE", the clip of the rule trial): tall clumps in value-noise patches over the meadow, sparse short tufts beside them, four lean frames by the gust and by the walker, bare feet on
 * a path. The drawings are the liked trial's own blade sheets (docs/art/reuse/painted-grass/sources/, drawn by script in the trial, reused as they were picked), laid in the meadow's own greens
 * and reduced once, offline, by docs/art/reuse/painted-grass/blades.py into `valley-v1.grass.png`. Units are scene px (art px from the picture's corner) unless a name says world.
 */

/** the lean steps either way, and the room the sheared top needs at each side of a blade */
export const LEAN = 2;
export const SHIFT = 4;
/** the field's edge (a patch starts) and core (full density) */
export const NE = 0.51;
export const NC = 0.58;
/** a tall clump's cell and a short tuft's cell, scene px */
export const TALL_CELL = { w: 13, h: 7 } as const;
/**
 * The grass's copies of the shadows' sheets, one a map unit: a copy is read again once the sheets were drawn again, and not more than once a second. Each copy keeps the
 * drawing it came from: with one number for all, the first unit read took it and the others kept an old hour's shadows (dark tufts where nothing stands). A read costs
 * about 12 ms (a unit of 1280 x 896), so the units take turns, a quarter of a second apart, and none stays older than three seconds.
 *
 * Where the sheets are read off the main thread (shade-worker.ts), a copy is read here only when there is none yet (`held`); each newer one is asked for (`due`) and
 * put in when it arrives (`put`).
 */
export class ShadeCopies<T> {
  private readonly of = new Map<string, { data: T; drawn: number; at: number; asked?: boolean }>();
  private again = -1e9;
  get(unit: string, drawn: number, now: number, read: () => T): T {
    const c = this.of.get(unit);
    if (c && (c.drawn === drawn || now - c.at <= 1000 || (now - this.again < 250 && now - c.at <= 3000))) return c.data;
    const data = read();
    this.of.set(unit, { data, drawn, at: now });
    if (c) this.again = now;
    return data;
  }

  /** the copy held, whatever its age, or none: nothing is read */
  peek(unit: string): T | undefined {
    return this.of.get(unit)?.data;
  }

  /** the copy held, whatever its age; read now only when there is none */
  held(unit: string, drawn: number, now: number, read: () => T): T {
    const c = this.of.get(unit);
    if (c) return c.data;
    const data = read();
    this.of.set(unit, { data, drawn, at: now });
    return data;
  }

  /** the unit that has waited longest among those behind the drawing and not asked for in the last second, marked as asked; none, or one still on its way: undefined */
  due(drawn: number, now: number): string | undefined {
    let unit: string | undefined;
    let oldest: { at: number; asked?: boolean } | undefined;
    for (const [u, c] of this.of) {
      // a reply that never came is given up after five seconds
      if (c.asked && now - c.at < 5000) return undefined;
      if (c.drawn === drawn || now - c.at <= 1000 || (oldest && c.at >= oldest.at)) continue;
      unit = u;
      oldest = c;
    }
    if (oldest) {
      oldest.asked = true;
      oldest.at = now;
    }
    return unit;
  }

  /** whether a copy is still on its way */
  waiting(): boolean {
    for (const c of this.of.values()) if (c.asked) return true;
    return false;
  }

  /** a copy that was asked for came in; one dropped meanwhile stays dropped */
  put(unit: string, data: T, drawn: number): void {
    const c = this.of.get(unit);
    if (!c) return;
    c.data = data;
    c.drawn = drawn;
    c.asked = false;
  }

  drop(unit: string): void {
    this.of.delete(unit);
  }
}
/** the hour's shadow strength from which a shaded blade takes the whole shade; under it the shade fades out with the shadows themselves */
const FULL_SHADE_AL = 0.6;
/**
 * How shaded a blade is, 0 to 1: the alpha its foot reads in the shadows' sheet (0 to 255) as a share of the hour's shadow strength `al`, faded out as that strength
 * goes. The sheet keeps the walls' shade at full alpha after dark, when no shadow shows on the ground: without the fade a blade by a wall stood half as bright as
 * its neighbours, a straight-edged dark block in the night's grass.
 */
export function bladeShade(a: number, al: number): number {
  return Math.min(1, a / 255 / Math.max(0.05, al)) * Math.min(1, Math.max(0, al) / FULL_SHADE_AL);
}
export const SHORT_CELL = { w: 24, h: 14 } as const;
/** the share of the short cells that carry a tuft */
export const TUFT_SHARE = 0.45;

export interface BladePiece {
  id: string;
  /** a clump (tall) or the tuft */
  tall: boolean;
  /** the smaller drawing a patch's edge takes */
  edge: boolean;
  sx: number;
  sy: number;
  w: number;
  h: number;
}

export interface BladesData {
  format: 2;
  scene: string;
  sheet: { w: number; h: number };
  pieces: BladePiece[];
  /** flower clumps drawn into the plate's ground, each as [y, rows]: row r holds the first and last px of the clump on scene row y + r, or null (blades.py `keeps`) */
  keep?: [number, ([number, number] | null)[]][];
}

export interface Rgba {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** A clump or a tuft placed in a cell. */
export interface Spec {
  kind: 'T' | 'S';
  /** the cell */
  cx: number;
  cy: number;
  /** the foot, scene px */
  ax: number;
  ay: number;
  tall: boolean;
  /** a clump on the patch's edge: thinned out and drawn smaller */
  edge: boolean;
  /** the drawing: an index into the data's pieces */
  piece: number;
  /** drawn turned round (the drawings are grass, lit from no side) */
  flip: boolean;
  /** a hair of depth to keep two feet on one row apart */
  tie: number;
}

export function hash(a: number, b: number, s: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function vnoise(x: number, y: number, s: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s);
  const b = hash(ix + 1, iy, s);
  const c = hash(ix, iy + 1, s);
  const d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** The field the tall clumps follow: 0 to 1, patches of about 150 x 95 px with finer ones in them. */
/** The liked trial counted from the picture's corner minus 64 (body art px); the field and the cells are laid on that grid so the patches stand where they stood in the liked clip. */
export const ORIGIN = 64;

export function fieldAt(ax: number, ay: number): number {
  return 0.7 * vnoise(ax / 150, ay / 95, 21) + 0.3 * vnoise(ax / 55, ay / 36, 22);
}

/** The pieces a kind draws from: the clumps (by drawing, at their size for a patch's middle or its edge) or the tuft. */
export interface Pools {
  pieces: BladePiece[];
  tall: number[][];
  short: number[];
  /** the widest drawing, art px */
  maxW: number;
}

export function poolsOf(pieces: BladePiece[]): Pools {
  const tall: number[][] = [[], []];
  const short: number[] = [];
  pieces.forEach((p, i) => {
    if (p.tall) tall[p.edge ? 1 : 0]!.push(i);
    else short.push(i);
  });
  return { pieces, tall, short, maxW: Math.max(0, ...pieces.map((p) => p.w)) };
}

/**
 * The cell's clump or tuft, or null: the cell's place (jittered by a hash), whether the field is up there, whether the foot stands on the meadow, which drawing and whether it is turned round.
 * `meadow` is the land's own mask read at scene px; a cell it does not name gets nothing.
 */
export function cellSpec(pools: Pools, kind: 'T' | 'S', cx: number, cy: number, meadow: (x: number, y: number) => boolean): Spec | null {
  if (kind === 'T') {
    const ax = Math.round(cx * TALL_CELL.w + (cy & 1) * (TALL_CELL.w / 2) + (hash(cx, cy, 5) - 0.5) * 5);
    const ay = Math.round(cy * TALL_CELL.h + (hash(cx, cy, 6) - 0.5) * 3);
    const n = fieldAt(ax, ay);
    if (n < NE) return null;
    const edge = n < NC;
    if (edge && hash(cx, cy, 11) < 0.3) return null;
    if (![-8, 0, 8].every((o) => meadow(ax - ORIGIN + o, ay - ORIGIN - 2))) return null;
    const set = pools.tall[edge ? 1 : 0]!;
    if (!set.length) return null;
    return { kind, cx, cy, ax: ax - ORIGIN, ay: ay - ORIGIN, tall: true, edge, piece: set[Math.floor(hash(cx, cy, 8) * set.length)]!, flip: hash(cx, cy, 10) < 0.5, tie: hash(cx, cy, 9) * 0.001 };
  }
  if (!pools.short.length) return null;
  const ax = Math.round(cx * SHORT_CELL.w + hash(cx, cy, 31) * 12);
  const ay = Math.round(cy * SHORT_CELL.h + hash(cx, cy, 32) * 6);
  const n = fieldAt(ax, ay);
  if (n >= NE - 0.02 || hash(cx, cy, 33) > TUFT_SHARE) return null;
  if (![-4, 4].every((o) => meadow(ax - ORIGIN + o, ay - ORIGIN - 2))) return null;
  return { kind, cx, cy, ax: ax - ORIGIN, ay: ay - ORIGIN, tall: false, edge: false, piece: pools.short[0]!, flip: hash(cx, cy, 34) < 0.5, tie: hash(cx, cy, 35) * 0.001 };
}

/** A piece cut out of the sheet. */
export function pieceRgba(sheet: Rgba, p: BladePiece): Rgba {
  const out = new Uint8ClampedArray(p.w * p.h * 4);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const s = ((p.sy + y) * sheet.w + p.sx + x) * 4;
    const o = (y * p.w + x) * 4;
    out[o] = sheet.data[s]!;
    out[o + 1] = sheet.data[s + 1]!;
    out[o + 2] = sheet.data[s + 2]!;
    out[o + 3] = (sheet.data[s + 3] ?? 0) >= 128 ? 255 : 0;
  }
  return { w: p.w, h: p.h, data: out };
}

/** One lean frame: the top shears sideways by up to `lean` x 2 px, the foot never moves; every frame is drawn on the same box (the clump's width and `SHIFT` at each side). */
export function lean(img: Rgba, k: number): Rgba {
  const W = img.w + 2 * SHIFT;
  const out = new Uint8ClampedArray(W * img.h * 4);
  for (let y = 0; y < img.h; y++) {
    const up = img.h - 1 - y;
    const sh = Math.round(k * 2 * Math.pow(up / Math.max(1, img.h - 1), 1.4));
    for (let x = 0; x < img.w; x++) {
      const s = (y * img.w + x) * 4;
      if (!img.data[s + 3]) continue;
      const o = (y * W + x + SHIFT + sh) * 4;
      out[o] = img.data[s]!;
      out[o + 1] = img.data[s + 1]!;
      out[o + 2] = img.data[s + 2]!;
      out[o + 3] = 255;
    }
  }
  return { w: W, h: img.h, data: out };
}

/** A wind-sheet frame is `<piece>:<lean>`, the lean signed: the name of the same piece's unleaned frame, null for any other frame. */
export function restFrame(name: string): string | null {
  const wind = /^(\d+):-?\d+$/.exec(name);
  return wind ? `${wind[1]}:0` : null;
}

/** A thing that stands in the grass: its foot, the half width of its feet, its height, and whether its foot is on the meadow (a bare foot lets no blade over it). */
export interface Thing {
  ax: number;
  ay: number;
  hw: number;
  h: number;
  on: boolean;
  /** a creature that looks at the player: the art px from the lowest row of its face to its feet, the most the grass may hide of it without covering the muzzle (`faceFloor`) */
  faceH?: number;
  /** the whole drawing's middle and half width (`ax` and `hw` are the feet's): a head and a tail reach past the feet */
  body?: { ax: number; hw: number };
}

/**
 * Whether a thing keeps a blade off: a blade in front of it hides its lower part, and it is let to hide a third of the thing (nothing, on a bare foot); a blade behind it or far to a side
 * is never in the way. `bw` is the blade's half width, `gh` its height.
 */
export function blocks(th: Thing, b: { ax: number; ay: number; bw: number; gh: number }): boolean {
  if (Math.abs(b.ax - th.ax) >= th.hw + b.bw + (th.on ? 0 : 8)) return false;
  const d = b.ay - th.ay;
  if (d < (th.on ? -1 : -4) || d >= b.gh) return false;
  return b.gh - d > (th.on ? th.h / 3 : 0);
}

/** Whether a blade's box meets a flat mark on the ground (middle and half sizes in art px): such a blade is drawn under the mark, so the mark stays whole in grass. */
export function crossesMark(m: { ax: number; ay: number; hw: number; hh: number }, b: { ax: number; ay: number; bw: number; gh: number }): boolean {
  return Math.abs(b.ax - m.ax) < m.hw + b.bw && b.ay > m.ay - m.hh && b.ay - b.gh < m.ay + m.hh;
}

/** The share of a placed thing's height, from its foot up, where a blade may overlap it (the owner's rule: grass is ground cover under what is placed, so it only reaches a thing's base). */
export const FOOT_BAND = 0.15;

/** A placed thing's silhouette above its foot band, on the scene px grid (`m` is w x h, 1 where a blade is not drawn). */
export interface Occluder {
  x: number;
  y: number;
  w: number;
  h: number;
  m: Uint8Array;
}

/** An earth heap in the grass: its flat foot gets a log's seat and a log's short threads, but for the picture's columns that stay open (`open`, first and last: the den's mouth and
 * the stones before it). In `tufts`, columns inside the open part, one short blade each stands on the row `at`: beside the two stones and between them, so their faces show and their foot is in grass. */
interface Heap {
  open: readonly [number, number];
  tufts: readonly number[];
  /** the picture's row under the stones */
  at: number;
}
const HEAPS = new Map<string, Heap>([['core/base-kit:props/wolf_den', { open: [13, 51], tufts: [32, 38, 40, 49, 51], at: 47 }]]);
/** A heap's foot by its sprite's key, the kit's own or the recoloured copy a painted land draws (`bark0:`, painted-bark.ts); undefined for what is no heap. */
export const heapOpen = (key: string): Heap | undefined => HEAPS.get(key.replace(/^(?:bark\d+:)+/, ''));

/**
 * The foot of an earth heap, one entry per scene px column as a lying log's: the column, the row under its lowest drawn px, the rows drawn in it. `open` are the picture's columns, first and last,
 * that stay bare (a burrow's mouth): their row is Infinity, so no log's thread seeds there and none of the field's stands before them; the third number is then the row of a set short blade (`tufts`), 0 where there is none. The box is the drawing's place in scene px.
 */
export function heapFeet(m: { w: number; h: number; d: ArrayLike<number> }, box: { x: number; y: number; w: number; h: number }, { open, tufts, at }: Heap, flip = false): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let x = Math.ceil(box.x - 0.5); x + 0.5 < box.x + box.w; x++) {
    let u = Math.floor(((x + 0.5 - box.x) / box.w) * m.w);
    if (flip) u = m.w - 1 - u;
    if (u >= open[0] && u <= open[1]) {
      out.push([x, Infinity, tufts.includes(u) ? Math.round(box.y + (at / m.h) * box.h) : 0]);
      continue;
    }
    let low = m.h - 1;
    while (low >= 0 && !m.d[low * m.w + u]) low--;
    if (low < 0) continue;
    let top = 0;
    while (!m.d[top * m.w + u]) top++;
    out.push([x, Math.round(box.y + ((low + 1) / m.h) * box.h), Math.round(((low + 1 - top) / m.h) * box.h)]);
  }
  return out;
}

/** The silhouette above the foot band from a per-px test `solid(i, j)` over a w x h grid at (x, y), or null when nothing is solid. The band is the bottom FOOT_BAND of the rows the silhouette spans, rounded down, or what `band(first and last column of the lowest row, that row, rows spanned)` says (and then only in the columns `bandCol(column, its bottom row)` allows); with `lower` it is, per column, that many rows up from the column's own bottom. */
export function occluderOf(x: number, y: number, w: number, h: number, solid: (i: number, j: number) => boolean, lower?: (i: number, bottom: number, span: number) => number, band?: (left: number, right: number, bottom: number, span: number) => number, bandCol?: (column: number, bottom: number) => boolean): Occluder | null {
  const m = new Uint8Array(w * h);
  let top = -1;
  let bot = -1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!solid(i, j)) continue;
    m[j * w + i] = 1;
    if (top < 0) top = j;
    bot = j;
  }
  if (top < 0) return null;
  if (lower) {
    // a thing lying on the ground (a log): the grass reaches up its own lower edge, column by column, as far as `lower(i, bottom row, rows from the column's top)` says
    for (let i = 0; i < w; i++) {
      let t = -1;
      let b = -1;
      for (let j = 0; j < h; j++) {
        if (!m[j * w + i]) continue;
        if (t < 0) t = j;
        b = j;
      }
      if (t < 0) continue;
      const n = Math.max(0, Math.floor(lower(i, b, b - t + 1)));
      for (let j = b - n + 1; j <= b; j++) m[j * w + i] = 0;
    }
    return { x, y, w, h, m };
  }
  let rows = Math.floor((bot - top + 1) * FOOT_BAND);
  if (band) {
    // the band the grass's own height gives: read at the silhouette's lowest row, which is where the thing stands
    let l = -1;
    let r = -1;
    for (let i = 0; i < w; i++) {
      if (!m[bot * w + i]) continue;
      if (l < 0) l = i;
      r = i;
    }
    const asked = band(l, r, bot, bot - top + 1);
    if (asked < 0) band = undefined; // the caller leaves this one to the flat band
    else rows = Math.floor(asked);
  }
  if (band) {
    // what stands: the band rises from each column's own bottom, and only in columns that reach down into it (the trunk, the foot); a crown that overhangs higher than the band is no ground
    for (let i = 0; i < w; i++) {
      let b = -1;
      for (let j = h - 1; j >= 0; j--) {
        if (m[j * w + i]) {
          b = j;
          break;
        }
      }
      if (b <= bot - rows || (bandCol && !bandCol(i, b))) continue;
      for (let j = b - rows + 1; j <= b; j++) m[j * w + i] = 0;
    }
    return { x, y, w, h, m };
  }
  for (let j = bot - rows + 1; j <= bot; j++) m.fill(0, j * w, (j + 1) * w);
  return { x, y, w, h, m };
}

/** A flower clump of the plate's ground as an occluder: its own silhouette, one px wide at the rim (`[y, rows]`, see BladesData.keep). */
export function keepOut(e: readonly [number, readonly ([number, number] | null)[]]): Occluder | null {
  const [y, rows] = e;
  const xs = rows.filter((r): r is [number, number] => !!r);
  if (!xs.length) return null;
  const x0 = Math.min(...xs.map((r) => r[0]));
  const x1 = Math.max(...xs.map((r) => r[1]));
  return occluderOf(x0, y, x1 - x0 + 1, rows.length, (i, j) => {
    const r = rows[j];
    return !!r && x0 + i >= r[0] && x0 + i <= r[1];
  });
}

/** Whether a rectangle (scene px) meets an occluder's grid. */
export function meets(o: Occluder, x0: number, y0: number, x1: number, y1: number): boolean {
  return x0 < o.x + o.w && x1 > o.x && y0 < o.y + o.h && y1 > o.y;
}

/**
 * A lean frame with the px that fall in an occluder's silhouette cleared, or null when none does. `left` and `top` are the frame's corner in scene px (a blade stands with its foot in the middle of the
 * frame's width), `flip` is a frame drawn turned round.
 */
export function clipFrame(img: Rgba, left: number, top: number, flip: boolean, occs: readonly Occluder[]): Rgba | null {
  let out: Uint8ClampedArray | null = null;
  const x1 = left + img.w;
  const y1 = top + img.h;
  for (const o of occs) {
    if (!meets(o, left, top, x1, y1)) continue;
    for (let ty = 0; ty < img.h; ty++) {
      const oj = Math.floor(top + ty + 0.5 - o.y);
      if (oj < 0 || oj >= o.h) continue;
      for (let tx = 0; tx < img.w; tx++) {
        const s = (ty * img.w + tx) * 4 + 3;
        if (!(out ?? img.data)[s]) continue;
        const oi = Math.floor(left + (flip ? img.w - 1 - tx : tx) + 0.5 - o.x);
        if (oi < 0 || oi >= o.w || !o.m[oj * o.w + oi]) continue;
        out ??= new Uint8ClampedArray(img.data);
        out[s] = 0;
      }
    }
  }
  return out ? { w: img.w, h: img.h, data: out } : null;
}

/**
 * Whether a piece's mean colour (0-255 per channel, over its opaque px) is dead wood: the warm brown the valley's logs and snags are drawn in (hue 24 to 42 degrees, saturation from 0.55, not
 * dark and not pale). The painting's pieces carry a kind ('rock', 'snag'...), and its fallen logs are kind 'rock', so the colour is what tells a log from a stone until the exporter tags it.
 */
export function isWoodColour(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max <= 0 || r !== max) return false;
  const sat = (max - min) / max;
  if (sat < 0.55 || max < 80 || max > 190) return false;
  const hue = 60 * (((g - b) / (max - min)) % 6);
  const h = hue < 0 ? hue + 360 : hue;
  return h >= 24 && h <= 42;
}

/**
 * The most of a creature's body the grass may hide, by kind (share of the body's drawn height, 0 to 1): a hare or a sparrow is small, so tall grass up to the mask's edge would swallow it and its pose
 * (alert, graze) would stop reading; a roe and a wolf are tall enough to stand in it. The walker is not capped (the owner's bar for her is the solid hide of 11 art px in tall grass).
 */
export const HIDE_SHARE = { small: 0.35, bird: 0.4, medium: 0.45, large: 0.5 } as const;

/** The share of a creature kit key's body the grass may hide: bird (sparrow, crow), small (hare), large (roe, wolf, lynx), medium otherwise. */
export function hideShareOf(key: string): number {
  if (isSmallBird(key)) return HIDE_SHARE.bird;
  if (/creatures\/hare/.test(key)) return HIDE_SHARE.small;
  if (/creatures\/(roe|wolf)|lynx/.test(key)) return HIDE_SHARE.large;
  return HIDE_SHARE.medium;
}

/**
 * Whether a creature's hide stops under its face (`faceFloor`, `hideLimit`): the wolf's and the roe's low muzzle must stay above the grass. A sparrow or a crow is a round body on two thin legs
 * whose eye is near its top, and the face rule reads the whole of it as face (a front sparrow: 1 of 9 art px may be hidden), so its feet and lower belly never met the grass and it stood
 * on top of the field (the owner, 16.12). The bird's own share caps it alone.
 */
export function hasFaceLimit(key: string): boolean {
  return !isSmallBird(key);
}

/** A sparrow or a crow (any pose or view of the kit's creatures): the one list the bird tier of the hide, the face cap and the contact line (`?birdcontact`) all read. */
export function isSmallBird(key: string): boolean {
  return /creatures\/(sparrow|crow)(_|$)/.test(key);
}

/** The most of a creature's body the blades may hide, art px: its kind's share of its height, and under its face only where the kind has a face limit (`faceH` is the muzzle's reach down the body). */
export function creatureCapH(key: string, bodyH: number, faceH: number | undefined): number {
  return hideLimit(bodyH, hideShareOf(key), faceH === undefined || !hasFaceLimit(key) ? undefined : faceH);
}

/** How far below the eyes a face may run, as a share of its width at the eyes: a wolf's muzzle is a third of its head, so a neck or a chest is not the face. */
export const FACE_DEPTH = 0.45;
/** A row wider than this many times the face's width at the eyes is the chest, not the chin. */
export const FACE_WIDEN = 1.6;

/**
 * The lowest row of the face of a creature that looks at the player, read from its own frame (`rgba`, `w` x `h`, 4 bytes a pixel) and the kit's eye point (`eyeX`, `eyeY`, frame px): from
 * the eyes down while the drawn run through the eye's column stays opaque, no wider than `FACE_WIDEN` times the width at the eyes and no deeper than `FACE_DEPTH` of it. A front wolf's head
 * hangs low, so its muzzle is the last thing above the paws and a grass edge a few rows high reaches it; the hide stops below this row (`hideLimit`).
 */
export function faceFloor(rgba: ArrayLike<number>, w: number, h: number, eyeX: number, eyeY: number): number {
  const ex = Math.round(eyeX);
  const ey = Math.round(eyeY);
  const opaque = (x: number, y: number): boolean => x >= 0 && x < w && y >= 0 && y < h && (rgba[(y * w + x) * 4 + 3] ?? 0) > 128;
  const run = (y: number): number => {
    if (!opaque(ex, y)) return 0;
    let l = ex;
    let r = ex;
    while (opaque(l - 1, y)) l--;
    while (opaque(r + 1, y)) r++;
    return r - l + 1;
  };
  let eyes = 0;
  for (let d = -1; d <= 1; d++) eyes = Math.max(eyes, run(ey + d));
  if (eyes === 0) return ey;
  const reach = ey + Math.ceil(FACE_DEPTH * eyes);
  let floor = ey;
  for (let y = ey + 1; y <= reach && y < h; y++) {
    const rw = run(y);
    if (rw === 0 || rw > FACE_WIDEN * eyes) break;
    floor = y;
  }
  return floor;
}

/** The most of a creature the grass may hide, art px: its kind's share of the body, and where the face is low, no more than lies under the face (`faceH`, with a pixel left for the blades' tips). */
export function hideLimit(bodyH: number, share: number, faceH: number | undefined): number {
  const byShare = bodyH * share;
  return faceH === undefined ? byShare : Math.min(byShare, Math.max(0, faceH));
}

/** The row (land art y) the mask's edge may not go above: the foot row less `share` of the body's height. A tip above it is brought down to it. */
export function capTip(tip: number, footY: number, bodyH: number, share: number): number {
  return Math.max(tip, footY - bodyH * share);
}

/**
 * The grass that hides a body's foot is the meadow's own: a fine grid of slots fixed in the world, each seeded by its cell and never by the body (owner 08.12: a skirt of blades that travelled
 * with the body read as grass walking with it). Nothing is drawn for a slot; the body is cut along the tips of the slots in a band from `behind` art px behind its feet to `depth` in front of
 * them, so a moving body passes behind grass that stands still. A slot's height grows and shrinks over `fade` px at the band's two ends, so a body walking up or down never gains or loses a whole
 * blade at once; `lift` px are added to a drawing's height. `spread` columns each way close the gaps between its strands; `reach` is how far past the feet's width the cut is worked out.
 */
export const FOOT = { w: 6, h: 2, behind: 4, depth: 12, fade: 6, lift: 2, spread: 2, reach: 15 } as const;

/** The slot of a world cell: its foot, drawing and turn depend on the cell alone. */
export function footSlot(pools: Pools, cx: number, cy: number): Spec {
  const ax = cx * FOOT.w + (cy & 1) * (FOOT.w / 2) + (hash(cx, cy, 84) - 0.5) * 2;
  const ay = cy * FOOT.h + Math.floor(hash(cx, cy, 85) * FOOT.h);
  const n = fieldAt(ax + ORIGIN, ay + ORIGIN);
  const tall = n >= NE && pools.tall[n < NC ? 1 : 0]!.length > 0;
  const edge = tall && n < NC;
  const set = tall ? pools.tall[edge ? 1 : 0]! : pools.short;
  return { kind: 'T', cx, cy, ax, ay, tall, edge, piece: set[Math.floor(hash(cx, cy, 81) * set.length)]!, flip: hash(cx, cy, 82) < 0.5, tie: hash(cx, cy, 83) * 0.001 };
}

/** the slots already worked out, per land's drawings: a slot never changes, so a frame only looks it up */
const slotsMade = new WeakMap<Pools, Map<number, Spec>>();

function slotAt(pools: Pools, cx: number, cy: number): Spec {
  let made = slotsMade.get(pools);
  if (!made) slotsMade.set(pools, (made = new Map()));
  const key = cy * 65536 + cx;
  let s = made.get(key);
  if (!s) {
    if (made.size > 20_000) made.clear();
    made.set(key, (s = footSlot(pools, cx, cy)));
  }
  return s;
}

/** A drawing's topmost opaque row in each of its columns, -1 where the column is empty. */
export function pieceTops(sheet: Rgba, p: BladePiece): Int16Array {
  const d = pieceRgba(sheet, p).data;
  const tops = new Int16Array(p.w).fill(-1);
  for (let x = 0; x < p.w; x++) {
    for (let y = 0; y < p.h; y++) {
      if (d[(y * p.w + x) * 4 + 3]) {
        tops[x] = y;
        break;
      }
    }
  }
  return tops;
}

/** The ragged tooth of the cut in a world column: 0 to `amp` px lower, by the column alone, so it stays where it is while a body passes and a cut at a body's cap is never a ruled line. */
export function tooth(x: number, amp: number): number {
  const cell = Math.floor(x / 3);
  return Math.min(amp, Math.floor(hash(cell, 0, 87) * 3) + (x - cell * 3 === 1 ? 0 : 1));
}

/**
 * Where the grass cuts a body (`ax`, `ay` its foot, `hw` half its feet's width): per world art column from `x0`, the first hidden row; Infinity where no grass stands. The line follows the slots'
 * tips and, on a body whose hide is capped (`capH`, a creature), goes no higher than the cap; the world's teeth only lower it. undefined where no slot in the band is on the meadow.
 */
export function footEdge(
  pools: Pools,
  tops: (piece: number) => ArrayLike<number>,
  body: { ax: number; ay: number; hw: number },
  meadow: (x: number, y: number) => boolean,
  capH?: number,
): { x0: number; tips: Float32Array; high: number } | undefined {
  if (!pools.short.length) return undefined;
  const reach = Math.ceil(body.hw) + FOOT.reach;
  const x0 = Math.floor(body.ax) - reach;
  const w = 2 * reach + 1;
  const first = x0 - FOOT.spread;
  const raw = new Float32Array(w + 2 * FOOT.spread).fill(Infinity);
  const maxW = pools.maxW;
  for (let cy = Math.floor((body.ay - FOOT.behind) / FOOT.h) - 1; cy <= Math.ceil((body.ay + FOOT.depth) / FOOT.h); cy++) {
    for (let cx = Math.floor((first - maxW) / FOOT.w) - 1; cx <= Math.ceil((first + raw.length + maxW) / FOOT.w); cx++) {
      const s = slotAt(pools, cx, cy);
      const d = s.ay - body.ay;
      const k = Math.min(1, (d + FOOT.behind) / FOOT.fade, (FOOT.depth - d) / FOOT.fade);
      if (k <= 0 || !meadow(s.ax, s.ay)) continue;
      const p = pools.pieces[s.piece]!;
      const t = tops(s.piece);
      const left = Math.round(s.ax - p.w / 2);
      for (let c = 0; c < p.w; c++) {
        const r = t[s.flip ? p.w - 1 - c : c]!;
        const i = left + c - first;
        if (r >= 0 && i >= 0 && i < raw.length) raw[i] = Math.min(raw[i]!, s.ay - (p.h - r + FOOT.lift) * k);
      }
    }
  }
  const ceiling = capH === undefined ? -Infinity : body.ay - capH;
  const amp = capH === undefined ? 3 : Math.max(1, Math.min(3, Math.floor(capH / 3)));
  const tips = new Float32Array(w).fill(Infinity);
  let high = Infinity;
  for (let x = 0; x < w; x++) {
    let m = Infinity;
    for (let d = 0; d <= 2 * FOOT.spread; d++) m = Math.min(m, raw[x + d]!);
    if (!Number.isFinite(m)) continue;
    tips[x] = Math.max(m, ceiling) + tooth(x0 + x, amp);
    high = Math.min(high, tips[x]!);
  }
  return Number.isFinite(high) ? { x0, tips, high } : undefined;
}

/**
 * The first masked row in each column of a sprite's frame, from the edge's tips (land art px per column from `x0`): per frame column `c` (0 to w - 1) the land column it shows at (the sprite's frame
 * drawn `sx` land px per frame px from `left`, mirrored when `flip`), the tip there brought to the cap, as a frame row from `top` at `sy` land px per row; `h` where the column has no tip (nothing
 * hidden). The pure part of the grass mask on a sprite (painted.ts stepGrassCut).
 */
export function maskRows(tips: ArrayLike<number>, x0: number, left: number, sx: number, top: number, sy: number, w: number, h: number, flip: boolean, cap?: number): Int32Array {
  const out = new Int32Array(w).fill(h);
  for (let c = 0; c < w; c++) {
    const col = flip ? w - 1 - c : c;
    let tip = tips[Math.floor(left + (col + 0.5) * sx) - x0];
    if (tip === undefined || !Number.isFinite(tip)) continue;
    if (cap !== undefined) tip = Math.max(tip, cap);
    const row = Math.max(0, Math.round((tip - top) / sy));
    if (row < h) out[c] = row;
  }
  return out;
}

/** Whether a colour (0-255 per channel) is foliage: a green that leads red and blue clearly. A trunk, a stone and a post are not. */
export function isFoliageColour(r: number, g: number, b: number): boolean {
  return g >= 60 && g > r * 1.08 && g > b * 1.2;
}

/** A mask's summed table: the count of set px in the rectangle from the corner to each px, one row and one column wider than the mask (made once, kept on the mask). */
export function satOf(m: { w: number; h: number; d: Uint8Array; sat?: Int32Array }): Int32Array {
  if (m.sat) return m.sat;
  const W = m.w + 1;
  const t = new Int32Array(W * (m.h + 1));
  for (let y = 0; y < m.h; y++) {
    let row = 0;
    for (let x = 0; x < m.w; x++) {
      row += m.d[y * m.w + x] === 1 ? 1 : 0;
      t[(y + 1) * W + x + 1] = (t[y * W + x + 1] ?? 0) + row;
    }
  }
  m.sat = t;
  return t;
}

/** Whether the mask holds a set px in the rectangle u0..u1, v0..v1 (inclusive, clipped to the mask). */
export function anySet(t: Int32Array, w: number, h: number, u0: number, v0: number, u1: number, v1: number): boolean {
  const a = Math.max(0, u0);
  const b = Math.max(0, v0);
  const c = Math.min(w - 1, u1);
  const d = Math.min(h - 1, v1);
  if (a > c || b > d) return false;
  const W = w + 1;
  return (t[(d + 1) * W + c + 1] ?? 0) - (t[b * W + c + 1] ?? 0) - (t[(d + 1) * W + a] ?? 0) + (t[b * W + a] ?? 0) > 0;
}

/** What `getBounds` reads off a sprite (Phaser's own numbers: the display size is the scale times the frame's real size). */
export interface BoundsOf {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  originX: number;
  originY: number;
  rotation: number;
  parentContainer?: unknown;
  frame: { realWidth: number; realHeight: number };
}

/**
 * The sprite's axis-aligned bounds written into `out` with the same sums, in the same order, as the engine's `getBounds` (which makes a dozen boxed numbers a call), for a sprite that is not turned and
 * sits in no container. Returns false, and writes nothing, for one that is: the engine's own call is for those.
 */
export function flatBounds(a: BoundsOf, out: { x: number; y: number; width: number; height: number }): boolean {
  if (a.rotation !== 0 || a.parentContainer) return false;
  const w = Math.abs(a.scaleX * a.frame.realWidth);
  const h = Math.abs(a.scaleY * a.frame.realHeight);
  const x0 = a.x - w * a.originX;
  const y0 = a.y - h * a.originY;
  const x1 = x0 + w;
  const y1 = y0 + h;
  out.x = Math.min(x0, x1);
  out.y = Math.min(y0, y1);
  out.width = Math.max(x0, x1) - out.x;
  out.height = Math.max(y0, y1) - out.y;
  return true;
}
