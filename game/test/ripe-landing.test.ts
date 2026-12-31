/**
 * A jump from standing toward a tile with a ripe plant or a ready stone on it. The kernel lets her land there (only a tree and a solid prop close their tile to a jump), and on
 * painted ground the thing is a foot inside its tile, as it is for a walk (#1036): she comes down beside it, and never on it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, vi } from 'vitest';

import { type Action, type State, type Tile, isGap, makeWalkable, newState, step } from '@game/kernel';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { hopLanding } from '../src/flight';
import { footOf, kitFeetOf } from '../src/kit-feet';
import { type BlocksFile, blockFeet, closedRings, insidePolygon, landDiscs } from '../src/painted-blocks';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { WorldScene } from '../src/scenes/world';
import { ART_PX, FOOT_DRAWN, FOOT_RADIUS, type Disc, type Open, boxFree, canEnter, jumpTarget, trunkDiscsOf } from '../src/walking';
import { paintedOakAt } from './helpers/painted-oaks';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});

const PAINTED = join(dirname(fileURLToPath(import.meta.url)), '..', 'painted');
const read = <T>(...path: string[]): T => JSON.parse(readFileSync(join(PAINTED, ...path), 'utf8')) as T;
const blocks = read<BlocksFile>('valley-v1.blocks.json');
const scene = read<{ feet: [number, number, number][] }>('..', 'public', 'painted', 'valley-v1', 'scene.json');
const footed = read<{ feet: string[] }>('valley-v1.rests.json').feet;
const O = 1; // one ring round the scene, below the rows that wait for paint: scene px (x, y) is world art px (x + 64, y + 64 * OY)
const OY = 1 + PAINTED_TOP_ROWS;

const base = loadBundle();
const begun = step(base, newState(base, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!begun.ok) throw new Error(begun.error);
const { state } = begun;

const readKitFoot = (ref: string) => {
  const info = base.sprites[ref]!;
  const [, creator, , ...file] = info.url.split('/');
  const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
  const frame = new Uint8Array(info.w * info.h * 4);
  for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
  return footOf(frame, info.w, info.h, 4 / info.density);
};
/** every foot the scene hands the walker: the painted land's, the map's props' and the nodes', all of them ready */
const paintedOak = paintedOakAt(base);
const feet = kitFeetOf(base, readKitFoot, {}, footed, paintedOak)({ state, tick: 0 }, landDiscs(O, OY)(blocks, [scene, () => scene.feet]));
const mid = (t: number): number => (t + 0.5) * ART_PX;
const tileOf = (x: number, y: number): Tile => [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
const about = new Map<string, Disc[]>();
/** the feet within a jump of a body point, each tile's picked once */
const near = (x: number, y: number): Disc[] => {
  const [tx, ty] = tileOf(x, y);
  const key = `${tx},${ty}`;
  let found = about.get(key);
  if (!found) about.set(key, (found = feet.filter((d) => Math.abs(d.x - mid(tx)) < 5 * ART_PX && Math.abs(d.y - mid(ty)) < 5 * ART_PX)));
  return found;
};
const lineFeet = trunkDiscsOf(blockFeet(blocks), O, OY);
const rings = closedRings(blocks);
/** painted.ts `inBlock` */
const inBlock = (x: number, y: number): boolean =>
  rings.some((ring) => insidePolygon(x - O * ART_PX, y + FOOT_DRAWN - OY * ART_PX, ring)) || lineFeet.some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS);

const tiles = makeWalkable(base);
const under = makeWalkable(base, true);
const nodeAt = new Map(Object.entries(base.instances).map(([id, i]) => [`${i.x},${i.y}`, id]));
const walk: Open = (x, y, from) => canEnter(base, under, nodeAt, { pos: [0, 0], tick: 0, state }, x, y, from, true);
const free = (x: number, y: number): boolean => boxFree(x, y, walk, near(x, y)) && !inBlock(x, y);
const FACING = [['right', 1, 0], ['left', -1, 0], ['down', 0, 1], ['up', 0, -1]] as const;
type Way = (typeof FACING)[number];

const aim = (x: number, y: number, facing: Way[0]): Tile | undefined => jumpTarget(base, tiles, nodeAt, { pos: tileOf(x, y), tick: 0, state, facing }, true);
/** Where a jump from standing sets her down (world.ts `jump`). */
const lands = (x: number, y: number, [facing, dx, dy]: Way): readonly [number, number] | undefined => {
  const to = aim(x, y, facing);
  const node = to && nodeAt.get(to.join());
  return to && hopLanding({ air: (tx, ty) => under(tx, ty, state.player) || isGap(base, tx, ty), walk, shut: inBlock, discs: near(x, y) }, [x, y], [dx, dy], to, node !== undefined && paintedOak(node));
};
const kernelJump = (from: Tile, at: Tile) => {
  const there: State = { ...state, player: { ...state.player, at: from } };
  return step(base, there, { t: 'jump', at }, 60_000);
};
const nodes = Object.values(base.instances).filter((i) => i.kind === 'resource');
const solid = (source: string): boolean => base.resources[source]!.solid === true;

