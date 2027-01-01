/**
 * How the thread grass goes into the ground, the pure part (no Phaser, no browser): the blades just inside the painted line a little smaller, sprouts past it that thin out and shorten over
 * half a tile (and a few onto path earth), and the soft shade the ground takes round every blade's foot. All of it is made from the meadow mask, the painted ground and the cell alone, so
 * the thread grass (on the main thread) and the ground's shade (in the worker) come out of one code. Units are art px from the picture's corner.
 */
import { CHUNK, SLOT, TALL_H, SPROUT_LOW, SPROUT_HIGH, baseFactor, baseOf, bareMask, chunkThreads, crosses, footColour, heightAt, realShape, isHead, isPetal, midOf, shapes, softShape, whole, CONTRAST, type Patch, type Thread } from './painted-threads-core';
import { realDensity, realHeight, REAL_HOLE, REAL_LOOKS, REAL_MAX_HEIGHT, REAL_RISE, REAL_SPAN, REAL_VALUE } from './real-grass';
import { deepHeight } from './grass-trial';
import { hash, vnoise } from './painted-blades-core';

/** how far past the painted line a sprout stands, art px (half a tile) */
export const REACH = 32;
/** how far onto path earth */
export const EARTH_REACH = 9;
/** a blade's size at the painted line, as a share of its own, and how far inside the line that shrinking begins (less where the patch is shallow) */
export const LINE_SIZE = 0.8;
const IN_MAX = 8;
/** what a chunk reads of the mask and the ground beyond its own edges */
export const FIELD_MARGIN = 56;
/** the radius that says how deep a patch is round a px, and the depth past which it says no more */
const DEEP_R = 40;
const DEEP_CAP = 20;
/** the darkening of one blade's foot, at its middle (the median cover under a thick patch comes to about a half) */
export const MARK_ALPHA = 0.39;
/** the share of the chunk's slot the blades and the sprouts may take together */
const ROOM = SLOT;

const lumaOf = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** a number of a cell, 0 to 1 (a set of its own, apart from the seeds') */
const lot = (a: number, b: number, k: number): number => hash(a, b, 200 + k);
/** the outline's wander, about -1 to 1 */
const wander = (x: number, y: number): number => (vnoise(x / 26, y / 26, 31) - 0.5) * 1.6 + (vnoise(x / 11, y / 11, 32) - 0.5) * 0.7;
/** where sprouts gather in bunches and leave gaps, -0.5 to 0.5 */
const clump = (x: number, y: number): number => vnoise(x / 9, y / 9, 33) - 0.5;

/** A soft shade at a blade's foot: its middle, its radii, the luma of the foot it stands for, and its weight. */
export interface Mark {
  x: number;
  y: number;
  rx: number;
  ry: number;
  tone: number;
  w: number;
}

/** What the ground answers about a chunk. */
export interface EdgeReads {
  /** whether grass grows at a px (the painted mask) */
  meadow(x: number, y: number): boolean;
  /** whether a px is a pebble, bare earth or a flower, over the chunk and a few px round it */
  bare(x: number, y: number): boolean;
  /** whether a painted plant or a wall stands there: no blade and no shade */
  plant(x: number, y: number): boolean;
  /** the painted ground over the chunk and `FIELD_MARGIN` round it */
  patch: Patch;
}

/** The mask round a chunk: how far inside (positive) or outside (negative) the painted line each px is, how deep the patch is round it, and the nearest px well inside it. */
export interface Field {
  x: number;
  y: number;
  w: number;
  h: number;
  /** art px, to the line */
  sd: Float32Array;
  /** the greatest depth within `DEEP_R`, capped at `DEEP_CAP` */
  deep: Float32Array;
  /** the nearest px well inside the patch, as an index into the field, or -1 */
  green: Int32Array;
  /** how many of its px are meadow */
  inside: number;
}

const FAR = 1 << 28;

/** A chamfer distance (3 a step, 4 a diagonal) from every px to the nearest that is set (`to` 1) or not (0), and which px it came from. Written out plain on a copy with a px of border: it runs three times a chunk. */
function chamfer(set: Uint8Array, to: 0 | 1, w: number, h: number): { d: Int32Array; at: Int32Array } {
  const W = w + 2;
  const d = new Int32Array(W * (h + 2)).fill(FAR);
  const at = new Int32Array(W * (h + 2)).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (set[y * w + x] !== to) continue;
      const i = (y + 1) * W + x + 1;
      d[i] = 0;
      at[i] = y * w + x;
    }
  }
  for (const s of [1, -1]) {
    for (let row = 0, start = s > 0 ? W + 1 : h * W + w; row < h; row++, start += s * W) {
      for (let k = 0, i = start; k < w; k++, i += s) {
        let best = d[i]!;
        if (best === 0) continue;
        let from = -1;
        let v = d[i - s]! + 3;
        if (v < best) { best = v; from = i - s; }
        v = d[i - s * W]! + 3;
        if (v < best) { best = v; from = i - s * W; }
        v = d[i - s * W - 1]! + 4;
        if (v < best) { best = v; from = i - s * W - 1; }
        v = d[i - s * W + 1]! + 4;
        if (v < best) { best = v; from = i - s * W + 1; }
        if (from < 0) continue;
        d[i] = best;
        at[i] = at[from]!;
      }
    }
  }
  const out = { d: new Int32Array(w * h), at: new Int32Array(w * h) };
  for (let y = 0; y < h; y++) {
    const i = (y + 1) * W + 1;
    out.d.set(d.subarray(i, i + w), y * w);
    out.at.set(at.subarray(i, i + w), y * w);
  }
  return out;
}

