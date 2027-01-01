import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { CAMP_SPOTS } from '../../kernel/src/world.js';
import { lampHeads, parseEmitters } from '../src/painted-emitters.js';
import { type Pieces, parsePieces } from '../src/painted-pieces.js';
import { LIP, type Rests, cutLip, hearthAlpha, hearthSpot, lipHeights, lostRests, paintsProp, parseRests, restOf, ringFireSpot, sunkPieces } from '../src/painted-rests.js';
import { PLACED } from './valley-lamps.js';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')) as T;
const valleyRests = (): Rests => parseRests(read('game/painted/valley-v1.rests.json'), 'valley-v1')!;
const valleyPieces = (): Pieces => parsePieces(read('game/painted/valley-v1.pieces.json'), 'valley-v1')!;

describe("the land's painted fire ring and the camp's fire are one place", () => {
  const rests = valleyRests();
  const pieces = valleyPieces();
  const numberOf = (id: string): number => Number(Object.keys(pieces.pieces).find((i) => pieces.pieces[i] === id));

  test('the ring shows while no fire stands, and gives way to the fire built on it', () => {
    expect(rests.hearth!.pieces).toHaveLength(2);
    for (const id of rests.hearth!.pieces) {
      const ring = numberOf(id);
      expect(hearthAlpha(rests, pieces, ring, false)).toBe(1);
      expect(hearthAlpha(rests, pieces, ring, true)).toBe(0);
      expect(hearthAlpha(undefined, pieces, ring, true)).toBe(1);
      expect(hearthAlpha(rests, undefined, ring, true)).toBe(1);
    }
    expect(hearthAlpha(rests, pieces, numberOf(rests.lying[0]!), true)).toBe(1);
  });

  test('the fire moves onto the ring only when the ring can step aside', () => {
    expect(hearthSpot(rests, pieces)).toEqual(rests.hearth!.foot);
    expect(lostRests(rests, pieces)).toEqual([]);
    // no pieces file, or a new cut without one of the ring's pictures: the painted ring stays drawn, so the fire keeps its tile
    expect(hearthSpot(rests, undefined)).toBeUndefined();
    expect(lostRests(rests, undefined)).toHaveLength(58);
    const gone = rests.hearth!.pieces[0]!;
    const recut: Pieces = { ...pieces, pieces: { ...pieces.pieces, [String(numberOf(gone))]: '000000000000' } };
    expect(hearthSpot(rests, recut)).toBeUndefined();
    expect(lostRests(rests, recut)).toEqual([gone]);
  });

  test('logs and flame stand in the ring only on a land that holds it whole, known by its two pieces at the sizes the file names', () => {
    const { sizes, fire } = rests.hearth!.whole!;
    const [a, c] = rests.hearth!.pieces.map(numberOf) as [number, number];
    const land = (...at: [number, [number, number]][]) => at.map(([i, [w, h]]) => ({ i, w, h, fy: i === a ? 886 : 887 }));
    expect(ringFireSpot(rests, pieces, land([a, sizes[0]!], [c, sizes[1]!]))).toEqual({ at: fire, behind: 886 });
    // the ring cut to its two sides, front and back stones gone: the kit's fire brings its own
    expect(ringFireSpot(rests, pieces, land([a, [17, 27]], [c, [18, 30]]))).toBeUndefined();
    expect(ringFireSpot(rests, pieces, land([a, sizes[0]!], [c, [18, 30]]))).toBeUndefined();
    expect(ringFireSpot(rests, undefined, land([a, sizes[0]!], [c, sizes[1]!]))).toBeUndefined();
    expect(ringFireSpot({ ...rests, hearth: { ...rests.hearth!, whole: undefined } }, pieces, land([a, sizes[0]!], [c, sizes[1]!]))).toBeUndefined();
    // the logs stand behind the ring's front stones and before its back ones
    expect(fire[1]).toBeLessThan(rests.hearth!.foot[1]);
  });

  test('the shipped valley cut keeps both real ring pieces at the sizes needed for a single ring', () => {
    const { files } = read<{ files: { path: string; sha256: string }[] }>('game/painted/valley-v1.json');
    // These rows come from the manifest's scene.json. A recut needs a fresh inspection of both ring pieces.
    expect(files.find(({ path }) => path === 'scene.json')?.sha256).toBe('9d2d3edf488fbfcaa26ebfa4d918b43b4962fd4427d247c408af149fd35ba0b7');
    const objects = [{ i: 317, w: 26, h: 36, fy: 886 }, { i: 318, w: 28, h: 38, fy: 887 }];
    expect(ringFireSpot(rests, pieces, objects)).toEqual({ at: [875, 874], behind: 886 });
  });

  test("the fire's foot stays on the camp's fire tile, so a moved camp cannot leave the ring behind unseen", () => {
    const { map } = read<{ map: { slots: { kind: string; x: number; y: number }[] } }>('content/core/map.json');
    const slot = map.slots.find((s) => s.kind === 'camp')!;
    // art px of the scene: the painted land lies at tile (1, 1), 64 art px a tile; today's foot is the tile's bottom centre
    const tile = [(slot.x + CAMP_SPOTS.fire[0] - 1 + 0.5) * 64, (slot.y + CAMP_SPOTS.fire[1] - 1 - PAINTED_TOP_ROWS + 1) * 64];
    const [x, y] = rests.hearth!.foot;
    expect(Math.abs(x - tile[0]!)).toBeLessThan(32);
    expect(Math.abs(y - tile[1]!)).toBeLessThan(32);
  });
});

