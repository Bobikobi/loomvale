/**
 * The floor of the south hall is one level: its northern tiles, 23,27 to 26,27, were a level up with the ground above the wall, and she stopped on open floor at an edge nobody sees.
 * Held here: the floor is walked across, the higher ground is walked to by the stair alone, the jumps from standing over the low broken wall are the ones there were, and a save on it stays.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, type Tile, jumpRule, levelAt, makeWalkable, newState, relocationOf, step, stepRuleFor } from '@game/kernel';
import { expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import { hopLanding } from '../src/flight';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, landDiscs } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, type Disc, type Open, Walker, boxFree, canEnter } from '../src/walking';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = <T>(...path: string[]): T => JSON.parse(readFileSync(join(GAME, ...path), 'utf8')) as T;
const b = loadBundle();
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const { state } = started;
const walkable = makeWalkable(b, true);
const ground = bodyGroundOf(b, walkable);
const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 28], state }, x, y, from, true);
const open: Open = (x, y, from) => ground.open(land, x, y, from);
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
const discs: readonly Disc[] = landDiscs(1, 1 + PAINTED_TOP_ROWS)(read<BlocksFile>('painted', 'valley-v1.blocks.json'), [scene, () => scene.feet])
  .filter((d) => Math.abs(d.x - 25 * ART_PX) < 6 * ART_PX && Math.abs(d.y - 27 * ART_PX) < 6 * ART_PX);

const FLOOR: readonly Tile[] = [[23, 27], [24, 27], [25, 27], [26, 27]];
const mid = (t: number): number => t * ART_PX + ART_PX / 2;
const held = (from: readonly [number, number], dir: readonly [number, number], frames: number): Walker => {
  const w = new Walker();
  [w.x, w.y] = from;
  for (let f = 0; f < frames; f++) w.frame(dir, 1000 / 60, LIGHT_STEP_MS, open, discs);
  return w;
};

test('the hall is one level, and the kernel comes up from it by the stair at 23,27 alone', () => {
  const goes = stepRuleFor(b);
  for (const [x, y] of FLOOR) {
    expect([levelAt(b.map, x, y), levelAt(b.map, x, y + 1), levelAt(b.map, x, y - 1)], `${x},${y}`).toEqual([0, 0, 1]);
    expect(goes(x, y, x, y + 1), `${x},${y} and the floor below it`).toBe(true);
    expect([goes(x, y, x, y - 1), goes(x, y - 1, x, y)], `${x},${y} and the ground above it`).toEqual([x === 23, x === 23]);
    if (x > 23) expect(goes(x - 1, y, x, y), `${x},${y} from its west`).toBe(true);
  }
});

test('a held key takes her down the stair and up it, and across the floor under the wall', () => {
  const down = held([mid(23), mid(25)], [0, 1], 240);
  expect(down.tile()[1], 'down').toBeGreaterThan(27);
  expect(held([down.x, down.y], [0, -1], 500).y, 'and up again').toBeLessThan(26 * ART_PX + 32);
  expect(held([mid(23) + 8, 27 * ART_PX + 54], [1, 0], 40).x, 'east from the foot of the stair').toBeGreaterThan(24 * ART_PX + 8);
});

test('from the higher ground nobody walks onto the floor but by the stair, and a jump from standing over the low broken wall, down or up, lands on the tile it did', () => {
  // the hall as it was: its northern tiles a level up, its stair marked a row lower and a second mark beside it
  const levels = b.map.levels!.map((row, y) => [...row].map((c, x) => (FLOOR.some((t) => t[0] === x && t[1] === y) ? '1' : c)).join(''));
  const mark = b.map.props.find((p) => p.id === 'core/valley-steps-23-23')!;
  const props = [...b.map.props.filter((p) => p !== mark), { ...mark, y: 28 }, { ...mark, id: 'core/valley-steps-24-23', x: 24, y: 28 }];
  const old: Bundle = { ...b, map: { ...b.map, levels, props } };
  const oldGround = bodyGroundOf(old, walkable);
  const oldLand: Open = (x, y, from) => canEnter(old, walkable, new Map(), { tick: 0, pos: [23, 28], state }, x, y, from, true);
  const was: Open = (x, y, from) => oldGround.open(oldLand, x, y, from);
  // the tile, not the place: at the wall's east end (x 1712) the landing moves 32 px on, off the foot of the step
  const lands = (walk: Open, bundle: Bundle, x: number, y: number, on: Tile, dy: 1 | -1): string => {
    const aim: Tile = [on[0], on[1] + dy];
    const to = jumpRule(bundle)(on, aim).ok ? hopLanding({ air: () => true, walk, shut: () => false, discs }, [x, y], [0, dy], aim) : undefined;
    return to ? `tile ${Math.floor(to[0] / ART_PX)},${Math.floor(to[1] / ART_PX)}` : 'refused';
  };
  const walked: string[] = [];
  const moved: string[] = [];
  let stood = 0;
  let jumps = 0;
  for (let x = 24 * ART_PX; x < 27 * ART_PX; x += 8) for (let y = 26 * ART_PX; y < 28 * ART_PX; y += 4) {
    if (!boxFree(x, y, open, discs)) continue;
    stood++;
    const on: Tile = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
    const above = on[1] === 26;
    const end = held([x, y], [0, 1], 60).tile();
    if (above && FLOOR.some((t) => t[0] === end[0] && t[1] === end[1])) walked.push(`${x},${y} to ${end}`);
    const [now, before] = [lands(open, b, x, y, on, above ? 1 : -1), lands(was, old, x, y, on, above ? 1 : -1)];
    if (now !== 'refused') jumps++;
    if (now !== before) moved.push(`${x},${y}: ${before}, now ${now}`);
  }
  expect(stood).toBeGreaterThan(100);
  expect(jumps).toBeGreaterThan(50);
  expect(walked).toEqual([]);
  expect(moved).toEqual([]);
});

test('a save on any tile of the floor stays where it is, and nothing of the map stands there', () => {
  for (const [x, y] of FLOOR) {
    expect(relocationOf(b, { ...state, player: { ...state.player, at: [x, y] } }), `${x},${y}`).toBeUndefined();
    const at = (o: { x: number; y: number; w?: number; h?: number }): boolean => x >= o.x && x < o.x + (o.w ?? 1) && y >= o.y && y < o.y + (o.h ?? 1);
    expect([...b.map.props.filter((p) => !p.crossing), ...b.map.slots, ...(b.map.stones?.spots ?? []), ...Object.values(b.npcs)].filter((o) => at(o as never)), `${x},${y}`).toEqual([]);
  }
});
