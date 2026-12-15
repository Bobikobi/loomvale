import { describe, expect, test } from 'vitest';
import openingsFile from '../painted/valley-v1.openings.json';
import piecesFile from '../painted/valley-v1.pieces.json';
import { parseOpenings, shinePanes } from '../src/painted-openings';
import { parsePieces } from '../src/painted-pieces';
import { PLACED_HOUSES, TYPED_PANES } from './valley-lamps';

const file = parseOpenings(openingsFile, 'valley-v1')!;
const pieces = parsePieces(piecesFile, 'valley-v1');
const all = Object.values(file.openings).flat();

describe('the valley\'s openings file', () => {
  test('it reads, and holds the 12 windows and 6 doors the reading of the valley found', () => {
    expect(file).toBeDefined();
    expect(all.filter((o) => o.kind === 'window')).toHaveLength(12);
    expect(all.filter((o) => o.kind === 'door')).toHaveLength(6);
  });

  test('the glass panes are the 9 typed rectangles exactly, in the sheen\'s order; the 3 windows lit by their picture carry no place', () => {
    expect(shinePanes(file, pieces, PLACED_HOUSES)).toEqual(TYPED_PANES);
    expect(all.filter((o) => o.kind === 'window' && o.pane === undefined)).toHaveLength(3);
    expect(all.filter((o) => o.pane !== undefined).map((o) => o.pane).sort((a, b) => a! - b!)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  test('a land with no file, or no pieces file, has no panes; a pane follows its piece to a new corner', () => {
    expect(shinePanes(undefined, pieces, PLACED_HOUSES)).toEqual([]);
    expect(shinePanes(file, undefined, PLACED_HOUSES)).toEqual([]);
    const moved = PLACED_HOUSES.map((o) => (o.i === 24 ? { ...o, x0: o.x0 + 1 } : o));
    expect(shinePanes(file, pieces, moved)[0]).toEqual([TYPED_PANES[0]![0] + 1, TYPED_PANES[0]![1], TYPED_PANES[0]![2], TYPED_PANES[0]![3]]);
  });
});

describe('parseOpenings', () => {
  const good = { kind: 'window', box: [1, 2, 5, 6], step: null, face: 's', state: 'closed', pane: 0 };
  const raw = (rows: unknown[], extra: Record<string, unknown> = {}) => ({ format: 1, scene: 'x', openings: { '0123456789ab': rows, ...extra } });

  test('a bad row or a bad piece id is trimmed, the rest of the land stays', () => {
    const p = parseOpenings(raw([good, { ...good, kind: 'portal' }, { ...good, box: [5, 2, 1, 6] }, { ...good, pane: -1 }, { ...good, step: [1] }], { nothex: [good], '0123456789ac': 'no' }), 'x')!;
    expect(Object.keys(p.openings)).toEqual(['0123456789ab']);
    expect(p.openings['0123456789ab']).toEqual([good]);
  });

  test('a pane on anything but a window, and a place in the pane list taken twice, are trimmed: no two panes tie', () => {
    const second = { ...good, box: [10, 2, 14, 6], pane: 1 };
    const p = parseOpenings(raw([good, { ...good, kind: 'door', pane: 2 }, { ...second, pane: 0 }, second]), 'x')!;
    expect(p.openings['0123456789ab']).toEqual([good, second]);
    const across = parseOpenings(raw([good], { '0123456789ac': [{ ...good, pane: 0 }, second] }), 'x')!;
    expect(across.openings['0123456789ac']).toEqual([second]);
  });

  test('a file that is not the land\'s, or has no table, is refused as a whole', () => {
    expect(parseOpenings(raw([good]), 'y')).toBeUndefined();
    expect(parseOpenings({ format: 2, scene: 'x', openings: {} }, 'x')).toBeUndefined();
    expect(parseOpenings({ format: 1, scene: 'x' }, 'x')).toBeUndefined();
    expect(parseOpenings(null)).toBeUndefined();
  });
});
