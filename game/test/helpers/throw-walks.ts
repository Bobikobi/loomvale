/**
 * The held walks of no-throw*.test.ts. No walk throws her: in the scene (world.ts `walk`) a body on ground the map calls shut whose told tile it does not hold is taken for one the session put elsewhere, and is set down on that tile's
 * middle. So over all such ground, from every side and at a slant, each frame's told tile is one her body holds: no frame without a jump moves her further than her own step.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWalkable, newState, step } from '@game/kernel';

import { loadBundle } from '../../../tools/test/helpers/world';
import { type BodyGround, bodyGroundOf } from '../../src/body-ground';
import { PAINTED_TOP_ROWS } from '../../src/map-shift';
import { type BlocksFile, blockFeet, standingBlocks } from '../../src/painted-blocks';
import { LIGHT_STEP_MS } from '../../src/route-run';
import { ART_PX, type Disc, type Open, Walker, boxFree, trunkDiscsOf } from '../../src/walking';

export type Tile = readonly [number, number];
type Holds = (x: number, y: number, at: Tile) => boolean;
const HERE = dirname(fileURLToPath(import.meta.url));
export const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(HERE, '..', '..', ...p), 'utf8')) as T;
export const b = loadBundle();
const walkable = makeWalkable(b, true);
export const ground: BodyGround = bodyGroundOf(b, walkable);
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const player = { ...started.state.player, restored: ['core/old-bridge'] };
export const land: Open = (x, y) => walkable(x, y, player);
const open: Open = (x, y, from) => ground.open(land, x, y, from);
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
const woods = read<{ trees: { x: number; y: number; r: number }[] }>('painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const discs: readonly Disc[] = trunkDiscsOf([...scene.feet, ...woods, ...blockFeet(standingBlocks(read<BlocksFile>('painted', 'valley-v1.blocks.json'), player.restored)!)], 1, 1 + PAINTED_TOP_ROWS);
export const DIRS: readonly Tile[] = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
/** a body that takes over the outline already made of the land, as in painted-slant.test.ts */
let outline: unknown;
const walker = (): Walker => {
  const w = new Walker() as unknown as { outline: unknown; learn(d: readonly Disc[]): void };
  if (outline) w.outline = outline;
  else {
    w.learn(discs);
    outline = w.outline;
  }
  return w as unknown as Walker;
};
const near = (x: number, y: number): Disc[] => discs.filter((d) => Math.abs(d.x - x) < ART_PX && Math.abs(d.y - y) < ART_PX);

/** the rule before the mend of 27.12: the tiles beside the ground alone */
const before: Holds = (x, y, at) => ground.beside(x, y)?.some((t) => t[0] === at[0] && t[1] === at[1]) ?? false;
export interface Found { walks: number; now: string[]; old: string[] }

/** Every place a walk held from `starts` (art px) in `dirs` is set down on another tile, as `body tile told tile`, by the scene's rule now and by the one before. */
export function thrown(starts: readonly Tile[], dirs: readonly Tile[], frames: number): Found {
  const [now, old] = [new Set<string>(), new Set<string>()];
  let walks = 0;
  for (const [x, y] of starts) if (boxFree(x, y, open, near(x, y))) for (const dir of dirs) {
    walks++;
    const w = walker();
    [w.x, w.y] = [x, y];
    let pos: Tile = w.tile();
    for (let f = 0; f < frames; f++) {
      const was = w.tile();
      const entered = w.frame(dir, 1000 / 60, LIGHT_STEP_MS, open, discs);
      for (const to of [was, ...entered].some((t) => ground.beside(...t)) ? ground.told(w.x, w.y, pos) : entered) pos = to;
      const on = w.tile();
      if (on[0] === pos[0] && on[1] === pos[1]) continue;
      if (!ground.holds(on[0], on[1], pos)) now.add(`${on} told ${pos}`);
      if (!before(on[0], on[1], pos)) old.add(`${on} told ${pos}`);
    }
  }
  return { walks, now: [...now].sort(), old: [...old].sort() };
}

/** the open tiles round the ground the map calls shut, of the columns from `x0` up to `x1` */
export function startsOf(x0: number, x1: number): Tile[] {
  const tiles = new Map<string, Tile>();
  for (let ty = 0; ty < b.map.height; ty++) for (let tx = 0; tx < b.map.width; tx++) if (ground.beside(tx, ty)) for (const [dx, dy] of DIRS) {
    const at: Tile = [tx + dx, ty + dy];
    if (at[0] >= x0 && at[0] < x1 && land(at[0], at[1], at) && !ground.beside(...at)) tiles.set(`${at}`, at);
  }
  return [...tiles.values()].flatMap(([tx, ty]) => [8, 24, 40, 56].flatMap((ox) => [8, 32, 56].map((oy): Tile => [tx * ART_PX + ox, ty * ART_PX + oy])));
}

/** the columns from `x0` up to `x1` in parts of three, straight and at a slant apart */
export const parts = (x0: number, x1: number): [string, number, number, readonly Tile[]][] =>
  Array.from({ length: Math.ceil((x1 - x0) / 3) }, (_, i) => x0 + 3 * i).flatMap((x): [string, number, number, readonly Tile[]][] => {
    const to = Math.min(x1, x + 3);
    return [[`columns ${x}-${to - 1}, straight`, x, to, DIRS.slice(0, 4)], [`columns ${x}-${to - 1}, at a slant`, x, to, DIRS.slice(4)]];
  });
