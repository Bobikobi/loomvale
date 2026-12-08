/**
 * The yellow arrow over what the A button would act on is never drawn over the figure, and never hidden (the manager, 08.12: with the target right below, it lay across the body and read as a
 * fault in the figure's drawing; drawn under the figure it vanished whole). Where its spot meets the figure's box it sits above the head instead. Pure, in world pixels.
 */
import { boxesMeet, figureBox } from './signature';

/** The arrow's picture (world.ts makes `fx-arrow` 7 x 5), and how high its bob lifts it from the spot it is set at. */
export const ARROW = { w: 7, h: 5, bob: 2 } as const;

/** The room kept between the top of the hair and the arrow's tip, art px (4 to a world pixel). */
export const ARROW_CLEAR_ART = 2;

/** Where the arrow's bottom middle goes: `at`, unless the arrow set there meets the figure `height` tall standing at `feet`; then over the head. */
export function arrowSpot(at: { x: number; y: number }, feet: { x: number; y: number }, height: number): { x: number; y: number } {
  const arrow = { l: at.x - ARROW.w / 2, t: at.y - ARROW.h - ARROW.bob, r: at.x + ARROW.w / 2, b: at.y };
  return boxesMeet(arrow, figureBox(feet, feet.y - height)) ? { x: feet.x, y: feet.y - height - ARROW_CLEAR_ART / 4 } : at;
}

/** The first row of an RGBA picture that holds anything, or its height for an empty one: where the hair starts in a frame. */
export function topRow(rgba: ArrayLike<number>, width: number, height: number): number {
  for (let i = 3; i < width * height * 4; i += 4) if ((rgba[i] ?? 0) > 0) return Math.floor(i / 4 / width);
  return height;
}
