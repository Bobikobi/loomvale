import { describe, expect, test } from 'vitest';
import { type TreeAuditScene, mergedTreePieces } from '../src/painted-trees';

const piece = (i: number, x0: number, y0: number, w: number, h: number, extra: object = {}) =>
  ({ i, kind: 'oak', x0, y0, fx: x0 + w / 2, fy: y0 + h, w, h, sx: 0, sy: 0, river: false, ...extra });
const land = (objects: TreeAuditScene['objects'], feet: [number, number, number][]): TreeAuditScene =>
  ({ width: 4000, height: 3000, objects, feet });

describe('every tree is an object (the audit of a land)', () => {
  test('reports a piece that holds two tree feet', () => {
    const merged = land([piece(7, 100, 100, 80, 120)], [[120, 210, 4], [160, 215, 4]]);
    expect(mergedTreePieces(merged)).toEqual([{ i: 7, kind: 'oak', feet: 2 }]);
  });

  test('passes the same two trees as two pieces with a foot each', () => {
    const split = land([piece(7, 100, 100, 40, 120), piece(8, 140, 100, 40, 120)], [[120, 210, 4], [160, 215, 4]]);
    expect(mergedTreePieces(split)).toEqual([]);
  });

  test("lets the wood's own mass hold many feet", () => {
    const wood = land([piece(1, 0, 0, 1500, 1200, { kind: 'wood', masspart: true })], [[100, 100, 4], [300, 300, 4]]);
    expect(mergedTreePieces(wood)).toEqual([]);
  });

  test("does not count a neighbour's foot standing under the canopy's upper part", () => {
    const overlap = land([piece(7, 100, 100, 80, 120), piece(8, 150, 100, 80, 120)], [[120, 210, 4], [200, 215, 4]]);
    expect(mergedTreePieces(overlap)).toEqual([]);
    const high = land([piece(7, 100, 100, 80, 120)], [[120, 210, 4], [160, 110, 4]]);
    expect(mergedTreePieces(high)).toEqual([]);
  });

  test('a land without feet has nothing to report', () => {
    expect(mergedTreePieces({ width: 100, height: 100, objects: [piece(1, 0, 0, 50, 50)] })).toEqual([]);
  });
});
