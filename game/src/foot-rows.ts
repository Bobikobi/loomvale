import { type Disc, FOOT_DRAWN, SOLE_DRAWN } from './walking';

/** The height of a row, art px: half a tile, so a walk straight up or down the land comes to a new row a few times a second. */
const ROW = 32;
/** How far north and south of a body (art px) a foot can have a say in the row she sorts by: the reaches of contact.ts `behindTrunk` and `beforePiece` (`FOOT_DRAWN`), and of `footRow` (`SOLE_DRAWN`). */
const NORTH = FOOT_DRAWN;
const SOUTH = Math.max(FOOT_DRAWN, SOLE_DRAWN);

/**
 * The rows of each list of feet, each filled the first time a body stands in it. They belong to the list itself, and a list is never written into: whoever changes a foot hands out a new one (kit-feet.ts
 * `feetAt`, painted.ts `trunkDiscs`), which starts with no rows. So a row cannot be older than the feet it is read for.
 */
const kept = new WeakMap<readonly Disc[], Map<number, readonly Disc[]>>();

/**
 * The feet of `discs` that can have a say in the depth of a body at `y`, art px: the whole width of the land, since a piece's edge (`sill`) is measured from the piece and not from its circle.
 * Some of them stand just out of reach; the questions of contact.ts measure each one again, so what they answer is what the whole list answers.
 */
export function feetBeside(discs: readonly Disc[], y: number): readonly Disc[] {
  let rows = kept.get(discs);
  if (!rows) kept.set(discs, (rows = new Map()));
  const row = Math.floor(y / ROW);
  let feet = rows.get(row);
  if (!feet) {
    const [from, to] = [row * ROW - NORTH, (row + 1) * ROW + SOUTH];
    rows.set(row, (feet = discs.filter((d) => d.y > from && d.y < to)));
  }
  return feet;
}
