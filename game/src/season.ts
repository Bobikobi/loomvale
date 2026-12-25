/**
 * Where the real year stands, as one number (docs/design/NATURE.md section 3; DECISIONS 2026-10-09, "The valley's year is the real year"). Pure: the date goes in, so a replay, a still
 * and a test give their own. A whole number is the middle of a season by the northern months: 0 the middle of winter, 1 of spring, 2 of summer, 3 of autumn, and 4 is winter again,
 * the same place as 0. It moves by about a hundredth a day and never steps at the first of a month: a season turns to the next around the half.
 */
import type { SEASONS } from '@game/schema';

export type Season = (typeof SEASONS)[number];

/** The middle of winter (December to February), from where the number counts. */
const midwinter = (year: number): number => Date.UTC(year, 0, 15, 12);

/** the last date asked and its answer: a date holds for a whole day of the game, so the calendar is read once for it */
let lastDate = NaN;
let lastSeason = 0;

/** The season's number on a real date (UTC ms), 0 up to 4. */
export function seasonOf(dateMs: number): number {
  if (dateMs === lastDate) return lastSeason;
  const year = new Date(dateMs).getUTCFullYear();
  const from = dateMs < midwinter(year) ? year - 1 : year;
  lastDate = dateMs;
  lastSeason = (4 * (dateMs - midwinter(from))) / (midwinter(from + 1) - midwinter(from));
  return lastSeason;
}

const BY_NUMBER: readonly Season[] = ['winter', 'spring', 'summer', 'autumn'];

/** The season a number lies in, for a reader that wants a name: from half a season before its middle to half after it. */
export const seasonName = (season: number): Season => BY_NUMBER[Math.round(season) % 4]!;
