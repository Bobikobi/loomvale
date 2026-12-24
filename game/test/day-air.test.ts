/** The air the readers share (game/src/day-air.ts): one object for the scene's life, right at once in a new region or on a new day, and the fog pass keeps its hours. */
import { beforeAll, describe, expect, test } from 'vitest';
import * as kernel from '@game/kernel';
import type { WeatherName } from '@game/schema';
import { loadBundle } from '../../tools/test/helpers/world';
import { DayAir } from '../src/day-air';
import { OVERCAST } from '../src/painted-sun';
import { lightRowsOf, litAt } from '../src/painted-table';
import { Session } from '../src/session';
import { CLOUD_BUCKETS, cloudBucket, cloudCover } from '../src/sky';

let b: kernel.Bundle;
beforeAll(() => {
  b = loadBundle();
});
const under = (word: WeatherName | undefined, pos: readonly [number, number] = [0, 0], tick = 0) => ({ pos, tick, sky: () => word });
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
    for (const [at, id] of [[COAST, 'bay-coast'], [SOUTH, 'undead-south'], [COAST, 'bay-coast']] as const) expect(day.read(under('rain', at)).rain).toBe(lookOf(id).rain / 1000);
    const length = b.params.day_length_ms;
    for (let d = 0; d < 30; d++) {
      const cover = CLOUD_BUCKETS[cloudBucket(cloudCover(d))];
      expect(day.read(under('clear', COAST, d * length)).cloud).toBe(cover);
      expect(day.read(under('clear', COAST, (d + 1) * length - 1)).cloud).toBe(cover);
    }
  });

  test('the banks take the region\'s share on a day of fog and none of it on another', () => {
    const day = new DayAir(twoCards());
    day.read(under('fog', COAST));
    expect(day.fogLook).toBe(lookOf('bay-coast').fog / 1000);
    day.read(under('clear', COAST));
    expect(day.fogLook).toBe(1);
  });

  test('the rain a word brings over a tile is what a read there gives, and leaves the read as it was', () => {
    const day = new DayAir(twoCards());
    for (const word of ['rain', 'clear', 'fog'] as const) for (const at of [COAST, SOUTH]) {
      const rain = day.read(under(word, at)).rain;
      expect(day.rainOf(word, at[0], at[1])).toBe(rain);
      expect(day.now.rain).toBe(rain);
    }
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

test('the painted valley\'s fog reads the hour alone, and is off from 10:30 to 13:00', () => {
  const rows = lightRowsOf({ id: 'river' });
  const thick = (minute: number) => Math.max(...Object.values(litAt(rows, minute).fog ?? { none: 0 }).map(Number));
  for (let minute = 630; minute <= 780; minute++) expect(thick(minute), `minute ${minute}`).toBe(0);
  expect(thick(390)).toBeGreaterThan(0);
  expect(thick(1170)).toBeGreaterThan(0);
});
