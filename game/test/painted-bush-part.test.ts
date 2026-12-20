import { describe, expect, test } from 'vitest';

import { ENTERABLE, MAX_PUSH, PART_EASE_MS, easePush, ease, enterable, partTarget } from '../src/painted-bush-part.js';

/** Issue #1310, step 5: a leafy bush parts for her. The rule is pure; the picture at rest is today's. */
const clump = { cx: 50, half: 6 };
const figHalf = 3;

describe('a clump parts away from her', () => {
  test('zero when she is out of reach, on both sides', () => {
    expect(partTarget(clump, 50 - 9.01, figHalf)).toBe(0);
    expect(partTarget(clump, 50 + 9.01, figHalf)).toBe(0);
    expect(partTarget(clump, -1000, figHalf)).toBe(0);
  });

  test('it goes away from her: she is left of the clump, it goes right, and the other way round', () => {
    expect(partTarget(clump, 46, figHalf)).toBeGreaterThan(0);
    expect(partTarget(clump, 54, figHalf)).toBeLessThan(0);
  });

  test('it is antisymmetric and bounded by MAX_PUSH', () => {
    for (let d = 0; d <= 9; d += 0.25) {
      const a = partTarget(clump, 50 - d, figHalf);
      const b = partTarget(clump, 50 + d, figHalf);
      expect(a).toBeCloseTo(-b, 12);
      expect(Math.abs(a)).toBeLessThanOrEqual(MAX_PUSH);
    }
  });

  test('exactly on the middle the push is 0, and it is continuous over the whole reach (no jump larger than a small step)', () => {
    expect(partTarget(clump, 50, figHalf)).toBe(0);
    let last = partTarget(clump, 41, figHalf);
    for (let x = 41; x <= 59; x += 0.01) {
      const v = partTarget(clump, x, figHalf);
      expect(Math.abs(v - last)).toBeLessThan(0.02);
      last = v;
    }
  });

  test('walking in from the left, the push rises monotonically to its largest and then falls to 0 at the middle', () => {
    const vals: number[] = [];
    for (let x = 41; x <= 50; x += 0.05) vals.push(partTarget(clump, x, figHalf));
    const peak = vals.indexOf(Math.max(...vals));
    for (let i = 1; i <= peak; i++) expect(vals[i]!).toBeGreaterThanOrEqual(vals[i - 1]!);
    for (let i = peak + 1; i < vals.length; i++) expect(vals[i]!).toBeLessThanOrEqual(vals[i - 1]!);
    expect(Math.max(...vals)).toBeGreaterThan(MAX_PUSH * 0.8);
  });
});

describe('the ease never jumps', () => {
  test('ease is 0 at 0, 1 at 1, and flat at both ends', () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.001)).toBeLessThan(0.00001);
    expect(ease(-3)).toBe(0);
    expect(ease(4)).toBe(1);
  });

  test('one ease step covers the share dt allows, never past the target, and settles to exactly 0', () => {
    const one = easePush(0, 0.75, PART_EASE_MS);
    expect(one).toBeCloseTo(0.75 * (1 - Math.exp(-1)), 12);
    let v = 0.75;
    for (let i = 0; i < 400; i++) v = easePush(v, 0, 16);
    expect(v).toBe(0);
    expect(easePush(0.3, 0.3, 16)).toBeCloseTo(0.3, 12);
    expect(easePush(0.2, 0.75, 0)).toBe(0.2);
  });

  test('a frame of 16 ms never moves the push by more than a quarter of a world px (even when the target flips sides)', () => {
    let v = 0;
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const n = easePush(v, i < 100 ? MAX_PUSH : -MAX_PUSH, 16);
      worst = Math.max(worst, Math.abs(n - v));
      v = n;
    }
    expect(worst).toBeLessThan(0.2);
  });
});

describe('only a bush she can walk into parts', () => {
  test('size and the blocker list decide', () => {
    expect(enterable(ENTERABLE.w, ENTERABLE.h, false)).toBe(true);
    expect(enterable(ENTERABLE.w - 1, ENTERABLE.h, false)).toBe(false);
    expect(enterable(ENTERABLE.w, ENTERABLE.h - 1, false)).toBe(false);
    expect(enterable(60, 60, true)).toBe(false);
  });
});
