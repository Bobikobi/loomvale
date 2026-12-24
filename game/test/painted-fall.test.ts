/** The painting's own trees that fall (painted-fall.ts): the join of node and piece, the lamps' mask and the forest floor's shade worked out again over a tree's box alone, and given back. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { newState } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { nodeLook } from '../src/growth';
import { kitFeetOf } from '../src/kit-feet';
import { COVER, coverMasks, type CoverMasks } from '../src/painted-cover';
import { fallenCover, joinShapes, joinTrees, lightMeets, parseTrees, restampBox, tileKey, type Shape } from '../src/painted-fall';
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

test('the pieces of one tree are one shape', () => {
  const [a, b] = [crown(0, 0, 4, 4), crown(3, 2, 4, 4)];
  const one = joinShapes([a, b]);
  expect([one.x0, one.y0, one.w, one.h]).toEqual([0, 0, 7, 6]);
  expect(picture(8, 8, [one])).toEqual(picture(8, 8, [a, b]));
  expect(joinShapes([a])).toBe(a);
});

describe('which piece is which tree', () => {
  test('every node of the painted oaks has one line, and every line is a node', () => {
    expect(nodes).toHaveLength(15);
    expect(file.trees.map((t) => tileKey(t.x, t.y)).sort()).toEqual(nodes.map(([, i]) => tileKey(i.x, i.y)).sort());
    expect(new Set(file.trees.map((t) => t.piece)).size).toBe(15);
  });

  test("each line's first piece holds the trunk: its foot stands on the tile or on one beside it", () => {
    const pieces = parsePieces(read('valley-v1.pieces.json'), 'valley-v1')!;
    const crowns = (read('valley-v1.crowns.json') as { pieces: [string, number, number, number, number, number, string][] }).pieces;
    const byNumber = new Map(crowns.map((c) => [c[0].split('#')[1], c]));
    for (const t of file.trees) {
      const i = Object.keys(pieces.pieces).find((k) => pieces.pieces[k] === t.piece)!;
      const [who, x, , w, , foot] = byNumber.get(i)!;
      expect(who, t.piece).toBe(`oak #${i}`);
      // the painting's first tile is the map's tile 1
      expect(Math.abs(Math.floor(foot / 64) + 1 - t.y), t.piece).toBeLessThanOrEqual(1);
      expect(x < (t.x + 1) * 64 && x + w > (t.x - 2) * 64, t.piece).toBe(true);
    }
  });

  test('the pieces that are no single tree stay out: each took something else with it, or left a crown in the air', () => {
    const pieces = parsePieces(read('valley-v1.pieces.json'), 'valley-v1')!.pieces;
    const named = file.trees.flatMap((t) => [t.piece, ...(t.parts ?? [])]);
    // 382 a pine without its trunk, 414 two trunks without their crowns, 424 three pines and a bush, 435 two pines, an oak and the ruined pillar, 440 crowns without a trunk; 426's crown lies partly in 414
    for (const i of ['382', '414', '424', '426', '435', '440']) expect(named, i).not.toContain(pieces[i]);
    expect(new Set(named).size).toBe(named.length);
  });

  test('a file of another land, a wrong row or a lost piece joins nothing', () => {
    expect(parseTrees(file, 'elsewhere')).toBeUndefined();
    expect(parseTrees({ ...file, trees: [{ x: 1.5, y: 2, piece: '567fb58e3447' }] }, 'valley-v1')).toBeUndefined();
    expect(parseTrees({ ...file, trees: [{ x: 1, y: 2, piece: 'oak' }] }, 'valley-v1')).toBeUndefined();
    expect(parseTrees({ ...file, trees: [{ x: 1, y: 2, piece: '567fb58e3447', parts: ['leaf'] }] }, 'valley-v1')).toBeUndefined();
    const o = { i: 3, kind: 'oak', x0: 0, y0: 0, w: 1, h: 1, fx: 0, fy: 0 };
    const [trunk, tip] = ['567fb58e3447', '304c68072d4b'];
    const one = { ...file, trees: [{ x: 15, y: 9, piece: trunk, parts: [tip] }] };
    const pieces = { format: 1 as const, scene: 'valley-v1', pieces: { '3': trunk, '4': tip } };
    const p = { ...o, i: 4, kind: 'rock', x0: -5, y0: -7, w: 3, h: 3 };
    expect([...joinTrees(one, pieces, [p, o])]).toEqual([['15,9', { trunk: o, parts: [o, p], box: { x0: -5, y0: -7, w: 6, h: 8 } }]]);
    // half a tree never falls
    expect(joinTrees(one, pieces, [o]).size).toBe(0);
    expect(joinTrees(undefined, pieces, [o]).size).toBe(0);
  });
});

describe('the lamps mask over a tree', () => {
  const [W, H] = [200, 160];
  const tree = crown(60, 40, 50, 60);
  const beside = crown(100, 60, 40, 50);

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

  test('only a lamp whose square reaches the change is filled again', () => {
    const r = { x0: 100, y0: 100, x1: 150, y1: 160 };
    expect(lightMeets([60, 120], 50, r, 0)).toBe(true);
    expect(lightMeets([40, 120], 50, r, 0)).toBe(false);
    expect(lightMeets([40, 120], 50, r, 15)).toBe(true);
    expect(lightMeets([125, 300], 100, r, 15)).toBe(false);
  });
});

describe('the forest floor under a tree that fell', () => {
  const [W, H] = [640, 560];
  // a ring of crowns round a floor, two of them side by side
  const wood = [crown(200, 200, 80, 70), crown(290, 190, 80, 80), crown(190, 300, 70, 90), crown(300, 310, 90, 80), crown(250, 380, 80, 70), crown(420, 240, 70, 90)];
  const whole = coverMasks(picture(W, H, wood), W, H, COVER);
  const without = (gone: readonly number[]): CoverMasks => coverMasks(picture(W, H, wood.filter((_, k) => !gone.includes(k))), W, H, COVER);
  const patched = (gone: readonly number[]): CoverMasks => run(fallenCover(whole, W, H, gone.map((k) => wood[k]!), wood.filter((_, k) => !gone.includes(k))));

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

  test('it is an oak that is back after one game day, and its stump keeps its full colour and stands up', () => {
    expect(r).toMatchObject({ painted: true, solid: false, output: 'core/log', yield: 3, tool: 'axe', respawn_ms: bundle.params.day_length_ms });
    expect(nodeLook(r, r.respawn_ms)).toEqual({ sprite: r.sprite_empty, alpha: 1, flat: false });
  });

  test('a tree gives logs by the size it is drawn in: 1, 3 or 5, a second each', () => {
    const pieces = parsePieces(read('valley-v1.pieces.json'), 'valley-v1')!.pieces;
    const rows = (read('valley-v1.crowns.json') as { pieces: [string, number, number, number, number][] }).pieces;
    const objects = rows.map(([who, x0, y0, w, h]) => ({ i: Number(who.split('#')[1]), kind: who.split(' ')[0]!, x0, y0, w, h, fx: 0, fy: 0 }));
    const drawn = joinTrees(file, { format: 1, scene: 'valley-v1', pieces }, objects);
    const logs = nodes.map(([, i]) => {
      const { w, h } = drawn.get(tileKey(i.x, i.y))!.box;
      const kind = bundle.resources[i.source]!;
      expect(kind.active_ms, i.source).toBe(kind.yield * 1000);
      expect(kind.yield, `${i.x},${i.y} drawn ${w} x ${h}`).toBe(w * h < 5000 ? 1 : w * h < 10000 ? 3 : 5);
      return kind.yield;
    });
    expect([1, 3, 5].map((n) => logs.filter((l) => l === n).length)).toEqual([1, 13, 1]);
  });

  test("the kit gives it no foot of its own while the painting draws it, and a tree's and a stump's foot where the painting has no piece for it", () => {
    const own = { ...bundle, map: { ...bundle.map, props: [] }, instances: Object.fromEntries(nodes) };
    const foot = { left: -2, right: 6, below: 0 };
    const [first] = nodes[0]!;
    const at = (onPainting: (id: string) => boolean, down: boolean): number =>
      kitFeetOf(own, () => foot, onPainting)({ tick: 0, state: { nodes: down ? { [first]: { readyAt: r.respawn_ms, draws: 1 } } : {} } as never }).length;
    expect(at(() => true, false)).toBe(0);
    const one = at((id) => id !== first, false);
    expect(one).toBeGreaterThan(0);
    expect(at((id) => id !== first, true)).toBe(one);
  });

  test('a mark for logs points at an oak of the map while one stands, though a tree of the painting is nearer', () => {
    const id = 'test/bring';
    const base = Object.values(bundle.quests)[0]!;
    const b = { ...bundle, quests: { ...bundle.quests, [id]: { ...base, id, giver: undefined, steps: [{ kind: 'bring', item: 'core/log', qty: 1 }] } } } as unknown as typeof bundle;
    const s = newState(b, 1);
    for (const k of Object.keys(s.player.quests)) s.player.quests[k] = 'done';
    s.player.quests[id] = 'active';
    s.player.at = [16, 10];
    const own = new Set(nodes.map(([, i]) => tileKey(i.x, i.y)));
    const got = questTargets(b, s, 0);
    expect(got.length).toBeGreaterThan(0);
    for (const t of got) expect(own.has(tileKey(t.x, t.y))).toBe(false);
    // with every other source gone the painting's trees are named
    for (const [n, i] of Object.entries(b.instances)) if (!b.resources[i.source]?.painted && b.resources[i.source]?.output === 'core/log') s.nodes[n] = { readyAt: 1e9, draws: 0 };
    const then = questTargets(b, s, 0);
    expect(then.length).toBeGreaterThan(0);
    for (const t of then) expect(own.has(tileKey(t.x, t.y))).toBe(true);
  });
});
