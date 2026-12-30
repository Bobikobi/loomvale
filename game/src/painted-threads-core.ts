/**
 * The valley's thread grass, the pure part (no Phaser, no browser): where a thread stands, its shape and colour, which drawing layer it belongs to and where it cuts a body's feet. A thread is a soft
 * blade, wide at the foot and one art px at the tip, 4 to 14 px tall, in the mean colour of the painting's ground under its foot. Every thread is fixed in the world: it is made from its cell alone, so any part of the meadow can be
 * made on its own and always comes out the same. Units are art px from the picture's corner unless a name says world.
 */
import { DEEP_FULL, DEEP_H, DEEP_HIDE, DEEP_ROOT, deepAt, deepNow } from './grass-trial';
import { COPIED } from './nodedrawing';
import { NE, ORIGIN, fieldAt, hash, tooth, vnoise } from './painted-blades-core';
import { REAL_LOOKS, REAL_MAX_HEIGHT, REAL_SPAN, REAL_VALUE, REAL_FOOT } from './real-grass';

/** members to a chunk's slot: more than any chunk of the field grows (the test walks the land) */
export const SLOT = 768;
/** the pictures of what stands in the grass and may have threads in front of it: the kit's things (and every copy a painted land makes of them, COPIED), the painting's own pieces, their wind copies and rims, its wall strips and its trees */
export const STANDING = new RegExp(`^${COPIED}[^:]+:(props/(?!fog|grass)|items/|buildings/)|^painted:(?:(?:objects|wind|wind-low|lip|walls)@|woods$)`);
/** what lies on the ground, under the grass's own layer: dropped things, dig spots, loose props and the painting's flat pieces. No thread stands over one above its foot band */
export const LIES = new RegExp(`^${COPIED}[^:]+:(props/(?!fog|grass)|items/)|^painted:(objects|wind)@`);
/** How far north of a thing's foot (world px) a thread may be rooted and still stand in front of it. None for a piece cut from the painting: where a nearer one hides its trunk its bottom edge is leaves, and that row of slack put blades across them */
export const rowSlack = (key: string): number => (/^painted:(?:objects|wind|wind-low)@/.test(key) ? 0 : 1);
/** one candidate thread to a cell of this size */
export const CELL = { w: 4, h: 3 } as const;
/** the meadow is made and dropped in chunks of this size (a whole number of cells each way) */
export const CHUNK = { w: 128, h: 96 } as const;
/** the thread's height, px, in the field's tall patches and outside them */
export const TALL_H: readonly [number, number] = [8, 14];
export const SHORT_H: readonly [number, number] = [4, 7];
/** the most a thread's tip stands to a side by its own curve, at height 6 */
export const CURVE = 1.6;
/** the most a thread's tip stands to a side, px */
export const BEND_MOST = 4.5;
/** the share of cells that grow a thread, before the clumping noise (0.5 to 1.5 times this) */
export const DENSITY = 0.6;
/** how much of the ground's own light and dark a thread carries from its foot to its tip, as a factor */
export const CONTRAST = 1.2;
/** the lean frames either way (the blades' own count) */
export const LEAN = 2;
/** half the width of a thread's frame: the widest curve, rest lean and lean frame together */
export const HALF = 7;
/** tip offsets are made in steps of this, px: the shapes are a small fixed set */
const BEND_STEP = 0.5;

export interface Px {
  /** column offset from the foot */
  d: number;
  /** row, 0 at the foot */
  r: number;
  /** how much of the px the blade covers: all of it, or part (drawn see-through) */
  a: number;
  /** its own brightness, a share of the thread's tint (a tuft of the real meadow, where each blade has its own); white when absent */
  g?: number;
}

export interface Shape {
  /** rows, foot first: the column offset of each row's middle from the foot */
  dx: readonly number[];
  /** where the tip was asked to stand, px (dx rounds it) */
  bend: number;
  /** every px it lights, a row after a row, foot first */
  px: readonly Px[];
  /** the curved soft blade (wide at the foot), or the straight thread one px wide: the two kinds a place chooses between (`curvedAt`) */
  soft: boolean;
  real?: { roots: readonly number[]; left: number; width: number };
}

/** The share of a place's blades that are the curved soft kind, the rest straight: one value by area, so a border is a strip where the share goes from one to the other. Every place answers 1 for now; x, y in art px. */
export function curvedAt(_x: number, _y: number): number {
  return 1;
}

export interface Seed {
  /** the foot */
  x: number;
  y: number;
  h: number;
  /** index into `shapes()` */
  shape: number;
}

const LIT: unique symbol = Symbol('lit');

export interface Thread extends Seed {
  /** the ground round the foot: its mean colour and the difference between its light and its dark px, 0-255 per channel */
  mean: [number, number, number];
  span: [number, number, number];
  /** the last light it was coloured in and what that gave: the same light gives the same tints, so they are not worked out again (a symbol: not part of the thread's data) */
  [LIT]?: { f: number; v: [number, number] };
}

let spans: (readonly [number, number])[] | undefined;
/** how far a thread's tip swings to a side: a thread's columns take that much room past its own, and a petal is kept clear by it */
const SWAY = 2;
const REAL_SWAY = 10;
const SINGLE_ROOT = [0] as const;

/** The columns a thread's drawing takes, from its root (the right one excluded): two each side for the sway, more where it curves farther. */
export function spanOf(shape: number): readonly [number, number] {
  spans ??= shapes().list.map(({ px, real }) => {
    const sway = real ? REAL_SWAY : SWAY;
    return [Math.min(...px.map((p) => p.d)) - sway, Math.max(...px.map((p) => p.d)) + sway + 1] as const;
  });
  return spans[shape]!;
}

/** How much of a lying thing, from its foot up, the tufts rooted before it may cover: it sits in the meadow, and its upper half stays in sight. */
export const TUFT_COVER = 0.5;

/**
 * Whether a tuft of the real meadow stands over a lying thing and is left out: it is rooted on the thing, or a blade of it covers the thing's upper part. It is asked of the tuft's own px. Its box with the wind's
 * reach (`spanOf`) is three times as wide as the tuft, and asked of that every stone lay in a bald patch.
 */
export function tuftOver(t: Seed, hits: (x0: number, y0: number, x1: number, y1: number, upper?: boolean) => boolean): boolean {
  const { px, real } = shapes().list[t.shape]!;
  return (real?.roots ?? SINGLE_ROOT).some((d) => hits(t.x + d, t.y, t.x + d + 1, t.y + 1)) || px.some(({ d, r }) => hits(t.x + d, t.y - r, t.x + d + 1, t.y - r + 1, true));
}

