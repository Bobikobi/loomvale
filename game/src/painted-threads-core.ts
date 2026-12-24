/**
 * The valley's thread grass, the pure part (no Phaser, no browser): where a thread stands, its shape and colour, which drawing layer it belongs to and where it cuts a body's feet. A thread is one
 * art px wide, 4 to 14 px tall, in the mean colour of the painting's ground under its foot. Every thread is fixed in the world: it is made from its cell alone, so any part of the meadow can be
 * made on its own and always comes out the same. Units are art px from the picture's corner unless a name says world.
 */
import { NE, ORIGIN, fieldAt, hash, tooth, vnoise } from './painted-blades-core';

/** members to a chunk's slot: more than any chunk of the field grows (the test walks the land) */
export const SLOT = 768;
/** the pictures of what stands in the grass and may have threads in front of it: the kit's things (barked copies too), the painting's own pieces, their wind copies and rims, its wall strips and its trees */
export const STANDING = /^(?:(?:bark|cut)\d*:)?[^:]+:(props\/(?!fog|grass)|items\/|buildings\/)|^painted:(?:(?:objects|wind|wind-low|lip|walls)@|woods$)/;
/** what lies on the ground, under the grass's own layer: dropped things, dig spots, loose props and the painting's flat pieces. No thread stands over one above its foot band */
export const LIES = /^(?:(?:bark|cut)\d*:)?[^:]+:(props\/(?!fog|grass)|items\/)|^painted:(objects|wind)@/;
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
/** the share of cells that grow a thread, before the clumping noise (0.5 to 1.5 times this) */
export const DENSITY = 0.6;
/** how much of the ground's own light and dark a thread carries from its foot to its tip, as a factor */
export const CONTRAST = 2.2;
/** the lean frames either way (the blades' own count) */
export const LEAN = 2;
/** half the width of a thread's frame: the widest curve, rest lean and lean frame together */
export const HALF = 7;
/** tip offsets are made in steps of this, px: the shapes are a small fixed set */
const BEND_STEP = 0.5;

