/** What stands up sorts by its foot row, whether or not a body can cross its tile: the figure is never drawn over a thing she stands behind (the owner's rule for trees). */
import { newState } from '@game/kernel';
import { describe, expect, test, vi } from 'vitest';

import classesFile from '../../tools/src/angles/classes.json' with { type: 'json' };
import { loadBundle } from '../../tools/test/helpers/world.js';
import { app } from '../src/app';
import { variantBase } from '../src/cast';
import { firstRow } from '../src/map-shift';
import { TUFTS, plantLook } from '../src/plantlook';
import { LIES_FLAT, airRow, figureDepth, propDepth } from '../src/prop-depth';
import { WorldScene } from '../src/scenes/world';
import { SignBoards } from '../src/sign-boards';
import { PaintedMount } from '../src/painted';
import { PaintedOffview } from '../src/painted-offview';
import { FOOT_DRAWN } from '../src/walking';

vi.mock('../src/kitart', async (original) => ({
  ...await original<typeof import('../src/kitart')>(),
  standingRows: () => ({ top: 0, bottom: 7, h: 8 }),
}));

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const T = 16;
const FLAT = 2;
/** more than any body's drawn feet reach below its row, in world units */
const FEET = 4;
const CLASS = classesFile.sprites as Record<string, string>;
const nameOf = (sprite: string): string => sprite.slice(sprite.lastIndexOf('/') + 1);
/** `core/base-kit:props/dead_tree` is `core/props/dead_tree` in the classes. */
const classOf = (sprite: string): string | undefined => CLASS[sprite.replace(/\/[^/:]+:/, '/')];
const isFlat = (cls: string): boolean => cls.startsWith('flat-');

const bundle = loadBundle();
const props = bundle.map.props;
const crossed = props.filter((p) => !p.solid);
/** A tuft is drawn a few units off its tile's foot (plantlook.ts), and that is its foot. */
const footOf = (p: (typeof props)[number]): number => (p.y + p.h) * T + (TUFTS.includes(nameOf(p.sprite)) ? plantLook(p.x, p.y - firstRow(bundle.map)).dy : 0);
const depthOf = (p: (typeof props)[number]): number => propDepth(nameOf(p.sprite), p.solid, footOf(p), FLAT);
/** A body on a tile stands on its lower edge (world.ts sortPlayer). */
const bodyOn = (row: number, feet: number): number => figureDepth((row + 1) * T, feet, Infinity);

