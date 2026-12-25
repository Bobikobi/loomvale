/**
 * The haze of a dry morning (record: card one-air-b-1224): the far part of the view a little paler, toward the sky's colour, whole at the frame's top and none at its foot, and less on what is
 * light already. It is one mix inside the day's colour pass (grade-shader.ts): no pass and no layer, and none in an hour with no grade.
 */
import type { WeatherName } from '@game/schema';

export const HAZE = {
  /** the most the frame's top gives up to the sky's colour: half of what was first shown */
  top: 0.2,
  sky: [0.8, 0.86, 0.92],
  /** how fast it leaves the light colours, from white down */
  spare: 1.7,
  /** minutes of the day: it gathers, stands and is gone before noon */
  hours: [7 * 60, 9 * 60, 10 * 60 + 30, 11 * 60 + 45],
} as const;

/** The haze's strength at a minute, 0 to HAZE.top. A day of rain has none, and a day of fog has its own mist. */
export function morningHaze(word: WeatherName | undefined, minute: number): number {
  if (word === 'rain' || word === 'fog') return 0;
  const [from, whole, thin, gone] = HAZE.hours;
  const up = Math.min(1, Math.max(0, (minute - from) / (whole - from)));
  const down = Math.min(1, Math.max(0, (gone - minute) / (gone - thin)));
  return HAZE.top * Math.min(up, down);
}

/** One colour (0 to 1 a channel, luma `l`) in a haze of `haze` at the height `up` in the view (0 the foot, 1 the top): the shader's maths, for the tests. */
export function hazed(c: readonly number[], l: number, haze: number, up: number): number[] {
  const t = haze * up * Math.min(1, Math.max(0, (1 - l) * HAZE.spare));
  return c.map((x, i) => x + (HAZE.sky[i]! - x) * t);
}
