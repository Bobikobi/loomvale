/** The air the readers share (game/src/day-air.ts): one object for the scene's life, right at once in a new region or on a new day. */
import { beforeAll, describe, expect, test } from 'vitest';
import * as kernel from '@game/kernel';
import type { WeatherName } from '@game/schema';
import { loadBundle } from '../../tools/test/helpers/world';
import { airCard, FULL_RAIN, gloomShare, frontsOf } from '../src/air';
import { DayAir } from '../src/day-air';
import { OVERCAST } from '../src/painted-sun';
import { Session } from '../src/session';
import { CLOUD_BUCKETS, cloudBucket, cloudCover } from '../src/sky';

let b: kernel.Bundle;
beforeAll(() => {
  b = loadBundle();
});
const under = (word: WeatherName | undefined, pos: readonly [number, number] = [0, 0], tick = 0) => ({ pos, tick, sky: () => word, state: {} });
const COAST = [0, 0] as const;
const SOUTH = [1, 0] as const;
/** The map with one tile under each of two other cards: no shipped place stands under them yet. */
function twoCards(): kernel.Bundle {
  const tile = (x: number, card: string) => ({ id: `t${x}`, x, y: 0, w: 1, h: 1, card });
  return { ...b, map: { ...b.map, regions: [tile(0, 'bay-coast'), tile(1, 'undead-south'), ...(b.map.regions ?? [])] } };
}
const lookOf = (id: string) => b.map.cards!.find((c) => c.id === id)!.look;

