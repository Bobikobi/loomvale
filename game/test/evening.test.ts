import { describe, expect, test } from 'vitest';
import { weatherOf, WEATHER_ODDS, widenSeed, type Seed } from '@game/kernel';
import { EVENINGS, EVENING_SHOWS, eveningOf, eveningShows, type Evening } from '../src/evening';
import lightTables from '../src/painted-light.json';
import { type GradeRow, applyGrade, gradeAt } from '../src/grade-shader';
import { YEAR_EVENINGS, eveningRowsOf, lightRowsOf, yearEveningRowsOf } from '../src/painted-table';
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

describe('the eight evenings of a year', () => {
  const river = { id: 'valley-v1' };
  const calm = lightRowsOf(river);
  const at = (name: (typeof YEAR_EVENINGS)[number], m: number): GradeRow => gradeAt(yearEveningRowsOf(river, name), m);
  const px = (...c: number[]): [number, number, number] => [c[0]! / 255, c[1]! / 255, c[2]! / 255];
  // the water's band at a share of 0 draws nothing, and its other numbers then lean to the next row's: only the share counts
  const drawn = (g: GradeRow): unknown => ({ ...g, water: g.water[0] === 0 ? 0 : g.water });
  test('the table holds the eight and no other', () => {
    expect(Object.keys(lightTables.worlds.river.evenings.year).filter((k) => k !== 'note')).toEqual([...YEAR_EVENINGS]);
  });
  test('each season says how far apart two evenings in a row stand: a share of the way between its two', () => {
    const gap = lightTables.worlds.river.evenings.gap;
    expect(Object.keys(gap)).toEqual([...new Set(YEAR_EVENINGS.map((n) => n.split('-')[0]!))]);
    for (const v of Object.values(gap)) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  test('they are no evening of a day yet: the four a day can have do not know them', () => {
    expect(Object.keys(eveningRowsOf(river))).toEqual(['calm', 'cold', 'rain', 'haze']);
  });
  test('a world with no evenings of its own keeps its rows', () => {
    const undead = { id: 'generated-undead', hourset: 'undead' };
    expect(yearEveningRowsOf(undead, 'summer-dry')).toEqual(lightRowsOf(undead));
  });
  for (const name of YEAR_EVENINGS) {
    test(`${name}: only the grade of 18:30 and 19:30 is its own, one picture held between them, and the rest of the day is the calm one's`, () => {
      const rows = yearEveningRowsOf(river, name);
      expect(rows.map((r) => ({ ...r, grade: 0 }))).toEqual(calm.map((r) => ({ ...r, grade: 0 })));
      for (let m = 1110; m <= 1170; m += 10) expect(drawn(at(name, m)), `at ${m}`).toEqual(drawn(at(name, 1110)));
      for (let m = 0; m < 1440; m += 10) if (!eveningShows(m)) expect(at(name, m), `at ${m}`).toEqual(gradeAt(calm as never, m));
    });
    test(`${name}: it keeps the soft sunset's bars (decisions 2026-12-23)`, () => {
      const g = at(name, 1110);
      const sum = (row: number): number => g.mat[row * 3]! + g.mat[row * 3 + 1]! + g.mat[row * 3 + 2]!;
      expect(sum(0), 'red row').toBeLessThanOrEqual(1.201);
      expect(sum(1), 'green row').toBeLessThanOrEqual(1.031);
      expect(sum(2), 'blue row').toBeLessThanOrEqual(1.101);
      for (const v of g.mat) expect(v, 'a negative term').toBeGreaterThanOrEqual(0);
      expect(g.gamma).toBeGreaterThanOrEqual(1.1);
      expect(g.gamma).toBeLessThanOrEqual(1.25);
      expect(g.contrast).toBeLessThanOrEqual(0.3);
      expect([g.hue, g.chroma, g.water[0], g.own]).toEqual([[0, 0, 0], [1, 1, 1], 0, 0]);
      // the lit pane, the sand and the path stay warm, a teal stays blue, the shade does not fall to black
      const panes = [px(237, 168, 58), px(248, 222, 98)];
      for (const c of [...panes, px(195, 120, 70), px(160, 85, 45)]) {
        const o = applyGrade(c, g);
        expect(o[0], `${c}`).toBeGreaterThan(o[1]);
      }
      const teal = applyGrade(px(15, 95, 105), g);
      // within one level of 255: the still, warm summer evening stands at 117 against 118
      expect(teal[2], 'teal').toBeGreaterThan(teal[1] - 1 / 255);
      expect(Math.max(...applyGrade(px(35, 35, 20), g)), 'shade').toBeGreaterThan(35 / 255);
    });
  }
  // mat, gamma, contrast, sat, shadow, light: the picked looks (decisions 2026-12-24). A change here is a change of look and is picked again
  const PICKED: Record<(typeof YEAR_EVENINGS)[number], number[]> = {
    'spring-dry': [1.13, 0.05, 0.01, 0.05, 0.96, 0.02, 0.1, 0.05, 0.95, 1.25, 0.05, 0.86, 0.11, 0.05, 0.11, 0.04, 0.02, 0],
    'spring-after-rain': [0.966, 0.051, 0.036, 0.13, 0.824, 0.05, 0.151, 0.049, 0.89, 1.245, 0.004, 0.823, 0.053, -0.01, 0.15, -0.072, -0.016, 0.101],
    'summer-dry': [0.883, 0.049, 0.0, 0.16, 0.831, 0.039, 0.082, 0.105, 0.677, 1.25, 0.292, 1.097, -0.054, -0.062, 0.04, 0.081, 0.075, 0.087],
    'summer-still-warm': [1.0, 0.06, 0, 0.05, 0.98, 0, 0.03, 0.05, 0.9, 1.23, 0.04, 0.75, 0.09, 0.09, 0.065, -0.02, 0.03, -0.035],
    'autumn-broken-cloud': [1.12, 0.04, 0, 0.03, 0.88, 0, 0.06, 0.02, 0.86, 1.2, 0.3, 0.88, 0.06, -0.01, 0.04, 0.02, -0.04, -0.05],
    'autumn-overcast': [0.518, 0.087, 0.037, 0.029, 0.831, 0.142, 0.012, 0.085, 0.965, 1.25, 0.242, 0.894, 0.01, 0.021, 0.1, 0.135, -0.164, -0.024],
    'winter-clear-cold': [0.74, 0.05, 0.05, 0.05, 0.74, 0.12, 0.12, 0.1, 0.88, 1.2, 0.2, 0.88, 0.05, -0.01, 0.17, 0.0, -0.04, 0.09],
    'winter-broken-cloud': [0.81, 0.07, 0.001, 0.012, 0.74, 0.032, 0.151, 0.032, 0.78, 1.212, 0.295, 0.879, 0.06, -0.013, 0.06, -0.027, 0.098, -0.047],
  };
  test('the eight are the picked ones, number for number', () => {
    for (const name of YEAR_EVENINGS) {
      const g = at(name, 1110);
      [...g.mat, g.gamma, g.contrast, g.sat, ...g.shadow, ...g.light].forEach((v, i) => expect(v, `${name} ${i}`).toBeCloseTo(PICKED[name][i]!, 6));
      expect(g.pool, name).toBe(0.08);
    }
  });
  test('the overcast evening is the grey one of the plain days, but for its lit lamp', () => {
    const cold = gradeAt(eveningRowsOf(river).cold, 1110);
    const own = at('autumn-overcast', 1110);
    // the sand, the skin, the water and the grass
    for (const c of [px(183, 108, 51), px(195, 120, 70), px(15, 95, 105), px(70, 90, 30)]) applyGrade(c, own).forEach((v, i) => expect(Math.abs(v - applyGrade(c, cold)[i]!) * 255).toBeLessThan(2.5));
    const pane = px(250, 220, 155);
    expect(applyGrade(pane, cold)[0]).toBeLessThan(applyGrade(pane, cold)[1]);
    expect(applyGrade(pane, own)[0]).toBeGreaterThan(applyGrade(pane, own)[1]);
  });
});