/** The greatest value within `r` px either way, along one axis: a running window (`stride` between two of a line's px, `n` px in it). */
function slide(src: Float32Array, out: Float32Array, start: number, stride: number, n: number, r: number, queue: Int32Array): void {
  let head = 0;
  let tail = 0;
  let next = 0;
  for (let k = 0; k < n; k++) {
    for (; next < n && next <= k + r; next++) {
      const v = src[start + next * stride]!;
      while (tail > head && src[start + queue[tail - 1]! * stride]! <= v) tail--;
      queue[tail++] = next;
    }
    while (queue[head]! < k - r) head++;
    out[start + k * stride] = src[start + queue[head]! * stride]!;
  }
}

export function edgeField(meadow: EdgeReads['meadow'], x: number, y: number, w: number, h: number): Field {
  const set = new Uint8Array(w * h);
  let inside = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const on = meadow(x + i, y + j) ? 1 : 0;
      set[j * w + i] = on;
      inside += on;
    }
  }
  const sd = new Float32Array(w * h);
  const deep = new Float32Array(w * h);
  const green = new Int32Array(w * h).fill(-1);
  const out = { x, y, w, h, sd, deep, green, inside };
  if (inside === 0 || inside === w * h) {
    sd.fill(inside ? DEEP_CAP : -REACH * 2);
    deep.fill(inside ? DEEP_CAP : 0);
    if (inside) for (let i = 0; i < w * h; i++) green[i] = i;
    return out;
  }
  const out_ = chamfer(set, 1, w, h);
  const in_ = chamfer(set, 0, w, h);
  for (let i = 0; i < w * h; i++) sd[i] = set[i] ? in_.d[i]! / 3 : -out_.d[i]! / 3;
  const capped = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) capped[i] = Math.min(DEEP_CAP, Math.max(0, sd[i]!));
  const across = new Float32Array(w * h);
  const queue = new Int32Array(Math.max(w, h));
  for (let j = 0; j < h; j++) slide(capped, across, j * w, 1, w, DEEP_R, queue);
  for (let i = 0; i < w; i++) slide(across, deep, i, w, h, DEEP_R, queue);
  const well = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) well[i] = set[i] && sd[i]! >= Math.min(6, 0.5 * deep[i]!) ? 1 : 0;
  green.set(chamfer(well, 1, w, h).at);
  return out;
}

/** A blade's size at a foot, 1 whole: `LINE_SIZE` on the painted line, whole again a few px inside it. */
export function lineSize(f: Field, x: number, y: number): number {
  const i = (y - f.y) * f.w + (x - f.x);
  const inner = Math.max(1, Math.min(IN_MAX, 0.4 * (f.deep[i] ?? DEEP_CAP)));
  return LINE_SIZE + (1 - LINE_SIZE) * clamp01(((f.sd[i] ?? DEEP_CAP) + wander(x, y) * 3) / inner);
}

/** a blade's foot and tip colours at its own light, as `tints` makes them (before the cast shadows) */
function ends(mean: readonly number[], span: readonly number[], h: number, shape: number): [number[], number[]] {
  const f = baseFactor(h, shapes().list[shape]!.soft);
  const mid = midOf(shape);
  const at = (u: number): number[] => [0, 1, 2].map((c) => Math.max(0, Math.min(255, (mean[c]! + span[c]! * CONTRAST * (u - mid)) * f)));
  return [at(0), at(1)];
}

/** The `mean` and `span` that give a thread of this height and shape these foot and tip colours. */
function meanSpan(foot: readonly number[], tip: readonly number[], h: number, shape: number): { mean: [number, number, number]; span: [number, number, number] } {
  const f = baseFactor(h, shapes().list[shape]!.soft);
  const mid = midOf(shape);
  const span = [0, 1, 2].map((c) => (tip[c]! - foot[c]!) / (CONTRAST * f)) as [number, number, number];
  const mean = [0, 1, 2].map((c) => foot[c]! / f + span[c]! * CONTRAST * mid) as [number, number, number];
  return { mean, span };
}

