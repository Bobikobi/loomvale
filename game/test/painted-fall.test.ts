/** The painting's own trees that fall (painted-fall.ts): the join of node and piece, the lamps' mask and the forest floor's shade worked out again over a tree's box alone, and given back. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { layoutInstances, newState } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { nodeLook } from '../src/growth';
import { kitFeetOf } from '../src/kit-feet';
import { COVER, coverMasks, type CoverMasks } from '../src/painted-cover';
import { fallenCover, growthShape, joinShapes, joinTrees, parseTrees, restampBox, rowsOverCut, tileKey, type Shape } from '../src/painted-fall';
import { parsePieces } from '../src/painted-pieces';
import { questTargets } from '../src/targets';

const PAINTED = join(__dirname, '..', 'painted');
const read = (name: string): unknown => JSON.parse(readFileSync(join(PAINTED, name), 'utf8'));
const file = parseTrees(read('valley-v1.trees.json'), 'valley-v1')!;
const bundle = loadBundle();
const nodes = Object.entries(bundle.instances).filter(([, i]) => bundle.resources[i.source]?.painted);

const run = <R>(g: Generator<void, R, void>): R => {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
};
/** A crown: every pixel of its box but the corners. */
const crown = (x0: number, y0: number, w: number, h: number): Shape => ({
  x0, y0, w, h, alpha: Uint8Array.from({ length: w * h }, (_, i) => ((i % w === 0 || i % w === w - 1) && (i < w || i >= w * (h - 1)) ? 0 : 255)),
});
const picture = (W: number, H: number, shapes: readonly Shape[]): Uint8Array => {
  const out = new Uint8Array(W * H);
  for (const s of shapes) for (let i = 0; i < s.w * s.h; i++) if (s.alpha[i]! >= 128) out[(s.y0 + Math.floor(i / s.w)) * W + s.x0 + (i % s.w)] = 1;
  return out;
};

