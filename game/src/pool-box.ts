/**
 * A night light's box filled with less work (track #1204, the night's rest): the same texels as the whole loop (`fillBoxAll`), made by copying the box as it lies on open ground and
 * working out again only the texels that differ from it.
 *
 * Every texel of a box is its pool's level (the stamp's code) through the light's colour table, except on still water (the water's table), where a standing piece stands (its facing share, or no light on a window's glass)
 * and where a piece's shadow in this light lies (the share). On open ground a texel depends only on its code and the table, so the open-ground box is made once per stamp and table
 * and kept, shared by every box of that stamp and table (a flame's few steps, a street's like lamps: `PLAINS`, the last few made); a fill copies it and works out the pieces' texels and the shadows' texels one by one, exactly as the whole loop does (`boxTexel`). `clean` (a texel before
 * the shadow, read by her shadow's patch) is written where the whole loop writes it: 0 outside the pool, the texel where a share lies, nothing elsewhere.
 * `hold=oldbox` fills by the whole loop; a proof rig's `verifyKeep` fills by both and counts the boxes that differ (counters.boxWrong).
 */
import { type Standing, WATER, bayerAt, facingShare, facingStep } from './standing';

/** What a fill writes: the box's texels, and the shadows' share with the texels before it. `shareBox` bounds the texels where `share` is not 0 (end exclusive). */
export interface BoxTexels {
  u32: Uint32Array;
  share?: Uint8Array;
  clean?: Uint32Array;
  /** the texels where `share` may not be 0 (end exclusive); undefined reads the whole box */
  shareBox?: { x0: number; y0: number; x1: number; y1: number };
}

/** What a fill reads: the pool's level per texel (`stamp`), the colour table, the direction to the light per texel (`ux`, `uy`), the land's standing pieces and the box's corner on the land. */
export interface BoxInputs {
  size: number;
  stamp: Uint8Array;
  /** how far the pool lies off its light's place along x, whole texels: the stamp is read that much aside, and past its edge there is no light. The land, the shadows and the way to the light stay */
  off?: number;
  lut: Uint8Array;
  /** the same table on still water (the mask's WATER); undefined lights water as any ground */
  water?: Uint8Array;
  ux: Int8Array;
  uy: Int8Array;
  st: Standing | undefined;
  x0: number;
  y0: number;
  /** the shade table: SHADE[share * 256 + channel] */
  shade: Uint8Array;
}

/** The pool's level at a texel, its stamp laid `off` aside. */
function codeAt(p: BoxInputs, x: number, y: number): number {
  const sx = x - (p.off ?? 0);
  return sx < 0 || sx >= p.size ? 0 : p.stamp[y * p.size + sx]!;
}

/** One texel as the whole loop makes it. */
export function boxTexel(b: BoxTexels, p: BoxInputs, x: number, y: number): void {
  const i = y * p.size + x;
  const out = b.u32;
  const code = codeAt(p, x, y);
  if (code === 0) {
    out[i] = 0;
    if (b.clean) b.clean[i] = 0;
    return;
  }
  let f = code / 255;
  let lut = p.lut;
  const st = p.st;
  const sy = p.y0 + y;
  if (st !== undefined && sy >= 0 && sy < st.h) {
    const sx = p.x0 + x;
    if (sx >= 0 && sx < st.w) {
      const si = sy * st.w + sx;
      if (st.mask[si] === 2) f = 0;
      else if (st.mask[si] === WATER) lut = p.water ?? lut;
      else if (st.mask[si]) f *= facingShare(facingStep(st.nx[si]!, st.ny[si]!, p.ux[i]! / 127, p.uy[i]! / 127, bayerAt(sx, sy)));
    }
  }
  const k = Math.round(f * 255) * 3;
  const r = lut[k]!;
  const g = lut[k + 1]!;
  const bl = lut[k + 2]!;
  const o = b.share ? b.share[i]! * 256 : 0;
  if (o) {
    const S = p.shade;
    b.clean![i] = 0xff000000 | (bl << 16) | (g << 8) | r;
    out[i] = 0xff000000 | (S[o + bl]! << 16) | (S[o + g]! << 8) | S[o + r]!;
  } else out[i] = 0xff000000 | (bl << 16) | (g << 8) | r;
}

/** The whole loop: every texel worked out (the old fill, kept as the lever's path and the proof's oracle). */
export function fillBoxAll(b: BoxTexels, p: BoxInputs): void {
  const size = p.size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) boxTexel(b, p, x, y);
}

