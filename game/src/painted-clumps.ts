/**
 * Leaf clumps (track #1310): a leafy bush is cut into a few clumps from its own painted pixels, and each clump sways on the gust at its own place (wind.ts) with a little sway of its own.
 * Pure (no Phaser). The bush stays ONE sprite for everything that reads it (shadow, shine, tint, depth, the see-through masks); what is drawn is a mesh (painted-clump-mesh.ts) whose
 * clumps bend in a few bands, each row shifted by the clump's lean by `shiftWeight`, less toward the foot, so no lean gives the drawn bush pixel for pixel.
 *
 * The cut: the bush's connected pieces first (a piece under 15% of the opaque pixels joins the nearest), then the largest piece is split by a ragged top-to-bottom seam through
 * its darkest and emptiest columns until the count is reached. Each clump also carries `CLUMP_BLEED` px of its neighbours' opaque pixels past the seam, so two clumps
 * leaning apart leave no gap pixel; the pixels are the same colour at rest and alpha is 0 or 255, so no pixel is blended twice.
 */
import { sidewaysLean } from './wind';
import { windSample, type WindReader } from './wind-field';

/** the clumps' widest lean at the top, art px: 5 screen px, so a crown's rows step at several heights and not at one (a lean of 1 left the lower half under half a screen px, still, with a level cut above it) */
export const CLUMP_LEAN = 1.6;
/** the widest ripple up a clump, art px: a slow wave along its rows, so no leaf mass slides as one block */
export const CLUMP_RIPPLE = 0.3;
/** px of a neighbour's pixels each clump carries past a seam: the widest gap two clumps of this lean can open */
export const bleedOf = (lean: number): number => Math.ceil(2 * (lean + CLUMP_RIPPLE));
export const CLUMP_BLEED = bleedOf(CLUMP_LEAN);
/** the share of a bush's height, from its foot, that stands: its leaves come down to the ground, so little of it does */
export const BUSH_HOLD = 0.08;
/** a bush narrower than this stays whole; from this up it has two clumps, from CLUMPS3 up three */
export const CLUMPS2 = 26;
export const CLUMPS3 = 44;
/** the share of a bush's opaque pixels a connected piece needs to be a clump of its own */
export const CLUMP_MIN_SHARE = 0.15;
/** a seam must leave at least this many opaque pixels on each side, or the clump is not made */
export const CLUMP_MIN_PIXELS = 12;

/** how many clumps a bush of this width has (1 = whole: it keeps today's single sheared copy) */
export const clumpCountOf = (w: number): 1 | 2 | 3 => (w < CLUMPS2 ? 1 : w < CLUMPS3 ? 2 : 3);

/** a small tree's crown sways in clumps too: pieces at least `from` high, as wide as a bush of two clumps, and no side over `to` (art px), leaves for `leaf` of the whole and of the top quarter, over a trunk of at least `hold` and at most `bare` of the height; a crown is taller than a bush and its top goes further (`lean`, art px) */
export const CROWN = { from: 40, to: 110, leaf: 0.7, hold: 0.25, bare: 0.5, lean: 2.1 } as const;

/** whether a pixel is leaf green */
function isGreen(rgba: Uint8ClampedArray, p: number): boolean {
  const r = rgba[p]!;
  const g = rgba[p + 1]!;
  const b = rgba[p + 2]!;
  return g > b && g >= r && (r > b || (b - r) * 6 <= (g - r) * 5);
}

/** Whether a piece of this size may be a small tree's crown: asked before its pixels are read, which is a step of the land's build. */
export const crownSized = (w: number, h: number): boolean => w >= CLUMPS2 && h >= CROWN.from && w <= CROWN.to && h <= CROWN.to;

/**
 * The share of a small tree's height that stands, its trunk and what lies beside it: up to the lowest rows where the leaves are about half as wide as the crown. Leaves down to the
 * ground still hold `CROWN.hold`. Undefined where the piece is no crown (a stump, a barrel or stones in its top) or too much of it is bare: it keeps its baked lean.
 */