describe('which piece is which tree', () => {
  test('every node of the painted oaks has one line or is drawn again, and every line is a node', () => {
    expect(nodes).toHaveLength(12);
    expect([...file.trees, ...file.redrawn!].map((t) => tileKey(t.x, t.y)).sort()).toEqual(nodes.map(([, i]) => tileKey(i.x, i.y)).sort());
  });

  test('adding the valley trees preserves the placement of every earlier node', () => {
    const added = (id: string) => id.startsWith('core/painted-valley-');
    const resources = Object.fromEntries(Object.entries(bundle.resources).filter(([id]) => !added(id)));
    const slots = new Set(Object.values(bundle.resources).filter((r) => added(r.id)).map((r) => r.place.slot));
    expect(bundle.map.slots.slice(-slots.size).map((slot) => slot.id).sort()).toEqual([...slots].sort());
    const map = { ...bundle.map, slots: bundle.map.slots.filter((slot) => !slots.has(slot.id)) };
    const before = layoutInstances(map, resources, bundle.treasures);
    const after = Object.fromEntries(Object.entries(bundle.instances).filter(([, inst]) => !added(inst.source)));
    expect(after).toEqual(before);
    expect(Object.keys(newState(bundle, 1).nodes)).toEqual([]);
  });

  test("each piece holds the trunk: its foot stands on the node tile or beside it", () => {
    const pieces = parsePieces(read('valley-v1.pieces.json'), 'valley-v1')!;
    const crowns = (read('valley-v1.crowns.json') as { pieces: [string, number, number, number, number, number, string][] }).pieces;
    const byNumber = new Map(crowns.map((c) => [c[0].split('#')[1], c]));
    for (const t of file.trees) {
      const i = Object.keys(pieces.pieces).find((k) => pieces.pieces[k] === t.piece)!;
      const [who, x, , w, , foot] = byNumber.get(i)!;
      expect(who, t.piece).toBe(`oak #${i}`);
      // the painted scene starts at column 1 and row 6
      expect(Math.abs(Math.floor(foot / 64) + 6 - t.y), t.piece).toBeLessThanOrEqual(1);
      expect(x < (t.x + 1) * 64 && x + w > (t.x - 2) * 64, t.piece).toBe(true);
    }
  });

  test('the inspected trunks, crowns and roots join once and shared pieces stay out', () => {
    const groups = file.trees.filter((t) => t.parts).map((t) => [tileKey(t.x, t.y), t.piece, ...t.parts!]);
    expect(groups).toEqual([
      ['15,14', '567fb58e3447', '304c68072d4b'],
      ['13,18', '81d17fd201af', '4485316644fb', 'ec75c5f22f4a'],
      ['12,19', '37395a1d9281', 'fb2f02aae101'],
    ]);
    const named = file.trees.flatMap((t) => [t.piece, ...(t.parts ?? [])]);
    for (const piece of ['8db33e15187a', 'b3a3df611f4d', '1d9d9fb87013', '5a6c9c90588f', '788c670318a8']) expect(named).not.toContain(piece);
    expect(new Set(named).size).toBe(named.length);
  });

  test('a file of another land, a wrong row or a lost piece joins nothing', () => {
    expect(parseTrees(file, 'elsewhere')).toBeUndefined();
    expect(parseTrees({ ...file, trees: [{ x: 1.5, y: 2, piece: '567fb58e3447' }] }, 'valley-v1')).toBeUndefined();
    expect(parseTrees({ ...file, trees: [{ x: 1, y: 2, piece: 'oak' }] }, 'valley-v1')).toBeUndefined();
    expect(parseTrees({ ...file, trees: [{ x: 1, y: 2, piece: '567fb58e3447', parts: ['leaf'] }] }, 'valley-v1')).toBeUndefined();
    expect(parseTrees({ ...file, redrawn: [{ x: 1.5, y: 2 }] }, 'valley-v1')).toBeUndefined();
    const o = { i: 3, kind: 'oak', x0: 0, y0: 0, w: 1, h: 1, fx: 0, fy: 0 };
    const [trunk, rock] = ['36e38ba732ae', '304c68072d4b'];
    const one = { ...file, trees: [{ x: 16, y: 17, piece: trunk }] };
    const pieces = { format: 1 as const, scene: 'valley-v1', pieces: { '3': trunk, '4': rock } };
    const p = { ...o, i: 4, kind: 'rock', x0: 3, y0: -2 };
    const both = parseTrees({ ...one, trees: [{ ...one.trees[0], parts: [rock] }] }, 'valley-v1')!;
    expect(joinTrees(one, pieces, [p, o]).get('16,17')).toMatchObject({ trunk: o, parts: [o], box: { x0: 0, y0: 0, w: 1, h: 1 } });
    expect(joinTrees(both, pieces, [p, o]).get('16,17')).toEqual({ trunk: o, parts: [o, p], box: { x0: 0, y0: -2, w: 4, h: 3 } });
    expect(joinTrees(both, pieces, [o]).size).toBe(0);
    expect(joinTrees(one, pieces, [p]).size).toBe(0);
    expect(joinTrees({ ...one, trees: [{ x: 16, y: 17, piece: rock }] }, pieces, [p, o]).size).toBe(0);
    expect(joinTrees(undefined, pieces, [o]).size).toBe(0);
  });

  test('a pine uses the same join and needs all its pieces', () => {
    const pine = { i: 1, kind: 'pine', x0: 12, y0: 16, w: 8, h: 36, fx: 18, fy: 50 };
    const tip = { ...pine, i: 2, kind: 'brush', y0: 10, h: 6, fy: 15 };
    const pieces = { format: 1 as const, scene: 'valley-v1', pieces: { '1': '123456789abc', '2': 'abcdef123456' } };
    const trees = { ...file, trees: [{ x: 4, y: 9, piece: pieces.pieces['1'], parts: [pieces.pieces['2']] }] };
    expect(joinTrees(trees, pieces, [pine, tip]).get('4,9')?.parts).toEqual([pine, tip]);
    expect(joinTrees(trees, pieces, [pine]).has('4,9')).toBe(false);
  });
});

