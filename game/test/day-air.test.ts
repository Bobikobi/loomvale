/** The air the readers share (game/src/day-air.ts): one object for the scene's life, right at once in a new region or on a new day, and the fog pass keeps its hours. */
import { beforeAll, describe, expect, test } from 'vitest';
import * as kernel from '@game/kernel';
import type { WeatherName } from '@game/schema';
import { loadBundle } from '../../tools/test/helpers/world';
import { airCard, FULL_RAIN, gloomShare, spellsOf } from '../src/air';
import { THUNDER_CHARGE } from '../src/audio/nature-schedule';
import { DayAir } from '../src/day-air';
import { OVERCAST } from '../src/painted-sun';
import { lightRowsOf, litAt } from '../src/painted-table';
import { Session } from '../src/session';
import { PUSH_RATE } from '../src/wind';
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

  test('the rain moves through its day as the air has it, and a held rain is the approved one', () => {
    const day = new DayAir(b);
    const D = b.params.day_length_ms;
    const card = airCard(b.map.cards!.find((c) => c.id === b.map.card)!);
    const levels = { none: 0, light: 0, strong: 0, downpour: 0 };
    let fastest = 0;
    let storms = 0;
    for (let n = 0; n < 200; n++) {
      const { draw } = kernel.worldSky(b, {}, 0, 0, n);
      const spells = spellsOf({ word: 'rain', draw }, card, D);
      let was: number | undefined;
      let thunder = false;
      for (let at = 0; at < D; at += 1000) {
        const s = { pos: [0, 0], tick: n * D + at, sky: () => 'rain' as const, state: {} };
        const { rain, charge, light } = day.read(s);
        expect(light).toBe(OVERCAST);
        if (was !== undefined) fastest = Math.max(fastest, Math.abs(rain - was));
        was = rain;
        levels[rain <= 0 ? 'none' : rain <= 0.4 ? 'light' : rain <= 0.8 ? 'strong' : 'downpour']++;
        thunder ||= charge >= THUNDER_CHARGE;
        if (at % 60_000 === 0) expect(day.read(s, 'rain')).toMatchObject({ rain: FULL_RAIN, charge: 1 });
      }
      expect(thunder, `day ${n}`).toBe(spells.some((x) => x.charged));
      if (thunder) storms++;
    }
    // a drop's own easing is 0.25 a second (rain-core.ts): the rain it follows is slower than that
    expect(fastest).toBeLessThan(0.1);
    const wet = levels.light + levels.strong + levels.downpour;
    expect(levels.light / wet).toBeGreaterThan(0.2);
    expect(levels.strong / wet).toBeGreaterThan(0.3);
    expect(levels.downpour / wet).toBeGreaterThan(0.08);
    expect(storms).toBeGreaterThan(40);
    expect(storms).toBeLessThan(95);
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

  test('a storm by day is dark on one number: whole at its height, none on a rain without thunder, and none under a held rain', () => {
    const length = b.params.day_length_ms;
    const day = new DayAir(b);
    let storms = 0;
    for (let n = 0; n < 60; n++) {
      let top = 0;
      let charged = 0;
      let was = 0;
      for (let k = 0; k < 288; k++) {
        const at = Math.round((k * length) / 288);
        const { gloom, charge } = day.read({ ...under('rain'), tick: n * length + at });
        // half-way as the thunder begins, so the lamps come on with it, and it never jumps between two looks five minutes apart
        expect(gloom >= 0.5).toBe(charge >= THUNDER_CHARGE);
        if (at > 0) expect(Math.abs(gloom - was)).toBeLessThan(0.35);
        was = gloom;
        top = Math.max(top, gloom);
        charged = Math.max(charged, charge);
      }
      expect(top).toBe(charged >= 0.7 ? 1 : 0);
      if (top > 0) storms++;
    }
    expect(storms).toBeGreaterThan(5);
    expect(day.read(under('rain'), 'rain').gloom).toBe(0);
    expect(day.read(under('clear')).gloom).toBe(0);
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

  test('the drawn wind: a dry day keeps the valley\'s own to the last bit, a rain is never under it but where it turns, a storm is 2.5 at its darkest and half the rains blow to the left', () => {
    const day = new DayAir(b);
    const D = b.params.day_length_ms;
    const card = airCard(b.map.cards!.find((c) => c.id === b.map.card)!);
    let left = 0;
    let right = 0;
    let hardest = 0;
    let worst = 0;
    const bad: string[] = [];
    for (let d = 0; d < 300; d++) {
      const next = kernel.worldSky(b, under('clear', COAST, 0).state, 0, 0, d + 1).word;
      let last: number | undefined;
      let least = 9;
      for (let at = 0; at < D; at += 1000) {
        // the wind of tomorrow's rain is up for the last hour and a half before it
        day.read(under('clear', COAST, d * D + at));
        if ((next !== 'rain' || at < D * (22.5 / 24)) && day.windPush !== 1) bad.push(`clear day ${d} at ${at}: ${day.windPush}`);
        if (d > 60) continue;
        day.read(under('rain', COAST, d * D + at));
        const push = day.windPush;
        if (last !== undefined) worst = Math.max(worst, Math.abs(push - last));
        last = push;
        least = Math.min(least, push);
        hardest = Math.max(hardest, Math.abs(push));
      }
      if (d > 60) continue;
      if (least < 0) left++;
      else {
        right++;
        expect(least).toBeGreaterThanOrEqual(1);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(hardest).toBeLessThanOrEqual(card['wind.storm']);
    expect(hardest).toBeGreaterThan(2);
    expect(left).toBeGreaterThan(15);
    expect(right).toBeGreaterThan(15);
    // a second moves it by less than the live wind may follow in that time
    expect(worst).toBeLessThan(PUSH_RATE);
    // held skies are drawn as they were, and a held storm at its darkest blows as hard as it sounds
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

test('the painted valley\'s fog reads the hour alone, and is off from 10:30 to 13:00', () => {
  const rows = lightRowsOf({ id: 'river' });
  const thick = (minute: number) => Math.max(...Object.values(litAt(rows, minute).fog ?? { none: 0 }).map(Number));
  for (let minute = 630; minute <= 780; minute++) expect(thick(minute), `minute ${minute}`).toBe(0);
  expect(thick(390)).toBeGreaterThan(0);
  expect(thick(1170)).toBeGreaterThan(0);
});
