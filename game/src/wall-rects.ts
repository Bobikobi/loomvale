/**
 * Where a painted land's walls are, as a few rectangles (speed sweep, LAYERS rows 5 and 8). The walls' picture and the walls' shade are each one image a unit, as large as the unit, and
 * wall fills under 1% of the valley: the rest is empty pixels that still cost their reads, the light and the blend, and leave the ground as it was. So each is drawn only in these
 * rectangles: the same texels at the same places, and a unit with no wall near draws neither.
 *
 * The rectangles are the land's file `painted/<scene>.walls.json`, worked out from its walls pictures by `pnpm painted:walls` (tools/src/painted-walls.ts) and held against them by
 * game/test/wall-rects.test.ts. A land without the file draws whole units, as does `?hold=fullwalls`, for a measure of both in one build.
 */

/** A rectangle in the pixels of the pictures (art px). */
export interface PxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The lever that brings back the whole-unit draws. */
export const FULL_WALLS = 'fullwalls';

/**
 * How far from a wall its shade can lay a pixel, art px. The shade is the walls blurred by 2.4 px (painted.ts stepWallShade): a canvas blur ends at three sigma, 7.2, so 8, and one to spare.
 * One set of rectangles serves both draws, so the walls' own hold this margin too.
 */
export const SHADE_REACH = 9;

export interface WallRects {
  format: 1;
  scene: string;
  /** the walls pictures it was worked out from, by path: their sha256 */
  plates: Record<string, string>;
  /** the ground pictures with no see-through pixel, by path: their sha256. Only these are drawn with the blending off (painted-meadow.ts solidRun). */
  solid?: Record<string, string>;
  /** [x, y, w, h] in land art px, none over another, each inside one unit */
  rects: [number, number, number, number][];
}

/** The land's file, or undefined when there is none, or it is another land's or not of this shape (whole units are then drawn). */
export function parseWalls(raw: unknown, scene: string): WallRects | undefined {
  const d = raw as Partial<WallRects> | null | undefined;
  if (!d || d.format !== 1 || d.scene !== scene || !Array.isArray(d.rects)) return undefined;
  const good = d.rects.every((r) => Array.isArray(r) && r.length === 4 && r.every((v) => Number.isInteger(v) && v >= 0) && r[2] > 0 && r[3] > 0);
  return good ? (d as WallRects) : undefined;
}

/**
 * What to draw of a unit's walls, and of their shade, in the unit's own pixels: its rectangles, none for a unit with no wall near. The whole unit under the lever, on a land without the
 * file, and where a rectangle crosses the unit's edge (the units are no longer the ones the file was made for).
 */
export function wallCuts(data: WallRects | undefined, unit: PxRect, full = false): PxRect[] {
  const whole = [{ x: 0, y: 0, w: unit.w, h: unit.h }];
  if (!data || full) return whole;
  const out: PxRect[] = [];
  for (const [x, y, w, h] of data.rects) {
    if (x + w <= unit.x || y + h <= unit.y || x >= unit.x + unit.w || y >= unit.y + unit.h) continue;
    if (x < unit.x || y < unit.y || x + w > unit.x + unit.w || y + h > unit.y + unit.h) return whole;
    out.push({ x: x - unit.x, y: y - unit.y, w, h });
  }
  return out;
}
