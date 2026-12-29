/**
 * The wet ground as a picture reads it, pure half: which patch is which ground, and which texels of the one small texture of the patches in view are to be written
 * (painted-wet.ts draws it; wet-core.ts says how wet a patch is). Nothing here draws.
 *
 * The texture is a ring: the patch (x, y) lives at the texel (x mod WET_TEX, y mod WET_TEX) for as long as it is in view, so a view that moves keeps what it
 * holds and only the patches that came in are written. A texel holds the darkening in red (the patch's wetness by its kind's share) and the standing water in green.
 */
import { hash } from './painted-blades-core';
import type { GroundKinds } from './painted-kinds';
import { PATCHES_PER_TILE, WET_KIND_OF, WetField, type RainDays, type SetSpot, type WetKind, type WetRect } from './wet-core';

/** art px a patch spans: half a tile of 64 */
export const PATCH_ART = 64 / PATCHES_PER_TILE;
/** texels a side; more than the widest view and its margin in patches */
export const WET_TEX = 128;
/** how much of its full darkening a kind of ground shows */
export const DARK_SHARE: Readonly<Record<Exclude<WetKind, 'water'>, number>> = { stone: 1, earth: 0.9, sand: 0.8, grass: 0.55 };
/** how far, in patches, the kind of a patch is read from its own middle: the ground list is a letter a whole tile, and its straight sides would show as the patches turn */
const KIND_JITTER = 0.7;
const KIND_SEED = 577;

/**
 * Stairs, the bridge and the sand flat of a land, [x0, y0, x1, y1] in the painting's art px: the ground list calls them stone or earth, and no water stands on them.
 * Read off the ground picture by eye.
 */
export const NO_PUDDLE: Readonly<Record<string, readonly (readonly [number, number, number, number])[]>> = {
  'valley-v1': [
    [1028, 270, 1096, 330],
    [1392, 270, 1458, 322],
    [1138, 1444, 1278, 1510],
    [1008, 1476, 1140, 1510],
    [1392, 1352, 1482, 1400],
    [716, 1508, 874, 1702],
    [340, 318, 624, 440],
    [1490, 408, 1840, 530],
  ],
};

/**
 * SET BY HAND: the low spots of a land that the seed did not draw (patches). They fill, dry, ring and wet a sole by the one rule. Each lies on open stone or earth, off every doorstep, piece
 * and painted edge.
 */
export const SET_SPOTS: Readonly<Record<string, readonly SetSpot[]>> = {
  'valley-v1': [{ x: 36.6, y: 4.1, r: 1.6, why: 'the square before the blue-roofed house at tile 19,1: both its windows are lit at night, and none of the drawn spots lies before a house' }],
};

/** The kind of the patch at patch column `x`, row `y`, of a land's ground list; water off the list. */
export function patchKind(ground: GroundKinds, seed: number, x: number, y: number): WetKind {
  const jx = (hash(x, y, seed + KIND_SEED) - 0.5) * 2 * KIND_JITTER;
  const jy = (hash(x, y, seed + KIND_SEED + 1) - 0.5) * 2 * KIND_JITTER;
  const at = (v: number, rows: number): number => Math.max(0, Math.min(rows - 1, Math.floor((v * PATCH_ART) / ground.cell)));
  const row = ground.rows[at(y + 0.5 + jy, ground.rows.length)]!;
  const own = ground.rows[at(y + 0.5, ground.rows.length)]![at(x + 0.5, ground.rows[0]!.length)];
  // water is never moved: a patch of water stays water, and a patch of land never becomes it
  if (own === 'w') return 'water';
  const near = WET_KIND_OF[row[at(x + 0.5 + jx, row.length)] ?? ''];
  return near && near !== 'water' ? near : (WET_KIND_OF[own ?? ''] ?? 'water');
}