/** A tuft's own px round its root: the columns and the rows up that `tuftOver` asks of, kept by its shape. */
const tuftReach = new WeakMap<object, { x0: number; x1: number; up: number }>();
function reachOf(shape: { px: readonly Px[]; real?: { roots: readonly number[] } }): { x0: number; x1: number; up: number } {
  let r = tuftReach.get(shape);
  if (!r) {
    const cols = [0, ...(shape.real?.roots ?? SINGLE_ROOT), ...shape.px.map((q) => q.d)];
    r = { x0: Math.min(...cols), x1: Math.max(...cols), up: Math.max(0, ...shape.px.map((q) => q.r)) };
    tuftReach.set(shape, r);
  }
  return r;
}

/** Whether a tuft's own px can come within `pad` art px of a thing's box: where they cannot, `tuftOver` says no, and is not asked. */
export function tuftNear(t: Seed, box: { x: number; y: number; w: number; h: number }, pad: number): boolean {
  const r = reachOf(shapes().list[t.shape]!);
  return t.x + r.x1 + 1 > box.x - pad && t.x + r.x0 < box.x + box.w + pad && t.y + 1 > box.y - pad && t.y - r.up < box.y + box.h + pad;
}

/** A thread's columns by row, to `bend` px at the tip: a straight thread rises and then curves (`power` 2), a soft blade curves along its whole length (`SOFT_POWER`). */
export function offsets(h: number, bend: number, power = 2): number[] {
  const out = new Array<number>(h);
  for (let r = 0; r < h; r++) {
    const u = r / Math.max(1, h - 1);
    out[r] = Math.round(bend * u ** power) || 0;
  }
  return out;
}

/** how far a seed's own curve and rest lean are widened into a blade's bend, and the least share of its height a blade bends by (plus its own share of `BEND_MORE`) */
const SOFT_POWER = 1.8;
const BEND_WIDEN = 1.4;
const BEND_LEAST = 0.26;
const BEND_MORE = 0.2;
const straightBend = (h: number): number => (CURVE * h) / 6 + h / 14;
const softBend = (h: number): number => Math.min(BEND_MOST, Math.max(straightBend(h) * BEND_WIDEN, h * (BEND_LEAST + BEND_MORE)));

/** the width of a blade's foot, px */
export const baseOf = (h: number): number => (h >= TALL_H[0] ? 2.4 : 1.8);

/** A blade's px: wide at the foot (`base`), one px at the tip, its middle on the curve of `offsets`. A px it covers most of is full, one it only touches in part is drawn see-through. */
export function bladePx(h: number, bend: number, base = baseOf(h)): Px[] {
  const out: Px[] = [];
  for (let r = 0; r < h; r++) {
    const u = r / Math.max(1, h - 1);
    const mid = 0.5 + bend * u ** SOFT_POWER;
    const wide = Math.max(0.6, base * (1 - u) ** 0.75 + 0.45);
    const lo = mid - wide / 2;
    const hi = mid + wide / 2;
    const before = out.length;
    for (let d = Math.floor(lo); d < Math.ceil(hi); d++) {
      const cover = Math.min(hi, d + 1) - Math.max(lo, d);
      if (cover >= 0.75) out.push({ d, r, a: 1 });
      else if (cover >= 0.3) out.push({ d, r, a: 0.5 });
    }
    if (out.length === before) out.push({ d: Math.floor(mid), r, a: 0.6 });
  }
  return out;
}

/** the tallest blade there is now, px */
export const topH = (): number => Math.max(realGrass ? REAL_MAX_HEIGHT : 0, (deepNow() === 'off' ? TALL_H[1] : DEEP_H[DEEP_H.length - 1]!));

/** The height of the blade a cell grows at a place: the field's tall patches, the short grass outside them, or a deep patch (a trial, off by default). */
export function heightAt(x: number, y: number, cx: number, cy: number): number {
  const lot = hash(cx, cy, 103);
  if (deepAt(x, y)) return DEEP_H[Math.floor(lot * DEEP_H.length)]!;
  const [lo, hi] = fieldAt(x + ORIGIN, y + ORIGIN) >= NE ? TALL_H : SHORT_H;
  return Math.round(lo + lot * (hi - lo));
}

let made: { list: Shape[]; of: Map<number, number>; top: number } | undefined;
let realGrass = false;
const realShapes = new Map<number, number>();

/** The same sheet indices in the grass worker and the renderer. */
export function setRealGrass(on: boolean): void {
  if (realGrass === on) return;
  realGrass = on;
  made = undefined;
  spans = undefined;
  mids.length = 0;
  realShapes.clear();
}

const realKey = (h: number, mask: number, look: number): number => (((h << (REAL_SPAN + 1)) | mask) * REAL_LOOKS) + look;
export function realShape(h: number, mask: number, look: number): number {
  return realShapes.get(realKey(h, mask, look))!;
}

/**
 * The px of one tuft: up to four blades on one foot row, each with its own brightness, height and side, laid one over another as they stand. A member of the layer has one tint, so what tells
 * one blade from the next is in the picture; `REAL_LOOKS` pictures of every tuft keep neighbours apart.
 */
function tuftPx(h: number, mask: number, look: number, roots: readonly number[]): Px[] {
  const ink = new Map<number, Px>();
  const draw = (i: number, salt: number): number => hash(h * 131 + mask, i * REAL_LOOKS + look, salt);
  const [low, high] = REAL_VALUE;
  // the looks share the range out between them, so a lone blade is not of one brightness by chance
  const order = roots.map((_, i) => i).sort((a, b) => draw(a, 291243) - draw(b, 291243));
  for (const i of order) {
    const value = (low + (high - low) * ((hash(h * 131 + mask, i, 291240) + look / REAL_LOOKS) % 1)) / high;
    const own = i === look % roots.length ? h : Math.max(3, h - Math.floor(draw(i, 291241) * 3));
    const bend = (2 * draw(i, 291242) - 1) * Math.min(3, own * 0.24);
    for (const p of bladePx(own, bend, own < 8 ? 1.5 : 2.1)) {
      const d = roots[i]! + p.d;
      const key = p.r * 32 + d;
      const was = ink.get(key);
      const under = (was?.a ?? 0) * (1 - p.a);
      const a = p.a + under;
      ink.set(key, { d, r: p.r, a, g: (value * p.a + (was?.g ?? 0) * under) / a });
    }
  }
  return [...ink.values()];
}
/** the shortest a sprout stands, px */
export const SPROUT_LOW = 2;
/** the widths a foot comes in: a whole blade's two, its two at the painted line, and the sprouts' (`Kind`) */
export const BASES: readonly number[] = [0.7, 1, 1.3, 1.6, 1.8, 2.1, 2.4];
/** the widths a sprout takes (places in `BASES`), and the tallest it stands: a tall blade at the painted line is this high */
const SPROUT_BASES: readonly number[] = [0, 1, 2, 3, 5];
export const SPROUT_HIGH = 12;
const LINE_BASES = [1.6, 2.1] as const;
/**
 * What a soft shape is: a blade of the patch (its lowest rows half see-through, so it grows out of the ground) or a sprout past the painted line (its bottom row full: the sprout's own
 * dark foot, with one half px beside it while it is 3 px or less).
 */
