import { describe, expect, test } from 'vitest';

import { baseEdgeRgb, edgeTints, edgeTintsFromHour, nightEdge, packTint, sunDirection } from '../src/painted-sun-edge.js';

/** Unpack a tint number into [r, g, b]. */
const unpack = (t: number): [number, number, number] => [(t >> 16) & 0xff, (t >> 8) & 0xff, t & 0xff];
const luma = (rgb: readonly [number, number, number]): number => (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;

// ---------------------------------------------------------------- helpers
describe('sunDirection', () => {
  test('is the hour\'s L3 as a unit vector: the 13:00 row of the undead table points up and to the left', () => {
    const [dx, dy] = sunDirection({ L3: [-0.5, -0.3, 0.75] });
    expect(dx).toBeLessThan(0);
    expect(dy).toBeLessThan(0);
    expect(Math.hypot(dx, dy)).toBeCloseTo(1, 6);
  });

  test('the 17:30 row points left, a little down', () => {
    const [dx, dy] = sunDirection({ L3: [-0.9975, 0.071, 0.4] });
    expect(dx).toBeLessThan(-0.99);
    expect(dy).toBeGreaterThan(0);
  });

  test('a sun with no bearing gives [0, 0]', () => {
    expect(sunDirection({ L3: [0, 0, 1] })).toEqual([0, 0]);
  });
});

describe('baseEdgeRgb', () => {
  test('a dark ground gets a lifted rim', () => {
    const rgb = baseEdgeRgb([30, 20, 15]);
    expect(rgb[0]).toBeGreaterThan(30);
    expect(rgb[1]).toBeGreaterThan(20);
    expect(rgb[2]).toBeGreaterThan(15);
  });

  test('a light ground gets a dark line', () => {
    const rgb = baseEdgeRgb([200, 190, 170]);
    expect(rgb[0]).toBeLessThan(200);
    expect(rgb[1]).toBeLessThan(190);
    expect(rgb[2]).toBeLessThan(170);
  });
});

// ---------------------------------------------------------------- main rules
describe('the sun-side edge', () => {
  // A noon-ish hour: sun up, shear pointing the shadow down
  const hour = { L3: [-0.6, -0.5, 0.7] as [number, number, number], sun: [0.95, 0.85, 0.65] as [number, number, number] };
  const darkGround: [number, number, number] = [40, 35, 25];

  test('on a dark ground, the sun side is lighter (higher luma) than the base rim', () => {
    const dir = sunDirection(hour);
    const tints = edgeTints(dir, [hour.sun[0] * 255, hour.sun[1] * 255, hour.sun[2] * 255], darkGround);
    const base = baseEdgeRgb(darkGround);
    const baseLuma = luma(base);

    let bestDot = -Infinity;
    let bestIdx = 0;
    const offsets = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]] as const;
    for (let i = 0; i < 8; i++) {
      const [ox, oy] = offsets[i]!;
      const len = Math.hypot(ox, oy);
      const dot = (ox * dir[0] + oy * dir[1]) / len;
      if (dot > bestDot) { bestDot = dot; bestIdx = i; }
    }

    const sunSideRgb = unpack(tints[bestIdx]!);
    const sunSideLuma = luma(sunSideRgb);
    expect(sunSideLuma).toBeGreaterThan(baseLuma);
  });

  test('on a dark ground, the sun-side tint is shifted toward the sun colour', () => {
    const dir = sunDirection(hour);
    const sunColour: [number, number, number] = [hour.sun[0] * 255, hour.sun[1] * 255, hour.sun[2] * 255];
    const tints = edgeTints(dir, sunColour, darkGround);
    const base = baseEdgeRgb(darkGround);

    // Find the most sun-facing copy
    const offsets = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]] as const;
    let bestDot = -Infinity, bestIdx = 0;
    for (let i = 0; i < 8; i++) {
      const [ox, oy] = offsets[i]!;
      const dot = (ox * dir[0] + oy * dir[1]) / Math.hypot(ox, oy);
      if (dot > bestDot) { bestDot = dot; bestIdx = i; }
    }

    const sunRgb = unpack(tints[bestIdx]!);
    // The sun-side tint is closer to the sun colour than the base is (in at least one channel ratio)
    // Compare the ratio of red to blue: the sun is warm (high red, low blue), so the sun side should have a higher r/b ratio
    const baseRatio = base[0] / (base[2] + 1);
    const sunRatio = sunRgb[0] / (sunRgb[2] + 1);
    const sunColourRatio = sunColour[0] / (sunColour[2] + 1);
    // The sun side's ratio should be between the base's and the sun colour's
    expect(sunRatio).toBeGreaterThanOrEqual(baseRatio - 0.01);
    // And closer to the sun colour's ratio than the base is
    expect(Math.abs(sunRatio - sunColourRatio)).toBeLessThanOrEqual(Math.abs(baseRatio - sunColourRatio) + 0.01);
  });
});

