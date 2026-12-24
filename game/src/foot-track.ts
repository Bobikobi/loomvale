/**
 * What a walk sheet's own pixels say about the feet, read at load so that any sheet plugs in with nothing typed by hand (track #1309).
 *
 * A foot is the half of the frame on its side of the figure's middle; its sole in a cell is the lowest opaque row of that half. A foot is
 * "down" in a cell when its sole is within `TOL` px of that foot's lowest row anywhere in the sheet (the drawn sole on the ground). A cell with both
 * feet down is a contact pose (double support): where a stop ends. Pure: the scene hands it a pixel reader.
 */

/** How far above its lowest row a sole may sit and still be on the ground, in sheet px. */
export const FOOT_TOL = 1;
/** How far from the row she stands on a sole may be in a pose a stop ends on, in sheet px (half an art px), on a sheet whose planted foot travels with the ground. */
export const SOLE_TOL = 3;

/** The lowest opaque row of the left and the right half of one cell, -1 for a half with no pixel. */
export interface SoleRows {
  left: number;
  right: number;
}

/** Reads the sole rows of every cell. `opaque(cell, x, y)` says whether the pixel (x, y) of the cell is drawn; `w`, `h` the cell's size. */
export function soleRows(opaque: (cell: number, x: number, y: number) => boolean, cells: number, w: number, h: number): SoleRows[] {
  const mid = Math.floor(w / 2);
  const out: SoleRows[] = [];
  for (let c = 0; c < cells; c++) {
    const rows = [-1, -1];
    for (let half = 0; half < 2; half++) {
      const x0 = half === 0 ? 0 : mid;
      const x1 = half === 0 ? mid : w;
      for (let y = h - 1; y >= 0 && rows[half]! < 0; y--) {
        for (let x = x0; x < x1; x++) {
          if (opaque(c, x, y)) {
            rows[half] = y;
            break;
          }
        }
      }
    }
    out.push({ left: rows[0]!, right: rows[1]! });
  }
  return out;
}

/** Which feet are down in each cell: 'L', 'R', 'both' or 'none'. */
export function feetDown(soles: readonly SoleRows[]): ('L' | 'R' | 'both' | 'none')[] {
  const lowL = Math.max(...soles.map((s) => s.left));
  const lowR = Math.max(...soles.map((s) => s.right));
  return soles.map((s) => {
    const l = s.left >= 0 && s.left >= lowL - FOOT_TOL;
    const r = s.right >= 0 && s.right >= lowR - FOOT_TOL;
    return l && r ? 'both' : l ? 'L' : r ? 'R' : 'none';
  });
}

/**
 * The contact cells of a sheet: those with both feet down; with none, those where the feet are nearest to it (the smallest gap to the ground). A sheet whose planted foot travels up or
 * down the picture with the ground has no lowest row that is the ground: it names the row she stands on (kit `clip.sole`), and a stop ends where the lower foot is at that row.
 */
export function contactCells(soles: readonly SoleRows[], sole?: number): number[] {
  if (soles.length === 0) return [];
  if (sole !== undefined) {
    const at = soles.flatMap((s, i) => (Math.abs(Math.max(s.left, s.right) - sole) <= SOLE_TOL ? [i] : []));
    if (at.length > 0) return at;
  }
  const down = feetDown(soles);
  const both = down.flatMap((d, i) => (d === 'both' ? [i] : []));
  if (both.length > 0) return both;
  const lowL = Math.max(...soles.map((s) => s.left));
  const lowR = Math.max(...soles.map((s) => s.right));
  const gap = soles.map((s) => Math.max(lowL - s.left, lowR - s.right));
  const best = Math.min(...gap);
  return gap.flatMap((g, i) => (g === best ? [i] : []));
}

/**
 * How far the pose phase must run ahead, in art px, so that a stop which ends at `walked + dist` shows a contact cell (its middle) when it ends:
 * the pose is distance-locked (one cell per `cellPx` walked), so the stop spreads this correction over its own distance. 0 when the end already falls
 * in a contact cell or the sheet names none.
 */
export function stopCorrection(contacts: readonly number[], cells: number, cellPx: number, walked: number, dist: number): number {
  if (contacts.length === 0 || !(cells > 0) || !(cellPx > 0)) return 0;
  const at = Math.max(0, walked + dist) / cellPx;
  const here = Math.floor(at);
  for (let k = 0; k < cells; k++) {
    if (!contacts.includes((here + k) % cells)) continue;
    return k === 0 ? 0 : (k - (at - here) + 0.5) * cellPx;
  }
  return 0;
}

/**
 * The distance a stop still has to run when its plan is made: the speed has already begun to fall (`now` px a second, from `began`, over `ms`), and the body
 * moves each frame of `dt` ms at the speed of that frame, so what is left is the sum of the frames still to come (not the smooth triangle, which is a third too long at 33 ms a frame).
 */
export function stopRemaining(began: number, now: number, ms: number, dt: number): number {
  if (!(began > 0) || !(now > 0) || !(dt > 0) || !(ms > 0)) return 0;
  const drop = (began / ms) * dt;
  let sum = 0;
  for (let v = now - drop; v > 0; v -= drop) sum += (v * dt) / 1000;
  return sum;
}
