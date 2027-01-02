/**
 * An open tile a wall runs through is ground of two heights (`cut` in body-ground.json): a jump onto it comes down on the tile's own height (`lands` in body-ground.ts). A place on the tile that
 * leads on to neither height, a ledge between two walls, is the tile's own ground too. Held for every such tile of the valley: nothing leads by foot from a place the rule takes to the ground
 * of the other height, and whoever comes down there comes away again.
 */
import { type Tile, levelAt } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import named from '../../src/body-ground.json';
import { ART_PX, segmentFree } from '../../src/walking';
import { type Place, WAYS, stands, tileAt, valley, valleyBlocks, valleyLand } from './valley-jumps';

export const land = valleyLand();
/** the drawn gap of the west meadow's bank, where its stairs go up (west-bank.test.ts), and the stair beside the hall's north ledge, walled off: they are the ways between the heights there */
const walled = valleyLand({ ...valleyBlocks, lines: [...valleyBlocks.lines, { id: 'gap', kind: 'heap', height: 24, pts: [[249, 211], [313, 168]] }, { id: 'stair', kind: 'heap', height: 24, pts: [[1136, 1484], [1284, 1484]] }] }, land.ground);
/** the open tiles a wall runs through */
export const cut = named.cut.map(([x, y]): Tile => [x!, y!]).filter(([x, y]) => stands(x, y) && land.ground.beside(x, y));
const stairs = valley.map.props.filter((p) => p.crossing === true);
const isStair = ([x, y]: Tile): boolean => stairs.some((p) => p.x === x && p.y === y);
export const level = (t: Tile): number => Number(levelAt(valley.map, t[0], t[1]));

/** the height of a tile that is ground of one: the map's own, or for a shut tile her body walks on the height she is told on there */
const heightOf = (t: Tile): number | undefined => {
  if (named.cut.some(([x, y]) => x === t[0] && y === t[1])) return undefined;
  if (stands(t[0], t[1])) return level(t);
  const by = land.ground.beside(t[0], t[1])?.[0];
  return by && level([by[0], by[1]]);
};
/** The bank's stairs go up through this tile: the way between its heights is open there, so a place on it leads to both. */
const AT_THE_STAIRS = ['5,8'];
/** The hall's stair ends beside this tile: its last rows, under the ledge (world art px from `y` down), are one ground with the stair's foot, so whoever comes down there is a step from both heights. */
const AT_THE_STAIRS_FOOT = { tile: '18,28', y: 1846 };

/** the ground round a tile she can come from, in nine parts so that each stays far from the time limit: the part's first corner, in tiles from the tile's own */
const PARTS = [-2.5, -0.5, 1.5].flatMap((dx) => [-2.5, -0.5, 1.5].map((dy) => [dx, dy] as const));
// Adjacent target tiles use the same launch grid. Keep the recent launches, including blocked starts.
const launches = new Map<string, ReadonlyMap<string, Place[]>>();
const RECENT_LAUNCHES = 8192;

function landingsFrom(x: number, y: number): ReadonlyMap<string, Place[]> {
  const key = `${x},${y}`;
  const known = launches.get(key);
  if (known) return known;
  const byTile = new Map<string, Place[]>();
  if (land.free(x, y)) {
    for (const told of land.toldAt(x, y)) for (const { to } of land.jumps(x, y, told)) {
      const tile = tileAt(...to).join();
      const places = byTile.get(tile);
      if (places) places.push(to);
      else byTile.set(tile, [to]);
    }
  }
  launches.set(key, byTile);
  if (launches.size > RECENT_LAUNCHES) launches.delete(launches.keys().next().value!);
  return byTile;
}

/** every place of a grid in one part, with every jump that comes down on the tile */
function landingsOn(tile: Tile, [dx, dy]: readonly [number, number]): Place[] {
  const found = new Map<string, Place>();
  const target = tile.join();
  for (let x = (tile[0] + dx) * ART_PX; x < (tile[0] + dx + 2) * ART_PX; x += 8) for (let y = (tile[1] + dy) * ART_PX; y < (tile[1] + dy + 2) * ART_PX; y += 8) {
    for (const at of landingsFrom(x, y).get(target) ?? []) found.set(at.map(Math.round).join(), at);
  }
  return [...found.values()];
}