describe('the air over the player', () => {
  test('every read fills the one object', () => {
    const day = new DayAir(twoCards());
    const now = day.read(under('rain', COAST));
    for (let i = 0; i < 40; i++) expect(day.read(under('rain', i % 2 ? COAST : SOUTH, i))).toBe(now);
    expect(day.now).toBe(now);
  });

  test('a new region and a new day answer on the very read that asks', () => {
    const day = new DayAir(twoCards());
    for (const [at, id] of [[COAST, 'bay-coast'], [SOUTH, 'undead-south'], [COAST, 'bay-coast']] as const) expect(day.read(under('rain', at), 'rain').rain).toBe((lookOf(id).rain / 1000) * FULL_RAIN);
    const length = b.params.day_length_ms;
    for (let d = 0; d < 30; d++) {
      const cover = CLOUD_BUCKETS[cloudBucket(cloudCover(d))];
      expect(day.read(under('clear', COAST, d * length)).cloud).toBe(cover);
      expect(day.read(under('clear', COAST, (d + 1) * length - 1)).cloud).toBe(cover);
    }
  });

  test('the Valley publishes moving light and rain, and a held rain keeps the approved values', () => {
    const day = new DayAir(b);
    const D = b.params.day_length_ms;
    const card = airCard(b.map.cards!.find((c) => c.id === b.map.card)!);
    const words = (n: number) => kernel.worldSky(b, {}, 0, 0, n);
    let changed = 0;
    let storm = 0;
    for (let n = 0; n < 30; n++) {
      const target = frontsOf({ ...words(n), word: 'rain' }, words(n - 1), card, D);
      const before = day.read(under('rain', COAST, n * D));
      expect(before.rain).toBe(0);
      expect(before.wet).toBeGreaterThan(0);
      for (const front of target) {
        const tick = n * D + front.first + front.onset;
        const air = day.read(under('rain', COAST, tick));
        expect(air.rain).toBeCloseTo(front.peak / 1000, 9);
        if (air.light > OVERCAST + 1e-6) changed++;
        if (front.charged) {
          storm++;
          expect(day.strikes?.some((strike) => Math.abs(strike.atMs - tick) < D / 6)).toBe(true);
        }
        expect(day.read(under('rain', COAST, tick), 'rain')).toMatchObject({ rain: FULL_RAIN, charge: 1, light: OVERCAST });
        expect(day.strikes).toBeUndefined();
      }
    }
    expect(changed).toBeGreaterThan(0);
    expect(storm).toBeGreaterThan(0);
  });

  test('one front passes over every region it rains in: a step across a border does not change the rain', () => {
    const D = b.params.day_length_ms;
    const { width, height } = b.map;
    const here = new DayAir(b);
    const there = new DayAir(b);
    for (let n = 0; n < 20; n++) {
      for (let at = 0; at < D; at += 60_000) {
        const { rain, charge } = here.read({ ...under('rain', [1, 1], n * D + at) });
        expect(there.read({ ...under('rain', [width - 2, height - 2], n * D + at) })).toMatchObject({ rain, charge });
      }
    }
  });

  test('a Valley front brings the lamps up with its darkness, and a held rain keeps them off', () => {
    const day = new DayAir(b);
    const length = b.params.day_length_ms;
    const card = airCard(b.map.cards!.find((c) => c.id === b.map.card)!);
    let lit = 0;
    for (let n = 0; n < 60; n++) {
      const previous = kernel.worldSky(b, {}, 0, 0, n - 1);
      const own = { ...kernel.worldSky(b, {}, 0, 0, n), word: 'rain' } as const;
      for (const front of frontsOf(own, previous, card, length)) {
        const tick = n * length + front.first + front.onset;
        const { gloom, dim } = day.read(under('rain', COAST, tick));
        expect(dim).toBeGreaterThan(0);
        if (!front.charged) expect(gloom).toBe(0);
        else if (gloomShare(gloom) > 0) lit++;
      }
    }
    expect(lit).toBeGreaterThan(5);
    expect(day.read(under('rain'), 'rain').gloom).toBe(0);
  });

  test('a light takes its share of the gloom as the evening gives it: none, a short rise to half, then to whole', () => {
    expect([0, 0.4, 0.5, 0.75, 1].map(gloomShare)).toEqual([0, 0, 0.5, 0.75, 1]);
    expect(gloomShare(0.45)).toBeCloseTo(0.25, 9);
  });

  test('the banks take the region\'s share on a day of fog and none of it on another', () => {
    const day = new DayAir(twoCards());
    day.read(under('fog', COAST));
    expect(day.fogLook).toBe(lookOf('bay-coast').fog / 1000);
    day.read(under('clear', COAST));
    expect(day.fogLook).toBe(1);
  });

  test('the rain the wet ground is told of is the rain a read gives, in every region and through the day, and asking leaves the read as it was', () => {
    const day = new DayAir(twoCards());
    const D = b.params.day_length_ms;
    for (const at of [COAST, SOUTH]) for (let n = 0; n < 40; n++) {
      const falls = day.fallsOn(n, 'rain', at[0], at[1], {});
      expect(day.fallsOn(n, 'rain', at[0], at[1], {})).toBe(falls);
      let end = 0;
      for (const f of falls) {
        expect(f.from).toBeGreaterThanOrEqual(end);
        end = f.to;
        const mid = day.read(under('rain', at, n * D + Math.floor((f.from + f.to) / 2))).rain;
        expect(f.strength * FULL_RAIN).toBeCloseTo(mid, 3);
      }
      // dry where no stretch is
      for (let t = 0; t < D; t += 5000) if (!falls.some((f) => t >= f.from && t <= f.to)) expect(day.read(under('rain', at, n * D + t)).rain).toBe(0);
    }
    const was = { ...day.now };
    expect(day.fallsOn(3, 'clear', 0, 0, {})).toEqual([]);
    expect(day.fallsOn(3, 'rain', 0, 0, {}, true)).toEqual([{ from: 0, to: D, strength: lookOf('bay-coast').rain / 1000 }]);
    expect(day.now).toEqual(was);
  });

  test('any day\'s word over a tile is the one the rules read, with no session asked; a day from before the world\'s sky is not told', () => {
    const day = new DayAir(b);
    const s = Session.fresh(b, 5);
    for (let n = 0; n < 60; n++) for (const [x, y] of [[20, 20], [5, 12], [35, 25]] as const) expect(day.wordOn(n, x, y, s.state)).toBe(s.skyOn(n, [x, y]));
    expect(day.wordOn(2, 20, 20, { sky: -3 })).toBeUndefined();
    expect(day.wordOn(3, 20, 20, { sky: -3 })).toBeDefined();
  });

  test('the day\'s wind: windy days and storms pass what the wind\'s sound asks for, the others do not', () => {
    const day = new DayAir(b);
    const D = b.params.day_length_ms;
    let windy = 0;
    for (let d = 0; d < 200; d++) {
      day.read(under('clear', COAST, d * D + D / 2), 'clear');
      if (day.windStrength > 0.9) windy++;
    }
    // some days of a clear sky are windy and most are not
    expect(windy).toBeGreaterThan(5);
    expect(windy).toBeLessThan(100);
    day.read(under('rain', COAST), 'rain', null, 1);
    expect(day.windStrength).toBe(airCard(b.map.cards!.find((c) => c.id === b.map.card)!)['wind.storm']);
  });

  test('the Valley wind circles through every quadrant, and the held sky keeps its original wind', () => {
    const day = new DayAir(b);
    const D = b.params.day_length_ms;
    const card = airCard(b.map.cards!.find((c) => c.id === b.map.card)!);
    const directions = new Set<number>();
    let before: number | undefined;
    for (let tick = 0; tick < 20 * D; tick += 1000) {
      const { word } = kernel.worldSky(b, {}, 0, 0, Math.floor(tick / D));
      const { wind } = day.read(under(word, COAST, tick));
      const bearing = ((wind.direction % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      directions.add(Math.floor(bearing / (Math.PI / 2)));
      expect(day.windStrength).toBe(wind.strength);
      if (before !== undefined) expect(Math.abs(wind.direction - before)).toBeLessThan(0.6); // radians a second: the wind turns, it never flips
      before = wind.direction;
    }
    expect(directions.size).toBe(4);
    expect(day.read(under('rain', COAST), 'rain') && day.windPush).toBe(1);
    day.read(under('rain', COAST), 'rain', null, 1);
    expect(day.windPush).toBe(card['wind.storm']);
    expect(day.windStrength).toBe(card['wind.storm']);
  });

  test('a held sky and a held cloud win over the day\'s own', () => {
    const day = new DayAir(b);
    expect(day.read(under('clear'), 'rain', 0)).toMatchObject({ cloud: 0, light: OVERCAST });
    expect(day.word).toBe('rain');
  });
});

test('the session draws a day\'s word once and again on the next day, the same words as the kernel\'s', () => {
  const session = Session.fresh(b);
  const length = b.params.day_length_ms;
  for (let d = 0; d < 12; d++) {
    session.tick = d * length + 5;
    const word = kernel.weatherOn(b, session.state, ...session.pos, d);
    expect(session.sky()).toBe(word);
    expect(session.sky()).toBe(word);
  }
});
