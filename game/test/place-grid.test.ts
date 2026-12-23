import { describe, expect, test } from 'vitest';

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
