import { describe, expect, test } from 'vitest';

import { CLOUD_ALPHA } from '../src/sky.js';
import { EDGE_BLUR, LIFT, OVERCAST, cloudDepth, edgeBlur, isOvercast, sunStrength } from '../src/painted-sun.js';

describe('one sun strength per moment', () => {
  test('a clear sky with no cloud is the whole sun, and an overcast one leaves the floor', () => {
    expect(sunStrength(1, 0)).toBe(1);
    expect(sunStrength(OVERCAST, 0)).toBe(OVERCAST);
    expect(OVERCAST).toBeGreaterThan(0);
    expect(OVERCAST).toBeLessThan(0.3);
  });

  test('under the middle of a cloud the sun is where an overcast sky leaves it: one floor for both', () => {
    expect(sunStrength(1, 1)).toBeCloseTo(OVERCAST, 12);
    expect(1 - LIFT).toBeCloseTo(OVERCAST, 12);
  });

  test('it falls as the cloud thickens, and a cloud never lifts it above the weather', () => {
    let last = 2;
    for (let c = 0; c <= 1.0001; c += 0.05) {
      const s = sunStrength(1, c);
      expect(s).toBeLessThanOrEqual(last + 1e-12);
      expect(s).toBeLessThanOrEqual(1);
      expect(s).toBeGreaterThanOrEqual(OVERCAST - 1e-12);
      last = s;
    }
    // a value off the range is held to it
    expect(sunStrength(1, -3)).toBe(1);
    expect(sunStrength(1, 7)).toBeCloseTo(OVERCAST, 12);
  });

  test('a cloud\'s depth is its alpha against the baked ink, scaled by the sun\'s cloud strength of the hour', () => {
    expect(cloudDepth(0, 1)).toBe(0);
    expect(cloudDepth(CLOUD_ALPHA, 1)).toBe(1);
    expect(cloudDepth(CLOUD_ALPHA / 2, 1)).toBeCloseTo(0.5, 12);
    expect(cloudDepth(CLOUD_ALPHA, 0.5)).toBeCloseTo(0.5, 12);
    // by night no cloud shade lies, so no depth
    expect(cloudDepth(CLOUD_ALPHA, 0)).toBe(0);
    expect(cloudDepth(CLOUD_ALPHA * 3, 1)).toBe(1);
  });

  test('the shadow\'s edge is softer under an overcast sky', () => {
    expect(edgeBlur(1)).toBe(EDGE_BLUR.clear);
    expect(edgeBlur(OVERCAST)).toBe(EDGE_BLUR.overcast);
    expect(EDGE_BLUR.overcast).toBeGreaterThan(EDGE_BLUR.clear * 2);
  });
});

test('what takes a yes or a no reads the sun as behind the weather at the floor, and as out when it is whole', () => {
  expect(isOvercast(OVERCAST)).toBe(true);
  expect(isOvercast(1)).toBe(false);
});
