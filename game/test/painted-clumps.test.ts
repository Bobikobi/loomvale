import { describe, expect, test } from 'vitest';

import { CLUMP_LEAN, clumpCountOf, clumpLag, clumpLeanNow, cutClumps, isLeafy, shiftWeight, CLUMP_LAG } from '../src/painted-clumps.js';
import { DEFAULT_WIND } from '../src/wind.js';

/** Issue #1310: a leafy bush is cut into clumps that sway apart, with no gap and no change at rest. */
function lcg(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** a bush of two lobes joined by a neck: opaque 255 / transparent 0, leaf green, a different shade per pixel so a wrongly moved pixel shows */
function bush(w = 44, h = 30): { c: Uint8ClampedArray; n: Uint8ClampedArray } {
  const rnd = lcg(7);
  const c = new Uint8ClampedArray(w * h * 4);
  const n = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const lobeA = ((x - 12) / 11) ** 2 + ((y - 15) / 12) ** 2 < 1;
      const lobeB = ((x - 31) / 12) ** 2 + ((y - 16) / 12) ** 2 < 1;
      const neck = x > 18 && x < 25 && y > 12 && y < 20;
      if (!(lobeA || lobeB || neck) || rnd() < 0.08) continue;
      const p = (y * w + x) * 4;
      c.set([20 + ((x * 7 + y * 3) % 60), 120 + ((x * 5 + y * 11) % 90), 30 + ((x + y) % 40), 255], p);
      n.set([100 + ((x * 3) % 50), 100 + ((y * 5) % 50), 255 - ((x + y) % 7), 255], p);
    }
  return { c, n };
}

const alphaAt = (a: Uint8ClampedArray, outW: number, x: number, y: number): boolean => (a[(y * outW + x) * 4 + 3] ?? 0) >= 128;

describe('clump counts', () => {
  test('a bush has one clump under 26 px, two under 44, three from 44', () => {
    expect([25, 26, 43, 44, 70].map(clumpCountOf)).toEqual([1, 2, 2, 3, 3]);
  });
});

describe('the cut', () => {
  const w = 44;
  const h = 30;
  const { c } = bush(w, h);
  test('a leafy piece is leaves; a brown one is not', () => {
    expect(isLeafy(c, w, h)).toBe(true);
    const brown = new Uint8ClampedArray(c);
    for (let p = 0; p < w * h; p++) brown.set([110, 70, 30, brown[p * 4 + 3]!], p * 4);
    expect(isLeafy(brown, w, h)).toBe(false);
  });
  test('every opaque pixel belongs to exactly one clump, no empty pixel to any, and the cut is the same twice', () => {
    const cut = cutClumps(c, w, h, 3);
    expect(cut.n).toBeGreaterThanOrEqual(2);
    for (let p = 0; p < w * h; p++) expect(cut.own[p]! >= 0).toBe(c[p * 4 + 3]! >= 128);
    const sizes = new Array<number>(cut.n).fill(0);
    for (let p = 0; p < w * h; p++) if (cut.own[p]! >= 0) sizes[cut.own[p]!]!++;
    for (const s of sizes) expect(s).toBeGreaterThan(40);
    expect(Array.from(cutClumps(c, w, h, 3).own)).toEqual(Array.from(cut.own));
  });
});

describe('the sway', () => {
  const series = (i: number, j: number, fx: number, fy: number): number[] => {
    const out: number[] = [];
    for (let t = 0; t < 600; t += 0.1) out.push(clumpLeanNow(i, j, fx, fy, t, DEFAULT_WIND));
    return out;
  };
  const corr = (a: number[], b: number[]): number => {
    const m = (v: number[]): number => v.reduce((s, x) => s + x, 0) / v.length;
    const ma = m(a);
    const mb = m(b);
    let num = 0;
    let da = 0;
    let db = 0;
    for (let k = 0; k < a.length; k++) {
      num += (a[k]! - ma) * (b[k]! - mb);
      da += (a[k]! - ma) ** 2;
      db += (b[k]! - mb) ** 2;
    }
    return num / Math.sqrt(da * db);
  };
  test('neighbour clumps are alike but not one: phase correlation between 0.30 and 0.85 at 60 places', () => {
    const rnd = lcg(3);
    for (let p = 0; p < 60; p++) {
      const i = Math.floor(rnd() * 600);
      const fx = rnd() * 2400;
      const fy = rnd() * 1700;
      const r = corr(series(i, 0, fx, fy), series(i, 1, fx + 17, fy));
      expect(r).toBeGreaterThanOrEqual(0.3);
      expect(r).toBeLessThanOrEqual(0.85);
    }
  });
  test('the lag is inside its band and the same each time', () => {
    for (let i = 0; i < 200; i++) for (let j = 0; j < 3; j++) {
      expect(clumpLag(i, j)).toBeGreaterThanOrEqual(CLUMP_LAG[0]);
      expect(clumpLag(i, j)).toBeLessThanOrEqual(CLUMP_LAG[1]);
      expect(clumpLag(i, j)).toBe(clumpLag(i, j));
    }
  });
  test('the lean is continuous, inside the widest lean, and moves by a fraction of a pixel a frame at 60 Hz', () => {
    let worst = 0;
    let top = 0;
    for (let i = 0; i < 20; i++) {
      let prev = clumpLeanNow(i, 0, 700 + i * 31, 300, 0, DEFAULT_WIND);
      for (let t = 1 / 60; t < 120; t += 1 / 60) {
        const k = clumpLeanNow(i, 0, 700 + i * 31, 300, t, DEFAULT_WIND);
        worst = Math.max(worst, Math.abs(k - prev));
        top = Math.max(top, Math.abs(k));
        prev = k;
      }
    }
    expect(top).toBeLessThanOrEqual(CLUMP_LEAN);
    expect(top).toBeGreaterThan(0.5);
    // a baked lean moved by a whole art pixel (3 screen px) at a change; the mesh by under a third of a screen pixel a frame
    expect(worst).toBeLessThan(0.34);
  });
  test('a row\'s share of a lean is 0 at the foot and in the held share, and 1 at the top', () => {
    expect(shiftWeight(29, 2, 29)).toBe(0);
    expect(shiftWeight(2, 2, 29)).toBeCloseTo(1, 6);
    for (let r = 2; r < 29; r++) expect(shiftWeight(r, 2, 29)).toBeGreaterThanOrEqual(shiftWeight(r + 1, 2, 29));
  });
  test('in a calm every clump stands at rest', () => {
    for (let t = 0; t < 60; t += 0.37) expect(clumpLeanNow(5, 1, 900, 400, t, { ...DEFAULT_WIND, k: 0 })).toBe(0);
  });
});

describe('the review', () => {
  test('a cut never holds an empty clump: the count is the clumps that have pixels', () => {
    for (let w = 26; w <= 60; w += 2) {
      const { c } = bush(w, 30);
      const cut = cutClumps(c, w, 30, 3);
      const used = new Set<number>();
      for (const o of cut.own) if (o >= 0) used.add(o);
      expect(used.size, `w ${w}`).toBe(cut.n);
    }
  });
});
