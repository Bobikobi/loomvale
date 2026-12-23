/**
 * The wet ground as a picture reads it, pure half: which patch is which ground, and which texels of the one small texture of the patches in view are to be written
 * (painted-wet.ts draws it; wet-core.ts says how wet a patch is). Nothing here draws.
 *
 * The texture is a ring: the patch (x, y) lives at the texel (x mod WET_TEX, y mod WET_TEX) for as long as it is in view, so a view that moves keeps what it
 * holds and only the patches that came in are written. A texel holds the darkening in red (the patch's wetness by its kind's share) and the standing water in green.
 */
import { hash } from './painted-blades-core';
import type { GroundKinds } from './painted-kinds';
import { PATCHES_PER_TILE, WET_KIND_OF, type WetField, type WetKind } from './wet-core';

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

/** One upload: a row of texels from (x, y) of the texture. */
export interface WetWrite {
  x: number;
  y: number;
  w: number;
  data: Uint8Array;
}

/** unchanged texels a run may bridge rather than start another upload */
const GAP = 3;
const mod = (v: number): number => ((v % WET_TEX) + WET_TEX) % WET_TEX;

export class WetWindow {
  /** what the texture holds, RGBA */
  readonly bytes = new Uint8Array(WET_TEX * WET_TEX * 4);
  /** the patches in view that show anything: 0 means there is nothing to draw */
  wet = 0;
  private view?: PatchView;
  private drawn = 0;
  private field?: WetField;
  private readonly due = new Set<number>();
  private readonly changed: number[] = [];

  /** The texture was lost (a new context) or another field is read: everything in view is compared again. */
  forget(cleared = false): void {
    if (cleared) this.bytes.fill(0);
    this.view = undefined;
    this.drawn = 0;
  }

  /** The uploads that bring the texture to the field as `view` reads it; none when neither a patch in view nor the view changed. `shares`: each patch's DARK_SHARE, by the field's index. */
  sync(field: WetField, shares: Float32Array, view: PatchView): WetWrite[] {
    if (field !== this.field) {
      this.field = field;
      this.forget();
    }
    const was = this.view;
    const moved = !was || was.x !== view.x || was.y !== view.y || was.w !== view.w || was.h !== view.h;
    if (!moved && field.revision === this.drawn) return [];
    const due = this.due;
    due.clear();
    const inside = (v: PatchView, x: number, y: number): boolean => x >= v.x && y >= v.y && x < v.x + v.w && y < v.y + v.h;
    const put = (x: number, y: number): void => {
      const r = field.rect;
      const i = inside(r, x, y) ? (y - r.y) * r.w + (x - r.x) : -1;
      const red = i < 0 ? 0 : Math.round(field.wetness[i]! * shares[i]!);
      const green = i < 0 ? 0 : field.puddle[i]!;
      const o = (mod(y) * WET_TEX + mod(x)) * 4;
      // a texel never written is all zero; a written one has a full alpha
      if (this.bytes[o] === red && this.bytes[o + 1] === green) return;
      this.bytes[o] = red;
      this.bytes[o + 1] = green;
      this.bytes[o + 3] = 255;
      due.add(o / 4);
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
    return this.runs(due);
  }

  private runs(due: Set<number>): WetWrite[] {
    const out: WetWrite[] = [];
    const at = [...due].sort((a, b) => a - b);
    for (let i = 0; i < at.length; ) {
      const first = at[i]!;
      let last = first;
      for (i++; i < at.length && at[i]! - last <= GAP + 1 && Math.floor(at[i]! / WET_TEX) === Math.floor(first / WET_TEX); i++) last = at[i]!;
      out.push({ x: first % WET_TEX, y: Math.floor(first / WET_TEX), w: last - first + 1, data: this.bytes.subarray(first * 4, (last + 1) * 4) });
    }
    return out;
  }
}
