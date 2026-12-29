import { describe, expect, it } from 'vitest';
import { realGrassIn, realHeight, realDensity, realPose } from '../src/real-grass';
import { CHUNK, setRealGrass, shapes } from '../src/painted-threads-core';
import { realChunk } from '../src/painted-grass-edge';
import { paintedQuery } from '../src/trial';

describe('real meadow', () => {
  it('selects the real meadow only with its explicit switch', () => {
    for (const search of ['', '?grass', '?grass=1', '?grass=REAL', '?deepgrass=all']) {
      expect(realGrassIn(search)).toBe(false);
    }
    expect(realGrassIn(paintedQuery('?grass=real'))).toBe(true);
  });

  it('keeps the approved height and density limits', () => {
    expect(realHeight(1, 40)).toBe(3.2);
    expect(realHeight(18, 40)).toBe(13.5);
    expect(realDensity(3)).toBeCloseTo(0.8);
    expect(realDensity(13.5)).toBe(0.34);
  });

  it('keeps roots off the path and recovers their height over 20 art pixels', () => {
    expect(realHeight(10, 0)).toBe(0);
    expect(realHeight(10, 1)).toBeCloseTo(5.2);
    expect(realHeight(10, 11)).toBeCloseTo(7.6);
    expect(realHeight(10, 21)).toBe(10);
  });

  it('keeps every tuft root off the path and plants', () => {
    const { w, h } = CHUNK;
    const patch = { x: 0, y: 0, w, h, data: new Uint8ClampedArray(w * h * 4) };
    const mask = (x: number): number => (255 << 16) | ((x < 24 ? 0 : x < 48 ? 1 : 21) << 8) | 160;
    setRealGrass(true);
    try {
      const threads = realChunk(0, 0, patch, mask, (x) => (x >= 42 && x < 48) || x === 60);
      let blades = 0;
      for (const t of threads) {
        const roots = shapes().list[t.shape]!.real!.roots;
        blades += roots.length;
        expect(roots.length).toBeLessThanOrEqual(4);
        for (const dx of roots) {
          expect(t.x + dx).toBeGreaterThanOrEqual(24);
          expect(t.x + dx >= 42 && t.x + dx < 48).toBe(false);
          expect(t.x + dx).not.toBe(60);
        }
        expect(t.h).toBeGreaterThanOrEqual(3);
        expect(t.h).toBeLessThanOrEqual(t.x < 48 ? 7 : 15);
      }
      expect(blades).toBeGreaterThan(threads.length);
    } finally {
      setRealGrass(false);
    }
  });

  it('projects a bent blade with constant length in two dimensions', () => {
    const { x, y, high } = realPose(13, 0.6, 0.8);
    expect(Math.hypot(x, y, (high + y * 0.5) / 0.87)).toBeCloseTo(13 / 0.87);
    expect(high).toBeLessThan(realPose(13, 0.6, -0.8).high);
    expect(realPose(13, 0, 0).high).toBeCloseTo(13);
  });
});