export function crownHold(rgba: Uint8ClampedArray, w: number, h: number): number | undefined {
  if (!crownSized(w, h)) return undefined;
  const { top, foot } = rowsOf(rgba, w, h);
  if (foot <= top) return undefined;
  const leaves = new Int32Array(h);
  const high = top + Math.floor((foot - top + 1) / 4);
  let all = 0;
  let green = 0;
  let allHigh = 0;
  let greenHigh = 0;
  for (let r = top; r <= foot; r++) {
    let n = 0;
    for (let c = 0; c < w; c++) {
      const p = (r * w + c) * 4;
      if (rgba[p + 3]! < 128) continue;
      n++;
      if (isGreen(rgba, p)) leaves[r]!++;
    }
    all += n;
    green += leaves[r]!;
    if (r < high) {
      allHigh += n;
      greenHigh += leaves[r]!;
    }
  }
  if (green < CROWN.leaf * all || greenHigh < CROWN.leaf * allHigh) return undefined;
  // three rows together, so one thin row is no gap
  const wide = (r: number): number => (leaves[r - 1] ?? 0) + leaves[r]! + (leaves[r + 1] ?? 0);
  let most = 0;
  for (let r = top; r <= foot; r++) most = Math.max(most, wide(r));
  let low = foot;
  while (low > top && wide(low) < 0.45 * most) low--;
  const hold = (foot - low) / (foot - top);
  return hold > CROWN.bare ? undefined : Math.max(CROWN.hold, hold);
}

/** A bush holds a detected trunk. The crown's minimum on its own does not indicate a trunk. */
export function bushHold(rgba: Uint8ClampedArray, w: number, h: number): number {
  const hold = crownHold(rgba, w, h);
  return hold !== undefined && hold > CROWN.hold ? hold : BUSH_HOLD;
}

/** whether a piece is leaves (green) or heather (pink): the kinds of bush that get clumps; roots, stumps and brown heather stay whole */
export function isLeafy(rgba: Uint8ClampedArray, w: number, h: number): boolean {
  let n = 0;
  let green = 0;
  let pink = 0;
  for (let p = 0; p < w * h; p++) {
    if ((rgba[p * 4 + 3] ?? 0) < 128) continue;
    const r = rgba[p * 4]! / 255;
    const g = rgba[p * 4 + 1]! / 255;
    const b = rgba[p * 4 + 2]! / 255;
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (d === 0) {
      n++;
      continue;
    }
    let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue = (hue * 60 + 360) % 360;
    n++;
    if (hue >= 60 && hue <= 170) green++;
    if ((hue >= 280 || hue <= 10) && d / max > 0.12) pink++;
  }
  return n > 0 && (green / n >= 0.5 || pink / n >= 0.4);
}

/** The clump each pixel of a piece belongs to (-1 where it is empty), and the clump count (it may come out under the ask when a piece is too small to split). */
export interface ClumpCut {
  n: number;
  own: Int8Array;
}

/** a piece's opaque rows (the rule of leanCopy: a row is opaque when one of its pixels has alpha of 128 or more) */
export function rowsOf(rgba: Uint8ClampedArray, w: number, h: number): { top: number; foot: number } {
  let top = -1;
  let foot = -1;
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if ((rgba[(r * w + c) * 4 + 3] ?? 0) < 128) continue;
      if (top < 0) top = r;
      foot = r;
      break;
    }
  }
  return { top, foot };
}

/** eight-connected pieces of the opaque pixels: a label per pixel (0 where empty) and the pieces' sizes (index = label) */
function pieces(opaque: Uint8Array, w: number, h: number): { label: Int32Array; sizes: number[] } {
  const label = new Int32Array(w * h);
  const sizes = [0];
  for (let p0 = 0; p0 < w * h; p0++) {
    if (!opaque[p0] || label[p0]) continue;
    const id = sizes.length;
    let count = 0;
    const stack = [p0];
    label[p0] = id;
    while (stack.length) {
      const p = stack.pop()!;
      count++;
      const x = p % w;
      const y = (p - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (opaque[q] && !label[q]) {
            label[q] = id;
            stack.push(q);
          }
        }
    }
    sizes.push(count);
  }
  return { label, sizes };
}

/** one top-to-bottom seam (a column per row) through the piece `mine` (a mask), near its half of the opaque pixels: a lit pixel is dear, a dark one cheap, an empty one free */
function seamOf(mine: Uint8Array, lum: Float32Array, w: number, h: number): Int32Array {
  const col = new Int32Array(w);
  let tot = 0;
  const lums: number[] = [];
  for (let p = 0; p < w * h; p++)
    if (mine[p]) {
      col[p % w]!++;
      tot++;
      lums.push(lum[p]!);
    }
  lums.sort((a, b) => a - b);
  const med = lums[lums.length >> 1] ?? 0;
  let acc = 0;
  let c = 0;
  for (let x = 0; x < w; x++) {
    acc += col[x]!;
    if (acc >= tot / 2) {
      c = x;
      break;
    }
  }
  const lo = Math.max(1, Math.floor(c - 0.35 * w));
  const hi = Math.min(w - 1, Math.ceil(c + 0.35 * w));
  const price = (r: number, x: number): number => {
    const p = r * w + x;
    return (mine[p] ? (lum[p]! < med * 0.75 ? 1 : 3) : 0) + Math.abs(x - c) * 0.5;
  };
  const cost = new Float64Array(h * w).fill(Infinity);
  const back = new Int32Array(h * w);
  for (let x = lo; x <= hi; x++) cost[x] = price(0, x);
  for (let r = 1; r < h; r++)
    for (let x = lo; x <= hi; x++) {
      let best = Infinity;
      let bx = x;
      for (let d = -1; d <= 1; d++) {
        const px = x + d;
        if (px < lo || px > hi) continue;
        const v = cost[(r - 1) * w + px]! + (d ? 0.2 : 0);
        if (v < best) {
          best = v;
          bx = px;
        }
      }
      cost[r * w + x] = best + price(r, x);
      back[r * w + x] = bx;
    }
  let x = lo;
  for (let k = lo; k <= hi; k++) if (cost[(h - 1) * w + k]! < cost[(h - 1) * w + x]!) x = k;
  const path = new Int32Array(h);
  path[h - 1] = x;
  for (let r = h - 1; r > 0; r--) {
    x = back[r * w + x]!;
    path[r - 1] = x;
  }
  return path;
}

