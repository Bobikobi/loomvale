/**
 * The marks of the painted page's rain (track public #1641): each answers its ground, sits on the ground's ellipse, grows or is thrown up by its drop's size, and no two kinds are alike.
 */
import { describe, expect, test } from 'vitest';
import { LANDINGS } from '../src/rain';
import { SQUASH } from '../src/ring';
import { FLICK_SHARES, MARK_FRAMES, RIPPLE_REACH, ellipseOutline, markFade, markFrame, rippleRadius, type MarkFrame } from '../src/painted-rain-marks';

const K = (name: string): number => LANDINGS.indexOf(name as never);
const RIPPLE = K('ripple');
const RING = K('ring');
const DIMPLE = K('dimple');
const DROP = K('drop');
const INK = { ring: 0xa4cdec, crown: 0xc4ecf8, dark: 0x1b1a2e };

const frameAt = (kind: number, size: number, variant: number, u: number): MarkFrame => MARK_FRAMES[markFrame(kind, size, variant, u)]!;
const pixelsOf = (f: MarkFrame, rgb: number): number => f.px.filter((p) => p.rgb === rgb).length;

describe('the frames', () => {
  test('every frame is odd in width and height, so its middle pixel stands on the landing point, and every pixel is inside it', () => {
    expect(MARK_FRAMES.length).toBeGreaterThan(20);
    for (const f of MARK_FRAMES) {
      expect(f.w % 2).toBe(1);
      expect(f.h % 2).toBe(1);
      expect(f.px.length).toBeGreaterThan(0);
      for (const p of f.px) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThan(f.w);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThan(f.h);
        expect(p.a).toBeGreaterThan(0);
        expect(p.a).toBeLessThanOrEqual(1);
      }
    }
  });

  test('a ring on water lies on the ground\'s ellipse: its height is the game\'s squash of its width (ring.ts SQUASH, 0.5), not round', () => {
    expect(SQUASH).toBe(0.5);
    for (const rx of [2, 3, 4, 5]) {
      const ring = ellipseOutline(rx, 'ring');
      const w = Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0])) + 1;
      const h = Math.max(...ring.map((p) => p[1])) - Math.min(...ring.map((p) => p[1])) + 1;
      expect(w).toBe(2 * rx + 1);
      // the half-height is the squash of the half-width rounded to a whole art px (ground-circle.ts ryOf)
      expect((h - 1) / 2 / rx).toBeGreaterThan(0.33);
      expect((h - 1) / 2 / rx).toBeLessThanOrEqual(0.67);
      expect(h).toBeLessThan(w);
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
    }
    expect(RIPPLE_REACH[2]).toBeGreaterThan(RIPPLE_REACH[0]);
    const w = (size: number, u: number): number => frameAt(RIPPLE, size, 0, u).w;
    expect(w(0, 0.99)).toBeLessThan(w(2, 0.99));
    expect(w(0, 0)).toBeLessThan(w(0, 0.99));
  });

  test('the largest drops add an inner ring after a third of the life, the small ones never do', () => {
    const rings = (f: MarkFrame): number => pixelsOf(f, INK.ring);
    expect(frameAt(RIPPLE, 2, 0, 0.9).px.some((p) => p.a < 0.5)).toBe(true);
    expect(frameAt(RIPPLE, 2, 0, 0.1).px.some((p) => p.a < 0.5)).toBe(false);
    for (let i = 0; i < 100; i++) expect(frameAt(RIPPLE, 0, 0, i / 100).px.some((p) => p.a < 0.5)).toBe(false);
    expect(rings(frameAt(RIPPLE, 2, 0, 0.9))).toBeGreaterThan(rings(frameAt(RIPPLE, 2, 0, 0.1)) * 0.9);
  });
});

describe('stone: a flick and then a damp spot, no rings', () => {
  test('the first frames carry the pale crown (the flick, over by 0.45 of its life) and then none: a dark spot', () => {
    for (const size of [0, 1, 2]) {
      for (const variant of [0, 1]) {
        expect(pixelsOf(frameAt(RING, size, variant, 0), INK.crown)).toBeGreaterThan(0);
        expect(pixelsOf(frameAt(RING, size, variant, FLICK_SHARES[0] + 0.01), INK.crown)).toBeGreaterThan(0);
        const spot = frameAt(RING, size, variant, FLICK_SHARES[1] + 0.01);
        expect(pixelsOf(spot, INK.crown)).toBe(0);
        expect(pixelsOf(spot, INK.ring)).toBe(0);
        expect(spot.px.every((p) => p.rgb === INK.dark)).toBe(true);
      }
    }
  });

  test('the crown has two pixel variants and grows with the size class: 1 to 3 art px out', () => {
    expect(markFrame(RING, 1, 0, 0)).not.toBe(markFrame(RING, 1, 1, 0));
    const reach = (size: number): number => frameAt(RING, size, 0, FLICK_SHARES[0] + 0.01).w;
    expect(reach(0)).toBeLessThan(reach(2));
    expect(frameAt(RING, 0, 0, 0).w).toBeLessThanOrEqual(5);
    expect(frameAt(RING, 2, 0, FLICK_SHARES[0] + 0.01).w).toBeLessThanOrEqual(11);
  });
});

describe('earth and grass', () => {
  test('earth takes a soft damp spot of 1 to 3 art px with no outline and no pale crown; grass a flick of 1 to 3 pale pixels', () => {
    for (const size of [0, 1, 2]) {
      const damp = frameAt(DIMPLE, size, 0, 0.5);
      expect(damp.px.every((p) => p.rgb === INK.dark && p.a <= 0.3)).toBe(true);
      expect(damp.w).toBe(2 * (size + 1) + 1);
      const leaf = frameAt(DROP, size, 0, 0.5);
      expect(leaf.px.length).toBe(size === 0 ? 1 : size === 1 ? 2 : 3);
      expect(leaf.w).toBeLessThanOrEqual(3);
      expect(leaf.h).toBeLessThanOrEqual(3);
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
