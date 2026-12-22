/** The painting's own things in place of the kit's (painted-cuts.ts): the valley's sheet, which drawing each tree wears, and what reads a piece by its key. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as PhaserNS from 'phaser';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { TWIN_TILES2, familyOf } from '../src/nodedrawing';
import { sheetKeyOf } from '../src/normal-maps';
import { cutAt, cutFrame, cutKindOf, cutPicks, type CutsData } from '../src/painted-cuts-core';
import { LIES, STANDING } from '../src/painted-threads-core';
import { seatsOnStone } from '../src/tree-seat-core';

vi.mock('phaser', () => ({ Textures: { FilterMode: { LINEAR: 0, NEAREST: 1 } } }));
const { PaintedCuts, cutSpots, readCuts } = await import('../src/painted-cuts');

const dir = join(__dirname, '..', 'painted');
const data = JSON.parse(readFileSync(join(dir, 'valley-v1.cuts.json'), 'utf8')) as CutsData;
const png = readFileSync(join(dir, 'valley-v1.cuts.png'));
const map = readFileSync(join(dir, 'valley-v1.cuts_n.png'));
const b = loadBundle();
const OAK = 'core/base-kit:props/tree_oak';
const X0 = 1;
const Y0 = 1;

app.bundle = b;
afterAll(() => void (app.bundle = undefined as never));
afterEach(() => vi.unstubAllGlobals());

describe('the valley\'s cuts', () => {
  test('every cut lies inside the sheet, over no other, and the normal map is the sheet\'s size', () => {
    expect([data.format, data.scene]).toEqual([1, 'valley-v1']);
    for (const p of [png, map]) expect([p.readUInt32BE(16), p.readUInt32BE(20)]).toEqual([data.sheet.w, data.sheet.h]);
    expect(new Set(data.pieces.map((p) => p.id)).size).toBe(data.pieces.length);
    for (const p of data.pieces) {
      expect(data.kinds[p.kind], p.id).toBeDefined();
      expect(p.sx >= 0 && p.sy >= 0 && p.sx + p.w <= data.sheet.w && p.sy + p.h <= data.sheet.h, p.id).toBe(true);
      expect(p.fx > 0 && p.fx < p.w, p.id).toBe(true);
      for (const q of data.pieces) if (q !== p) expect(p.sx + p.w <= q.sx || q.sx + q.w <= p.sx || p.sy + p.h <= q.sy || q.sy + q.h <= p.sy, `${p.id} ${q.id}`).toBe(true);
    }
  });

  test('every kind is a piece the kit has', () => {
    for (const kind of Object.keys(data.kinds)) {
      expect(b.sprites[`core/base-kit:${kind}`], kind).toBeDefined();
      expect(data.pieces.some((p) => p.kind === kind), kind).toBe(true);
    }
  });
});

describe('which drawing a tree wears', () => {
  const spots = cutSpots(b, data);
  const picks = cutPicks(data, spots, X0, Y0, 64);
  const oaks = spots.filter((s) => s.kind === 'props/tree_oak');
  const worn = oaks.map((s) => ({ x: s.x, y: s.y, i: cutAt(data, picks, s.kind, s.x, s.y)! }));

  test('all eight oaks stand in the valley, and no two alike stand within 6 tiles, nor one beside the tree it was cut from', () => {
    expect(oaks.length).toBeGreaterThan(8);
    expect(new Set(worn.map((o) => o.i)).size).toBe(data.pieces.filter((p) => p.kind === 'props/tree_oak').length);
    const all = [...worn, ...data.pieces.flatMap((p, i) => [...(p.from ? [p.from] : []), ...(p.also ?? [])].map(([x, y]) => ({ x: Math.floor(x / 64) + X0, y: Math.floor((y - 1) / 64) + Y0, i })))];
    const near = worn.flatMap((a, k) => all.slice(k + 1).filter((c) => c.i === a.i && (c.x - a.x) ** 2 + (c.y - a.y) ** 2 <= 36).map((c) => `${data.pieces[a.i]!.id} at ${a.x},${a.y} and ${c.x},${c.y}`));
    expect(near).toEqual([]);
  });

  test('the pick is the tile\'s, not the list\'s order, and a thing moved off its tile still has a drawing', () => {
    const back = cutPicks(data, [...spots].reverse(), X0, Y0, 64);
    for (const s of spots) expect(cutAt(data, back, s.kind, s.x, s.y)).toBe(cutAt(data, picks, s.kind, s.x, s.y));
    expect(data.pieces[cutAt(data, picks, 'props/tree_oak', -5, -5)!]!.kind).toBe('props/tree_oak');
    expect(cutAt(data, picks, 'props/nothing', 1, 1)).toBeUndefined();
  });

  test('twins within a screen\'s diagonal are fewer than the kit\'s one drawing gave', () => {
    const pairs = (same: (i: number, j: number) => boolean): number => worn.reduce((n, p, i) => n + worn.slice(i + 1).filter((q, j) => same(i, i + 1 + j) && (p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= TWIN_TILES2).length, 0);
    expect(pairs((i, j) => worn[i]!.i === worn[j]!.i)).toBeLessThanOrEqual(pairs(() => true) / 10);
  });
});

describe('the frame and the key', () => {
  test('the foot stands in the middle of the frame, the kit\'s empty rows under it', () => {
    expect(cutFrame({ w: 80, h: 103, fx: 37 }, 11)).toEqual({ w: 86, h: 114, x: 6 });
    expect(cutFrame({ w: 80, h: 103, fx: 50 }, 0)).toEqual({ w: 100, h: 103, x: 0 });
  });

  test('only the game\'s own kit gives way: a creator\'s oak keeps its own hand', () => {
    expect(cutKindOf(data, OAK)).toBe('props/tree_oak');
    expect(cutKindOf(data, 'someone/kit:props/tree_oak')).toBeUndefined();
    expect(cutKindOf(data, 'core/base-kit:props/constructor')).toBeUndefined();
  });

  test('a cut is still an oak to whatever asks by name, and a sheet of its own to the lights', () => {
    const key = `cut3:${OAK}`;
    expect(seatsOnStone(familyOf(b, key))).toBe(true);
    expect(STANDING.test(key) && LIES.test(key)).toBe(true);
    expect(sheetKeyOf(`stone:${key}`)).toBe(key);
  });

  test('the skin names the tile\'s cut, answers a cut with itself and leaves a kind the land has none of', () => {
    const textures = { exists: () => true } as unknown as PhaserNS.Textures.TextureManager;
    const cuts = new PaintedCuts(textures, b, { data, sheet: {} as HTMLCanvasElement }, X0, Y0);
    const s = cutSpots(b, data).find((q) => q.kind === 'props/tree_oak')!;
    const at = [(s.x + 0.5) * 16, (s.y + 1) * 16] as const;
    const key = cuts.skin(OAK, ...at)!;
    expect(key).toMatch(/^cut\d+:core\/base-kit:props\/tree_oak$/);
    expect(cuts.skin(key, ...at)).toBe(key);
    expect(cuts.skin('core/base-kit:props/stump', ...at)).toMatch(/^cut\d+:core\/base-kit:props\/stump$/);
    expect(cuts.skin('core/base-kit:props/chest', ...at)).toBeUndefined();
  });

  test('a land with no cuts, a sheet that is missing, or a page that asks for the kit\'s own reads none', async () => {
    const answers = vi.fn((url: string) => Promise.resolve({ ok: url.endsWith('cuts.json'), json: () => Promise.resolve(data) }));
    vi.stubGlobal('fetch', answers);
    expect(await readCuts('painted/x', true)).toBeUndefined();
    expect(answers).not.toHaveBeenCalled();
    expect(await readCuts('painted/x')).toBeUndefined();
    vi.stubGlobal('fetch', () => Promise.resolve({ ok: false }));
    expect(await readCuts('painted/x')).toBeUndefined();
  });
});