/** Cuts a piece (colour in rgba, w x h) into up to n clumps. Deterministic: the same pixels give the same cut. */
export function cutClumps(rgba: Uint8ClampedArray, w: number, h: number, n: number): ClumpCut {
  const opaque = new Uint8Array(w * h);
  const lum = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    opaque[p] = (rgba[p * 4 + 3] ?? 0) >= 128 ? 1 : 0;
    lum[p] = 0.3 * rgba[p * 4]! + 0.59 * rgba[p * 4 + 1]! + 0.11 * rgba[p * 4 + 2]!;
  }
  const { label, sizes } = pieces(opaque, w, h);
  const own = new Int8Array(w * h).fill(-1);
  if (sizes.length < 2) return { n: 1, own };
  const total = sizes.reduce((a, b) => a + b, 0);
  const order = sizes.map((s, id) => ({ s, id })).filter((e) => e.id > 0).sort((a, b) => b.s - a.s || a.id - b.id);
  let big = order.filter((e) => e.s >= Math.max(40, CLUMP_MIN_SHARE * total)).map((e) => e.id);
  if (!big.length) big = [order[0]!.id];
  big = big.slice(0, n);
  const clumpOf = new Map<number, number>(big.map((id, j) => [id, j]));
  // a small piece joins the clump whose pixel is nearest to its centre
  const cx = new Float64Array(sizes.length);
  const cy = new Float64Array(sizes.length);
  for (let p = 0; p < w * h; p++) {
    const id = label[p]!;
    if (!id) continue;
    cx[id]! += (p % w) / sizes[id]!;
    cy[id]! += Math.floor(p / w) / sizes[id]!;
  }
  for (const e of order) {
    if (clumpOf.has(e.id)) continue;
    let bestD = Infinity;
    let bestJ = 0;
    for (let p = 0; p < w * h; p++) {
      const id = label[p]!;
      const j = id ? clumpOf.get(id) : undefined;
      if (j === undefined) continue;
      const d = ((p % w) - cx[e.id]!) ** 2 + (Math.floor(p / w) - cy[e.id]!) ** 2;
      if (d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    clumpOf.set(e.id, bestJ);
  }
  for (let p = 0; p < w * h; p++) {
    const id = label[p]!;
    if (id) own[p] = clumpOf.get(id)!;
  }
  let count = big.length;
  while (count < n) {
    const areas = new Array<number>(count).fill(0);
    for (let p = 0; p < w * h; p++) if (own[p]! >= 0) areas[own[p]!]!++;
    let j = 0;
    for (let k = 1; k < count; k++) if (areas[k]! > areas[j]!) j = k;
    if (areas[j]! < 40) break;
    const mine = new Uint8Array(w * h);
    let x0 = w;
    let x1 = 0;
    for (let p = 0; p < w * h; p++)
      if (own[p] === j) {
        mine[p] = 1;
        x0 = Math.min(x0, p % w);
        x1 = Math.max(x1, p % w + 1);
      }
    // the seam is cut in the piece's own columns
    const sw = x1 - x0;
    // a piece under 3 columns wide has no seam to cut
    if (sw < 3) break;
    const sub = new Uint8Array(sw * h);
    const subL = new Float32Array(sw * h);
    for (let r = 0; r < h; r++)
      for (let x = 0; x < sw; x++) {
        sub[r * sw + x] = mine[r * w + x0 + x]!;
        subL[r * sw + x] = lum[r * w + x0 + x]!;
      }
    const path = seamOf(sub, subL, sw, h);
    let moved = 0;
    let left = 0;
    for (let r = 0; r < h; r++)
      for (let x = 0; x < sw; x++) if (sub[r * sw + x]) { if (x >= path[r]!) moved++; else left++; }
    // a seam that leaves a clump empty or a speck is no cut: the piece keeps the clumps it has
    if (moved < CLUMP_MIN_PIXELS || left < CLUMP_MIN_PIXELS) break;
    for (let r = 0; r < h; r++)
      for (let x = 0; x < sw; x++) if (sub[r * sw + x] && x >= path[r]!) own[r * w + x0 + x] = count;
    count++;
  }
  return { n: count, own };
}

/** A clump's place in its bush's strip of the sheet: the cell's x there, the bush's column it begins at, and its width. */
export interface ClumpCell {
  x: number;
  from: number;
  w: number;
}

/** Each clump's cell: from its first to its last column, bleed included, one after the other with a px of nothing between. */
export function clumpCells(masks: readonly Uint8Array[], w: number, h: number): ClumpCell[] {
  let x = 0;
  return masks.map((m) => {
    let lo = w;
    let hi = -1;
    for (let p = 0; p < w * h; p++) if (m[p]) { lo = Math.min(lo, p % w); hi = Math.max(hi, p % w); }
    const cell = hi < 0 ? { x, from: 0, w: 0 } : { x, from: lo, w: hi + 1 - lo };
    x += cell.w + 1;
    return cell;
  });
}

/** Each clump's pixels, bleed included: a mask per clump (1 = drawn in that clump's frames). A clump carries the opaque pixels of the others within `bleed` px of its own in the row. */
export function clumpMasks(cut: ClumpCut, w: number, h: number, bleed: number = CLUMP_BLEED): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let j = 0; j < cut.n; j++) {
    const m = new Uint8Array(w * h);
    for (let r = 0; r < h; r++) {
      let any = false;
      for (let x = 0; x < w; x++) if (cut.own[r * w + x] === j) { m[r * w + x] = 1; any = true; }
      if (!any || !bleed) continue;
      for (let x = 0; x < w; x++) {
        const o = cut.own[r * w + x]!;
        if (o < 0 || o === j) continue;
        for (let d = -bleed; d <= bleed; d++) {
          const nx = x + d;
          if (nx >= 0 && nx < w && cut.own[r * w + nx] === j) {
            m[r * w + x] = 1;
            break;
          }
        }
      }
    }
    out.push(m);
  }
  return out;
}

