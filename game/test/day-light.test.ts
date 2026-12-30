import { describe, expect, it } from 'vitest';
import { maskOfAlpha, shadowOf, sunAt, sunTableOf, type Mask, type Sun } from '../src/cast.js';
import { AFTERNOON, DAY_LIGHT, afternoonLit, afternoonMist, afternoonShare, dayLit, daySun, dayWeight, wallOffset, warmEdge, warmPixel } from '../src/day-light.js';
import { groundLightOf } from '../src/look.js';
import { stormLit, stormTop } from '../src/storm-light.js';
import { litAt, shearOf } from '../src/painted-table.js';
import lightTables from '../src/painted-light.json';
import type { LightRow } from '../src/painted.js';

const rows = (lightTables.worlds as unknown as { river: { rows: LightRow[] } }).river.rows;
const at = (h: number, m = 0): number => h * 60 + m;
const hm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// the sun a painted land casts from: its own rows with a sun (painted.ts sunKeys), not the default table of the tiled lands
const TABLE = sunTableOf({ alpha: 100, cap: 400, keys: rows.filter((r) => r.sunUp).map((r) => ({ at: hm(r.minute), ...shearOf(r) })) });
const weight = (minute: number): number => dayWeight(litAt(rows, minute).elev);
const cast = (minute: number): Sun => daySun(sunAt(TABLE, minute), weight(minute));
const lit = (minute: number) => dayLit(litAt(rows, minute), sunAt(TABLE, minute), weight(minute));
const deg = (x: number, y: number): number => (Math.atan2(y, x) * 180) / Math.PI;

describe('the day light, pick B', () => {
  it('is whole at 13:00 and leaves the early morning, the evening and the night as their rows are', () => {
    expect(weight(at(13))).toBe(1);
    for (const minute of [at(0), at(6, 30), at(8, 30), at(17, 30), at(19, 30), at(22)]) {
      expect(weight(minute)).toBe(0);
      expect(lit(minute)).toEqual(litAt(rows, minute));
      expect(cast(minute)).toEqual(sunAt(TABLE, minute));
    }
  });

  it('comes and goes with no step: a minute never moves the weight or the ambient by more than a hair', () => {
    // from 08:00: before it the rows themselves still climb out of the night
    for (let minute = at(8); minute < at(19); minute++) {
      expect(Math.abs(weight(minute + 1) - weight(minute))).toBeLessThan(0.012);
      expect(Math.abs(lit(minute + 1).amb[0] - lit(minute).amb[0])).toBeLessThan(0.006);
    }
  });

  it('at 13:00 holds the numbers the picked frame was made with', () => {
    const before = litAt(rows, at(13));
    const after = lit(at(13));
    expect(after.amb[0]).toBeCloseTo(before.amb[0] * DAY_LIGHT.amb, 9);
    expect(after.sun[2]).toBeCloseTo(before.sun[2] * DAY_LIGHT.sun, 9);
    expect(after.elev).toBeCloseTo(0.7, 9);
    expect(Math.hypot(...after.L3)).toBeCloseTo(1, 9);
    expect(cast(at(13)).length).toBeCloseTo(sunAt(TABLE, at(13)).length * 1.6, 9);
  });
});

describe('a clear afternoon does not burn', () => {
  const red = (minute: number, gloom = 0): number => groundLightOf(afternoonLit(lit(minute), minute, gloom)).flat[0];

  it('lays no more than a sixth over the noon light on flat ground, where the rows alone lay over a third', () => {
    const noon = red(at(13));
    const hours = Array.from({ length: at(18, 30) - at(13) + 1 }, (_, i) => at(13) + i);
    expect(Math.max(...hours.map((m) => groundLightOf(lit(m)).flat[0])) / noon).toBeGreaterThan(1.33);
    expect(Math.max(...hours.map((m) => red(m))) / noon).toBeLessThan(1.17);
  });

  it('leaves the morning, noon, the dusk and the night as they are, and a dark storm at any hour', () => {
    for (const minute of [at(0), at(6, 30), at(8, 30), at(12), at(13), at(18, 30), at(19, 30), at(22)]) expect(afternoonLit(lit(minute), minute)).toEqual(lit(minute));
    for (const [minute] of AFTERNOON) expect(stormLit(afternoonLit(lit(minute), minute, 1), 1)).toEqual(stormLit(lit(minute), 1));
  });

  it('comes and goes with no step, by the clock and by the storm, and keeps the colour of its hour', () => {
    for (let m = 0; m < 1440; m++) expect(Math.abs(afternoonShare(m + 1) - afternoonShare(m))).toBeLessThan(0.0025);
    for (let k = 0; k < 1; k += 0.05) expect(Math.abs(afternoonShare(at(17), k + 0.05) - afternoonShare(at(17), k))).toBeLessThan(0.01);
    const [whole, less] = [lit(at(17)), afternoonLit(lit(at(17)), at(17))];
    expect(less.sun[0] / less.sun[2]).toBeCloseTo(whole.sun[0] / whole.sun[2], 9);
    expect(less.amb[0] / less.sun[0]).toBeCloseTo(whole.amb[0] / whole.sun[0], 9);
  });
});

