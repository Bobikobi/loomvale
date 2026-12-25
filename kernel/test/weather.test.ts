/**
 * Weather by day (docs/design/REACTIONS.md, phase B): the sky over a region is a pure function of
 * the world's key, the region and the day, never of the player (sky.ts), and a reaction may hold on it.
 * Weather never touches a fire (the owner, 19.10).
 */
import { beforeAll, describe, expect, test } from 'vitest';

import {
  type Bundle,
  type State,
  type Tile,
  ONE_SKY_KERNEL,
  SKIES,
  WEATHER_ODDS,
  adaptState,
  computeValues,
  dayOf,
  fireBurns,
  hourOf,
  newState,
  reactionHolds,
  regionOf,
  appears,
  cardAt,
  oddsOf,
  serialize,
  skyKey,
  skyOf,
  step,
  waitPermille,
  underSeed,
  weatherOf,
  weatherOn,
  worldSky,
  widenSeed,
} from '@game/kernel';
import type { WeatherName } from '@game/schema';

import { loadPixelBundle } from '../../tools/test/helpers/world.js';

let base: Bundle;

beforeAll(() => {
  base = loadPixelBundle();
});

const SEED = widenSeed(5);
const LOG = 'core/fallen-logs#0';
const REEDS = 'core/reed-bank#0';
const MUSHROOMS = `core/mushrooms-after-rain@${LOG}`;
/** 10:00 on a game day, so the hours of a node or the night never decide the answer */
const MORNING = (b: Bundle) => (b.params.day_length_ms * 10) / 24;