/** The blade of the patch a sprout takes after, at the nearest px well inside it: its height and lean from its cell, its colours from the ground there. */
function donor(p: Patch, x: number, y: number): { h: number; lean: number; foot: number[]; tip: number[] } {
  const cx = Math.floor(x / 4);
  const cy = Math.floor(y / 3);
  const h = heightAt(x, y, cx, cy);
  const own = (hash(cx, cy, 105) * 2 - 1) * 1.6 * (h / 6) + (hash(cx, cy, 106) * 2 - 1) * (h / 14);
  const lean = Math.min(4.5, Math.max(Math.abs(own) * 1.4, h * (0.26 + 0.2 * hash(cx, cy, 107))));
  const c = footColour(p, x, y);
  const [foot, tip] = ends(c.mean, c.span, h, softShape(h, lean, baseOf(h), 'body'));
  return { h, lean, foot: foot!, tip: tip! };
}

const lumaAt = (p: Patch, x: number, y: number): number => {
  const xx = x - p.x;
  const yy = y - p.y;
  if (xx < 0 || yy < 0 || xx >= p.w || yy >= p.h) return 0;
  const q = (yy * p.w + xx) * 4;
  return lumaOf(p.data[q]!, p.data[q + 1]!, p.data[q + 2]!);
};

const rgbAt = (p: Patch, x: number, y: number): [number, number, number] => {
  const q = (Math.max(0, Math.min(p.h - 1, y - p.y)) * p.w + Math.max(0, Math.min(p.w - 1, x - p.x))) * 4;
  return [p.data[q]!, p.data[q + 1]!, p.data[q + 2]!];
};

/** stone: a grey, light px outside the grass, or beside one */
function stoneAt(p: Patch, meadow: EdgeReads['meadow'], x: number, y: number): boolean {
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const [r, g, b] = rgbAt(p, x + i, y + j);
      const max = Math.max(r, g, b);
      if (max - Math.min(r, g, b) < 0.42 * Math.max(1, max) && lumaOf(r, g, b) > 100 && !meadow(x + i, y + j)) return true;
    }
  }
  return false;
}

const waterAt = (p: Patch, x: number, y: number): boolean => {
  const [r, g, b] = rgbAt(p, x, y);
  return b > r && b >= g;
};

/** the most blue to a red in path earth, and in a pale path with light px in it (the heath's); the luma from which a warm px is a light one, and the share of the warm px that is light in sand */
const EARTH_BLUE = 0.4;
const PALE_BLUE = 0.42;
const SAND_LUMA = 175;
const SAND_SHARE = 0.2;

/**
 * Warm light ground on most of the 7 x 7 round a px (path earth, sand, paving, a tan wall): no shade falls on it, and no sprout stands on it but path earth's. `earth` is path earth: the
 * valley's paths hold 0.24 to 0.38 blue to a red and hardly a light px, the heath's pale one 0.35 to 0.42 with some light px; its sand, paving, heather and painted walls hold 0.44 to 0.6,
 * and nearly every px of sand is a light one.
 */
function warmAt(p: Patch, x: number, y: number): '' | 'warm' | 'earth' {
  let n = 0;
  let red = 0;
  let blue = 0;
  let sand = 0;
  for (let j = -3; j <= 3; j++) {
    for (let i = -3; i <= 3; i++) {
      const [r, g, b] = rgbAt(p, x + i, y + j);
      const l = lumaOf(r, g, b);
      if (r <= g * 1.08 || l <= 95) continue;
      n++;
      red += r;
      blue += b;
      if (l > SAND_LUMA) sand++;
    }
  }
  if (n <= 19) return '';
  return sand < 3 ? (blue < red * EARTH_BLUE ? 'earth' : 'warm') : blue < red * PALE_BLUE && sand < n * SAND_SHARE ? 'earth' : 'warm';
}

