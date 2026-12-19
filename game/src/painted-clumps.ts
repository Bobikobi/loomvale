/**
 * Leaf clumps (track #1310): a leafy bush is cut into a few clumps from its own painted pixels, and each clump sways on the one gust front (wind.ts) with a lag of its own.
 * Pure (no Phaser). The bush stays ONE sprite: its sheet holds a frame for every combination of its clumps' leans, so the readers of the sprite (shadow, shine, tint, depth,
 * the see-through masks) see nothing new. A frame is the whole bush with each clump sheared by its own lean, by the same rule and the same rows as painted-wind.ts' leanCopy, so
 * equal leans give today's sheared bush pixel for pixel and no lean gives the drawn one.
 *
 * The cut: the bush's connected pieces first (a piece under 15% of the opaque pixels joins the nearest), then the largest piece is split by a ragged top-to-bottom seam through
 * its darkest and emptiest columns until the count is reached. Each clump's sprite also carries `CLUMP_BLEED` px of its neighbours' opaque pixels past the seam, so two clumps
 * leaning apart leave no gap pixel; the pixels are the same colour at rest and alpha is 0 or 255, so no pixel is blended twice.
 */
import { HOLD_SHARE } from './painted-wind';
import { leanSignalAt, type Wind, DEFAULT_WIND } from './wind';

/** the clumps' lean in frames, as the whole bush leans today (painted-wind.ts leanOf: 1 px under 80) */
export const CLUMP_LEAN = 1;
/** px of a neighbour's pixels each clump carries past a seam: the widest gap two clumps can open is 2 x CLUMP_LEAN */
export const CLUMP_BLEED = 2 * CLUMP_LEAN;
/** a bush narrower than this stays whole; from this up it has two clumps, from CLUMPS3 up three */
export const CLUMPS2 = 26;
export const CLUMPS3 = 44;
/** the share of a bush's opaque pixels a connected piece needs to be a clump of its own */
export const CLUMP_MIN_SHARE = 0.15;
/** a seam must leave at least this many opaque pixels on each side, or the clump is not made */
export const CLUMP_MIN_PIXELS = 12;
/** the extra lag of a clump behind the gust front at its place, seconds (neighbour phase correlation 0.30 to 0.85, measured in .scratch of the lane: 0.35 to 0.63 quantised) */
export const CLUMP_LAG: readonly [number, number] = [0.25, 0.6];

/** how many clumps a bush of this width has (1 = whole: it keeps today's single sheared copy) */
export const clumpCountOf = (w: number): 1 | 2 | 3 => (w < CLUMPS2 ? 1 : w < CLUMPS3 ? 2 : 3);

/** the frames a bush of n clumps has: every combination of leans -CLUMP_LEAN to CLUMP_LEAN */
export const comboCount = (n: number): number => (2 * CLUMP_LEAN + 1) ** n;

/** the frame index of leans ks (one per clump, -CLUMP_LEAN to CLUMP_LEAN); the all-zero combination is the rest frame */
export function comboIndex(ks: readonly number[]): number {
  let at = 0;
  for (let j = ks.length - 1; j >= 0; j--) at = at * (2 * CLUMP_LEAN + 1) + (ks[j]! + CLUMP_LEAN);
  return at;
}

/** the leans of frame index `at` of a bush with n clumps */
export function comboLeans(at: number, n: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < n; j++) {
    out.push((at % (2 * CLUMP_LEAN + 1)) - CLUMP_LEAN);
    at = Math.floor(at / (2 * CLUMP_LEAN + 1));
  }
  return out;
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
function rowsOf(rgba: Uint8ClampedArray, w: number, h: number): { top: number; foot: number } {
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

/** a row's shift at lean k: painted-wind.ts' leanCopy rule, over the whole bush's rows */
export function shiftOf(r: number, top: number, foot: number, k: number): number {
  const span = Math.max(1, foot - top);
  const up = Math.max(0, Math.min(1, (foot - r) / span));
  const weight = Math.max(0, (up - HOLD_SHARE) / (1 - HOLD_SHARE));
  return Math.round(k * weight ** 1.3);
}

/**
 * Copies a bush at the leans `ks` (one per clump) into a sheet: colour and relief, the clumps in order (a later clump over an earlier one where their bleed overlaps), at (x + lean, y)
 * in a sheet `outW` wide, as leanCopy lays a whole piece. `masks` come from clumpMasks.
 */
export function clumpCopy(srcC: Uint8ClampedArray, srcN: Uint8ClampedArray, srcW: number, sx: number, sy: number, w: number, h: number, masks: readonly Uint8Array[], ks: readonly number[], outC: Uint8ClampedArray, outN: Uint8ClampedArray, outW: number, x: number, y: number): void {
  const piece = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) piece.set(srcC.subarray(((sy + r) * srcW + sx) * 4, ((sy + r) * srcW + sx + w) * 4), r * w * 4);
  const { top, foot } = rowsOf(piece, w, h);
  for (let j = 0; j < masks.length; j++) {
    const m = masks[j]!;
    for (let r = 0; r < h; r++) {
      const by = shiftOf(r, top, foot, ks[j]!);
      for (let c = 0; c < w; c++) {
        if (!m[r * w + c]) continue;
        const from = ((sy + r) * srcW + sx + c) * 4;
        const to = ((y + r) * outW + x + CLUMP_LEAN + by + c) * 4;
        for (let n = 0; n < 4; n++) outC[to + n] = srcC[from + n] ?? 0;
        for (let n = 0; n < 4; n++) outN[to + n] = srcN[from + n] ?? 0;
      }
    }
  }
}

