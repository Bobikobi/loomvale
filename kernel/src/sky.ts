/**
 * The sky over the world: one weather for a region and a day, the same for every player (DECISIONS 2026-10-19), drawn under a
 * key of the world's own that ships with the game, as the wild animals' does. The game in the browser runs without a server, so a key only a server held
 * would leave it no sky; what a reader of the code learns is tomorrow's weather, and no thing is found in one weather alone (G45).
 *
 * Days of the sky are counted by the sky's own number, not by a player's day: `state.sky` is the number of the player's day 0, and `SKIES`
 * names the key each number is drawn under. A save from before the world had a sky (`ONE_SKY_KERNEL`) gets the number that makes its next day
 * the sky's first (`firstSky`), so the day it stands in, below 0, keeps the weather its own key drew. A later key is one more row of `SKIES`, from a
 * number nobody has reached, and a shared clock sets `state.sky`; neither makes a day already played read otherwise.
 */
import type { WeatherName } from '@game/schema';
import type { Bundle } from './bundle';
import { idiv } from './num';
import { cardAt, oddsOf, regionOf, weatherOf } from './reactions';
import { draw, type Seed } from './rng';
import type { State } from './state';

/**
 * The world's keys, each from the sky number it begins at, in rising order. The first is chosen for the days every new player meets: two clear
 * ones, then the first rain, and no fog before it (a test holds them). A key nobody has played under yet may be exchanged; after that, add a row.
 */
export const SKIES: readonly { from: number; key: Seed }[] = [{ from: 0, key: [0x776f726c, 0x64736b79, 0, 276] }];

/** The sky over one region on one day. */
export interface Sky {
  /** the weather, at the odds of the region's card */
  word: WeatherName;
  /** 32 bits of the day's own for what is only drawn (where a cloud stands, how a mist lies): a draw apart, which tells nothing of the word */
  draw: number;
}

/** What the sky reads of a state: the number of its day 0, public, and for the days before the world's sky its own key. */
type Under = Pick<State, 'seed' | 'sky'>;

/** The day's sky over a tile under a key of the world: a pure function of the key, the region and the day, and of nothing of a player's. */
export function skyOf(b: Bundle, worldSeed: Seed, x: number, y: number, day: number): Sky {
  const region = regionOf(b, x, y);
  return { word: weatherOf(worldSeed, region, day, oddsOf(cardAt(b, x, y))), draw: draw(worldSeed, `sky@${region}`, day) };
}

/** The sky's number on a player's day (`dayOf`): below 0 on a day from before the world had a sky. */
export function skyNumber(s: Pick<State, 'sky'>, day: number): number {
  return (s.sky ?? 0) + day;
}

/** The world's key on a sky number; a number before the first row reads the first row's. */
export function skyKey(number: number, skies = SKIES): Seed {
  return (skies.findLast((row) => row.from <= number) ?? skies[0]!).key;
}

/**
 * The world's sky over a tile on a player's day, from what every client holds. On a day from before the world had one its word is not the
 * weather the player has (`weatherOn` is); its draw serves any day.
 */
export function worldSky(b: Bundle, s: Pick<State, 'sky'>, x: number, y: number, day: number): Sky {
  const number = skyNumber(s, day);
  return skyOf(b, skyKey(number), x, y, number);
}

/** The weather over a tile on a player's day, as the rules and the screens read it. The one place a player's own key still speaks: the days from before the world's sky. */
export function weatherOn(b: Bundle, s: Under, x: number, y: number, day: number): WeatherName {
  const number = skyNumber(s, day);
  const [key, count] = number < 0 ? [s.seed, day] : [skyKey(number), number];
  return weatherOf(key, regionOf(b, x, y), count, oddsOf(cardAt(b, x, y)));
}

/** The `sky` that makes the day after `tick` the first of the world's: the day of `tick` and those before it keep their own. */
export function firstSky(b: Bundle, tick: number): number {
  return -(idiv(tick, b.params.day_length_ms) + 1);
}

/**
 * The state under another secret key, as an account takes its opening over from a phone: no day from here on reads the new key for its weather, so a
 * day from before the world's sky becomes the sky's first.
 */
export function underSeed(b: Bundle, s: State, seed: Seed): State {
  const day = idiv(s.tick, b.params.day_length_ms);
  if (skyNumber(s, day) >= 0) return { ...s, seed };
  const { sky: _sky, ...rest } = s;
  return { ...rest, seed, ...(day > 0 ? { sky: -day } : {}) };
}