/** A chunk's grass as it goes into the ground: its blades (the ones near the line made smaller), the sprouts past the line, and the marks their feet leave on the ground. */
export function edgeGrass(i: number, j: number, body: readonly Thread[], reads: EdgeReads, field?: Field): { threads: Thread[]; marks: Mark[] } {
  const x0 = i * CHUNK.w;
  const y0 = j * CHUNK.h;
  const f = field ?? edgeField(reads.meadow, x0 - FIELD_MARGIN, y0 - FIELD_MARGIN, CHUNK.w + 2 * FIELD_MARGIN, CHUNK.h + 2 * FIELD_MARGIN);
  const list = shapes().list;
  const p = reads.patch;
  const threads: Thread[] = [];
  const marks: Mark[] = [];
  const mark = (t: Thread, rx: number, ry: number, w: number): void => {
    const [foot] = ends(t.mean, t.span, t.h, t.shape);
    marks.push({ x: t.x, y: t.y, rx, ry, w, tone: lumaOf(foot![0]!, foot![1]!, foot![2]!) });
  };
  const stands = (t: Thread): boolean => !crosses(t, reads.bare);

  for (const t of body) {
    if (reads.plant(t.x, t.y)) continue;
    const s = lineSize(f, t.x, t.y);
    let now = t;
    if (s < 0.999) {
      const h0 = 2 + (lot(t.x, t.y, 21) > 0.5 ? 1 : 0);
      const less = Math.round(h0 + (t.h - h0) * s);
      const h = less > TALL_H[1] ? deepHeight(less) : less;
      const bw = baseOf(t.h);
      const shape = softShape(h, (list[t.shape]!.bend * h) / t.h, 0.7 + (bw - 0.7) * s, 'body');
      now = { ...t, h, shape };
      if (!stands(now)) continue;
    }
    threads.push(now);
    mark(now, 5, 3.2, 1);
  }
  const room = ROOM - threads.length;
  const sprouts: { t: Thread; w: number }[] = [];
  if (f.inside > 0 && f.inside < f.w * f.h) {
    const sprout = (x: number, y: number, tall: number, bend: number, base: number, foot: number[], tip: number[], w: number, past: boolean): void => {
      const h = Math.min(tall, SPROUT_HIGH);
      const shape = softShape(h, bend, base, 'sprout');
      const t: Thread = { x, y, h, shape, ...meanSpan(foot, tip, h, shape) };
      if (!past && !stands(t)) return;
      sprouts.push({ t, w: past ? 0 : w });
    };
    const greenAt = (x: number, y: number): [number, number] | undefined => {
      const g = f.green[(y - f.y) * f.w + (x - f.x)] ?? -1;
      return g < 0 ? undefined : [f.x + (g % f.w), f.y + Math.floor(g / f.w)];
    };
    const sd = (x: number, y: number): number => f.sd[(y - f.y) * f.w + (x - f.x)] ?? -REACH * 2;

    // green sprouts, one try to a cell of 4 px, thrown about it
    const C = 4;
    for (let gy = y0 / C; gy < (y0 + CHUNK.h) / C; gy++) {
      for (let gx = x0 / C; gx < (x0 + CHUNK.w) / C; gx++) {
        const x = Math.floor(gx * C - 2.5 + lot(gx, gy, 41) * 9);
        const y = Math.floor(gy * C - 2.5 + lot(gx, gy, 42) * 9);
        if (reads.meadow(x, y)) continue;
        const out = Math.max(0, -sd(x, y));
        if (out > REACH * 1.25) continue;
        const k = Math.max(0, out - wander(x, y) * 0.35 * REACH) / REACH;
        if (k >= 1 || lot(gx, gy, 43) >= (1 - k) ** 0.7 * Math.max(0.05, Math.min(1.5, 0.85 + 2.2 * clump(x, y)))) continue;
        if (reads.bare(x, y) || reads.plant(x, y) || waterAt(p, x, y) || stoneAt(p, reads.meadow, x, y) || warmAt(p, x, y)) continue;
        const g = greenAt(x, y);
        if (!g) continue;
        const d = donor(p, g[0], g[1]);
        const m = k ** 1.5;
        const own = footColour(p, x, y);
        const h0 = SPROUT_LOW + (lot(gx, gy, 44) > 0.5 ? 1 : 0);
        const h = k >= 2 / 3 ? h0 : Math.max(SPROUT_LOW, Math.round(d.h * LINE_SIZE + (h0 - d.h * LINE_SIZE) * Math.min(1, k * 1.5)));
        const bw = baseOf(d.h);
        const sign = lot(gx, gy, 45) > 0.5 ? 1 : -1;
        const tip = [0, 1, 2].map((c) => d.tip[c]! * (1 - m) + Math.max(0, Math.min(255, own.mean[c]! + own.span[c]! * 0.3)) * m);
        const foot = [0, 1, 2].map((c) => d.foot[c]! * (1 - m) + own.mean[c]! * 0.68 * m);
        sprout(x, y, h, (sign * d.lean * h) / d.h, 0.7 + (bw - 0.7) * Math.max(0, 1 - 1.5 * k) * LINE_SIZE, foot, tip, 0.6 * Math.max(0, 1 - 1.5 * k), false);
      }
    }
    // path earth: fewer px out and denser, past the bare test (which takes the earth)
    const CE = 2.6;
    for (let gy = Math.ceil(y0 / CE); gy < (y0 + CHUNK.h) / CE; gy++) {
      for (let gx = Math.ceil(x0 / CE); gx < (x0 + CHUNK.w) / CE; gx++) {
        const x = Math.floor(gx * CE - 1.5 + lot(gx, gy, 51) * 5.6);
        const y = Math.floor(gy * CE - 1.5 + lot(gx, gy, 52) * 5.6);
        if (reads.meadow(x, y)) continue;
        const out = Math.max(0, -sd(x, y));
        const k = Math.max(0, out - wander(x, y) * 3) / EARTH_REACH;
        if (k >= 1 || lot(gx, gy, 53) >= (1 - k) * Math.max(0.05, Math.min(1.5, 0.85 + 2.2 * clump(x, y)))) continue;
        if (warmAt(p, x, y) !== 'earth' || reads.plant(x, y) || waterAt(p, x, y) || stoneAt(p, reads.meadow, x, y)) continue;
        const g = greenAt(x, y);
        if (!g) continue;
        const d = donor(p, g[0], g[1]);
        const own = footColour(p, x, y);
        const h = Math.max(SPROUT_LOW, k >= 0.5 ? 2 + (lot(gx, gy, 54) > 0.5 ? 1 : 0) : Math.round(2 + 3 * (1 - k) + lot(gx, gy, 54) - 0.5));
        const sign = lot(gx, gy, 55) > 0.5 ? 1 : -1;
        const foot = [0, 1, 2].map((c) => d.foot[c]! * (1 - k) + own.mean[c]! * 0.68 * k);
        const tip = [0, 1, 2].map((c) => d.tip[c]! * (1 - 0.3 * k) + own.mean[c]! * 0.3 * k);
        sprout(x, y, h, sign * h * 0.35, 1, foot, tip, 0, true);
      }
    }
  }
  // more than the slot holds: an even share of the sprouts is left out, so no row of the chunk goes bare
  const keep = sprouts.length > room ? Math.max(0, room) / sprouts.length : 1;
  for (let k = 0; k < sprouts.length; k++) {
    if (Math.floor((k + 1) * keep) === Math.floor(k * keep)) continue;
    const { t, w } = sprouts[k]!;
    threads.push(t);
    if (w > 0) mark(t, 3, 2, w);
  }
  return { threads: threads.sort((a, b) => a.y - b.y), marks };
}