export type Kind = 'body' | 'sprout';
const bendKey = (h: number, step: number, soft: boolean, base: number, kind: Kind): number => ((((h * 64 + step + 32) * 8 + base) * 2 + (kind === 'sprout' ? 1 : 0)) * 2 + (soft ? 1 : 0));

/** a soft shape's px: a blade's, with its foot as its kind has it */
function softPx(h: number, bend: number, base: number, kind: Kind): Px[] {
  const px = bladePx(h, bend, base);
  if (kind === 'sprout' && h <= 3) {
    const side = bend > 0 ? -1 : 1;
    const out = px.map((p) => (p.r === 0 ? { ...p, a: 1 } : p));
    if (!out.some((p) => p.r === 0 && p.d === side)) out.push({ d: side, r: 0, a: 0.5 });
    return out;
  }
  const half = h >= TALL_H[0] ? 2 : 1;
  return px.map((p) => (p.r < half ? { ...p, a: p.a * 0.5 } : p));
}

/** Runs a work made in parts to its end. */
export function whole<T>(parts: Generator<void, T>): T {
  for (;;) {
    const p = parts.next();
    if (p.done) return p.value;
  }
}

/** Every shape a thread can take (each distinct one once) and the table from what it is to its place in the list. */
export function shapes(): { list: Shape[]; of: Map<number, number> } {
  return made?.top === topH() ? made : whole(shapeParts());
}

/** `shapes` made a height at a time, for the load: a part is the work between two yields. */
export function* shapeParts(): Generator<void, { list: Shape[]; of: Map<number, number> }> {
  const top = topH();
  if (made?.top === top) return made;
  const list: Shape[] = [];
  const of = new Map<number, number>();
  const seen = new Map<string, number>();
  const add = (h: number, step: number, soft: boolean, base: number, kind: Kind): void => {
    const bend = step * BEND_STEP;
    const dx = offsets(h, bend, soft ? SOFT_POWER : 2);
    const px = soft ? softPx(h, bend, BASES[base]!, kind) : dx.map((d, r) => ({ d, r, a: 1 }));
    const id = `${soft}:${h}:${px.map((p) => `${p.d}.${p.r}.${p.a}`).join(',')}`;
    let at = seen.get(id);
    if (at === undefined) {
      at = list.length;
      seen.set(id, at);
      list.push({ dx, bend, px, soft });
    }
    of.set(bendKey(h, step, soft, base, kind), at);
  };
  const steps = (most: number, each: (step: number) => void): void => {
    const n = Math.round(most / BEND_STEP);
    for (let step = -n; step <= n; step++) each(step);
  };
  for (let h = SPROUT_LOW; h <= TALL_H[1]; h++) {
    if (h >= SHORT_H[0]) {
      steps(straightBend(h), (step) => add(h, step, false, 0, 'body'));
      // a whole blade, and one at the painted line: a little shorter and narrower
      const whole = BASES.indexOf(baseOf(h));
      for (const base of [whole, BASES.indexOf(LINE_BASES[h >= TALL_H[0] ? 1 : 0])]) steps(softBend(h), (step) => add(h, step, true, base, 'body'));
    }
    if (h <= SPROUT_HIGH) for (const base of SPROUT_BASES) steps(Math.min(BEND_MOST, softBend(h)), (step) => add(h, step, true, base, 'sprout'));
    yield;
  }
  // the deep blades come last, so every other shape keeps its place in the list: whole soft blades only, at the few heights they stand
  if (deepNow() !== 'off') for (const h of DEEP_H) if (h > TALL_H[1]) steps(softBend(h), (step) => add(h, step, true, BASES.indexOf(baseOf(h)), 'body'));
  if (realGrass) for (let h = 3; h <= REAL_MAX_HEIGHT; h++) {
    for (let mask = 1; mask < 2 << REAL_SPAN; mask += 2) {
      const roots = Array.from({ length: REAL_SPAN + 1 }, (_, k) => k).filter((k) => mask & (1 << k));
      if (roots.length > 4) continue;
      for (let look = 0; look < REAL_LOOKS; look++) {
        const px = tuftPx(h, mask, look, roots);
        const left = Math.min(...px.map((p) => p.d));
        const right = Math.max(...px.map((p) => p.d));
        realShapes.set(realKey(h, mask, look), list.length);
        list.push({ dx: offsets(h, 0, 1.8), bend: 0, px, soft: true, real: { roots, left, width: right - left + 1 } });
      }
    }
    yield;
  }
  made = { list, of, top };
  return made;
}

/** The place in the list of a soft shape: `base` is taken to the nearest width there is, `bend` to the nearest step a shape of that height has. */
export function softShape(h: number, bend: number, base: number, kind: Kind): number {
  let at = 0;
  if (h > TALL_H[1]) at = BASES.indexOf(baseOf(h));
  else if (kind === 'body') at = BASES.indexOf(base <= (LINE_BASES[h >= TALL_H[0] ? 1 : 0] + baseOf(h)) / 2 ? LINE_BASES[h >= TALL_H[0] ? 1 : 0] : baseOf(h));
  else for (const k of SPROUT_BASES) if (Math.abs(BASES[k]! - base) < Math.abs(BASES[at]! - base)) at = k;
  const most = Math.round((kind === 'body' ? softBend(h) : Math.min(BEND_MOST, softBend(h))) / BEND_STEP);
  return shapes().of.get(bendKey(h, Math.max(-most, Math.min(most, Math.round(bend / BEND_STEP))), true, at, kind))!;
}

/** how far a blade's foot and tip are from its ground's own colour, as a factor: darker for a tall blade than a short one, a soft one lifted */
const BASE = 0.88;
const SHORT_BASE = 0.96;
const SOFT_LIFT = 1.05;
export const baseFactor = (h: number, soft: boolean): number => (h < TALL_H[0] ? SHORT_BASE : BASE) * (soft ? SOFT_LIFT : 1);

