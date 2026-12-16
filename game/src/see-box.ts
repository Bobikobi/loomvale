/**
 * The see-through test (painted.ts stepSeeThrough) asks, for every piece in front of her, how many of her sampled body points fall on one of the piece's opaque
 * pixels. A point can only count when its frame pixel is inside the frame: `floor((p - corner) * art)` in 0..size-1 on both axes. So a piece whose frame the box of all
 * her points does not reach cannot count one, and the per-point walk (about 40 points, and an alpha read for each inside the frame) is skipped for it, with the same answer (0 points).
 * Only a clear miss skips: the edges carry a hair of margin so a point on a frame's edge still reaches the per-point test.
 */

export interface PointBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The box round a list of points (an empty list gives a box that touches nothing). */
export function pointBox(pts: readonly (readonly [number, number])[]): PointBox {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [px, py] of pts) {
    if (px < left) left = px;
    if (px > right) right = px;
    if (py < top) top = py;
    if (py > bottom) bottom = py;
  }
  return { left, right, top, bottom };
}

const MARGIN = 1e-6;

/** Whether the box can reach a frame whose top-left corner is (left, top) and whose size is (w, h) frame pixels at `art` pixels to the unit. False only for a clear miss. */
export function boxReaches(box: PointBox, left: number, top: number, w: number, h: number, art: number): boolean {
  return box.right >= left - MARGIN && box.left < left + w / art + MARGIN && box.bottom >= top - MARGIN && box.top < top + h / art + MARGIN;
}
