/**
 * The yellow arrow over what the A button would act on is never drawn over the figure, and never hidden (the manager, 08.12: with the target right below, it lay across the body and read as a
 * fault in the figure's drawing; drawn under the figure it vanished whole). Where its spot meets the figure's box it sits above the head instead. Pure, in world pixels.
 */
import { boxesMeet, figureBox } from './signature';

/** The arrow's picture (world.ts makes `fx-arrow` 7 x 5), and how high its bob lifts it from the spot it is set at. */
export const ARROW = { w: 7, h: 5, bob: 2 } as const;

/** The room kept between the top of the hair and the arrow's tip, art px (4 to a world pixel). */
export const ARROW_CLEAR_ART = 2;

/** The figure as drawn now, world pixels: its middle, the top of the hair and the soles. The soles lie below the sprite's own y (its anchor is the ground point, inside the drawing). */
export type Drawn = { x: number; head: number; soles: number };

/** Where the arrow's bottom middle goes: `at`, unless the arrow set there meets the figure anywhere from hair to soles; then over the head. */
export function arrowSpot(at: { x: number; y: number }, figure: Drawn): { x: number; y: number } {
  const arrow = { l: at.x - ARROW.w / 2, t: at.y - ARROW.h - ARROW.bob, r: at.x + ARROW.w / 2, b: at.y };
  return boxesMeet(arrow, figureBox({ x: figure.x, y: figure.soles }, figure.head)) ? { x: figure.x, y: figure.head - ARROW_CLEAR_ART / 4 } : at;
}

/** The first row of an RGBA picture that holds anything and the row after the last one: where the hair starts and the soles end in a frame. An empty picture gives [height, height]. */
export function inkRows(rgba: ArrayLike<number>, width: number, height: number): [number, number] {
  let first = height;
  let end = height;
  for (let i = 3; i < width * height * 4; i += 4) {
    if ((rgba[i] ?? 0) === 0) continue;
    const row = Math.floor(i / 4 / width);
    if (first === height) first = row;
    end = row + 1;
  }
  return [first, end];
}
