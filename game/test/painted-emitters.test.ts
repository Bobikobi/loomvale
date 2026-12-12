import { describe, expect, test } from 'vitest';
import emittersFile from '../painted/valley-v1.emitters.json';
import piecesFile from '../painted/valley-v1.pieces.json';
import shineData from '../src/painted-shine.json';
import { lampHeads, parseEmitters } from '../src/painted-emitters';
import { parsePieces } from '../src/painted-pieces';

/**
 * The valley's 9 lamp posts as the land's scene.json (sha256 c78778b1..., painted-store-1) places them: scene number, the piece's corner. A new cut renumbers them; the file
 * names them by piece id, so what this pins is the arithmetic, not the numbers: the lamp list written from the emitters is the list painted-shine.json held (#1204, #1265).
 */
const PLACED = [
  { i: 8, x0: 1293, y0: 6 }, { i: 11, x0: 997, y0: 10 }, { i: 12, x0: 1092, y0: 12 }, { i: 60, x0: 1494, y0: 83 }, { i: 73, x0: 762, y0: 117 },
  { i: 93, x0: 1332, y0: 167 }, { i: 94, x0: 1523, y0: 168 }, { i: 100, x0: 996, y0: 212 }, { i: 101, x0: 1098, y0: 213 },
];
/** painted-shine.json's `lamps` as they stood on develop before the emitters took them (x, y of the lit glass, the post's foot row), in scene px. */
const TYPED: [number, number, number][] = [[779, 135, 170], [1099, 27, 70], [1010, 232, 269], [1102, 232, 269], [1320, 20, 62], [1502, 100, 140], [1340, 184, 250], [1533, 185, 250], [1008, 27, 71]];

const emitters = parseEmitters(emittersFile, 'valley-v1')!;
const pieces = parsePieces(piecesFile, 'valley-v1')!;
const byX = (a: number[], b: number[]): number => a[0]! - b[0]! || a[1]! - b[1]!;

describe('the valley\'s emitters (objlib step 2)', () => {
  test('the file is the land\'s: 9 lamps, each of a piece the pieces file names, the light\'s point inside its lit box', () => {
    expect(emitters).toBeDefined();
    expect(Object.keys(emitters.emitters)).toHaveLength(9);
    const named = new Set(Object.values(pieces.pieces));
    for (const [id, list] of Object.entries(emitters.emitters)) {
      expect(named.has(id), id).toBe(true);
      for (const e of list) {
        expect(e).toMatchObject({ row: 'lamp', drawn: 'lit' });
        const [bx, by, bw, bh] = e.box;
        expect(e.at[0] >= bx && e.at[0] < bx + bw && e.at[1] >= by && e.at[1] < by + bh, `${id} at ${e.at} in box ${e.box}`).toBe(true);
        expect(e.foot_piece).toBeGreaterThanOrEqual(e.foot);
      }
    }
  });

  test('the lamp list the engine derives equals the 9 typed triples exactly, byte for byte', () => {
    const heads = lampHeads(emitters, pieces, PLACED);
    expect(heads).toHaveLength(9);
    expect([...heads].sort(byX)).toEqual([...TYPED].sort(byX));
    // each lamp's pool row is the typed one, not the piece's own lowest row (foot_piece differs by 0 to 5 px: a finding for its own change, with a picture)
    expect(Object.values(emitters.emitters).map((l) => l[0]!.foot_piece - l[0]!.foot).sort()).toEqual([0, 1, 1, 2, 2, 3, 4, 5, 5]);
  });

  test('in scene-number order, whatever order the objects arrive in; a land without either file has no lamp', () => {
    expect(lampHeads(emitters, pieces, [...PLACED].reverse())).toEqual(lampHeads(emitters, pieces, PLACED));
    expect(lampHeads(undefined, pieces, PLACED)).toEqual([]);
    expect(lampHeads(emitters, undefined, PLACED)).toEqual([]);
    expect(lampHeads(emitters, pieces, PLACED.filter((o) => o.i !== 60))).toHaveLength(8);
  });

  test('painted-shine.json no longer holds the lamps, the panes stay', () => {
    const v = (shineData as unknown as Record<string, { windows: unknown[]; lamps?: unknown }>)['valley-v1']!;
    expect(v.lamps).toBeUndefined();
    expect(v.windows).toHaveLength(9);
  });

  test('a file that is not the land\'s, or whose light has a shape the reader does not know, is refused', () => {
    expect(parseEmitters(emittersFile, 'other')).toBeUndefined();
    expect(parseEmitters({ format: 2, scene: 'valley-v1', emitters: {} })).toBeUndefined();
    expect(parseEmitters({ format: 1, scene: 'valley-v1', emitters: { nothex: [] } })).toBeUndefined();
    const id = Object.keys(emitters.emitters)[0]!;
    const e = emitters.emitters[id]![0]!;
    expect(parseEmitters({ format: 1, scene: 'valley-v1', emitters: { [id]: [{ ...e, row: 'sun' }] } })).toBeUndefined();
    expect(parseEmitters({ format: 1, scene: 'valley-v1', emitters: { [id]: [{ ...e, at: [1.5, 2] }] } })).toBeUndefined();
    expect(parseEmitters({ format: 1, scene: 'valley-v1', emitters: { [id]: [e] } })).toBeDefined();
  });
});
