import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

import { HIDE_MIST } from '../src/painted-gate.js';
import { MIN_LEAD_EACH, MIN_LEAD_MEAN, MIN_MATCH, lumaGrid, match, meanLead, passes, passesTogether } from '../src/painted-match.js';
import { blockCount, blockLapVars, dilate, figureGap, lapvarRatio, lumaAtArt, lumaPercentiles, type Rgba } from '../src/painted-golden.js';

describe('the painted gate hides the mist for its stills', () => {
  const quad = (visible: boolean) => ({ visible, setVisible(on: boolean) { this.visible = on; } });
  const run = (painted: object) => runInNewContext(HIDE_MIST, { window: { __game: { painted } } });

  test.each([true, false])('a mist quad is found when visible is %s', (visible) => {
    const mist = { quad: quad(visible) };
    const fogQuads = (visit: (o: typeof mist.quad) => void) => visit(mist.quad);
    expect(run({ mist, fogQuads })).toBe('mist: taken off for the stills');
    expect(mist.quad.visible).toBe(false);
  });

  test('all lit fog quads are hidden when they stand in for the mist', () => {
    const fog = [quad(true), quad(true)];
    const fogQuads = (visit: (o: typeof fog[number]) => void) => fog.forEach(visit);
    expect(run({ scene: { id: 'valley-v1' }, fogQuads })).toBe('mist: taken off for the stills');
    expect(fog.map((o) => o.visible)).toEqual([false, false]);
  });

  test('a land with neither layer reports none', () => {
    expect(run({ scene: { id: 'other' }, fogQuads() {} })).toBe('mist: none on this page');
  });

  test.each([
    { scene: { id: 'valley-v1' } },
    { mist: {} },
    { tiles: { fog: {} }, rows: [{ fog: {} }] },
  ])('a missing expected layer stops the run (%j)', (painted) => {
    expect(() => run({ ...painted, fogQuads() {} })).toThrow('expected mist or fog');
  });
});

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
    expect(passes(0.6, 0.6 + 0.01)).toBe(false);
    expect(passes(0.6, 0.6 - MIN_LEAD_EACH)).toBe(false);
    expect(passes(0.45, 0.38)).toBe(true);
  });

  test('a run passes only when every still passes and the stills lead together by MIN_LEAD_MEAN', () => {
    const lead = (v: number) => ({ painted: 0.6, turned: 0.6 - v });
    expect(passesTogether([lead(0.5), lead(0.5)])).toBe(true);
    expect(passesTogether([])).toBe(false);
    expect(passesTogether([lead(0.5), lead(-0.01)])).toBe(false);
    expect(passesTogether([lead(0.1), lead(0.1), lead(0.1)])).toBe(false);
    expect(meanLead([lead(0.1), lead(0.3)])).toBeCloseTo(0.2, 6);
    expect(passesTogether([lead(0.1), lead(0.2)])).toBe(true);
    expect(MIN_LEAD_MEAN).toBe(0.15);
  });
});

/**
 * The gate's numbers [as painted, turned over] for wake, unit-0-0, unit-1-0, unit-0-1, unit-1-1: the post-deploy runs where the painted job really ran
 * (SwiftShader, 1920x1200), and the runs of 14.12.2026 on this machine's GPU. The leads of unit 1,0 fell 0.60, 0.29, 0.07, 0.08 over four releases while the
 * valley stayed upright (v0.1.18 laid grass, a new daylight and shadows over the ground the gate compares with), and the old bar of 0.15 on every still turned red.
 */
const RIGHT: Record<string, [number, number][]> = {
  'v0.1.16 release, 30.11': [[0.75, 0.18], [0.8, 0.12], [0.59, -0.01], [0.71, 0.28], [0.84, -0.27]],
  'v0.1.17 release, 05.12': [[0.52, 0.2], [0.73, 0.07], [0.7, 0.41], [0.73, 0.07], [0.77, -0.18]],
  'v0.1.18 release, 09.12 (red on the old bar)': [[0.47, 0.17], [0.75, 0.08], [0.45, 0.38], [0.74, 0.11], [0.37, -0.17]],
  'v0.1.19 release, 14.12 (red on the old bar)': [[0.47, 0.19], [0.73, 0.08], [0.45, 0.37], [0.73, 0.11], [0.38, -0.17]],
  'the live page on this GPU, 14.12': [[0.47, 0.19], [0.73, 0.07], [0.44, 0.37], [0.73, 0.11], [0.38, -0.18]],
  'the v0.1.19 build on this GPU, 14.12': [[0.47, 0.19], [0.72, 0.08], [0.44, 0.38], [0.73, 0.11], [0.38, -0.18]],
};
/** the v0.1.19 build with every unit's layers uploaded from a plain bitmap, the v0.1.15 fault (14.12.2026, this GPU) */
const TURNED: [number, number][] = [[0.07, 0.63], [0.16, 0.64], [0.36, 0.49], [0.21, 0.57], [-0.07, 0.26]];
const rows = (r: [number, number][]) => r.map(([painted, turned]) => ({ painted, turned }));

describe('the gate separates a right valley from a turned-over one', () => {
  test.each(Object.entries(RIGHT))('a right valley passes: %s', (_name, r) => {
    expect(r.map(([p, t]) => passes(p, t))).toEqual([true, true, true, true, true]);
    expect(passesTogether(rows(r))).toBe(true);
  });

  test('a turned-over valley fails on all five stills, and as a run', () => {
    expect(TURNED.map(([p, t]) => passes(p, t))).toEqual([false, false, false, false, false]);
    expect(passesTogether(rows(TURNED))).toBe(false);
  });

  test('the margins: right stills lead by 0.06 at least, turned-over ones by -0.13 at most, the means 0.43 and -0.37', () => {
    const leads = (r: [number, number][]) => r.map(([p, t]) => p - t);
    const right = Object.values(RIGHT).flatMap(leads);
    expect(Math.min(...right)).toBeGreaterThanOrEqual(0.06 - 1e-9);
    expect(Math.max(...leads(TURNED))).toBeLessThanOrEqual(-0.13 + 1e-9);
    expect(Math.min(...Object.values(RIGHT).map((r) => meanLead(rows(r))))).toBeGreaterThan(0.43);
    expect(meanLead(rows(TURNED))).toBeLessThan(-0.37);
  });

  test('a valley turned over in some units only still fails the stills of those units', () => {
    const half = [RIGHT['v0.1.19 release, 14.12 (red on the old bar)']![0]!, TURNED[1]!, RIGHT['v0.1.19 release, 14.12 (red on the old bar)']![2]!, TURNED[3]!, TURNED[4]!];
    expect(half.map(([p, t]) => passes(p, t))).toEqual([true, false, true, false, false]);
    expect(passesTogether(rows(half))).toBe(false);
  });

  test('the old bar of 0.15 on every still failed v0.1.18 and v0.1.19 on unit 1,0 alone', () => {
    for (const k of ['v0.1.18 release, 09.12 (red on the old bar)', 'v0.1.19 release, 14.12 (red on the old bar)']) {
      const [p, t] = RIGHT[k]![2]!;
      expect(p - t).toBeLessThan(0.15);
      expect(passes(p, t)).toBe(true);
    }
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
