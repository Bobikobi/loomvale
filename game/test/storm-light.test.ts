/** The dark storm by day (game/src/storm-light.ts, light.ts poolAt): the land's light, its grade, and the lamps and windows that come on with it. */
import { describe, expect, test } from 'vitest';
import { IDENTITY_GRADE } from '../src/grade-shader';
import { GATES, PAINTED_POOL, houseLit, houseShare, houseWindowLights, lampLights, lampOf, nightAt, poolAt, poolGain, poolHour, windowLights } from '../src/light';
import { STORM_LIGHT, dayGloom, stormGrade, stormLit, stormShare, stormTop } from '../src/storm-light';

const VIEW = { x: 0, y: 0, width: 400, height: 300 };
const LAMP = [{ x: 100, y: 100, head: 20 }];
const HOUSES = [{ x: 100, y: 100, head: 10, house: 'mill' }, { x: 200, y: 100, head: 10, house: 'smithy' }];
const NOON = 12 * 60;
const at = (h: number, m = 0): number => h * 60 + m;

describe('the storm by day', () => {
  test('takes its share of the ambient and the sun and leaves the row alone without a storm', () => {
    const row = { amb: [0.6, 0.6, 0.6], sun: [1, 1, 1], elev: 0.7 };
    expect(stormLit(row, 0)).toBe(row);
    const dark = stormLit(row, 1);
    for (const c of [0, 1, 2]) {
      expect(dark.amb[c]).toBeCloseTo(0.6 * STORM_LIGHT.light[c]!, 9);
      expect(dark.sun[c]).toBeCloseTo(STORM_LIGHT.light[c]!, 9);
    }
    expect(dark.elev).toBe(0.7);
    expect(stormGrade(IDENTITY_GRADE, 0)).toBe(IDENTITY_GRADE);
    expect(stormGrade(IDENTITY_GRADE, 1).sat).toBeCloseTo(STORM_LIGHT.sat, 9);
  });

  test('lets a lamp light the afternoon ground up to its own dry hour, never past it', () => {
    // the river's flat ground at noon and at 15:30 (painted-light.json), and the storm's at 15:30
    const noon = [0.92, 0.89, 0.84];
    const dry = [1.24, 1.05, 0.92];
    const dark = dry.map((x, c) => x * STORM_LIGHT.light[c]!);
    const lift = (top: readonly number[]): number => (1 + poolGain(dark, 1, lampOf('lamp'), top)[0]) ** PAINTED_POOL.passes;
    expect(stormTop(noon, dry)).toEqual(dry);
    expect(stormTop(noon, [0.2, 0.2, 0.4])).toEqual(noon);
    expect(lift(noon)).toBeLessThan(1.15);
    expect(lift(stormTop(noon, dry))).toBeGreaterThan(1.45);
    expect(dark[0]! * lift(stormTop(noon, dry))).toBeLessThanOrEqual(dry[0]! + 1e-9);
  });

  test('is none at night, which keeps its own dark, and moves in twentieths', () => {
    expect(dayGloom(1, nightAt(at(23)))).toBe(0);
    expect(dayGloom(1, nightAt(NOON))).toBe(1);
    expect(dayGloom(0.512, 0)).toBe(0.5);
    expect(stormShare(0.4, 0)).toBe(0);
    expect(stormShare(0.6, 0)).toBe(0.6);
  });

  test('lights every lamp and every window at noon, and none without it', () => {
    expect(lampLights(LAMP, NOON, VIEW)).toEqual([]);
    expect(lampLights(LAMP, NOON, VIEW, undefined, undefined, 1)).toMatchObject([{ kind: 'lamp', share: 1 }]);
    expect(windowLights(LAMP, NOON, VIEW)).toEqual([]);
    expect(windowLights(LAMP, NOON, VIEW, 0.5)).toMatchObject([{ kind: 'window', share: 0.5 }]);
    expect(houseWindowLights(HOUSES, NOON, VIEW, 7)).toEqual([]);
    expect(houseWindowLights(HOUSES, NOON, VIEW, 7, undefined, 1)).toHaveLength(2);
    expect(poolHour(NOON)).toBe(false);
    expect(poolHour(NOON, 0.5)).toBe(true);
  });

  test('puts out no light that has its own hour, and wakes no house that sleeps', () => {
    for (let minute = 0; minute < 1440; minute += 5) {
      for (const kind of Object.keys(GATES) as (keyof typeof GATES)[]) expect(poolAt(minute, kind, 0.5)).toBe(Math.max(0.5, poolAt(minute, kind)));
      const share = stormShare(1, nightAt(minute));
      if (minute >= at(21) || minute < at(4)) expect(houseShare('mill', minute, 7, undefined, undefined, share)).toBe(poolAt(minute, 'window') * houseLit('mill', minute, 7));
    }
  });
});