export interface Shape {
  /** rows, foot first: the column offset of each from the foot */
  dx: readonly number[];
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

/** The columns a thread's drawing takes, from its root (the right one excluded): two each side for the sway, more where it curves farther. */
export function spanOf(shape: number): readonly [number, number] {
  spans ??= shapes().list.map(({ dx }) => [Math.min(...dx) - SWAY, Math.max(...dx) + SWAY + 1] as const);
  return spans[shape]!;
}

/** A thread's columns by row: it rises straight and curves to `bend` px at the tip. */
export function offsets(h: number, bend: number): number[] {
  const out = new Array<number>(h);
  for (let r = 0; r < h; r++) {
    const u = r / Math.max(1, h - 1);
    out[r] = Math.round(bend * u * u) || 0;
  }
  return out;
}

const maxBend = (h: number): number => (CURVE * h) / 6 + h / 14;

let made: { list: Shape[]; of: Map<number, number> } | undefined;
const bendKey = (h: number, step: number): number => h * 64 + step + 32;

/** Every shape a thread can take (each distinct one once) and the table from a height and a bend to its place in the list. */
export function shapes(): { list: Shape[]; of: Map<number, number> } {
  if (made) return made;
  const list: Shape[] = [];
  const of = new Map<number, number>();
  const seen = new Map<string, number>();
  for (let h = SHORT_H[0]; h <= TALL_H[1]; h++) {
    const n = Math.round(maxBend(h) / BEND_STEP);
    for (let step = -n; step <= n; step++) {
      const dx = offsets(h, step * BEND_STEP);
      const id = dx.join(',');
      let at = seen.get(id);
      if (at === undefined) {
        at = list.length;
        seen.set(id, at);
        list.push({ dx });
      }
      of.set(bendKey(h, step), at);
    }
  }
  made = { list, of };
  return made;
}

/** The thread a cell grows, before the ground is asked anything; undefined for an empty cell. */
export function seedAt(cx: number, cy: number): Seed | undefined {
  const x = cx * CELL.w + Math.floor(hash(cx, cy, 101) * CELL.w);
  const y = cy * CELL.h + Math.floor(hash(cx, cy, 102) * CELL.h);
  if (hash(cx, cy, 104) > DENSITY * (0.5 + vnoise(x / 17, y / 17, 9))) return undefined;
  const [lo, hi] = fieldAt(x + ORIGIN, y + ORIGIN) >= NE ? TALL_H : SHORT_H;
  const h = Math.round(lo + hash(cx, cy, 103) * (hi - lo));
  const curve = (hash(cx, cy, 105) * 2 - 1) * CURVE;
  const rest = hash(cx, cy, 106) * 2 - 1;
  const bend = curve * (h / 6) + rest * (h / 14);
  return { x, y, h, shape: shapes().of.get(bendKey(h, Math.round(bend / BEND_STEP)))! };
}

/** A read of the painting's ground: RGBA bytes of a rectangle whose corner is (x, y). */
export interface Patch {
  x: number;
  y: number;
  w: number;
  h: number;
  data: ArrayLike<number>;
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
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = (y * w + x) * 4;
      if (isPetal(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0)) out.fill(1, y * w + Math.max(0, x - SWAY), y * w + Math.min(w, x + SWAY + 1));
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

/** The threads of one chunk, farthest first. */
export function chunkThreads(i: number, j: number, ground: GroundReads): Thread[] {
  const out: Thread[] = [];
  const list = shapes().list;
  const cw = CHUNK.w / CELL.w;
  const ch = CHUNK.h / CELL.h;
  for (let cy = j * ch; cy < (j + 1) * ch; cy++) {
    for (let cx = i * cw; cx < (i + 1) * cw; cx++) {
      const s = seedAt(cx, cy);
      if (!s || !ground.meadow(s.x, s.y)) continue;
      if (list[s.shape]!.dx.some((d, r) => ground.bare(s.x + d, s.y - r))) continue;
      out.push({ ...s, ...ground.colour(s.x, s.y) });
    }
  }
  return out.sort((a, b) => a.y - b.y);
}

/** the middle of a shape's rows, as `tints` reads it; a shape's own number, kept */
const mids: number[] = [];
function midOf(shape: number): number {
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
  /** the frame's lit columns, foot row first */
  cols: number[];
}

/** The name of a shape's frame at rest; its lean frames stand around it in the order -LEAN to LEAN, so the frame `k` places on is the lean `k`. */
export const restName = (shape: number): string => `${shape}:0`;

/** Every shape at every lean, packed in shelves on a sheet `width` wide, in the order the shader counts them in. */
export function atlasLayout(width: number): { w: number; h: number; frames: AtlasFrame[] } {
  const fw = 2 * HALF + 1;
  const frames: AtlasFrame[] = [];
  let x = 0;
  let y = 0;
  let shelf = 0;
  shapes().list.forEach((s, id) => {
    const h = s.dx.length;
    for (let k = -LEAN; k <= LEAN; k++) {
      if (x + fw > width) {
        x = 0;
        y += shelf + 1;
        shelf = 0;
      }
      const cols = s.dx.map((d, r) => HALF + Math.max(-HALF, Math.min(HALF, d + (Math.round(k * (r / Math.max(1, h - 1)) ** 2) || 0))));
      frames.push({ name: `${id}:${k}`, x, y, w: fw, h, cols });
      x += fw + 1;
      shelf = Math.max(shelf, h);
    }
  });
  return { w: width, h: y + shelf, frames };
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
    const dx = shapes().list[t.shape]!.dx;
    const off = Math.abs(t.x + dx[dx.length >> 1]! - body.ax);
    const side = Math.min(1, (body.hw + FILL.side / 2 - off) / FILL.side);
    if (side > 0) sum += over * deep * side;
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
 */
export function threadEdge(
  threads: readonly Seed[],
  body: { ax: number; ay: number; hw: number },
  capH?: number,
  stood: readonly (readonly [Seed, number])[] = [],
): { x0: number; tips: Float32Array; high: number } | undefined {
  const reach = Math.ceil(body.hw) + EDGE.reach;
  const x0 = Math.floor(body.ax) - reach;
  const w = 2 * reach + 1;
  // what hides at each column: the heights of the threads beside it, kept in buffers the next call reuses (no list per column)
  let n = 0;
  let full = capH === undefined ? -1 : 1;
  for (const t of threads) {
    if (Math.abs(t.y - body.ay) > EDGE.band) continue;
    const tall = t.h > SHORT_H[1];
    if (tall && full < 0) full = Math.min(1, Math.max(0, (grassBefore(threads, body) - FILL.none) / (FILL.field - FILL.none)));
    const hid = t.h * (tall ? full : EDGE.short);
    if (hid < 1) continue;
    const at = t.x + tipDx(t.shape) - x0;
    if (at < -EDGE.side || at >= w + EDGE.side) continue;
    if (n === edgeAt.length) {
      edgeAt = grown(edgeAt, n * 2);
      edgeHid = grown(edgeHid, n * 2);
    }
    edgeAt[n] = at;
    edgeHid[n++] = hid;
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
    // at the foot of a wall or a tree a tall thread stands alone, not in a field: it hides no more than the short grass does
    const hidden = ground[c]! > -Infinity ? Math.min(hides[c]!, SHORT_H[1] * EDGE.short) : hides[c]!;
    tips[c] = Math.max(body.ay - hidden, ceiling) + tooth(x0 + c, amp) - 1;
    tips[c] = Math.max(tips[c]!, ground[c]!);
    high = Math.min(high, tips[c]!);
  }
  return Number.isFinite(high) ? { x0, tips, high } : undefined;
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
    out.push({ x, y: y + Math.floor(hash(x, y, 114) * 2), h, shape: shapes().of.get(bendKey(h, Math.round(bend / BEND_STEP)))! });
  }
  return out;
}

/** The set blades of an earth heap's foot (heapFeet: a row of Infinity with the blade's own row third), each of the shortest height. */
export function tuftSeeds(feet: readonly (readonly [number, number, number])[]): Seed[] {
  const h = SHORT_H[0];
  return feet.filter(([, y, at]) => y === Infinity && at > 0).map(([x, , at]) => ({ x, y: at, h, shape: shapes().of.get(bendKey(h, Math.round((hash(x, at, 113) * 2 - 1) * 2)))! }));
}

/** A body that bends the grass, or a place it has just left: the spot and how strongly it still bends (1 while the body is there). */
export interface Bend {
  x: number;
  y: number;
  k: number;
}

/**
 * The spring back behind a walker: the places it has just left keep bending, ever less (the blades' own time to come back). The shader has no memory, so the memory is here: a sample every `every`
 * seconds while the walker moves, dropped when its strength is under `least`.
 */
export class Trail {
  private readonly left: { x: number; y: number; at: number }[] = [];
  private last?: { x: number; y: number; at: number };
  constructor(private readonly back = 0.2, private readonly every = 0.08, private readonly least = 0.15) {}

  step(x: number, y: number, t: number): Bend[] {
    const last = this.last;
    if (!last) this.last = { x, y, at: t };
    else if (t - last.at >= this.every) {
      if (Math.hypot(x - last.x, y - last.y) >= 1) this.left.unshift(last);
      this.last = { x, y, at: t };
    }
    const out: Bend[] = [{ x, y, k: 1 }];
    for (let i = 0; i < this.left.length; i++) {
      const s = this.left[i]!;
      // it left the place a sample after it stood there
      const k = Math.exp(-Math.max(0, t - s.at - this.every) / this.back);
      if (k < this.least) {
        this.left.length = i;
        break;
      }
      out.push({ x: s.x, y: s.y, k });
    }
    return out;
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
