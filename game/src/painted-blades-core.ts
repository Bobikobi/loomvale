/**
 * The valley's blades, the pure part (no Phaser): the world-fixed field, the clumps built out of the plate's own leaf sprouts, the lean frames, the twin lattice and the rule that
 * keeps a blade off what stands in it. The look is the owner's pick of 06.12 ("grass LIKE", the clip of the rule trial): tall clumps in value-noise patches over the meadow, sparse
 * short tufts beside them, four lean frames by the gust and by the walker, bare feet on a path. The clumps are the plate's own pixels (docs/art/reuse/painted-grass/, no drawing, no model):
 * a clump is two or three sprouts of the pool on one foot, a tuft one or two, never mirrored (a lit-left painted piece turned round has its sun on the wrong side) and never scaled off the art grid.
 * Units are scene px (art px from the picture's corner) unless a name says world.
 */

/** the lean steps either way, and the room the sheared top needs at each side of a clump */
export const LEAN = 2;
export const SHIFT = 4;
/** the field's edge (a patch starts) and core (full density) */
export const NE = 0.51;
export const NC = 0.58;
/** a tall clump's cell and a short tuft's cell, scene px */
export const TALL_CELL = { w: 13, h: 7 } as const;
export const SHORT_CELL = { w: 24, h: 14 } as const;
/** the pool's split: a sprout this tall (px) or more goes in tall clumps, a lower one in tufts */
export const TALL_FROM = 14;

export interface BladePiece {
  id: string;
  /** the plate object it was cut from (a record, not read by the game) */
  src: number;
  sx: number;
  sy: number;
  w: number;
  h: number;
  /** the foot inside the cut: the middle of its last rows and the first row under it */
  fx: number;
  fy: number;
}

export interface BladesData {
  format: 1;
  scene: string;
  sheet: { w: number; h: number };
  pieces: BladePiece[];
}

/** One sprout of a clump: its pool index and where its foot stands against the clump's foot (px; dy 0 is the same row) */
export interface Part {
  p: number;
  dx: number;
  dy: number;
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
  /** a clump on the patch's edge: thinned out, the same drawings (nothing is scaled off the art grid) */
  edge: boolean;
  /** which combination of sprouts (the twin lattice's number) */
  combo: number;
  parts: Part[];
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
export function fieldAt(ax: number, ay: number): number {
  return 0.7 * vnoise(ax / 150, ay / 95, 21) + 0.3 * vnoise(ax / 55, ay / 36, 22);
}

/**
 * The twin lattice: a combination number for each cell, (a x cx + cy) mod n, with the multiplier a chosen so that two cells with one number are as far apart as a lattice of n cells can
 * put them (the shortest vector, in px). It is what lets a field of hundreds of clumps keep any one combination of sprouts at least `min` px from itself (docs/STANDARDS.md "No twin in sight").
 */
export function lattice(n: number, cw: number, ch: number, reach = 120): { a: number; min: number } {
  if (n <= 1) return { a: 1, min: 0 };
  let best = { a: 1, min: 0 };
  for (let a = 1; a < n; a++) {
    let m = n * ch;
    for (let dx = 1; dx <= reach; dx++) {
      const dy0 = (((-a * dx) % n) + n) % n;
      const d = Math.min(Math.hypot(dx * cw, dy0 * ch), Math.hypot(dx * cw, (dy0 - n) * ch));
      if (d < m) m = d;
      if (dx * cw >= m) break;
    }
    if (m > best.min) best = { a, min: m };
  }
  return best;
}

/** Every pair and then every triple of `m` pool indexes, in a fixed order: the combinations a lattice number picks from. */
export function combos(ids: number[], withTriples = true): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) out.push([ids[i]!, ids[j]!]);
  if (withTriples) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) for (let k = j + 1; k < ids.length; k++) out.push([ids[i]!, ids[j]!, ids[k]!]);
  return out;
}

export interface Pools {
  pieces: BladePiece[];
  tall: number[][];
  short: number[][];
  aTall: number;
  aShort: number;
  minTall: number;
  minShort: number;
}

/** The pools of a land's sprouts: tall clumps from the taller sprouts, tufts from the low ones (one sprout or two), and each pool's lattice. */
export function poolsOf(pieces: BladePiece[]): Pools {
  const tallIds: number[] = [];
  const shortIds: number[] = [];
  pieces.forEach((p, i) => (p.h >= TALL_FROM ? tallIds : shortIds).push(i));
  const tall = combos(tallIds);
  const short = [...shortIds.map((i) => [i]), ...combos(shortIds, false)];
  const lt = lattice(tall.length, TALL_CELL.w, TALL_CELL.h);
  const ls = lattice(short.length, SHORT_CELL.w, SHORT_CELL.h);
  return { pieces, tall, short, aTall: lt.a, aShort: ls.a, minTall: lt.min, minShort: ls.min };
}

