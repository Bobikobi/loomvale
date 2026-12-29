import { describe, expect, test } from 'vitest';

import lightTables from '../src/painted-light.json';
import { litAt, windOfWorld } from '../src/painted-table.js';
import { DEFAULT_WIND, TILE_PX, WIND_NONE, WIND_SEASON, leanNow, leanStep, sidewaysLean, windBetween } from '../src/wind.js';
import { WindField } from '../src/wind-field';

// The old table stays readable for the lighting data and its tools.
const worlds = lightTables.worlds as unknown as Record<string, { rows: { minute: number; wind?: Record<string, number[]> }[] }>;

describe('the table carries the wind', () => {
  test('every row of every world names the none column, equal to the valley gust as it was drawn: direction (0.97, 0.24), 180 px a second at 64 px a tile, k 1', () => {
    for (const w of Object.values(worlds)) for (const r of w.rows) expect(r.wind?.[WIND_SEASON]).toEqual([...WIND_NONE]);
    expect(WIND_NONE).toEqual([0.97, 0.24, 2.8125, 1]);
    expect(WIND_NONE[2]! * TILE_PX).toBe(180);
  });

  test('the legacy wind column is still readable at every minute', () => {
    for (const name of Object.keys(worlds)) for (let m = 0; m < 1440; m += 7) {
      expect(windOfWorld(name, m)).toEqual(DEFAULT_WIND);
      expect(litAt(worlds[name]!.rows as never, m).wind).toEqual(DEFAULT_WIND);
    }
  });

  test('a line between two rows is a line between their numbers, a season the table does not name takes the none column', () => {
    const a = { none: [1, 0, 2, 1], autumn: [0, 1, 4, 2] } as never;
    const b = { none: [0, 1, 4, 3], autumn: [0, 1, 4, 2] } as never;
    expect(windBetween(a, b, 0.5)).toEqual({ x: 0.5, y: 0.5, speed: 3, k: 2 });
    expect(windBetween(a, b, 0.5, 'autumn')).toEqual({ x: 0, y: 1, speed: 4, k: 2 });
    expect(windBetween(a, b, 0.5, 'winter')).toEqual(windBetween(a, b, 0.5));
    expect(windBetween(undefined, undefined, 0.3)).toEqual(DEFAULT_WIND);
  });
});


describe('sideways foliage frames', () => {
  test('calm is neutral and forward wind gives a bounded tremble', () => {
    const field = new WindField();
    expect(leanNow({ i: 3, fx: 10, fy: 20 }, 2, 5, field)).toBe(0);
    const forward = { x: 0, y: 2, strength: 2 };
    expect(sidewaysLean(forward, Math.PI / 2)).toBeCloseTo(.22);
    expect(sidewaysLean(forward, -Math.PI / 2)).toBeCloseTo(-.22);
    expect(sidewaysLean({ x: -.6, y: 0, strength: .6 }, 1)).toBe(-.6);
  });

  test('skipped targets take one frame step at a time in either direction', () => {
    expect(leanStep(-3, 3)).toBe(-2);
    expect(leanStep(3, -3)).toBe(2);
    expect(leanStep(2, 2)).toBe(2);
  });
});
