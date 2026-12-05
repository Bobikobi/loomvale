import { describe, expect, test } from 'vitest';

import { CLOUD_ALPHA, CLOUD_DRIFT } from '../src/sky.js';
import { litAt, lightRowsOf } from '../src/painted-table.js';
import { SHADE_TEX, SHADE_TEXEL, SHADE_TILE, driftStep, shadeCells, shadePixels, shadeStrength } from '../src/painted-cloud-shade.js';
import { WIND_NONE } from '../src/wind.js';

const rows = lightRowsOf({ id: 'valley', hourset: 'river' });
const elevAt = (hhmm: string): number => litAt(rows, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)), false).elev;
const def = { x: WIND_NONE[0], y: WIND_NONE[1], speed: WIND_NONE[2] };

describe('the strength of the cloud shade follows the sun', () => {
  test('it is nothing at night and something at noon, on the valley\'s own light table', () => {
    for (const night of ['00:00', '02:00', '23:00']) expect(shadeStrength(elevAt(night)), night).toBe(0);
    expect(shadeStrength(elevAt('13:00'))).toBeGreaterThan(0.9);
  });

  test('it is weaker at dawn and at dusk than at noon, and still not nothing by the low sun of 17:30', () => {
    const noon = shadeStrength(elevAt('13:00'));
    expect(shadeStrength(elevAt('06:30'))).toBeLessThan(noon / 4);
    expect(shadeStrength(elevAt('19:30'))).toBeLessThan(noon / 4);
    const evening = shadeStrength(elevAt('17:30'));
    expect(evening).toBeGreaterThan(0);
    expect(evening).toBeLessThan(noon);
  });

  test('it rises with the sun and never leaves 0 to 1', () => {
    let last = 0;
    for (let e = -0.2; e <= 1.2; e += 0.01) {
      const s = shadeStrength(e);
      expect(s).toBeGreaterThanOrEqual(last - 1e-12);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
      last = s;
    }
  });
});

describe('the shade drifts the way the wind goes', () => {
  // a second of the clock, in the longest steps the drift takes (100 ms)
  const step = (wind: { x: number; y: number; speed: number }): [number, number] => {
    let at: [number, number] = [0, 0];
    for (let i = 0; i < 10; i++) at = driftStep(at, wind, 100);
    return at;
  };

  test('a wind to the right moves the shade right (and down for a wind that goes down), a wind to the left the other way', () => {
    const SIDE = SHADE_TILE;
    const r = step({ x: 1, y: 0, speed: 2.8 });
    expect(r[0]).toBeGreaterThan(0);
    expect(r[0]).toBeLessThan(SIDE / 2);
    expect(r[1]).toBe(0);
    const l = step({ x: -1, y: 0, speed: 2.8 });
    expect(l[0]).toBeGreaterThan(SIDE / 2); // wrapped: a step to the left is a small step back from the patch's far edge
    expect(SIDE - l[0]).toBeCloseTo(r[0], 9);
    const d = step({ x: 0, y: 1, speed: 2.8 });
    expect(d[0]).toBe(0);
    expect(d[1]).toBeGreaterThan(0);
    const u = step({ x: 0, y: -1, speed: 2.8 });
    expect(SIDE - u[1]).toBeCloseTo(d[1], 9);
  });

  test('the engine\'s default wind gives the classic door\'s own drift, a second of it', () => {
    const [x, y] = step(def);
    const len = Math.hypot(def.x, def.y);
    const drift = Math.hypot(CLOUD_DRIFT.x, CLOUD_DRIFT.y);
    expect(x).toBeCloseTo((def.x / len) * drift, 6);
    expect(y).toBeCloseTo((def.y / len) * drift, 6);
  });

  test('a faster front drifts it faster, a world with no wind holds it still', () => {
    expect(step({ ...def, speed: def.speed * 2 })[0]).toBeCloseTo(step(def)[0] * 2, 9);
    expect(step({ x: 1, y: 0.2, speed: 0 })).toEqual([0, 0]);
    expect(step({ x: 0, y: 0, speed: 3 })).toEqual([0, 0]);
  });

  test('the offset stays inside one patch and a stalled clock does not throw the sky across the land', () => {
    let at: [number, number] = [0, 0];
    for (let i = 0; i < 5000; i++) at = driftStep(at, def, 16);
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at[0]).toBeLessThan(SHADE_TILE);
    expect(driftStep([0, 0], def, 60_000)).toEqual(driftStep([0, 0], def, 100));
  });
});

