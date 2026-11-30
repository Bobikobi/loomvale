import { describe, expect, test } from 'vitest';

import type { Rgba } from '../src/kit/cast-scale.js';
import { LAND_RAMPS, familyOf, harmoniseSheet, landColour, landRemap, outlineFromFill, shadeOf, type Rgb } from '../src/kit/harmonise.js';

const INK: Rgb = [27, 26, 46];
const LEAF: Rgb = [110, 160, 70];
const DARK_LEAF: Rgb = [40, 70, 35];
const RED: Rgb = [200, 40, 40];

/** a 10 x 10 cell: a leaf square (columns/rows 2-7) with a one pixel ink outline, one ink pixel inside it (an eye) */
function leaf(): Rgba {
  const data = new Uint8Array(10 * 10 * 4);
  for (let y = 2; y <= 7; y++) {
    for (let x = 2; x <= 7; x++) {
      const edge = x === 2 || x === 7 || y === 2 || y === 7;
      const c = edge ? INK : LEAF;
      data.set([c[0], c[1], c[2], 255], (y * 10 + x) * 4);
    }
  }
  data.set([INK[0], INK[1], INK[2], 255], (4 * 10 + 4) * 4); // the eye, inside
  data.set([DARK_LEAF[0], DARK_LEAF[1], DARK_LEAF[2], 255], (5 * 10 + 5) * 4); // gives the sheet its darker green
  data.set([RED[0], RED[1], RED[2], 255], (5 * 10 + 4) * 4); // a berry
  return { width: 10, height: 10, data };
}
const px = (img: Rgba, x: number, y: number): number[] => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 3)];

describe('the families of the land', () => {
  test('green, wood and stone are the land\'s; red, fire and the ink are not', () => {
    expect(familyOf(LEAF)).toBe('green');
    expect(familyOf([130, 105, 80])).toBe('wood');
    expect(familyOf([120, 118, 112])).toBe('stone');
    expect(familyOf(RED)).toBeUndefined();
    expect(familyOf([255, 190, 40])).toBeUndefined(); // lantern glow: saturated orange-yellow
    expect(familyOf(INK)).toBeUndefined();
  });
  test('the measured ramps hold three families of six steps, dark to light', () => {
    for (const f of ['green', 'wood', 'stone']) {
      const steps = LAND_RAMPS.families[f]!.steps;
      expect(steps).toHaveLength(6);
      const ls = steps.map((c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]);
      expect([...ls].sort((a, b) => a - b)).toEqual(ls);
    }
  });
  test('a land colour is read between the two steps the lightness falls between, and clamped at the ends', () => {
    const steps = LAND_RAMPS.families.green!.steps;
    expect(landColour(LAND_RAMPS, 'green', 0)).toEqual(steps[0]);
    expect(landColour(LAND_RAMPS, 'green', 255)).toEqual(steps[5]);
    expect(landColour(LAND_RAMPS, 'nope', 100)).toBeUndefined();
  });
});

describe('pass A, the outline from the fill', () => {
  test('a shade darker than the fill and nearest to half of it; none when the fill is the darkest the sheet has', () => {
    expect(shadeOf([INK, DARK_LEAF, LEAF], LEAF)).toEqual(DARK_LEAF);
    expect(shadeOf([INK, DARK_LEAF], DARK_LEAF)).toBeUndefined(); // the ink is no green: a shade is of the fill's own family
    expect(shadeOf([DARK_LEAF], DARK_LEAF)).toBeUndefined();
  });
  test('edge ink takes the shade of the fill, inner ink stays, the shape and the fill do not move', () => {
    const img = leaf();
    const alpha = [...img.data].filter((_, i) => i % 4 === 3).join('');
    const pal: Rgb[] = [INK, LEAF, DARK_LEAF, RED];
    const n = outlineFromFill(img, 0, 0, 10, 10, pal);
    expect(n).toBeGreaterThan(0);
    expect(px(img, 2, 4)).toEqual([...DARK_LEAF]);
    expect(px(img, 5, 7)).toEqual([...DARK_LEAF]);
    expect(px(img, 4, 4)).toEqual([...INK]);
    expect(px(img, 3, 3)).toEqual([...LEAF]);
    expect([...img.data].filter((_, i) => i % 4 === 3).join('')).toBe(alpha);
  });
});

describe('pass B, the land ramps', () => {
  test('green and wood colours take the land\'s, red and the ink stay', () => {
    const img = leaf();
    const changed = landRemap(img, LAND_RAMPS, 1);
    expect(changed).toBeGreaterThan(0);
    expect(px(img, 5, 5)).not.toEqual([...DARK_LEAF]);
    expect(familyOf(px(img, 5, 5) as unknown as Rgb)).toBe('green');
    expect(px(img, 3, 3)).toEqual([...LEAF]); // lighter than the ramp's top step: kept
    expect(px(img, 4, 5)).toEqual([...RED]);
    expect(px(img, 4, 4)).toEqual([...INK]);
  });
});

describe('pass B at a pull', () => {
  test('half a pull moves the darker greens part of the way and keeps the sheet\'s lightest green', () => {
    const full = leaf();
    const half = leaf();
    landRemap(full, LAND_RAMPS, 1);
    landRemap(half, LAND_RAMPS, 0.5);
    const dark = px(half, 5, 5);
    const darkFull = px(full, 5, 5);
    const darkOrig = [...DARK_LEAF];
    for (let k = 0; k < 3; k++) expect(Math.abs(dark[k]! - (darkOrig[k]! + darkFull[k]!) / 2)).toBeLessThanOrEqual(1);
    expect(px(half, 3, 3)).toEqual([...LEAF]);
    expect(px(half, 4, 5)).toEqual([...RED]);
  });
});

describe('both passes', () => {
  test('are deterministic and keep every pixel\'s opacity', () => {
    const a = leaf();
    const b = leaf();
    const ra = harmoniseSheet(a, 10, 10, 1, 1);
    harmoniseSheet(b, 10, 10, 1, 1);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    expect(ra.outline).toBeGreaterThan(0);
    expect(ra.remapped).toBeGreaterThan(0);
    const base = leaf();
    for (let i = 0; i < 100; i++) expect(a.data[i * 4 + 3]).toBe(base.data[i * 4 + 3]);
  });
});
