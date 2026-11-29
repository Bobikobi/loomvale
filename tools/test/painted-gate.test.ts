import { describe, expect, test } from 'vitest';

import { MIN_LEAD, MIN_MATCH, lumaGrid, match, passes } from '../src/painted-match.js';
import { blockCount, blockLapVars, dilate, figureGap, lapvarRatio, lumaAtArt, lumaPercentiles, type Rgba } from '../src/painted-golden.js';

/** a w x h picture whose pixel (x, y) is the grey `f(x, y)` */
function grey(w: number, h: number, f: (x: number, y: number) => number): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = f(x, y);
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

describe('the painted gate: the match to the painting', () => {
  test('lumaGrid averages a picture onto a grid', () => {
    const g = lumaGrid(grey(4, 4, (x) => (x < 2 ? 0 : 200)), 2, 2);
    expect([...g.data].map((v) => Math.round(v))).toEqual([0, 200, 0, 200]);
  });

  test('match is 1 for the same grid, -1 for its opposite, 0 under 16 cells', () => {
    const a = { w: 8, h: 8, data: Float32Array.from({ length: 64 }, (_, i) => (i * 7) % 13) };
    const neg = { w: 8, h: 8, data: Float32Array.from(a.data, (v) => -v) };
    expect(match(a, a, 0, 0)).toBeCloseTo(1, 6);
    expect(match(a, neg, 0, 0)).toBeCloseTo(-1, 6);
    expect(match({ w: 3, h: 3, data: new Float32Array(9) }, a, 0, 0)).toBe(0);
  });

  test('match looks only at the part of the still that lies on the land', () => {
    const land = { w: 8, h: 8, data: Float32Array.from({ length: 64 }, (_, i) => (i * 5) % 11) };
    const still = { w: 8, h: 8, data: Float32Array.from(land.data) };
    expect(match(still, land, 0, 0)).toBeCloseTo(1, 6);
    expect(match(still, land, 5, 5)).toBe(0);
  });

  test('a still passes only when it matches and leads the turned-over ground', () => {
    expect(passes(0.6, 0.1)).toBe(true);
    expect(passes(MIN_MATCH - 0.01, -0.5)).toBe(false);
    expect(passes(0.6, 0.6 - MIN_LEAD + 0.01)).toBe(false);
  });
});

describe('the golden screens: the three numbers', () => {
  test('luma percentiles of a ramp', () => {
    const p = lumaPercentiles(grey(100, 1, (x) => x * 2));
    expect(p.p5).toBeCloseTo(8, 0);
    expect(p.p50).toBeCloseTo(98, 0);
    expect(p.p95).toBeCloseTo(188, 0);
  });

  test('lumaAtArt reads the centre of an art pixel, and NaN where a picture has no pixel', () => {
    const img = grey(6, 6, (x) => (x < 3 ? 10 : 250));
    expect([...lumaAtArt(img, 2, 2)].map(Math.round)).toEqual([10, 250, 10, 250]);
    const hole = grey(2, 2, () => 100);
    hole.data[3] = 0;
    expect(Number.isNaN(lumaAtArt(hole, 2, 2)[0]!)).toBe(true);
  });

  test('detail ratio: the painting itself is 1, a half-contrast copy is a quarter, a flat copy is 0', () => {
    const n = 64;
    const paint = lumaAtArt(grey(n, n, (x, y) => ((x * 7 + y * 13) % 17) * 10), n, n);
    expect(lapvarRatio(paint, paint, n, n)).toBe(1);
    const half = Float32Array.from(paint, (v) => v / 2);
    expect(lapvarRatio(half, paint, n, n)).toBeCloseTo(0.25, 2);
    expect(lapvarRatio(new Float32Array(n * n).fill(50), paint, n, n)).toBe(0);
  });

  test('a block that holds a pixel the painting lacks is left out of both counts', () => {
    const n = 64;
    const paint = lumaAtArt(grey(n, n, (x, y) => ((x * 7 + y * 13) % 17) * 10), n, n);
    const holed = Float32Array.from(paint);
    holed[5 * n + 5] = NaN;
    expect(blockLapVars(holed, n, n)).toHaveLength(3);
    expect(lapvarRatio(paint, holed, n, n)).toBe(1);
    expect(blockCount(holed, n, n)).toEqual({ kept: 3, total: 4 });
  });

  test('dilate grows a mark by a square window', () => {
    const m = new Uint8Array(81);
    m[4 * 9 + 4] = 1;
    const d = dilate(m, 9, 9, 2);
    expect(d.reduce((s, v) => s + v, 0)).toBe(25);
    expect(d[2 * 9 + 2]).toBe(1);
    expect(d[1 * 9 + 1]).toBe(0);
  });

  test('the figure gap is the ground ring minus her, and absent without her', () => {
    const bare = grey(120, 120, () => 140);
    const withFig = grey(120, 120, (x, y) => (x >= 55 && x < 65 && y >= 55 && y < 65 ? 70 : 140));
    expect(figureGap(withFig, bare, 3)).toEqual({ pixels: 100, figure: 70, ground: 140, gap: 70 });
    expect(figureGap(bare, bare, 3)).toBeUndefined();
  });
});