/** The shape of a blade of height `h` rooted at (x, y) that leans `own` px of itself. Where the place's share takes it (`lot`, 0 to 1), it is the soft blade: that bends along its whole length, to its own side, never less than a share of its height (`more`, 0 to 1). */
function shapeOf(x: number, y: number, h: number, own: number, lot: number, more: number, curved: typeof curvedAt): number {
  const soft = lot < curved(x, y);
  const side = own > 0 ? 1 : own < 0 ? -1 : more > 0.5 ? 1 : -1;
  const bend = soft ? side * Math.min(BEND_MOST, Math.max(Math.abs(own) * BEND_WIDEN, h * (BEND_LEAST + BEND_MORE * more))) : own;
  if (soft) return softShape(h, bend, baseOf(h), 'body');
  return shapes().of.get(bendKey(h, Math.round(bend / BEND_STEP), false, 0, 'body'))!;
}

/** The thread a cell grows, before the ground is asked anything; undefined for an empty cell. */
export function seedAt(cx: number, cy: number, curved: typeof curvedAt = curvedAt): Seed | undefined {
  const x = cx * CELL.w + Math.floor(hash(cx, cy, 101) * CELL.w);
  const y = cy * CELL.h + Math.floor(hash(cx, cy, 102) * CELL.h);
  const full = DENSITY * (0.5 + vnoise(x / 17, y / 17, 9));
  if (hash(cx, cy, 104) > (deepAt(x, y) ? Math.max(DEEP_FULL, full) : full)) return undefined;
  const h = heightAt(x, y, cx, cy);
  const curve = (hash(cx, cy, 105) * 2 - 1) * CURVE;
  const rest = hash(cx, cy, 106) * 2 - 1;
  const own = curve * (h / 6) + rest * (h / 14);
  return { x, y, h, shape: shapeOf(x, y, h, own, hash(cx, cy, 109), hash(cx, cy, 107), curved) };
}

/** A read of the painting's ground: RGBA bytes of a rectangle whose corner is (x, y). */
export interface Patch {
  x: number;
  y: number;
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

/** the sRGB curve of every byte: a chunk asks for it some fifty thousand times */
const LINEAR = Float64Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const labF = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** CIE L*a*b* (D65) of an sRGB colour. */
export function labOf(r: number, g: number, b: number): [number, number, number] {
  const lr = LINEAR[r] ?? 0;
  const lg = LINEAR[g] ?? 0;
  const lb = LINEAR[b] ?? 0;
  const x = labF((0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.95047);
  const y = labF(0.2126 * lr + 0.7152 * lg + 0.0722 * lb);
  const z = labF((0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Whether a ground colour is not grass: a pebble, bare earth or a painted flower (not green and not dark, or pale and grey). */
export function isBare(r: number, g: number, b: number): boolean {
  const [L, a, bb] = labOf(r, g, b);
  const chroma = Math.hypot(a, bb);
  return (a > -1 && L > 35) || (chroma < 22 && L > 45) || (L > 76 && chroma < 42);
}

/** isBare's answers, two bits a colour (0 not asked yet, 1 grass, 2 bare): a painting repeats its colours, and one chunk asks some nineteen thousand times. */
let known: Uint8Array | undefined;
function bareColour(r: number, g: number, b: number): number {
  known ??= new Uint8Array(1 << 22);
  const key = (r << 16) | (g << 8) | b;
  const at = key >> 2;
  const shift = (key & 3) * 2;
  let v = (known[at]! >> shift) & 3;
  if (!v) {
    v = isBare(r, g, b) ? 2 : 1;
    known[at] = known[at]! | (v << shift);
  }
  return v === 2 ? 1 : 0;
}

/** Whether a ground colour is a flower's head the petal test misses: a bright cream or yellow. One such px alone is a glint of the grass; two that touch are a head. */
export function isHead(r: number, g: number, b: number): boolean {
  return (r > 185 && g > 175 && b > 85) || (r > 215 && g > 180);
}

/** Whether a ground colour is a daisy's petal: pale and near to white, never a warm tan. */
export function isPetal(r: number, g: number, b: number): boolean {
  return Math.min(r, g, b) > 95 && Math.max(r, g, b) - Math.min(r, g, b) < 60 && g >= r - 10;
}

/**
 * The px of a patch that no thread may stand in or cross (1): bare px with at least three bare neighbours (a lone speck of the painting is not a pebble) and the px round them, and every
 * petal px, alone or not, with the px a swaying tip reaches to each side. The patch's outer two px are not to be trusted, so a caller reads that much more than it asks about.
 */
export function bareMask(p: Patch): Uint8Array {
  const { w, h, data } = p;
  const raw = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) raw[i] = bareColour(data[i * 4] ?? 0, data[i * 4 + 1] ?? 0, data[i * 4 + 2] ?? 0);
  const solid = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!raw[y * w + x]) continue;
      let n = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) n += raw[(y + j) * w + x + i]!;
      if (n >= 4) solid[y * w + x] = 1;
    }
  }
  const heads = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) heads[i] = isHead(data[i * 4] ?? 0, data[i * 4 + 1] ?? 0, data[i * 4 + 2] ?? 0) ? 1 : 0;
  const inHead = (x: number, y: number): boolean => {
    if (!heads[y * w + x]) return false;
    for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) if ((i !== x || j !== y) && heads[j * w + i]) return true;
    return false;
  };
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = (y * w + x) * 4;
      if (inHead(x, y) || isPetal(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0)) out.fill(1, y * w + Math.max(0, x - SWAY), y * w + Math.min(w, x + SWAY + 1));
      if (!solid[y * w + x]) continue;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const xx = x + i;
        const yy = y + j;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) out[yy * w + xx] = 1;
      }
    }
  }
  return out;
}

const near = new Int32Array(25);
const lumas = new Float64Array(25);

/** The ground's mean colour in the 5 x 5 px round a foot, and its eight lightest px less its eight darkest. */
export function footColour(p: Patch, x: number, y: number): { mean: [number, number, number]; span: [number, number, number] } {
  const d = p.data;
  let count = 0;
  for (let j = -2; j <= 2; j++) {
    const yy = y + j - p.y;
    if (yy < 0 || yy >= p.h) continue;
    for (let i = -2; i <= 2; i++) {
      const xx = x + i - p.x;
      if (xx < 0 || xx >= p.w) continue;
      const q = (yy * p.w + xx) * 4;
      const light = 0.3 * d[q]! + 0.6 * d[q + 1]! + 0.1 * d[q + 2]!;
      // kept sorted by light as they come
      let at = count++;
      for (; at > 0 && lumas[at - 1]! > light; at--) {
        lumas[at] = lumas[at - 1]!;
        near[at] = near[at - 1]!;
      }
      lumas[at] = light;
      near[at] = q;
    }
  }
  const mean: [number, number, number] = [0, 0, 0];
  const span: [number, number, number] = [0, 0, 0];
  const n = Math.min(8, count);
  for (let c = 0; c < 3; c++) {
    let all = 0;
    for (let k = 0; k < count; k++) all += d[near[k]! + c]!;
    let hi = 0;
    let lo = 0;
    for (let k = 0; k < n; k++) {
      lo += d[near[k]! + c]!;
      hi += d[near[count - 1 - k]! + c]!;
    }
    mean[c] = count ? all / count : 0;
    span[c] = n ? (hi - lo) / n : 0;
  }
  return { mean, span };
}