describe('the cells cut the shade to the land and never overlap', () => {
  const rect = { x: 192 + 17.25, y: 64 + 3.5, w: 2483 / 4, h: 1792 / 4 };
  const TEX = SHADE_TILE / SHADE_TEXEL;
  // a land's edge falls inside a baked pixel: half of one, in world units
  const HALF = SHADE_TEXEL / 2 + 0.01;

  test.each([[0, 0], [10.3, 77.7], [767.9, 0.1], [383.5, 383.5]])('at the offset %f, %f they cover the land exactly once, within a baked pixel', (ox, oy) => {
    const cells = shadeCells(rect, [ox, oy]);
    // every cell lies on the patch, inside the land
    for (const c of cells) {
      expect(c.cx).toBeGreaterThanOrEqual(0);
      expect(c.cy).toBeGreaterThanOrEqual(0);
      expect(c.cx + c.cw).toBeLessThanOrEqual(TEX);
      expect(c.cy + c.ch).toBeLessThanOrEqual(TEX);
      expect(c.px + c.cx * SHADE_TEXEL).toBeGreaterThanOrEqual(rect.x - HALF);
      expect(c.px + (c.cx + c.cw) * SHADE_TEXEL).toBeLessThanOrEqual(rect.x + rect.w + HALF);
      expect(c.py + c.cy * SHADE_TEXEL).toBeGreaterThanOrEqual(rect.y - HALF);
      expect(c.py + (c.cy + c.ch) * SHADE_TEXEL).toBeLessThanOrEqual(rect.y + rect.h + HALF);
    }
    const area = cells.reduce((a, c) => a + c.cw * SHADE_TEXEL * c.ch * SHADE_TEXEL, 0);
    expect(area).toBeGreaterThan(rect.w * rect.h * 0.99);
    expect(area).toBeLessThan(rect.w * rect.h * 1.01);
    // no two cells share ground: pairwise, their world rectangles do not intersect
    const box = (c: (typeof cells)[number]) => ({ l: c.px + c.cx * SHADE_TEXEL, r: c.px + (c.cx + c.cw) * SHADE_TEXEL, t: c.py + c.cy * SHADE_TEXEL, b: c.py + (c.cy + c.ch) * SHADE_TEXEL });
    for (let a = 0; a < cells.length; a++) {
      for (let b = a + 1; b < cells.length; b++) {
        const p = box(cells[a]!);
        const q = box(cells[b]!);
        const w = Math.min(p.r, q.r) - Math.max(p.l, q.l);
        const h = Math.min(p.b, q.b) - Math.max(p.t, q.t);
        expect(w > 1e-9 && h > 1e-9, `cells ${a} and ${b} overlap`).toBe(false);
      }
    }
  });

  test('two lands that meet on the world\'s grid see one sky: the shade at a world point does not depend on which land asks', () => {
    const off: [number, number] = [40.5, 12.25];
    const whole = shadeCells({ x: 0, y: 0, w: 400, h: 300 }, off);
    const left = shadeCells({ x: 0, y: 0, w: 200, h: 300 }, off);
    const right = shadeCells({ x: 200, y: 0, w: 200, h: 300 }, off);
    // the patch corner each repeat stands at is the same set of world points whichever land cuts it
    const corners = (cs: typeof whole) => new Set(cs.map((c) => `${c.px},${c.py}`));
    for (const k of [...corners(left), ...corners(right)]) expect(corners(whole).has(k), k).toBe(true);
  });
});

