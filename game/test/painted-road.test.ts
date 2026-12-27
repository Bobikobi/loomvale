/**
 * The way from the wake to the camp over the painted valley's trunks (public #1019). The tile planner sees tiles; the walk uses a tile box and a round foot against one disc per trunk (trunk-discs.test.ts). A road the planner offers must be one the box can walk, so this searches the box's own
 * positions (4 art px apart) over the real scene's discs and the real tile rule (`canEnter`, ready bushes included) and asks that the camp's fire be reached from the wake tile.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type State, type Tile, makeWalkable, newState, step } from '@game/kernel';
import { beforeAll, describe, expect, test } from 'vitest';

import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import type { GameSession } from '../src/session-surface';
import { STEP_MS } from '../src/config';
import { ART_PX, BODY_BOX, type Disc, type Open, Walker, boxFree, boxRoute, canEnter, trunkDiscsOf } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

const here = dirname(fileURLToPath(import.meta.url));
const LAND = join(here, '..', 'public', 'painted', 'valley-v1');
/** The base-mode land's tile origin in the valley's own tiles (painted-presence baseOf; the e2e reads x0 = y0 = 1). */
const ORIGIN = 1;
const GRID = 8;

let bundle: ReturnType<typeof loadBundle>;

beforeAll(() => {
  bundle = loadBundle();
});

function discs(): Disc[] {
  const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as { feet: [number, number, number][] };
  const woods = JSON.parse(readFileSync(join(LAND, 'woods.json'), 'utf8')) as { trees: { x: number; y: number; r: number }[] };
  return /* the woods' own list, painted-woods woodsFeet */ trunkDiscsOf([...scene.feet, ...woods.trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r])], ORIGIN, ORIGIN + PAINTED_TOP_ROWS);
}

/** The tile rule as a scene hands it to the body, on the real valley after the e2e's mend of the bridge. */
function rig(): { open: Open; start: [number, number] } {
  const b = bundle;
  const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  // the e2e mends the bridge off the clock before the walk; the tile rule reads the mend from the player's list
  const state: State = { ...started.state, player: { ...started.state.player, restored: [...started.state.player.restored, 'core/old-bridge'] } };
  const walkable = makeWalkable(b);
  const nodeAt = new Map<string, string>();
  for (const [id, inst] of Object.entries(b.instances)) nodeAt.set(`${inst.x},${inst.y}`, id);
  const session = { pos: [0, 0] as [number, number], tick: 0, state } as Pick<GameSession, 'pos' | 'tick' | 'state'>;
  const open: Open = (x, y, from) => canEnter(b, walkable, nodeAt, session, x, y, from);
  return { open, start: [state.player.at[0], state.player.at[1]] };
}

const middle = (t: Tile): [number, number] => [t[0] * ART_PX + ART_PX / 2, t[1] * ART_PX + ART_PX / 2];

/** Every 2 art px along a run of the route is a place the box may stand: the route is walkable, not only its corners. */
function walkable(route: { x: number; y: number }[], from: readonly [number, number], free: (x: number, y: number) => boolean): boolean {
  let [x, y] = from;
  for (const p of route) {
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - x, p.y - y) / 2));
    for (let k = 1; k <= n; k++) if (!free(x + ((p.x - x) * k) / n, y + ((p.y - y) * k) / n)) return false;
    [x, y] = [p.x, p.y];
  }
  return true;
}