/** What the ground answers about a place. */
export interface GroundReads {
  /** whether grass grows at a px */
  meadow(x: number, y: number): boolean;
  /** whether a px is a pebble, bare earth or a flower (`bareMask`, and the painting's own flower clumps) */
  bare(x: number, y: number): boolean;
  colour(x: number, y: number): { mean: [number, number, number]; span: [number, number, number] };
}

/** Whether a blade would cross a bare px of the painting; a deep one is asked at its lowest rows alone. */
export function crosses(t: Seed, bare: GroundReads['bare']): boolean {
  const rows = t.h > TALL_H[1] ? DEEP_ROOT : Infinity;
  return shapes().list[t.shape]!.px.some(({ d, r }) => r < rows && bare(t.x + d, t.y - r));
}

/** The threads of one chunk, farthest first. */
export function chunkThreads(i: number, j: number, ground: GroundReads): Thread[] {
  const out: Thread[] = [];
  const cw = CHUNK.w / CELL.w;
  const ch = CHUNK.h / CELL.h;
  for (let cy = j * ch; cy < (j + 1) * ch; cy++) {
    for (let cx = i * cw; cx < (i + 1) * cw; cx++) {
      const s = seedAt(cx, cy);
      if (!s || !ground.meadow(s.x, s.y)) continue;
      if (crosses(s, ground.bare)) continue;
      out.push({ ...s, ...ground.colour(s.x, s.y) });
    }
  }
  return out.sort((a, b) => a.y - b.y);
}

/** the middle of a shape's rows, as `tints` reads it; a shape's own number, kept */
const mids: number[] = [];
export function midOf(shape: number): number {
  let mid = mids[shape];
  if (mid === undefined) {
    const dx = shapes().list[shape]!.dx;
    mid = 0;
    for (let r = 0; r < dx.length; r++) mid += r / Math.max(1, dx.length - 1);
    mid /= dx.length;
    mids[shape] = mid;
  }
  return mid;
}

/** A thread's two tints, foot and tip (0xrrggbb), at a light factor `f`: the ground's mean colour, darker at the foot and lighter at the tip by the ground's own spread. A thread's `mean` and `span` are set when it is made and never written after, so the pair kept with `f` stays true; the pair is shared by every ask at that `f` and is not to be written to. */
export function tints(t: Thread, f: number): [number, number] {
  const was = t[LIT];
  if (was && was.f === f) return was.v;
  const mid = midOf(t.shape);
  const at = (u: number): number => {
    let v = 0;
    for (let c = 0; c < 3; c++) v = v * 256 + Math.round(Math.max(0, Math.min(255, (t.mean[c]! + t.span[c]! * CONTRAST * (u - mid)) * f)));
    return v;
  };
  const lit: [number, number] = [at(0), at(1)];
  t[LIT] = { f, v: lit };
  return lit;
}

export interface AtlasFrame {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** the shape it draws, and its lean */
  shape: number;
  lean: number;
}

/** How far a frame of lean `k` moves a shape's rows to a side, foot row first. */
const leans = (k: number, h: number): number[] => Array.from({ length: h }, (_, r) => Math.round(k * (r / Math.max(1, h - 1)) ** 2) || 0);
const inFrame = (d: number): number => HALF + Math.max(-HALF, Math.min(HALF, d));

/** A frame's lit px: column in the frame, row from the foot, cover. */
export function framePx(f: AtlasFrame): { x: number; r: number; a: number }[] {
  const to = leans(f.lean, f.h);
  const shape = shapes().list[f.shape]!;
  return shape.px.map(({ d, r, a }) => ({ x: shape.real ? d - shape.real.left : inFrame(d + to[r]!), r, a }));
}

/** The name of a shape's frame at rest; its lean frames stand around it in the order -LEAN to LEAN, so the frame `k` places on is the lean `k`. */
export const restName = (shape: number): string => `${shape}:0`;

/** Every shape at every lean, packed in shelves on a sheet `width` wide, in the order the shader counts them in. */
export function atlasLayout(width: number): { w: number; h: number; frames: AtlasFrame[] } {
  const frames: AtlasFrame[] = [];
  let x = 0;
  let y = 0;
  let shelf = 0;
  shapes().list.forEach((s, id) => {
    const h = s.dx.length;
    const fw = s.real?.width ?? (2 * HALF + 1);
    const lean = s.real ? 0 : LEAN;
    for (let k = -lean; k <= lean; k++) {
      if (x + fw > width) {
        x = 0;
        y += shelf + 1;
        shelf = 0;
      }
      frames.push({ name: `${id}:${k}`, x, y, w: fw, h, shape: id, lean: k });
      x += fw + 1;
      shelf = Math.max(shelf, h);
    }
  });
  return { w: width, h: y + shelf, frames };
}

/** The sheet's px, RGBA: white (a tuft's blades each in its own grey), as see-through as the blade's cover there. The px of a frame never share a place, and frames never touch, so each is written once. */
export function atlasPixels(a: ReturnType<typeof atlasLayout>): Uint8ClampedArray<ArrayBuffer> {
  return whole(atlasParts(a));
}

/** how many frames of the sheet one part of the load writes, or names */
export const ATLAS_PART = 600;

/** `atlasPixels` made `ATLAS_PART` frames at a time, for the load. */
export function* atlasParts(a: ReturnType<typeof atlasLayout>): Generator<void, Uint8ClampedArray<ArrayBuffer>> {
  // a px as one word: white, its cover the highest byte (the bytes of a word lie lowest first on everything a browser runs on)
  const d = new Uint32Array(a.w * a.h);
  const list = shapes().list;
  for (const [n, f] of a.frames.entries()) {
    if (n && n % ATLAS_PART === 0) yield;
    const to = leans(f.lean, f.h);
    const foot = (f.y + f.h - 1) * a.w + f.x;
    const shape = list[f.shape]!;
    for (const p of shape.px) {
      const x = shape.real ? p.d - shape.real.left : inFrame(p.d + to[p.r]!);
      const g = p.g === undefined ? 255 : Math.round(p.g * 255);
      d[foot - p.r * a.w + x] = ((Math.round(p.a * 255) << 24) | (g * 0x010101)) >>> 0;
    }
  }
  return new Uint8ClampedArray(d.buffer);
}

/** A thread that stands in front of some sprites it overlaps (the nearest of them at depth `lb`) and behind others (the farthest at `ub`): its layer's depth lies strictly between. */
export interface Window {
  lb: number;
  ub: number;
}

