/**
 * An open tile a wall runs through is ground of two heights (`cut` in body-ground.json): a jump onto it comes down on the tile's own height (`lands` in body-ground.ts). A place on the tile that
 * leads on to neither height, a ledge between two walls, is the tile's own ground too. Held for every such tile of the valley: nothing leads by foot from a place the rule takes to the lower
 * ground, and whoever comes down there comes away again.
 */
import { type Tile, levelAt } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import named from '../src/body-ground.json';
import { ART_PX, segmentFree } from '../src/walking';
import { type Place, WAYS, stands, tileAt, valley, valleyLand } from './helpers/valley-jumps';

const land = valleyLand();
const cut = named.cut.map(([x, y]): Tile => [x!, y!]).filter(([x, y]) => stands(x, y) && land.ground.beside(x, y));
const isCut = ([x, y]: Tile): boolean => cut.some((t) => t[0] === x && t[1] === y);
const stairs = valley.map.props.filter((p) => p.crossing === true);
const isStair = ([x, y]: Tile): boolean => stairs.some((p) => p.x === x && p.y === y);
const level = (t: Tile): number => Number(levelAt(valley.map, t[0], t[1]));

/** the ground round a tile she can come from, in nine parts so that each stays far from the time limit: the part's first corner, in tiles from the tile's own */
const PARTS = [-2.5, -0.5, 1.5].flatMap((dx) => [-2.5, -0.5, 1.5].map((dy) => [dx, dy] as const));
/** every place of a grid in one part, with every jump that comes down on the tile */
function landingsOn(tile: Tile, [dx, dy]: readonly [number, number]): Place[] {
  const found = new Map<string, Place>();
  for (let x = (tile[0] + dx) * ART_PX; x < (tile[0] + dx + 2) * ART_PX; x += 8) for (let y = (tile[1] + dy) * ART_PX; y < (tile[1] + dy + 2) * ART_PX; y += 8) {
    if (!land.free(x, y)) continue;
    for (const told of land.toldAt(x, y)) for (const { to: at } of land.jumps(x, y, told)) if (tileAt(...at).join() === tile.join()) found.set(at.map(Math.round).join(), at);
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
      const on: { at: Place; told: Tile }[] = land.jumps(...at, told).map(({ to }) => ({ at: to, told: tileAt(...to) }));
      for (const way of WAYS) {
        let now = told;
        const path = land.held(...at, way, 60);
        for (const p of path) for (const t of land.ground.told(p[0], p[1], now)) now = [t[0], t[1]];
        on.push({ at: path.at(-1)!, told: now });
      }
      for (const to of on) {
        if (Math.hypot(to.at[0] - from[0], to.at[1] - from[1]) > 2 * ART_PX || level(to.told) !== level(tile)) return true;
        const key = `${to.at.map((n) => Math.round(n / 8))} ${to.told}`;
        if (!seen.has(key)) { seen.add(key); next.push(to); }
      }
    }
    ends = next;
  }
  return false;
}

/** the places of a tile the rule takes for its own height, and those of them a walk leads from to the lower ground, on a grid of 4 px */
function ownPlaces(tile: Tile): { own: Place[]; down: string[] } {
  const GRID = 4;
  const SIDE = (7 * ART_PX) / GRID;
  const [x0, y0] = [(tile[0] - 3) * ART_PX, (tile[1] - 3) * ART_PX];
  const at = (k: number): Place => [x0 + (k % SIDE) * GRID, y0 + Math.floor(k / SIDE) * GRID];
  const free = Array.from({ length: SIDE * SIDE }, (_, k) => land.free(...at(k)) && !isStair(tileAt(...at(k))));
  const part = new Int32Array(SIDE * SIDE);
  const lower = new Set<number>();
  let parts = 0;
  for (let seed = 0; seed < part.length; seed++) {
    if (!free[seed] || part[seed]) continue;
    const queue = [seed];
    part[seed] = ++parts;
    while (queue.length) {
      const k = queue.pop()!;
      const p = at(k);
      const on = tileAt(...p);
      if (!isCut(on) && stands(on[0], on[1]) && level(on) < level(tile)) lower.add(part[k]!);
      for (const to of [k % SIDE ? k - 1 : -1, (k + 1) % SIDE ? k + 1 : -1, k - SIDE, k + SIDE]) {
        if (to < 0 || to >= part.length || !free[to] || part[to] || !segmentFree(p, at(to), land.walk, land.near(...p))) continue;
        part[to] = part[k]!;
        queue.push(to);
      }
    }
  }
  const own = Array.from(part.keys()).filter((k) => free[k] && tileAt(...at(k)).join() === tile.join() && land.ground.lands(...at(k), land.near(...at(k))));
  return { own: own.map(at), down: own.filter((k) => lower.has(part[k]!)).map((k) => at(k).join()) };
}

test('the valley has nine open tiles a wall runs through', () => {
  expect(cut.map(String).sort()).toEqual(['24,27', '26,27', '36,11', '36,12', '36,13', '36,14', '37,14', '37,8', '38,15']);
});

describe.each(cut)('the open tile %i,%i', (x, y) => {
  test('from no place a jump may come down on does a walk lead to the lower ground', () => {
    const { own, down } = ownPlaces([x, y]);
    console.log(`${x},${y}: ${own.length} places of its own height, ${down.length} of them lead down`);
    expect(down).toEqual([]);
  });

  test.each(PARTS)('whoever comes down on it by a jump out of the part at %f,%f comes away again', (dx, dy) => {
    const all = landingsOn([x, y], [dx, dy]);
    const caught = all.filter((at) => !comesAway(at, [x, y]));
    console.log(`${x},${y}: ${all.length} landings, ${caught.length} caught`);
    expect(caught).toEqual([]);
  });
});

test('from under the terrace\'s front wall she hops up onto the ledge before its step wall, and it is the terrace\'s height', () => {
  const [x, y] = [37.5 * ART_PX, 15.5 * ART_PX];
  expect(land.free(x, y)).toBe(true);
  expect(land.jumps(x, y, [37, 15]).find((j) => j.pace === 'stand' && j.way[1] === -1)?.to).toEqual([37.5 * ART_PX, 14.5 * ART_PX]);
  expect([level([37, 15]), level([37, 14])]).toEqual([0, 1]);
});
