import { describe, expect, it } from 'vitest';
import { WIDE, WIDE_FROM, type WindowPath, pathAt, pathFor } from '../src/window-path';

/** what the stream asks for the painting's north-west unit alone, map tiles: from tile (1, 1) to where the next units' pieces reach in */
const UNIT = { x0: 1, y0: 1, x1: 19.97, y1: 14 };
/** the painted land */
const LAND = { x0: 1, y0: 1, x1: 40, y1: 29 };

const inside = (path: WindowPath, tilesW: number, tilesH: number, box: typeof UNIT): boolean => {
  for (let ms = 0; ms <= path.round; ms += 250) {
    const { x, y } = pathAt(path, ms);
    if (x - tilesW / 2 < box.x0 || x + tilesW / 2 > box.x1 || y - tilesH / 2 < box.y0 || y + tilesH / 2 > box.y1) return false;
  }
  return true;
};
/** tiles in view for a CSS length on a screen: the camera rounds an art pixel to whole device pixels, 64 of them a tile */
const tilesOf = (css: number, ratio: number): number => css / ((64 * Math.max(1, Math.round(ratio))) / ratio);

describe('the window on the town: where it looks', () => {
  it('a window narrower than the wide one needs one unit of the painting, the whole round long, at any pixel ratio', () => {
    for (const w of [320, 360, 390, 430, 480, 599])
      for (const r of [1, 1.25, 2, 2.25, 2.625, 3]) expect(inside(pathFor(w, tilesOf(w, r), tilesOf(192, r)), tilesOf(w, r), tilesOf(192, r), UNIT), `${w} px at ${r}`).toBe(true);
    // the bound is real: the wide round leaves the unit
    expect(inside(WIDE, 6.1, 3, UNIT)).toBe(false);
  });
  it('and it still goes somewhere: two tiles or more to and fro', () => {
    for (const w of [320, 390, 430, 599]) expect(2 * pathFor(w, w / 64, 3).dx).toBeGreaterThan(2);
  });
  it('the wide window stays on the painted land', () => {
    expect(inside(WIDE, 844 / 64, 288 / 64, LAND)).toBe(true);
  });
  it('the round is closed, and the width picks it', () => {
    for (const p of [pathFor(390, 390 / 64, 3), WIDE]) {
      expect(pathAt(p, p.round).x).toBeCloseTo(pathAt(p, 0).x);
      expect(pathAt(p, p.round).y).toBeCloseTo(pathAt(p, 0).y);
    }
    expect(pathFor(WIDE_FROM - 1, 9, 3)).not.toBe(WIDE);
    expect(pathFor(WIDE_FROM, 9, 3)).toBe(WIDE);
  });
});