/**
 * How much each px of a rectangle of ground is darkened by the marks, 0 to 255: the cover the marks build (plain over), times how far the px stands above the light of the feet over it,
 * times a weight that leaves the painting's own bright strokes. The hue is kept. None on stone, water, path earth, flowers or painted plants. `ground` covers the rectangle and a few px round it.
 */
export function groundShade(x: number, y: number, w: number, h: number, ground: Patch, marks: readonly Mark[], meadow: EdgeReads['meadow'], plant: EdgeReads['plant']): Uint8Array {
  const cover = new Float32Array(w * h);
  const tone = new Float32Array(w * h);
  // the ground's luma over the rectangle and 4 px round it, and its running sums, for the mean of the 9 x 9 round a px
  const sw = w + 9;
  const sum = new Float64Array(sw * (h + 9));
  const luma = new Float32Array((w + 8) * (h + 8));
  for (let j = 0; j < h + 8; j++) {
    let row = 0;
    for (let i = 0; i < w + 8; i++) {
      const gx = Math.max(ground.x, Math.min(ground.x + ground.w - 1, x - 4 + i));
      const gy = Math.max(ground.y, Math.min(ground.y + ground.h - 1, y - 4 + j));
      const v = lumaAt(ground, gx, gy);
      luma[j * (w + 8) + i] = v;
      row += v;
      sum[(j + 1) * sw + i + 1] = sum[j * sw + i + 1]! + row;
    }
  }
  const glum = (i: number, j: number): number => luma[(j + 4) * (w + 8) + i + 4]!;
  for (const m of [...marks].sort((a, b) => a.y - b.y)) {
    const nx = Math.ceil(m.rx);
    const ny = Math.ceil(m.ry);
    const ax0 = Math.max(0, m.x - nx - x);
    const ay0 = Math.max(0, m.y - ny - y);
    const ax1 = Math.min(w, m.x + nx + 1 - x);
    const ay1 = Math.min(h, m.y + ny + 1 - y);
    if (ax0 >= ax1 || ay0 >= ay1) continue;
    // darken only: a ground already as dark as this foot gets nothing from this blade
    let all = 0;
    for (let j = ay0; j < ay1; j++) for (let i = ax0; i < ax1; i++) all += glum(i, j);
    if (all / ((ax1 - ax0) * (ay1 - ay0)) <= m.tone) continue;
    for (let j = ay0; j < ay1; j++) {
      for (let i = ax0; i < ax1; i++) {
        const r = Math.hypot((x + i - m.x) / m.rx, (y + j - m.y) / m.ry);
        const a = clamp01((1.3 - r) / 0.8) * MARK_ALPHA * m.w;
        if (a <= 0) continue;
        const at = j * w + i;
        tone[at] = m.tone * a + tone[at]! * (1 - a);
        cover[at] = a + cover[at]! * (1 - a);
      }
    }
  }
  const head = (px: number, py: number): boolean => {
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const [r, g, b] = rgbAt(ground, px + i, py + j);
        if (isHead(r, g, b) || isPetal(r, g, b)) return true;
      }
    }
    return false;
  };
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const at = j * w + i;
      const a = cover[at]!;
      if (a <= 0) continue;
      const lum = Math.max(1, glum(i, j));
      const around = Math.max(1, (sum[(j + 9) * sw + i + 9]! - sum[j * sw + i + 9]! - sum[(j + 9) * sw + i]! + sum[j * sw + i]!) / 81);
      const t = clamp01((lum / around - 0.9) / 0.2);
      const s = a * clamp01(1 - tone[at]! / a / lum) * (1 - t * t * (3 - 2 * t));
      if (s < 1 / 255) continue;
      const px = x + i;
      const py = y + j;
      if (plant(px, py) || waterAt(ground, px, py) || stoneAt(ground, meadow, px, py) || warmAt(ground, px, py) || head(px, py)) continue;
      out[at] = Math.round(s * 255);
    }
  }
  return out;
}

