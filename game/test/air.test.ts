/**
 * The one state of the air, the pure half (game/src/air.ts): the card gives today's own numbers, the same inputs give the same
 * air, no number steps where a day turns, the promise to the kernel's word holds over a thousand days, and a spell runs in order.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../../tools/src/load';

import { RegionCard, type RegionCardDef } from '@game/schema';
import { airAt, airCard, moonFace, newAir, spellsOf, sunOf, type Air, type Dial, type Sky, type SkyDay } from '../src/air';
import { THUNDER_CHARGE } from '../src/audio/nature-schedule';
import { OVERCAST } from '../src/painted-sun';
import { FOG_DAY_FLOOR } from '../src/rain';
import { CLOUD_BUCKETS, cloudCover } from '../src/sky';

const D = 1_200_000;
const HOUR = D / 24;
const MINUTE = D / 1440;
const DATE = Date.UTC(2026, 11, 23);
const light = JSON.parse(readFileSync(join(REPO_ROOT, 'game/src/painted-light.json'), 'utf8')) as { worlds: Record<string, { rows: { minute: number; elev: number; wind?: Record<string, number[]> }[] }> };
const ROWS = light.worlds['river']!.rows;

const MAP = (JSON.parse(readFileSync(join(REPO_ROOT, 'content/core/map.json'), 'utf8')) as { map: { card: string; cards: RegionCardDef[] } }).map;
const VALLEY = MAP.cards.find((c) => c.id === MAP.card)!;
const VALLEY_AIR = airCard(VALLEY);

/** Where each of the valley's dials comes from: `today` is the game's own number now, `decided` is written in a decision or a design page, and one that waits is a starting number nothing reads. */
const FROM: Readonly<Record<Exclude<Dial, 'look.rain' | 'look.fog'>, string>> = {
  'fog.floor': "today: rain.ts FOG_DAY_FLOOR",
  'light.overcast': "today: painted-sun.ts OVERCAST",
  'light.deck': "today: sky.ts, the heaviest cloud bucket",
  'light.fall_from': "waits for the strip",
  'storm.from': "today: nature-schedule.ts THUNDER_CHARGE",
  'storm.share': "decided: one rain day in three as a starting number (the manager, 23.12)",
  'night.dark': "decided: NATURE 5, the night rule",
  'night.dusk_sun': "waits for the strip",
  'moon.lift': "decided: NATURE 5, a full moon takes the night from 92% to 88%",
  'dim.cloud': "waits for the strip",
  'dim.rain': "decided: NATURE 4, rain takes 30% of the day",
  'dim.storm': "decided: NATURE 4, a storm takes 40%",
  'dim.cap': "waits for the strip",
  'wind.strength': "today: the one wind of every row of the light table, taken as 1",
  'wind.from': "today: the light table, the way the gust travels (0.97, 0.24)",
  'wind.front': "waits for the strip",
  'wind.storm': "waits for the strip",
  'wind.gust': "waits for the strip",
  'clear.cloudless': "today: sky.ts, half the valley days carry no cloud",
  'clear.grey': "waits for the strip",
  'clear.windy': "waits for the strip",
  'spell.gather': "waits for the strip",
  'spell.wind_lead': "waits for the strip",
  'spell.hush': "waits for the strip",
  'spell.onset_min': "waits for the strip",
  'spell.onset_max': "waits for the strip",
  'spell.clear_min': "waits for the strip",
  'spell.clear_max': "waits for the strip",
  'spell.dry_min': "waits for the strip",
  'spell.dry_max': "waits for the strip",
  'spell.deck': "waits for the strip",
  'rain.peak_min': "decided: a light rain is a rain day too (decisions/2026-12-24-the-rain-moves.md)",
  'mist.after_rain': "waits for the strip",
  'haze.max': "waits for the strip",
  'warm.day': "waits for the strip",
};

