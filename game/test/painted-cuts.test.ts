/** The painting's own things in place of the kit's (painted-cuts.ts): the valley's sheet, which drawing each tree wears, and what reads a piece by its key. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as PhaserNS from 'phaser';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { PAINTED_TOP_ROWS, firstRow } from '../src/map-shift';
import { drawingAt, familyOf, TWIN_TILES2 } from '../src/nodedrawing';
import { nodeLook } from '../src/growth';
import { sheetKeyOf } from '../src/normal-maps';
import { cutAt, cutFrame, cutKindOf, cutPicks, cutSources, cutSpots, oakCutFoot, oakDrawingAt, oakDrawings, oakFootOf, oakStumpOf, OAK_CUT, plateSwaps, STUMP_OVER, type CutsData } from '../src/painted-cuts-core';
import { LIES, STANDING } from '../src/painted-threads-core';
import { seatsOnStone } from '../src/tree-seat-core';

vi.mock('phaser', () => ({ Textures: { FilterMode: { LINEAR: 0, NEAREST: 1 } } }));
const { PaintedCuts, platedUnits, readCuts, wearsCut } = await import('../src/painted-cuts');

const dir = join(__dirname, '..', 'painted');
const data = JSON.parse(readFileSync(join(dir, 'valley-v1.cuts.json'), 'utf8')) as CutsData;
const png = readFileSync(join(dir, 'valley-v1.cuts.png'));
const map = readFileSync(join(dir, 'valley-v1.cuts_n.png'));
const b = loadBundle();
const BUSH = 'core/base-kit:props/bush_berry';
const TREE = 'core/base-kit:props/dead_tree';
const X0 = 1;
const Y0 = 1 + PAINTED_TOP_ROWS;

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

  test('the stump stands on the trunk center and foot row of every oak the map plants', () => {
    const stump = data.pieces.find((p) => p.id === 'valley-oak-stump')!;
    const seat = (p: typeof stump) => {
      const frame = cutFrame(p, data.kinds[p.kind]!.pad, oakCutFoot(data, p)?.[0]);
      return [p.fx + (oakCutFoot(data, p)?.[0] ?? 0) + frame.x - frame.w / 2, p.h - frame.h];
    };
    const oaks = data.pieces.filter((p) => p.kind === 'props/tree_oak');
    expect(oaks.length).toBeGreaterThan(0);
    for (const p of oaks) {
      expect(oakCutFoot(data, p), p.id).toBeDefined();
      const [x, y] = seat(p);
      expect(Math.abs(x! - seat(stump)[0]!), p.id).toBeLessThanOrEqual(0.5);
      expect(y, p.id).toBe(seat(stump)[1]);
    }
  });

  test('a cut with places of its own stands there and nowhere else', () => {
    const [bush] = cutSpots(b, data).filter((s) => s.kind === 'props/bush_berry');
    const own = { ...data, pieces: data.pieces.map((p, i) => (i === data.pieces.findIndex((q) => q.kind === 'props/bush_berry') ? { ...p, at: [[bush!.x, bush!.y]] as [number, number][] } : p)) };
    const named = own.pieces.findIndex((p) => p.at);
    const picks = cutPicks(own, cutSpots(b, own), X0, Y0, 64, firstRow(b.map));
    expect([...picks].filter(([key, i]) => key.startsWith('props/bush_berry@') && i === named).map(([key]) => key)).toEqual([`props/bush_berry@${bush!.x},${bush!.y}`]);
  });

  test('an oak drawing stands at every place it names', () => {
    const picks = oakDrawings(data, cutSpots(b, data), X0, Y0, 64);
    for (const [i, p] of data.pieces.entries()) if (p.kind === OAK_CUT) for (const [x, y] of p.at ?? []) expect(oakDrawingAt(picks, x, y)?.cut, `${p.id} ${x},${y}`).toBe(i);
  });

  test('every dead tree of the map has a drawing that names its place, and every named place has its tree', () => {
    const spots = cutSpots(b, data);
    const picks = cutPicks(data, spots, X0, Y0, 64, firstRow(b.map));
    const here = spots.filter((s) => s.kind === 'props/dead_tree');
    expect(here).toHaveLength(7);
    for (const s of here) expect(data.pieces[picks.get(`props/dead_tree@${s.x},${s.y}`)!]!.at, `${s.x},${s.y}`).toContainEqual([s.x, s.y]);
    for (const p of data.pieces) for (const [x, y] of p.at ?? []) expect(spots.some((s) => s.kind === p.kind && s.x === x && s.y === y), `${p.id} ${x},${y}`).toBe(true);
  });

  test('a painted oak drawn again is a cut\'s and not the painting\'s, and a standing painted oak is no cut\'s', () => {
    const { trees, redrawn } = JSON.parse(readFileSync(join(dir, 'valley-v1.trees.json'), 'utf8')) as { trees: { x: number; y: number }[]; redrawn: { x: number; y: number }[] };
    const oaks = cutSpots(b, data).filter((s) => s.kind === OAK_CUT);
    const has = (t: { x: number; y: number }): boolean => oaks.some((s) => s.x === t.x && s.y === t.y);
    expect(redrawn.length).toBeGreaterThan(0);
    expect(redrawn.filter((t) => !has(t))).toEqual([]);
    expect(trees.filter(has)).toEqual([]);
  });

  test('the stage pins its cut and ground edge to the foot and fits both sides of the roots', () => {
    const trees = JSON.parse(readFileSync(join(dir, 'valley-v1.trees.json'), 'utf8')) as { trees: { piece: string }[] };
    const cuts = new PaintedCuts({ exists: () => true } as unknown as PhaserNS.Textures.TextureManager, b, { data, sheet: {} as HTMLCanvasElement }, X0, Y0);
    const fits = (foot: NonNullable<ReturnType<typeof oakFootOf>>, flip: boolean, label: string) => {
      const choice = oakStumpOf(data, foot, flip)!;
      expect(choice, label).toBeDefined();
      const { stump } = choice;
      const left = choice.flip ? stump.right : stump.left;
      const right = choice.flip ? stump.left : stump.right;
      expect(left - foot[1], label).toBeLessThanOrEqual(STUMP_OVER);
      expect(right - foot[2], label).toBeLessThanOrEqual(STUMP_OVER);
      return choice;
    };
    // the widest painted oak keeps a wide stump, not the small one that merely fits inside its roots
    expect(oakStumpOf(data, [6, 26, 16], false)!.stump.ref).toBe('core/base-kit:props/oak_stump_b');
    for (const { piece } of trees.trees) {
      const { stump, flip } = fits(oakFootOf(data, piece)!, false, piece);
      const stage = cuts.oakStage('core/base-kit:props/oak_stump', 0, 0, piece)!;
      const { w, h } = b.sprites[stump.ref]!;
      expect(stage.ref, piece).toBe(stump.ref);
      expect(stage.flip, piece).toBe(flip);
      expect(stage.x * w, piece).toBeCloseTo(flip ? w - stump.x : stump.x);
      expect(stage.y * h, piece).toBeCloseTo(stump.y);
      for (const kind of ['sapling', 'young_tree']) {
        expect(cuts.oakStage(`core/base-kit:props/${kind}`, 0, 0, piece), piece).toMatchObject({ x: 0.5, y: 1 });
      }
    }
    for (const p of data.pieces.filter((p) => p.kind === OAK_CUT)) {
      const [shift, left, right] = oakCutFoot(data, p)!;
      fits([shift, left, right], false, p.id);
      fits([-shift, right, left], true, `${p.id} flipped`);
    }
  });

  test('every kind is a piece the kit has', () => {
    for (const kind of Object.keys(data.kinds)) {
      expect(b.sprites[`core/base-kit:${kind}`], kind).toBeDefined();
      expect(data.pieces.some((p) => p.kind === kind), kind).toBe(true);
    }
  });
});

describe('which drawing a thing wears', () => {
  const placed = cutSpots(b, data);
  const picks = cutPicks(data, placed, X0, Y0, 64, firstRow(b.map));
  /** the moon reeds keep the kit's drawing until the plate under them is whole */
  const kept = (s: { kind: string; x: number; y: number }): boolean => s.kind === 'props/reeds' && s.x === 10 && s.y === 29;
  const spots = placed.filter((s) => !kept(s));
  const many = Object.keys(data.kinds).filter((k) => data.pieces.filter((p) => p.kind === k).length > 1 && !data.pieces.some((p) => p.kind === k && p.of));

  test('every placed kit oak wears a valley drawing through all its stages', () => {
    const oaks = Object.entries(b.instances).filter(([, n]) => n.kind === 'resource' && n.source === 'core/oak-trees');
    expect(oaks.map(([id]) => id)).toEqual(Array.from({ length: 17 }, (_, i) => `core/oak-trees#${i}`));
    const cuts = new PaintedCuts({ exists: () => true } as unknown as PhaserNS.Textures.TextureManager, b, { data, sheet: {} as HTMLCanvasElement }, X0, Y0);
    const drawings = oakDrawings(data, placed, X0, Y0, 64);
    for (const [id, n] of oaks) {
      const ref = drawingAt(b, id)!;
      const r = b.resources[n.source]!;
      const x = (n.x + 0.5) * 16;
      const y = (n.y + 1) * 16;
      const { cut, flip } = oakDrawingAt(drawings, n.x, n.y)!;
      const [shift, left, right] = oakCutFoot(data, data.pieces[cut]!)!;
      const center = cuts.oakCenter(x, y);
      expect((center - x) * 4, id).toBe((flip ? -shift : shift) + 0);
      expect(cuts.skin(ref, x, y), id).toMatch(/^cut\d+:.*\/tree_oak$/);
      for (const [elapsed, kind] of [[0, 'oak_stump'], [0.5, 'sapling'], [0.9, 'young_tree']] as const) {
        const stage = nodeLook(r, r.respawn_ms * (1 - elapsed), ref).sprite;
        const art = cuts.oakStage(stage, center, y);
        if (kind === 'oak_stump') {
          const fit = oakStumpOf(data, flip ? [-shift, right, left] : [shift, left, right], flip)!;
          expect(art, id).toMatchObject({ ref: fit.stump.ref, flip: fit.flip });
        } else {
          expect(art, id).toMatchObject({ ref: cuts.skin(stage, x, y), flip, x: 0.5, y: 1 });
        }
      }
      expect(cuts.skin(nodeLook(r, 0, ref).sprite, x, y), id).toBe(cuts.skin(ref, x, y));
    }
  });

  test('the ten oak drawings keep apart from each other and their sources', () => {
    const drawings = oakDrawings(data, placed, X0, Y0, 64);
    const oaks = placed.filter((s) => s.kind === OAK_CUT).map((s) => ({ ...s, ...oakDrawingAt(drawings, s.x, s.y)! }));
    expect(new Set(oaks.map((s) => s.cut)).size).toBe(10);
    for (const [i, a] of oaks.entries()) {
      const distance2 = (b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
      expect(cutSources(data.pieces[a.cut]!, X0, Y0, 64).every((b) => distance2(b) > (a.flip ? 4 : TWIN_TILES2))).toBe(true);
      expect(oaks.slice(i + 1).some((b) => a.cut === b.cut && a.flip === b.flip && distance2(b) <= TWIN_TILES2)).toBe(false);
    }
  });

  test('a kind with several drawings shows every one, and no two alike stand side by side', () => {
    expect(many).toContain('props/bush_berry');
    for (const kind of many) {
      const worn = spots.filter((s) => s.kind === kind).map((s) => ({ x: s.x, y: s.y, i: cutAt(data, picks, kind, s.x, s.y)! }));
      expect(new Set(worn.map((o) => o.i)).size, kind).toBe(Math.min(worn.length, data.pieces.filter((p) => p.kind === kind).length));
      const near = worn.flatMap((a, k) => worn.slice(k + 1).filter((c) => c.i === a.i && (c.x - a.x) ** 2 + (c.y - a.y) ** 2 <= 2).map((c) => `${data.pieces[a.i]!.id} at ${a.x},${a.y} and ${c.x},${c.y}`));
      expect(near).toEqual([]);
    }
  });

  test('a place on the keep list shows the kit\'s own, and only that place', () => {
    expect(placed.filter(kept)).toHaveLength(1);
    expect(Object.values(data.kinds).flatMap((k) => k.keep ?? [])).toHaveLength(1);
    expect(cutAt(data, picks, 'props/reeds', 10, 29)).toBeUndefined();
    const cuts = new PaintedCuts({ exists: () => true } as unknown as PhaserNS.Textures.TextureManager, b, { data, sheet: {} as HTMLCanvasElement }, X0, Y0);
    expect(cuts.skin('core/base-kit:props/reeds', 10.5 * 16, 30 * 16)).toBeUndefined();
    expect(cuts.skin('core/base-kit:props/reeds', 4.5 * 16, 32 * 16)).toMatch(/^cut\d+:/);
  });

  test('the pit lies flat, so it wears no light map and takes the ground\'s light; a heap of stones has one', () => {
    const made = new Set<string>();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: () => {}, fillRect: () => {} }) }) });
    const textures = { exists: (k: string) => made.has(k), addCanvas: (k: string) => void made.add(k) } as unknown as PhaserNS.Textures.TextureManager;
    const own = { ...b, sprites: { ...b.sprites } } as typeof b;
    const cuts = new PaintedCuts(textures, own, { data, sheet: {} as HTMLCanvasElement, normal: {} as HTMLCanvasElement }, X0, Y0);
    const mapped = (kind: string): boolean | undefined => {
      const s = placed.find((q) => q.kind === kind)!;
      const nk = cuts.skin(`core/base-kit:${kind}`, (s.x + 0.5) * 16, (s.y + 1) * 16)!;
      expect(made.has(nk), kind).toBe(true);
      return (own.sprites as Record<string, { normal?: boolean }>)[nk]!.normal;
    };
    expect(mapped('props/hazard_pit')).toBeUndefined();
    expect(mapped('props/rubble')).toBe(true);
  });

  test('a picked bush keeps the outline of the bush it was', () => {
    for (const s of spots.filter((q) => q.kind === 'props/bush_berry')) {
      const full = data.pieces[cutAt(data, picks, s.kind, s.x, s.y)!]!;
      const bare = data.pieces[cutAt(data, picks, 'props/bush_empty', s.x, s.y)!]!;
      expect([bare.of, bare.w, bare.h, bare.fx]).toEqual([full.id, full.w, full.h, full.fx]);
    }
  });

  test('the pick is the tile\'s, not the list\'s order, and a thing moved off its tile still has a drawing', () => {
    const back = cutPicks(data, [...placed].reverse(), X0, Y0, 64, firstRow(b.map));
    for (const s of spots) expect(cutAt(data, back, s.kind, s.x, s.y)).toBe(cutAt(data, picks, s.kind, s.x, s.y));
    expect(data.pieces[cutAt(data, picks, 'props/bush_berry', -5, -5)!]!.kind).toBe('props/bush_berry');
    expect(cutAt(data, picks, 'props/nothing', 1, 1)).toBeUndefined();
  });
});

