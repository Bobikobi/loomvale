import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { type TreeAuditScene, mergedTreePieces } from '../src/painted-trees';
import { proposeFellableTrees } from '../src/fellable-trees';
import { BUILT_PLATE, readFellableTrees } from '../src/fellable-trees-cli';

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

describe('painted trees for felling', () => {
  const oak = { i: 1, kind: 'oak', x0: 73, y0: 30, w: 28, h: 55, fx: 85, fy: 84 };
  const pine = { ...oak, i: 2, kind: 'pine', x0: 201, fx: 213 };
  const crown = { ...oak, i: 3, kind: 'rock', x0: 75, y0: 23, w: 14, h: 9, fx: 82, fy: 31 };
  const root = { ...oak, i: 6, kind: 'rock', x0: 78, y0: 82, w: 12, h: 5, fx: 84, fy: 86 };
  const bank = { ...oak, i: 4, x0: 9, fx: 21 };
  const pixels = (objects: typeof oak[]) =>
    objects.map((object) => ({ object, id: String(object.i), at: () => 255 }));
  const propose = (objects: typeof oak[]) =>
    proposeFellableTrees(pixels(objects), { width: 320, height: 192, cell: 64, feet: [[85, 84, 9], [213, 84, 9], [21, 84, 9]], canReach: (x) => x > 0 });

  test('covers every oak and pine piece once across the three outcomes', () => {
    const overlap = { ...oak, i: 5, x0: 209, fx: 225 };
    const rows = propose([oak, pine, crown, bank, overlap, root]);
    expect(rows.map((row) => [row.piece, row.verdict])).toEqual([
      ['1', 'whole'], ['2', 'shared'], ['4', 'unreachable'], ['5', 'shared'],
    ]);
    expect(rows[0]).toMatchObject({ x: 1, y: 1, parts: ['3', '6'], size: 'small' });
    expect(rows[1]).toMatchObject({ other: '5' });
  });

  test('uses solid alpha to distinguish transparent padding from a neighbouring trunk', () => {
    const wide = { ...oak, w: 150 };
    const rows = proposeFellableTrees(pixels([wide, pine]).map((p) => ({
      ...p, at: (x) => p.object === wide && x >= 28 ? 0 : 255,
    })), { width: 320, height: 192, cell: 64, feet: [[85, 84, 9], [213, 84, 9]], canReach: () => true });
    expect(rows.map((row) => row.verdict)).toEqual(['whole', 'whole']);
  });

  test.runIf(existsSync(join(BUILT_PLATE, 'scene.json')))('accounts for each built oak and pine piece exactly once', async () => {
    const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
    const scene = read(join(BUILT_PLATE, 'scene.json')) as TreeAuditScene;
    const ids = read(join(BUILT_PLATE, 'pieces.json')).pieces as Record<number, string>;
    const expected = scene.objects.filter((o) => o.kind === 'oak' || o.kind === 'pine').map((o) => ids[o.i]);
    const rows = await readFellableTrees();
    expect(expected).toHaveLength(227);
    expect(new Set(expected).size).toBe(expected.length);
    expect(rows.map((row) => row.piece).sort()).toEqual(expected.sort());
    const shared = rows.filter((row) => row.verdict === 'shared');
    const valid = new Set(Object.values(ids));
    for (const row of shared) {
      expect(valid.has(row.other), row.piece).toBe(true);
      expect(row.reason, row.piece).toBeTruthy();
    }
    const published = read('game/painted/valley-v1.trees.json').trees;
    // the audit reads the plate's drawing, where the trees taken out still are
    const gone = new Set<string>(read('game/painted/valley-v1.blocks.json').gone.pieces);
    expect(rows.filter((row) => row.verdict === 'whole' && !gone.has(row.piece)).map(({ x, y, piece, parts }) => [x, y, piece, parts]).sort())
      .toEqual(published.map((row: { x: number; y: number; piece: string; parts?: string[] }) => [row.x, row.y, row.piece, row.parts ?? []]).sort());
  }, 20_000);
});