/** The texels of a stamp outside the pool (code 0), made once per stamp: the whole loop clears `clean` there at every fill. */
const ZEROS = new WeakMap<Uint8Array, Int32Array>();
function zerosOf(stamp: Uint8Array): Int32Array {
  let z = ZEROS.get(stamp);
  if (!z) {
    let n = 0;
    for (let i = 0; i < stamp.length; i++) if (stamp[i] === 0) n++;
    z = new Int32Array(n);
    n = 0;
    for (let i = 0; i < stamp.length; i++) if (stamp[i] === 0) z[n++] = i;
    ZEROS.set(stamp, z);
  }
  return z;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Each code's texel through a table as the whole loop makes it with no piece and no shadow (f = code / 255, its 255ths rounded). */
function codesOf(lut: Uint8Array): Uint32Array {
  const col = new Uint32Array(256);
  for (let c = 1; c < 256; c++) {
    const k = Math.round((c / 255) * 255) * 3;
    col[c] = (0xff000000 | (lut[k + 2]! << 16) | (lut[k + 1]! << 8) | lut[k]!) >>> 0;
  }
  return col;
}

/** The open-ground box for a stamp and a table. */
function plainOf(p: BoxInputs): Uint32Array {
  const col = codesOf(p.lut);
  const px = new Uint32Array(p.stamp.length);
  for (let i = 0; i < px.length; i++) px[i] = col[p.stamp[i]!]!;
  return px;
}

/**
 * The open-ground boxes last made, the newest first, shared by every box: a stamp and a table met again (a flame stepping back, another lamp of the same kind and burn) is copied, not made.
 * At most PLAINS_KEPT (a box of 266 texels square is 283 kB).
 */
const PLAINS: { stamp: Uint8Array; lut: Uint8Array; px: Uint32Array }[] = [];
const PLAINS_KEPT = 12;
/** How many open-ground boxes were made (a measure: a number near the fills says the tables seldom repeat). */
export const plainsMade = { n: 0 };

function plainFor(p: BoxInputs): Uint32Array {
  for (let i = 0; i < PLAINS.length; i++) {
    const e = PLAINS[i]!;
    if (e.stamp === p.stamp && sameBytes(e.lut, p.lut)) {
      if (i > 0) {
        PLAINS.splice(i, 1);
        PLAINS.unshift(e);
      }
      return e.px;
    }
  }
  plainsMade.n++;
  const e = { stamp: p.stamp, lut: p.lut.slice(), px: plainOf(p) };
  PLAINS.unshift(e);
  if (PLAINS.length > PLAINS_KEPT) PLAINS.pop();
  return e.px;
}

/** The same texels as `fillBoxAll`, by copying the open-ground box and working out again only the texels of standing pieces and of shadows. */
export function fillBoxQuick(b: BoxTexels, p: BoxInputs): void {
  const size = p.size;
  const off = p.off ?? 0;
  const plain = plainFor(p);
  if (off === 0) {
    b.u32.set(plain);
    if (b.clean) for (const i of zerosOf(p.stamp)) b.clean[i] = 0;
  } else {
    // the same open-ground box, each row laid `off` aside
    b.u32.fill(0);
    const from = Math.max(0, -off), to = Math.min(size, size - off);
    for (let at = 0; at < size * size; at += size) b.u32.set(plain.subarray(at + from, at + to), at + from + off);
    if (b.clean) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (codeAt(p, x, y) === 0) b.clean[y * size + x] = 0;
  }
  const st = p.st;
  if (st !== undefined) {
    const ya = Math.max(0, -p.y0);
    const yb = Math.min(size, st.h - p.y0);
    const xa = Math.max(0, -p.x0);
    const xb = Math.min(size, st.w - p.x0);
    const mask = st.mask;
    // water has no facing: its texel is its code through the water's table, looked up and not worked out (a box over the lake holds tens of thousands of them)
    const wet = p.water && codesOf(p.water);
    for (let y = ya; y < yb; y++) {
      const row = (p.y0 + y) * st.w + p.x0;
      const at = y * size;
      for (let x = xa; x < xb; x++) {
        const m = mask[row + x]!;
        if (m === 0) continue;
        if (m !== WATER) boxTexel(b, p, x, y);
        else if (wet) b.u32[at + x] = wet[codeAt(p, x, y)]!;
      }
    }
  }
  const share = b.share;
  // a share with no bounds (made elsewhere) is read whole
  const sb = b.shareBox ?? { x0: 0, y0: 0, x1: size, y1: size };
  if (share) {
    for (let y = sb.y0; y < sb.y1; y++) for (let x = sb.x0; x < sb.x1; x++) if (share[y * size + x]) boxTexel(b, p, x, y);
  }
}

/**
 * Lays the shadows of the pieces a light's box holds into its share (`sh`, the box's texels, cleared first): the most of their shares on each texel, each shadow's rectangle at its place
 * on the land less the box's corner (`bx0`, `by0`). Returns the bounds of the rectangles in the box (end exclusive), where alone the share may be laid: the quick fill reads it only there.
 */
export function layShare(sh: Uint8Array, size: number, bx0: number, by0: number, own: readonly { x: number; y: number; w: number; h: number; s: ArrayLike<number> }[]): { x0: number; y0: number; x1: number; y1: number } {
  sh.fill(0);
  const sb = { x0: size, y0: size, x1: 0, y1: 0 };
  for (const e of own) {
    sb.x0 = Math.min(sb.x0, Math.max(0, e.x - bx0));
    sb.y0 = Math.min(sb.y0, Math.max(0, e.y - by0));
    sb.x1 = Math.max(sb.x1, Math.min(size, e.x + e.w - bx0));
    sb.y1 = Math.max(sb.y1, Math.min(size, e.y + e.h - by0));
    for (let j = 0; j < e.h; j++) {
      const y = e.y + j - by0;
      if (y < 0 || y >= size) continue;
      for (let i = 0; i < e.w; i++) {
        const x = e.x + i - bx0;
        const v = e.s[j * e.w + i]!;
        if (x >= 0 && x < size && v > sh[y * size + x]!) sh[y * size + x] = v;
      }
    }
  }
  return sb;
}