describe('the painting\'s own berry bushes stand picked', () => {
  const box = (id: string): { x0: number; y0: number; w: number; h: number } => {
    const p = data.pieces.find((q) => q.id === id)!;
    return { x0: p.over![0], y0: p.over![1], w: p.w, h: p.h };
  };
  const all = data.pieces.filter((p) => p.over).map((p) => box(p.id));

  test('every berry bush cut from the painting has its picked twin laid over the place it came from', () => {
    for (const p of data.pieces.filter((q) => q.kind === 'props/bush_berry')) {
      const bare = data.pieces.find((q) => q.of === p.id)!;
      expect([bare.over![0] + bare.fx, bare.over![1] + bare.h]).toEqual(p.from);
    }
    expect(all).toHaveLength(3);
  });

  test('a plate piece wears the cut of its place, clipped to its box; a neighbour and a big crown over it do not', () => {
    const [a] = all;
    const loose = { x0: a!.x0 - 4, y0: a!.y0 + 2, w: a!.w + 6, h: a!.h + 3 };
    const swaps = plateSwaps(data, [{ x0: a!.x0 - 90, y0: a!.y0 - 90, w: 200, h: 200 }, { x0: a!.x0 + a!.w, y0: a!.y0, w: 40, h: 40 }, loose]);
    expect(swaps).toEqual([{ piece: 2, cut: data.pieces.findIndex((p) => p.id === 'bush_empty-1'), from: { x: 0, y: 2, w: a!.w, h: a!.h - 2 }, at: { x: 4, y: 0 } }]);
    expect(plateSwaps(data, [])).toEqual([]);
  });

  test('a unit that holds no such piece has nothing to lay, one that holds two lays both', () => {
    const load = { data, sheet: {} as HTMLCanvasElement };
    const boxes = data.pieces.filter((p) => p.over).map((p) => ({ x0: p.over![0], y0: p.over![1], w: p.w, h: p.h }));
    const units = platedUnits(load, boxes, [[0, 0, 0], [2, 0, 0], [2, 60, 0]]);
    expect([...units].map(([u, s]) => [u, s.map((x) => x.piece)]).sort()).toEqual([[0, [0]], [2, [1, 2]]]);
    // it is known by its unit, so the wind leaves it out of its own sheets, which hold the painting's old picture of it
    expect([wearsCut(units, 2, 1), wearsCut(units, 0, 1), wearsCut(units, 2, 0), wearsCut(undefined, 0, 0)]).toEqual([true, false, false, false]);
    // a piece no unit's sheet holds is left out
    expect(platedUnits(load, boxes, [null, null, null]).size).toBe(0);
  });

  // the plate itself is a store file, so a machine without it has nothing to hold
  const scene = join(__dirname, '..', 'public', 'painted', 'valley-v1', 'scene.json');
  test.skipIf(!existsSync(scene))('today\'s plate has a piece for each', () => {
    expect(plateSwaps(data, (JSON.parse(readFileSync(scene, 'utf8')) as { objects: [] }).objects)).toHaveLength(3);
  });
});