describe("the valley's painted lamp 7 is the town lantern", () => {
  const rests = valleyRests();

  test('the painted land draws no kit post for it: the picture holds it', () => {
    expect(paintsProp(rests, 'core/town-lantern')).toBe(true);
    // the stonework of the old shaft at the ruins: the kit's heap of rubble lay over it
    expect(paintsProp(rests, 'core/knight')).toBe(true);
    expect(paintsProp(rests, 'core/marked-stone')).toBe(false);
    expect(paintsProp(rests, undefined)).toBe(false);
    expect(paintsProp(undefined, 'core/town-lantern')).toBe(false);
  });

  test("the prop is read at the foot of a painted lamp the night pool lights", () => {
    const { map } = read<{ map: { props: { id?: string; x: number; y: number }[] } }>('content/core/map.json');
    const prop = map.props.find((p) => p.id === 'core/town-lantern')!;
    const foot = rests.stands?.['core/town-lantern'];
    expect(foot).toEqual([1340, 250]);
    // the lamps are data of their pieces: derived by the reader the game uses, from the posts' corners (valley-lamps.ts)
    const lamps = lampHeads(parseEmitters(read('game/painted/valley-v1.emitters.json'), 'valley-v1'), parsePieces(read('game/painted/valley-v1.pieces.json'), 'valley-v1'), PLACED);
    expect(lamps.some(([x, , y]) => x === foot![0] && y === foot![1])).toBe(true);
    // the painted land lies one tile in, 64 art px a tile
    expect([prop.x, prop.y]).toEqual([Math.floor(foot![0] / 64) + 1, Math.floor(foot![1] / 64) + 1 + PAINTED_TOP_ROWS]);
  });
});

