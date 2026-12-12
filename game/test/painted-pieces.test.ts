import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { type Pieces, parsePieces, pieceOf } from '../src/painted-pieces.js';
import type { Rests } from '../src/painted-rests.js';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')) as T;

describe('the land file that names each object by its picture', () => {
  const file = parsePieces(read('game/painted/valley-v1.pieces.json'));

  test("the valley's file is the file: one 12-hex id for every number 0 to 651, each a different picture", () => {
    expect(file).toBeDefined();
    const ids = Object.values(file!.pieces);
    expect(Object.keys(file!.pieces).map(Number).sort((a, b) => a - b)).toEqual(Array.from({ length: 652 }, (_, i) => i));
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("every number the land's other per-object files name has an id: rests, the hearth and the woods' source pieces", () => {
    const rests = read<Rests>('game/painted/valley-v1.rests.json');
    const woods = read<{ trees: { src: number }[] }>('game/painted/valley-v1.woods.json');
    const named = [...rests.lying, ...rests.embedded, ...(rests.hearth?.pieces ?? []), ...woods.trees.map((t) => t.src)];
    expect(named.length).toBeGreaterThan(70);
    for (const i of named) expect(pieceOf(file, i), `number ${i}`).toMatch(/^[0-9a-f]{12}$/);
  });

  test('a file that is not the file is refused, and a missing file or number answers undefined', () => {
    const ok: Pieces = { format: 1, scene: 's', pieces: { '0': 'abcdef012345' } };
    expect(parsePieces(ok)).toEqual(ok);
    expect(parsePieces({ ...ok, format: 2 })).toBeUndefined();
    expect(parsePieces({ ...ok, pieces: { '0': 'ABCDEF012345' } })).toBeUndefined();
    expect(parsePieces({ ...ok, pieces: { a: 'abcdef012345' } })).toBeUndefined();
    expect(parsePieces(null)).toBeUndefined();
    expect(pieceOf(ok, 0)).toBe('abcdef012345');
    expect(pieceOf(ok, 1)).toBeUndefined();
    expect(pieceOf(undefined, 0)).toBeUndefined();
  });
});