export interface PatchView {
  /** in patches */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The patches a view (art px of the painting) reads, with `margin` patches round it for the soft edges; never wider than the texture. */
export function patchView(x: number, y: number, w: number, h: number, margin = 2): PatchView {
  const px = Math.floor(x / PATCH_ART) - margin;
  const py = Math.floor(y / PATCH_ART) - margin;
  return {
    x: px,
    y: py,
    w: Math.min(WET_TEX, Math.ceil((x + w) / PATCH_ART) + margin - px),
    h: Math.min(WET_TEX, Math.ceil((y + h) / PATCH_ART) + margin - py),
  };
}

/** One upload: `h` whole rows of the texture from its row `y`. */
export interface WetWrite {
  y: number;
  h: number;
  data: Uint8Array;
}

const mod = (v: number): number => ((v % WET_TEX) + WET_TEX) % WET_TEX;

/** The most rows of a unit's ground picture worked out in one frame: a quarter of a unit of 896, some 15 million readings of the painting. */
export const BAKE_ROWS = 224;
/** The rows worked out next, from `row`: BAKE_ROWS at a time to the end. */
export const bakeRows = (height: number, row: number): number => Math.min(height - row, BAKE_ROWS);

/** What the window reads of a field: one `WetField`, or the land's regions together. */
export type WetRead = Pick<WetField, 'rect' | 'wetness' | 'puddle' | 'revision' | 'changedSince'>;

/** How dark the ground is round a painting point (art px), 0 to 1: a blend between the middles of the four patches about it, so what stands across a patch's edge jumps nowhere. */
export function darkUnder(field: Pick<WetRead, 'rect' | 'wetness'>, shares: Float32Array, x: number, y: number): number {
  const { w, h } = field.rect;
  const [u, v] = [x / PATCH_ART - 0.5, y / PATCH_ART - 0.5];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const at = (a: number, b: number): number => {
    const k = Math.max(0, Math.min(h - 1, b)) * w + Math.max(0, Math.min(w - 1, a));
    return (field.wetness[k]! / 255) * shares[k]!;
  };
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  return mix(mix(at(i, j), at(i + 1, j), u - i), mix(at(i, j + 1), at(i + 1, j + 1), u - i), v - j);
}

/** how far, in patches, the line between two regions' weather wanders: a straight one would read as the region's rectangle */
const BORDER = 3;

/** The region (map tile's) each patch of `rect` takes its weather from, the line between two bent by a slow noise of the seed. */
export function patchRegions(seed: number, rect: WetRect, regionAt: (x: number, y: number) => string): string[] {
  const noise = (x: number, y: number, s: number): number => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j];
    const top = hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u;
    return top * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v;
  };
  return Array.from({ length: rect.w * rect.h }, (_, i) => {
    const x = rect.x + (i % rect.w);
    const y = rect.y + Math.floor(i / rect.w);
    const jx = (noise(x / 3, y / 3, seed + 31) - 0.5) * 2 * BORDER + (hash(x, y, seed + 33) - 0.5) * 2;
    const jy = (noise(x / 3, y / 3, seed + 32) - 0.5) * 2 * BORDER + (hash(x, y, seed + 34) - 0.5) * 2;
    return regionAt((x + 0.5 + jx) / PATCHES_PER_TILE, (y + 0.5 + jy) / PATCHES_PER_TILE);
  });
}

/**
 * The land's patches, each under its own region's sky: one `WetField` a region (each region draws its own weather), read as one.
 * So the ground of a region keeps its own past, and crossing a border never turns the valley wet or dry at once.
 */
export class RegionWetField implements WetRead {
  readonly wetness: Uint8Array;
  readonly puddle: Uint8Array;
  revision = 0;
  private readonly changed: Uint32Array;
  private readonly parts = new Map<string, { field: WetField; drawn: number }>();
  private readonly list: number[] = [];
  private dryAt = -1;
  private isDry = true;

  constructor(
    seed: number,
    readonly rect: WetRect,
    regions: readonly string[],
    kindAt: (x: number, y: number) => WetKind,
    coverAt: (x: number, y: number) => number,
    rainOf: (region: string) => RainDays,
    set: readonly SetSpot[] = [],
  ) {
    this.wetness = new Uint8Array(rect.w * rect.h);
    this.puddle = new Uint8Array(rect.w * rect.h);
    this.changed = new Uint32Array(rect.w * rect.h);
    const boxes = new Map<string, [number, number, number, number]>();
    regions.forEach((id, i) => {
      const x = rect.x + (i % rect.w);
      const y = rect.y + Math.floor(i / rect.w);
      const b = boxes.get(id);
      if (!b) boxes.set(id, [x, y, x, y]);
      else boxes.set(id, [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]);
    });
    for (const [id, [x0, y0, x1, y1]] of boxes) {
      // a patch of another region is no patch here (water has none either)
      const own = (x: number, y: number): boolean => regions[(y - rect.y) * rect.w + (x - rect.x)] === id;
      const field = new WetField(seed, { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, (x, y) => (own(x, y) ? kindAt(x, y) : 'water'), coverAt, rainOf(id), set);
      this.parts.set(id, { field, drawn: 0 });
    }
  }

  /** Whether no patch of the whole land is wet, in view or not; looked through once a change. */
  get dry(): boolean {
    if (this.dryAt !== this.revision) {
      this.dryAt = this.revision;
      this.isDry = this.wetness.every((v) => v === 0) && this.puddle.every((v) => v === 0);
    }
    return this.isDry;
  }

  /** A region's days of rain are known better than before. */
  refresh(region: string): void {
    this.parts.get(region)?.field.refresh();
  }

  advance(tick: number): void {
    let count = 0;
    for (const part of this.parts.values()) {
      const f = part.field;
      f.advance(tick);
      if (f.revision === part.drawn) continue;
      for (const i of f.changedSince(part.drawn, this.list)) {
        const x = f.rect.x + (i % f.rect.w) - this.rect.x;
        const y = f.rect.y + Math.floor(i / f.rect.w) - this.rect.y;
        const at = y * this.rect.w + x;
        this.wetness[at] = f.wetness[i]!;
        this.puddle[at] = f.puddle[i]!;
        this.changed[at] = this.revision + 1;
        count++;
      }
      part.drawn = f.revision;
    }
    if (count) this.revision++;
  }

  changedSince(revision: number, out: number[] = []): number[] {
    out.length = 0;
    if (revision >= this.revision) return out;
    for (let i = 0; i < this.changed.length; i++) if (this.changed[i]! > revision) out.push(i);
    return out;
  }
}

/** how far past its own square a patch's wet can show, art px (painted-wet.ts WET_FS): half a patch and the bend */
export const WET_REACH = PATCH_ART / 2 + 24;

export class WetWindow {
  /** what the texture holds, RGBA */
  readonly bytes = new Uint8Array(WET_TEX * WET_TEX * 4);
  /** the patches in view that show anything: 0 means there is nothing to draw */
  wet = 0;
  /** moves on whenever a patch in view or the view changed */
  stamp = 0;
  private view?: PatchView;
  private drawn = 0;
  private field?: WetRead;
  private readonly changed: number[] = [];