describe('the road over the painted valley', () => {
  test('the body box walks from the wake tile to the camp fire over the real trunks, and every point of that walk is a place it may stand', () => {
    const { open, start: wake } = rig();
    const all = discs();
    const free = (x: number, y: number): boolean => boxFree(x, y, open, all);
    const camp = bundle.map.slots.find((s) => s.id === 'core/camp')!;
    const fire: Tile = [camp.x + 2, camp.y + 2];
    const from = middle(wake);
    const route = boxRoute(from, { tile: fire }, open, all, GRID);
    expect(route, `no walk for the box from the wake ${wake.join(',')} to the fire ${fire.join(',')}`).toBeDefined();
    expect(walkable(route!, from, free)).toBe(true);
  });

  test('the drawn north wall of the ruined hall shuts the step 26,13 to 26,14, which the tiles call open, and the hill lantern is still reached from there', () => {
    const { open } = rig();
    const blocks = JSON.parse(readFileSync(join(LAND, 'blocks.json'), 'utf8')) as BlocksFile;
    const all = [...discs(), ...trunkDiscsOf(blockFeet(blocks), ORIGIN, ORIGIN + PAINTED_TOP_ROWS)];
    const from: [number, number] = [1676, 840];
    expect(open(26, 14, [26, 13])).toBe(true);
    // the way round within three tiles of the feet, as the test walk's `holdStep` looks for one
    const near: Open = (x, y, f) => Math.abs(x - 26) <= 3 && Math.abs(y - 13) <= 3 && open(x, y, f);
    expect(boxRoute(from, { tile: [26, 14] }, near, all, 4)).toBeUndefined();
    // a player's road to the lantern on 29,19, whose foot is read from 29,20, goes round the ruin's east side
    const lantern = bundle.map.props.find((p) => p.id === 'core/hill-lantern')!;
    expect([lantern.x, lantern.y]).toEqual([29, 19]);
    const road = boxRoute(from, { tile: [29, 20] }, open, all, GRID);
    expect(road, 'no road for the body from the hall to the hill lantern').toBeDefined();
    expect(walkable(road!, from, (x, y) => boxFree(x, y, open, all))).toBe(true);
  }, 60_000);

  test('the same walk refuses a way the box cannot pass: a row of trunks 16 px apart shuts a lane that the tiles call open', () => {
    const open: Open = (x, y) => x >= 0 && x < 3 && y >= 0 && y < 1;
    const wall: Disc[] = [{ x: 96, y: 14, r: 4 }, { x: 96, y: 30, r: 4 }, { x: 96, y: 46, r: 4 }];
    // a lane 3 tiles long and one high, with trunks across it 16 px apart (8 px between their edges): the round foot (12.5 px across since #1416) cannot slip between, nor round the ends of the row
    const route = boxRoute([32, 32], { tile: [2, 0] }, open, wall, 4);
    expect(route).toBeUndefined();
    const clear = boxRoute([32, 32], { tile: [2, 0] }, open, [], 4);
    expect(clear).toBeDefined();
  });

  test('a lane wide enough is walked round the trunk', () => {
    const open: Open = (x, y) => x >= 0 && x < 4 && y >= 0 && y < 2;
    const oak: Disc[] = [{ x: 150, y: 40, r: 9 }];
    const free = (x: number, y: number): boolean => boxFree(x, y, open, oak);
    const route = boxRoute([32, 40], { tile: [3, 0] }, open, oak, 4);
    expect(route).toBeDefined();
    expect(walkable(route!, [32, 40], free)).toBe(true);
    expect(route!.some((p) => p.dir[1] !== 0)).toBe(true);
  });

  test('the swept route refuses a closed height edge between otherwise open tiles', () => {
    const open: Open = (x, y, from) => y === 0 && x >= 0 && x < 3 && (x < 1) === (from[0] < 1);
    expect(boxFree(96, 32, open, [])).toBe(true);
    expect(boxRoute([32, 32], { tile: [2, 0] }, open, [], 8)).toBeUndefined();
  });

  test.each([30, 60])('a body steered at the plate oak (803,750) at %i degrees slides along it and gains the tangent, it does not stop dead', (deg) => {
    const oak: Disc = { x: 803, y: 750, r: 9 };
    const a = (deg * Math.PI) / 180;
    const w = new Walker();
    w.y = oak.y + oak.r + BODY_BOX.h / 2 + 40;
    w.x = oak.x - Math.tan(a) * 40; // the straight line at this slant meets the disc
    const x0 = w.x;
    const input: [number, number] = [Math.sin(a), -Math.cos(a)];
    for (let t = 0; t < 2000; t += 16) w.frame(input, 16, STEP_MS, () => true, [oak]);
    const free = ((Math.sin(a) * 2000) / STEP_MS) * ART_PX;
    expect(w.x - x0).toBeGreaterThan(0.9 * free);
  });
});