/** L16 (the owner, 07.12): a sunk stone's lower edge is covered by a lip of the ground, 1 to 3 art px, with a thin dark seam above it. */
describe("a sunk piece's ground lip (L16)", () => {
  const id = (n: number): string => String(n).padStart(12, '0');
  const three: Pieces = { format: 1, scene: 's', pieces: { '3': id(3), '5': id(5), '7': id(7), '9': id(7) } };

  test('a piece the land does not name stands; the named ones lie or are sunk', () => {
    const rests = { format: 1 as const, scene: 's', lying: [id(3)], embedded: [id(7)] };
    expect(restOf(rests, three, 3)).toBe('lying');
    expect(restOf(rests, three, 7)).toBe('embedded');
    expect(restOf(rests, three, 5)).toBe('standing');
    expect(restOf(rests, three, 4)).toBe('standing');
    expect(restOf(rests, undefined, 7)).toBe('standing');
    expect(restOf(undefined, three, 7)).toBe('standing');
    // the lip is cut on every number that shows a sunk picture
    expect(sunkPieces(rests, three)).toEqual([7, 9]);
    expect(sunkPieces(rests, undefined)).toEqual([]);
    expect(sunkPieces(undefined, three)).toEqual([]);
  });

  test('a piece keeps its kind when a new cut of the land renumbers it', () => {
    const rests = { format: 1 as const, scene: 's', lying: [id(3)], embedded: [id(7)] };
    const recut: Pieces = { format: 1, scene: 's', pieces: { '0': id(7), '1': id(3) } };
    expect([restOf(rests, recut, 0), restOf(rests, recut, 1)]).toEqual(['embedded', 'lying']);
    expect(sunkPieces(rests, recut)).toEqual([0]);
  });

  test("the valley's file names 17 lying, 40 sunk and 1 round piece, every one a piece of the land", () => {
    const rests = valleyRests();
    const known = new Set(Object.values(valleyPieces().pieces));
    const named = [...rests.lying, ...rests.embedded, ...rests.round!];
    expect([rests.lying.length, rests.embedded.length, rests.round!.length, new Set(named).size]).toEqual([17, 40, 1, 58]);
    for (const piece of [...named, ...rests.hearth!.pieces]) expect(known.has(piece), piece).toBe(true);
    // the reader drops nothing of the file as it stands
    const raw = read<Rests>('game/painted/valley-v1.rests.json');
    expect(rests).toEqual({ format: 1, scene: raw.scene, lying: raw.lying, embedded: raw.embedded, round: raw.round, hearth: raw.hearth, stands: raw.stands, feet: raw.feet });
  });

  test('a bad entry is left out on its own and the rest of the file is read; another format or land is not the file', () => {
    const ok = { format: 1, scene: 's', lying: [id(3), 119, 'ABCDEF012345', null], embedded: 'none', hearth: { pieces: [317, id(5)], foot: [1, 2] }, stands: { 'core/x': [3, 4] }, feet: ['core/y', 7] };
    expect(parseRests(ok, 's')).toEqual({ format: 1, scene: 's', lying: [id(3)], embedded: [], hearth: { pieces: [id(5)], foot: [1, 2] }, stands: { 'core/x': [3, 4] }, feet: ['core/y'] });
    expect(parseRests(ok, 'other')).toBeUndefined();
    expect(parseRests({ ...ok, format: 2 }, 's')).toBeUndefined();
    expect(parseRests(null, 's')).toBeUndefined();
  });

  test('the lip is 1 to 3 art px on every column tall enough, and changes by at most one px a column', () => {
    const run = new Array(60).fill(20);
    const lip = lipHeights(run, 42);
    for (const h of lip) {
      expect(h).toBeGreaterThanOrEqual(LIP.min);
      expect(h).toBeLessThanOrEqual(LIP.max);
    }
    for (let c = 1; c < lip.length; c++) expect(Math.abs(lip[c]! - lip[c - 1]!)).toBeLessThanOrEqual(1);
    // not one flat line: the ground's edge rises and falls
    expect(new Set(lip).size).toBeGreaterThan(1);
    // the same piece gets the same lip at every load
    expect([...lipHeights(run, 42)]).toEqual([...lip]);
  });

  test('a thin column takes no lip, and none takes more than a third of its rows', () => {
    const lip = lipHeights([1, 2, 3, 6, 9], 3);
    expect(lip[0]).toBe(0);
    expect(lip[1]).toBe(0);
    expect(lip[2]).toBeLessThanOrEqual(1);
    expect(lip[3]).toBeLessThanOrEqual(2);
  });

  const piece = (w: number, h: number, outline = 0): { rgba: Uint8ClampedArray; normal: Uint8ClampedArray } => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    const normal = new Uint8ClampedArray(w * h * 4);
    for (let y = 2; y < h; y++) for (let x = 0; x < w; x++) {
      const v = y >= h - outline ? 30 : 200;
      rgba.set([v, v - 20, v - 40 < 0 ? 0 : v - 40, 255], (y * w + x) * 4);
      normal.set([100, 140, 220, 255], (y * w + x) * 4);
    }
    return { rgba, normal };
  };

  test("the cut turns the column's bottom rows to the ground, the top one a thin see-through seam, and keeps the stone above", () => {
    const w = 8;
    const h = 12;
    const { rgba, normal } = piece(w, h);
    const lip = cutLip(rgba, w, h, 9, normal);
    for (let x = 0; x < w; x++) {
      const n = lip[x]!;
      expect(n).toBeGreaterThanOrEqual(LIP.min);
      expect(n).toBeLessThanOrEqual(LIP.max);
      const seam = (h - n) * w + x;
      expect(rgba[seam * 4 + 3]).toBe(Math.round(255 * LIP.seam));
      expect(normal[seam * 4 + 3]).toBe(Math.round(255 * LIP.seam));
      for (let y = h - n + 1; y < h; y++) {
        expect(rgba[(y * w + x) * 4 + 3]).toBe(0);
        expect(normal[(y * w + x) * 4 + 3]).toBe(0);
      }
      // the stone above the lip keeps its colour: no line is drawn on it
      expect(rgba[(seam - w) * 4]).toBe(200);
      expect(rgba[(seam - w) * 4 + 3]).toBe(255);
    }
  });

  test('the lip always covers the dark outline at the bottom, up to its greatest height', () => {
    const w = 40;
    const h = 20;
    const { rgba } = piece(w, h, 3);
    const lip = cutLip(rgba, w, h, 5);
    for (let x = 0; x < w; x++) {
      expect(lip[x]).toBe(3);
      // no outline pixel is left solid
      for (let y = h - 3; y < h; y++) expect(rgba[(y * w + x) * 4 + 3]).toBeLessThan(128);
    }
  });

  test('an outline thicker than the lip is thinned above the cut, half see-through, and takes the seam', () => {
    const w = 40;
    const h = 20;
    const { rgba } = piece(w, h, 5);
    const lip = cutLip(rgba, w, h, 5);
    for (let x = 0; x < w; x++) {
      expect(lip[x]).toBe(3);
      for (let y = h - 3; y < h; y++) expect(rgba[(y * w + x) * 4 + 3]).toBe(0);
      for (let y = h - 5; y < h - 3; y++) expect(rgba[(y * w + x) * 4 + 3]).toBe(Math.round(255 * LIP.thin));
      // the stone above keeps its colour and stays solid
      expect(rgba[((h - 6) * w + x) * 4 + 3]).toBe(255);
    }
  });

  test('a shaded underside the cut bares under a lighter rim is thinned too, and takes the seam', () => {
    const w = 40;
    const h = 20;
    const { rgba } = piece(w, h);
    // four dark rows with a lighter rim under them: the piece's own sandy fringe
    for (let x = 0; x < w; x++) for (let y = h - 5; y < h - 1; y++) rgba.set([30, 10, 0, 255], (y * w + x) * 4);
    const lip = cutLip(rgba, w, h, 5);
    for (let x = 0; x < w; x++) {
      const n = lip[x]!;
      for (let y = h - n; y < h; y++) expect(rgba[(y * w + x) * 4 + 3]).toBe(0);
      for (let y = h - n - LIP.thinRows; y < h - n; y++) expect(rgba[(y * w + x) * 4 + 3]).toBe(Math.round(255 * LIP.thin));
    }
  });
});

describe('a round piece sits on its ground (#1204, the green bush of the square)', () => {
  test("the land names the green bush by its picture, and it is on the land", () => {
    const [rests, pieces] = [valleyRests(), valleyPieces()];
    expect(restOf(rests, pieces, 64)).toBe('round');
    expect(lostRests(rests, pieces)).toEqual([]);
  });
});