/** A row's share of a lean: 0 at the foot and in the held share, 1 at the top, in even steps all the way up, so no two rows far apart move as one and the middle of a crown is seen to move; a lean k moves row r by k times this. */
export function shiftWeight(r: number, top: number, foot: number, hold: number = BUSH_HOLD): number {
  const up = Math.max(0, Math.min(1, (foot - r) / Math.max(1, foot - top)));
  return Math.max(0, (up - hold) / (1 - hold));
}

/** A row's share of the ripple: one wave up the rows, held where the lean is. */
export function rippleWeight(r: number, top: number, foot: number, hold: number = BUSH_HOLD): number {
  const up = Math.max(0, Math.min(1, (foot - r) / Math.max(1, foot - top)));
  return Math.sin(up * 2 * Math.PI) * shiftWeight(r, top, foot, hold);
}

/** a clump's id for the sway's own hash: unique per bush and clump */
export const clumpId = (i: number, j: number): number => i * 8 + j + 1;

const sample = windSample();

/**
 * A clump's lean now (art px, -`lean` to `lean`, not rounded: the mesh moves by the screen pixel): the gust at the clump's own place and a little sway of its own on top, as
 * wind.ts leanNow has it for a piece. (fx, fy) are the clump's foot in art px from the land's corner.
 */
export function clumpLeanNow(i: number, j: number, fx: number, fy: number, t: number, wind: WindReader, lean = CLUMP_LEAN): number {
  const k = sidewaysLean(wind.at(fx, fy, sample), t * 3.1 + clumpId(i, j) * 2.39996);
  return lean * Math.max(-1, Math.min(1, k));
}

/** A clump's ripple now (art px), as strong as the wind last read by `clumpLeanNow`: none in a calm. */
export function clumpRippleNow(i: number, j: number, t: number): number {
  return CLUMP_RIPPLE * Math.min(1, Math.hypot(sample.x, sample.y)) * Math.sin(t * 4.3 + clumpId(i, j) * 1.7);
}

/** One bush as the mesh builder takes it: its piece's colour and relief (w x h, rgba), its cut and its cells. */
export interface ClumpBush {
  i: number;
  w: number;
  h: number;
  colour: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  masks: Uint8Array[];
  /** each clump's place in the sheet's strip (`clumpCells`) */
  cells: ClumpCell[];
}
