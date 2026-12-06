/**
 * The box of a frame's opaque pixels, cut from one alpha array that holds a whole sheet (painted.ts opaqueBox, the walls' strips; the array is sheet-alpha.ts's).
 *
 * The strips ask for the box of every actor's frame. Reading each frame from the GPU on its own cost 12 to 50 ms a frame the first time an animation
 * showed (a readback stalls the frame), so a sheet is read once and every frame's box is cut from that one array here. Pure: no canvas, no clock.
 */

/** left, top, right, bottom in frame px; right and bottom are exclusive. [0, 0, 0, 0] when nothing in the frame is opaque. */
export type Box = [number, number, number, number];

/** A pixel at or above this alpha is opaque (the threshold the strips always used). */
export const OPAQUE_ALPHA = 8;

/**
 * The box of the opaque pixels of the cell (x, y, w, h) of an alpha array (one byte a pixel) `stride` pixels wide, in the cell's own px.
 * Nothing outside the cell is read, so the next cell of a sheet never widens the box.
 */
export function opaqueBoxOf(alpha: ArrayLike<number>, stride: number, x: number, y: number, w: number, h: number, alphaMin = OPAQUE_ALPHA): Box {
  let x0 = w;
  let y0 = h;
  let x1 = 0;
  let y1 = 0;
  for (let j = 0; j < h; j++) {
    const row = (y + j) * stride + x;
    for (let i = 0; i < w; i++) {
      if (alpha[row + i]! >= alphaMin) {
        if (i < x0) x0 = i;
        if (i + 1 > x1) x1 = i + 1;
        if (j < y0) y0 = j;
        if (j + 1 > y1) y1 = j + 1;
      }
    }
  }
  return x1 > x0 ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

/** The smallest rectangle (x, y, w, h) holding every cell, so one readback covers all the frames of a sheet and nothing else of a shared source. */
export function unionRect(cells: readonly { x: number; y: number; w: number; h: number }[]): { x: number; y: number; w: number; h: number } | undefined {
  if (cells.length === 0) return undefined;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const c of cells) {
    if (c.x < x0) x0 = c.x;
    if (c.y < y0) y0 = c.y;
    if (c.x + c.w > x1) x1 = c.x + c.w;
    if (c.y + c.h > y1) y1 = c.y + c.h;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