describe('the lamps mask over a tree', () => {
  const [W, H] = [200, 160];
  const tree = crown(60, 40, 50, 60);
  const beside = crown(100, 60, 40, 50);

  test('a joined tree leaves the standing mask together, including its detached crown', () => {
    const tip = crown(44, 36, 12, 8);
    const joined = joinShapes([tree, tip]);
    const mask = picture(W, H, [tree, tip, beside]);
    restampBox(mask, W, H, joined, [beside]);
    expect(mask).toEqual(picture(W, H, [beside]));
    restampBox(mask, W, H, joined, [joined, beside]);
    expect(mask).toEqual(picture(W, H, [tree, tip, beside]));
  });

  test('a fall takes only what no other piece covers, says the rectangle of what went, and the regrow gives it back', () => {
    const mask = picture(W, H, [tree, beside]);
    const was = mask.slice();
    expect(restampBox(mask, W, H, tree, [beside])).toEqual({ x0: 60, y0: 40, x1: 110, y1: 100 });
    expect(mask).toEqual(picture(W, H, [beside]));
    expect(restampBox(mask, W, H, tree, [beside, tree])).toEqual({ x0: 60, y0: 40, x1: 110, y1: 100 });
    expect(mask).toEqual(was);
    expect(restampBox(mask, W, H, tree, [beside, tree])).toBeUndefined();
  });

  test('a tree at the edge of the land writes nothing past it', () => {
    const edge = crown(-10, -8, 40, 40);
    const mask = new Uint8Array(W * H);
    expect(restampBox(mask, W, H, edge, [edge])).toEqual({ x0: 0, y0: 0, x1: 30, y1: 32 });
  });

  test('the mask follows the named size about the foot and keeps the adjoining crown', () => {
    const trunk = { ...tree, i: 0, kind: 'oak', fx: 85, fy: 99 };
    const oak = { trunk, parts: [trunk], box: tree };
    const mask = picture(W, H, [tree, beside]);
    const small = growthShape(tree, oak, 0.6);
    expect([small.w, small.h, small.y0 + small.h]).toEqual([30, 36, 100]);
    restampBox(mask, W, H, tree, [small, beside]);
    expect(mask).toEqual(picture(W, H, [small, beside]));
  });

});

describe('the forest floor under a tree that fell', () => {
  const [W, H] = [640, 560];
  // a ring of crowns round a floor, two of them side by side
  const wood = [crown(200, 200, 80, 70), crown(290, 190, 80, 80), crown(190, 300, 70, 90), crown(300, 310, 90, 80), crown(250, 380, 80, 70), crown(420, 240, 70, 90)];
  const whole = coverMasks(picture(W, H, wood), W, H, COVER);
  const without = (gone: readonly number[]): CoverMasks => coverMasks(picture(W, H, wood.filter((_, k) => !gone.includes(k))), W, H, COVER);
  const patched = (gone: readonly number[]): CoverMasks => run(fallenCover(whole, W, H, gone.map((k) => wood[k]!), wood.filter((_, k) => !gone.includes(k))));

  test('a growing crown replaces its old shade and leaves the shade of overlapping crowns intact', () => {
    const [first, ...neighbours] = wood as [Shape, ...Shape[]];
    const trunk = { ...first, i: 0, kind: 'oak', fx: 245, fy: 269 };
    const small = growthShape(first, { trunk, parts: [trunk], box: first }, 0.65);
    const got = run(fallenCover(whole, W, H, [first], neighbours, [small]));
    const wanted = coverMasks(picture(W, H, [small, ...neighbours]), W, H, COVER);
    expect(Buffer.compare(got.wood, wanted.wood)).toBe(0);
    expect(Buffer.compare(got.ray, wanted.ray)).toBe(0);
  });

  test.each([[[1]], [[0, 1]], [[3]], [[0, 3, 5]]])('the box alone gives what the whole land would: trees %j', (gone) => {
    const got = patched(gone);
    const want = without(gone);
    expect(Buffer.compare(got.wood, want.wood)).toBe(0);
    expect(Buffer.compare(got.ray, want.ray)).toBe(0);
    expect(Buffer.compare(got.ray, whole.ray)).not.toBe(0);
  });

  test("the land's own masks are never written, and come back as the same object", () => {
    const kept = { wood: whole.wood.slice(), ray: whole.ray.slice() };
    patched([1]);
    expect(whole.wood).toEqual(kept.wood);
    expect(whole.ray).toEqual(kept.ray);
    expect(patched([])).toBe(whole);
  });

  test('the work comes in many small parts, so the caller can fill 3 ms of a frame and stop', () => {
    const steps = fallenCover(whole, W, H, [wood[1]!], wood.filter((_, k) => k !== 1));
    let parts = 0;
    while (!steps.next().done) parts++;
    // two readings of a box of about 400 x 400 art px, six passes each
    expect(parts).toBeGreaterThan(40);
  });

  test('what the exporter read otherwise stays as it read it, away from the tree', () => {
    const own: CoverMasks = { ...whole, wood: whole.wood.slice(), ray: whole.ray.slice() };
    own.ray[5] = 1;
    own.wood[(400 / 2) * whole.w + 5] = 255;
    const got = run(fallenCover(own, W, H, [wood[1]!], wood.filter((_, k) => k !== 1)));
    expect(got.ray[5]).toBe(1);
    expect(got.wood[(400 / 2) * whole.w + 5]).toBe(255);
  });
});

