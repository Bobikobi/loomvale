import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { parsePieces } from '../src/painted-pieces';
import { type NotStone, WAIST_WINDOW, notStoneOf, rowHeight, windowFade, windowLeft, windowMs, windowReach, windowSort } from '../src/see-waist';

/** drawn heights, art px: the skeleton's, the human's and the elf's sheets differ, and a scene may draw them at another size */
const BODIES = [37, 46, 50, 52, 67, 93];
/** the window's picture: the body and its soft edge above and below (painted.ts seeDims) */
const rowsFor = (body: number): number => 2 * Math.ceil(body / 2 + 1 + 8.5) + 2;

describe('which things end the window at the waist', () => {
  test('stone, houses, huts and stalls end it at the waist; a crown, a bush, a snag or a wood\'s tree are leaves; a fence, a sign or a well keep the whole window', () => {
    for (const k of ['arch', 'pillar', 'ruin', 'rock', 'house', 'hut', 'stall']) expect(windowSort(k)).toBe('waist');
    for (const k of ['oak', 'pine', 'bush', 'snag', undefined]) expect(windowSort(k)).toBe('leaves');
    for (const k of ['dead-tree', 'terrace', 'fence', 'sign', 'barrel', 'totem', 'well']) expect(windowSort(k)).toBe('body');
  });
  test('painted.ts names no kind and no height of its own for it', () => {
    const src = readFileSync(join(__dirname, '../src/painted.ts'), 'utf8');
    expect(src).not.toMatch(/WAIST_WINDOW|'waist'/);
  });
});

describe('the "rock" pieces that are no stone (a bridge until the land\'s own kinds are right)', () => {
  const PAINTED = join(__dirname, '../painted');
  const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
  const file = read(join(PAINTED, 'valley-v1.notstone.json')) as NotStone;
  const pieces = parsePieces(read(join(PAINTED, 'valley-v1.pieces.json')), 'valley-v1')!;
  const { objects } = read(join(__dirname, '../public/painted/valley-v1/scene.json')) as { objects: { i: number; kind: string }[] };
  const named = notStoneOf(file, pieces, 'valley-v1');

  test('every id named is a piece of the land that is still called "rock": one that is not has its right kind now, so take it out of the file (and the file with the last one)', () => {
    const kinds = new Map(objects.map((o) => [pieces.pieces[String(o.i)], o.kind]));
    expect(Object.keys(file.pieces).filter((id) => kinds.get(id) !== 'rock')).toEqual([]);
    expect(named.size).toBeGreaterThanOrEqual(Object.keys(file.pieces).length);
  });
  test('a bush among them is leaves, the others keep the whole window, and the real rocks end it at the waist', () => {
    const sort = (o: { i: number; kind: string }): string => windowSort(o.kind, named.get(o.i));
    const rocks = objects.filter((o) => o.kind === 'rock');
    expect(rocks.filter((o) => sort(o) !== 'waist').map((o) => o.i).sort((a, b) => a - b)).toEqual([...named.keys()].sort((a, b) => a - b));
    for (const o of rocks.filter((r) => named.has(r.i))) expect(sort(o)).toBe(named.get(o.i) === 'bush' ? 'leaves' : 'body');
    expect(rocks.some((o) => sort(o) === 'waist')).toBe(true);
  });
  test('a file that is missing, of another land or of another format names nothing', () => {
    for (const raw of [undefined, null, { ...file, scene: 'x' }, { ...file, format: 2 }, { ...file, pieces: undefined }]) expect(notStoneOf(raw, pieces, 'valley-v1').size).toBe(0);
    expect(notStoneOf(file, undefined, 'valley-v1').size).toBe(0);
  });
});