function started(b: Bundle, seed = SEED): State {
  const r = step(b, newState(b, seed), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The first game day from 1 on with this weather over the map, for a game begun under the world's sky. */
function dayWith(b: Bundle, kind: WeatherName): number {
  for (let d = 1; d < 400; d++) if (weatherOn(b, { seed: SEED }, 0, 0, d) === kind) return d;
  throw new Error(`no ${kind} day in 400`);
}

const at = (b: Bundle, day: number) => day * b.params.day_length_ms + MORNING(b);

describe('the weather of a day', () => {
  test('is the same on every call, and falls about as the odds say', () => {
    const region = regionOf(base, 0, 0);
    const days = Array.from({ length: 1000 }, (_, d) => weatherOf(SEED, region, d));
    expect(Array.from({ length: 1000 }, (_, d) => weatherOf(SEED, region, d))).toEqual(days);
    for (const [kind, bp] of WEATHER_ODDS) {
      const share = days.filter((w) => w === kind).length / days.length;
      expect(Math.abs(share - bp / 10_000)).toBeLessThan(0.05);
    }
  });

  test('is one sky for a region, and another region keeps its own', () => {
    const here = Array.from({ length: 60 }, (_, d) => weatherOf(SEED, 'core/world', d));
    const there = Array.from({ length: 60 }, (_, d) => weatherOf(SEED, 'test/far-region', d));
    expect(there).not.toEqual(here);
    // every tile of the hand-made map reads the one region
    expect(regionOf(base, 0, 0)).toBe(regionOf(base, base.map.width - 1, base.map.height - 1));
  });

  test('reads nothing of the player: two players, each with their own key, see one sky', () => {
    const rain = base.reactions['core/reeds-in-rain']!;
    const inst = base.instances[REEDS]!;
    const anchor = { id: REEDS, x: inst.x, y: inst.y, inst };
    const one = started(base);
    const other = started(base, [9, 8, 7, 6]);
    expect(other.seed).not.toEqual(one.seed);
    other.player.race = 'core/skeleton';
    other.player.pocket = 'core/slid-bank';
    other.player.at = [1, 1];
    other.player.attrs.senses += 3;
    for (let d = 0; d < 40; d++) {
      expect(reactionHolds(base, other, rain, anchor, at(base, d), [1, 1])).toBe(reactionHolds(base, one, rain, anchor, at(base, d)));
    }
  });
});

describe('one sky for all (DECISIONS 2026-12-23)', () => {
  const KEY = skyKey(0);
  const wordsOf = (s: State, from: number, n: number): WeatherName[] => Array.from({ length: n }, (_, i) => weatherOn(base, s, 0, 0, from + i));
  const world = (n: number): WeatherName[] => Array.from({ length: n }, (_, d) => skyOf(base, KEY, 0, 0, d).word);

  test('the days every new player meets: two clear ones, then the first rain, and part of it falls by day', () => {
    expect(world(3)).toEqual(['clear', 'clear', 'rain']);
    // a day of the sky begins at noon, as tick 0 does
    expect(hourOf(base, 2 * base.params.day_length_ms)).toBe(12);
    expect(wordsOf(newState(base, [1, 2, 3, 4]), 0, 40)).toEqual(world(40));
  });

  test("the world's own days fall about as the odds say, and the table's rows rise from 0", () => {
    const days = world(1000);
    for (const [kind, bp] of WEATHER_ODDS) expect(Math.abs(days.filter((w) => w === kind).length / 1000 - bp / 10_000)).toBeLessThan(0.05);
    expect(SKIES[0]!.from).toBe(0);
    for (let i = 1; i < SKIES.length; i++) expect(SKIES[i]!.from).toBeGreaterThan(SKIES[i - 1]!.from);
  });

  test('a later key is one more row: the days before it stay as they were', () => {
    const later = [...SKIES, { from: 500, key: [1, 1, 1, 1] as const }];
    expect([0, 499, 500, 900].map((n) => skyKey(n, later))).toEqual([KEY, KEY, [1, 1, 1, 1], [1, 1, 1, 1]]);
    expect(skyKey(-3, later)).toEqual(KEY);
  });

  test("the day's draw is steady, its own for each region and day, and tells nothing of the word", () => {
    const at = (d: number) => worldSky(base, {}, 0, 0, d);
    expect(at(7)).toEqual(at(7));
    expect(worldSky(base, { sky: 4 }, 0, 0, 3)).toEqual(at(7));
    const days = Array.from({ length: 2000 }, (_, d) => at(d));
    expect(new Set(days.map((s) => s.draw)).size).toBeGreaterThan(1990);
    for (const word of ['clear', 'rain', 'fog'] as const) {
      const of = days.filter((s) => s.word === word).map((s) => s.draw / 2 ** 32);
      expect(Math.abs(of.reduce((sum, v) => sum + v, 0) / of.length - 0.5), word).toBeLessThan(0.07);
    }
    const b = structuredClone(base);
    b.map.regions = [{ id: 'coast', x: 0, y: 0, w: 4, h: 4 }];
    expect(worldSky(b, {}, 0, 0, 7).draw).not.toBe(at(7).draw);
  });

  test('an old save keeps the weather of the day it stands in, and the next day is the first of the world\'s', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const day = n * 3;
      const old: State = { ...started(base, widenSeed(n)), kernel: '0.59.0', tick: at(base, day) };
      const now = adaptState(base, old)!;
      expect(weatherOn(base, now, 0, 0, day)).toBe(weatherOf(old.seed, regionOf(base, 0, 0), day));
      expect(wordsOf(now, day + 1, 30)).toEqual(world(30));
      // the game's clock ran on past its last step, into another day: that day keeps its weather
      const later = adaptState(base, old, at(base, day + 2))!;
      expect(weatherOn(base, later, 0, 0, day + 2)).toBe(weatherOf(old.seed, regionOf(base, 0, 0), day + 2));
      expect(wordsOf(later, day + 3, 30)).toEqual(world(30));
      // once: another load, on whatever day, moves nothing
      expect(serialize(adaptState(base, now)!)).toBe(serialize(now));
      expect(adaptState(base, { ...now, tick: at(base, day + 9) })!.sky).toBe(now.sky);
    }
    expect('sky' in adaptState(base, started(base))!).toBe(false);
    expect(ONE_SKY_KERNEL).toBe('0.61.0');
  });

  test("under an account's key no day reads it: a day from before the world's sky becomes the sky's first", () => {
    const old: State = { ...started(base), kernel: '0.59.0', tick: at(base, 2) };
    const now = adaptState(base, old)!;
    const secret = [5, 5, 5, 5] as const;
    expect(wordsOf(underSeed(base, now, secret), 2, 30)).toEqual(world(30));
    // one that had reached the world's sky goes on in it
    const later = { ...now, tick: at(base, 5) };
    expect(underSeed(base, later, secret)).toEqual({ ...later, seed: secret });
    expect('sky' in underSeed(base, { ...now, tick: 0 }, secret)).toBe(false);
  });
});