/** A sky of the test's own: the kernel owns the word, so here a day's word is drawn from the card's odds by a plain hash. */
function dayAt(n: number, seed = 7): SkyDay {
  let h = (Math.imul(n + 1000, 0x9e3779b1) ^ Math.imul(seed, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  const roll = h % 10_000;
  const word = roll < VALLEY.weather.rain ? 'rain' : roll < VALLEY.weather.rain + VALLEY.weather.fog ? 'fog' : 'clear';
  return { word, draw: Math.imul(h, 0xc2b2ae35) >>> 0 };
}
const skyOn = (n: number, seed = 7): Sky => ({ dayLengthMs: D, rows: ROWS, ago: dayAt(n - 2, seed), yesterday: dayAt(n - 1, seed), today: dayAt(n, seed), tomorrow: dayAt(n + 1, seed) });
/** The air at a tick counted from the start of day 0, which may lie before or after the day `n` it is asked of. */
const at = (tick: number, out: Air = newAir(), card = VALLEY_AIR): Air => airAt(skyOn(Math.floor(tick / D)), card, tick, DATE, out);

describe('the card', () => {
  test('the map\'s own card holds every dial, and a region lays its own over them', () => {
    const groups = RegionCard.properties.air.properties as Record<string, { properties: Record<string, { minimum: number; maximum: number }> }>;
    const names = Object.entries(groups).flatMap(([group, g]) => Object.keys(g.properties).map((key) => `${group}.${key}`));
    expect(Object.keys(VALLEY_AIR).sort()).toEqual([...names, 'look.rain', 'look.fog'].sort());
    expect(Object.keys(FROM).sort()).toEqual(names.sort());
    const { air: _air, ...bare } = VALLEY;
    expect(airCard(VALLEY, bare)).toEqual(VALLEY_AIR);
    const dry = airCard(VALLEY, { ...bare, look: { rain: 600, fog: 1300 }, air: { spell: { dry_max: 4000 } } });
    expect(dry).toEqual({ ...VALLEY_AIR, 'look.rain': 0.6, 'look.fog': 1.3, 'spell.dry_max': 4 });
  });

  test("today's own numbers come out of the card", () => {
    expect(VALLEY_AIR['fog.floor']).toBe(FOG_DAY_FLOOR);
    expect(VALLEY_AIR['light.overcast']).toBe(OVERCAST);
    expect(VALLEY_AIR['light.deck']).toBe(CLOUD_BUCKETS[CLOUD_BUCKETS.length - 1]);
    expect(VALLEY_AIR['storm.from']).toBe(THUNDER_CHARGE);
    // every row of the land's light table carries the one wind the card names
    let winds = 0;
    for (const row of ROWS) {
      const w = row.wind?.['none'];
      if (!w) continue;
      winds++;
      expect(Math.atan2(w[1]!, w[0]!)).toBeCloseTo(VALLEY_AIR['wind.from'], 3);
    }
    expect(winds).toBe(ROWS.length);
    // half the valley's days carry no cloud: the share of sky.ts over a thousand days, within a tenth
    let cloudless = 0;
    for (let d = 0; d < 1000; d++) if (cloudCover(d) < CLOUD_BUCKETS[1]) cloudless++;
    expect(Math.abs(cloudless - 1000 * VALLEY_AIR['clear.cloudless'])).toBeLessThan(100);
    // every dial says where its value is from
    for (const [key, from] of Object.entries(FROM)) expect(/^(today: |decided: |waits for the strip$)/.test(from), key).toBe(true);
  });
});

describe('one air', () => {
  test('the same inputs give the same air, for two players alike', () => {
    for (const tick of [0, 123_456, D * 17 + 999, D * 400 - 1]) expect(at(tick)).toEqual(at(tick));
    const out = newAir();
    expect(airAt(skyOn(3), VALLEY_AIR, D * 3 + 5000, DATE, out)).toBe(out);
  });

  test('no number steps where a day turns: noon, midnight, dawn', () => {
    const numbers = (a: Air): number[] => [a.sun, a.moon, a.cloud, a.rain, a.wind.strength, a.wind.direction, a.wind.gustiness, a.mist, a.haze, a.charge, a.wet, a.warm, a.dark, a.evening.grey, a.evening.afterRain];
    // twenty ticks apart, a sixtieth of a game minute: the fastest ramp of the air moves 0.002 in that time, a step would show whole
    const step = 10;
    const bad: string[] = [];
    for (let n = 1; n < 400; n++) {
      // the weather day turns at noon (tick 0), the valley's day at dawn; midnight is half a day on
      for (const edge of [n * D, n * D + D / 2, n * D + 18.5 * HOUR]) {
        const a = numbers(at(edge - step));
        const b = numbers(at(edge + step));
        for (let i = 0; i < a.length; i++) if (!(Math.abs(a[i]! - b[i]!) < 0.004)) bad.push(`day ${n}, edge ${edge - n * D}, number ${i}: ${a[i]} then ${b[i]}`);
        // the light moves in steps of 1/20 and never by more than one at a time
        if (Math.abs(at(edge - step).light - at(edge + step).light) > 0.0501) bad.push(`day ${n}, edge ${edge - n * D}: the light jumped`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  test("the promise to the kernel's word holds over a thousand days", () => {
    const out = newAir();
    const seen = { rain: 0, fog: 0, clear: 0 };
    const bad: string[] = [];
    const floor = VALLEY_AIR['fog.floor'] * VALLEY_AIR['look.fog'] - 1e-9;
    for (let n = 0; n < 1000; n++) {
      const sky = skyOn(n);
      const word = sky.today.word;
      seen[word]++;
      for (let m = 2.5; m < 1440; m += 5) {
        const a = airAt(sky, VALLEY_AIR, n * D + m * MINUTE, DATE, out);
        const where = `day ${n} minute ${m}`;
        if (word === 'rain' && !(a.cloud >= 0.5)) bad.push(`${where}: a rain day cleared below half (${a.cloud})`);
        if (word === 'rain' && !(a.rain > 0 || a.wet > 0)) bad.push(`${where}: a rain day with no rain and a dry ground`);
        if (word !== 'rain' && a.rain !== 0) bad.push(`${where}: a drop on a ${word} day (${a.rain})`);
        if (word === 'fog' && !(a.mist >= floor)) bad.push(`${where}: the mist fell under its floor (${a.mist})`);
        for (const v of [a.sun, a.moon, a.cloud, a.rain, a.mist, a.haze, a.charge, a.wet, a.light, a.dark]) if (!(v >= 0 && v <= 1)) bad.push(`${where}: ${v} is outside 0 to 1`);
        if (!(a.warm >= -1 && a.warm <= 1) || !(a.wind.strength >= 0 && a.wind.strength <= 3)) bad.push(`${where}: warmth ${a.warm}, wind ${a.wind.strength}`);
        if (Math.abs(a.evening.calm + a.evening.grey + a.evening.afterRain + a.evening.haze - 1) > 1e-6) bad.push(`${where}: the evenings do not sum to 1`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    // the test's own sky keeps the card's odds, so the promises were tried on every word
    expect(Math.abs(seen.rain - 200)).toBeLessThan(50);
    expect(Math.abs(seen.fog - 100)).toBeLessThan(40);
  });

  test('a spell runs in order: cloud, then wind, then rain; a strike needs charge, and charge needs a deck', () => {
    const out = newAir();
    let spells = 0;
    let charged = 0;
    for (let n = 2; n < 600; n++) {
      const day = dayAt(n);
      const plan = spellsOf(day, VALLEY_AIR, D);
      if (day.word !== 'rain') {
        expect(plan.length).toBe(0);
        continue;
      }
      expect(plan.length === 1 || plan.length === 2).toBe(true);
      let fallen = 0;
      for (const s of plan) {
        spells++;
        for (const v of [s.first, s.onset, s.body, s.clearing, s.dry, s.peak]) expect(Number.isInteger(v)).toBe(true);
        const end = s.first + s.onset + s.body;
        expect(end, 'the rain is over before the day turns').toBeLessThan(D);
        fallen += s.onset + s.body;
        // the cloud has passed 0.6 half an hour before the first drop
        expect(at(n * D + s.first - HOUR / 2, out).cloud).toBeGreaterThanOrEqual(0.6);
        // the wind is at its strongest before the rain
        let peakAt = 0;
        let peak = -1;
        let chargeSeen = 0;
        for (let t = s.first - 3 * HOUR; t <= end + s.clearing; t += MINUTE * 3) {
          const a = at(n * D + t, out);
          if (a.wind.strength > peak + 1e-9) {
            peak = a.wind.strength;
            peakAt = t;
          }
          chargeSeen = Math.max(chargeSeen, a.charge);
          if (a.charge > 0) expect(a.cloud, 'no charge without a deck').toBeGreaterThanOrEqual(VALLEY_AIR['light.deck']);
        }
        expect(peakAt, `day ${n}: the wind peaks before the first drop`).toBeLessThan(s.first);
        if (s.charged) charged++;
        if (plan.every((p) => !p.charged)) expect(chargeSeen, 'no charge in a spell that carries none').toBe(0);
        else if (s.charged) expect(chargeSeen).toBeGreaterThan(0.9);
      }
      // rain falls for a third to two thirds of a rain day
      expect(fallen).toBeGreaterThanOrEqual(D / 3);
      expect(fallen).toBeLessThanOrEqual((2 * D) / 3);
    }
    // about one rain day in three carries a storm
    expect(spells).toBeGreaterThan(100);
    expect(charged).toBeGreaterThan(20);
  });

  test('two fronts that meet hand the wind over smoothly, and a short gathering still gathers', () => {
    // a rain day's late spell is still leaving when the next rain day's wind has begun
    const out = newAir();
    const bad: string[] = [];
    // On the valley's card the two meet on about one rain day in 600, so the test takes a card whose rain leaves slowly and whose wind leads long
    const slow = airCard(VALLEY, { ...VALLEY, air: { spell: { clear_min: 3000, clear_max: 3000, wind_lead: 3000 } } });
    let met = 0;
    for (let i = 1; i <= 200; i++) {
      const sky: Sky = { dayLengthMs: D, rows: ROWS, ago: { word: 'clear', draw: 5 }, yesterday: { word: 'clear', draw: 6 }, today: { word: 'rain', draw: i * 7919 }, tomorrow: { word: 'rain', draw: i * 104_729 + 1 } };
      const late = spellsOf(sky.today, slow, D)[1];
      if (!late || late.first + late.onset + late.body + late.clearing < 22 * HOUR) continue;
      met++;
      let before = { ...airAt(sky, slow, 20.5 * HOUR, DATE, out).wind };
      for (let x = 20.5 * HOUR + 50; x < D; x += 50) {
        const w = airAt(sky, slow, x, DATE, out).wind;
        if (Math.abs(w.direction - before.direction) > 0.01 || Math.abs(w.strength - before.strength) > 0.01) bad.push(`pair ${i} at ${x}: ${before.strength} ${before.direction} then ${w.strength} ${w.direction}`);
        before = { ...w };
      }
    }
    expect(met).toBeGreaterThan(20);
    expect(bad.slice(0, 5)).toEqual([]);

    // the shortest gathering a card may write: the cloud only rises toward the first drop, and every number is a number.
    // The day before is one with a bare sky, found by looking, so that the rise is the gathering's own.
    const clear = (draw: number): SkyDay => ({ word: 'clear', draw });
    const bare = [...Array(200).keys()].find((d) => [12, 14, 16, 18].every((h) => airAt({ dayLengthMs: D, rows: ROWS, ago: clear(5), yesterday: clear(6), today: clear(d), tomorrow: clear(d) }, VALLEY_AIR, h * HOUR, DATE, out).cloud < 0.13))!;
    expect(bare).toBeGreaterThanOrEqual(0);
    for (const gather of [0.5, 0.75, 1]) {
      const card = airCard(VALLEY, { ...VALLEY, air: { spell: { gather: gather * 1000 } } });
      const sky: Sky = { dayLengthMs: D, rows: ROWS, ago: clear(5), yesterday: clear(6), today: clear(bare), tomorrow: { word: 'rain', draw: 14 } };
      const wrong: string[] = [];
      let last = 0;
      for (let x = 18 * HOUR; x < D; x += MINUTE) {
        const a = airAt(sky, card, x, DATE, out);
        if (!Number.isFinite(a.cloud) || !Number.isFinite(a.light) || !Number.isFinite(a.dark)) wrong.push(`${x}: not a number`);
        if (a.cloud < last - 1e-9) wrong.push(`${x}: the cloud fell from ${last} to ${a.cloud} while gathering`);
        last = a.cloud;
      }
      expect(wrong.slice(0, 3), `a gathering of ${gather} h`).toEqual([]);
      expect(airAt(sky, card, D - 2 * HOUR, DATE, out).cloud, `a gathering of ${gather} h has not begun two hours before`).toBeLessThan(0.6);
      expect(airAt(sky, card, D - 0.2 * HOUR, DATE, out).cloud, `a gathering of ${gather} h ends under a deck`).toBeGreaterThanOrEqual(VALLEY_AIR['spell.deck'] - 1e-9);
    }
  });

  test('the dark: a night never passes its own level, and the darkest day stays lighter than the night', () => {
    const out = newAir();
    let darkestDay = 0;
    for (let n = 0; n < 300; n++) {
      for (let m = 5; m < 1440; m += 10) {
        const a = at(n * D + m * MINUTE, out);
        expect(a.dark).toBeLessThanOrEqual(VALLEY_AIR['night.dark'] + 1e-9);
        if (a.sun >= 0.5) darkestDay = Math.max(darkestDay, a.dark);
      }
    }
    expect(darkestDay).toBeGreaterThan(0.2);
    expect(darkestDay).toBeLessThanOrEqual(VALLEY_AIR['dim.cap']);
    expect(VALLEY_AIR['dim.cap']).toBeLessThan(VALLEY_AIR['night.dark']);
  });

  test('a clear sky gives the whole sun and a deck the overcast floor, as painted-sun has them', () => {
    const out = newAir();
    let clear = 0;
    let deck = 0;
    for (let n = 0; n < 300; n++) {
      for (let m = 15; m < 1440; m += 30) {
        const a = at(n * D + m * MINUTE, out);
        expect(Math.abs(a.light * 20 - Math.round(a.light * 20))).toBeLessThan(1e-9);
        if (a.cloud <= VALLEY_AIR['light.fall_from']) {
          expect(a.light).toBe(1);
          clear++;
        }
        if (a.cloud >= VALLEY_AIR['light.deck']) {
          expect(a.light).toBeCloseTo(OVERCAST, 9);
          deck++;
        }
      }
    }
    expect(clear).toBeGreaterThan(1000);
    expect(deck).toBeGreaterThan(500);
  });

  test('the sun follows the land rows and the moon the real date', () => {
    expect(sunOf(ROWS, 780)).toBe(1);
    expect(sunOf(ROWS, 0)).toBe(0);
    expect(sunOf(ROWS, 420)).toBeGreaterThan(sunOf(ROWS, 390));
    expect(moonFace(Date.UTC(2000, 0, 6, 18, 14))).toBeCloseTo(0, 6);
    expect(moonFace(Date.UTC(2000, 0, 21, 4, 40))).toBeGreaterThan(0.99);
  });
});
