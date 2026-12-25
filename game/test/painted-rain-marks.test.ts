/**
 * The marks of the painted page's rain (track public #1641): each answers its ground, sits on the ground's ellipse, grows or is thrown up by its drop's size, and no two kinds are alike. The frames are
 * shapes, drawn smooth at the screen's pixels (DECISIONS 2026-12-12: rings and splashes are a medium), so the checks are on the shapes and the rules, and painted-rain.test.ts on what is drawn.
 */
import { describe, expect, test } from 'vitest';
import { LANDINGS } from '../src/rain';
import { SQUASH } from '../src/ring';
import { FLICK_SHARES, GROUND_SQUASH, MARK_FRAMES, RING_MAX, RIPPLE_REACH, markAlpha, markFade, markFrame, markScale, rippleRadius, type MarkFrame } from '../src/painted-rain-marks';

const K = (name: string): number => LANDINGS.indexOf(name as never);
const RIPPLE = K('ripple');
const RING = K('ring');
const DIMPLE = K('dimple');
const DROP = K('drop');

const frameAt = (kind: number, size: number, variant: number, u: number): MarkFrame => MARK_FRAMES[markFrame(kind, size, variant, u)]!;

describe('the frames', () => {
  test('a ring lies on the ground\'s ellipse: the sheet draws its height as the game\'s squash of its width (ring.ts SQUASH, 0.5), not round', () => {
    expect(SQUASH).toBe(0.5);
    expect(GROUND_SQUASH).toBe(SQUASH);
  });

  test('every frame is a known shape with sane numbers', () => {
    expect(MARK_FRAMES.length).toBeGreaterThan(20);
    for (const { shape } of MARK_FRAMES) {
      if (shape.t === 'ring') {
        expect(shape.r).toBeGreaterThanOrEqual(1);
        expect(shape.r).toBeLessThanOrEqual(RING_MAX);
        expect(shape.inner).toBeLessThan(shape.r);
      } else if (shape.t === 'spray') {
        expect(shape.n).toBeGreaterThanOrEqual(5);
        expect(shape.r).toBeLessThan(5);
      } else if (shape.t === 'damp') expect(shape.r).toBeLessThanOrEqual(3.2 + 1e-9);
      else expect(shape.n).toBeLessThanOrEqual(3);
    }
  });
});

describe('water: a ring that grows with the drop\'s size', () => {
  test('it grows from 1 to its reach (3, 4 or 5 art px by size) evenly over its life, never shrinks, and the larger drop reaches further', () => {
    for (const size of [0, 1, 2]) {
      let last = 0;
      for (let i = 0; i <= 100; i++) {
        const r = rippleRadius(size, i / 100);
        expect(r).toBeGreaterThanOrEqual(last);
        last = r;
      }
      expect(rippleRadius(size, 0)).toBe(1);
      expect(rippleRadius(size, 1)).toBe(RIPPLE_REACH[size]);
      // continuous, not in whole art px: between two frames' times the radius is between whole numbers
      expect(Number.isInteger(rippleRadius(size, 0.37))).toBe(false);
    }
    expect(RIPPLE_REACH[2]).toBeGreaterThan(RIPPLE_REACH[0]);
  });

  test('the frame drawn is the nearest to the radius and is stretched to it by under a quarter art px\'s share', () => {
    for (const size of [0, 1, 2])
      for (let i = 0; i <= 100; i++) {
        const u = i / 100;
        const f = frameAt(RIPPLE, size, 0, u).shape;
        expect(f.t).toBe('ring');
        if (f.t !== 'ring') continue;
        expect(Math.abs(rippleRadius(size, u) - f.r)).toBeLessThanOrEqual(0.25 + 1e-9);
        expect(markScale(RIPPLE, size, u) * f.r).toBeCloseTo(rippleRadius(size, u), 9);
      }
  });

  test('the largest drops add an inner ring after a third of the life, the small ones never do', () => {
    const inner = (size: number, u: number): number => {
      const s = frameAt(RIPPLE, size, 0, u).shape;
      return s.t === 'ring' ? s.inner : -1;
    };
    expect(inner(2, 0.9)).toBeGreaterThan(0);
    expect(inner(2, 0.1)).toBe(0);
    for (let i = 0; i < 100; i++) {
      expect(inner(0, i / 100)).toBe(0);
      expect(inner(1, i / 100)).toBe(0);
    }
  });
});

describe('stone: a spray and then a damp spot, no rings', () => {
  test('the first 0.45 of the life is a spray, then a damp spot; never a ring', () => {
    for (const size of [0, 1, 2])
      for (const variant of [0, 1]) {
        expect(frameAt(RING, size, variant, 0).shape.t).toBe('spray');
        expect(frameAt(RING, size, variant, FLICK_SHARES[0] + 0.01).shape.t).toBe('spray');
        expect(frameAt(RING, size, variant, FLICK_SHARES[1] + 0.01).shape.t).toBe('damp');
      }
  });

  test('the spray has two variants, differing in layout, and grows with the size class and with its age', () => {
    expect(markFrame(RING, 1, 0, 0)).not.toBe(markFrame(RING, 1, 1, 0));
    const a = frameAt(RING, 1, 0, 0).shape;
    const b = frameAt(RING, 1, 1, 0).shape;
    expect(a.t === 'spray' && b.t === 'spray' && a.seed !== b.seed).toBe(true);
    const reach = (size: number): number => {
      const s = frameAt(RING, size, 0, 0).shape;
      return s.t === 'spray' ? s.r : 0;
    };
    expect(reach(0)).toBeLessThan(reach(2));
    expect(markScale(RING, 1, 0)).toBeLessThan(markScale(RING, 1, FLICK_SHARES[0]));
    expect(markScale(RING, 1, FLICK_SHARES[0])).toBeCloseTo(1);
    expect(markAlpha(RING, 0.4)).toBeLessThan(markAlpha(RING, 0.05));
  });
});

describe('earth and grass', () => {
  test('earth takes a soft damp spot of 1 to 3 art px; grass one to three pale specks', () => {
    for (const size of [0, 1, 2]) {
      const damp = frameAt(DIMPLE, size, 0, 0.5).shape;
      expect(damp.t).toBe('damp');
      const leaf = frameAt(DROP, size, 0, 0.5).shape;
      expect(leaf.t === 'leaf' && leaf.n).toBe(size + 1);
    }
  });

  test('every (kind, size, variant, age) names a frame of the atlas, and a mark fades from full to a fifth', () => {
    for (const kind of [RIPPLE, RING, DIMPLE, DROP])
      for (const size of [0, 1, 2])
        for (const variant of [0, 1])
          for (let i = 0; i <= 20; i++) {
            const f = markFrame(kind, size, variant, i / 20);
            expect(Number.isInteger(f)).toBe(true);
            expect(f).toBeGreaterThanOrEqual(0);
            expect(f).toBeLessThan(MARK_FRAMES.length);
          }
    expect(markFade(0)).toBe(1);
    expect(markFade(1)).toBeCloseTo(0.2);
  });
});
