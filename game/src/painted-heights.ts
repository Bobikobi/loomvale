/**
 * Where each piece of a painted land meets the ground, column by column, and how tall it stands. The land's file (`game/painted/<scene>.heights.json`, written from
 * the object library's index, measured from each picture by code) names a piece by its id (painted-pieces.ts) and gives:
 * - `foot_line`: the lowest drawn row of each column of the piece, smoothed over 5 columns, as polylines `[[x, y], ...]` in the piece's own art px (origin at the top
 *   left of its box, scene.json `x0`, `y0`); a gap of empty columns starts a new polyline, and a point stands wherever the slope changes;
 * - `height_max`: the greatest drawn height of one column, in art px.
 *
 * One rule decides who covers whom on a painted land: a pixel is drawn over her when the ground row it stands over is in front of her feet (painted-depth.ts `inFront`).
 * For a piece lying along the ground that row is its foot line at the pixel's column, not one row for the whole piece. A piece's `height_max` is also its step height:
 * how high a body must step to get onto it.
 *
 * The scene's depth step (painted.ts stepLow) reads the line for the pieces that lie or are sunk (the land's rests); nothing reads `height_max` yet. Pure, so a test can hold it with no scene.
 */
import { pieceOf, type Pieces } from './painted-pieces';

/** One piece's line and height. */
export interface PieceHeight {
  foot_line: [number, number][][];
  height_max: number;
}

/** The land's file: piece id to its line and height. */
export interface Heights {
  format: 1;
  scene: string;
  pieces: Record<string, PieceHeight>;
}

const ID = /^[0-9a-f]{12}$/;
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** A polyline as written: one or more points (a single point for a single column), x rising, every coordinate a whole number of art px. */
function line(v: unknown): v is [number, number][] {
  if (!Array.isArray(v) || v.length === 0) return false;
  let last = -1;
  for (const p of v) {
    if (!Array.isArray(p) || p.length !== 2 || !whole(p[0]) || !whole(p[1]) || p[0] <= last) return false;
    last = p[0];
  }
  return true;
}

function entry(v: unknown): PieceHeight | undefined {
  const e = v as Partial<PieceHeight> | null;
  if (!e || !whole(e.height_max) || !Array.isArray(e.foot_line) || !e.foot_line.every(line)) return undefined;
  return { foot_line: e.foot_line, height_max: e.height_max };
}

/**
 * The land's file from its parsed json, or undefined when it is not the file (wrong format, not this land's, no map of pieces). An entry that is not a piece id with a
 * sound line and height is left out on its own: a bad entry costs its own piece, never the rest of the land's.
 */
export function parseHeights(raw: unknown, scene: string): Heights | undefined {
  const r = raw as Partial<Heights> | null;
  if (!r || r.format !== 1 || r.scene !== scene || !r.pieces || typeof r.pieces !== 'object' || Array.isArray(r.pieces)) return undefined;
  const pieces: Record<string, PieceHeight> = {};
  for (const [id, v] of Object.entries(r.pieces)) {
    const e = ID.test(id) ? entry(v) : undefined;
    if (e) pieces[id] = e;
  }
  return { format: 1, scene, pieces };
}

/** Scene object `i`'s line and height, through the pieces file; undefined when the land has either file missing or does not name it. */
export function heightOf(heights: Heights | undefined, pieces: Pieces | undefined, i: number): PieceHeight | undefined {
  const id = pieceOf(pieces, i);
  return id === undefined ? undefined : heights?.pieces[id];
}

/** The foot row at column `x` of the piece (its own art px): linear between the points, halves rounded up; undefined where no polyline covers `x`. */
export function footRowAt(h: PieceHeight, x: number): number | undefined {
  for (const pts of h.foot_line) {
    const first = pts[0]!;
    const end = pts[pts.length - 1]!;
    if (x < first[0] || x > end[0]) continue;
    for (let k = 1; k < pts.length; k++) {
      const [x0, y0] = pts[k - 1]!;
      const [x1, y1] = pts[k]!;
      if (x <= x1) return x1 === x0 ? y0 : Math.floor(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) + 0.5);
    }
    return first[1];
  }
  return undefined;
}

/**
 * Whether a body stands in front of the foot line of a piece lying along the ground: the rule of painted-depth.ts `inFront`, read column by column over the columns
 * `[from, to)` of the piece the body covers, with its drawn feet on row `row` (both the piece's own art px). A column whose foot row is below the feet is in front of
 * the body. A piece is one picture and takes one side, so most columns win and an even count stays behind. False where the body covers no column of the line.
 */
export function inFrontOfLine(h: PieceHeight, from: number, to: number, row: number): boolean {
  let past = 0;
  for (let x = from; x < to; x++) {
    const foot = footRowAt(h, x);
    if (foot !== undefined) past += foot <= row ? 1 : -1;
  }
  return past > 0;
}