describe('the shade has soft edges and no lattice', () => {
  // the baked patch as the texture takes it, without its one pixel of wrapped border: the shade's alpha, TEX x TEX, one patch
  const TEX = SHADE_TILE / SHADE_TEXEL;
  const bytes = shadePixels();
  const at = (x: number, y: number): number => bytes[4 * ((((y % TEX) + TEX) % TEX) + 1) * SHADE_TEX + 4 * ((((x % TEX) + TEX) % TEX) + 1) + 3]!;

  test('a rim from a tenth to nine tenths of the shade is 12 to 40 world units wide, and there is no hard step anywhere', () => {
    const widths: number[] = [];
    let steepest = 0;
    for (let y = 0; y < TEX; y++) {
      for (let x = 0; x < TEX; x++) {
        const gx = (at(x + 1, y) - at(x - 1, y)) / (2 * SHADE_TEXEL);
        const gy = (at(x, y + 1) - at(x, y - 1)) / (2 * SHADE_TEXEL);
        const slope = Math.hypot(gx, gy);
        steepest = Math.max(steepest, slope);
        const a = at(x, y) / CLOUD_ALPHA;
        if (a > 0.4 && a < 0.6 && slope > 0) widths.push((0.8 * CLOUD_ALPHA) / slope);
      }
    }
    widths.sort((p, q) => p - q);
    const median = widths[widths.length >> 1]!;
    expect(median).toBeGreaterThanOrEqual(12);
    expect(median).toBeLessThanOrEqual(40);
    // the steepest place still takes five world units from nothing to the whole shade
    expect(steepest).toBeLessThanOrEqual(CLOUD_ALPHA / 5);
  });

  test('it is still a shade with clouds in it: the same darkest ink, and a fifth to two fifths of the ground at half of it or more', () => {
    let darkest = 0;
    let half = 0;
    for (let y = 0; y < TEX; y++) {
      for (let x = 0; x < TEX; x++) {
        darkest = Math.max(darkest, at(x, y));
        if (at(x, y) >= CLOUD_ALPHA / 2) half++;
      }
    }
    expect(darkest).toBe(CLOUD_ALPHA);
    expect(half / (TEX * TEX)).toBeGreaterThan(0.2);
    expect(half / (TEX * TEX)).toBeLessThan(0.4);
  });

  test('it does not repeat within 768 world units', () => {
    expect(SHADE_TILE).toBeGreaterThanOrEqual(768);
    // a shift by any smaller part of the patch does not bring the same clouds back
    for (const shift of [96, 128, 192, 256, 384]) {
      const d = shift / SHADE_TEXEL;
      for (const [dx, dy] of [[d, 0], [0, d]] as const) {
        let diff = 0;
        for (let y = 0; y < TEX; y += 2) for (let x = 0; x < TEX; x += 2) diff += Math.abs(at(x, y) - at(x + dx, y + dy));
        expect(diff / ((TEX / 2) * (TEX / 2)), `shift ${shift}`).toBeGreaterThan(CLOUD_ALPHA * 0.15);
      }
    }
  });

  test('the one pixel border carries the far side, so repeats meet without a seam', () => {
    const raw = (x: number, y: number): number => bytes[4 * (y * SHADE_TEX + x) + 3]!;
    for (let k = 0; k < SHADE_TEX; k++) {
      expect(raw(0, k)).toBe(raw(SHADE_TEX - 2, k));
      expect(raw(SHADE_TEX - 1, k)).toBe(raw(1, k));
      expect(raw(k, 0)).toBe(raw(k, SHADE_TEX - 2));
      expect(raw(k, SHADE_TEX - 1)).toBe(raw(k, 1));
    }
  });
});
