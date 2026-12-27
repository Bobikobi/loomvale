/**
 * The ground of a water tile beside the bank, on a painted land. The drawn water rarely ends where the map's water tiles do, and the drawn line along it already stops her soles
 * (painted-blocks.ts, `pnpm painted:shore`). Shut as well, such a tile stopped her on dry ground up to a tile before the water. Here her body may stand in it, and the drawn line holds her.
 *
 * Only the body goes there. The tile she is on, for the kernel, a save and a server, stays the bank's own beside it (`home`), so no report and no jump comes nearer to the far side than
 * it did, and a broken bridge is as broken as before. The table is made once for a land; a step reads one row of it.
 */
import { type Bundle, isGap, stepRuleFor, type makeWalkable } from '@game/kernel';

import type { Open } from './walking';

/** The most tiles of land between the homes of two neighbouring tiles: what a report always allows (`stepReach`). */
const NEAR = 2;
const FOUR = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const EIGHT = [...FOUR, [1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

type Tile = readonly [number, number];

export interface Bank {
  /** the bank tile a body in this water tile counts as standing on; undefined on every other tile */
  home: (x: number, y: number) => Tile | undefined;
  /** the walk's rule of a step (`land`) with the water tiles beside the bank taken in */
  open: (land: Open, x: number, y: number, from: Tile) => boolean;
}

/** The bank of a land. A tile only a restore opens (a bridge) is nobody's home, and no step goes from it into the water beside it. */
export function bankOf(b: Bundle, walkable: ReturnType<typeof makeWalkable>): Bank {
  const { width, height } = b.map;
  const bare = { restored: [], camp: [] };
  const step = stepRuleFor(b);
  const land = (x: number, y: number): boolean => walkable(x, y, bare);
  const key = (x: number, y: number): number => (y + 1) * (width + 2) + x + 1;
  /** whether she walks from one tile of land to the other in `NEAR` steps */
  const near = (from: Tile, to: Tile, left = NEAR): boolean =>
    (from[0] === to[0] && from[1] === to[1]) ||
    (left > 0 && FOUR.some(([dx, dy]) => land(from[0] + dx, from[1] + dy) && step(from[0], from[1], from[0] + dx, from[1] + dy) && near([from[0] + dx, from[1] + dy], to, left - 1)));
  const homes = new Map<number, Tile>();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!isGap(b, x, y) || land(x, y)) continue;
    const beside = (ways: typeof EIGHT | typeof FOUR): Tile[] => ways.map(([dx, dy]): Tile => [x + dx, y + dy]).filter(([tx, ty]) => land(tx, ty));
    const round = beside(EIGHT);
    // of the tiles that share a side with it, the one nearest to the rest of its bank: never a lone tile under a bridge
    const count = (at: Tile): number => round.filter((to) => near(at, to)).length;
    const [home] = beside(FOUR).sort((p, q) => count(q) - count(p));
    if (home) homes.set(key(x, y), home);
  }
  // the ways in and out of each water tile that has a home, by the tile on the other side
  const ways = new Map<number, Set<number>>();
  for (const [k, home] of homes) {
    const [x, y] = [(k % (width + 2)) - 1, Math.floor(k / (width + 2)) - 1];
    const to = new Set<number>([k]);
    for (const [dx, dy] of EIGHT) {
      const other = homes.get(key(x + dx, y + dy)) ?? (land(x + dx, y + dy) ? ([x + dx, y + dy] as const) : undefined);
      if (other && near(home, other)) to.add(key(x + dx, y + dy));
    }
    ways.set(k, to);
  }
  return {
    home: (x, y) => homes.get(key(x, y)),
    open: (walk, x, y, from) => {
      const into = ways.get(key(x, y));
      if (into) return into.has(key(from[0], from[1]));
      const out = ways.get(key(from[0], from[1]));
      return out ? out.has(key(x, y)) && walk(x, y, [x, y]) : walk(x, y, from);
    },
  };
}
