import { describe, expect, it } from 'vitest';
import { WIDE, WIDE_FROM, type WindowPath, pathAt, pathFor } from '../src/window-path';

/** the painting's unit 0,0 in map tiles: 20 x 14 tiles from tile (1, 1) */
const UNIT = { x0: 1, y0: 1, x1: 21, y1: 15 };
/** the town in map tiles, and what the wide window may show of the land round it */
const LAND = { x0: 1, y0: 1, x1: 40, y1: 29 };

const inside = (path: WindowPath, cssW: number, cssH: number, box: typeof UNIT): boolean => {
  const [hw, hh] = [cssW / 64 / 2, cssH / 64 / 2];
  for (let ms = 0; ms <= path.round; ms += 250) {
    const { x, y } = pathAt(path, ms);
    if (x - hw < box.x0 || x + hw > box.x1 || y - hh < box.y0 || y + hh > box.y1) return false;
  }
  return true;
};

describe('the window on the town: where it looks', () => {
  it('a window narrower than the wide one needs one unit of the painting, the whole round long', () => {
    for (const w of [320, 360, 390, 430, 480, 599]) expect(inside(pathFor(w), w, 192, UNIT), `${w} px`).toBe(true);
    // the bound is real: the wide round leaves the unit
    expect(inside(WIDE, 390, 192, UNIT)).toBe(false);
  });
  it('and it still goes somewhere: two tiles or more to and fro', () => {
    for (const w of [320, 390, 430, 599]) expect(2 * pathFor(w).dx).toBeGreaterThan(2);
  });
  it('the wide window stays on the painted land', () => {
    expect(inside(WIDE, 844, 288, LAND)).toBe(true);
  });
  it('the round is closed, and the width picks it', () => {
    for (const p of [pathFor(390), WIDE]) {
      expect(pathAt(p, p.round).x).toBeCloseTo(pathAt(p, 0).x);
      expect(pathAt(p, p.round).y).toBeCloseTo(pathAt(p, 0).y);
    }
    expect(pathFor(WIDE_FROM - 1)).not.toBe(WIDE);
    expect(pathFor(WIDE_FROM)).toBe(WIDE);
  });
});