/** a clump's id for the sway's own hash: unique per bush and clump */
export const clumpId = (i: number, j: number): number => i * 8 + j + 1;

const hashOf = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** a clump's extra lag behind the front at its place, seconds, between CLUMP_LAG's ends */
export const clumpLag = (i: number, j: number): number => CLUMP_LAG[0] + (CLUMP_LAG[1] - CLUMP_LAG[0]) * hashOf(clumpId(i, j) * 3.7 + 0.5);

/**
 * A clump's lean now (frames, -CLUMP_LEAN to CLUMP_LEAN): wind.ts' gust at the clump's own place, a lag of its own behind it, and a little sway of its own on top, as leanNow has it for a piece.
 * (fx, fy) are the clump's foot in art px from the land's corner.
 */
export function clumpLeanNow(i: number, j: number, fx: number, fy: number, t: number, wind: Wind = DEFAULT_WIND): number {
  const own = hashOf(clumpId(i, j));
  const k = leanSignalAt(fx, fy, t - clumpLag(i, j), wind) + 0.2 * Math.sin((2.1 + own) * t + own * 6.283);
  // `+ 0` turns a rounded -0 into 0, so a calm is the same number as a stand
  return Math.max(-CLUMP_LEAN, Math.min(CLUMP_LEAN, Math.round(CLUMP_LEAN * k))) + 0;
}


/** the tallest a clump sheet may be (a unit with more bushes than this holds keeps its bushes whole): under every GPU's texture limit */
export const CLUMP_SHEET_MAX = 4096;

/** One bush as the sheet builder takes it: its piece's colour and relief (w x h, rgba) and its cut. */
export interface ClumpBush {
  i: number;
  w: number;
  h: number;
  /** the cast pad of its rest frame (painted-wind.ts castPad) */
  pad: number;
  colour: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  masks: Uint8Array[];
}

/** A frame of the clump sheet: its name in the texture and its rectangle. */
export interface ClumpFrame {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Lays the frames of every bush in rows of `wide` px with a px between: a frame `${i}:c${index}` for each combination, `${i}:0` (the same rectangle as the all-rest combination, the
 * name the rest of painted.ts resets a piece to) and `${i}:r` (the rest frame with the cast pad, which is where the shadow reads the bush). `at[b]` is bush b's first combination's place.
 */
export function layoutClumps(bushes: readonly ClumpBush[], wide: number): { frames: ClumpFrame[]; high: number; at: { x: number; y: number }[][] } {
  const frames: ClumpFrame[] = [];
  const at: { x: number; y: number }[][] = [];
  let px = 0;
  let py = 0;
  let row = 0;
  for (const b of bushes) {
    const fw = b.w + 2 * CLUMP_LEAN;
    // the shadow's frame is `pad` px wider than the piece each side: when that is more than the lean, the frame's cell keeps the difference clear
    const m = Math.max(0, b.pad - CLUMP_LEAN);
    const mine: { x: number; y: number }[] = [];
    const n = b.masks.length;
    for (let c = 0; c < comboCount(n); c++) {
      if (px + m + fw + m + 1 > wide) {
        px = 0;
        py += row + 1;
        row = 0;
      }
      px += m;
      mine.push({ x: px, y: py });
      frames.push({ name: `${b.i}:c${c}`, x: px, y: py, w: fw, h: b.h });
      px += fw + m + 1;
      row = Math.max(row, b.h);
    }
    const rest = mine[comboIndex(new Array<number>(n).fill(0))]!;
    frames.push({ name: `${b.i}:0`, x: rest.x, y: rest.y, w: fw, h: b.h });
    frames.push({ name: `${b.i}:r`, x: rest.x + CLUMP_LEAN - b.pad, y: rest.y, w: b.w + 2 * b.pad, h: b.h });
    at.push(mine);
  }
  return { frames, high: py + row + 1, at };
}

/** Draws every frame of one bush (the combinations at the places layoutClumps gave it) into the colour and relief sheets. */
export function paintClumps(b: ClumpBush, places: readonly { x: number; y: number }[], outC: Uint8ClampedArray, outN: Uint8ClampedArray, outW: number): void {
  const n = b.masks.length;
  for (let c = 0; c < places.length; c++) clumpCopy(b.colour, b.normal, b.w, 0, 0, b.w, b.h, b.masks, comboLeans(c, n), outC, outN, outW, places[c]!.x, places[c]!.y);
}
