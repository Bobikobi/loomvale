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
    for (const [k, [x, y, rw, rh]] of rects.entries()) {
      // each inside one block
      expect(Math.floor(x / COVER_BLOCK)).toBe(Math.floor((x + rw - 1) / COVER_BLOCK));
      expect(Math.floor(y / COVER_BLOCK)).toBe(Math.floor((y + rh - 1) / COVER_BLOCK));
      for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) {
        expect(owner[yy * w + xx]).toBe(-1);
        owner[yy * w + xx] = k;
      }
      area += rw * rh;
    }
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
    console.info(`cover rects: ${rects.length}, ${((100 * area) / n).toFixed(1)}% of the image`);
  });
});
