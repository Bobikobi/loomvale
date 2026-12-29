import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { type Pieces, parsePieces, pieceOf } from '../src/painted-pieces.js';
import { parseRests } from '../src/painted-rests.js';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')) as T;

describe('the land file that names each object by its picture', () => {
  const file = parsePieces(read('game/painted/valley-v1.pieces.json'), 'valley-v1');

  test("the valley's file is the file: one 12-hex id for every number 0 to 662 (652 the lamp post the mend split from house 403, 653 to 659 the pieces the whole cuts parted, 660 to 662 the lake hut’s lamp post, table and front fence)", () => {
    expect(file).toBeDefined();
    expect(Object.keys(file!.pieces).map(Number).sort((a, b) => a - b)).toEqual(Array.from({ length: 663 }, (_, i) => i));
  });

  test("every number the land's woods name has an id, and every id its rests name is one of the file's", () => {
    const woods = read<{ trees: { src: number | string }[] }>('game/painted/valley-v1.woods.json');
    // a tree drawn for the land (the low pines) names its drawing, not a piece of the painting
    const named = woods.trees.map((t) => t.src).filter((i) => typeof i === 'number');
    expect(named.length).toBeGreaterThan(0);
    for (const i of named) expect(pieceOf(file, i), `number ${i}`).toMatch(/^[0-9a-f]{12}$/);
    const rests = parseRests(read('game/painted/valley-v1.rests.json'), 'valley-v1')!;
    const known = new Set(Object.values(file!.pieces));
    const sorted = [...rests.lying, ...rests.embedded, ...(rests.hearth?.pieces ?? [])];
    expect(sorted.length).toBe(59);
    for (const id of sorted) expect(known.has(id), id).toBe(true);
  });

  test('a file that is not the file is refused, and a missing file or number answers undefined', () => {
    const ok: Pieces = { format: 1, scene: 's', pieces: { '0': 'abcdef012345' } };
    expect(parsePieces(ok)).toEqual(ok);
    expect(parsePieces({ ...ok, format: 2 })).toBeUndefined();
    expect(parsePieces({ ...ok, pieces: { '0': 'ABCDEF012345' } })).toBeUndefined();
    expect(parsePieces({ ...ok, pieces: { a: 'abcdef012345' } })).toBeUndefined();
    expect(parsePieces(null)).toBeUndefined();
    expect(parsePieces(ok, 's')).toEqual(ok);
    expect(parsePieces(ok, 'other')).toBeUndefined();
    expect(parsePieces({ ...ok, pieces: ['abcdef012345'] })).toBeUndefined();
    expect(pieceOf(ok, 0)).toBe('abcdef012345');
    expect(pieceOf(ok, 1)).toBeUndefined();
    expect(pieceOf(undefined, 0)).toBeUndefined();
  });
});
