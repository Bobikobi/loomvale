/**
 * How a painted land's pieces meet the ground (the owner 07.12, light rules L15 and L16): most stand, a fallen log lies along the ground, a half-buried stone or root
 * is sunk into it. The kind is data per piece (`game/painted/<scene>.rests.json`, written by looking at the pieces), and the cast pass reads it (cast.ts Rest).
 *
 * A sunk piece also gets its ground lip (L16): the ground seems to rise a little over its lower edge. Its own picture loses its bottom 1 to 3 art px, ragged along
 * the edge, so the land's own ground shows there, lit and shaded as the ground around it is (no second copy of the ground is drawn); the row just above the cut
 * is darkened a little, the thin seam where the stone meets the earth. Pure, so a test can hold the lip's height and the seam with no scene.
 */
import type { Rest } from './cast';

/** The land's file: the pieces (by their index `i` in scene.json) that lie and those that are sunk; every other piece stands. */
export interface Rests {
  format: 1;
  scene: string;
  lying: number[];
  embedded: number[];
}

/** The lip: its least and greatest height in art px, how many columns its height takes to change, the seam's darkening (a share kept of the colour), and the least rows a column must show to take a lip. */
export const LIP = { min: 1, max: 3, every: 4, seam: 0.78, keep: 3 } as const;

/** A piece's kind from the land's file; standing when the land has none or does not name it. */
export function restOf(rests: Rests | undefined, i: number): Rest {
  if (!rests) return 'standing';
  if (rests.embedded.includes(i)) return 'embedded';
  if (rests.lying.includes(i)) return 'lying';
  return 'standing';
}

/** A small seeded hash in 0..1, so a piece's lip is the same at every load. */
function hash01(seed: number, n: number): number {
  let h = (seed * 374761393 + n * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * The lip's height per column of a piece `w` wide: from LIP.min to LIP.max, eased between control points every LIP.every columns, so the ground's line rises and
 * falls along the edge without stepping each pixel. `run[c]` is how many rows the column shows; a column too thin for a lip (under LIP.keep rows) takes none,
 * and none takes more than a third of its rows.
 */
export function lipHeights(run: ArrayLike<number>, seed: number): Int8Array {
  const w = run.length;
  const out = new Int8Array(w);
  const span = LIP.max - LIP.min;
  for (let c = 0; c < w; c++) {
    const k = Math.floor(c / LIP.every);
    const t = (c % LIP.every) / LIP.every;
    const a = hash01(seed, k);
    const b = hash01(seed, k + 1);
    // a smooth step between the two points, so the line bends rather than kinks
    const s = t * t * (3 - 2 * t);
    const v = LIP.min + span * (a + (b - a) * s);
    const r = run[c] ?? 0;
    out[c] = r < LIP.keep ? 0 : Math.max(0, Math.min(Math.round(v), Math.floor(r / 3)));
  }
  return out;
}

/**
 * Cuts the lip into a piece's pixels in place (RGBA, `w` x `h`): in each column the bottom `lip` solid rows turn clear (the ground shows), and the solid pixel just
 * above them keeps LIP.seam of its colour (the seam). Returns the heights it cut, per column. `normal` (the piece's normal map, the same size) is cleared with it.
 */
export function cutLip(rgba: Uint8ClampedArray, w: number, h: number, seed: number, normal?: Uint8ClampedArray): Int8Array {
  const bottom = new Int32Array(w).fill(-1);
  const top = new Int32Array(w).fill(-1);
  for (let c = 0; c < w; c++) {
    for (let y = 0; y < h; y++) {
      if ((rgba[(y * w + c) * 4 + 3] ?? 0) < 128) continue;
      if (top[c]! < 0) top[c] = y;
      bottom[c] = y;
    }
  }
  const run = new Int32Array(w);
  for (let c = 0; c < w; c++) run[c] = bottom[c]! < 0 ? 0 : bottom[c]! - top[c]! + 1;
  const lip = lipHeights(run, seed);
  for (let c = 0; c < w; c++) {
    const n = lip[c]!;
    if (n <= 0) continue;
    const b = bottom[c]!;
    for (let y = b; y > b - n && y >= 0; y--) {
      const at = (y * w + c) * 4;
      rgba[at + 3] = 0;
      if (normal) normal[at + 3] = 0;
    }
    const s = b - n;
    if (s >= 0 && (rgba[(s * w + c) * 4 + 3] ?? 0) >= 128) {
      const at = (s * w + c) * 4;
      for (let k = 0; k < 3; k++) rgba[at + k] = Math.round(rgba[at + k]! * LIP.seam);
    }
  }
  return lip;
}
