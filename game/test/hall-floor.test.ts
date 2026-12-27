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
import named from '../src/body-ground.json';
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
/** the east post of the stair's gate, world px */
const STAIR_EAST = 1546;
/** the hall's east wall (ruin-south-arc) */
const HALL_EAST = 1846;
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
    // 24,27 and 26,27 are cut by the wall's line: she comes down to it on its upper side, and from there gets no further, down or to a side
    // west of x 1546 it is the stair itself, which is drawn as wide as its two posts (ruin-gate-e)
    if (above && x > STAIR_EAST) for (const way of [[0, 1], [-1, 0], [1, 0]] as const) {
      const down = held([x, y], [0, 1], 60);
      const aside = way[0] === 0 ? down : held([down.x, down.y], way, 60);
      const end = way[0] === 0 ? down : held([aside.x, aside.y], [0, 1], 60);
      // past the wall's east end she comes down over the heather outside it, by the mark at 27,26
      if (end.x >= HALL_EAST) continue;
      if (end.tile()[1] > 27 || FLOOR.some((t) => t[0] === end.tile()[0] && t[1] === end.tile()[1] && !named.cut.some((c) => c[0] === t[0] && c[1] === t[1]))) walked.push(`${x},${y} held ${way}: ${end.x.toFixed()},${end.y.toFixed()}`);
    }
    const [now, before] = [lands(open, b, x, y, on, above ? 1 : -1), lands(was, old, x, y, on, above ? 1 : -1)];
    if (now !== 'refused') jumps++;
    if (now !== before) moved.push(`${x},${y}: ${before}, now ${now}`);
  }
  expect(stood).toBeGreaterThan(100);
  expect(jumps).toBeGreaterThan(50);
  expect(walked).toEqual([]);
  expect(moved).toEqual([]);
});

test('at the wall and at the side of the stair she is stopped by what is drawn there, not by the edge of the level before it', () => {
  const bare: string[] = [];
  let stops = 0;
  const stop = (from: readonly [number, number], dir: readonly [number, number]): void => {
    if (!boxFree(from[0], from[1], open, discs)) return;
    const w = held(from, dir, 240);
    const before = w.x;
    for (let f = 0; f < 10; f++) w.frame(dir, 1000 / 60, LIGHT_STEP_MS, open, discs);
    // past the discs that are read here she only walks on
    if (Math.floor(w.y / ART_PX) > 27 || Math.abs(w.x - before) > 4 || w.x > 28 * ART_PX) return;
    stops++;
    const gap = Math.min(...discs.map((d) => Math.hypot(d.x - w.x, d.y - w.y) - d.r));
    // the bar of seen-stops.test.ts
    if (gap > 16) bare.push(`${from} held ${dir}: ${w.x.toFixed()},${w.y.toFixed()} ${gap.toFixed(1)} px from anything`);
  };
  for (let x = 24 * ART_PX + 4; x < 27 * ART_PX; x += 8) stop([x, 26 * ART_PX + 12], [0, 1]);
  for (let y = 26 * ART_PX + 40; y < 28 * ART_PX - 16; y += 8) stop([mid(23), y], [1, 0]);
  expect(stops).toBeGreaterThan(20);
  expect(bare).toEqual([]);
});

test('a save on any tile of the floor stays where it is, and nothing of the map stands there', () => {
  for (const [x, y] of FLOOR) {
    expect(relocationOf(b, { ...state, player: { ...state.player, at: [x, y] } }), `${x},${y}`).toBeUndefined();
    const at = (o: { x: number; y: number; w?: number; h?: number }): boolean => x >= o.x && x < o.x + (o.w ?? 1) && y >= o.y && y < o.y + (o.h ?? 1);
    expect([...b.map.props.filter((p) => !p.crossing), ...b.map.slots, ...(b.map.stones?.spots ?? []), ...Object.values(b.npcs)].filter((o) => at(o as never)), `${x},${y}`).toEqual([]);
  }
});

test('from above nobody stands on the two leaning blocks of the north wall and is told in the hall below, and without the wall\'s line behind them somebody is', () => {
  /** the hall's tiles she is told on along walks from the higher ground down onto the blocks, then to a side, down again and back up, the scene's own way (world.ts) */
  const inHall = (feet: readonly Disc[]): string[] => {
    const told = new Set<string>();
    for (let x = 1700; x <= 1756; x += 2) for (const aside of [[0, 1], [-1, 0], [1, 0], [-1, 1], [1, 1]] as const) {
      const w = new Walker();
      [w.x, w.y] = [x, 26 * ART_PX + 40];
      if (!boxFree(w.x, w.y, open, feet)) continue;
      let pos: readonly [number, number] = w.tile();
      for (const dir of [[0, 1], aside, [0, 1], [0, -1]] as const) for (let f = 0; f < 30; f++) {
        const was = w.tile();
        const entered = w.frame(dir, 1000 / 60, LIGHT_STEP_MS, open, feet);
        const tiles = [was, ...entered].some((t) => ground.beside(...t)) ? ground.told(w.x, w.y, pos) : entered;
        for (const to of tiles) {
          pos = to;
          if (to[0] < 28 && to[1] > 26) told.add(`${x} held ${aside}: told ${to}`);
        }
      }
    }
    return [...told];
  };
  expect(inHall(discs)).toEqual([]);
  // the wall as it was until 27.12: its line went round the blocks alone, so their tops were ground of the higher level
  const behind = (d: Disc): boolean => d.x > 1642 + ART_PX + 2 && d.x < 1690 + ART_PX - 2 && d.y + ART_PX / 2 - 6 * ART_PX < 1386;
  expect(inHall(discs.filter((d) => !behind(d))).length).toBeGreaterThan(0);
});
