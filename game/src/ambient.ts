/**
 * How much ambient life each preset draws (the pull request that made the split lists what each row costs). Pure, so a test pins the counts.
 *
 * Three levels, read from the `?rich=` groups (config.ts Rich):
 * - full: high (`motionFull`), the counts the valley was tuned at
 * - lite: medium (`motion` without `motionFull`), the same life at lower counts, so a mid phone sees all of it
 * - still: motion off (low, or reduced motion), with fireflies capped at two in view
 *
 * `every` is an emitter's period in ms and `cap` its most alive at once, both for the camera's view.
 */
import type { Rich } from './config';

export type AmbientLevel = 'full' | 'lite' | 'still';

/** An emitter's period (ms) and its cap of live particles. */
export interface Rate {
  every: number;
  cap: number;
}

export interface Ambient {
  level: AmbientLevel;
  flies: Rate;
  butterflies: Rate;
  leaves: Rate;
  /** the share of the rain's drops (and so of its marks on the ground) drawn */
  rain: number;
  /** a fire's embers, and its smoke */
  fireEmbers: number;
  fireSparks: number;
  fireSmoke: number;
  campEmbers: number;
  chimney: number;
}

const FULL: Ambient = {
  level: 'full',
  flies: { every: 600, cap: 8 },
  butterflies: { every: 900, cap: 6 },
  leaves: { every: 600, cap: 10 },
  rain: 1,
  fireEmbers: 10,
  fireSparks: 8,
  fireSmoke: 6,
  campEmbers: 12,
  chimney: 10,
};

const LITE: Ambient = {
  level: 'lite',
  flies: { every: 900, cap: 5 },
  butterflies: { every: 1300, cap: 4 },
  leaves: { every: 900, cap: 5 },
  rain: 0.6,
  fireEmbers: 5,
  fireSparks: 4,
  fireSmoke: 3,
  campEmbers: 6,
  chimney: 6,
};

const STILL: Ambient = {
  ...LITE,
  level: 'still',
  flies: { every: 6000, cap: 2 },
};

export function ambientOf(rich: Pick<Rich, 'motion' | 'motionFull'>): Ambient {
  return rich.motion ? (rich.motionFull ? FULL : LITE) : STILL;
}