/**
 * One more sprite a thread overlaps, at `depth`: the thread stands in front of it (`before`) or behind it. One it is behind that also covers its root hides where it grows (`buried`):
 * such a thread is lifted over nothing, or its tip would show by itself across whatever lies farther, as blades in a tree's crown.
 * `skirt`: the sprite is a plant whose ferns lie before its trunk's row. One rooted on the ferns is in front of that row and still grows under them, so it is buried too.
 */
export function meet(w: Window & { buried?: boolean }, depth: number, before: boolean, coversRoot: () => boolean, skirt = false): void {
  if (before) {
    w.lb = Math.max(w.lb, depth);
    if (skirt) w.buried ||= coversRoot();
  } else {
    w.ub = Math.min(w.ub, depth);
    w.buried ||= coversRoot();
  }
}

/**
 * The fewest drawing layers that keep every item on the right side of every sprite it overlaps: each item takes a layer whose depth lies strictly inside its window. An item with no `ub` is in
 * front of everything it meets. Returns the layers, farthest first; an item with no window left (lb >= ub) takes none.
 */
export function stabLayers<T extends Window>(items: readonly T[], eps = 1e-4): { depth: number; items: T[] }[] {
  const need = items.filter((q) => q.lb < q.ub).sort((a, b) => a.ub - b.ub || a.lb - b.lb);
  const out: { depth: number; items: T[] }[] = [];
  let point = -Infinity;
  let low = -Infinity;
  const close = (): void => {
    const g = out[out.length - 1];
    if (g) g.depth = Math.min(point, low + eps);
  };
  for (let n = 0; n < need.length; n++) {
    const q = need[n]!;
    if (out.length && q.lb < point && point < q.ub) {
      out[out.length - 1]!.items.push(q);
      low = Math.max(low, q.lb);
      continue;
    }
    close();
    point = q.ub === Infinity ? Math.max(...need.slice(n).map((r) => r.lb)) + eps : q.ub - Math.min(eps, (q.ub - q.lb) / 2);
    low = q.lb;
    out.push({ depth: 0, items: [q] });
  }
  close();
  return out;
}

/**
 * Which sheet each group of front threads is written into: the largest group chooses first, and takes the smallest free sheet that holds it (its own place's when that is as small).
 * By place alone, a large group that moved one place along had a sheet made for it, 4 to 7 ms, beside the one it had left. -1 where no free sheet is large enough.
 */
export function pickSheets(sizes: readonly number[], needs: readonly number[]): number[] {
  const free = new Set(sizes.keys());
  const out = needs.map(() => -1);
  for (const n of [...needs.keys()].sort((a, b) => needs[b]! - needs[a]! || a - b)) {
    let best = -1;
    for (const k of free) if (sizes[k]! >= needs[n]! && (best < 0 || sizes[k]! < sizes[best]! || (sizes[k] === sizes[best] && k === n))) best = k;
    if (best < 0) continue;
    free.delete(best);
    out[n] = best;
  }
  return out;
}

/** how far from her feet a tool in the hand reaches, art px either way: one tile */
export const HELD_REACH = 64;

/**
 * The threads that may not be laid over the tool in her hand: they stand in front of a thing behind her (their window opens below `depth` and closes over it) and reach her or the tool. Any place in a
 * window is right for the thread, but the layer they share takes the depth of the foremost thing one of them needs, which is over the tool.
 */
export function overHeld<T extends Window & { t: Pick<Seed, 'x' | 'y' | 'h'> }>(items: readonly T[], held: { ax: number; ay: number; depth: number }): T[] {
  return items.filter(({ lb, ub, t }) => lb < held.depth && ub > held.depth && Math.abs(t.x - held.ax) <= HELD_REACH + HALF && t.y >= held.ay - HELD_REACH && t.y - t.h <= held.ay + HELD_REACH);
}

/** how far past a mover's half width the shader looks for a thread's root, art px (VERT_CUT in painted-threads.ts) */
export const CUT_SIDE = 3;

/** The box of the tool in her hand, art px. */
export interface ToolBox { x0: number; y0: number; x1: number; y1: number }

/**
 * Writes into `movers` the boxes whose threads the layer over her feet leaves out while a tool is in her hand, and returns how many: every thread that can reach the tool, in the columns beside her body
 * alone. In her own columns the grass goes on covering her feet, and a tool is drawn behind her there. Each is the shader's mover, in world px from the land's corner `x`, `y` (`art` art px a world px).
 */
export function toolCuts(movers: Float32Array, tool: ToolBox, body: { ax: number; hw: number }, x: number, y: number, art: number): number {
  const foot = tool.y1 + topH();
  let n = 0;
  for (let side = 0; side < 2; side++) {
    const a = side ? Math.max(tool.x0, body.ax + body.hw + CUT_SIDE) : tool.x0;
    const b = side ? tool.x1 : Math.min(tool.x1, body.ax - body.hw - CUT_SIDE);
    if (b <= a) continue;
    movers[4 * n] = x + (a + b) / 2 / art;
    movers[4 * n + 1] = y + foot / art;
    movers[4 * n + 2] = (b - a) / 2 / art;
    movers[4 * n + 3] = (foot - tool.y0) / art;
    n++;
  }
  return n;
}

/** The thread's lit column at its tip, from its foot's. */
const tipDx = (shape: number): number => {
  const dx = shapes().list[shape]!.dx;
  return dx[dx.length - 1]!;
};

/** The band of feet that cut a body, px either side of its own foot row, and how far to a side a tip counts for a column. */
export const EDGE = { band: 3, side: 3, reach: 15, short: 0.75, gap: 10 } as const;

/**
 * How much of the `rows` px over the feet grass must fill for the tall threads to hide a leg: none under `none`, their whole height from `field` on. A thread counts less and less over the last
 * `side` px to a side and over the first `deep` px it stands before the band's far row, so the cut does not jump as a step brings one thread more.
 */
export const FILL = { rows: 8, side: 20, deep: 6, none: 0.1, field: 0.3 } as const;

/** The share of the px over a body's feet that grass standing at them or before them fills (threads that overlap count twice). */
export function grassBefore(threads: Iterable<Seed>, body: { ax: number; ay: number; hw: number }): number {
  let sum = 0;
  for (const t of threads) {
    const over = Math.min(FILL.rows, t.h - (t.y - body.ay));
    const deep = Math.min(1, (t.y - (body.ay - EDGE.band - 1)) / FILL.deep);
    if (over <= 0 || deep <= 0) continue;
    const { dx, real } = shapes().list[t.shape]!;
    for (const root of real?.roots ?? SINGLE_ROOT) {
      const off = Math.abs(t.x + root + dx[dx.length >> 1]! - body.ax);
      const side = Math.min(1, (body.hw + FILL.side / 2 - off) / FILL.side);
      if (side > 0) sum += over * deep * side;
    }
  }
  return sum / (FILL.rows * (2 * body.hw + 1));
}

