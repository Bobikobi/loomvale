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

/**
 * The row of a sheet's cell the glow is laid from: as far over her sole, against her height, as in the first drawing. A `body` smaller than the first drawing (room-native.ts
 * standingBodyOf) has its glow at one place over the ground on every sheet, whatever she holds over her head and wherever a pose puts its feet. `rows` is asked for only where the cell is
 * not the first drawing's.
 */
export function glowRow(h: number, rows: () => StandingRows, body?: { tall: number; sole: number }): number {
  if (body && body.tall < FIRST_BODY) return body.sole + SOLE_BELOW_BOTTOM - (GLOW_OVER_SOLE * body.tall) / FIRST_BODY;
  if (h === FIRST_CELL) return GLOW_ROW;
  const { top, bottom } = rows();
  if (bottom < 0) return (GLOW_ROW / FIRST_CELL) * h;
  // a stone over the head is in the drawing and not in the height
  const tall = Math.min(FIRST_BODY, bottom - top + 1);
  return bottom + SOLE_BELOW_BOTTOM - (GLOW_OVER_SOLE * tall) / FIRST_BODY;
}

/** The world row of a sheet's row on a sprite: `h` is the cell's height, `originY` and `displayHeight` the sprite's. */
export function worldRow(at: { y: number; originY: number; displayHeight: number }, h: number, row: number): number {
  return at.y + (row / h - at.originY) * at.displayHeight;
}

/** How far over her standing sole a fight's word begins on a painted land, world units: where the top edge of the first drawing's cell puts it (27.1 to 27.7 over the races and views). */
const WORD_OVER_SOLE = 27.4;

/** How far over the top of the hair a fight's word begins over a body drawn smaller than the first drawing, world units, by the way it faces: the first human drawing's own (58.9, 58.1 and
 * 57.4 art px). The hair is counted from her stand from the front; from the side and from behind she stands one row higher in her sheets, and that row is in the numbers. */
export const WORD_OVER_HAIR = { down: 14.72, left: 14.73, right: 14.73, up: 14.53 } as const;

/**
 * Where a fight's word begins over a figure: the cell's top edge, at the distance it had before the kit stood at its native sheets (`boxShare`, painted-scale.ts frameBoxShare; 1 on the
 * pixel ground). A cell cut closer than the first drawing's has less air over the head, so there the word keeps its distance from her sole.
 * A body smaller than the first drawing (`body`: the rows it stands, the row its soles stand on, and the way it faces) has more, so over it the word keeps its distance from the hair.
 */
export function wordRow(at: { y: number; originY: number; displayHeight: number }, h: number, boxShare: number, rows: () => StandingRows, body?: { tall: number; sole: number; facing: keyof typeof WORD_OVER_HAIR }): number {
  const edge = at.y - (at.displayHeight * at.originY) / boxShare;
  if (body && body.tall < FIRST_BODY && boxShare !== 1) return worldRow(at, h, body.sole + 1 - body.tall) - WORD_OVER_HAIR[body.facing];
  if (h >= FIRST_CELL || boxShare === 1) return edge;
  const { bottom } = rows();
  return bottom < 0 ? edge : worldRow(at, h, bottom + SOLE_BELOW_BOTTOM) - WORD_OVER_SOLE;
}
