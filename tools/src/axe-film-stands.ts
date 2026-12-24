/** The stand the felling is filmed from, in the script (`tools/axe-noise-film.mts`) and in the check that holds it (`tools/test/axe-noise-film.test.ts`). */
import { type Bundle, wildBlow, wildNoise } from '@game/kernel';

import type { Cause, Stand } from './calm-without';

export interface FellingStand {
  tree: string;
  at: [number, number];
  stand: [number, number];
  /** the minute of the first morning she is put there at, and the seconds she has stood there when the axe first swings */
  minute: number;
  wait: number;
  /** the middle of the picture, in map tiles: set toward the animals, not on her (seat 26, 24.12) */
  look: [number, number];
  /** the animals it is of, by their spot */
  who: number[];
}

/** Found on 24.12 by the kernel over every oak, 7:00 to 18:00: she at the oak's side near the right edge, the hare on open ground six tiles off near the left one; a deer behind two bushes at the edge, whole since the picture was set 0.9 tiles further west. */
export const STANDS: FellingStand[] = [{ tree: 'core/oak-trees#16', at: [28, 20], stand: [29, 20], minute: 720, wait: 8, look: [25.6, 20.23], who: [35, 42] }];

/** How long an animal must stay calm there without the axe, from when it would first swing: longer than the film. */
export const LONG_MS = 12_000;
/** The beat of a felling as the film's step log has it: the first blow 0.3 s after she starts, one every 0.85 s, the trunk down after 2.95 s. */
const BEAT = { first: 300, every: 850, last: 2700, down: 2950 };

export function standOf(b: Bundle, p: FellingStand): Stand {
  const day = b.params.day_length_ms;
  // tick 0 is noon of the first day
  return { stand: p.stand, face: [Math.sign(p.at[0] - p.stand[0]), Math.sign(p.at[1] - p.stand[1])], tick: Math.round((((p.minute + 720) % 1440) / 1440) * day), waitMs: p.wait * 1000, longMs: LONG_MS, who: p.who };
}

export function axeOf(b: Bundle, p: FellingStand): Cause {
  return (world, ms, tick) => {
    if (ms >= BEAT.first && ms <= BEAT.last && (ms - BEAT.first) % BEAT.every < 100) wildBlow(b, world, p.at, tick);
    if (ms >= BEAT.down && ms < BEAT.down + 100) wildNoise(world, p.at, tick);
  };
}