let edgeAt = new Float64Array(256);
let edgeHid = new Float64Array(256);
let edgeVals = new Float64Array(1024);
let edgeStart = new Int32Array(64);
let edgeFill = new Int32Array(64);
let edgeHides = new Float64Array(64);
let edgeGround = new Float64Array(0);
const grown = <T extends Int32Array | Float64Array>(a: T, to: number): T => {
  const out = new (a.constructor as new (n: number) => T)(Math.max(to, a.length * 2));
  out.set(a);
  return out;
};

/**
 * Where the threads cut a body standing at (ax, ay) with half feet `hw`: per art column from `x0`, the first hidden row, Infinity where no grass stands. The line is the threads' own: per column
 * the middle height of the threads that stand beside the feet there (a short thread counts for three quarters of its height: the short grass hides about 4 px, the tall about 11). A creature's
 * hide goes no higher than `capH`. The line is ragged by the world's own teeth. A column no thread stands beside takes the height of the columns on its two sides (a field has holes, and a leg must
 * not show through one); with grass on one side only, as at a path's rim, it stays bare. undefined where no thread stands by the feet. `stood`: the threads that stand in front of a wall or a
 * tree, each with that piece's ground row: over that row the piece lies behind a cut, not grass, so beside such a thread no cut reaches over it, whatever stands to its sides, nor higher than the short grass's.
 * Tall threads hide a walker's leg by as much of their height as grass fills the place (`grassBefore`): two of them alone, or a field's hole round a flower, hide no shin, for the bare ground
 * stood under the cut. For that the threads rooted up to `TALL_H` before the feet are asked too.
 * `deep`: the body stands in deep grass: its ground point lies in a patch, or a blade of one is among those that cut the feet (at a rim one may hold without the other).
 */
export function threadEdge(
  threads: readonly Seed[],
  body: { ax: number; ay: number; hw: number },
  capH?: number,
  stood: readonly (readonly [Seed, number])[] = [],
): { x0: number; tips: Float32Array; high: number; deep: boolean } | undefined {
  const reach = Math.ceil(body.hw) + EDGE.reach;
  const x0 = Math.floor(body.ax) - reach;
  const w = 2 * reach + 1;
  // what hides at each column: the heights of the threads beside it, kept in buffers the next call reuses (no list per column)
  let n = 0;
  let full = capH === undefined ? -1 : 1;
  let deep = false;
  for (const t of threads) {
    if (Math.abs(t.y - body.ay) > EDGE.band) continue;
    const tall = t.h > SHORT_H[1];
    if (tall && full < 0) full = Math.min(1, Math.max(0, (grassBefore(threads, body) - FILL.none) / (FILL.field - FILL.none)));
    const tip = tipDx(t.shape);
    const roots = realGrass ? shapes().list[t.shape]!.real?.roots ?? SINGLE_ROOT : SINGLE_ROOT;
    for (const root of roots) {
      const inDeep = tall && deepAt(t.x + root, t.y);
      const hid = t.h * (tall ? full * (inDeep ? DEEP_HIDE : 1) : EDGE.short);
      if (hid < 1) continue;
      const at = t.x + root + tip - x0;
      if (at < -EDGE.side || at >= w + EDGE.side) continue;
      if (inDeep && Math.abs(at + x0 - body.ax) <= body.hw + EDGE.side) deep = true;
      if (n === edgeAt.length) {
        edgeAt = grown(edgeAt, n * 2);
        edgeHid = grown(edgeHid, n * 2);
      }
      edgeAt[n] = at;
      edgeHid[n++] = hid;
    }
  }
  if (edgeStart.length < w + 1) edgeStart = new Int32Array(w + 1);
  const start = edgeStart;
  start.fill(0, 0, w + 1);
  for (let k = 0; k < n; k++) for (let c = Math.max(0, edgeAt[k]! - EDGE.side); c <= Math.min(w - 1, edgeAt[k]! + EDGE.side); c++) start[c + 1]!++;
  for (let c = 0; c < w; c++) start[c + 1]! += start[c]!;
  if (edgeVals.length < start[w]!) edgeVals = grown(edgeVals, start[w]!);
  if (edgeFill.length < w) edgeFill = new Int32Array(w);
  edgeFill.fill(0, 0, w);
  for (let k = 0; k < n; k++) for (let c = Math.max(0, edgeAt[k]! - EDGE.side); c <= Math.min(w - 1, edgeAt[k]! + EDGE.side); c++) edgeVals[start[c]! + edgeFill[c]!++] = edgeHid[k]!;
  const ceiling = capH === undefined ? -Infinity : body.ay - capH;
  const amp = capH === undefined ? 3 : Math.max(1, Math.min(3, Math.floor(capH / 3)));
  const tips = new Float32Array(w).fill(Infinity);
  let high = Infinity;
  if (edgeHides.length < w) edgeHides = new Float64Array(w);
  const hides = edgeHides;
  // the middle of each column's heights (NaN where none stands): the list sorted in place, the same middle as sorting a list of its own
  for (let c = 0; c < w; c++) {
    const lo = start[c]!;
    const hi = start[c + 1]!;
    if (hi === lo) {
      hides[c] = NaN;
      continue;
    }
    if (hi - lo > 24) edgeVals.subarray(lo, hi).sort();
    else for (let i = lo + 1; i < hi; i++) {
      const v = edgeVals[i]!;
      let j = i - 1;
      while (j >= lo && edgeVals[j]! > v) edgeVals[j + 1] = edgeVals[j--]!;
      edgeVals[j + 1] = v;
    }
    hides[c] = edgeVals[lo + ((hi - lo) >> 1)]!;
  }
  // the highest row a cut may reach at each column: a piece whose ground lies at the feet or below them is not behind the cut and holds nothing
  if (edgeGround.length < w) edgeGround = new Float64Array(w);
  const ground = edgeGround;
  ground.fill(-Infinity, 0, w);
  for (const [t, row] of stood) {
    if (Math.abs(t.y - body.ay) > EDGE.band || row + 1 >= body.ay) continue;
    const at = t.x + tipDx(t.shape) - x0;
    for (let c = Math.max(0, at - EDGE.side); c <= Math.min(w - 1, at + EDGE.side); c++) ground[c] = Math.max(ground[c]!, row + 1);
  }
  // a hole of up to `gap` columns with grass on both its sides is bridged, from one side's height to the other's
  for (let c = 1, last = Number.isNaN(hides[0]!) ? -1 : 0; c < w; c++) {
    const right = hides[c]!;
    if (Number.isNaN(right)) continue;
    const wide = c - last - 1;
    if (last >= 0 && wide > 0 && wide <= EDGE.gap) {
      const left = hides[last]!;
      for (let k = 1; k <= wide; k++) hides[last + k] = left + ((right - left) * k) / (wide + 1);
      const [from, to] = [ground[last]!, ground[c]!];
      if (from > -Infinity && to > -Infinity) for (let k = 1; k <= wide; k++) ground[last + k] = from + ((to - from) * k) / (wide + 1);
    }
    last = c;
  }
  for (let c = 0; c < w; c++) {
    if (Number.isNaN(hides[c]!)) continue;
    // the blades by the walker's feet lie down (real-grass.ts): what stands before them is drawn over her, blade by blade, and the cut takes her soles alone
    if (realGrass && capH === undefined) hides[c] = Math.min(hides[c]!, REAL_FOOT.cut);
    // at the foot of a wall or a tree a tall thread stands alone, not in a field: it hides no more than the short grass does
    const hidden = ground[c]! > -Infinity ? Math.min(hides[c]!, SHORT_H[1] * EDGE.short) : hides[c]!;
    tips[c] = Math.max(body.ay - hidden, ceiling) + tooth(x0 + c, amp) - 1;
    tips[c] = Math.max(tips[c]!, ground[c]!);
    high = Math.min(high, tips[c]!);
  }
  return Number.isFinite(high) ? { x0, tips, high, deep: deep || deepAt(body.ax, body.ay) } : undefined;
}