  /** The texture was lost (a new context) or another field is read: everything in view is compared again. */
  forget(cleared = false): void {
    if (cleared) this.bytes.fill(0);
    this.view = undefined;
    this.drawn = 0;
  }

  /**
   * The part of a rectangle of ground (art px) that a wet patch in view can reach: its own square, the half patch the blend to its neighbours goes past it, and the 24 px the shader bends an
   * edge by. Undefined when none does.
   */
  reach(r: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } | undefined {
    const v = this.view;
    if (!v || !this.wet) return undefined;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    const near = (p: number, from: number, side: number): boolean => (p + 1) * PATCH_ART + WET_REACH > from && p * PATCH_ART - WET_REACH < from + side;
    for (let y = v.y; y < v.y + v.h; y++) {
      if (!near(y, r.y, r.h)) continue;
      for (let x = v.x; x < v.x + v.w; x++) {
        const o = (mod(y) * WET_TEX + mod(x)) * 4;
        if ((!this.bytes[o] && !this.bytes[o + 1]) || !near(x, r.x, r.w)) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
    if (x1 < x0) return undefined;
    const [left, top] = [Math.max(r.x, x0 * PATCH_ART - WET_REACH), Math.max(r.y, y0 * PATCH_ART - WET_REACH)];
    return { x: left, y: top, w: Math.min(r.x + r.w, (x1 + 1) * PATCH_ART + WET_REACH) - left, h: Math.min(r.y + r.h, (y1 + 1) * PATCH_ART + WET_REACH) - top };
  }

  /** The upload that brings the texture to the field as `view` reads it, one for all that changed; undefined when neither a patch in view nor the view changed. `shares`: each patch's DARK_SHARE, by the field's index; `standing`: a patch's water, for one that drains (its own byte when left out). */
  sync(field: WetRead, shares: Float32Array, view: PatchView, standing: (i: number) => number = (i) => field.puddle[i]!): WetWrite | undefined {
    if (field !== this.field) {
      this.field = field;
      this.forget();
    }
    const was = this.view;
    const moved = !was || was.x !== view.x || was.y !== view.y || was.w !== view.w || was.h !== view.h;
    if (!moved && field.revision === this.drawn) return undefined;
    let first = WET_TEX;
    let last = -1;
    const inside = (v: PatchView, x: number, y: number): boolean => x >= v.x && y >= v.y && x < v.x + v.w && y < v.y + v.h;
    const put = (x: number, y: number): void => {
      const r = field.rect;
      const i = inside(r, x, y) ? (y - r.y) * r.w + (x - r.x) : -1;
      const red = i < 0 ? 0 : Math.round(field.wetness[i]! * shares[i]!);
      const green = i < 0 ? 0 : standing(i);
      const o = (mod(y) * WET_TEX + mod(x)) * 4;
      // a texel never written is all zero; a written one has a full alpha
      if (this.bytes[o] === red && this.bytes[o + 1] === green) return;
      this.bytes[o] = red;
      this.bytes[o + 1] = green;
      this.bytes[o + 3] = 255;
      first = Math.min(first, mod(y));
      last = Math.max(last, mod(y));
    };
    if (moved) {
      for (let y = view.y; y < view.y + view.h; y++) {
        for (let x = view.x; x < view.x + view.w; x++) if (!was || !inside(was, x, y)) put(x, y);
      }
    }
    if (field.revision !== this.drawn) {
      for (const i of field.changedSince(this.drawn, this.changed)) {
        const x = field.rect.x + (i % field.rect.w);
        const y = field.rect.y + Math.floor(i / field.rect.w);
        if (inside(view, x, y)) put(x, y);
      }
    }
    this.stamp++;
    this.drawn = field.revision;
    this.view = view;
    let wet = 0;
    for (let y = view.y; y < view.y + view.h; y++) {
      for (let x = view.x; x < view.x + view.w; x++) {
        const o = (mod(y) * WET_TEX + mod(x)) * 4;
        if (this.bytes[o] || this.bytes[o + 1]) wet++;
      }
    }
    this.wet = wet;
    // whole rows lie together in `bytes`, so many scattered patches cost one call and at most 64 kB; a call each was up to 203 in one frame
    return last < 0 ? undefined : { y: first, h: last - first + 1, data: this.bytes.subarray(first * WET_TEX * 4, (last + 1) * WET_TEX * 4) };
  }
}
