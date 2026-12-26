/**
 * Rows reserved above the painted valley. The change that paints and opens these
 * rows sets this one value to 0; authored scene coordinates then need no offset.
 */
export const PAINTED_TOP_ROWS = 5;

/** Reserved rows belong only to the current 41 x 35 frame, not to made-up or generated maps. */
export function paintedTopRows(map: { width: number; height: number; frame?: number }): number {
  return map.width === 41 && map.height === 35 && map.frame === 3 ? PAINTED_TOP_ROWS : 0;
}

/** The part of a map shown on the player's chart, and its source-to-chart row. */
export function chartFrame(width: number, height: number, topRows: number): { width: number; height: number; row: (sourceY: number) => number } {
  const top = Math.max(0, Math.min(height, topRows));
  return { width, height: height - top, row: (sourceY) => sourceY - top };
}
