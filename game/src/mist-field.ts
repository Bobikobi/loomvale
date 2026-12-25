import { MIST_FIELD, MIST_REACH } from './mist-form';
import type { PxView } from './water-rects';

/** Cells the target is made larger than the view it was asked for, so a view that grows by a few does not make a new one. */
export const FIELD_SLACK = 16;

/** The cells the mist's kept fields need to cover a view (scene px, y down): the first cell's top left in scene px, and how many there are each way. */
export interface FieldCells {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The cells for a view, a cell round it for the smoothing between them and the reach of the tallest tree below it. They lie on the land's own grid and not on the view's: a cell is the same piece of
 * land wherever she stands, or the banks would swim against the land as she walks.
 */
export function cellsOf(v: PxView, out: FieldCells = { x: 0, y: 0, w: 0, h: 0 }): FieldCells {
  const { cell } = MIST_FIELD;
  const x0 = Math.floor(v.x0 / cell) - 1;
  const y0 = Math.floor(v.y0 / cell) - 1;
  out.x = x0 * cell;
  out.y = y0 * cell;
  out.w = Math.ceil(v.x1 / cell) + 1 - x0;
  out.h = Math.ceil((v.y1 + MIST_REACH) / cell) + 1 - y0;
  return out;
}

/** Whether a target of `w` by `h` cells serves the need: it holds it, and is not one left from a window over four times as large. */
export const serves = (t: { w: number; h: number }, need: { w: number; h: number }): boolean =>
  t.w >= need.w && t.h >= need.h && t.w * t.h <= 4 * (need.w + FIELD_SLACK) * (need.h + FIELD_SLACK);
