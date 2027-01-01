import { variantBase } from './cast';

/**
 * Where a map's prop sorts against the figure. `solid` says whether a body can cross the tile; it says nothing of how a thing sorts. What stands up, a tree or a post she
 * can walk past too, sorts by its foot row (the bottom of its tile): a body behind it is covered and a body before it covers it. Only what lies flat on the ground stays
 * under every body.
 */

/** The figure wins a tie by a quarter of a world unit (one art px): a part whose foot row is her feet's row lies under her, one a row further forward covers her. */
export const FEET_TIE = 0.25;

/**
 * The row a jumping figure sorts by, frame by frame: it goes from the row of the take-off (`was`, then the answer of the frame before) to the row of the landing (`to`) and never back, so a thing keeps its
 * order through a jump that has it on one side at both ends, and changes it once in a jump that does not, where the ground under her (`now`) passes the thing's row.
 */
export function airRow(was: number, now: number, to: number): number {
  return to >= was ? Math.max(was, Math.min(now, to)) : Math.min(was, Math.max(now, to));
}

/** The figure's depth: her row and how far her drawn feet reach below it, held under `cap` against a trunk before her. World units. */
export function figureDepth(y: number, feetBelow: number, cap: number): number {
  return Math.min(y + feetBelow, cap) + FEET_TIE;
}

/** How far past the row of the figure's soles, world units, a beast that bites from beside them may be found and still count as on that row: its place is a frame old while they walk. */
export const BESIDE_LAG = 3;

/**
 * The depth of a beast beside the figure, or of the dust under it: `row` is its own, `soles` the figure's drawn soles and `depth` the figure's own depth, which a trunk before them or a
 * jump can hold over the soles. On their row it lies under them; further forward it keeps its own row.
 */
export function besideDepth(row: number, soles: number, depth: number): number {
  return row <= soles + BESIDE_LAG ? Math.min(row, depth - FEET_TIE / 2) : row;
}

/**
 * The kit's props that lie flat on the ground, by name; every other prop stands up. The classes `flat-round` and `flat-ground` of tools/src/angles/classes.json, which
 * the game does not carry: test/prop-depth.test.ts holds the two together.
 */
export const LIES_FLAT: ReadonlySet<string> = new Set(['crossing_mark', 'hazard_pit', 'campfire_lit', 'campfire_unlit', 'berries_fallen', 'burnt_heap', 'burnt_thin', 'burnt_patch']);

/** A prop's depth by its picture's name: `bottom` (its foot row, world units), or `flat` when it lies on the ground and a body can cross it. */
export function propDepth(name: string, solid: boolean, bottom: number, flat: number): number {
  return !solid && LIES_FLAT.has(variantBase(name)) ? flat : bottom;
}

/**
 * The row a resource's picture sorts by. One that stops a body (a tree to fell, its stump and its sapling) sorts by the foot it is drawn on, `below` over its tile's lower edge: her soles are past the foot
 * there before they reach the edge, and the tree was drawn over her. Every other one keeps its tile's edge, as a prop does.
 */
export function resourceRow(solid: boolean, bottom: number, below: number): number {
  return solid ? bottom - below : bottom;
}

/**
 * The trees to fell whose picture meets a painted thing or a prop that stands between their drawn foot and their tile's lower edge, and how far their row may go up from that edge, art px: at the foot itself the
 * other would be drawn over the crown (the pine beside core/oak-trees#13 cut it along an upright line). test/drawn-over-her.test.ts reads the land and holds this list to it.
 */
export const ROW_HELD: Readonly<Record<string, number>> = { 'core/oak-trees#13': 4, 'core/oak-trees#14': 9, 'core/oak-trees#16': 0 };

/** How far over its tile's lower edge the tree `id` sorts, art px: its drawn foot's height (`below`), or less where ROW_HELD says so. */
export function rowRise(id: string, below: number): number {
  return Math.min(below, ROW_HELD[id] ?? below);
}
