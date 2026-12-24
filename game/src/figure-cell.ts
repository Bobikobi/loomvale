/**
 * What the game reads off a figure's sheet by the sheet's own cell (its frame, `w` x `h` in the kit). Every sheet of the first drawing stands 96 rows tall with its soles in the same row
 * of a 128 px cell, and a few numbers were written down for that cell. A sheet with a cell of its own (the carry and the lift at 192, a drawing at another size) is measured instead. Pure.
 */
import { SOLE_BELOW_BOTTOM } from './contact';

/** The first and the last opaque row of a sheet's standing frame (kitart.ts standingRows). */
export interface StandingRows { top: number; bottom: number }

/** The cell of the first drawing, and the rows its body stands tall in it. */
export const FIRST_CELL = 128;
const FIRST_BODY = 96;
/** The row of the first drawing's cell the glow round her is laid from, and how far over her standing sole that is. */
const GLOW_ROW = 94.7;
const GLOW_OVER_SOLE = 23;

/** The row of a sheet's cell the glow is laid from: as far over her sole, against her height, as in the first drawing. `rows` is asked for only where the cell is not the first drawing's. */
export function glowRow(h: number, rows: () => StandingRows): number {
  if (h === FIRST_CELL) return GLOW_ROW;
  const { top, bottom } = rows();
  if (bottom < 0) return (GLOW_ROW / FIRST_CELL) * h;
  // a stone over the head is in the drawing and not in her height
  const tall = Math.min(FIRST_BODY, bottom - top + 1);
  return bottom + SOLE_BELOW_BOTTOM - (GLOW_OVER_SOLE * tall) / FIRST_BODY;
}

/** The world row of a sheet's row on a sprite: `h` is the cell's height, `originY` and `displayHeight` the sprite's. */
export function worldRow(at: { y: number; originY: number; displayHeight: number }, h: number, row: number): number {
  return at.y + (row / h - at.originY) * at.displayHeight;
}

/** How far over her standing sole a fight's word begins on a painted land, world units: where the top edge of the first drawing's cell puts it (27.1 to 27.7 over the races and views). */
const WORD_OVER_SOLE = 27.4;

/**
 * Where a fight's word begins over a figure: the cell's top edge, at the distance it had before the kit stood at its native sheets (`boxShare`, painted-scale.ts frameBoxShare; 1 on the
 * pixel ground). A cell cut closer than the first drawing's has less air over the head, so there the word keeps its distance from her sole.
 */
export function wordRow(at: { y: number; originY: number; displayHeight: number }, h: number, boxShare: number, rows: () => StandingRows): number {
  const edge = at.y - (at.displayHeight * at.originY) / boxShare;
  if (h >= FIRST_CELL || boxShare === 1) return edge;
  const { bottom } = rows();
  return bottom < 0 ? edge : worldRow(at, h, bottom + SOLE_BELOW_BOTTOM) - WORD_OVER_SOLE;
}
