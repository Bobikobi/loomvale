/**
 * The figure before and behind everything drawn on the painted valley, standing and in a jump, under the scene's own draw order (helpers/figure-land.ts). Measures that know no place (helpers/figure-sweep.ts): what she stands before
 * does not cover her, what she stands behind is under nothing of her and under no shadow, and where things hide her head the window opens it. Half the places and a fourth of the jumps, the same ones each time; `SWEEP_FULL=1` asks all.
 */
import { describe, expect, test, vi } from 'vitest';
import { type Undone, figureLand } from './helpers/figure-land';
import { type Fault, type Kind, type PlaceOptions, type Placed, placed } from './helpers/figure-sweep';
import { valleyGround } from './helpers/valley-ground';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const FULL = process.env.SWEEP_FULL === '1';
const SEED = 20270102;

const OVER = 'it is drawn over her while her feet stand before it';
const HANGS = 'her feet are before its foot and what stands out from it above covers her';
const POST = 'her feet and its foot are nearly on one row, and the post covers her side';
const PARTS = 'one drawing with parts on several rows: she is before one and behind another, and the sweep reads one side for the whole';
const FERNS = 'ferns at its foot are drawn lower than its trunk';
const TREE = 'a tree filed under rocks, with no trunk row: its crown is read as a low thing';
const CROWN = 'she stands just before the trunk and the crown covers her';
/** What the sweep finds on the valley as it is (2.1.2027), by drawing: the tile of the worst, the most it measured under each kind, and what it is. One that is mended comes off: the full run says so. */
const KNOWN: Readonly<Record<string, { tile: string; n: Partial<Record<Kind, number>>; why: string }>> = {
  '14e809d876cb': { tile: '9,12', n: { front: 29 }, why: `the stone bridge beside the beach: ${HANGS}` },
  '1b98c4ba0ec9': { tile: '12,7', n: { front: 86 }, why: `a bush west of the town's wall: ${OVER}` },
  '2a86a1abd523': { tile: '11,14', n: { front: 45, jump: 56 }, why: `two rocks by the south shore: ${OVER}` },
  '3420adab4111': { tile: '26,8', n: { front: 81, place: 59 }, why: `a crate behind the town's east house: ${OVER}` },
  '3d48bf49e914': { tile: '20,6', n: { front: 65 }, why: `the lean-to's roof: ${HANGS}` },
  '66e2d0f99684': { tile: '19,13', n: { front: 63, through: 23, 'jump-through': 62 }, why: `the ruined corner; its west end also lies over feet that stand before it: ${PARTS}` },
  '6d8881128304': { tile: '14,6', n: { front: 27 }, why: `the blue house's eave: ${HANGS}` },
  '6ea03173f25e': { tile: '26,7', n: { front: 78, place: 44 }, why: `the east house's flower shelf: ${HANGS}` },
  '767dc5367b80': { tile: '16,6', n: { front: 34 }, why: `a street lamp: ${POST}` },
  '80c8b0ee52b2': { tile: '30,24', n: { front: 61, jump: 59 }, why: `the well and the fence round it: ${PARTS}` },
  '8c367f30fae5': { tile: '26,8', n: { front: 34, place: 33 }, why: `a barrel at the east house: ${OVER}` },
  '91ac0e67063b': { tile: '24,7', n: { front: 69, jump: 26 }, why: `the stall's awning: ${HANGS}` },
  'ae0c9a7838a0': { tile: '19,27', n: { front: 21, jump: 41 }, why: `a stump and the stone by it: ${OVER}` },
  'bf4c46782006': { tile: '29,33', n: { front: 70 }, why: `the fir before the standing stones: ${OVER}` },
  'daa0ff355dc4': { tile: '22,13', n: { front: 40, jump: 49 }, why: `the broken arch and its column: ${PARTS}` },
  'dc65d22681c3': { tile: '21,6', n: { front: 51 }, why: `a street lamp: ${POST}` },
  'dfb92bd4870d': { tile: '24,6', n: { front: 84 }, why: `a flower box: ${OVER}` },
  'e66e34a1cb96': { tile: '31,16', n: { front: 81 }, why: `the rocks by the lake: ${OVER}` },
  'f26639113d5b': { tile: '16,28', n: { behind: 34 }, why: `a fir: ${FERNS}` },
  '30c52d920e71': { tile: '22,18', n: { jump: 36 }, why: `the fallen blocks at the long wall: ${PARTS}` },
  '64f30154408a': { tile: '26,19', n: { jump: 87, 'jump-through': 83 }, why: `the long wall's columns and heaps: ${PARTS}` },
  '99d16a821ea1': { tile: '18,32', n: { jump: 49 }, why: `the heap of broken stone: ${PARTS}` },
  'a10c0da12af2': { tile: '28,16', n: { jump: 44, 'jump-through': 49 }, why: `the walled garden: ${PARTS}` },
  'ab51e77660d5': { tile: '15,19', n: { jump: 26 }, why: `the camp's logs: ${PARTS}` },
  '0dc55a249c80': { tile: '22,16', n: { through: 52, 'jump-through': 43 }, why: `the ring of stones: ${PARTS}` },
  '1a9f7ab146fa': { tile: '33,22', n: { place: 25 }, why: `the lantern on its post: ${HANGS}` },
  '1da67dc20b43': { tile: '31,14', n: { place: 24 }, why: `the red cottage and its barrel: ${PARTS}` },
  'b3adc4eff571': { tile: '38,32', n: { place: 51 }, why: `a bush at the tower's foot: ${OVER}` },
  'b57970513831': { tile: '22,6', n: { place: 39 }, why: `the long house's front: ${OVER}` },
  'e5bb526dd8ae': { tile: '23,33', n: { place: 21 }, why: `a boulder in the south wood: ${OVER}` },
  '3570431a75db': { tile: '15,15', n: { place: 46 }, why: TREE },
  'e10ce596eb80': { tile: '12,15', n: { place: 58, jump: 53 }, why: TREE },
  'ce6a502bd3d6': { tile: '21,27', n: { place: 25 }, why: TREE },
  '5de728f05ad9': { tile: '19,24', n: { place: 23 }, why: CROWN },
  'eb6c4cc73165': { tile: '7,6', n: { place: 34 }, why: CROWN },
};
const known = (f: Fault): boolean => f.n <= (KNOWN[f.id]?.n[f.kind] ?? 0);
const swept = (undone: Undone = {}, options: PlaceOptions = {}): Placed => { const ground = valleyGround(); return placed(ground, figureLand(ground, 'core/human', undone), options); };
const told = (f: Fault): string => `${f.kind} ${f.id}: ${f.n} at ${f.at}`;