describe('the far-side edge', () => {
  const hour = { L3: [-0.6, -0.5, 0.7] as [number, number, number], sun: [0.95, 0.85, 0.65] as [number, number, number] };
  const ground: [number, number, number] = [40, 35, 25];

  test('the far side equals the base edge tint', () => {
    const dir = sunDirection(hour);
    const tints = edgeTints(dir, [hour.sun[0] * 255, hour.sun[1] * 255, hour.sun[2] * 255], ground);
    const baseTint = packTint(baseEdgeRgb(ground));

    // Find the most shadow-facing copy (most negative dot product)
    const offsets = [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]] as const;
    let worstDot = Infinity, worstIdx = 0;
    for (let i = 0; i < 8; i++) {
      const [ox, oy] = offsets[i]!;
      const dot = (ox * dir[0] + oy * dir[1]) / Math.hypot(ox, oy);
      if (dot < worstDot) { worstDot = dot; worstIdx = i; }
    }

    // The far side keeps the base tint (dot ≤ 0 → t = 0 → base)
    expect(tints[worstIdx]).toBe(baseTint);
  });
});

describe('contrast with the ground', () => {
  test('the contrast is never below the base edge contrast, on dark ground', () => {
    const ground: [number, number, number] = [40, 35, 25];
    const dir: [number, number] = [0.7, -0.7];
    const sunColour: [number, number, number] = [240, 215, 165];
    const tints = edgeTints(dir, sunColour, ground);
    const base = baseEdgeRgb(ground);
    const groundLuma = luma(ground);
    const baseContrast = Math.abs(luma(base) - groundLuma);

    for (let i = 0; i < 8; i++) {
      const rgb = unpack(tints[i]!);
      const tintContrast = Math.abs(luma(rgb) - groundLuma);
      expect(tintContrast).toBeGreaterThanOrEqual(baseContrast - 0.01);
    }
  });

  test('the contrast is never below the base edge contrast, on light ground', () => {
    const ground: [number, number, number] = [200, 190, 170];
    const dir: [number, number] = [0.7, -0.7];
    const sunColour: [number, number, number] = [240, 215, 165];
    const tints = edgeTints(dir, sunColour, ground);
    const base = baseEdgeRgb(ground);
    const groundLuma = luma(ground);
    const baseContrast = Math.abs(luma(base) - groundLuma);

    for (let i = 0; i < 8; i++) {
      const rgb = unpack(tints[i]!);
      const tintContrast = Math.abs(luma(rgb) - groundLuma);
      expect(tintContrast).toBeGreaterThanOrEqual(baseContrast - 0.01);
    }
  });
});

