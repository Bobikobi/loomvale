import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { type Heights, type PieceHeight, footRowAt, heightOf, parseHeights } from '../src/painted-heights.js';
import { type Pieces, parsePieces } from '../src/painted-pieces.js';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')) as T;
const id = (n: number): string => String(n).padStart(12, '0');

describe("the valley's heights file", () => {
  const raw = read<Heights>('game/painted/valley-v1.heights.json');
  const heights = parseHeights(raw, 'valley-v1')!;
  const pieces = parsePieces(read('game/painted/valley-v1.pieces.json'), 'valley-v1')!;

  test('names every piece of the land once, and the reader drops nothing of it', () => {
    const known = new Set(Object.values(pieces.pieces));
    expect(new Set(Object.keys(heights.pieces))).toEqual(known);
    expect(heights).toEqual({ format: 1, scene: 'valley-v1', pieces: raw.pieces });
  });

  test("every piece's foot line passes through its own points", () => {
    for (const [piece, h] of Object.entries(heights.pieces)) {
      expect(h.height_max, piece).toBeGreaterThanOrEqual(0);
      for (const pts of h.foot_line) for (const [x, y] of pts) expect(footRowAt(h, x), `${piece} at ${x}`).toBe(y);
    }
  });

  test("a scene number finds its piece's line through the pieces file, and none without it", () => {
    const h = heightOf(heights, pieces, 0)!;
    expect(h).toBe(heights.pieces[pieces.pieces['0']!]);
    expect(heightOf(heights, undefined, 0)).toBeUndefined();
    expect(heightOf(undefined, pieces, 0)).toBeUndefined();
    expect(heightOf(heights, pieces, 100000)).toBeUndefined();
  });

  test('a piece whose picture the mend emptied keeps its number and id, with no height and no foot line', () => {
    for (const n of [300, 452, 459]) {
      const h = heightOf(heights, pieces, n);
      expect(h, `piece ${n}`).toEqual({ foot_line: [], height_max: 0 });
      for (const x of [0, 5, 40]) expect(footRowAt(h!, x), `piece ${n} at ${x}`).toBeUndefined();
    }
  });
});

describe("a piece's foot line", () => {
  const h: PieceHeight = { foot_line: [[[0, 10], [10, 20]], [[20, 5], [30, 5]], [[40, 7]]], height_max: 9 };

  test('is read between its points, halves rounded up, and is empty in the gaps', () => {
    expect(footRowAt(h, 5)).toBe(15);
    expect(footRowAt(h, 0)).toBe(10);
    expect(footRowAt(h, 10)).toBe(20);
    expect(footRowAt(h, 25)).toBe(5);
    expect(footRowAt(h, 15)).toBeUndefined();
    expect(footRowAt(h, 40)).toBe(7);
    expect(footRowAt(h, 41)).toBeUndefined();
    expect(footRowAt(h, -1)).toBeUndefined();
    // 3 rows over 2 columns: column 1 is at 1.5 rows down, rounded up
    expect(footRowAt({ foot_line: [[[0, 0], [2, 3]]], height_max: 3 }, 1)).toBe(2);
  });

  test('keeps its piece when a new cut of the land renumbers it', () => {
    const file: Heights = { format: 1, scene: 's', pieces: { [id(3)]: h } };
    const recut: Pieces = { format: 1, scene: 's', pieces: { '0': id(3), '1': id(4) } };
    expect(heightOf(file, recut, 0)).toBe(h);
    expect(heightOf(file, recut, 1)).toBeUndefined();
  });
});

describe('the reader', () => {
  test('leaves a bad entry out on its own and reads the rest; another format or land is not the file', () => {
    const good = { foot_line: [[[0, 4], [3, 4]]], height_max: 2 };
    const raw = {
      format: 1,
      scene: 's',
      pieces: {
        [id(1)]: good,
        ABCDEF012345: good,
        [id(2)]: { foot_line: [[[3, 4], [1, 4]]], height_max: 2 },
        [id(3)]: { foot_line: [[[0, 4.5]]], height_max: 2 },
        [id(4)]: { foot_line: [], height_max: -1 },
        [id(5)]: { foot_line: [[]], height_max: 2 },
        [id(6)]: { foot_line: [], height_max: 0 },
        [id(7)]: null,
      },
    };
    expect(parseHeights(raw, 's')).toEqual({ format: 1, scene: 's', pieces: { [id(1)]: good, [id(6)]: { foot_line: [], height_max: 0 } } });
    expect(parseHeights(raw, 'other')).toBeUndefined();
    expect(parseHeights({ ...raw, format: 2 }, 's')).toBeUndefined();
    expect(parseHeights({ ...raw, pieces: [] }, 's')).toBeUndefined();
    expect(parseHeights(null, 's')).toBeUndefined();
  });
});
