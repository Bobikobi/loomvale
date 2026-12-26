/**
 * A jump from standing toward a tile with a ripe plant or a ready stone on it. The kernel lets her land there (only a tree and a solid prop close their tile to a jump), and on
 * painted ground the thing is a foot inside its tile, as it is for a walk (#1036): she comes down beside it, and never on it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { type State, type Tile, isGap, makeWalkable, newState, step } from '@game/kernel';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { hopLanding } from '../src/flight';
import { footOf, kitFeetOf } from '../src/kit-feet';
import { type BlocksFile, blockFeet, closedRings, insidePolygon, landDiscs } from '../src/painted-blocks';
import { ART_PX, FOOT_DRAWN, FOOT_RADIUS, type Disc, type Open, boxFree, canEnter, jumpTarget, trunkDiscsOf } from '../src/walking';

const PAINTED = join(dirname(fileURLToPath(import.meta.url)), '..', 'painted');
const read = <T>(...path: string[]): T => JSON.parse(readFileSync(join(PAINTED, ...path), 'utf8')) as T;
const blocks = read<BlocksFile>('valley-v1.blocks.json');
const scene = read<{ feet: [number, number, number][] }>('..', 'public', 'painted', 'valley-v1', 'scene.json');
const footed = read<{ feet: string[] }>('valley-v1.rests.json').feet;
const O = 1; // one ring round the scene: scene px (x, y) is world art px (x + 64, y + 64)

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
const feet = kitFeetOf(base, readKitFoot, {}, footed)({ state, tick: 0 }, landDiscs(O, O)(blocks, [scene, () => scene.feet]));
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
const lineFeet = trunkDiscsOf(blockFeet(blocks), O, O);
const rings = closedRings(blocks);
/** painted.ts `inBlock` */
const inBlock = (x: number, y: number): boolean =>
  rings.some((ring) => insidePolygon(x - O * ART_PX, y + FOOT_DRAWN - O * ART_PX, ring)) || lineFeet.some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS);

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
  return to && hopLanding({ air: (tx, ty) => under(tx, ty, state.player) || isGap(base, tx, ty), walk, shut: inBlock, discs: near(x, y) }, [x, y], [dx, dy], to);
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

test('PROBE', () => {
  const n = { presses: 0, node: 0, nodeRefused: 0, nodeOverlap: 0, overlap: 0, inside: 0, nodeInside: 0 };
  const list: string[] = [];
  const per: Record<string, number[]> = {};
  for (let y = ART_PX + 8; y < (base.map.height - 1) * ART_PX; y += 16) for (let x = ART_PX + 8; x < (base.map.width - 1) * ART_PX; x += 16) {
    const at = tileOf(x, y);
    if (!tiles(at[0], at[1], state.player) || !free(x, y)) continue;
    for (const way of FACING) {
      const to = lands(x, y, way);
      n.presses++;
      const node = base.instances[nodeAt.get(`${at[0] + way[1]},${at[1] + way[2]}`) ?? ''];
      const ripe = node?.kind === 'resource';
      if (ripe) { n.node++; const p = (per[node.source] ??= [0, 0, 0]); p[0]!++; if (!to) { n.nodeRefused++; p[1]!++; } else if (!free(...to)) p[2]!++; }
      if (!to || boxFree(...to, () => true, near(x, y))) continue;
      n.overlap++;
      if (ripe) n.nodeOverlap++;
      const deep = near(x, y).filter((d) => Math.hypot(d.x - to[0], d.y - to[1]) < d.r);
      if (deep.length) { n.inside++; if (ripe) n.nodeInside++; }
      list.push(`${x},${y} ${way[0]} ${to.join()} ${ripe ? node.source : '-'} ${deep.length ? 'IN' : ''}`);
    }
  }
  console.log('PROBE', JSON.stringify(n), JSON.stringify(per), '\n', list.filter((l) => !l.includes(' - ') || l.endsWith('IN')).slice(0, 80).join('\n'), '\n', new Set(list.map((l) => l.split(' ')[2])).size, 'middles');
}, 120_000);