describe('the node', () => {
  const r = bundle.resources['core/painted-oaks']!;

  test('the middle oak grows for five days, and a legacy stump still stands at full colour', () => {
    expect(r).toMatchObject({ painted: true, solid: false, output: 'core/log', yield: 3, tool: 'axe', growth_days: 5, respawn_ms: bundle.params.day_length_ms });
    expect(nodeLook(r, r.respawn_ms)).toEqual({ sprite: r.sprite_empty, alpha: 1, flat: false });
  });

  test('the oaks give one, three or five logs by joined size, a second each', () => {
    const pieces = parsePieces(read('valley-v1.pieces.json'), 'valley-v1')!.pieces;
    const rows = (read('valley-v1.crowns.json') as { pieces: [string, number, number, number, number][] }).pieces;
    const objects = rows.map(([who, x0, y0, w, h]) => ({ i: Number(who.split('#')[1]), kind: who.split(' ')[0]!, x0, y0, w, h, fx: 0, fy: 0 }));
    const drawn = joinTrees(file, { format: 1, scene: 'valley-v1', pieces }, objects);
    const cuts = (read('valley-v1.cuts.json') as { pieces: { w: number; h: number; at?: [number, number][] }[] }).pieces;
    const logs = nodes.map(([, i]) => {
      // a tree drawn again has the size of its cut
      const { w, h } = drawn.get(tileKey(i.x, i.y))?.box ?? cuts.find((p) => p.at?.some(([x, y]) => x === i.x && y === i.y))!;
      const kind = bundle.resources[i.source]!;
      expect(kind.active_ms, i.source).toBe(kind.yield * 1000);
      expect(kind.respawn_ms, i.source).toBe(bundle.params.day_length_ms);
      const size = i.source.startsWith('core/painted-valley-')
        ? (h < 75 ? 1 : h < 115 ? 3 : 5)
        : (w * h < 5000 ? 1 : w * h < 10000 ? 3 : 5);
      expect(kind.yield, `${i.x},${i.y} drawn ${w} x ${h}`).toBe(size);
      expect(kind.growth_days, i.source).toBe(size + 2);
      return kind.yield;
    });
    expect([1, 3, 5].map((n) => logs.filter((l) => l === n).length)).toEqual([2, 9, 1]);
  });

  test("the kit gives it no foot of its own while the painting draws it, and a tree's and a stump's foot where the painting has no piece for it", () => {
    const own = { ...bundle, map: { ...bundle.map, props: [] }, instances: Object.fromEntries(nodes) };
    const foot = { left: -2, right: 6, below: 0, hem: { left: -2, right: 6, gaps: Array<number>(8).fill(0) } };
    const [first] = nodes[0]!;
    const state = newState(own, 1);
    const at = (onPainting: (id: string) => boolean, down: boolean): number =>
      kitFeetOf(own, () => foot, {}, [], onPainting)({ tick: 0, state: down ? { ...state, nodes: { [first]: { readyAt: r.respawn_ms, draws: 1 } } } : state }).length;
    expect(at(() => true, false)).toBe(0);
    const one = at((id) => id !== first, false);
    expect(one).toBeGreaterThan(0);
    expect(at((id) => id !== first, true)).toBe(one);
  });

  test('a mark for logs points at an oak of the map while one stands, though a tree of the painting is nearer', () => {
    const id = 'test/bring';
    const base = Object.values(bundle.quests)[0]!;
    const b = { ...bundle, sprites: { ...bundle.sprites }, quests: { ...bundle.quests, [id]: { ...base, id, giver: undefined, steps: [{ kind: 'bring', item: 'core/log', qty: 1 }] } } } as unknown as typeof bundle;
    const s = newState(b, 1);
    for (const k of Object.keys(s.player.quests)) s.player.quests[k] = 'done';
    s.player.quests[id] = 'active';
    s.player.at = [16, 10];
    const own = new Set(nodes.map(([, i]) => tileKey(i.x, i.y)));
    const got = questTargets(b, s, 0);
    expect(got.length).toBeGreaterThan(0);
    for (const t of got) expect(own.has(tileKey(t.x, t.y))).toBe(false);
    const { x, y, h } = got[0]!;
    const source = Object.values(b.instances).find((i) => i.x === x && i.y === y && b.resources[i.source]?.output === 'core/log')!.source;
    const ref = b.resources[source]!.sprite;
    const art = b.sprites[ref]!;
    b.sprites[ref] = { ...art, h: art.h + art.density };
    expect(questTargets(b, s, 0)[0]).toEqual({ x, y, h: h + 1 });
    // with every other source gone the painting's trees are named
    for (const [n, i] of Object.entries(b.instances)) if (!b.resources[i.source]?.painted && b.resources[i.source]?.output === 'core/log') s.nodes[n] = { readyAt: 1e9, draws: 0 };
    const then = questTargets(b, s, 0);
    expect(then.length).toBeGreaterThan(0);
    for (const t of then) expect(own.has(tileKey(t.x, t.y))).toBe(true);
    const added = new Set(nodes.filter(([, i]) => i.source.startsWith('core/painted-valley-')).map(([, i]) => tileKey(i.x, i.y)));
    for (const t of then) expect(added.has(tileKey(t.x, t.y))).toBe(false);
    for (const [id, i] of nodes) if (!added.has(tileKey(i.x, i.y))) s.nodes[id] = { readyAt: 1e9, draws: 0 };
    expect(questTargets(b, s, 0).map((t) => tileKey(t.x, t.y)).sort()).toEqual([...added].sort());
    const [youngId, young] = nodes.find(([, i]) => i.source === 'core/painted-oaks')!;
    s.nodes[youngId] = { readyAt: 1000, regrowFrom: 0, draws: 0 };
    expect(questTargets(b, s, 599).map((t) => tileKey(t.x, t.y)).sort()).toEqual([...added].sort());
    expect(questTargets(b, s, 600).map((t) => tileKey(t.x, t.y))).toEqual([tileKey(young.x, young.y)]);
  });
});

test('a scaled mask keeps samples on its first row and column at a rounded edge', () => {
  const shape = { x0: 20, y0: 20, w: 5, h: 5, alpha: new Uint8Array(25).fill(255) };
  const trunk = { ...shape, i: 0, kind: 'oak', fx: 50, fy: 49 };
  const tree = { trunk, parts: [trunk], box: shape };
  expect(growthShape(shape, tree, 0.35)).toEqual({
    x0: 39, y0: 39, w: 2, h: 2, alpha: new Uint8Array(4).fill(255),
  });
});

test('a falling tree ends at the cut: a piece under it stays down, and a cut under the whole picture leaves it whole', () => {
  // 200 rows of a quarter unit from 100 down to 150: a cut at 145 leaves 180 rows over the stump
  expect(rowsOverCut(100, 0.25, 200, 145)).toBe(180);
  expect(rowsOverCut(100, 0.25, 200, 150)).toBeUndefined();
  expect(rowsOverCut(100, 0.25, 200, 99)).toBe(0);
});
