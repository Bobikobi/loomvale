/**
 * Which evening a day has (track #118). The river world's light table holds its calm sunset in its own rows and three more evenings beside them (painted-light.json `evenings`); this file
 * chooses one from the day's weather and the day number and from nothing of the player's, so the same day under the same sky gives everyone the same evening. Pure: no Phaser, no browser.
 *
 * Two evenings in a row never match, and the choice does not look back to make sure of it: a phone in the shared world is told today's sky alone. The even days choose from
 * one pair (rain, haze) and the odd days from the other (cold, calm), so neighbours cannot meet whatever their weather is.
 */
import type { WeatherName } from '@game/schema';

import { CLOUD_BUCKETS } from './sky';
import { WIND_SEASON } from './wind';

/** calm: the table's own rows; cold: grey, for an overcast sky; rain: the clear air a rain leaves; haze: soft and pale, for a still, warm day. */
export type Evening = 'calm' | 'cold' | 'rain' | 'haze';

type Pair = readonly [even: Evening, odd: Evening];

/**
 * The evening of an even and of an odd day, by the day's sky, by season. The game has no season yet: `none` is the year round, and a season takes its place here under its own name, as a
 * row's wind does. A season's rows keep the two pairs apart (game/test/evening.test.ts).
 */
export const EVENINGS: Readonly<Record<string, Readonly<Record<'rain' | 'overcast' | 'clear', Pair>>>> = {
  none: { rain: ['rain', 'cold'], overcast: ['haze', 'cold'], clear: ['haze', 'calm'] },
};

/** The evening of a day: `sky` is the day's weather over the player (none from a server that sends none), `cloud` the day's cloud bucket (sky.ts). Fog and the heaviest cloud are overcast. */
/** TRIAL ONLY, never lands: the days 100 to 107 show the eight evenings of a year. */
export const TRIAL_EVENINGS = ['spring-dry', 'spring-after-rain', 'summer-dry', 'summer-still-warm', 'autumn-broken-cloud', 'autumn-overcast', 'winter-clear-cold', 'winter-broken-cloud'] as const;

export function eveningOf(day: number, sky: WeatherName | undefined, cloud: number, season: string = WIND_SEASON): Evening {
  const trial = TRIAL_EVENINGS[day - 100];
  if (trial) return trial as unknown as Evening;
  const of = EVENINGS[season] ?? EVENINGS['none']!;
  const pair = sky === 'rain' ? of.rain : sky === 'fog' || cloud === CLOUD_BUCKETS.length - 1 ? of.overcast : of.clear;
  return pair[day % 2 === 0 ? 0 : 1];
}

/** The minutes in which the evenings differ on the screen, both ends left out: from the last row they share before the sunset to the first one after it. */
export const EVENING_SHOWS = [17 * 60 + 30, 20 * 60] as const;

/** True while the evening's own rows are in the picture: the choice is then held, so a change of sky does not turn the colour in one frame. */
export const eveningShows = (minute: number): boolean => minute > EVENING_SHOWS[0] && minute < EVENING_SHOWS[1];