/** A plant painted into the ground, by its box's middle and size, art px (the object library's list of them). */
export interface PaintedPlant {
  class_: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/** the plants no blade stands in and no shade falls on; a heather bed is a field the grass may grow in */
const KEEP_OFF: ReadonlySet<string> = new Set(['leafy', 'heather', 'mound']);
const BIN = 64;

/** Where a painted plant stands, from a list read once: the ellipse in each kept plant's box. A list with none gives nowhere. */
export function plantsOf(list: readonly PaintedPlant[]): EdgeReads['plant'] {
  const bins = new Map<number, PaintedPlant[]>();
  for (const p of list) {
    if (!KEEP_OFF.has(p.class_)) continue;
    for (let j = Math.floor((p.cy - p.h / 2) / BIN); j <= Math.floor((p.cy + p.h / 2) / BIN); j++) {
      for (let i = Math.floor((p.cx - p.w / 2) / BIN); i <= Math.floor((p.cx + p.w / 2) / BIN); i++) {
        const key = j * 65536 + i;
        const at = bins.get(key);
        if (at) at.push(p);
        else bins.set(key, [p]);
      }
    }
  }
  return (x, y) => {
    for (const p of bins.get(Math.floor(y / BIN) * 65536 + Math.floor(x / BIN)) ?? []) {
      if (Math.hypot((2 * (x + 0.5 - p.cx)) / p.w, (2 * (y + 0.5 - p.cy)) / p.h) <= 1) return true;
    }
    return false;
  };
}

/** The painted flower clumps, as their rows: the first row and, a row after it, the first and last px of each. */
export type Flowers = readonly (readonly [number, readonly ([number, number] | null)[]])[];

/** Whether a px is one of a painted flower clump's. */
export function flowerTest(flowers: Flowers): (x: number, y: number) => boolean {
  const keys: number[] = [];
  for (const [y0, rows] of flowers) rows.forEach((r, j) => { if (r) for (let x = r[0]; x <= r[1]; x++) keys.push((y0 + j) * 65536 + x); });
  const k = Uint32Array.from(keys).sort();
  return (x, y) => {
    const want = y * 65536 + x;
    let lo = 0;
    let hi = k.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (k[mid]! < want) lo = mid + 1;
      else hi = mid;
    }
    return k[lo] === want;
  };
}

/** how far past a ground unit a blade's mark can reach into it, art px */
const MARK_REACH = 8;

/** The rectangle of ground a unit's grass is made from: every chunk whose marks can reach it, and `FIELD_MARGIN` round them. */
export function shadeReads(x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number; i: [number, number]; j: [number, number] } {
  const i: [number, number] = [Math.floor((x - MARK_REACH) / CHUNK.w), Math.floor((x + w - 1 + MARK_REACH) / CHUNK.w)];
  const j: [number, number] = [Math.floor((y - MARK_REACH) / CHUNK.h), Math.floor((y + h - 1 + MARK_REACH) / CHUNK.h)];
  const x0 = i[0] * CHUNK.w - FIELD_MARGIN;
  const y0 = j[0] * CHUNK.h - FIELD_MARGIN;
  return { x: x0, y: y0, w: (i[1] + 1) * CHUNK.w + FIELD_MARGIN - x0, h: (j[1] + 1) * CHUNK.h + FIELD_MARGIN - y0, i, j };
}

/** A chunk's threads packed to cross from a worker: x, y, h and shape of each, and its mean and span. */
export interface PackedChunk {
  i: number;
  j: number;
  at: Int32Array;
  colour: Float32Array;
}

export function packChunk(i: number, j: number, threads: readonly Thread[]): PackedChunk {
  const at = new Int32Array(threads.length * 4);
  const colour = new Float32Array(threads.length * 6);
  threads.forEach((t, k) => {
    at.set([t.x, t.y, t.h, t.shape], k * 4);
    colour.set([...t.mean, ...t.span], k * 6);
  });
  return { i, j, at, colour };
}

export function unpackChunk({ at, colour }: PackedChunk): Thread[] {
  return Array.from({ length: at.length / 4 }, (_, k): Thread => ({
    x: at[k * 4]!,
    y: at[k * 4 + 1]!,
    h: at[k * 4 + 2]!,
    shape: at[k * 4 + 3]!,
    mean: [colour[k * 6]!, colour[k * 6 + 1]!, colour[k * 6 + 2]!],
    span: [colour[k * 6 + 3]!, colour[k * 6 + 4]!, colour[k * 6 + 5]!],
  }));
}

/** how far round a chunk its blades ask whether the ground is bare: the tallest and the widest of them, and the px `bareMask` itself looks round */
const BARE_MARGIN = 22;

/** A chunk's own part of a wider patch, with the px round it that `bareMask` is asked about. */
export function barePatch(p: Patch, i: number, j: number): Patch {
  const x = i * CHUNK.w - BARE_MARGIN;
  const y = j * CHUNK.h - BARE_MARGIN;
  const w = CHUNK.w + 2 * BARE_MARGIN;
  const h = CHUNK.h + 2 * BARE_MARGIN;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const at = ((y + row - p.y) * p.w + (x - p.x)) * 4;
    data.set(p.data.subarray(at, at + w * 4), row * w * 4);
  }
  return { x, y, w, h, data };
}

