import { describe, expect, test } from 'vitest';

import { LIP, cutLip, lipHeights, restOf } from '../src/painted-rests.js';

/** L16 (the owner, 07.12): a sunk stone's lower edge is covered by a lip of the ground, 1 to 3 art px, with a thin dark seam above it. */
describe("a sunk piece's ground lip (L16)", () => {
  test('a piece the land does not name stands; the named ones lie or are sunk', () => {
    const rests = { format: 1 as const, scene: 's', lying: [3], embedded: [7] };
    expect(restOf(rests, 3)).toBe('lying');
    expect(restOf(rests, 7)).toBe('embedded');
    expect(restOf(rests, 5)).toBe('standing');
    expect(restOf(undefined, 7)).toBe('standing');
  });

  test('the lip is 1 to 3 art px on every column tall enough, and changes by at most one px a column', () => {
    const run = new Array(60).fill(20);
    const lip = lipHeights(run, 42);
    for (const h of lip) {
      expect(h).toBeGreaterThanOrEqual(LIP.min);
      expect(h).toBeLessThanOrEqual(LIP.max);
    }
    for (let c = 1; c < lip.length; c++) expect(Math.abs(lip[c]! - lip[c - 1]!)).toBeLessThanOrEqual(1);
    // not one flat line: the ground's edge rises and falls
    expect(new Set(lip).size).toBeGreaterThan(1);
    // the same piece gets the same lip at every load
    expect([...lipHeights(run, 42)]).toEqual([...lip]);
  });

  test('a thin column takes no lip, and none takes more than a third of its rows', () => {
    const lip = lipHeights([1, 2, 3, 6, 9], 3);
    expect(lip[0]).toBe(0);
    expect(lip[1]).toBe(0);
    expect(lip[2]).toBeLessThanOrEqual(1);
    expect(lip[3]).toBeLessThanOrEqual(2);
  });

  test("the cut clears the column's bottom rows and darkens the seam above them", () => {
    const w = 8;
    const h = 12;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const normal = new Uint8ClampedArray(w * h * 4);
    for (let y = 2; y < h; y++) for (let x = 0; x < w; x++) {
      rgba.set([200, 180, 160, 255], (y * w + x) * 4);
      normal.set([128, 128, 255, 255], (y * w + x) * 4);
    }
    const lip = cutLip(rgba, w, h, 9, normal);
    for (let x = 0; x < w; x++) {
      const n = lip[x]!;
      expect(n).toBeGreaterThanOrEqual(1);
      for (let y = h - n; y < h; y++) {
        expect(rgba[(y * w + x) * 4 + 3]).toBe(0);
        expect(normal[(y * w + x) * 4 + 3]).toBe(0);
      }
      const seam = (h - n - 1) * w + x;
      expect(rgba[seam * 4 + 3]).toBe(255);
      expect(rgba[seam * 4]).toBe(Math.round(200 * LIP.seam));
      // the row above the seam keeps its colour
      expect(rgba[(seam - w) * 4]).toBe(200);
    }
  });
});