/**
 * The short threads stood along a lying thing's lower edge (a log): one every `LOG_STEP` columns of its foot, a short thread of the field's own shapes rooted on the edge. `feet` are the columns'
 * lowest rows. `salt` keeps two logs apart.
 */
export const LOG_STEP = 3;
export function skirtSeeds(feet: readonly (readonly [number, number])[]): Seed[] {
  const out: Seed[] = [];
  for (const [x, y] of feet) {
    if (hash(x, y, 111) * LOG_STEP >= 1) continue;
    const h = Math.round(SHORT_H[0] + hash(x, y, 112) * (SHORT_H[1] - SHORT_H[0]));
    const bend = (hash(x, y, 113) * 2 - 1) * CURVE * (h / 6);
    out.push({ x, y: y + Math.floor(hash(x, y, 114) * 2), h, shape: shapeOf(x, y, h, bend, hash(x, y, 115), hash(x, y, 116), curvedAt) });
  }
  return out;
}

/** A standing figure's two feet in its picture's mask: the half of its lowest `FEET_ROWS` rows on either side, each foot's middle column at its sole and how many rows the sole lies over the lowest one. */
const FEET_ROWS = 12;
const SOLE_ROWS = 3;
export function solesOf(m: { w: number; h: number; d: Uint8Array }): readonly { x: number; up: number }[] | undefined {
  const lowest = (x0: number, x1: number, from: number): number => {
    for (let y = from; y >= 0; y--) for (let x = x0; x < x1; x++) if (m.d[y * m.w + x]) return y;
    return -1;
  };
  const foot = lowest(0, m.w, m.h - 1);
  if (foot < 0) return undefined;
  let l = m.w;
  let r = -1;
  for (let y = Math.max(0, foot - FEET_ROWS + 1); y <= foot; y++) for (let x = 0; x < m.w; x++) if (m.d[y * m.w + x]) {
    l = Math.min(l, x);
    r = Math.max(r, x);
  }
  const mid = (l + r + 1) >> 1;
  return ([[l, Math.max(l + 1, mid)], [mid, r + 1]] as const).map(([x0, x1]) => {
    const y = lowest(x0, x1, foot);
    let sum = 0;
    let n = 0;
    for (let row = Math.max(0, y - SOLE_ROWS + 1); row <= y; row++) for (let x = x0; x < x1; x++) if (m.d[row * m.w + x]) {
      sum += x + 0.5;
      n++;
    }
    return { x: sum / n, up: foot - y };
  });
}

/** A body that bends the grass, or a place it has just left: the spot and how strongly it still bends (1 while the body is there). */
export interface Bend {
  x: number;
  y: number;
  k: number;
}

/**
 * The spring back behind a walker: the places it has just left keep bending, ever less (the blades' own time to come back). The shader has no memory, so the memory is here: a sample every `every`
 * seconds while the walker moves; its strength runs down to nothing where the blades' own time would leave `least` of it, so the last of it is no jump. `t` is in seconds.
 */
export class Trail {
  private readonly left: { x: number; y: number; at: number; k: number }[] = [];
  private last?: { x: number; y: number; at: number; k: number };
  /** what a step answers, written over by the next: a walk makes no new object for it */
  private readonly out: Bend[] = [];
  private readonly spare: Bend[] = [];
  constructor(private readonly back = 0.2, private readonly every = 0.08, private readonly least = 0.15) {}

  /** `k`: how hard it presses there now (a foot in the air, 0) */
  step(x: number, y: number, t: number, k = 1): Bend[] {
    const last = this.last;
    if (!last) this.last = { x, y, at: t, k };
    else if (t - last.at >= this.every) {
      if (Math.hypot(x - last.x, y - last.y) >= 1) this.left.unshift(last);
      this.last = { x, y, at: t, k };
    }
    const out = this.out;
    while (out.length) this.spare.push(out.pop()!);
    this.put(x, y, k);
    for (let i = 0; i < this.left.length; i++) {
      const s = this.left[i]!;
      // it left the place a sample after it stood there
      const left = Math.exp(-Math.max(0, t - s.at - this.every) / this.back);
      if (left < this.least) {
        this.left.length = i;
        break;
      }
      this.put(s.x, s.y, (s.k * (left - this.least)) / (1 - this.least));
    }
    return out;
  }

  private put(x: number, y: number, k: number): void {
    const b = this.spare.pop() ?? { x: 0, y: 0, k: 0 };
    b.x = x;
    b.y = y;
    b.k = k;
    this.out.push(b);
  }
}

/** Keeps a cache to `cap` entries, the oldest put in going first; an entry `keep` says yes to is never dropped, even past the cap. */
export function trimKept<K, V>(kept: Map<K, V>, cap: number, keep: (v: V) => boolean): void {
  for (const [k, v] of kept) {
    if (kept.size <= cap) return;
    if (!keep(v)) kept.delete(k);
  }
}

/** Runs a job made of yields for `ms` of the clock and at least one step of it; true when it is finished. */
export function runFor(job: Iterator<unknown>, ms: number, now: () => number): boolean {
  const end = now() + ms;
  do {
    if (job.next().done) return true;
  } while (now() < end);
  return false;
}
