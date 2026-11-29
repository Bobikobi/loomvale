import { describe, expect, test } from 'vitest';

import {
  STRIDE,
  WINDOW_H,
  WINDOW_W,
  alphaOver,
  cellsIn,
  cellsInWindow,
  centreOf,
  crop,
  edgeDensity,
  emptiest,
  emptiness,
  lumaSpread,
  objectsIn,
  onRoute,
  pathTiles,
  percentRanks,
  shortestPath,
  windowGrid,
  type Win,
} from '../src/dead-screens.js';
import type { Rgba } from '../src/painted-golden.js';

/** a w x h picture whose pixel (x, y) is the grey `f(x, y)` */
function grey(w: number, h: number, f: (x: number, y: number) => number): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = f(x, y);
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

const win = (x: number, y: number, w = 8, h = 8): Win => ({ col: 0, row: 0, x, y, w, h });

describe('dead screens: the window arithmetic', () => {
  test('the valley block (2483 x 1792) holds 12 x 9 windows of 640 x 360, 160 apart', () => {
    const g = windowGrid(2483, 1792);
    expect(g.length).toBe(12 * 9);
    expect(g[0]).toEqual({ col: 0, row: 0, x: 0, y: 0, w: WINDOW_W, h: WINDOW_H });
    expect(g.at(-1)).toEqual({ col: 11, row: 8, x: 1760, y: 1280, w: WINDOW_W, h: WINDOW_H });
    // every window lies whole inside the picture
    for (const w of g) expect(w.x + w.w <= 2483 && w.y + w.h <= 1792).toBe(true);
    // the last window of a row is the last one that fits: 1760 + 640 = 2400, and 1920 + 640 = 2560 would not
    expect(Math.max(...g.map((w) => w.x))).toBe(1760);
  });

  test('a window needs the whole picture to hold it', () => {
    expect(windowGrid(639, 360)).toEqual([]);
    expect(windowGrid(640, 360)).toHaveLength(1);
    expect(windowGrid(800, 360)).toHaveLength(2);
    expect(windowGrid(640, 360 + STRIDE - 1)).toHaveLength(1);
    expect(windowGrid(640, 360 + STRIDE)).toHaveLength(2);
  });

  test('crop cuts the window out pixel for pixel', () => {
    const img = grey(10, 10, (x, y) => x * 10 + y);
    const c = crop(img, win(3, 4, 2, 3));
    expect([c.width, c.height]).toEqual([2, 3]);
    expect([...c.data].filter((_, i) => i % 4 === 0)).toEqual([34, 44, 35, 45, 36, 46]);
  });

  test('lumaSpread is the p95 - p5 of the window: 0 on flat ground, wide across an edge', () => {
    const flat = grey(32, 32, () => 120);
    expect(lumaSpread(flat, win(0, 0, 16, 16))).toBe(0);
    const split = grey(32, 32, (x) => (x < 16 ? 40 : 200));
    expect(lumaSpread(split, win(0, 0, 32, 32))).toBe(160);
    // a window that lies in the flat half of the picture sees none of it
    expect(lumaSpread(split, win(0, 0, 16, 16))).toBe(0);
  });

  test('edgeDensity counts edge pixels per 1,000 and leaves the window border out', () => {
    expect(edgeDensity(grey(32, 32, () => 90), win(0, 0, 32, 32))).toBe(0);
    // a hard vertical step: the two columns beside it carry a gradient of 80, the 30 rows of the 30 x 30 interior x 2 columns = 60 pixels of 1024
    const step = grey(32, 32, (x) => (x < 16 ? 40 : 200));
    expect(edgeDensity(step, win(0, 0, 32, 32))).toBe(Math.round((60 * 1000) / 1024 * 10) / 10);
    // a faint ramp stays under the level
    expect(edgeDensity(grey(32, 32, (x) => x), win(0, 0, 32, 32))).toBe(0);
  });

  test('an object belongs to the window its foot lies in, the right and bottom edges to the next', () => {
    const feet = [{ fx: 0, fy: 0 }, { fx: 7, fy: 7 }, { fx: 8, fy: 0 }, { fx: 0, fy: 8 }, { fx: 20, fy: 20 }];
    expect(objectsIn(feet, win(0, 0))).toBe(2);
    expect(objectsIn(feet, win(8, 0))).toBe(1);
    expect(objectsIn(feet, win(0, 8))).toBe(1);
    expect(objectsIn(feet, win(16, 16))).toBe(1);
  });

  test('cellsIn counts the cells whose centre lies in the window, by letter', () => {
    const cells = ['..~~', '.#~~', '....'];
    const all = cellsIn(cells, 64, { col: 0, row: 0, x: 0, y: 0, w: 256, h: 192 });
    expect(all).toEqual({ total: 12, walkable: 7, water: 4, wall: 1 });
    // a window of two cells' width, shifted by half a cell: only the cells whose centre falls inside count
    const half = cellsIn(cells, 64, { col: 0, row: 0, x: 32, y: 0, w: 128, h: 64 });
    expect(half.total).toBe(2);
    // a cell outside the scene is not a cell
    expect(cellsIn(cells, 64, { col: 0, row: 0, x: 128, y: 128, w: 640, h: 360 }).total).toBe(2);
  });

  test('pathTiles runs along x, then y, between the via points', () => {
    expect(pathTiles([[0, 0], [2, 0], [2, 2]])).toEqual([[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]);
    expect(pathTiles([[3, 3], [1, 4]])).toEqual([[3, 3], [2, 3], [1, 3], [1, 4]]);
    expect(pathTiles([[5, 5]])).toEqual([[5, 5]]);
    expect(cellsInWindow([[0, 0], [1, 0], [9, 9]], 64, win(0, 0, 128, 64))).toBe(2);
  });

  test('percentRanks: lowest 0, highest 1, ties share their average', () => {
    expect(percentRanks([5, 1, 3])).toEqual([1, 0, 0.5]);
    expect(percentRanks([2, 2, 2])).toEqual([0.5, 0.5, 0.5]);
    expect(percentRanks([0, 0, 1, 2])).toEqual([1 / 6, 1 / 6, 2 / 3, 1]);
    expect(percentRanks([7])).toEqual([0]);
  });

  test('emptiness: 100 for the flattest on all three, 0 for the busiest, a mix between', () => {
    const e = emptiness([10, 90, 50], [1, 50, 20], [0, 9, 4]);
    expect(e).toEqual([100, 0, 50]);
    // a window flat in one term and busy in the other two
    const f = emptiness([10, 90, 50], [1, 50, 20], [9, 0, 4]);
    expect(f[0]).toBe(66.7);
  });

  test('onRoute: a window is on the route when a step lies within half a stride of its centre', () => {
    const w = windowGrid(2483, 1792)[13]!; // col 1, row 1
    const [cx, cy] = centreOf(w);
    expect([cx, cy]).toEqual([480, 340]);
    expect(onRoute(w, [[cx + 80, cy - 80]])).toBe(true);
    expect(onRoute(w, [[cx + 81, cy]])).toBe(false);
    // the grid's windows partition a long route: every step is within reach of at least one centre
    const g = windowGrid(2483, 1792);
    for (const p of [[400, 300], [1000, 900], [1700, 1400]] as const) expect(g.some((q) => onRoute(q, [p]))).toBe(true);
  });

  test('shortestPath goes round a wall and says none when the way is shut', () => {
    const wall = new Set(['1,0', '1,1']);
    const open = (x: number, y: number): boolean => !wall.has(`${x},${y}`);
    const p = shortestPath([0, 0], [2, 0], [3, 3], open)!;
    expect(p).toEqual([[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0]]);
    wall.add('1,2');
    expect(shortestPath([0, 0], [2, 0], [3, 3], open)).toBeUndefined();
    // a move the step rule forbids (a level change) closes the way like a wall
    expect(shortestPath([0, 0], [2, 0], [3, 3], () => true, (x1, _y1, x2) => x1 === x2)).toBeUndefined();
  });

  test('alphaOver lays a sprite on the picture with straight alpha and clips at the edge', () => {
    const dst = grey(4, 4, () => 100);
    const src: Rgba = { width: 2, height: 1, data: new Uint8Array([200, 200, 200, 255, 0, 0, 0, 0]) };
    alphaOver(dst, src, 3, 0);
    expect(dst.data[(0 * 4 + 3) * 4]).toBe(200);
    // a half-transparent pixel mixes
    const half: Rgba = { width: 1, height: 1, data: new Uint8Array([0, 0, 0, 128]) };
    alphaOver(dst, half, 0, 1);
    expect(dst.data[(1 * 4 + 0) * 4]).toBe(Math.round(100 * (1 - 128 / 255)));
    // the part that falls outside is clipped, and a cut of the sprite lays only that cut
    alphaOver(dst, src, -1, 3, [1, 0], [1, 1]);
    expect(dst.data[(3 * 4 + 0) * 4]).toBe(100);
  });

  test('emptiest takes the ten emptiest as ten places: a window beside one taken is skipped', () => {
    const w = (col: number, row: number): Win => ({ col, row, x: col * STRIDE, y: row * STRIDE, w: WINDOW_W, h: WINDOW_H });
    const rows = [
      { win: w(0, 0), empty: 90 }, // 160 px from (1,0): the pair is one place, the higher one is taken
      { win: w(1, 0), empty: 95 },
      { win: w(4, 0), empty: 70 }, // 480 px from (1,0): its own place
      { win: w(2, 0), empty: 60 }, // 160 px from (1,0): skipped
      { win: w(3, 0), empty: 50 }, // 160 px from (4,0): skipped
      { win: w(6, 0), empty: 40 }, // exactly 320 px from (4,0): far enough
    ];
    const got = emptiest(rows, 10);
    expect(got.map((r) => r.win.col)).toEqual([1, 4, 6]);
    expect(got.map((r) => r.empty)).toEqual([95, 70, 40]);
    expect(emptiest(rows, 2).map((r) => r.win.col)).toEqual([1, 4]);
  });
});