/** Whether a px is bare (`bareMask` over a patch) or a flower's. */
export function bareTest(p: Patch, flower: (x: number, y: number) => boolean): EdgeReads['bare'] {
  const solid = bareMask(p);
  return (x, y) => solid[(y - p.y) * p.w + (x - p.x)] === 1 || flower(x, y);
}

/** A chunk's grass, whole: its threads and the marks of their feet. `ground` covers the chunk and `FIELD_MARGIN` round it. */
export function chunkGrass(i: number, j: number, ground: Patch, reads: Pick<EdgeReads, 'meadow' | 'plant'>, flower: (x: number, y: number) => boolean): { threads: Thread[]; marks: Mark[] } {
  const bare = bareTest(barePatch(ground, i, j), flower);
  const body = chunkThreads(i, j, { meadow: reads.meadow, bare, colour: (x, y) => footColour(ground, x, y) });
  return edgeGrass(i, j, body, { ...reads, bare, patch: ground });
}

/** How far a chunk's middle is from a place, art px. */
export const chunkAway = (i: number, j: number, x: number, y: number): number => Math.hypot((i + 0.5) * CHUNK.w - x, (j + 0.5) * CHUNK.h - y);


/** Root data from the finished ground: the red byte marks meadow or woodland, then path distance and clump height. */
export type RealRoot = (x: number, y: number) => number;

export function realChunk(i: number, j: number, ground: Patch, root: RealRoot, blocked: (x: number, y: number) => boolean): Thread[] {
  return whole(realChunkParts(i, j, ground, root, blocked));
}

/** a px of the real meadow where a blade is sown: its height, and whether it stands under trees (the sign) */
type Sow = (x: number, y: number) => number;

function sower(root: RealRoot, blocked: (x: number, y: number) => boolean): { drawn: Sow; asked: Sow } {
  const pack = 5;
  const asked = (x: number, y: number, cell = Math.floor((x + y % pack) / pack)): number => {
    const pixel = root(x, y);
    const distance = (pixel >>> 8) & 255;
    if (!distance) return 0;
    const woods = pixel >>> 16 === 128;
    const want = realHeight((pixel & 255) / 16, distance) * (0.72 + 0.5 * hash(cell, y, 291230)) * (woods ? 0.70 : 1);
    const h = Math.max(3, Math.min(REAL_MAX_HEIGHT, Math.round(want)));
    return woods ? -h : h;
  };
  const drawn = (x: number, y: number): number => {
    const pixel = root(x, y);
    const distance = (pixel >>> 8) & 255;
    if (!distance) return 0;
    // Correlate the recipe's draws across a small tuft. Four candidates
    // share each five-pixel cell, with a rotating gap and a jittered row.
    const cell = Math.floor((x + y % pack) / pack);
    const lane = (x + y % pack) % pack;
    const gap = Math.floor(hash(cell, y, 291228) * pack);
    const woods = pixel >>> 16 === 128;
    if (lane === gap || hash(cell, y, 291229) >= realDensity(realHeight((pixel & 255) / 16, distance)) * (woods ? 0.40 : 0.71) || blocked(x, y)) return 0;
    return asked(x, y, cell);
  };
  return { drawn, asked };
}

/** The room round a chunk whose tufts reach over its own ground: beside it, below it, where a tall blade is rooted, and above it by a hole that starts there. */
const FILL_ROOM = { side: 12, up: REAL_HOLE, down: REAL_MAX_HEIGHT + REAL_HOLE } as const;
/** a tuft on the chunk's grid with its room: its foot, height, picture, and whether it stands under trees */
interface Tuft { c: number; r: number; h: number; wood: boolean; shape: number }

/**
 * The places the draw left bare: each square of meadow `REAL_HOLE` px wide with no blade's px over it is given a tuft as wide as it is, from the bottom row up, so a tall gap is closed by few. `cover` holds the px
 * the tufts of the chunk and its room are drawn on at rest, `w` wide from (`x0`, `y0`). Answers the new tufts.
 */
function* fillHoles(cover: Uint8Array, w: number, x0: number, y0: number, grow: (c: number, r: number) => Tuft | undefined, root: RealRoot): Generator<void, Tuft[]> {
  const out: Tuft[] = [];
  /** how many bare rows of meadow stand in each column from this one down */
  const bare = new Uint8Array(w);
  for (let r = cover.length / w - 1; r >= 0; r--) {
    for (let c = 0; c < w; c++) bare[c] = cover[r * w + c] || !((root(x0 + c, y0 + r) >>> 8) & 255) ? 0 : Math.min(REAL_HOLE, bare[c]! + 1);
    let run = 0;
    for (let c = 0; c < w; c++) {
      run = bare[c] === REAL_HOLE ? run + 1 : 0;
      if (run < REAL_HOLE) continue;
      // rooted along the square's foot
      const t = grow(c - REAL_HOLE + 1, r + REAL_HOLE - 1);
      if (!t) continue;
      out.push(t);
      stand(cover, w, t);
      // the columns the blade stands in are counted again, and the row is gone on with from before them
      const from = Math.max(0, c - 2 * REAL_HOLE);
      for (let k = from; k <= Math.min(w - 1, c + REAL_HOLE); k++) for (let up = 0; up < bare[k]!; up++) if (cover[(r + up) * w + k]) bare[k] = up;
      run = 0;
      c = from - 1;
    }
    if (r % 8 === 0) yield;
  }
  return out;
}

