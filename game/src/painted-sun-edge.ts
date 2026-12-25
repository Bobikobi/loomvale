/**
 * The figure's edge (painted.ts `layEdge`: eight flat copies of her frame, one art pixel out): a dark line in the ground's own colour, by day and by night.
 *
 * Pure. Until 2026-12-22 a ground darker than 0.3 in lightness took a pale rim by day in place of the dark line (public #1028 F4 gave that rim the sun's colour on its sun side).
 * Along one walk the ground crosses that value, so the line jumped to white for a few steps under a crown and back. The line follows the ground without a switch now.
 */

/** The line's share of the ground's own colour. */
const LINE = 0.25;
/** The same where a near-black line all round read as too strong or too coarse (the owner, 24.12): the skeleton in its smoke and the elf whose skin shines (race-fx.ts). It lies halfway to the ground. */
export const LINE_SOFT = 0.5;

/** Pack an [r, g, b] triplet into a single tint number. */
export function packTint(rgb: readonly [number, number, number]): number {
  return (Math.round(Math.max(0, Math.min(255, rgb[0]))) << 16)
       | (Math.round(Math.max(0, Math.min(255, rgb[1]))) << 8)
       | Math.round(Math.max(0, Math.min(255, rgb[2])));
}

/**
 * The edge's one tint over the ground colour under her feet (0-255 a channel): a quarter of the ground, whatever the ground.
 * By night (the owner's pick of 07.12, hub card figure-edge-0712: "B" at night, the day's edge at noon) it is taken through the ground's night light. The edge copies are never lit by the
 * engine while the lantern's pool multiplies them like the ground, so without that light the line would read lighter than the ground round it.
 * `night` is the night's depth, 0 by day to 1 at full night; between the two the edge goes from one to the other. `light` is the light on a flat patch of ground.
 */
export function edgeTint(ground: readonly [number, number, number], light: readonly [number, number, number], night: number, line = LINE): number {
  const k = Math.max(0, Math.min(1, night));
  return packTint([0, 1, 2].map((c) => ground[c]! * line * (1 + (Math.min(1, light[c]!) - 1) * k)) as [number, number, number]);
}

/** The width of the trial's line in pixels of the figure's drawing, from the page's `fineline`: 1 when it is bare, under nothing for `none`, 0 (the game's own line, whatever a trial gives the figure) for `today`, undefined without it. */
export function fineLineOf(query: string): number | undefined {
  const v = new URLSearchParams(query).get('fineline');
  if (v === null) return undefined;
  if (v === 'none') return -1;
  if (v === 'today') return 0;
  const wide = Number(v || 1);
  return wide > 0 && wide <= 2 ? wide : 1;
}
