import { gridOrigin, type Bundle } from '@game/kernel';

/**
 * Shut rows above the painted valley: ground the map has and the painting does not reach yet. The change that paints and opens them sets
 * this one number to 0.
 */
export const PAINTED_TOP_ROWS = 5;

type Sized = { width: number; height: number; frame?: number };

/** The shut rows on top of this map that no chart shows: the shipped valley's from frame 3 on, none on a made-up or an older map. */
export function paintedTopRows(map: Sized): number {
  return map.width === 41 && map.height === 35 && (map.frame ?? 1) >= 3 ? PAINTED_TOP_ROWS : 0;
}

/**
 * The row the map's ground began at before rows were put on top of it (kernel world.ts `gridOrigin`). Unlike the number above it stays when the
 * rows are painted, until a map is redrawn (`remap`): what a save keeps by row (the squares of the chart walked) and what a tile's own number picks (a mirror, a lean, a delay)
 * is counted from here, so neither changed when the map grew.
 */
export function firstRow(map: Pick<Bundle['map'], 'moved' | 'remap' | 'earlier'>): number {
  return gridOrigin(map)[1];
}

/** The part of a map shown on the player's chart, and its source-to-chart row. */
export function chartFrame(width: number, height: number, topRows: number): { width: number; height: number; row: (sourceY: number) => number } {
  const top = Math.max(0, Math.min(height, topRows));
  return { width, height: height - top, row: (sourceY) => sourceY - top };
}
