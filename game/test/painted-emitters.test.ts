import { describe, expect, test } from 'vitest';
import emittersFile from '../painted/valley-v1.emitters.json';
import piecesFile from '../painted/valley-v1.pieces.json';
import { existsSync } from 'node:fs';
import { drawsLight, lampHeads, parseEmitters } from '../src/painted-emitters';
import { parsePieces } from '../src/painted-pieces';
import { PLACED, TYPED } from './valley-lamps';

const emitters = parseEmitters(emittersFile, 'valley-v1')!;
const pieces = parsePieces(piecesFile, 'valley-v1')!;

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

  test('the lamp list the engine derives equals the 9 typed triples exactly, byte for byte and in their order', () => {
    expect(lampHeads(emitters, pieces, PLACED)).toEqual(TYPED);
    // each lamp's pool row is the typed one, not the piece's own lowest row (foot_piece differs by 0 to 5 px: a finding for its own change, with a picture)
    expect(Object.values(emitters.emitters).map((l) => l[0]!.foot_piece - l[0]!.foot).sort()).toEqual([0, 1, 1, 2, 2, 3, 4, 5, 5]);
  });

  test('the file carries the order: the 9 ids once each, and the order bites (scene-number order lists another sequence)', () => {
    expect(emitters.order).toHaveLength(9);
    expect([...emitters.order!].sort()).toEqual(Object.keys(emitters.emitters).sort());
    const withoutOrder = lampHeads({ ...emitters, order: undefined }, pieces, PLACED);
    expect(withoutOrder).not.toEqual(TYPED);
    expect([...withoutOrder].sort()).toEqual([...TYPED].sort());
  });

  test('pieces no order names come in scene-number order, whatever order the objects arrive in; a land without either file has no lamp', () => {
    expect(lampHeads(emitters, pieces, [...PLACED].reverse())).toEqual(lampHeads(emitters, pieces, PLACED));
    expect(lampHeads(undefined, pieces, PLACED)).toEqual([]);
    expect(lampHeads(emitters, undefined, PLACED)).toEqual([]);
    expect(lampHeads(emitters, pieces, PLACED.filter((o) => o.i !== 60))).toHaveLength(8);
  });

  test('painted-shine.json is gone: the lamps are the emitters\' and the panes the openings\'', () => {
    expect(existsSync(new URL('../src/painted-shine.json', import.meta.url))).toBe(false);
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
    expect(parseEmitters({ format: 1, scene: 'valley-v1', emitters: { [id]: [e] }, order: [id] })).toBeDefined();
  });

  test('a stale or malformed order never costs the lights: it is trimmed to the file\'s own pieces, once each', () => {
    const id = Object.keys(emitters.emitters)[0]!;
    const one = (order: unknown) => parseEmitters({ format: 1, scene: 'valley-v1', emitters: { [id]: emitters.emitters[id] }, order })!;
    expect(one([id, id, '0123456789ab', 7]).order).toEqual([id]);
    expect(one('x').order).toBeUndefined();
    expect(one(undefined).order).toBeUndefined();
    expect(lampHeads(one(['0123456789ab']), pieces, PLACED)).toHaveLength(1);
  });
});

describe('the pieces that are a lamp\'s post (#1204, the lamp line)', () => {
  test('exactly the 9 lamp pieces draw a light of their own; a house (its window light stands at its foot too), any other piece or a land with no file draws none', () => {
    const lit = Object.keys(pieces.pieces).map(Number).filter((i) => drawsLight(emitters, pieces, i));
    expect(lit).toHaveLength(9);
    expect(lit.map((i) => pieces.pieces[String(i)]).sort()).toEqual(Object.keys(emitters.emitters).sort());
    // the town's houses at scene 18 and 24 carry lit windows, not emitters
    expect(drawsLight(emitters, pieces, 18)).toBe(false);
    expect(drawsLight(emitters, pieces, 24)).toBe(false);
    expect(drawsLight(undefined, pieces, lit[0]!)).toBe(false);
    expect(drawsLight(emitters, undefined, lit[0]!)).toBe(false);
  });
});