describe('the valley\'s props a body can cross', () => {
  test('each has a class, by name', () => {
    expect(crossed.filter((p) => classOf(p.sprite) === undefined).map((p) => `${p.sprite} at ${p.x},${p.y}: add it to tools/src/angles/classes.json`)).toEqual([]);
    expect(new Set(crossed.map((p) => isFlat(classOf(p.sprite) ?? ''))).size, 'both kinds are there, so both rules are tried').toBe(2);
  });

  test('what stands covers a body on the tile behind and is covered by one in front; what lies flat is under both', () => {
    const wrong: string[] = [];
    for (const p of crossed) {
      const flat = isFlat(classOf(p.sprite) ?? '');
      for (const feet of [0, FEET]) {
        const covers = depthOf(p) > bodyOn(p.y - 1, feet);
        const covered = depthOf(p) < bodyOn(p.y + p.h, feet);
        if (covers === flat || !covered) wrong.push(`${nameOf(p.sprite)} ${p.x},${p.y}: depth ${depthOf(p)}, behind ${bodyOn(p.y - 1, feet)}, in front ${bodyOn(p.y + p.h, feet)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

test('every solid tree covers a body behind it too', () => {
  const trees = props.filter((p) => /(^|_)tree(_|$)/.test(nameOf(p.sprite)));
  expect(trees.length).toBeGreaterThan(1);
  for (const p of trees) expect(depthOf(p), `${nameOf(p.sprite)} ${p.x},${p.y}`).toBeGreaterThan(bodyOn(p.y - 1, FEET));
});

test('the game\'s list of flat props is the classes\' own', () => {
  const flat = Object.entries(CLASS).filter(([key, cls]) => key.includes('/props/') && isFlat(cls)).map(([key]) => variantBase(nameOf(key)));
  expect([...LIES_FLAT].sort()).toEqual([...new Set(flat)].sort());
});

test('the scene lays every prop a body can cross at that depth, by the name it reads itself', () => {
  /** the depth of each thing drawn, in the map's order: one a prop */
  const laid: number[] = [];
  /** a drawn thing that remembers its depth; everything else it is asked for answers with itself */
  const thing = (at?: number): unknown => {
    const self: unknown = new Proxy({}, { get: (_, k) => (k === 'setDepth' ? (d: number) => { if (at !== undefined) laid[at] = d; return self; } : k === 'x' || k === 'y' ? 0 : k === 'texture' ? { key: '' } : () => self) });
    return self;
  };
  const next = (): unknown => thing(laid.push(Number.NaN) - 1);
  app.bundle = bundle;
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, {
    b: { ...bundle, map: { ...bundle.map, props: crossed } }, signBoards: new SignBoards(), noCast: new Set(), hazards: [], cycles: [], lampPosts: [],
    signs: new Map(), notes: new Map(), searches: new Map(), litBy: new Map(), fireAt: new Map(), tops: new Map(), impactProps: new Map(),
    drawnCreature: () => undefined, addLamp: () => undefined,
    add: { image: () => thing(), sprite: next },
    standing: next,
  });
  (scene as unknown as { buildProps(): void }).buildProps();
  expect(laid.map((d, i) => `${crossed[i]?.sprite} ${crossed[i]?.x},${crossed[i]?.y}: ${d}`)).toEqual(crossed.map((p) => `${p.sprite} ${p.x},${p.y}: ${depthOf(p)}`));
});

test('a picked node and every stage of its way back stand, so they sort by their foot row too, a tree to fell by the foot it is drawn on', () => {
  const kinds = Object.entries(bundle.resources).filter(([, r]) => !r.hours);
  /** each kind's stages, by the share of its way back still to go: just gathered, half way, all but there, ready */
  const cases = kinds.flatMap(([id, r]) => [1, 0.5, 0.01, 0].map((share) => ({ id: `${id}#${share}`, source: id, left: Math.ceil(r.respawn_ms * share) })));
  // two that stand on the land: one whose row is held below its drawn foot's height, one whose row stays on its tile's edge (ROW_HELD)
  for (const id of ['core/oak-trees#14', 'core/oak-trees#16']) cases.push({ id, source: bundle.instances[id]!.source, left: 0 });
  const FOOT = 160;
  /** the drawn foot's height over the tile's lower edge, art px, as the scene keeps it; a row is in world units */
  const BELOW = 11;
  const depths = new Map<string, number>();
  const node = (id: string): unknown => {
    const self: unknown = new Proxy({}, { get: (_, k) => (k === 'setDepth' ? (d: number) => { depths.set(id, d); return self; } : k === 'y' ? FOOT : k === 'x' ? 0 : k === 'scaleX' || k === 'scaleY' ? 1 : k === 'getData' ? () => 1 : k === 'texture' ? { key: '' } : () => self) });
    return self;
  };
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, {
    b: { ...bundle, instances: Object.fromEntries(cases.map((c) => [c.id, { kind: 'resource', source: c.source, x: 0, y: 9 }])) },
    session: { pos: [0, 0], tick: 0, state: { ...newState(bundle, 1), nodes: Object.fromEntries(cases.map((c) => [c.id, { readyAt: c.left }])) } },
    nodes: new Map(cases.map((c) => [c.id, node(c.id)])), held: new Set(), appearing: new Set(), digs: new Map(), paintedNodes: new Map(), ready: () => false,
    kitBelow: new Map(Object.keys(bundle.sprites).map((ref) => [ref, BELOW])),
  });
  (scene as unknown as { refreshNodes(): void }).refreshNodes();
  expect(cases.length).toBeGreaterThan(20);
  const solid = new Set(cases.filter((c) => bundle.resources[c.source]!.solid).map((c) => c.id));
  expect(solid.size).toBeGreaterThan(0);
  expect([...depths].filter(([id, d]) => d !== (solid.has(id) ? FOOT - (id.endsWith('#14') ? 9 : id.endsWith('#16') ? 0 : BELOW) / 4 : FOOT))).toEqual([]);
  expect(depths.size).toBe(cases.length);
});

test('the periodic refresh visits the twelve regrowing painted trees and no full-grown trees', () => {
  const source = 'core/painted-oaks';
  const instances = Object.fromEntries(Array.from({ length: 12 }, (_, x) => [
    source + '#' + x, { kind: 'resource', source, x, y: 0 },
  ]));
  const add = vi.fn();
  const ready = vi.fn(() => true);
  const treeFoot = vi.fn((x: number) => [x * T, T]);
  const growTree = vi.fn();
  const b = { ...bundle, instances };
  const state = newState(bundle, 1);
  const session = { state, tick: 600 };
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, {
    b, session, held: new Set(), growthHeight: () => 8,
    add: { sprite: add }, ready, nodes: new Map(), paintedNodes: new Map(), paintedRegrowing: new Set(), nodeAt: new Map(), digs: new Map(), kitOakFeet: new Map(),
  }) as unknown as { buildNodes(): void; refreshNodes(): void; paintedNodes: Map<string, unknown>; nodes: Map<string, unknown> };
  const saved = app.painted;
  app.painted = { treeFoot, treeHeight: () => 24, growTree, oakStage: () => undefined, mistNode: () => {} } as unknown as typeof app.painted;
  try {
    scene.buildNodes();
    expect(treeFoot).toHaveBeenCalledTimes(12);
    expect(scene.paintedNodes.size).toBe(12);
    expect(scene.nodes.size).toBe(0);
    for (let i = 0; i < 4; i++) scene.refreshNodes();
    expect(add).toHaveBeenCalledTimes(0);
    expect(ready).toHaveBeenCalledTimes(0);
    expect(growTree).not.toHaveBeenCalled();
    state.nodes = Object.fromEntries(Object.keys(instances).map((id) => [id, { readyAt: 1000, regrowFrom: 0, draws: 1 }]));
    scene.refreshNodes();
    expect(growTree).toHaveBeenCalledTimes(12);
    session.tick = 601;
    growTree.mockClear();
    scene.refreshNodes();
    expect(growTree).toHaveBeenCalledTimes(12);
    session.tick = 1000;
    scene.refreshNodes();
    growTree.mockClear();
    for (let i = 0; i < 4; i++) scene.refreshNodes();
    expect(growTree).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledTimes(0);
    expect(ready).toHaveBeenCalledTimes(0);
  } finally {
    app.painted = saved;
  }
});

test('a spent painted tree waits for release and tracks only its living stump through two falls', () => {
  const id = 'core/painted-oaks#0';
  const tile = [15, 14];
  const respawn = bundle.resources['core/painted-oaks']!.respawn_ms;
  const state = newState(bundle, 1);
  const session = { state, tick: 0 };
  const add = vi.fn(() => ({
    texture: { key: 'core/base-kit:props/oak_stump' },
    x: 248, y: 235, displayWidth: 16, displayHeight: 8, cameraFilter: 0,
    getData() { return undefined; },
    getBounds: () => ({ left: 240, top: 227, right: 256, bottom: 235 }),
    setData() { return this; },
    setScale() { return this; },
    setOrigin() { return this; },
    setDepth() { return this; },
    setAlpha() { return this; },
    destroy: vi.fn(),
  }));
  const growTree = vi.fn();
  const nodes = new Map();
  const noCast = new Set();
  const caster = { enabled: true };
  const cast = { add: vi.fn(), of: () => caster, remove: vi.fn() };
  const held = new Set([id]);
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, {
    b: bundle, session, nodes, noCast, held, cast, appearing: new Set(), digs: new Map(), kitBelow: new Map(), add: { sprite: add },
    paintedRegrowing: new Set(), growthHeight: () => 8,
    paintedNodes: new Map([[id, { tile, foot: [248, 235] }]]),
  }) as unknown as { refreshNodes(): void };
  const offview = new PaintedOffview<ReturnType<typeof add>>();
  const crownFeet = new Map<unknown, object>();
  const saved = app.painted;
  app.painted = Object.assign(Object.create(PaintedMount.prototype) as PaintedMount, { growTree, treeHeight: () => 24, offview, crownFeet, nodeSkin: (_: string, ref: string) => ref, oakStage: () => undefined, mistNode: () => {} });
  try {
    scene.refreshNodes();
    state.nodes = { ...state.nodes, [id]: { readyAt: respawn, draws: 1 } };
    scene.refreshNodes();
    expect(add).toHaveBeenCalledTimes(0);
    held.delete(id);
    scene.refreshNodes();
    scene.refreshNodes();
    expect(add).toHaveBeenCalledTimes(1);
    const stump = add.mock.results[0]!.value;
    expect(nodes.get(id)).toBe(stump);
    crownFeet.set(stump, {});
    expect(caster.enabled).toBe(false);
    expect(growTree).toHaveBeenCalledWith(...tile, 0, 0, false);
    session.tick = respawn;
    scene.refreshNodes();
    expect(growTree).toHaveBeenLastCalledWith(...tile, 1, 1, true);
    expect(nodes.has(id) || noCast.has(stump)).toBe(false);
    expect(stump.destroy).toHaveBeenCalledOnce();
    expect(crownFeet.size, 'a tree that is gone shades no crown').toBe(0);
    state.nodes = { ...state.nodes, [id]: { readyAt: respawn * 2, draws: 2 } };
    scene.refreshNodes();
    expect(add).toHaveBeenCalledTimes(2);
    const second = add.mock.results[1]!.value;
    expect([...(offview as unknown as { members: Map<unknown, unknown> }).members.keys()]).toEqual([second]);
    expect(second.destroy).not.toHaveBeenCalled();
  } finally {
    app.painted = saved;
  }
});

test('a felled piece keeps its own foot shade slot when its id differs from its position', () => {
  const trunk = { i: 11, kind: 'oak', x0: 20, y0: 10, w: 60, h: 80, fx: 40, fy: 88 };
  const tree = { trunk, parts: [trunk], box: trunk };
  const mount = Object.assign(Object.create(PaintedMount.prototype), {
    scene: { objects: [trunk] }, hasAlpha: () => true, shadeMass: [true],
    hold: new Set(), shadeShare: { set: vi.fn() }, litMinute: 0, piecesVersion: 0, sprites: [],
    alteredTrees: new Map([[tree, { size: 0, cover: 0 }]]),
  }) as { shadeObjects(l: { al: number }): void; footGrowth: Map<number, null> };
  mount.shadeObjects({ al: 0.5 });
  expect([...mount.footGrowth]).toEqual([[0, null]]);
});

test('felling removes just that tree’s shelter, including a seat on the next tile', () => {
  const trunk = { i: 110, kind: 'oak', x0: 2092, y0: 243, w: 69, h: 78, fx: 2123, fy: 320 };
  const shelter = { format: 1, scene: 'valley-v1', trees: [
    { cell: [33, 4], stand: [2123, 328], crown: [2125, 272], foot: 321, piece: 'oak #110' },
    { cell: [34, 3], stand: [2228, 254], crown: [2236, 210], foot: 243, piece: 'oak #87' },
  ] };
  const tree = { trunk, parts: [trunk], box: trunk };
  const foot = { x: 2123 + 64, y: 320 + 6 * 64 - FOOT_DRAWN, r: 12 };
  const plateShade = vi.fn();
  const mount = Object.assign(Object.create(PaintedMount.prototype), {
    scene: { id: 'valley-v1', cell: 64 }, shelter, x0: 1, y0: 6,
    paintedTrees: new Map([['33,10', tree]]), treeByPiece: new Map([[110, tree]]), treeByFoot: new Map([['2123,320', tree]]), discs: [foot],
    felled: new Set(), alteredTrees: new Map(), fallBoxes: [], sprites: [], spriteObj: [], woods: { plateShade },
  }) as PaintedMount;
  const changed = vi.fn();
  const { crowns, birds, cuttable } = mount.treeShelter(41, changed);
  const seat = 10 * 41 + 34;
  const neighbour = 9 * 41 + 35;
  expect(cuttable).toEqual(new Set([seat]));
  const standing = crowns.get(seat);
  const other = crowns.get(neighbour);
  mount.growTree(33, 10, 0, 0, false);
  expect([...crowns.keys()]).toEqual([neighbour]);
  expect(mount.trunkDiscs).toEqual([]);
  mount.growTree(33, 10, 0.7, 0.65, false);
  expect(crowns.get(seat)).toBeDefined();
  expect(birds.has(seat)).toBe(false);
  expect(mount.trunkDiscs[0]).toMatchObject({ r: 12 * 0.65 });
  const discs = mount.trunkDiscs;
  mount.growTree(33, 10, 0.74, 0.65, false);
  expect(mount.trunkDiscs).toBe(discs);
  expect(plateShade).toHaveBeenLastCalledWith(trunk.i, 0.74, mount.treeFoot(33, 10));
  mount.growTree(33, 10, 0.9, 0.89, true);
  expect(birds.get(seat)).toBe(crowns.get(seat));
  expect(crowns.get(neighbour)).toBe(other);
  mount.growTree(33, 10, 1, 1, true);
  expect(crowns.get(seat)).toBe(standing);
  expect(mount.trunkDiscs[0]).toBe(foot);
  expect(changed).toHaveBeenCalledTimes(4);
});

test('the copy of a felled tree falls in the tree\'s own row, over its stump, and not before whoever stood in front of the tree', () => {
  for (const [tree, stump] of [[157.25, 157], [157.25, 159]] as const) {
    const img = { x: 8, y: 160, depth: tree as number, angle: 0, scaleX: 0.8, scaleY: 0.8, getData: () => 1, texture: { key: 'core/base-kit:props/tree_oak' }, frame: { name: '__BASE' } };
    const copy = {
      texture: img.texture, depth: NaN,
      setDepth(d: number) { this.depth = d; return this; },
      setOrigin() { return this; },
      setAngle() { return this; },
      setFlipX() { return this; },
      setData() { return this; },
      setScale() { return this; },
    };
    const fell = vi.fn();
    const scene = Object.assign(Object.create(WorldScene.prototype) as object, {
      b: bundle, nodes: new Map([['core/oak-trees#11', img]]), add: { sprite: () => copy },
      endWork: () => undefined, refreshNodes: () => { img.depth = stump; }, faceFrame: () => undefined, fall: fell,
    });
    (scene as unknown as { finishWork(s: unknown, w: unknown, out: boolean): void }).finishWork({}, { node: 'core/oak-trees#11', kind: 'fell', facing: 'left' }, true);
    expect(fell).toHaveBeenCalledOnce();
    expect(fell).toHaveBeenCalledWith([copy], 'left', 'core/oak-trees#11', 0.8);
    expect(copy.depth).toBeCloseTo(Math.max(tree, stump) + 0.01, 5);
  }
});

test('the row of a jumping figure goes from the take-off to the landing and never back, whatever the ground under it answers on the way', () => {
  const flight = (from: number, ground: readonly number[], to: number): number[] => {
    let row = from;
    return ground.map((now) => (row = airRow(row, now, to)));
  };
  // northward, a foot beside the way lifts the ground's answer and lets go again
  expect(flight(100, [98, 104, 94, 99, 90, 70, 88], 80)).toEqual([98, 98, 94, 94, 90, 80, 80]);
  // southward
  expect(flight(80, [82, 60, 90, 84, 120], 100)).toEqual([82, 82, 90, 90, 100]);
  // one row at both ends: it stays
  expect(flight(90, [120, 40, 95], 90)).toEqual([90, 90, 90]);
});