describe('what stands on the afternoon follows its share', () => {
  it('gives the lamps of a storm that only gathers no more to light to than its ground has', () => {
    const flat = (gloom: number): number => groundLightOf(afternoonLit(lit(at(17)), at(17), gloom)).flat[0];
    const noon = groundLightOf(lit(at(12))).flat;
    const top = (gloom: number): number => stormTop(noon, groundLightOf(afternoonLit(lit(at(17)), at(17), gloom)).flat)[0];
    expect(top(0.05) / flat(0)).toBeLessThan(1.02);
    expect(top(1)).toBeCloseTo(Math.max(noon[0], groundLightOf(lit(at(17))).flat[0]), 9);
  });

  it('takes the mist down as much as the land under it, and not in a dark storm', () => {
    const tones = { light: [0.8, 0.7, 0.6], shade: [0.5, 0.4, 0.4] } as { light: [number, number, number]; shade: [number, number, number] };
    expect(afternoonMist(tones, at(17)).light[0]).toBeCloseTo(0.8 * 0.82, 9);
    expect(afternoonMist(tones, at(17)).shade[2]).toBeCloseTo(0.4 * 0.82, 9);
    expect(afternoonMist(tones, at(17), 1)).toEqual(tones);
    expect(afternoonMist(tones, at(12))).toBe(tones);
  });
});

describe('one sun: every shadow of a moment falls one way, and the way turns with the hour', () => {
  // a post two pixels wide and one eight wide, both standing: the lean of a shadow is where its far end lies from its foot
  const post = (w: number, h: number): Mask => maskOfAlpha(new Uint8Array(w * h).fill(255), w, h);
  const lean = (mask: Mask, sun: Sun): number => {
    const s = shadowOf(mask, sun);
    const ys = s.spans.map((p) => p.y);
    const mid = (y: number): number => {
      const row = s.spans.filter((p) => p.y === y);
      return row.reduce((a, p) => a + p.x + p.w / 2, 0) / row.length;
    };
    const far = sun.sy < 0 ? Math.min(...ys) : Math.max(...ys);
    const near = sun.sy < 0 ? Math.max(...ys) : Math.min(...ys);
    return deg(mid(far) - mid(near), far - near);
  };
  const HOURS = [at(9), at(13), at(17)];

  it('the cast shadows, the walls and the relief agree at 09:00, 13:00 and 17:00', () => {
    for (const minute of HOURS) {
      const sun = cast(minute);
      const way = deg(sun.sx, sun.sy);
      // a tall thin caster and a short wide one
      expect(Math.abs(lean(post(2, 120), sun) - way)).toBeLessThan(4);
      expect(Math.abs(lean(post(8, 60), sun) - way)).toBeLessThan(6);
      const [dx, dy] = wallOffset(8, TABLE, minute);
      expect(Math.abs(deg(dx, dy) - way)).toBeLessThan(4);
    }
    // by day the relief is lit from straight opposite the shadows
    const l = lit(at(13));
    expect(deg(-l.L3[0], -l.L3[1])).toBeCloseTo(deg(cast(at(13)).sx, cast(at(13)).sy), 6);
  });

  it('the way differs between the three hours: never a fixed direction', () => {
    const ways = HOURS.map((m) => deg(cast(m).sx, cast(m).sy));
    expect(Math.abs(ways[0]! - ways[1]!)).toBeGreaterThan(20);
    expect(Math.abs(ways[1]! - ways[2]!)).toBeGreaterThan(20);
    expect(Math.abs(ways[0]! - ways[2]!)).toBeGreaterThan(60);
  });

  it('the walls keep the last direction after the sun sets, so nothing jumps', () => {
    const first = TABLE.keys[0]!.at;
    const last = TABLE.keys[TABLE.keys.length - 1]!.at;
    expect(wallOffset(8, TABLE, last + 90)).toEqual(wallOffset(8, TABLE, last - 1));
    expect(wallOffset(8, TABLE, first - 90)).toEqual(wallOffset(8, TABLE, first));
  });
});

describe('the warm edge', () => {
  it('is white from half strength up, the edge colour as it fades, and gone outside the day', () => {
    const edge = warmEdge(1)!;
    expect(edge).toEqual([255, 170, 105]);
    expect(warmPixel(0.5, edge)).toEqual([255, 255, 255]);
    expect(warmPixel(0.9, edge)).toEqual([255, 255, 255]);
    expect(warmPixel(0, edge)).toEqual(edge);
    expect(warmPixel(0.25, edge)).toEqual([255, 213, 180]);
    expect(warmEdge(0)).toBeUndefined();
  });
});
