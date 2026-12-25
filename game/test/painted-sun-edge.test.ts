import { describe, expect, test } from 'vitest';

import { EDGE_DIRS, edgeTint, edgeWidth, packTint } from '../src/painted-sun-edge.js';

type Rgb = [number, number, number];
const unpack = (t: number): Rgb => [(t >> 16) & 0xff, (t >> 8) & 0xff, t & 0xff];
const luma = (rgb: readonly [number, number, number]): number => (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
const NOON: Rgb = [1, 1, 1];
/** the hue of the valley's meadow, at a lightness of 0 to 1 */
const grass = (l: number): Rgb => {
  const hue: Rgb = [96, 112, 32];
  return hue.map((c) => (c * l) / luma(hue)) as Rgb;
};

describe('the edge by day', () => {
  test('the line follows the ground: a small step in the ground is a small step in the line, on the darkest ground as on the lightest', () => {
    const jumps: string[] = [];
    for (let l = 0.02; l < 0.5; l += 0.005) {
      const [a, b] = [unpack(edgeTint(grass(l), NOON, 0)), unpack(edgeTint(grass(l + 0.005), NOON, 0))];
      if (a.some((v, c) => Math.abs(v - b[c]!) > 3)) jumps.push(`${l.toFixed(3)}: ${a.join()} to ${b.join()}`);
    }
    expect(jumps).toEqual([]);
  });

  test('it is dark on every ground, and stands off it by half of the ground\'s own lightness', () => {
    for (const l of [0.18, 0.25, 0.29, 0.31, 0.42, 0.5]) expect(l - luma(unpack(edgeTint(grass(l), NOON, 0))), `ground ${l}`).toBeCloseTo(l * 0.5, 2);
    for (const l of [0.05, 0.18, 0.29]) unpack(edgeTint(grass(l), NOON, 0)).forEach((v, c) => expect(v, `ground ${l}, channel ${c}`).toBeLessThan(grass(l)[c]!));
  });

  test('the light on the ground does not touch it before the night', () => {
    expect(edgeTint([60, 72, 16], [0.2, 0.2, 0.3], 0)).toBe(packTint([30, 36, 8]));
  });
});

describe('the width of the edge', () => {
  test('is whole screen px at every zoom, in step with the view, and never drops out', () => {
    for (const px of [1, 2, 3])
      for (const zoom of [2, 3, 4, 6, 8, 9, 12, 16, 24]) {
        const wide = edgeWidth(zoom, px) * zoom;
        expect(wide, `${px} px at zoom ${zoom}`).toBeCloseTo(Math.max(1, Math.round((px * zoom) / 12)), 9);
        expect(wide).toBeGreaterThanOrEqual(1);
      }
    expect([1, 2, 3].map((px) => edgeWidth(12, px) * 12)).toEqual([1, 2, 3]);
    // three was the land's own art pixel, a quarter of a world unit
    expect(edgeWidth(12, 3)).toBe(0.25);
  });
  test('0 is no line', () => {
    expect(edgeWidth(12, 0)).toBe(0);
  });
  test('stands on all eight sides, each one whole width out', () => {
    expect(new Set(EDGE_DIRS.map(String)).size).toBe(8);
    for (const [x, y] of EDGE_DIRS) expect(Math.max(Math.abs(x), Math.abs(y))).toBe(1);
  });
});

describe('the edge at night', () => {
  const grounds: Rgb[] = [[10, 12, 6], [60, 72, 16], [74, 74, 74], [160, 150, 110], [255, 255, 255]];
  const lights: Rgb[] = [[0, 0, 0], [0.18, 0.2, 0.3], [0.5, 0.5, 0.6], [1.4, 1.2, 1]];
  test('at full night it is never brighter than the ground under it, in any channel', () => {
    for (const g of grounds) {
      for (const l of lights) unpack(edgeTint(g, l, 1)).forEach((v, c) => expect(v).toBeLessThanOrEqual(Math.round(g[c]! * Math.min(1, l[c]!))));
    }
  });
  test('it goes from the day\'s to the night\'s without a step', () => {
    const at = (k: number): number => luma(unpack(edgeTint([160, 150, 110], [0.2, 0.2, 0.3], k)));
    expect(at(0)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(1));
  });
});
