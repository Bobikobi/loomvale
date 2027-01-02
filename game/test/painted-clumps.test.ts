import { describe, expect, test } from 'vitest';

import { bushHold, CLUMP_LEAN, clumpCountOf, clumpLeanNow, clumpRippleNow, CLUMP_RIPPLE, CROWN, crownHold, crownSized, cutClumps, isLeafy, rippleWeight, shiftWeight } from '../src/painted-clumps.js';
import { WindField } from '../src/wind-field';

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

describe("a small oak's trunk stands", () => {
  /** a round crown over a trunk, `trunk` of the height; `top` paints the crown's upper third instead of leaves */
  const tree = (w: number, h: number, trunk: number, top?: readonly number[]): Uint8ClampedArray => {
    const c = new Uint8ClampedArray(w * h * 4);
    const crown = Math.round(h * (1 - trunk));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const leaf = ((x - w / 2) / (w / 2)) ** 2 + ((y - crown / 2) / (crown / 2)) ** 2 < 1;
      if (leaf) c.set(top && y < h / 3 ? [...top, 255] : [70, 140, 40, 255], (y * w + x) * 4);
      else if (y >= crown * 0.8 && Math.abs(x - w / 2) < w * 0.08) c.set([110, 70, 30, 255], (y * w + x) * 4);
    }
    return c;
  };
  test('a longer trunk holds more, never under a quarter of the height', () => {
    const short = crownHold(tree(70, 80, 0.1), 70, 80)!;
    const long = crownHold(tree(70, 80, 0.35), 70, 80)!;
    expect(short).toBe(CROWN.hold);
    expect(long).toBeGreaterThan(0.33);
    expect(long).toBeLessThanOrEqual(CROWN.bare);
  });
  test('a bush holds its bare trunk, or the bottom 8% if leafy to the ground', () => {
    const trunk = tree(70, 80, 0.35);
    const hold = bushHold(trunk, 70, 80);
    expect(hold).toBe(crownHold(trunk, 70, 80));
    expect(hold).toBeGreaterThanOrEqual(0.35);
    expect(bushHold(tree(70, 80, 0), 70, 80)).toBe(0.08);
  });
  test('a stump, a thing among the leaves, a tree too small or too large keep their baked lean', () => {
    const brown = tree(70, 80, 0.3).map((v, p) => (p % 4 === 3 ? v : [110, 70, 30][p % 4]!));
    expect(crownHold(new Uint8ClampedArray(brown), 70, 80)).toBeUndefined();
    expect(crownHold(tree(70, 80, 0.2, [130, 90, 60]), 70, 80)).toBeUndefined();
    expect(crownHold(tree(30, 30, 0.2), 30, 30)).toBeUndefined();
    expect(crownHold(tree(100, 130, 0.2), 100, 130)).toBeUndefined();
    expect(crownHold(new Uint8ClampedArray(70 * 80 * 4), 70, 80)).toBeUndefined();
    // the size alone turns these away, before a pixel is read
    expect([[30, 30], [100, 130], [130, 100], [20, 80]].map(([w, h]) => crownSized(w!, h!))).toEqual([false, false, false, false]);
    expect([crownSized(70, 80), crownSized(CROWN.to, CROWN.to), crownSized(70, CROWN.from)]).toEqual([true, true, true]);
  });
});

describe('the sway', () => {
  const wind = new WindField();
  const sample = (t: number) => wind.set(t, { strength: 1, direction: .3, gustiness: .5 }, 0, 0);

  test('clumps at the same place share the sideways gust, across identities', () => {
    for (let t = 0; t < 20; t += .1) {
      sample(t);
      const a = clumpLeanNow(0, 0, 2400, 970, t, wind);
      const b = clumpLeanNow(1, 3, 2400, 970, t, wind);
      expect(Math.abs(a - b)).toBeLessThanOrEqual(2 * .22 * CLUMP_LEAN);
    }
  });
  test('the lean is continuous, inside the widest lean, and moves by a fraction of a pixel a frame at 60 Hz', () => {
    let worst = 0;
    let top = 0;
    for (let i = 0; i < 20; i++) {
      sample(0);
      let prev = clumpLeanNow(i, 0, 700 + i * 31, 300, 0, wind);
      for (let t = 1 / 60; t < 120; t += 1 / 60) {
        sample(t);
        const k = clumpLeanNow(i, 0, 700 + i * 31, 300, t, wind);
        worst = Math.max(worst, Math.abs(k - prev));
        top = Math.max(top, Math.abs(k));
        prev = k;
      }
    }
    expect(top).toBeLessThanOrEqual(CLUMP_LEAN);
    expect(top).toBeGreaterThan(0.5 * CLUMP_LEAN);
    // a baked lean moved by a whole art pixel (3 screen px) at a change; the mesh by under a third of a screen pixel a frame
    expect(worst).toBeLessThan(0.34);
  });
  test('a row\'s share of a lean is 0 at the foot and in the held share, and 1 at the top', () => {
    expect(shiftWeight(29, 2, 29)).toBe(0);
    expect(shiftWeight(2, 2, 29)).toBeCloseTo(1, 6);
    for (let r = 2; r < 29; r++) expect(shiftWeight(r, 2, 29)).toBeGreaterThanOrEqual(shiftWeight(r + 1, 2, 29));
  });
  test('a crown moves below its middle too, and no third of it slides as one block', () => {
    const ART_PX = 3; // screen px to an art px
    const read = (h: number, by: (r: number) => number) => {
      const px = Array.from({ length: h }, (_, r) => Math.round(by(r) * ART_PX));
      let run = 0;
      let longest = 0;
      for (let r = 0; r < h; r++) {
        run = r > 0 && px[r] === px[r - 1] ? run + 1 : 1;
        if (px[r]) longest = Math.max(longest, run);
      }
      return { moving: px.filter((v) => v !== 0).length / h, block: longest / h };
    };
    for (const h of [30, 47, 90]) for (const q of [-CLUMP_RIPPLE, 0, CLUMP_RIPPLE]) {
      const now = read(h, (r) => CLUMP_LEAN * shiftWeight(r, 0, h - 1) + q * rippleWeight(r, 0, h - 1));
      expect(now.moving, `${h} px`).toBeGreaterThan(0.7);
      expect(now.block, `${h} px`).toBeLessThan(0.33);
    }
    // the bad case it replaces: one art px at the most, a third of the height held, the power of 1.3
    const was = read(47, (r) => Math.max(0, ((46 - r) / 46 - 0.32) / 0.68) ** 1.3);
    expect(was.moving).toBeLessThan(0.55);
  });
  test('the ripple is none in a calm and never past its width', () => {
    clumpLeanNow(5, 1, 900, 400, 1, new WindField());
    expect(Math.abs(clumpRippleNow(5, 1, 1))).toBe(0);
    for (let t = 0; t < 30; t += 0.2) {
      sample(t);
      clumpLeanNow(5, 1, 900, 400, t, wind);
      expect(Math.abs(clumpRippleNow(5, 1, t))).toBeLessThanOrEqual(CLUMP_RIPPLE);
    }
  });
  test('in a calm every clump stands at rest', () => {
    for (let t = 0; t < 60; t += 0.37) expect(clumpLeanNow(5, 1, 900, 400, t, new WindField())).toBe(0);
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