/** A tuft's px, as they are drawn at rest, put on the grid. */
function stand(cover: Uint8Array, w: number, t: Tuft): void {
  for (const p of shapes().list[t.shape]!.px) {
    const c = t.c + p.d;
    if (t.r >= p.r && c >= 0 && c < w) cover[(t.r - p.r) * w + c] = 1;
  }
}

/** Yield between row bands when the main thread has to fill in for the worker. */
export function* realChunkParts(i: number, j: number, ground: Patch, root: RealRoot, blocked: (x: number, y: number) => boolean): Generator<void, Thread[]> {
  shapes();
  const out: Thread[] = [];
  const x0 = i * CHUNK.w;
  const y0 = j * CHUNK.h;
  const { drawn, asked } = sower(root, blocked);
  const { side, up } = FILL_ROOM;
  /** the grid's corner */
  const gx = x0 - side;
  const gy = y0 - up;
  const w = CHUNK.w + 2 * side;
  const rows = up + CHUNK.h + FILL_ROOM.down;
  const cover = new Uint8Array(w * rows);
  const row = new Int8Array(w);
  const own: Tuft[][] = Array.from({ length: rows }, () => []);
  const tuft = (c: number, r: number, h: number, mask: number, wood: boolean): Tuft =>
    ({ c, r, h, wood, shape: realShape(h, mask, Math.floor(hash(gx + c, gy + r, 291233) * REAL_LOOKS)) });
  // the room's tufts are gathered apart from the chunk's: they belong to the chunks beside it
  const spans = [[0, side], [side, side + CHUNK.w], [side + CHUNK.w, w]] as const;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < w; c++) row[c] = drawn(gx + c, gy + r);
    // Same foot row and height band. Every occupied bit is the exact sampled root of a blade.
    for (const [from, to] of spans) for (let k = from; k < to; k++) {
      const h = row[k]!;
      if (!h) continue;
      let mask = 1;
      let count = 1;
      let total = h;
      for (let d = 1; d <= REAL_SPAN && k + d < to && count < 4; d++) {
        const other = row[k + d]!;
        if (!other || Math.abs(other - h) > 2 || other < 0 !== h < 0) continue;
        row[k + d] = 0;
        mask |= 1 << d;
        count++;
        total += other;
      }
      const t = tuft(k, r, Math.round(Math.abs(total) / count), mask, h < 0);
      stand(cover, w, t);
      if (from === side) own[r]!.push(t);
    }
    if (r % 8 === 7) yield;
  }
  // a blade on every second px of a hole's foot, so one tuft holds dark and light; it is not gathered with the draw's, which stay as they were
  const patch = (c: number, r: number): Tuft | undefined => {
    let first = -1;
    let mask = 0;
    let h = 0;
    for (let k = c; k < c + REAL_HOLE; k += 2) {
      const own = blocked(gx + k, gy + r) ? 0 : asked(gx + k, gy + r);
      if (!own) continue;
      if (first < 0) [first, h] = [k, own];
      mask |= 1 << (k - first);
    }
    return first < 0 ? undefined : tuft(first, r, Math.abs(h), mask, h < 0);
  };
  for (const t of yield* fillHoles(cover, w, gx, gy, patch, root)) if (t.c >= side && t.c < side + CHUNK.w) own[t.r]!.push(t);
  let told: number = up;
  for (const { c, r: down, h, wood, shape } of own.slice(up, up + CHUNK.h).flat()) {
    if (down >= told + 8) {
      told = down;
      yield;
    }
    const x = gx + c;
    const y = gy + down;
    const q = ((y - ground.y) * ground.w + x - ground.x) * 4;
    // the picture holds each blade's own brightness under the brightest; the tuft adds a little of its own, and the light that rises from foot to tip
    const light = REAL_VALUE[1] * (0.93 + 0.14 * hash(x, y, 291231)) * (wood ? 0.82 : 1) / 0.81 / baseFactor(h, true);
    const rise = REAL_RISE[1] - REAL_RISE[0];
    const middle = REAL_RISE[0] + rise * midOf(shape);
    const r = ground.data[q]! * light * 0.925;
    const g = ground.data[q + 1]! * light * 0.946;
    const b = ground.data[q + 2]! * light * 0.96;
    out.push({
      x, y, h, shape,
      mean: [r * middle, g * middle, b * middle],
      span: [r * rise / CONTRAST, g * rise / CONTRAST, b * rise / CONTRAST],
    });
  }
  return out;
}
