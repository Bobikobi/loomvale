/**
 * The rare find of a gathered node (docs/design/COLLECTING.md 2): a roll of its own after each unit, beside the unit and
 * never in its place. Pure integers; `gather` (step.ts) draws the number and moves the item.
 */
import { mulDiv } from './num';

/** `Player.dry` once the first find has come: the counter never runs again. */
export const FIRST_FIND_DONE = -1;

/** The chance in basis points: luck tilts a find of rank rare or better, as a dig's, and nothing passes the ceiling. */
export function sideFindBp(chanceBp: number, rarityRank: number, luckPermille: number, maxBp: number): number {
  return Math.min(maxBp, rarityRank >= 2 ? mulDiv(chanceBp, luckPermille, 1000) : chanceBp);
}

/**
 * What one unit's roll (0 to 9999) gives, and the counter after it. `dry` is how many units in a row gave nothing before
 * the character's first find: at `firstActs` that find comes whatever the roll, and from then on only the roll decides.
 */
export function rollSideFind(roll: number, bp: number, dry: number, firstActs: number): { found: boolean; dry: number } {
  const waiting = dry !== FIRST_FIND_DONE;
  if (roll < bp || (waiting && dry + 1 >= firstActs)) return { found: true, dry: FIRST_FIND_DONE };
  return { found: false, dry: waiting ? dry + 1 : FIRST_FIND_DONE };
}