describe('at night the lantern side is lit', () => {
  const nightHour = { L3: [-0.9, 0.4, 0.05] as [number, number, number], sun: [0.0095, 0.0038, 0.0026] as [number, number, number] };
  const ground: [number, number, number] = [30, 25, 20];
  const lanternDir: [number, number] = [1, 0]; // lantern is to the right

  test('with a lantern pool, the right-side copies differ from the left-side copies', () => {
    const tints = edgeTintsFromHour(nightHour, ground, lanternDir);
    // offset 0 is [-1, 0] (left), offset 1 is [1, 0] (right)
    expect(tints[1]).not.toBe(tints[0]);
  });

  test('the lantern-facing copy is brighter than the far side', () => {
    const tints = edgeTintsFromHour(nightHour, ground, lanternDir);
    // offset 1 is [1, 0] (toward lantern), offset 0 is [-1, 0] (away from lantern)
    const rightRgb = unpack(tints[1]!);
    const leftRgb = unpack(tints[0]!);
    expect(luma(rightRgb)).toBeGreaterThan(luma(leftRgb));
  });

  test('without a pool, all copies are the base tint', () => {
    const tints = edgeTintsFromHour(nightHour, ground, null);
    const baseTint = packTint(baseEdgeRgb(ground));
    for (const t of tints) expect(t).toBe(baseTint);
  });
});

describe('the night sun and the light ground', () => {
  const nightHour = { L3: [-0.9, 0.4, 0.05] as [number, number, number], sun: [0.0095, 0.0038, 0.0026] as [number, number, number] };

  test('the night\'s sun leaves today\'s rule on every copy, dark ground and light', () => {
    for (const ground of [[30, 25, 20], [200, 190, 170]] as [number, number, number][]) {
      const tints = edgeTintsFromHour(nightHour, ground, null);
      for (const t of tints) expect(t).toBe(packTint(baseEdgeRgb(ground)));
    }
  });

  test('on a light ground the dark line keeps today\'s value on the sun side too (the floor: a lit rim would lower its contrast)', () => {
    const ground: [number, number, number] = [200, 190, 170];
    const tints = edgeTintsFromHour({ L3: [-0.5, -0.3, 0.75], sun: [0.9, 0.8, 0.6] }, ground, null);
    for (const t of tints) expect(luma(unpack(t))).toBeLessThanOrEqual(luma(baseEdgeRgb(ground)) + 0.005);
  });
});

describe('edgeTintsFromHour', () => {
  test('with no lit (undefined), returns eight identical base tints', () => {
    const ground: [number, number, number] = [80, 70, 50];
    const tints = edgeTintsFromHour(undefined, ground, null);
    expect(tints).toHaveLength(8);
    const baseTint = packTint(baseEdgeRgb(ground));
    for (const t of tints) expect(t).toBe(baseTint);
  });

  test('a daytime hour produces different tints on sun-side vs far-side', () => {
    const hour = { L3: [-0.5, -0.3, 0.75] as [number, number, number], sun: [0.9, 0.8, 0.6] as [number, number, number] };
    const ground: [number, number, number] = [45, 40, 30];
    const tints = edgeTintsFromHour(hour, ground, null);
    // Not all eight are the same (there must be sun-side vs far-side difference)
    const unique = new Set(tints);
    expect(unique.size).toBeGreaterThan(1);
  });
});

describe('nightEdge', () => {
  const grounds: [number, number, number][] = [[10, 12, 6], [60, 72, 16], [74, 74, 74], [160, 150, 110], [255, 255, 255]];
  const lights: [number, number, number][] = [[0, 0, 0], [0.18, 0.2, 0.3], [0.5, 0.5, 0.6], [1.4, 1.2, 1]];
  test('at full night the edge is never brighter than the ground under it, in any channel', () => {
    for (const g of grounds) {
      for (const l of lights) {
        for (const t of nightEdge(edgeTintsFromHour(undefined, g, null), g, l, 1)) {
          unpack(t).forEach((v, c) => expect(v).toBeLessThanOrEqual(Math.round(g[c]! * Math.min(1, l[c]!))));
        }
      }
    }
  });
  test('by day the tints come back as they are', () => {
    const day = edgeTintsFromHour(undefined, [60, 72, 16], null);
    expect(nightEdge(day, [60, 72, 16], [1, 1, 1], 0)).toBe(day);
  });
});
