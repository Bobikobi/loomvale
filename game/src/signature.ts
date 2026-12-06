/**
 * A creator's signature is a page label pinned over its sign (world.ts `signatureEl`, play3d/world3d.ts). It hangs on the sign's top edge, so a figure standing just north of
 * the sign, or beside it, stood under the label and wore it across the body (measured at 844 x 390: up to 45 percent of the figure's box, 76 percent of its lower half). The
 * label gives way, fading out while the figure's box meets its own, and comes back when she steps off. Both worlds read the one rule here.
 */

/** A rectangle in page pixels. */
export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** The notch under the label that points at the sign (style.css `.signature::after`), in page pixels below the box. */
export const NOTCH = 7;

/** The figure's width over her height: her visible box is about this much as wide as it is tall (25 over 59 page px at the painted size). */
export const FIGURE_WIDTH_OVER_HEIGHT = 0.42;

/** The label's box: it hangs from `at` (its bottom middle), `w` x `h` page pixels, and its notch reaches `NOTCH` below. */
export function labelBox(at: { x: number; y: number }, w: number, h: number): Box {
  return { l: at.x - w / 2, t: at.y - h, r: at.x + w / 2, b: at.y + NOTCH };
}

/** The figure's box from her feet (the middle of her base) and the page y of her head. */
export function figureBox(feet: { x: number; y: number }, headY: number): Box {
  const half = (Math.abs(feet.y - headY) * FIGURE_WIDTH_OVER_HEIGHT) / 2;
  return { l: feet.x - half, t: Math.min(headY, feet.y), r: feet.x + half, b: Math.max(headY, feet.y) };
}

/** Whether two boxes share any area. */
export function boxesMeet(a: Box, b: Box): boolean {
  return a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
}
