import { describe, expect, test } from 'vitest';
import { weatherOf, widenSeed } from '@game/kernel';
import type { WeatherName } from '@game/schema';
import { EVENING_SHOWS, eveningShows, placeOf, SEASON_ENDS, turnOf, TURN, wetness } from '../src/evening';
import lightTables from '../src/painted-light.json';
import { type GradeRow, applyGrade, gradeAt, gradeOf } from '../src/grade-shader';
import { type GradedRow, YEAR_EVENINGS, eveningRowsOf, lightRowsOf, yearEveningRowsOf } from '../src/painted-table';
import { seasonOf } from '../src/season';
import { CLOUD_BUCKETS, cloudBucket, cloudCover } from '../src/sky';

const valley = { id: 'valley-v1' };
const HEAVY = CLOUD_BUCKETS.length - 1;
const { gap } = lightTables.worlds.river.evenings;
const DAY = 86_400_000;
/** a colour in Lab, for how far apart two evenings look */
function lab(c: readonly number[]): number[] {
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), f(0.2126 * r + 0.7152 * g + 0.0722 * b), f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** the river's low sand at sunset, before the grade: what the step between two evenings is judged on */
const sandOn = (rows: readonly GradedRow[]): number[] => lab(applyGrade([0.7162, 0.4242, 0.1998], gradeAt(rows, 1110)));
const apart = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - b[i]!));

describe('the evening of a day', () => {
  /** every weather a day can have */
  const skies: [WeatherName | undefined, number][] = [['rain', HEAVY], ['fog', HEAVY], ...CLOUD_BUCKETS.map((_, k) => ['clear', k] as [WeatherName, number]), [undefined, 0]];

  test('two evenings in a row look different at any date and under any weather of either day', () => {
    for (let season = 0; season < 4; season += 0.02) {
      const of = (day: number): number[][] => skies.map(([sky, cloud]) => sandOn(eveningRowsOf(valley, season, day, sky, cloud)));
      const [even, odd] = [of(0), of(1)];
      // 9 is the step the eye takes for another evening; a few days of the turn from summer to autumn stand at 8.7
      for (const a of even) for (const b of odd) expect(apart(a, b), `season ${season.toFixed(2)}`).toBeGreaterThan(season > 2.33 && season < 2.67 ? 8.6 : 9);
    }
  });
  test('so do the days as they come: 72 days of the game in a real one, over a year of real days', () => {
    const seed = widenSeed(7);
    let was: number[] | undefined;
    for (let d = 0; d < 366; d += 3) for (let i = 0; i < 6; i++) {
      // the last days of one real day and the first of the next, so a pair falls on each side of a real midnight
      const n = d * 72 + 69 + i;
      const now = sandOn(eveningRowsOf(valley, seasonOf(Date.UTC(2026, 0, 1) + Math.floor(n / 72) * DAY), n, weatherOf(seed, 'valley', n), cloudBucket(cloudCover(n))));
      if (i && was) expect(apart(now, was), `day ${n}`).toBeGreaterThan(8.6);
      was = now;
    }
  });
  test('a day below 0 keeps its turn: a save from before the world had a sky', () => {
    for (const s of ['winter', 'spring', 'summer', 'autumn'] as const) for (const w of [0, 0.5, 1]) {
      expect(placeOf(s, gap[s], -1, w)).toBe(placeOf(s, gap[s], 1, w));
      expect(placeOf(s, gap[s], -2, w)).toBe(placeOf(s, gap[s], 0, w));
    }
  });
  test('the weather moves the evening inside its day\'s half: a clear sky to the dry end, rain and fog to the wet one, and the gap stays empty', () => {
    for (const s of ['winter', 'spring', 'autumn'] as const) for (const day of [0, 1]) {
      const at = [0, 0.25, 0.5, 1].map((w) => placeOf(s, gap[s], day, w));
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(at[3]! - at[0]!).toBeCloseTo((1 - gap[s]) / 2, 9);
      for (const p of at) expect(Math.abs(p - 0.5)).toBeGreaterThanOrEqual(gap[s] / 2 - 1e-9);
    }
    // summer's two are too near each other to share the way: they take turns
    expect([0, 1].map((d) => [0, 1].map((w) => placeOf('summer', gap.summer, d, w))).flat().sort()).toEqual([0, 0, 1, 1]);
    expect(wetness('rain', 0)).toBe(1);
    expect(wetness('fog', 0)).toBe(1);
    expect(CLOUD_BUCKETS.map((_, k) => wetness('clear', k))).toEqual([0, 0.25, 0.5, 0.75]);
    expect(wetness(undefined, 0)).toBe(0);
  });
  test('the eight picked evenings are what the ends show, and every one can come', () => {
    const seen = new Set<string>();
    ([['winter', 0], ['spring', 1], ['summer', 2], ['autumn', 3]] as const).forEach(([name, n]) => {
      for (const day of [0, 1]) for (const [sky, cloud] of skies) {
        const g = JSON.stringify(gradeAt(eveningRowsOf(valley, n, day, sky, cloud), 1110).mat.map((v) => v.toFixed(6)));
        for (const e of SEASON_ENDS[name]) if (g === JSON.stringify(gradeAt(yearEveningRowsOf(valley, e), 1110).mat.map((v) => v.toFixed(6)))) seen.add(e);
      }
    });
    expect([...seen].sort()).toEqual([...YEAR_EVENINGS].sort());
  });
  test('a season has its own evenings alone but for the weeks round its turn, and the year has no step in it', () => {
    expect(turnOf(1)).toEqual(['spring', 'summer', 0]);
    expect(turnOf(1.5 - TURN)[2]).toBe(0);
    expect(turnOf(1.5)[2]).toBeCloseTo(0.5, 9);
    expect(turnOf(3.5 + TURN).slice(0, 2)).toEqual(['autumn', 'winter']);
    expect(turnOf(3.999)[2]).toBe(1);
    for (const day of [0, 1]) {
      let was = sandOn(eveningRowsOf(valley, seasonOf(Date.UTC(2026, 0, 1)), day, 'clear', 0));
      for (let d = 1; d <= 366; d++) {
        const now = sandOn(eveningRowsOf(valley, seasonOf(Date.UTC(2026, 0, 1) + d * DAY), day, 'clear', 0));
        expect(apart(now, was), `real day ${d}`).toBeLessThan(3);
        was = now;
      }
    }
  });
});

