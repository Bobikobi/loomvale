/** The stands the rain over the animals is filmed from, in the script (`tools/rain-shelter-film.mts`) and in the check that holds them (`tools/test/rain-shelter-film.test.ts`). */
import type { Bundle, WildAnimal } from '@game/kernel';

import type { Cause, Stand } from './calm-without';

type Tile = [number, number];

export interface RainStand {
  name: string;
  /** where she stands, outside the picture: within its 10 x 5.6 tiles of her they notice her and go to no tree */
  stand: Tile;
  /** the minute of the first morning she is put there at, and the dry seconds before the first drop */
  minute: number;
  wait: number;
  /** the middle of the picture, in map tiles: set on the animals */
  look: Tile;
  /** the animals it is of, by their spot */
  cast: Partial<Record<'roe' | 'hare' | 'crow' | 'sparrow', number>>;
  /** the px of the screen that go into the pair of both builds, from the left */
  crop: { x: number; w: number };
}

/**
 * Found on 24.12 by the kernel over 24 places and 34 moments of the day (find-rain-stand.test.ts): no picture of the valley holds the calm ways of more than two of the four kinds to their trees, so there are two stands and
 * the four kinds between them. In both nothing hides an animal at its tree and no two set off in one picture. The pictures stand a little lower than the search had them: on the first stills the deer at its tree was cut by the lower edge.
 */
export const STANDS: RainStand[] = [
  { name: 'deer-and-sparrow', stand: [16, 22], minute: 720, wait: 15, look: [6, 12.1], cast: { roe: 16, sparrow: 28 }, crop: { x: 192, w: 1344 } },
  { name: 'hare-and-crow', stand: [4, 3], minute: 720, wait: 15, look: [25, 18.9], cast: { hare: 35, crow: 31 }, crop: { x: 480, w: 1440 } },
];

/** The rain lasts this long, and the film goes on this long after its last drop: a first minute of each, with the two seconds before the drops end. */
export const RAIN_MS = 62_000;
export const DRY_MS = 60_000;
/** A held rain, in thousandths (game/src/air.ts FULL_RAIN). */
const HELD = 650;

export function standOf(b: Bundle, p: RainStand): Stand {
  // tick 0 is noon of the first day; what is waited for is its way to a tree
  return { stand: p.stand, face: [-1, 0], tick: Math.round((((p.minute + 720) % 1440) / 1440) * b.params.day_length_ms), waitMs: p.wait * 1000, longMs: RAIN_MS + DRY_MS, who: Object.values(p.cast), answer: (a: WildAnimal) => !!a.c.cover };
}

export const rainFall: Cause = (_world, ms) => (ms >= 0 && ms < RAIN_MS ? HELD : 0);