test('her very first press on the west bank: from the waking tile, facing the herbs, she jumps and lands beside the plant', () => {
  const { wake } = base.pockets['core/west-bank']!;
  const herb = nodes.find((n) => n.source === 'core/bank-herbs' && n.x === wake.x && n.y === wake.y + 1)!;
  expect(herb, 'the herbs grow on the tile below').toBeDefined();
  const to = lands(mid(wake.x), mid(wake.y), FACING[2]);
  expect(to, 'she is not refused').toBeDefined();
  expect(tileOf(...to!)).toEqual([herb.x, herb.y]);
  expect(free(...to!), 'on free ground').toBe(true);
  expect(kernelJump([wake.x, wake.y], [herb.x, herb.y])).toMatchObject({ ok: true });
});

const { wake } = base.pockets['core/west-bank']!;
const waking = [mid(wake.x), mid(wake.y)] as const;
test.each([
  { land: 'painted', feetOf: () => feet, at: waking, facing: 'down', asked: [6, 13] },
  // with no painted ground a ready node is a wall to the walk, and so to the jump
  { land: 'pixel', feetOf: undefined, at: waking, facing: 'down', asked: undefined },
  { land: 'painted beside a joined oak', feetOf: () => feet, at: [1096, 1096], facing: 'left', asked: undefined },
] as const)('the jump key itself, on $land ground', ({ feetOf, at, facing, asked }) => {
  const [x, y] = at;
  const acts: Action[] = [];
  const toast = vi.fn();
  app.ui = { toast } as unknown as typeof app.ui;
  app.painted = (feetOf && { inBlock, trunkDiscs: [] }) as unknown as typeof app.painted;
  const session = { bundle: base, state, tick: 0, pos: tileOf(x, y), facing, act: (a: Action) => { acts.push(a); return new Promise(() => undefined); } };
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    b: base, session, nodeAt, paintedNodes: { has: paintedOak }, walkable: tiles, walkGround: feetOf ? under : tiles, kitFeet: feetOf, body: { x, y, moving: false },
    room: undefined, falling: false, hop: null, hopAsked: false, paceX: 0, paceY: 0, canControl: () => true,
  }) as unknown as { jump(): void };
  world.jump();
  expect(acts).toEqual(asked ? [{ t: 'jump', at: asked }] : []);
  expect(toast).toHaveBeenCalledTimes(asked ? 0 : 1);
});

test('from every free place beside a ready plant or stone she lands clear of every foot, and the kernel says yes; a tree and a fish in the water are refused as before', () => {
  const presses: Record<string, { all: number; refused: number }> = {};
  const onFoot: string[] = [];
  const unkind: string[] = [];
  const asked = new Set<string>();
  for (const node of nodes) for (const way of FACING) {
    const from: Tile = [node.x - way[1], node.y - way[2]];
    if (!tiles(from[0], from[1], state.player)) continue;
    for (let y = from[1] * ART_PX + 8; y < (from[1] + 1) * ART_PX; y += 16) for (let x = from[0] * ART_PX + 8; x < (from[0] + 1) * ART_PX; x += 16) {
      if (!free(x, y)) continue;
      const count = (presses[node.source] ??= { all: 0, refused: 0 });
      count.all++;
      const to = lands(x, y, way);
      if (!to) { count.refused++; continue; }
      const press = `${node.source} from ${x},${y} ${way[0]} to ${to.join()}`;
      if (!free(...to)) onFoot.push(press);
      const at = tileOf(...to);
      const pair = `${from.join()} ${at.join()}`;
      if (asked.has(pair)) continue;
      asked.add(pair);
      const said = kernelJump(from, at);
      if (!said.ok) unkind.push(`${press}: ${said.error}`);
    }
  }
  console.log('presses toward a ready node:', JSON.stringify(presses));
  expect(onFoot).toEqual([]);
  expect(unkind).toEqual([]);
  const open = Object.entries(presses).filter(([source]) => !solid(source) && source !== 'core/river-fish');
  // 2582 presses on 26.12: 942 at trees and fish, all refused, and 16 of the other 1640, at reeds and mushrooms; before, every one was refused
  const all = open.reduce((n, [, p]) => n + p.all, 0);
  expect(all).toBeGreaterThan(1000);
  // a share and no count: a thing drawn beside a plant may well take a few landings
  expect(open.reduce((n, [, p]) => n + p.refused, 0) / all).toBeLessThan(0.05);
  for (const [source, p] of Object.entries(presses)) if (solid(source) || source === 'core/river-fish') expect(p.refused, source).toBe(p.all);
}, 60_000);