describe('the core rows in the rain', () => {
  test('mushrooms show by a fallen log on a day of rain, and not on a clear one', () => {
    const s = started(base);
    const wet = dayWith(base, 'rain');
    const dry = dayWith(base, 'clear');
    expect(dayOf(base, at(base, wet))).toBe(wet);
    expect(appears(base, s, MUSHROOMS, at(base, wet))).toBe(true);
    expect(appears(base, s, MUSHROOMS, at(base, dry))).toBe(false);
    expect(appears(base, s, MUSHROOMS, at(base, dayWith(base, 'fog')))).toBe(false);
  });

  test('reeds grow back sooner in the rain, and as ever on other days', () => {
    const s = started(base);
    expect(waitPermille(base, s, REEDS, at(base, dayWith(base, 'rain')))).toBe(600);
    expect(waitPermille(base, s, REEDS, at(base, dayWith(base, 'clear')))).toBe(1000);
  });

  test("the rain's mushrooms leave the mushroom's value as the forest's patch makes it", () => {
    const dry = structuredClone(base);
    delete dry.reactions['core/mushrooms-after-rain'];
    const without = computeValues(dry);
    const withRain = computeValues(base);
    expect(withRain.values['core/mushroom']).toBe(without.values['core/mushroom']);
    expect(withRain.cheapest['core/mushroom']).toBe('core/forest-mushrooms');
  });
});

describe('a fire', () => {
  test('burns the same in the rain as on a clear day', () => {
    const hearth = base.map.props.find((p) => p.fire === true)!;
    const id = hearth.id!;
    const { cap, log_ms } = base.params.fire;
    const burn = (day: number) => {
      let s = started(base);
      s.player.attrs.might = 100;
      s.player.bag['core/log'] = cap;
      s.player.movedAt = 0;
      const beside: Tile = [hearth.x, hearth.y + hearth.h];
      s.player.at = beside;
      const t0 = at(base, day);
      for (let i = 0; i < cap; i++) {
        const r = step(base, s, { t: 'feed', fire: id, item: 'core/log', at: beside }, t0);
        if (!r.ok) throw new Error(r.error);
        s = r.state;
      }
      const fire = s.player.fires[id]!;
      return {
        lit: fire.lit - t0,
        until: fire.until - t0,
        burns: [0, log_ms, cap * log_ms - 1, cap * log_ms].map((dt) => fireBurns(s, id, t0 + dt)),
      };
    };
    const wet = burn(dayWith(base, 'rain'));
    expect(wet).toEqual(burn(dayWith(base, 'clear')));
    expect(wet).toEqual(burn(dayWith(base, 'fog')));
    expect(wet.until).toBe(cap * log_ms);
  });
});

describe('the weather of a region card (issue 581)', () => {
  test('the valley weathers by its card, at the odds the kernel held before, so no day moves', () => {
    const card = cardAt(base, 0, 0);
    expect(card?.id).toBe('valley-floor');
    expect(oddsOf(card)).toEqual(WEATHER_ODDS);
    for (let d = 0; d < 200; d++) expect(skyOf(base, SEED, 0, 0, d).word).toBe(weatherOf(SEED, regionOf(base, 0, 0), d));
  });

  test('a region names its own card and falls about as that card says', () => {
    const b = structuredClone(base);
    b.map.regions = [{ id: 'coast', x: 0, y: 0, w: 4, h: 4, card: 'bay-coast' }];
    const card = cardAt(b, 1, 1)!;
    expect(card.id).toBe('bay-coast');
    expect(cardAt(b, 10, 10)?.id).toBe('valley-floor');
    const days = Array.from({ length: 2000 }, (_, d) => skyOf(b, SEED, 1, 1, d).word);
    expect(Math.abs(days.filter((w) => w === 'rain').length / days.length - card.weather.rain / 10_000)).toBeLessThan(0.04);
    expect(Math.abs(days.filter((w) => w === 'fog').length / days.length - card.weather.fog / 10_000)).toBeLessThan(0.04);
  });

  test('a map with no card keeps the fixed odds', () => {
    const b = structuredClone(base);
    delete b.map.card;
    expect(cardAt(b, 0, 0)).toBeUndefined();
    expect(oddsOf(cardAt(b, 0, 0))).toEqual(WEATHER_ODDS);
  });
});
