import { describe, expect, test } from 'vitest';

import { CLUMP_BLEED, CLUMP_LEAN, clumpCopy, clumpCountOf, clumpLag, clumpLeanNow, clumpMasks, comboCount, comboIndex, comboLeans, cutClumps, isLeafy, layoutClumps, paintClumps, shiftOf, CLUMP_LAG } from '../src/painted-clumps.js';
import { leanCopy } from '../src/painted-wind.js';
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

describe('clump counts and frame indexes', () => {
  test('a bush has one clump under 26 px, two under 44, three from 44', () => {
    expect([25, 26, 43, 44, 70].map(clumpCountOf)).toEqual([1, 2, 2, 3, 3]);
  });
  test('the leans of every frame index come back from it, and the rest frame is the all-zero one', () => {
    for (const n of [2, 3]) {
      expect(comboCount(n)).toBe(3 ** n);
      for (let at = 0; at < comboCount(n); at++) expect(comboIndex(comboLeans(at, n))).toBe(at);
      expect(comboLeans(comboIndex(new Array<number>(n).fill(0)), n)).toEqual(new Array<number>(n).fill(0));
    }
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

describe('the frames', () => {
  const w = 44;
  const h = 30;
  const { c, n } = bush(w, h);
  const cut = cutClumps(c, w, h, 3);
  const masks = clumpMasks(cut, w, h);
  const outW = w + 2 * CLUMP_LEAN;
  const frame = (ks: number[]): { c: Uint8ClampedArray; n: Uint8ClampedArray } => {
    const oc = new Uint8ClampedArray(outW * h * 4);
    const on = new Uint8ClampedArray(outW * h * 4);
    clumpCopy(c, n, w, 0, 0, w, h, masks, ks, oc, on, outW, 0, 0);
    return { c: oc, n: on };
  };
  test('no lean is the drawn piece, pixel for pixel, colour and relief', () => {
    const f = frame(new Array<number>(cut.n).fill(0));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) {
        expect(f.c[(y * outW + x + CLUMP_LEAN) * 4 + k]).toBe(c[(y * w + x) * 4 + k]);
        expect(f.n[(y * outW + x + CLUMP_LEAN) * 4 + k]).toBe(n[(y * w + x) * 4 + k]);
      }
  });
  test('equal leans are today\'s sheared piece, pixel for pixel', () => {
    for (const k of [-CLUMP_LEAN, CLUMP_LEAN]) {
      const f = frame(new Array<number>(cut.n).fill(k));
      const oc = new Uint8ClampedArray(outW * h * 4);
      const on = new Uint8ClampedArray(outW * h * 4);
      leanCopy(c, n, w, 0, 0, w, h, CLUMP_LEAN, k, oc, on, outW, 0, 0);
      expect(Array.from(f.c)).toEqual(Array.from(oc));
      expect(Array.from(f.n)).toEqual(Array.from(on));
    }
  });
  test('whatever the leans, no pixel between two clumps is left open', () => {
    let rows = { top: h, foot: 0 };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (c[(y * w + x) * 4 + 3]! >= 128) rows = { top: Math.min(rows.top, y), foot: Math.max(rows.foot, y) };
    let worst = 0;
    for (let at = 0; at < comboCount(cut.n); at++) {
      const ks = comboLeans(at, cut.n);
      const f = frame(ks);
      let open = 0;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w - 1; x++) {
          const a = cut.own[y * w + x]!;
          const b = cut.own[y * w + x + 1]!;
          if (a < 0 || b < 0 || a === b) continue;
          const lo = x + shiftOf(y, rows.top, rows.foot, ks[a]!);
          const hi = x + 1 + shiftOf(y, rows.top, rows.foot, ks[b]!);
          for (let xx = lo + 1; xx < hi; xx++) if (!alphaAt(f.c, outW, xx + CLUMP_LEAN, y)) open++;
        }
      worst = Math.max(worst, open);
    }
    expect(worst).toBe(0);
    expect(CLUMP_BLEED).toBe(2 * CLUMP_LEAN);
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
  test('in a calm every clump stands at rest', () => {
    for (let t = 0; t < 60; t += 0.37) expect(clumpLeanNow(5, 1, 900, 400, t, { ...DEFAULT_WIND, k: 0 })).toBe(0);
  });
});

describe('the sheet', () => {
  const W = 44;
  const H = 30;
  const { c, n } = bush(W, H);
  const cut = cutClumps(c, W, H, 2);
  const b = { i: 9, w: W, h: H, pad: 1, colour: c, normal: n, masks: clumpMasks(cut, W, H) };
  const wide = 512;
  const lay = layoutClumps([b], wide);
  const outC = new Uint8ClampedArray(wide * lay.high * 4);
  const outN = new Uint8ClampedArray(wide * lay.high * 4);
  paintClumps(b, lay.at[0]!, outC, outN, wide);
  const frame = (name: string) => lay.frames.find((f) => f.name === name)!;
  test('has a frame for each combination, the rest name and the shadow frame', () => {
    expect(lay.frames.filter((f) => /^9:c\d+$/.test(f.name)).length).toBe(comboCount(cut.n));
    expect(frame('9:0')).toEqual({ ...frame(`9:c${comboIndex([0, 0])}`), name: '9:0' });
    const r = frame('9:r');
    expect(r.w).toBe(W + 2);
    expect(r.h).toBe(H);
  });
  test('no two frames overlap and all lie in the sheet', () => {
    const f = lay.frames.filter((x) => /:c\d+$/.test(x.name));
    for (const a of f) {
      expect(a.x + a.w).toBeLessThanOrEqual(wide);
      expect(a.y + a.h).toBeLessThanOrEqual(lay.high);
    }
    for (let i = 0; i < f.length; i++)
      for (let j = i + 1; j < f.length; j++) {
        const p = f[i]!;
        const q = f[j]!;
        expect(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y).toBe(true);
      }
  });
  test('the rest frame is the source pixel for pixel', () => {
    const f = frame('9:0');
    for (let r = 0; r < H; r++)
      for (let x = 0; x < W; x++) for (let k = 0; k < 4; k++) {
        expect(outC[((f.y + r) * wide + f.x + 1 + x) * 4 + k]).toBe(c[(r * W + x) * 4 + k]);
        expect(outN[((f.y + r) * wide + f.x + 1 + x) * 4 + k]).toBe(n[(r * W + x) * 4 + k]);
      }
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
  test('a shadow frame wider than the lean keeps its own cell: no overlap with another frame, none outside the sheet', () => {
    const W = 44;
    const H = 30;
    const { c, n } = bush(W, H);
    const b = { i: 3, w: W, h: H, pad: 2, colour: c, normal: n, masks: clumpMasks(cutClumps(c, W, H, 2), W, H) };
    const wide = 300;
    const lay = layoutClumps([b, { ...b, i: 4 }], wide);
    for (const f of lay.frames) {
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x + f.w).toBeLessThanOrEqual(wide);
    }
    const cells = lay.frames.filter((f) => /:c\d+$/.test(f.name));
    const rest = lay.frames.filter((f) => /:r$/.test(f.name));
    for (const r of rest) for (const q of cells) {
      const own = q.name.split(':')[0] === r.name.split(':')[0] && q.x <= r.x + 1 && q.x + q.w >= r.x + r.w - 1 && q.y === r.y;
      if (own) continue;
      expect(r.x + r.w <= q.x || q.x + q.w <= r.x || r.y + r.h <= q.y || q.y + q.h <= r.y, `${r.name} over ${q.name}`).toBe(true);
    }
  });
});
