import { POUR_B } from './rain-core';
/**
 * The scale of the painted rain (the owner, 24.12): one line from nothing to a downpour, read from the air's own rain number (0 to 1) and never a switch. Three points on it are looks the owner
 * has seen or asked for, the rest is the straight way between them:
 *
 *   LIGHT  the rain as it was before 24.12, two thirds of a drop's own strength at night
 *   FULL   the rain the owner took on 24.12: the band's own strength at night, the day's in a light
 *   1      a downpour: denser and stronger than both, by day as dense as at night
 *
 * Below LIGHT the drops thin out to none. Pure: numbers only, nothing allocated.
 */
export const LIGHT = 0.35;
export const FULL = 0.65;

/** a value at no rain, LIGHT, FULL and the downpour */
// trial only: `?spread=1.2` and `?haze=1` try another size and another haze
const trial = (key: string, own: number): number => Number((typeof location !== 'undefined' && new URLSearchParams(location.search).get(key)) || own);
const SPREAD = trial('spread', 1.5);
const HAZE = trial('haze', 1.5);

type Line = readonly [none: number, light: number, full: number, pour: number];

export const RAIN_SCALE = {
  /** the drops in the air, in shares of the band's own count (`RAIN_LOOK.screenDrops`); the downpour's is just under the cap of the pool on a full screen (rain-core.ts ALIVE_MAX) */
  drops: { night: [0, 1, 1, POUR_B ? 2.4 : 1.77], day: [0, 1.15, 1.4, POUR_B ? 2.4 : 1.77] },
  /** a streak's opacity, in shares of its drop's own: at night away from every light, and by day or in a light's pool (held at 1 on its texture) */
  streak: { night: [0.55, 0.67, 1, 1.4], day: [1.1, 1.6, 2.6, 2.6] },
  /** the streak's width scale: at the day's 1.5 the whole streak is 3 px, the most a drop's trail may be */
  width: { night: [1, 1, 1, 1.4], day: [1.2, 1.3, 1.5, 1.5] },
  /** the opacity of a mark that shows by being pale (a splash, a ring on water, a leaf's flick); in a light's pool at night NIGHT_MARK is taken off it (painted-rain.ts). Up to FULL it is quieter
   *  than the streaks; in the downpour the ground answers as clearly as the drops fall */
  splash: { night: [0.6, 0.67, 0.67, 1.7], day: [1.2, 1.6, 2.3, 2.6] },
  /** how large a splash is, in shares of its own size: it grows only toward the downpour */
  spread: { night: [1, 1, 1, SPREAD], day: [1, 1, 1, SPREAD] },
  /** a damp spot's opacity: quiet at every strength */
  damp: { night: [0.6, 0.67, 0.67, 0.67], day: [1.2, 1.6, 2.3, 2.3] },
  /** the mist's haze far from her, in shares of its own: heavy rain hides the far ground; exactly 1 up to FULL, so every other weather draws its own picture */
  haze: { night: [1, 1, 1, HAZE], day: [1, 1, 1, HAZE] },
} as const satisfies Record<string, { night: Line; day: Line }>;

const at = (line: Line, s: number): number => {
  if (s <= 0) return line[0];
  if (s < LIGHT) return line[0] + ((line[1] - line[0]) * s) / LIGHT;
  if (s < FULL) return line[1] + ((line[2] - line[1]) * (s - LIGHT)) / (FULL - LIGHT);
  return s < 1 ? line[2] + ((line[3] - line[2]) * (s - FULL)) / (1 - FULL) : line[3];
};

/** A look of the scale at rain `s` (0 to 1) and `night` (0 by day, 1 at full night). */
export function scaleAt(look: keyof typeof RAIN_SCALE, s: number, night: number): number {
  const { night: dark, day } = RAIN_SCALE[look];
  const d = at(day, s);
  return d + (at(dark, s) - d) * night;
}
