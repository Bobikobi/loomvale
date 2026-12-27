/**
 * The front wall of the east terraces: its line stands 11 px over the drawn base, so that who walks up to it from below stops with the soles at its stones (seen-stops.test.ts holds the 16 px
 * there), and 37,14, the open tile the wall runs through, is stood on below it. Held here: nobody is caught under the wall, and nothing goes through it: no walk crosses it, and a jump only where it climbs a level.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, type Tile, flightRule, jumpRule, levelAt, makeWalkable, newState, step } from '@game/kernel';
import { expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import named from '../src/body-ground.json';
import { type FlightGround, hopLanding, planFlight } from '../src/flight';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, landDiscs, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, type Disc, type Open, Walker, boxFree, canEnter } from '../src/walking';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = <T>(...path: string[]): T => JSON.parse(readFileSync(join(GAME, ...path), 'utf8')) as T;
const b: Bundle = loadBundle();
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const { state } = started;
const walkable = makeWalkable(b, true);
const open = (x: number, y: number): boolean => walkable(x, y, state.player);
const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [37, 15], state }, x, y, from, true);
const ground = bodyGroundOf(b, walkable);
const walk: Open = (x, y, from) => ground.open(land, x, y, from);
const blocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
/** the ground under the wall and over it, world art px */
const [X0, X1, Y0, Y1] = [35.5 * ART_PX, 39.6 * ART_PX, 13 * ART_PX, 16.5 * ART_PX];
const feet = (file: BlocksFile): readonly Disc[] => landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(file, []), [scene, () => scene.feet])
  .filter((d) => d.x > X0 - 200 && d.x < X1 + 200 && d.y > Y0 - 200 && d.y < Y1 + 200);
const discs = feet(blocks);

/** the terrace's rim on its west side and the front wall after it, one line, where a body's own point stands on it, world art px */
const lineOf = (id: string): (readonly [number, number])[] => blocks.lines.find((l) => l.id === id)!.pts.map(([x, y]) => [x + 64, y + 64 * (1 + PAINTED_TOP_ROWS) - 32]);
const wall = [...lineOf('terr-rim').slice(1).reverse(), ...lineOf('terr-front')];
/** the side of a line a place lies on; one on the line itself counts with one side, so a way through a corner of the wall is over it once */
const turn = (p: readonly number[], q: readonly number[], r: readonly number[]): number => ((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!) > 0 ? 1 : -1);
/** whether the two places lie on the two sides of the wall: a way that goes over it and back has not crossed */
const over = (p: readonly number[], q: readonly number[]): boolean => wall.slice(1).filter((to, i) => turn(p, q, wall[i]!) !== turn(p, q, to) && turn(wall[i]!, to, p) !== turn(wall[i]!, to, q)).length % 2 === 1;
const isCut = (t: Tile): boolean => named.cut.some(([x, y]) => x === t[0] && y === t[1]);
/** a place on a tile's own ground: the middle, and near the upper side of a tile the wall runs through, which is a tile of the terrace */
const own = (t: Tile): readonly [number, number] => [(t[0] + 0.5) * ART_PX, isCut(t) ? t[1] * ART_PX + 4 : (t[1] + 0.5) * ART_PX];

const WAYS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const;
/** Every place on a grid round the wall, walked the eight ways and jumped from: what goes over the wall, and where a body walks on no way. */
function round(all: readonly Disc[]): { places: number; onTile: number; landings: number; climbed: number; crossed: string[]; caught: string[] } {
  const [flights, jumps] = [flightRule(b, open), jumpRule(b)];
  const air: FlightGround['air'] = (x, y) => open(x, y) || ground.beside(x, y) !== undefined;
  const [crossed, caught]: [string[], string[]] = [[], []];
  let [places, onTile, landings, climbed] = [0, 0, 0, 0];
  /** how far a held key brings her, and whether that was over the wall */
  const walked = (x: number, y: number, way: readonly [-1 | 0 | 1, -1 | 0 | 1]): number => {
    const w = new Walker();
    [w.x, w.y] = [x, y];
    for (let f = 0; f < 30; f++) {
      const at = [w.x, w.y] as const;
      w.frame([way[0], way[1]], 1000 / 60, LIGHT_STEP_MS, walk, all);
      if (over(at, [w.x, w.y])) crossed.push(`walked over at ${w.x.toFixed()},${w.y.toFixed()}`);
    }
    return Math.hypot(w.x - x, w.y - y);
  };
  for (let x = X0; x < X1; x += 8) for (let y = Y0; y < Y1; y += 8) {
    if (!boxFree(x, y, walk, all)) continue;
    places++;
    const on: Tile = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
    if (on[0] === 37 && on[1] === 14) onTile++;
    if (!WAYS.map((way) => walked(x, y, way)).some((far) => far > 24)) caught.push(`${x},${y}`);
    for (const told of (ground.beside(on[0], on[1]) ?? [on]).filter((t) => ground.told(x, y, t).length === 0)) {
      // of a tile the wall runs through, the tiles told on her own side
      if (over([x, y], own(told))) continue;
      const g: FlightGround = { tile: told, rule: flights, air, walk, land: open, shut: (px, py) => !ground.lands(px, py, all), discs: all };
      for (const [dx, dy] of WAYS) {
        const far = Math.hypot(dx, dy);
        const to = [LIGHT_STEP_MS, LIGHT_STEP_MS / 1.8].map((ms) => planFlight(g, [x, y], [dx / far, dy / far], ART_PX / ms, b.params.jump.air_ms)?.to);
        const hop: Tile = [told[0] + dx, told[1] + dy];
        if (far === 1 && open(hop[0], hop[1]) && jumps(told, hop).ok) to.push(hopLanding(g, [x, y], [dx, dy], hop));
        for (const at of to) if (at) {
          landings++;
          // up onto the terrace and down from it is the jump's own way (a level is one jump); then she stands on the side of the tile she is told on
          const down: Tile = [Math.floor(at[0] / ART_PX), Math.floor(at[1] / ART_PX)];
          const levels = levelAt(b.map, ...told) !== levelAt(b.map, ...down);
          if (over(at, own(down)) || (over([x, y], at) && !levels)) crossed.push(`jumped from ${x},${y} (told on ${told}) to ${at.map((n) => n.toFixed())}`);
          else if (levels) climbed++;
        }
      }
    }
  }
  return { places, onTile, landings, climbed, crossed, caught };
}

test('round the front wall of the terraces nobody is caught, on 37,14 or beside it, no walk crosses the wall, and a jump comes down on its own tile\'s side', () => {
  const now = round(discs);
  console.log(`${now.places} places, ${now.onTile} of them on 37,14, ${now.landings} landings, ${now.climbed} of them up or down a level`);
  expect(now.crossed.slice(0, 12), `${now.crossed.length} crossings`).toEqual([]);
  expect(now.caught).toEqual([]);
  expect(now.onTile).toBeGreaterThan(0);
  expect(now.landings).toBeGreaterThan(500);
}, 120_000);

test('with the wall\'s line off the land she goes through it: the case can fail', () => {
  expect(round(feet({ ...blocks, lines: blocks.lines.filter((l) => !l.id.startsWith('terr-front')) })).crossed.length).toBeGreaterThan(0);
}, 120_000);
