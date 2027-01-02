/** The painted valley as her body meets it, with its lines, its trunks and the ground her body walks on, and the jumps the scene plans there (world.ts `landingGround`, `flight`). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, type Tile, flightRule, jumpRule, makeWalkable, newState, step } from '@game/kernel';

import { loadBundle } from '../../../tools/test/helpers/world';
import { type BodyGround, bodyGroundOf } from '../../src/body-ground';
import { type FlightGround, hopLanding, planFlight } from '../../src/flight';
import { PAINTED_TOP_ROWS } from '../../src/map-shift';
import { type BlocksFile, blockFeet, closedRings, insidePolygon, landDiscs, standingBlocks } from '../../src/painted-blocks';
import { LIGHT_STEP_MS } from '../../src/route-run';
import { ART_PX, type Disc, FOOT_DRAWN, FOOT_RADIUS, type Open, Walker, boxFree, canEnter, trunkDiscsOf } from '../../src/walking';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = <T>(...path: string[]): T => JSON.parse(readFileSync(join(GAME, ...path), 'utf8')) as T;
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
export const valleyBlocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');

export const valley: Bundle = loadBundle();
const started = step(valley, newState(valley, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const { state } = started;
export const valleyWalkable = makeWalkable(valley, true);
/** whether the map lets her stand on a tile */
export const stands = (x: number, y: number): boolean => valleyWalkable(x, y, state.player);
const land: Open = (x, y, from) => canEnter(valley, valleyWalkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);

export type Way = readonly [-1 | 0 | 1, -1 | 0 | 1];
export const WAYS: readonly Way[] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
export type Place = readonly [x: number, y: number];
/** A jump: the way pressed, at a walk, at a run or from standing, and where it comes down. */
export interface Jump { way: Way; pace: 'walk' | 'run' | 'stand'; to: Place }

export const tileAt = (x: number, y: number): Tile => [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];

export function valleyLand(file: BlocksFile = valleyBlocks, ground: BodyGround = bodyGroundOf(valley, valleyWalkable)) {
  const top = 1 + PAINTED_TOP_ROWS;
  const standing = standingBlocks(file, [])!;
  /** the feet within four tiles of a tile's middle, picked once a tile */
  const nearOf = (all: readonly Disc[]) => {
    const kept = new Map<string, Disc[]>();
    return (x: number, y: number): readonly Disc[] => {
      const t = tileAt(x, y);
      let found = kept.get(t.join());
      if (!found) kept.set(t.join(), (found = all.filter((d) => Math.abs(d.x - (t[0] + 0.5) * ART_PX) < 4 * ART_PX && Math.abs(d.y - (t[1] + 0.5) * ART_PX) < 4 * ART_PX)));
      return found;
    };
  };
  const near = nearOf(landDiscs(1, top)(standing, [scene, () => scene.feet]));
  const lineNear = nearOf(trunkDiscsOf(blockFeet(standing), 1, top));
  const rings = closedRings(standing);
  const walk: Open = (x, y, from) => ground.open(land, x, y, from);
  /** world.ts `bodyWalk(s, true)`: the same with the step up or down a level lifted */
  const over: Open = (x, y, from) => ground.open((tx, ty) => land(tx, ty, [tx, ty]), x, y, from);
  const air: FlightGround['air'] = (x, y) => stands(x, y) || ground.beside(x, y) !== undefined;
  const [flights, hops] = [flightRule(valley, stands), jumpRule(valley)];
  /** painted.ts `inBlock` */
  const inBlock = (x: number, y: number): boolean =>
    rings.some((ring) => insidePolygon(x - ART_PX, y + FOOT_DRAWN - top * ART_PX, ring)) || lineNear(x, y).some((d) => Math.hypot(x - d.x, y - d.y) < d.r + FOOT_RADIUS);
  const free = (x: number, y: number): boolean => boxFree(x, y, walk, near(x, y)) && !inBlock(x, y);
  return {
    ground,
    walk,
    over,
    air,
    near,
    free,
    /** the tiles she can be told on while she stands at a place: those she is not told off at once */
    toldAt: (x: number, y: number): Tile[] =>
      (ground.beside(...tileAt(x, y)) ?? [tileAt(x, y)]).map((t): Tile => [t[0], t[1]]).filter((t) => ground.told(x, y, t).length === 0),
    /** every jump that comes down, out of a walk and a run the eight ways and from standing the four */
    jumps: (x: number, y: number, told: Tile): Jump[] => {
      const discs = near(x, y);
      const g: FlightGround = { tile: told, rule: flights, air, walk, over, land: stands, shut: (px, py) => inBlock(px, py) || !ground.lands(px, py, discs), discs };
      const found: Jump[] = [];
      for (const way of WAYS) {
        const [dx, dy] = way;
        const far = Math.hypot(dx, dy);
        for (const [pace, ms] of [['walk', LIGHT_STEP_MS], ['run', LIGHT_STEP_MS / 1.8]] as const) {
          const to = planFlight(g, [x, y], [dx / far, dy / far], ART_PX / ms, valley.params.jump.air_ms)?.to;
          if (to) found.push({ way, pace, to });
        }
        const hop: Tile = [told[0] + dx, told[1] + dy];
        const to = far === 1 && stands(hop[0], hop[1]) && hops(told, hop).ok ? hopLanding(g, [x, y], [dx, dy], hop) : undefined;
        if (to) found.push({ way, pace: 'stand', to });
      }
      return found;
    },
    /** a key held from a place: each frame's place on the way, the last is where she is */
    held: (x: number, y: number, way: Way, frames: number): Place[] => {
      const w = new Walker();
      [w.x, w.y] = [x, y];
      const path: Place[] = [];
      for (let f = 0; f < frames; f++) {
        w.frame([way[0], way[1]], 1000 / 60, LIGHT_STEP_MS, walk, near(w.x, w.y));
        path.push([w.x, w.y]);
      }
      return path;
    },
  };
}
