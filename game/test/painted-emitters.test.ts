import { describe, expect, test } from 'vitest';
import emittersFile from '../painted/valley-v1.emitters.json';
import piecesFile from '../painted/valley-v1.pieces.json';
import { existsSync } from 'node:fs';
import { chimneyTops, drawsLight, lampHeads, parseEmitters } from '../src/painted-emitters';
import { parsePieces } from '../src/painted-pieces';
import { PLACED, TYPED } from './valley-lamps';

const PLACED_HOUSE = { i: 18, x0: 300, y0: 200 };
const emitters = parseEmitters(emittersFile, 'valley-v1')!;
const pieces = parsePieces(piecesFile, 'valley-v1')!;
/** the piece ids that hold a lamp (the file also holds the houses' chimney rows, which are no lights and have no place in the order) */
const lampPieces = Object.entries(emitters.emitters).filter(([, list]) => list.some((e) => e.row === 'lamp')).map(([id]) => id).sort();

describe('the valley\'s emitters (objlib step 2)', () => {
  test('the file is the land\'s: one emitter per lit lamp piece, the light\'s point inside its lit box', () => {
    expect(emitters).toBeDefined();
    const lamps = Object.entries(emitters.emitters).filter(([, list]) => list.some((e) => e.row === 'lamp'));
    expect(lamps.map(([id]) => id).sort()).toEqual(PLACED.map(({ id }) => id).sort());
    const named = new Set(Object.values(pieces.pieces));
    for (const [id, list] of Object.entries(emitters.emitters)) {
      expect(named.has(id), id).toBe(true);
      const lampRows = list.filter((r) => r.row === 'lamp');
      if (lampRows.length) expect(lampRows, id).toHaveLength(1);
      for (const e of lampRows) {
        expect(e).toMatchObject({ row: 'lamp', drawn: 'lit' });
        const [bx, by, bw, bh] = e.box;
        expect(e.at[0] >= bx && e.at[0] < bx + bw && e.at[1] >= by && e.at[1] < by + bh, `${id} at ${e.at} in box ${e.box}`).toBe(true);
        expect(e.foot_piece).toBeGreaterThanOrEqual(e.foot);
      }
    }
  });

  test('the lamp list the engine derives equals the recorded triples in order', () => {
    expect(lampHeads(emitters, pieces, PLACED)).toEqual(TYPED);
    // each lamp's pool row is the typed one, not the piece's own lowest row (foot_piece differs by 0 to 5 px: a finding for its own change, with a picture)
    expect(Object.values(emitters.emitters).filter((l) => l[0]!.row === 'lamp').map((l) => l[0]!.foot_piece - l[0]!.foot).sort()).toEqual([0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 5]);
  });

  test('the file carries each lamp id once in sheen order, which differs from scene-number order', () => {
    expect(emitters.order).toHaveLength(PLACED.length);
    expect([...emitters.order!].sort()).toEqual(lampPieces);
    const withoutOrder = lampHeads({ ...emitters, order: undefined }, pieces, PLACED);
    expect(withoutOrder).not.toEqual(TYPED);
    expect([...withoutOrder].sort()).toEqual([...TYPED].sort());
  });

  test('pieces no order names come in scene-number order, whatever order the objects arrive in; a land without either file has no lamp', () => {
    expect(lampHeads(emitters, pieces, [...PLACED].reverse())).toEqual(lampHeads(emitters, pieces, PLACED));
    expect(lampHeads(undefined, pieces, PLACED)).toEqual([]);
    expect(lampHeads(emitters, undefined, PLACED)).toEqual([]);
    expect(lampHeads(emitters, pieces, PLACED.filter((o) => o.i !== 60))).toHaveLength(PLACED.length - 1);
  });

  test('painted-shine.json is gone: the lamps are the emitters\' and the panes the openings\'', () => {
    expect(existsSync(new URL('../src/painted-shine.json', import.meta.url))).toBe(false);
  });

  test('a file that is not the land\'s is refused', () => {
    expect(parseEmitters(emittersFile, 'other')).toBeUndefined();
    expect(parseEmitters({ format: 2, scene: 'valley-v1', emitters: {} })).toBeUndefined();
    expect(parseEmitters({ format: 1, scene: 'valley-v1', emitters: [] })).toBeUndefined();
    const id = lampPieces[0]!;
    const e = emitters.emitters[id]![0]!;
    expect(parseEmitters({ format: 1, scene: 'valley-v1', emitters: { [id]: [e] } })).toBeDefined();
    expect(parseEmitters({ format: 1, scene: 'valley-v1', emitters: { [id]: [e] }, order: [id] })).toBeDefined();
  });

  test('a row of a kind or shape the reader does not know costs itself alone, never the lamps', () => {
    const [first, second] = lampPieces as [string, string];
    const e = emitters.emitters[first]![0]!;
    const bad = [{ ...e, row: 'sun' }, { ...e, at: [1.5, 2] }, { ...e, drawn: 'glowing' }, null];
    const read = parseEmitters({ ...emittersFile, emitters: { ...emittersFile.emitters, [first]: [e, ...bad], nothex: [e], ffffffffffff: 'not a list' } }, 'valley-v1')!;
    expect(read.emitters[first]).toEqual([e]);
    expect(Object.keys(read.emitters).sort()).toEqual(Object.keys(emitters.emitters).sort());
    expect(lampHeads(read, pieces, PLACED)).toEqual(TYPED);
    // a piece whose rows are all unknown is not listed, and nothing else moves
    const without = parseEmitters({ ...emittersFile, emitters: { ...emittersFile.emitters, [second]: [{ ...e, row: 'sun' }] } }, 'valley-v1')!;
    expect(without.emitters[second]).toBeUndefined();
    expect(lampHeads(without, pieces, PLACED)).toHaveLength(PLACED.length - 1);
    expect(without.order).toHaveLength(PLACED.length - 1);
  });

  test('a stale or malformed order never costs the lights: it is trimmed to the file\'s own pieces, once each', () => {
    const id = lampPieces[0]!;
    const one = (order: unknown) => parseEmitters({ format: 1, scene: 'valley-v1', emitters: { [id]: emitters.emitters[id] }, order })!;
    expect(one([id, id, '0123456789ab', 7]).order).toEqual([id]);
    expect(one('x').order).toBeUndefined();
    expect(one(undefined).order).toBeUndefined();
    expect(lampHeads(one(['0123456789ab']), pieces, PLACED)).toHaveLength(1);
  });
});

