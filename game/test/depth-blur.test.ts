import { describe, expect, test } from 'vitest';

import { DEPTH_BAND, DEPTH_BLUR_GLSL, DEPTH_CLASS, DEPTH_EDGE_PX, depthMix, depthPx, depthShare, depthTint, touchesBand } from '../src/depth-blur.js';

/** The foot blur's numbers (public #1030, the owner's depth ruling): the curve, the pieces' flat colour, and the way a sample of the side buffer becomes a radius. */
describe('the curve', () => {
  test('2.5 px at the top edge of a 1080 frame, none from the band down, falling the whole way', () => {
    expect(depthPx(0, 1080)).toBeCloseTo(DEPTH_EDGE_PX, 9);
    expect(depthPx(DEPTH_BAND, 1080)).toBe(0);
    expect(depthPx(0.6, 1080)).toBe(0);
    let last = Infinity;
    for (let i = 0; i < 100; i++) {
      const v = depthShare((i / 100) * DEPTH_BAND);
      expect(v).toBeLessThan(last);
      last = v;
    }
  });
  test('the radius follows the screen height', () => {
    expect(depthPx(0, 2160)).toBeCloseTo(5, 9);
    expect(depthPx(0, 540)).toBeCloseTo(1.25, 9);
  });
});

describe('the pieces', () => {
  test('a foot below the band is R 0 (sharp), a foot at the top is R 255, the class goes in G and B stays 0', () => {
    expect(depthTint(0.5) >> 16).toBe(0);
    expect(depthTint(DEPTH_BAND)).toBe(0);
    expect(depthTint(0) >> 16).toBe(255);
    expect(depthTint(0.1, DEPTH_CLASS.glass) >> 8 & 255).toBe(DEPTH_CLASS.glass);
    expect(depthTint(0.1, DEPTH_CLASS.glass) & 255).toBe(0);
  });
  test('a piece is one amount from its foot: the same tint wherever its pixels are, higher feet are softer', () => {
    expect(depthTint(0.05) >> 16).toBeGreaterThan(depthTint(0.2) >> 16);
    expect(depthTint(0.2) >> 16).toBeGreaterThan(depthTint(0.35) >> 16);
  });
  test('a box reaches the band when its bottom is on the screen and its top above the band edge', () => {
    expect(touchesBand(0.5, 0.9)).toBe(false);
    expect(touchesBand(0.3, 0.9)).toBe(true);
    expect(touchesBand(-0.2, -0.01)).toBe(false);
  });
});

describe('a sample of the buffer', () => {
  test('no piece there (A 0) is the ground rule; a full piece (A 1) is its own amount, however the ground reads', () => {
    expect(depthMix(0, 0, 2, 1080)).toBeCloseTo(2, 9);
    expect(depthMix(0.4, 1, 2, 1080)).toBeCloseTo(0.4 * DEPTH_EDGE_PX, 9);
    expect(depthMix(0, 1, 2, 1080)).toBe(0);
  });
  test('a rim is a mix: half covered, half the ground rule and half the piece', () => {
    expect(depthMix(0.2, 0.5, 2, 1080)).toBeCloseTo(1 + 0.2 * DEPTH_EDGE_PX, 9);
  });
});

describe('the shader text', () => {
  test('names the buffer and the strength, and reads the frame only through its own samples', () => {
    for (const u of ['uDepth', 'uDepthOn', 'depthBlurSample', 'uMainSampler']) expect(DEPTH_BLUR_GLSL).toContain(u);
    expect(DEPTH_BLUR_GLSL).toContain(String(DEPTH_BAND.toFixed(2)));
  });
});
