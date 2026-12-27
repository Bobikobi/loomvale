/**
 * Which evening a day has (track #118). The river world's light table holds two evenings for each season, a dry one and a wet one (painted-light.json `evenings.year`); this file says where a day
 * stands between them, from the season, the world's day number and the day's weather and from nothing of the player's, so the same day under the same sky gives everyone the same evening. Pure:
 * no Phaser, no browser.
 *
 * Two evenings in a row are never alike, and the choice does not look back to make sure of it: a phone in the shared world is told today's sky alone. The even days have one half of the way
 * between the two ends and the odd days the other, with the season's own gap between the halves (`evenings.gap`), so neighbours cannot meet whatever their weather is. The weather moves the evening inside its half.
 */
import type { WeatherName } from '@game/schema';

import type { Season } from './season';
import { CLOUD_BUCKETS } from './sky';

/** The two ends of each season's evenings: under a clear sky, and with rain or cloud in it. */
export const SEASON_ENDS = {
  winter: ['winter-clear-cold', 'winter-broken-cloud'],
  spring: ['spring-dry', 'spring-after-rain'],
  summer: ['summer-dry', 'summer-still-warm'],
  autumn: ['autumn-broken-cloud', 'autumn-overcast'],
} as const satisfies Record<Season, readonly [string, string]>;

/** The seasons by their number (season.ts), and the seasons whose even days have the first end: so chosen that the even and the odd evenings stay apart while one season turns to the next. */
const BY_NUMBER: readonly Season[] = ['winter', 'spring', 'summer', 'autumn'];
const EVEN_IS_DRY: Readonly<Record<Season, boolean>> = { winter: true, spring: false, summer: false, autumn: false };

/** How far to each side of the half a season's evenings turn to the next one's, in seasons: about a fortnight. Outside it a season has its own evenings alone. */
export const TURN = 1 / 6;

/** How much of rain and cloud the day's sky has, 0 to 1 (none from a server that sends no word). */
export const wetness = (sky: WeatherName | undefined, cloud: number): number => (sky === 'rain' || sky === 'fog' ? 1 : cloud / CLOUD_BUCKETS.length);

/** The place of a day between its season's two ends, 0 the first and 1 the second. `day` is the world's own number and may lie below 0. */
export function placeOf(season: Season, gap: number, day: number, wet: number): number {
  const half = (1 - gap) / 2;
  const even = Math.abs(day % 2) === 0;
  return even === EVEN_IS_DRY[season] ? half * wet : 1 - half + half * wet;
}

/** The two seasons round a season's number (0 up to 4) and how far the first has turned to the second, 0 to 1. */
export function turnOf(season: number): readonly [from: Season, to: Season, turned: number] {
  const i = Math.floor(season);
  const x = Math.min(1, Math.max(0, (season - i - 0.5 + TURN) / (2 * TURN)));
  return [BY_NUMBER[i % 4]!, BY_NUMBER[(i + 1) % 4]!, x * x * (3 - 2 * x)];
}

/** The minutes in which the evenings differ on the screen, both ends left out: from the last row they share before the sunset to the first one after it. */
export const EVENING_SHOWS = [17 * 60 + 30, 20 * 60] as const;

/** True while the evening's own rows are in the picture: the choice is then held, so a change of sky does not turn the colour in one frame. */
export const eveningShows = (minute: number): boolean => minute > EVENING_SHOWS[0] && minute < EVENING_SHOWS[1];