describe('the window that ends at the waist, by the height on the body', () => {
  test('is whole from the waist up, gone just above the sole and under it', () => {
    for (const up of [WAIST_WINDOW.waist, 0.7, 1, 1.2]) expect(windowLeft('waist', up)).toBe(1);
    for (const up of [WAIST_WINDOW.whole, 0.04, 0, -0.2]) expect(windowLeft('waist', up)).toBe(0);
    expect(WAIST_WINDOW.whole).toBeGreaterThan(0);
  });
  test('comes back in one smooth step: never the other way, and no row of the picture jumps', () => {
    for (const body of BODIES) {
      const rows = rowsFor(body);
      const left = Array.from({ length: rows }, (_, y) => windowLeft('waist', rowHeight(y, rows, body)));
      for (let y = 1; y < rows; y++) {
        expect(left[y]!).toBeLessThanOrEqual(left[y - 1]!);
        // a smooth step's steepest row is 1.5 / its rows
        expect(left[y - 1]! - left[y]!).toBeLessThanOrEqual(1.5 / ((WAIST_WINDOW.waist - WAIST_WINDOW.whole) * body) + 1e-9);
      }
    }
  });
  test('stands at the same share of every body, whatever its drawn height', () => {
    for (const body of BODIES) {
      const rows = rowsFor(body);
      // the lowest row still whole, and the highest row where the stone is whole, counted up from the sole
      const height = (y: number): number => rowHeight(y, rows, body);
      const ys = Array.from({ length: rows }, (_, y) => y);
      const waist = Math.min(...ys.filter((y) => windowLeft('waist', height(y)) === 1).map(height));
      const sole = Math.max(...ys.filter((y) => windowLeft('waist', height(y)) === 0).map(height));
      expect(Math.abs(waist - WAIST_WINDOW.waist)).toBeLessThanOrEqual(1 / body);
      expect(Math.abs(sole - WAIST_WINDOW.whole)).toBeLessThanOrEqual(1 / body);
    }
  });
  test('the picture\'s middle row is the middle of the body, and its rows are art pixels', () => {
    expect((rowHeight(35, 72, 50) + rowHeight(36, 72, 50)) / 2).toBeCloseTo(0.5, 9);
    expect(rowHeight(10, 72, 50) - rowHeight(11, 72, 50)).toBeCloseTo(1 / 50, 9);
  });
  test('reaches down to the last row it thins and no lower, so what lies wholly under it needs no mask', () => {
    for (const body of BODIES) {
      const rows = rowsFor(body);
      const reach = windowReach('waist', body, rows / 2);
      for (let y = 0; y < rows; y++) if (windowLeft('waist', rowHeight(y, rows, body)) > 0) expect(y + 0.5 - rows / 2).toBeLessThan(reach);
      expect(reach).toBeLessThan(body / 2);
      expect(windowReach('body', body, rows / 2)).toBe(rows / 2);
    }
  });
  test('behind anything else it is as it was', () => {
    for (const up of [-1, 0, 0.3, 0.58, 1]) expect(windowLeft('body', up)).toBe(1);
  });
});

describe('behind leaves the figure reads as behind the tree (the owner\'s recording of 24.12: a crown covered them and the next moment the whole body showed over it)', () => {
  test('a crown, a bush, a snag and a wood\'s tree are whole again at the knees and the feet, and the head and chest are still seen', () => {
    for (const kind of ['oak', 'pine', 'bush', 'snag', undefined]) {
      for (const up of [0.04, 0]) expect(windowLeft(windowSort(kind), up), `${kind ?? 'a wood\'s tree'} at ${up}`).toBe(0);
      expect(windowLeft(windowSort(kind), 0.7), `${kind ?? 'a wood\'s tree'} at the chest`).toBe(1);
    }
  });
  test('about a third of the leaves stay over the head and chest, and the window takes twice as long as stone\'s, in even steps of no more than a tenth', () => {
    const taken = windowFade(windowSort('oak'), 0.95);
    expect(1 - taken).toBeGreaterThanOrEqual(0.3);
    expect(1 - taken).toBeLessThanOrEqual(0.35);
    expect(windowFade(windowSort('ruin'), 0.95)).toBe(0.95);
    expect(windowMs(windowSort('oak'), 150)).toBe(300);
    expect(windowMs(windowSort('ruin'), 150)).toBe(150);
    // at 30 frames a second and up, one frame moves the leaves by no more than a tenth
    expect(taken * (1000 / 30) / windowMs('leaves', 150)).toBeLessThanOrEqual(0.1);
  });
});