describe('the frame and the key', () => {
  test('the foot stands in the middle of the frame, the kit\'s empty rows under it', () => {
    expect(cutFrame({ w: 80, h: 103, fx: 37 }, 11)).toEqual({ w: 86, h: 114, x: 6 });
    expect(cutFrame({ w: 80, h: 103, fx: 50 }, 0)).toEqual({ w: 100, h: 103, x: 0 });
  });

  test('only the game\'s own kit gives way: a creator\'s bush keeps its own hand', () => {
    expect(cutKindOf(data, BUSH)).toBe('props/bush_berry');
    expect(cutKindOf(data, 'someone/kit:props/bush_berry')).toBeUndefined();
    expect(cutKindOf(data, TREE)).toBe('props/dead_tree');
    expect(cutKindOf(data, 'someone/kit:props/dead_tree')).toBeUndefined();
    expect(cutKindOf(data, 'core/base-kit:props/constructor')).toBeUndefined();
  });

  test('a cut is still a dead tree to whatever asks by name, and a sheet of its own to the lights', () => {
    const key = `cut0:${TREE}`;
    expect(seatsOnStone(familyOf(b, key))).toBe(true);
    expect(STANDING.test(key) && LIES.test(key)).toBe(true);
    expect(sheetKeyOf(`stone:${key}`)).toBe(key);
  });

  test('the skin names the tile\'s cut, answers a cut with itself and leaves a kind the land has none of', () => {
    const textures = { exists: () => true } as unknown as PhaserNS.Textures.TextureManager;
    const cuts = new PaintedCuts(textures, b, { data, sheet: {} as HTMLCanvasElement }, X0, Y0);
    const s = cutSpots(b, data).find((q) => q.kind === 'props/bush_berry')!;
    const at = [(s.x + 0.5) * 16, (s.y + 1) * 16] as const;
    const key = cuts.skin(BUSH, ...at)!;
    expect(key).toMatch(/^cut\d+:core\/base-kit:props\/bush_berry$/);
    expect(cuts.skin(key, ...at)).toBe(key);
    expect(cuts.skin('core/base-kit:props/bush_empty', ...at)).toMatch(/^cut\d+:core\/base-kit:props\/bush_empty$/);
    expect(cuts.skin('core/base-kit:props/chest', ...at)).toBeUndefined();
  });

  test('a cut with a crown of its own is known by its name, and by the name its seated picture carries', () => {
    const pieces = data.pieces.map((p, i) => (i === 0 ? { ...p, crown: true as const } : p));
    const cuts = new PaintedCuts({ exists: () => true } as unknown as PhaserNS.Textures.TextureManager, b, { data: { ...data, pieces }, sheet: {} as HTMLCanvasElement }, X0, Y0);
    expect(cuts.crowned(`cut0:${TREE}`)).toBe(true);
    expect(cuts.crowned(`seat0a1b2c:cut0:${TREE}`)).toBe(true);
    expect(cuts.crowned(TREE)).toBe(false);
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
