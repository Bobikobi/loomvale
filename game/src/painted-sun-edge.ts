/**
 * The figure's edge (painted.ts `layEdge`: eight flat copies of the frame, `EDGE_PX` out): a line darker than the ground, in its own colour, by day and by night.
 *
 * Pure. Until 2026-12-22 a ground darker than 0.3 in lightness took a pale rim by day in place of the dark line (public #1028 F4 gave that rim the sun's colour on its sun side).
 * Along one walk the ground crosses that value, so the line jumped to white for a few steps under a crown and back. The line follows the ground without a switch now.
 */

/** The line's width in screen px of the 1920 x 1080 view, the same for every figure whatever its sheet's scale (one art pixel of the land is 3). 0: no line. */
export const EDGE_PX: number = 2;
/** The camera's zoom in that view, screen px a world unit. */
const VIEW_ZOOM = 12;
/** The line's width in world units under a camera's zoom: whole screen px, so opposite sides are alike, and never under one, so no side of it drops out on a small screen. */
export function edgeWidth(zoom: number, px = EDGE_PX): number {
  return px > 0 && zoom > 0 ? Math.max(1, Math.round((px * zoom) / VIEW_ZOOM)) / zoom : 0;
}
/** The line's share of the ground's own colour. */
const LINE = 0.5;

/** The eight ways a copy stands off the figure, in widths of the line. */
export const EDGE_DIRS: readonly (readonly [number, number])[] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

/** Pack an [r, g, b] triplet into a single tint number. */
export function packTint(rgb: readonly [number, number, number]): number {
  return (Math.round(Math.max(0, Math.min(255, rgb[0]))) << 16)
       | (Math.round(Math.max(0, Math.min(255, rgb[1]))) << 8)
       | Math.round(Math.max(0, Math.min(255, rgb[2])));
}

/**
 * The edge's one tint over the ground colour under her feet (0-255 a channel): `LINE` of the ground, whatever the ground.
 * By night (the owner's pick of 07.12, hub card figure-edge-0712: "B" at night, the day's edge at noon) it is taken through the ground's night light. The edge copies are never lit by the
 * engine while the lantern's pool multiplies them like the ground, so without that light the line would read lighter than the ground round it.
 * `night` is the night's depth, 0 by day to 1 at full night; between the two the edge goes from one to the other. `light` is the light on a flat patch of ground.
 */
export function edgeTint(ground: readonly [number, number, number], light: readonly [number, number, number], night: number): number {
  const k = Math.max(0, Math.min(1, night));
  return packTint([0, 1, 2].map((c) => ground[c]! * LINE * (1 + (Math.min(1, light[c]!) - 1) * k)) as [number, number, number]);
}