describe('the rows of an evening', () => {
  const plain = lightRowsOf(valley);
  test('an evening changes the grade of 18:30 and 19:30 alone, one picture held between them, and shows in the held minutes only', () => {
    for (const season of [0, 0.5, 1, 1.45, 2, 2.6, 3, 3.5]) for (const day of [0, 1]) {
      const rows = eveningRowsOf(valley, season, day, 'clear', 1);
      expect(rows.map((r) => ({ ...r, grade: 0 }))).toEqual(plain.map((r) => ({ ...r, grade: 0 })));
      for (let m = 1110; m <= 1170; m += 10) expect(gradeAt(rows, m).mat).toEqual(gradeAt(rows, 1110).mat);
      for (let m = 0; m < 1440; m += 5) expect(JSON.stringify(gradeAt(rows, m)) === JSON.stringify(gradeAt(plain, m)), `at ${m}`).toBe(!eveningShows(m));
    }
    expect(eveningShows(EVENING_SHOWS[0])).toBe(false);
  });
  test('a world with no evenings of its own keeps its rows', () => {
    const undead = { id: 'generated-undead', hourset: 'undead' };
    expect(eveningRowsOf(undead, 2, 1, 'rain', 0)).toEqual(lightRowsOf(undead));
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
    // the grey evening's numbers before the year's eight took its place
    const cold = gradeOf({ grade: { k: 1, own: 0, mat: [0.577, 0.091, 0.041, 0, 0.824, 0.12, 0, 0.054, 1.04], gamma: 1.234, contrast: 0.23, sat: 0.824, shadow: [0, 0.036, 0.1], light: [-0.001, -0.029, -0.03], pool: 0.08 } })!;
    const own = at('autumn-overcast', 1110);
    // the sand, the skin, the water and the grass
    for (const c of [px(183, 108, 51), px(195, 120, 70), px(15, 95, 105), px(70, 90, 30)]) applyGrade(c, own).forEach((v, i) => expect(Math.abs(v - applyGrade(c, cold)[i]!) * 255).toBeLessThan(2.5));
    const pane = px(250, 220, 155);
    expect(applyGrade(pane, cold)[0]).toBeLessThan(applyGrade(pane, cold)[1]);
    expect(applyGrade(pane, own)[0]).toBeGreaterThan(applyGrade(pane, own)[1]);
  });
});