describe('the pieces that are a lamp\'s post (#1204, the lamp line)', () => {
  test('the lit lamp pieces draw a light of their own; houses and a land with no file draw none', () => {
    const lit = Object.keys(pieces.pieces).map(Number).filter((i) => drawsLight(emitters, pieces, i));
    expect(lit).toHaveLength(PLACED.length);
    expect(lit.map((i) => pieces.pieces[String(i)]).sort()).toEqual(lampPieces);
    // the town's houses at scene 18 and 24 carry lit windows, not emitters
    expect(drawsLight(emitters, pieces, 18)).toBe(false);
    expect(drawsLight(emitters, pieces, 24)).toBe(false);
    expect(drawsLight(undefined, pieces, lit[0]!)).toBe(false);
    expect(drawsLight(emitters, undefined, lit[0]!)).toBe(false);
  });
});

describe('a chimney row (the painted air\'s smoke, #1307)', () => {
  const house = pieces.pieces['18']!;
  const chimney = { row: 'chimney', box: [10, 4, 8, 4], at: [14, 4], foot: 90, foot_piece: 92, drawn: 'dark' };
  const read = parseEmitters({ ...emittersFile, emitters: { ...emittersFile.emitters, [house]: [chimney] } }, 'valley-v1')!;

  test('is read, and lists each placed house\'s top with its own ground row, in scene px', () => {
    const at = PLACED_HOUSE;
    expect(chimneyTops(read, pieces, [at])).toEqual([[at.x0 + 14, at.y0 + 4, at.y0 + 90, house]]);
    expect(chimneyTops(emitters, pieces, PLACED)).toEqual([]);
    expect(chimneyTops(undefined, pieces, [at])).toEqual([]);
  });

  test('gives no light: the house is no lamp post and the lamps are as before', () => {
    expect(drawsLight(read, pieces, 18)).toBe(false);
    expect(lampHeads(read, pieces, [...PLACED, PLACED_HOUSE])).toEqual(TYPED);
  });
});

describe('the valley\'s chimneys (objlib, the atmosphere step\'s smoke points)', () => {
  // the four houses whose picture draws a stack, placed as the land's scene.json places them: scene number, the piece's corner
  const STACKS = [{ i: 162, x0: 1940, y0: 521 }, { i: 359, x0: 69, y0: 902 }, { i: 403, x0: 1894, y0: 988 }, { i: 67, x0: 1518, y0: 0 }];
  const chimneys = Object.entries(emitters.emitters).filter(([, list]) => list.some((e) => e.row === 'chimney'));

  test('four houses carry one chimney row each: dark, no light, the smoke point inside the stack\'s box and its own foot row beside', () => {
    expect(chimneys).toHaveLength(4);
    const named = new Set(Object.values(pieces.pieces));
    for (const [id, list] of chimneys) {
      expect(named.has(id), id).toBe(true);
      expect(list).toHaveLength(1);
      const e = list[0]!;
      expect(e).toMatchObject({ row: 'chimney', drawn: 'dark' });
      const [bx, by, bw, bh] = e.box;
      expect(e.at[0] >= bx && e.at[0] < bx + bw && e.at[1] >= by && e.at[1] < by + bh, `${id} at ${e.at} in box ${e.box}`).toBe(true);
      expect(e.foot).toBe(e.foot_piece);
    }
  });

  test('the smoke points the engine derives are the four stacks\' tops in scene px, each with its house\'s own ground row (the scene\'s foot row of the piece), byte for byte', () => {
    expect(chimneyTops(emitters, pieces, STACKS)).toEqual(
      [[1990, 529, 586], [127, 908, 1030], [2008, 990, 1139], [1615, 37, 162]].map((top, k) => [...top, pieces.pieces[String(STACKS[k]!.i)]]));
    expect(chimneyTops(emitters, pieces, [...STACKS].reverse())).toHaveLength(4);
  });

  test('the houses with no stack drawn give none, and the chimneys change no lamp and no light', () => {
    const noStack = [{ i: 0, x0: 908, y0: 1 }, { i: 3, x0: 1352, y0: 1 }, { i: 18, x0: 1113, y0: 1 }, { i: 24, x0: 771, y0: 1 }, { i: 85, x0: 809, y0: 144 }];
    expect(chimneyTops(emitters, pieces, noStack)).toEqual([]);
    expect(lampHeads(emitters, pieces, [...PLACED, ...STACKS])).toEqual(TYPED);
    for (const { i } of STACKS) expect(drawsLight(emitters, pieces, i), `piece ${i}`).toBe(false);
  });
});
