import { describe, expect, test } from 'vitest';
import { weatherOf, WEATHER_ODDS, widenSeed, type Seed } from '@game/kernel';
import { EVENINGS, EVENING_SHOWS, eveningOf, eveningShows, type Evening } from '../src/evening';
import { gradeAt } from '../src/grade-shader';
import { eveningRowsOf, lightRowsOf } from '../src/painted-table';
import { CLOUD_BUCKETS, cloudBucket, cloudCover } from '../src/sky';

const HEAVY = CLOUD_BUCKETS.length - 1;
const YEAR = Array.from({ length: 366 }, (_, d) => d);
const cloudOn = (day: number): number => cloudBucket(cloudCover(day));

/** A year of the kernel's own weather under one seed, with each day's evening. */
const yearOf = (seed: Seed) => YEAR.map((day) => {
  const sky = weatherOf(seed, 'valley', day);
  return { day, sky, cloud: cloudOn(day), evening: eveningOf(day, sky, cloudOn(day)) };
});

describe('the evening of a day, over a year of days', () => {
  const years = [1, 7, 42].map((n) => yearOf(widenSeed(n)));
  test('two evenings in a row differ, whatever the weather of either day', () => {
    for (const year of years) for (let i = 1; i < year.length; i++) expect(year[i]!.evening, `day ${i}`).not.toBe(year[i - 1]!.evening);
    const skies = [...WEATHER_ODDS.map(([w]) => w), undefined];
    for (const a of skies) for (const b of skies) for (const ca of [0, HEAVY]) for (const cb of [0, HEAVY]) for (const d of [0, 1]) expect(eveningOf(d, a, ca)).not.toBe(eveningOf(d + 1, b, cb));
  });
  test('rain, fog and the heaviest cloud never have the calm sunset', () => {
    for (const d of years.flat()) if (d.sky !== 'clear' || d.cloud === HEAVY) expect(d.evening, `day ${d.day}, ${d.sky}, cloud ${d.cloud}`).not.toBe('calm');
    expect(eveningOf(1, undefined, HEAVY)).not.toBe('calm');
  });
  test('each evening keeps to its own weather', () => {
    for (const d of years.flat()) {
      if (d.evening === 'rain') expect(d.sky, `day ${d.day}`).toBe('rain');
      if (d.evening === 'cold') expect(d.sky !== 'clear' || d.cloud === HEAVY, `day ${d.day}`).toBe(true);
      if (d.evening === 'haze') expect(d.sky, `day ${d.day}`).not.toBe('rain');
      if (d.evening === 'calm') expect(d.sky, `day ${d.day}`).toBe('clear');
    }
  });
  test('all four come in a year', () => {
    for (const year of years) expect(new Set(year.map((d) => d.evening))).toEqual(new Set<Evening>(['calm', 'cold', 'rain', 'haze']));
  });
  test('every season keeps the even and the odd evenings apart, and one with no table has the year round', () => {
    for (const [season, of] of Object.entries(EVENINGS)) {
      const odd = new Set(Object.values(of).map((p) => p[1]));
      for (const p of Object.values(of)) expect(odd.has(p[0]), `${season}: ${p[0]}`).toBe(false);
    }
    for (const d of [0, 1]) expect(eveningOf(d, 'rain', 0, 'winter')).toBe(eveningOf(d, 'rain', 0));
  });
});

describe('the rows of an evening', () => {
  const river = eveningRowsOf({ id: 'valley-v1' });
  const others = ['cold', 'rain', 'haze'] as const;
  test('the calm evening is the table as it stands, and the others change the grade of 18:30 and 19:30 alone', () => {
    expect(river.calm).toEqual(lightRowsOf({ id: 'valley-v1' }));
    for (const e of others) {
      const changed = river[e].filter((r, i) => JSON.stringify(r) !== JSON.stringify(river.calm[i]));
      expect(changed.map((r) => r.at), e).toEqual(['18:30', '19:30']);
      expect(river[e].map((r) => ({ ...r, grade: 0 }))).toEqual(river.calm.map((r) => ({ ...r, grade: 0 })));
    }
  });
  test('no other evening slides back into the calm sunset: it holds its numbers from 18:30 to 19:30', () => {
    for (const e of others) for (let m = 1110; m <= 1170; m += 10) {
      expect(gradeAt(river[e], m).mat, `${e} at ${m}`).toEqual(gradeAt(river[e], 1110).mat);
      expect(gradeAt(river[e], m).mat, `${e} at ${m}`).not.toEqual(gradeAt(river.calm, m).mat);
    }
  });
  test('the evenings are one picture outside the minutes the choice is held', () => {
    for (let m = 0; m < 1440; m++) for (const e of others) {
      const same = JSON.stringify(gradeAt(river[e], m)) === JSON.stringify(gradeAt(river.calm, m));
      expect(same, `${e} at ${m}`).toBe(!eveningShows(m));
    }
    expect(eveningShows(EVENING_SHOWS[0])).toBe(false);
  });
  test('a world with no evenings of its own keeps its rows on every one', () => {
    const undead = eveningRowsOf({ id: 'generated-undead', hourset: 'undead' });
    for (const e of others) expect(undead[e]).toBe(undead.calm);
  });
});
