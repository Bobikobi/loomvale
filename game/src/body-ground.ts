/**
 * Ground her body walks on that the map's tiles call shut, on a painted land. The drawing and the map rarely end on the same line: a water tile stopped her on dry sand up to a tile before
 * the water, a meadow tile stopped her on grass. The drawn line along the water (`pnpm painted:shore`) and the drawn feet already hold her soles, so here they alone do: in the water tiles
 * beside the bank, in the tiles `body-ground.json` names, and by day in the den of a beast that is out at night alone (`denShut`).
 *
 * Only her body goes there. The tile the kernel, a save and a server have her on stays an open one near it (`told`), so the map is the same for animals, plants, throws and jumps, and a
 * bridge stays the only way over. The table is made once for a land; a step reads one row of it.
 */
import { type Bundle, type Hazard, hazardsOf, isGap, stepRuleFor, type makeWalkable, windowOpen } from '@game/kernel';

import named from './body-ground.json';
import { ART_PX, BODY_BOX, type Open } from './walking';

type Tile = readonly [number, number];

/** The most steps of land between two tiles told one after the other: what the kernel always allows (`stepReach`). */
const NEAR = 2;
/** The longest way over land looked for from the tile told to the next one, in steps. */
const FAR = 8;
/** How much nearer another tile must be before she is told on it, art px: standing on the line between two does not swap them. */
const KEEP = 8;
const FOUR = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const EIGHT = [...FOUR, [1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

export interface BodyGround {
  /** the open tiles near this one she can be told on while her body stands in it; undefined on every other tile */
  beside: (x: number, y: number) => readonly Tile[] | undefined;
  /** the walk's rule of a step (`land`) with this ground taken in */
  open: (land: Open, x: number, y: number, from: Tile) => boolean;
  /** the beast whose den the tile is */
  den: (x: number, y: number) => Hazard | undefined;
  /** the tiles to tell the kernel, in order, for a body at (x, y) in art px that is told on `at`: none while she is told right */
  told: (x: number, y: number, at: Tile) => Tile[];
}

const same = (a: Tile, b: Tile): boolean => a[0] === b[0] && a[1] === b[1];

/** The body's ground of a land. The slot of a restored way (a bridge) is not beside any, and the water that touches it stays shut: a held key towards the bridge must not end at its side. */
export function bodyGroundOf(b: Bundle, walkable: ReturnType<typeof makeWalkable>, tiles: readonly (readonly number[])[] = named.tiles): BodyGround {
  const { width, height } = b.map;
  const bare = { restored: [], camp: [] };
  const step = stepRuleFor(b);
  const ways = Object.values(b.restores).flatMap((r) => (r.passable ? b.map.slots.filter((s) => s.id === r.place.slot) : []));
  const onWay = (x: number, y: number): boolean => ways.some((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
  const land = (x: number, y: number): boolean => walkable(x, y, bare) && !onWay(x, y);
  const key = (x: number, y: number): number => (y + 1) * (width + 2) + x + 1;
  /** the shortest way over land, without its first tile; undefined past `most` steps */
  const way = (from: Tile, to: Tile, most: number): Tile[] | undefined => {
    let ends: Tile[][] = [[from]];
    const seen = new Set([key(from[0], from[1])]);
    for (let n = 0; n <= most; n++) {
      const next: Tile[][] = [];
      for (const path of ends) {
        const at = path[path.length - 1]!;
        if (same(at, to)) return path.slice(1);
        for (const [dx, dy] of FOUR) {
          const on: Tile = [at[0] + dx, at[1] + dy];
          if (seen.has(key(on[0], on[1])) || !land(on[0], on[1]) || !step(at[0], at[1], on[0], on[1])) continue;
          seen.add(key(on[0], on[1]));
          next.push([...path, on]);
        }
      }
      ends = next;
    }
    return undefined;
  };
  // the pairs repeat between neighbouring tiles: each is walked once
  const asked = new Map<number, boolean>();
  const near = (p: Tile, q: Tile): boolean => {
    if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > NEAR) return false;
    const [i, j] = [key(p[0], p[1]), key(q[0], q[1])];
    const pair = Math.min(i, j) * (width + 2) * (height + 2) + Math.max(i, j);
    let is = asked.get(pair);
    if (is === undefined) asked.set(pair, (is = way(p, q, NEAR) !== undefined));
    return is;
  };

  const comes = new Map(named.told.map(([x, y, tx, ty]) => [key(x!, y!), [tx!, ty!] as Tile]));
  const rings = new Map<number, readonly Tile[]>();
  const dens = new Map<number, Hazard>();
  for (const h of hazardsOf(b)) if (h.kind === 'predator' && h.window.length > 0 && h.window.every((w) => w === 'night')) dens.set(key(h.rect.x, h.rect.y), h);
  const ground: Tile[] = [...tiles.map(([x, y]): Tile => [x!, y!]), ...[...dens.values()].map(({ rect }): Tile => [rect.x, rect.y])];
  const wet = named.wet.map((t) => t.join(','));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (isGap(b, x, y) && !onWay(x, y) && !wet.includes(`${x},${y}`)) ground.push([x, y]);
  for (const [x, y] of ground) {
    const by = comes.get(key(x, y));
    if (land(x, y) && !by) continue;
    // the open tiles round it, in groups she walks between: the two banks of a stream are two, and the larger one is hers
    const groups: Tile[][] = [];
    for (const [dx, dy] of EIGHT) {
      const at: Tile = [x + dx, y + dy];
      if (!land(at[0], at[1])) continue;
      const joined = groups.filter((g) => g.some((other) => near(at, other)));
      for (const g of joined) groups.splice(groups.indexOf(g), 1);
      groups.push([...joined.flat(), at]);
    }
    // a tile that touches land by its corners alone is told on those
    const sides = groups.filter((g) => g.some(([gx, gy]) => gx === x || gy === y));
    const [widest] = (sides.length > 0 ? sides : groups).sort((p, q) => q.length - p.length);
    const ring = by ? (groups.find((g) => g.some((at) => same(at, by))) ?? [by]) : widest;
    if (ring) rings.set(key(x, y), ring);
  }
  // the ways in and out of each, by the tile on the other side
  const doors = new Map<number, Set<number>>();
  for (const [x, y] of ground) {
    const ring = rings.get(key(x, y));
    if (!ring) continue;
    const to = new Set([key(x, y)]);
    for (const [dx, dy] of EIGHT) {
      const other = rings.get(key(x + dx, y + dy)) ?? ring.filter((at) => same(at, [x + dx, y + dy]));
      if (other.some((p) => ring.some((q) => near(p, q)))) to.add(key(x + dx, y + dy));
    }
    doors.set(key(x, y), to);
  }
  // two banks share a water tile, and the ground of one is told: from the other her box leans over the tile's side, and the drawn line keeps her middle out
  for (const [x, y, tx, ty] of named.lean) {
    doors.get(key(x!, y!))?.add(key(tx!, ty!));
    doors.get(key(tx!, ty!))?.add(key(x!, y!));
  }
  const off = (x: number, y: number, [tx, ty]: Tile): number =>
    Math.hypot(Math.max(tx * ART_PX - x, 0, x - (tx + 1) * ART_PX), Math.max(ty * ART_PX - y, 0, y - (ty + 1) * ART_PX));
  return {
    beside: (x, y) => rings.get(key(x, y)),
    den: (x, y) => dens.get(key(x, y)),
    open: (walk, x, y, from) => {
      const into = doors.get(key(x, y));
      if (into) return into.has(key(from[0], from[1]));
      const out = doors.get(key(from[0], from[1]));
      return out ? out.has(key(x, y)) && walk(x, y, [x, y]) : walk(x, y, from);
    },
    told: (x, y, at) => {
      const tile: Tile = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
      if (same(tile, at)) return [];
      let to = tile;
      const ring = rings.get(key(tile[0], tile[1]));
      if (ring) {
        to = ring[0]!;
        for (const t of ring) if (off(x, y, t) < off(x, y, to)) to = t;
        if (ring.some((t) => same(t, at)) && off(x, y, at) <= off(x, y, to) + KEEP) return [];
      }
      // no two tiles told one after the other lie further apart than a report always reaches
      const path = way(at, to, FAR);
      return path ? path.filter((_, i) => i === path.length - 1 || (path.length - 1 - i) % NEAR === 0) : [to];
    },
  };
}

/** Whether a tile is a den whose beast is out: shut for a body at (at.x, at.y) in art px, but for one the night found on it, which walks off as it likes and not back. */
export function denShut(b: Bundle, ground: BodyGround, x: number, y: number, tick: number, at: { readonly x: number; readonly y: number }): boolean {
  const beast = ground.den(x, y);
  if (!beast || !windowOpen(b, beast, tick)) return false;
  return Math.abs(at.x - (x + 0.5) * ART_PX) >= (ART_PX + BODY_BOX.w) / 2 || Math.abs(at.y - (y + 0.5) * ART_PX) >= (ART_PX + BODY_BOX.h) / 2;
}