test('nothing she stands before covers her, nothing she stands behind is under her or her shadow, and the window opens her head', () => {
  const got = swept({}, FULL ? {} : { seed: SEED });
  expect(got.things, 'the things she was stood at').toBeGreaterThan(300);
  expect(got.places, 'the places').toBeGreaterThan(5000);
  expect(got.heads, 'the hidden heads').toBeGreaterThan(500);
  expect(got.beasts, 'the walls under another body\'s shadow').toBeGreaterThan(80);
  expect(got.jumps, 'the jumps').toBeGreaterThan(800);
  expect(got.faults.filter((f) => !known(f)).map(told)).toEqual([]);
  if (FULL) expect(Object.entries(KNOWN).flatMap(([id, { n }]) => Object.keys(n).map((k) => `${k} ${id}`)).filter((k) => !got.faults.some((f) => k === `${f.kind} ${f.id}`)), 'mended: take it off').toEqual([]);
}, 600_000);

describe('what was wrong once is found', () => {
  const without = (...ids: string[]) => (pieces: Record<string, unknown>): void => { for (const id of ids) delete pieces[id]; };
  /** the mend that is undone, the tiles looked at, and what is found there: the kind, the drawing or the wall's column, and at least how much */
  const cases: [string, Undone, [number, number, number, number], Kind, string, number][] = [
    ['a ruin read with its heap on a row too low (#1779)', { stands: (p) => { p['64f30154408a'] = { base: [[0, 105], [200, 105]], parts: [{ box: [12, 102, 132, 156], ground: 150 }, { box: [148, 110, 213, 143], ground: 140 }, { box: [83, 17, 110, 102], ground: 101 }, { box: [143, 14, 172, 68], ground: 66 }, { box: [172, 2, 200, 57], ground: 57 }, { box: [30, 12, 125, 38], ground: 38 }], flat: [[[30, 39], [172, 39], [172, 94], [30, 94]]] }; } }, [26, 17, 29, 20], 'front', '64f30154408a', 40],
    ['a rock with no reading of where it stands (#1880)', { stands: without('aa4924da2c16') }, [14, 22, 17, 25], 'place', 'aa4924da2c16', 50],
    ['a fence and a boulder with none (#1804)', { stands: without('2b793c977061', 'a6b152951221') }, [30, 23, 33, 26], 'front', 'a6b152951221', 50],
    ['a stone that lies flat and has no line (#1844)', { heights: false }, [16, 31, 20, 34], 'front', '99d16a821ea1', 60],
    ['her shadow on the face of the wall she stands behind (#1133)', { shadows: 'hers' }, [11, 7, 14, 9], 'shadow', '11,3', 200],
    ['another body\'s shadow on it (#1246)', { shadows: 'others' }, [11, 7, 14, 9], 'other-shadow', '11,3', 200],
    ['a jump along a fence sorted by the ground under it (#2081)', { air: false }, [30, 23, 33, 26], 'jump', '2b793c977061', 25],
    ['the window asked with the body of another sheet (#2203)', { walkPoints: true }, [32, 21, 35, 25], 'window', '1a9f7ab146fa', 50],
    ['the window cut for a smaller figure (#1798)', { figK: 0.698 }, [15, 16, 18, 19], 'window', '36e38ba732ae', 60],
  ];
  test.each(cases)('%s', (_name, undone, tiles, kind, id, least) => {
    const box = tiles.map((t) => t * 64) as [number, number, number, number];
    const worst = (faults: readonly Fault[]): number => Math.max(0, ...faults.filter((f) => f.kind === kind && f.id === id).map((f) => f.n));
    expect(worst(swept({}, { box }).faults), 'as it is now').toBe(0);
    expect(worst(swept(undone, { box }).faults), 'undone').toBeGreaterThanOrEqual(least);
  }, 60_000);
});
