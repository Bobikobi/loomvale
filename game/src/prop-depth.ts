/**
 * Where a map's prop sorts against the figure. What stands sorts by its foot row (the bottom of its tile), so a body behind it is covered and a body before it covers it.
 * What lies on the ground (a road's stones, grass to walk through) sorts under every body. `solid` says only whether a foot may cross the tile: a tree she can walk past
 * stands as every tree does (the owner: the figure is never drawn over a tree she stands behind).
 */

/** The figure wins a tie by a quarter of a world unit (one art px): a part whose foot row is her feet's row lies under her, one a row further forward covers her. */
export const FEET_TIE = 0.25;

/** The figure's depth: her row and how far her drawn feet reach below it, held under `cap` against a trunk before her. World units. */
export function figureDepth(y: number, feetBelow: number, cap: number): number {
  return Math.min(y + feetBelow, cap) + FEET_TIE;
}

/** Whether a kit picture is a tree, by its base name: `tree_oak`, `dead_tree`, `young_tree`. */
export function isTree(name: string): boolean {
  return /(^|_)tree(_|$)/.test(name);
}

/** A prop's depth: `bottom` (its foot row, world units) when it stands, else `flat`. `hangs`: a board that hangs on a pivot. */
export function propDepth(p: { name: string; solid: boolean; hangs?: boolean }, bottom: number, flat: number): number {
  return p.solid || p.hangs === true || isTree(p.name) ? bottom : flat;
}