/** Where each sprout of a combination stands against the clump's foot: the tallest in the middle, the others to its sides, feet on one row or one above. */
export function layout(pieces: BladePiece[], ids: number[], seed: number): Part[] {
  const order = [...ids].sort((a, b) => pieces[b]!.h - pieces[a]!.h || a - b);
  const parts: Part[] = [{ p: order[0]!, dx: 0, dy: 0 }];
  let left = 0;
  let right = 0;
  order.slice(1).forEach((p, k) => {
    const w = pieces[p]!.w;
    const side = hash(seed, k, 41) < 0.5 ? -1 : 1;
    const wide = side < 0 ? left : right;
    const dx = side * Math.round((pieces[order[0]!]!.w / 2 + w / 2) * 0.55 + wide);
    if (side < 0) left += Math.round(w * 0.4);
    else right += Math.round(w * 0.4);
    parts.push({ p, dx, dy: hash(seed, k, 42) < 0.5 ? 0 : -1 });
  });
  return parts;
}

/** The sprout's own box in the clump's frame: where it is drawn against the clump's foot. */
function boxOf(pieces: BladePiece[], part: Part): { x0: number; y0: number; x1: number; y1: number } {
  const p = pieces[part.p]!;
  const x0 = Math.round(part.dx - p.fx);
  const y0 = part.dy - p.fy;
  return { x0, y0, x1: x0 + p.w, y1: y0 + p.h };
}

/** A clump's size: the frame its sprouts fill and where its foot is inside it (the row under the lowest sprout, the middle of the box). */
export function sizeOfParts(pieces: BladePiece[], parts: Part[]): { w: number; h: number; fx: number } {
  let x0 = 1e9;
  let x1 = -1e9;
  let y0 = 1e9;
  for (const part of parts) {
    const b = boxOf(pieces, part);
    x0 = Math.min(x0, b.x0);
    x1 = Math.max(x1, b.x1);
    y0 = Math.min(y0, b.y0);
  }
  return { w: x1 - x0, h: -y0, fx: -x0 };
}

/**
 * The cell's clump or tuft, or null: the cell's place (jittered by a hash), whether the field is up there, whether the foot stands on the meadow, which combination (the lattice's) and how
 * its sprouts lie. `meadow` is the land's own mask read at scene px; a cell it does not name gets nothing.
 */
export function cellSpec(pools: Pools, kind: 'T' | 'S', cx: number, cy: number, meadow: (x: number, y: number) => boolean): Spec | null {
  const { pieces } = pools;
  if (kind === 'T') {
    if (!pools.tall.length) return null;
    const ax = Math.round(cx * TALL_CELL.w + (cy & 1) * (TALL_CELL.w / 2) + (hash(cx, cy, 5) - 0.5) * 5);
    const ay = Math.round(cy * TALL_CELL.h + (hash(cx, cy, 6) - 0.5) * 3);
    const n = fieldAt(ax, ay);
    if (n < NE) return null;
    const edge = n < NC;
    if (edge && hash(cx, cy, 11) < 0.3) return null;
    if (![-8, 0, 8].every((o) => meadow(ax + o, ay - 2))) return null;
    const combo = (((pools.aTall * cx + cy) % pools.tall.length) + pools.tall.length) % pools.tall.length;
    return { kind, cx, cy, ax, ay, tall: true, edge, combo, parts: layout(pieces, pools.tall[combo]!, combo), tie: hash(cx, cy, 9) * 0.001 };
  }
  if (!pools.short.length) return null;
  const ax = Math.round(cx * SHORT_CELL.w + hash(cx, cy, 31) * 12);
  const ay = Math.round(cy * SHORT_CELL.h + hash(cx, cy, 32) * 6);
  const n = fieldAt(ax, ay);
  if (n >= NE - 0.02 || hash(cx, cy, 33) > 0.45) return null;
  if (![-4, 4].every((o) => meadow(ax + o, ay - 2))) return null;
  const combo = (((pools.aShort * cx + cy) % pools.short.length) + pools.short.length) % pools.short.length;
  return { kind, cx, cy, ax, ay, tall: false, edge: false, combo, parts: layout(pieces, pools.short[combo]!, combo), tie: hash(cx, cy, 35) * 0.001 };
}

/** The clump drawn on one frame from the sheet's px (hard alpha; a later sprout over an earlier one; the lowest and the widest first so the tall one stands in front). */
export function compose(sheet: Rgba, pieces: BladePiece[], parts: Part[]): Rgba & { fx: number } {
  const { w, h, fx } = sizeOfParts(pieces, parts);
  const out = new Uint8ClampedArray(w * h * 4);
  const order = [...parts].sort((a, b) => pieces[a.p]!.h - pieces[b.p]!.h);
  for (const part of order) {
    const p = pieces[part.p]!;
    const b = boxOf(pieces, part);
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const s = ((p.sy + y) * sheet.w + p.sx + x) * 4;
        if ((sheet.data[s + 3] ?? 0) < 128) continue;
        const ox = b.x0 + x + fx;
        const oy = b.y0 + y + h;
        if (ox < 0 || oy < 0 || ox >= w || oy >= h) continue;
        const o = (oy * w + ox) * 4;
        out[o] = sheet.data[s]!;
        out[o + 1] = sheet.data[s + 1]!;
        out[o + 2] = sheet.data[s + 2]!;
        out[o + 3] = 255;
      }
    }
  }
  return { w, h, data: out, fx };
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

/** A thing that stands in the grass: its foot, the half width of its feet, its height, and whether its foot is on the meadow (a bare foot lets no blade over it). */
export interface Thing {
  ax: number;
  ay: number;
  hw: number;
  h: number;
  on: boolean;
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
