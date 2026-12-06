/**
 * The points sampled on the figure's drawn silhouette, for the see-through (painted.ts figScale): the frame cut into blocks of `step` art
 * pixels from the lowest opaque row up, one point at the middle of each block that holds an opaque pixel there.
 * Pure array code: the tests run it on small pictures.
 */

/** A frame's rectangle in its sheet's RGBA pixels (Phaser's cutX, cutY, cutWidth, cutHeight). */
export interface Cut {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * [across from the frame's middle, up from the lowest opaque row], each times `scale` (art px as drawn). The pixel read is the whole-number
 * pixel under the block's middle: a block's middle is at `step / 2`, a fraction for an odd step, and a typed array read at a fraction is
 * `undefined`, which once made every point read as empty (the see-through never opened).
 */
export function silhouettePoints(rgba: ArrayLike<number>, sheetWidth: number, cut: Cut, step: number, scale: number): [number, number][] {
  const alphaAt = (x: number, y: number): number => rgba[((cut.y + y) * sheetWidth + cut.x + x) * 4 + 3] ?? 0;
  let bottom = -1;
  for (let y = 0; y < cut.h; y++) for (let x = 0; x < cut.w; x++) if (alphaAt(x, y) > 0) bottom = y;
  const points: [number, number][] = [];
  for (let y = bottom; y >= 0; y -= step) {
    for (let x = step / 2; x < cut.w; x += step) {
      if (alphaAt(Math.floor(x), y) > 0) points.push([(x - cut.w / 2) * scale, (bottom - y) * scale]);
    }
  }
  return points;
}
