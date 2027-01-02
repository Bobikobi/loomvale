import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { T } from '../src/config';
import type { PaintedObject } from '../src/painted';
import { paintedPieceBounds } from '../src/painted-offview';
import { PlaceGrid } from '../src/place-grid';

describe('things that stand still, listed by the square they lie in', () => {
  // boxes over a land that starts left of and above the world's corner, from a pebble to a house, by a fixed walk of numbers
  let seed = 7;
  const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  const boxes = Array.from({ length: 300 }, (): [number, number, number, number] => {
    const x = next(700) - 100 + next(4) / 4;
    const y = next(500) - 100 + next(4) / 4;
    return [x, y, x + 1 + next(70), y + 1 + next(60)];
  });
  const grid = new PlaceGrid();
  boxes.forEach((b, k) => grid.add(k, b));

  test('at any point it names every thing whose box holds the point, and far fewer than all', () => {
    let named = 0;
    let asked = 0;
    for (let y = -120; y < 480; y += 7.25) {
      for (let x = -120; x < 720; x += 7.25) {
        const list = grid.at(x, y);
        const holds = boxes.flatMap(([l, t, r, b], k) => (x >= l && x <= r && y >= t && y <= b ? [k] : []));
        expect(holds.filter((k) => !list.includes(k))).toEqual([]);
        named += list.length;
        asked++;
      }
    }
    expect(named / asked).toBeLessThan(boxes.length / 10);
  });

  test('a point where nothing stands gives the same empty list each time, so asking makes nothing', () => {
    expect(grid.at(5000, 5000)).toEqual([]);
    expect(grid.at(5000, 5000)).toBe(grid.at(-9000, 40));
    expect(grid.at(10, 10)).toBe(grid.at(11, 11));
    expect(grid.size).toBe(300);
  });
});

describe("the valley's own pieces and trees: the grid gives a point what the walk over all of them gave it", () => {
  const ART = 4;
  const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const all = (read('../public/painted/valley-v1/scene.json') as { objects: PaintedObject[] }).objects;
  // the trees taken out for good are not in the grid (painted.ts piecesNear)
  const ids = (read('../painted/valley-v1.pieces.json') as { pieces: Record<string, string> }).pieces;
  const gone = new Set((read('../painted/valley-v1.blocks.json') as { gone: { pieces: string[] } }).gone.pieces);
  const objects = all.filter((o) => !gone.has(ids[o.i]!));
  const { trees } = read('../painted/valley-v1.woods.json') as { trees: { x: number; y: number; w: number; h: number; fx: number; fy: number }[] };
  // as painted.ts piecesNear lists them (a piece by its widest frame), and the box each one's own picture fills, which is all a pixel can lie in
  const grid = new PlaceGrid();
  const own: [number, number, number, number][] = [];
  for (const o of objects) {
    const left = T + o.x0 / ART;
    const bottom = T + (o.y0 + o.h) / ART;
    grid.add(own.length, paintedPieceBounds({ x: left + o.w / ART / 2, y: bottom }, o, ART));
    own.push([left, bottom - o.h / ART, left + o.w / ART, bottom]);
  }
  for (const t of trees) {
    const left = T + (t.x - t.fx) / ART;
    const top = T + (t.y - t.fy) / ART;
    const box: [number, number, number, number] = [left, top, left + t.w / ART, top + t.h / ART];
    grid.add(own.length, box);
    own.push(box);
  }
  const holds = (k: number, x: number, y: number): boolean => x >= own[k]![0] && y >= own[k]![1] && x < own[k]![2] && y < own[k]![3];
  const walk = (x: number, y: number): number[] => own.flatMap((_, k) => (holds(k, x, y) ? [k] : []));
  const asked = (x: number, y: number): number[] => grid.at(x, y).filter((k) => holds(k, x, y));

  test('all of them are there, and one is wider than a square', () => {
    expect(all.length).toBe(663);
    expect(objects.length).toBe(663 - gone.size);
    expect(grid.size).toBe(objects.length + trees.length);
    expect(Math.max(...own.map(([l, , r]) => r - l))).toBeGreaterThan(64);
  });

  test("at each one's corners, edges and middle, a hair in and a hair out", () => {
    const hair = 1 / 64;
    for (const [l, t, r, b] of own) {
      for (const x of [l - hair, l, l + hair, (l + r) / 2, r - hair, r, r + hair]) {
        for (const y of [t - hair, t, t + hair, (t + b) / 2, b - hair, b, b + hair]) expect(asked(x, y), `${x},${y}`).toEqual(walk(x, y));
      }
    }
  });

  test("on the squares' own edges and a hair to each side, over the whole land and past its rim", () => {
    const right = Math.max(...own.map((q) => q[2]));
    const low = Math.max(...own.map((q) => q[3]));
    for (let y = -32; y <= low + 32; y += 32) {
      for (let x = -32; x <= right + 32; x += 32) {
        for (const dx of [-1 / 64, 0, 1 / 64, 13]) for (const dy of [-1 / 64, 0, 1 / 64, 13]) expect(asked(x + dx, y + dy), `${x + dx},${y + dy}`).toEqual(walk(x + dx, y + dy));
      }
    }
  });

  test('a square lists few of them: what a point is held against', () => {
    const counts: { n: number; x: number; y: number }[] = [];
    for (let y = 0; y < 480; y += 32) for (let x = 0; x < 656; x += 32) counts.push({ n: grid.at(x, y).length, x, y });
    counts.sort((a, b) => a.n - b.n);
    const most = counts[counts.length - 1]!;
    expect(counts[Math.floor(counts.length / 2)]!.n).toBe(3);
    // the thicket by the west edge, tiles 2 to 3 by 10 to 11
    expect({ n: most.n, tile: [most.x / T, most.y / T] }).toEqual({ n: 27, tile: [2, 10] });
  });
});
