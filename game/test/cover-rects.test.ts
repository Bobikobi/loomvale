/**
 * The cover's shade drawn as rectangles of itself (day shadows S2, track #1204): on the valley's own cover (game/public/painted/valley-v1/tiles/cover.png, the wood in red, the rays'
 * stops in green), at suns across the day, no shaded cell lies outside the rectangles, and no cell lies in two of them.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readPng } from '../../tools/src/pngcache';
import { COVER_BLOCK, coverRects } from '../src/cover-rects';
import { COVER, coverBake } from '../src/painted-cover';

describe('coverRects', () => {
  it('holds every shaded cell of the valley at suns across the day, none twice', () => {
    const png = readPng(join(__dirname, '../public/painted/valley-v1/tiles/cover.png'));
    const { width: w, height: h, data } = png;
    const n = w * h;
    const wood = new Uint8Array(n);
    const ray = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      wood[i] = data[i * 4]!;
      ray[i] = data[i * 4 + 1]! >= 128 ? 1 : 0;
    }
    const rects = coverRects(wood, w, h);
    const owner = new Int32Array(n).fill(-1);
    let area = 0;
    let twice = 0;
    for (const [k, [x, y, rw, rh]] of rects.entries()) {
      // each inside one block
      expect(Math.floor(x / COVER_BLOCK)).toBe(Math.floor((x + rw - 1) / COVER_BLOCK));
      expect(Math.floor(y / COVER_BLOCK)).toBe(Math.floor((y + rh - 1) / COVER_BLOCK));
      for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) {
        if (owner[yy * w + xx] !== -1) twice++;
        owner[yy * w + xx] = k;
      }
      area += rw * rh;
    }
    expect(twice).toBe(0);
    const m = { w, h, cfg: COVER, wood, ray };
    const out = new Uint8ClampedArray(n * 4);
    let shaded = 0;
    // morning to evening, low and high: the sun's slope along x and y in the cast's convention
    for (const [sx, sy] of [[-2.5, -0.59], [-1.2, -0.6], [-0.4, -0.5], [0, -0.45], [0.8, -0.31], [1.6, -0.5], [2.5, -0.59]] as [number, number][]) {
      coverBake(m, sx, sy, out);
      let outside = 0;
      for (let i = 0; i < n; i++) {
        if (!out[i * 4 + 3]) continue;
        shaded++;
        if (owner[i] < 0) outside++;
      }
      expect(outside).toBe(0);
    }
    expect(shaded).toBeGreaterThan(0);
    // the rectangles hold well under the whole image (the share of its pixels the GPU still draws)
    expect(area / n).toBeLessThan(0.9);
  });

  it('holds the reach of wood at a block\'s edge and at the grid\'s corners, and nothing farther', () => {
    const w = 100;
    const h = 70;
    for (const [x, y] of [[31, 31], [32, 32], [0, 0], [99, 69], [63, 5], [64, 40]] as [number, number][]) {
      const wood = new Uint8Array(w * h);
      wood[y * w + x] = 255;
      const inside = new Uint8Array(w * h);
      for (const [rx, ry, rw, rh] of coverRects(wood, w, h, 3, 32)) for (let yy = ry; yy < ry + rh; yy++) for (let xx = rx; xx < rx + rw; xx++) inside[yy * w + xx]++;
      for (let yy = 0; yy < h; yy++) {
        for (let xx = 0; xx < w; xx++) {
          const near = Math.abs(xx - x) <= 3 && Math.abs(yy - y) <= 3;
          expect([xx, yy, inside[yy * w + xx]]).toEqual([xx, yy, near ? 1 : 0]);
        }
      }
    }
  });
});
