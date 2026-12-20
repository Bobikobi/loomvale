/**
 * Where the cover's shade can lie, as rectangles of its grid (day shadows S2, track #1204). The cover's shade is one image the size of the land (painted.ts layCover), drawn by MULTIPLY
 * over the ground: the GPU reads and blends every pixel of it in view, though the shade lies only in the woods. A shaded cell is a wood cell (`CoverMasks.wood`) moved by the edge's
 * wander (painted-cover.ts warpOf, at most `WARP_REACH` cells each way) and then only notched (breakRuns), so at every sun the shade lies within `WARP_REACH` cells of the wood. The image
 * is drawn as these rectangles of itself: the same texels at the same places, none drawn twice, and an empty pixel of the image leaves the ground as it is (MULTIPLY), so the picture
 * is the same. `hold=fullcover` draws the whole image, as before.
 */
import { WARP_REACH } from './painted-cover';

/** Cells a side of the blocks the grid is cut in: each block holds at most one rectangle, the bounds of its cells that shade can reach. */
export const COVER_BLOCK = 32;

/**
 * The rectangles [x, y, w, h] in cells of a `w` x `h` grid that hold every cell within `reach` cells (each way) of a wood cell, one per block of `block` cells that has any,
 * none over another. In block order.
 */
export function coverRects(wood: Uint8Array, w: number, h: number, reach: number = WARP_REACH, block: number = COVER_BLOCK): [number, number, number, number][] {
  // the wood grown by `reach` (a box, in two passes: along the rows, then the columns)
  const row = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -Infinity;
    // the nearest wood to the left or here, then to the right
    for (let x = 0; x < w; x++) {
      if (wood[y * w + x]) last = x;
      if (x - last <= reach) row[y * w + x] = 1;
    }
    let next = Infinity;
    for (let x = w - 1; x >= 0; x--) {
      if (wood[y * w + x]) next = x;
      if (next - x <= reach) row[y * w + x] = 1;
    }
  }
  const grown = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) {
      if (row[y * w + x]) last = y;
      if (y - last <= reach) grown[y * w + x] = 1;
    }
    let next = Infinity;
    for (let y = h - 1; y >= 0; y--) {
      if (row[y * w + x]) next = y;
      if (next - y <= reach) grown[y * w + x] = 1;
    }
  }
  const out: [number, number, number, number][] = [];
  for (let by = 0; by < h; by += block) {
    for (let bx = 0; bx < w; bx += block) {
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -1;
      let y1 = -1;
      const ye = Math.min(h, by + block);
      const xe = Math.min(w, bx + block);
      for (let y = by; y < ye; y++) {
        for (let x = bx; x < xe; x++) {
          if (!grown[y * w + x]) continue;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
      if (x1 >= 0) out.push([x0, y0, x1 - x0 + 1, y1 - y0 + 1]);
    }
  }
  return out;
}