/** whether she comes away from where a jump set her down, by keys held and jumps, to a place two tiles off or on another height */
function comesAway(from: Place, tile: Tile): boolean {
  const seen = new Set<string>();
  let ends: { at: Place; told: Tile }[] = [{ at: from, told: tile }];
  for (let turn = 0; turn < 4 && ends.length; turn++) {
    const next: typeof ends = [];
    for (const { at, told } of ends) {
      /** a move's end: whether it is away, else it is kept to go on from */
      const away = (to: { at: Place; told: Tile }): boolean => {
        if (Math.hypot(to.at[0] - from[0], to.at[1] - from[1]) > 2 * ART_PX || level(to.told) !== level(tile)) return true;
        const key = `${to.at.map((n) => Math.round(n / 8))} ${to.told}`;
        if (!seen.has(key)) { seen.add(key); next.push(to); }
        return false;
      };
      for (const way of WAYS) {
        let now = told;
        const path = land.held(...at, way, 60);
        for (const p of path) for (const t of land.ground.told(p[0], p[1], now)) now = [t[0], t[1]];
        if (away({ at: path.at(-1)!, told: now })) return true;
      }
      if (land.jumps(...at, told).some(({ to }) => away({ at: to, told: tileAt(...to) }))) return true;
    }
    ends = next;
  }
  return false;
}

/** the places of a tile the rule takes for its own height, and those of them a walk leads from to the ground of the other height, on a grid of 4 px */
function ownPlaces(tile: Tile): { own: Place[]; down: string[] } {
  const GRID = 4;
  const SIDE = (7 * ART_PX) / GRID;
  const [x0, y0] = [(tile[0] - 3) * ART_PX, (tile[1] - 3) * ART_PX];
  const at = (k: number): Place => [x0 + (k % SIDE) * GRID, y0 + Math.floor(k / SIDE) * GRID];
  const free = Array.from({ length: SIDE * SIDE }, (_, k) => walled.free(...at(k)) && !isStair(tileAt(...at(k))));
  const part = new Int32Array(SIDE * SIDE);
  const other = new Set<number>();
  let parts = 0;
  for (let seed = 0; seed < part.length; seed++) {
    if (!free[seed] || part[seed]) continue;
    const queue = [seed];
    part[seed] = ++parts;
    while (queue.length) {
      const k = queue.pop()!;
      const p = at(k);
      const on = tileAt(...p);
      const height = heightOf(on);
      if (height !== undefined && height !== level(tile)) other.add(part[k]!);
      for (const to of [k % SIDE ? k - 1 : -1, (k + 1) % SIDE ? k + 1 : -1, k - SIDE, k + SIDE]) {
        if (to < 0 || to >= part.length || !free[to] || part[to] || !segmentFree(p, at(to), walled.walk, walled.near(...p))) continue;
        part[to] = part[k]!;
        queue.push(to);
      }
    }
  }
  const own = Array.from(part.keys()).filter((k) => free[k] && tileAt(...at(k)).join() === tile.join() && land.ground.lands(...at(k), land.near(...at(k))));
  return { own: own.map(at), down: own.filter((k) => other.has(part[k]!)).map((k) => at(k).join()) };
}

/** The two tests of each tile. */
export function judged(tiles: readonly Tile[]): void {
  describe.each(tiles)('the open tile %i,%i', (x, y) => {
    test('from no place a jump may come down on does a walk lead to the other height', () => {
      const { own, down } = ownPlaces([x, y]);
      console.log(`${x},${y}: ${own.length} places of its own height, ${down.length} of them lead to the other height`);
      const foot = (at: string): boolean => `${x},${y}` === AT_THE_STAIRS_FOOT.tile && Number(at.split(',')[1]) >= AT_THE_STAIRS_FOOT.y;
      if (!AT_THE_STAIRS.includes(`${x},${y}`)) expect(down.filter((at) => !foot(at))).toEqual([]);
    });

    const escapes = new Map<string, boolean>();
    test.each(PARTS)('whoever comes down on it by a jump out of the part at %f,%f comes away again', (dx, dy) => {
      const all = landingsOn([x, y], [dx, dy]);
      const caught = all.filter((at) => {
        const key = at.join();
        const known = escapes.get(key);
        if (known !== undefined) return !known;
        const away = comesAway(at, [x, y]);
        escapes.set(key, away);
        return !away;
      });
      console.log(`${x},${y}: ${all.length} landings, ${caught.length} caught`);
      expect(caught).toEqual([]);
    });
  });
}
