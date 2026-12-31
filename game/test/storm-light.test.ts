/** The dark storm by day (game/src/storm-light.ts, light.ts poolAt): the land's light, its grade, and the lamps and windows that come on with it. */
import { describe, expect, test } from 'vitest';
import { IDENTITY_GRADE, applyGrade, gradeAt } from '../src/grade-shader';
import lightTables from '../src/painted-light.json';
import { washVeil } from '../src/rain';
import { PANE_GLOW, glassMask, lampGlow, paneCells } from '../src/window-glow';
import { GATES, cloudAt, PAINTED_POOL, houseLit, houseShare, houseWindowLights, lampLights, lampOf, nightAt, poolAt, poolGain, poolHour, windowLights } from '../src/light';
import { STORM_LAMP, STORM_LIGHT, STORM_PANE, dayGloom, stormGrade, stormLit, stormMist, stormShare, stormTop } from '../src/storm-light';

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

  test('darkens the mist by the share the land under it loses, a step at a time, and leaves it alone without a storm', () => {
    const tones: Parameters<typeof stormMist>[0] = { light: [0.9, 0.92, 0.94], shade: [0.6, 0.64, 0.7] };
    expect(stormMist(tones, 0)).toBe(tones);
    for (let i = 1, was = tones; i <= 20; i++) {
      const now = stormMist(tones, i / 20);
      const land = stormLit({ amb: tones.shade, sun: tones.light }, i / 20);
      expect(now.light).toEqual(land.sun);
      expect(now.shade).toEqual(land.amb);
      for (const c of [0, 1, 2]) {
        expect(now.light[c]).toBeLessThan(was.light[c]!);
        expect(now.shade[c]).toBeLessThan(was.shade[c]!);
      }
      was = now;
    }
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

  /** A colour drawn unlit, as the screen shows it in the darkest storm of an hour: under the rain's wash, then the hour's grade. */
  const shown = (rgb: readonly number[], minute: number, body = 0): number[] => {
    const rows = (lightTables.worlds as unknown as { river: { rows: Parameters<typeof gradeAt>[0] } }).river.rows;
    const night = nightAt(minute);
    const veil = washVeil(cloudAt(night));
    return applyGrade([0, 1, 2].map((c) => (rgb[c]! / 255) * veil[c]!) as [number, number, number], stormGrade(gradeAt(rows, minute), dayGloom(1, night)), 0, body).map((x) => x * 255);
  };

  test('a lit pane is warm and bright through the rain and the day, where the night\'s own turns green', () => {
    for (const minute of [at(10), NOON, at(14), at(15, 30)]) {
      for (const c of STORM_PANE.glass) {
        const [r, g, b] = shown(c, minute) as [number, number, number];
        expect(r).toBeGreaterThanOrEqual(140);
        expect(r - b).toBeGreaterThan(60);
        expect(g / r).toBeLessThan(1.01);
      }
    }
    const green = (c: readonly number[]): number => {
      const [r, g] = shown(c, at(15, 30)) as [number, number];
      return g / r;
    };
    expect(green(PANE_GLOW.glass[2])).toBeGreaterThan(green(STORM_PANE.glass[2]) + 0.04);
  });

  test('a lamp\'s glass is warm, its heart paler, its bars dark, and nothing outside it', () => {
    // 5 x 5: a dark bar down the left, pale glass, the middle palest; one clear pixel
    const rgba = Array.from({ length: 25 }, (_, p) => (p === 4 ? [0, 0, 0, 0] : p % 5 === 0 ? [40, 40, 45, 255] : p === 12 ? [250, 250, 245, 255] : [200, 205, 190, 255])).flat();
    const mask = glassMask(rgba, 5, 5, [{ box: [0, 0, 5, 5], at: [2, 2] }]);
    expect(mask[12]).toBe(2);
    expect(mask[4]).toBe(0);
    const g = lampGlow(rgba, mask, 5, 5, STORM_LAMP);
    const at = (x: number, y: number) => [...g.data.slice(((y + 1) * 7 + x + 1) * 4, ((y + 1) * 7 + x + 1) * 4 + 4)];
    expect([g.w, g.h]).toEqual([7, 7]);
    expect(at(-1, 2)[3]).toBe(0);
    expect(at(4, 0)[3]).toBe(0);
    expect(at(2, 2).slice(0, 3)).toEqual([...STORM_LAMP.heart]);
    expect(at(0, 2)[0]).toBeLessThan(60);
    const minutes = [10 * 60, NOON, 15 * 60 + 30];
    for (const m of minutes) {
      const [r, gr, b] = shown(STORM_LAMP.glass, m) as [number, number, number];
      expect(r).toBeGreaterThanOrEqual(135);
      expect(gr / r).toBeLessThan(0.9);
      expect(r - b).toBeGreaterThan(90);
    }
  });

  test('the skin the grade leaves alone pales with the storm, at its own light', () => {
    const skin: [number, number, number] = [0.6, 0.38, 0.13];
    const dry = applyGrade(skin, { ...IDENTITY_GRADE, k: 1 }, 0, 1);
    expect(dry).toEqual(skin);
    const wet = applyGrade(skin, stormGrade({ ...IDENTITY_GRADE, k: 1 }, 1), 0, 1);
    const luma = (v: readonly number[]): number => 0.299 * v[0]! + 0.587 * v[1]! + 0.114 * v[2]!;
    expect(luma(wet)).toBeCloseTo(luma(skin), 6);
    const sat = (Math.max(...wet) - Math.min(...wet)) / Math.max(...wet);
    expect(sat).toBeGreaterThan(0.55);
    expect(sat).toBeLessThan(0.67);
  });

  test('the storm\'s panes lie in one texture, none over another', () => {
    const boxes = Array.from({ length: 40 }, (_, i) => [0, 0, 9 + (i % 5) * 6, 8 + (i % 3) * 7] as const);
    const { cells, high } = paneCells(boxes);
    const rects = boxes.map(([, , w, h], i) => ({ x: cells[i]![0], y: cells[i]![1], w: w + 2, h: h + 2 }));
    for (const [i, a] of rects.entries()) {
      expect(a.x + a.w).toBeLessThanOrEqual(256);
      expect(a.y + a.h).toBeLessThanOrEqual(high);
      for (const b of rects.slice(i + 1)) expect(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y).toBe(true);
    }
  });

  test('storm light follows the resident lamp where the house has one', () => {
    expect(houseShare('mill', at(20), 7, undefined, undefined, 0, 0)).toBe(0);
    expect(houseShare('mill', at(20), 7, undefined, undefined, 0, 1)).toBe(poolAt(at(20), 'window'));
    expect(houseShare('mill', NOON, 7, undefined, undefined, 0.8)).toBe(0.8);
    expect(houseShare('mill', NOON, 7, undefined, undefined, 0.8, 0)).toBe(0);
    expect(houseShare('mill', NOON, 7, undefined, undefined, 0.8, 0.5)).toBe(0.4);
  });
});
