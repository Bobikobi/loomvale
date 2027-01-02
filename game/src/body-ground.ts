/**
 * Ground her body walks on that the map's tiles call shut, on a painted land. The drawing and the map rarely end on the same line: a water tile stopped her on dry sand up to a tile before
 * the water, a meadow tile stopped her on grass. The drawn line along the water (`pnpm painted:shore`) and the drawn feet already hold her soles, so here they alone do: in the water tiles
 * beside the bank, in the tiles `body-ground.json` names, and by day in the den of a beast that is out at night alone (`denShut`).
 *
 * Only her body goes there. The tile the kernel, a save and a server have her on stays an open one near it (`told`), so the map is the same for animals, plants, throws and jumps, and a
 * bridge stays the only way over. The table is made once for a land; a step reads one row of it.
 *
 * A tile a drawn wall cuts, with ground on both sides (`cut`), belongs to both: the wall's line alone keeps the sides apart, and she is told on the side she is on. Ground of two levels is
 * two sides, also beside a stair that joins them, and a side it touches only over another cut tile is lent by that one. The tile at a stair's head is on neither: the drawn steps lie on it,
 * so whoever leaves it sideways is past the wall's end, on the lower side. A named tile with no open
 * tile at its side takes those of the named tile next to it, so shut ground two tiles deep is walked on too. `told` names the open tile she comes from where the tiles round it would say another.
 *
 * `cut` may name an open tile too, one whose picture holds ground of two heights (a bank drawn on a slant): it belongs to its own height and to the height beside it, and the drawn feet
 * along the bank keep the two apart. Its own sides are split by the map's levels, since the stairs near by join the two by a few steps. A stair tile is stood on from it and is on no side.
 *
 * A named tile of a way the player clears (24,15 under the broken arch) is this ground only while the map shuts it: once its stones have gone she walks on it from every side, as on any
 * open tile, and is told on it.
 */
import { type Bundle, type Hazard, type WorldView, hazardsOf, isGap, levelAt, stepRuleFor, type makeWalkable, windowOpen } from '@game/kernel';

import named from './body-ground.json';
import { ART_PX, BODY_BOX, type Disc, type Open, segmentFree } from './walking';

type Tile = readonly [number, number];

/** The most steps of land between two tiles told one after the other: what the kernel always allows (`stepReach`). */
const NEAR = 2;
/** The longest way over land looked for during a report, in steps. */
const FAR = 8;
/** How much nearer another tile must be before she is told on it, art px: standing on the line between two does not swap them. */
const KEEP = 8;
const FOUR = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const EIGHT = [...FOUR, [1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

export interface BodyGround {
  /** the open tiles near this one she can be told on while her body stands in it; undefined on every other tile */
  beside: (x: number, y: number) => readonly Tile[] | undefined;
  /** whether a body on tile (x, y) of this ground is told right on `at`: a tile beside it, or one it leans from (the deck behind a parapet); else the body goes to `at` */
  holds: (x: number, y: number, at: Tile) => boolean;
  /** the walk's rule of a step (`land`) with this ground taken in */
  open: (land: Open, x: number, y: number, from: Tile) => boolean;
  /** the beast whose den the tile is */
  den: (x: number, y: number) => Hazard | undefined;
  /** the tiles to tell the kernel, in order, for a body at (x, y) in art px that is told on `at`: none while she is told right */
  told: (x: number, y: number, at: Tile) => Tile[];
  /** whether a jump may come down at (x, y): on an open tile of two heights, on the tile's own height alone */
  lands: (x: number, y: number, discs: readonly Disc[]) => boolean;
}

/** The tiles `body-ground.json` names. */
export interface Names {
  /** shut tiles her body walks on */
  tiles: readonly (readonly number[])[];
  /** the same, where a drawn wall runs through the tile and ground lies on both its sides; or an open tile whose picture holds ground of two heights */
  cut: readonly (readonly number[])[];
  /** water tiles beside the bank that stay shut */
  wet: readonly (readonly number[])[];
  /** x, y and the open tile she comes to it from, where the tiles round it do not say so (none at its side, or the wrong ones, or itself open with no way onto it) */
  told?: readonly (readonly number[])[];
  /** two tiles, x, y and x, y, her box may lean between though they are told on two banks, or one is the deck of a bridge */
  lean?: readonly (readonly number[])[];
  /** x, y and the tile of a restored way she leans from: water she stands over from there alone, so it is ground only while that tile is */
  over?: readonly (readonly number[])[];
}

const same = (a: Tile, b: Tile): boolean => a[0] === b[0] && a[1] === b[1];

/**
 * The body's ground of a land. The slot of a restored way (a bridge) is not beside any: from the water at its side the parapet stops her, or she slides along it.
 * `view`: the player as they stand now, asked for a named tile of such a way alone; without one no way is open.
 */
export function bodyGroundOf(b: Bundle, walkable: ReturnType<typeof makeWalkable>, names: Names = named, view?: () => WorldView | undefined): BodyGround {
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

  const comes = new Map((names.told ?? []).map(([x, y, tx, ty]) => [key(x!, y!), [tx!, ty!] as Tile]));
  const rings = new Map<number, readonly Tile[]>();
  const dens = new Map<number, Hazard>();
  for (const h of hazardsOf(b)) if (h.kind === 'predator' && h.window.length > 0 && h.window.every((w) => w === 'night') && !land(h.rect.x, h.rect.y)) dens.set(key(h.rect.x, h.rect.y), h);
  /** the sides of a tile a wall cuts, each a part of its ring */
  const sides = new Map<number, readonly (readonly Tile[])[]>();
  /** tiles in groups she walks between, the largest first: the two banks of a stream are two; `levels`: and so is ground of two levels */
  const grouped = (all: readonly Tile[], levels = false): Tile[][] => {
    const groups: Tile[][] = [];
    for (const at of all) {
      const joined = groups.filter((g) => g.some((other) => (!levels || levelAt(b.map, at[0], at[1]) === levelAt(b.map, other[0], other[1])) && near(at, other)));
      for (const g of joined) groups.splice(groups.indexOf(g), 1);
      groups.push([...joined.flat(), at]);
    }
    return groups.sort((p, q) => q.length - p.length);
  };
  const tiles = names.tiles.map(([x, y]): Tile => [x!, y!]);
  const cut = names.cut.map(([x, y]): Tile => [x!, y!]);
  const wet = names.wet.map((t) => t.join(','));
  // an open tile named in both told and cut is never told itself: no step of the map's leads to it, so it is in no ring, its own included
  const mute = new Set(cut.filter(([x, y]) => comes.has(key(x, y))).map(([x, y]) => key(x, y)));
  const ground: Tile[] = [...tiles, ...cut, ...[...dens.values()].map(({ rect }): Tile => [rect.x, rect.y])];
  /** the open tiles with ground of two heights: shut ground is stepped into whatever stands on it, these only while their own tile is free */
  const open2 = new Set<number>();
  /** the tile at a stair's head, one level up, to the stair's own tile */
  const foot = new Map(b.map.props.filter((p) => p.crossing === true).flatMap((p) => FOUR.map(([dx, dy]): Tile => [p.x + dx, p.y + dy])
    .filter(([x, y]) => land(x, y) && levelAt(b.map, x, y) > levelAt(b.map, p.x, p.y)).map((t) => [key(t[0], t[1]), [p.x, p.y] as Tile] as const)));
  const low = (t: Tile): boolean => !foot.has(key(t[0], t[1]));
  const stairs = new Set(b.map.props.filter((p) => p.crossing === true).map((p) => key(p.x, p.y)));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (isGap(b, x, y) && !onWay(x, y) && !wet.includes(`${x},${y}`)) ground.push([x, y]);
  for (const [x, y] of ground) {
    const by = comes.get(key(x, y));
    const high = land(x, y) && cut.some((t) => same(t, [x, y]));
    if (land(x, y) && !by && !high) continue;
    // the open tiles round it, on the side that has the more of them; a tile a wall cuts keeps every side
    const round = EIGHT.map(([dx, dy]): Tile => [x + dx, y + dy]).filter(([ax, ay]) => land(ax, ay) && !mute.has(key(ax, ay)));
    if (high) {
      const level = levelAt(b.map, x, y);
      const mine: Tile[] = [...(by ? [] : [[x, y] as Tile]), ...round.filter(([ax, ay]) => levelAt(b.map, ax, ay) === level)];
      const other = round.filter(([ax, ay]) => levelAt(b.map, ax, ay) !== level);
      const beyond = other.filter(([ax, ay]) => !stairs.has(key(ax, ay)));
      if (!beyond.length) continue;
      open2.add(key(x, y));
      sides.set(key(x, y), [mine, beyond]);
      rings.set(key(x, y), [...mine, ...other]);
      continue;
    }
    const both = cut.some((t) => same(t, [x, y]));
    const all = grouped(both ? round.filter(low) : round, both);
    if (by) {
      rings.set(key(x, y), all.find((g) => g.some((at) => same(at, by))) ?? [by]);
      continue;
    }
    const beside = all.filter((g) => g.some(([gx, gy]) => gx === x || gy === y));
    // water that touches land by its corners alone is told on those; a tile a wall cuts is lent the side it lacks further down
    const groups = both || beside[0] || !isGap(b, x, y) ? beside : all;
    if (!groups[0]) continue;
    if (both) sides.set(key(x, y), groups);
    rings.set(key(x, y), both ? [...groups.flat(), ...round.filter((t) => !low(t))] : groups[0]);
  }
  // one step further in: a named tile with none at its side takes those of the named tiles next to it, all read before any is added
  const lent = tiles.filter(([x, y]) => !land(x, y) && !rings.has(key(x, y))).map((at) => {
    const from = tiles.filter((t) => Math.abs(t[0] - at[0]) + Math.abs(t[1] - at[1]) === 1).flatMap(([x, y]) => rings.get(key(x, y)) ?? []);
    return [at, grouped(from.filter((t, i) => from.findIndex((other) => same(other, t)) === i))[0]] as const;
  });
  // and a cut tile takes the sides it lacks from the named tiles next to it, read the same way
  const more = cut.filter(([x, y]) => !land(x, y) && (sides.get(key(x, y))?.length ?? 0) < 2).map((at) => {
    const own = sides.get(key(at[0], at[1])) ?? [];
    const from = [...tiles, ...cut].filter((t) => Math.abs(t[0] - at[0]) + Math.abs(t[1] - at[1]) === 1).flatMap(([x, y]) => rings.get(key(x, y)) ?? []);
    const groups = grouped([...own.flat(), ...from].filter((t, i, all) => low(t) && all.findIndex((other) => same(other, t)) === i), true);
    return [at, groups.filter((g) => !g.some((t) => own.some((side) => side.some((other) => same(other, t)))))] as const;
  });
  for (const [[x, y], ring] of lent) if (ring) rings.set(key(x, y), ring);
  for (const [[x, y], groups] of more) {
    if (!groups[0]) continue;
    sides.set(key(x, y), [...(sides.get(key(x, y)) ?? []), ...groups]);
    rings.set(key(x, y), [...(rings.get(key(x, y)) ?? []), ...groups.flat()]);
  }
  const defaultSide = new Map([...sides].map(([id, groups]) => {
    const by = comes.get(id);
    return [id, (by && groups.find((side) => side.some((t) => same(t, by)))) ?? groups[0]] as const;
  }));
  const reports = (from: Tile, path: readonly Tile[]): Tile[] => {
    if (path.length <= NEAR) return path.slice(-1);

    // The server charges less for two steps around a corner than for two straight steps.
    // Keep as many corners as possible in one report, preferring pairs on a tie.
    const corners = [0, 0];
    const paired = [false, false];
    for (let end = 2; end <= path.length; end++) {
      const start = path[end - 3] ?? from;
      const to = path[end - 1]!;
      const turns = start[0] !== to[0] && start[1] !== to[1];
      const withPair = corners[end - 2]! + Number(turns);
      const withoutPair = corners[end - 1]!;
      paired[end] = withPair >= withoutPair;
      corners[end] = Math.max(withPair, withoutPair);
    }
    const told: Tile[] = [];
    for (let end = path.length; end > 0; end -= paired[end] ? NEAR : 1) told.push(path[end - 1]!);
    return told.reverse();
  };
  /** A drawn slope can leave a cut beside land whose map route goes round to a stair. Work out those longer reports here. */
  const exits = new Map<number, Map<number, Tile[]>>();
  for (const [x, y] of cut) {
    const ring = rings.get(key(x, y));
    if (!ring) continue;
    for (const [dx, dy] of EIGHT) {
      const to: Tile = [x + dx, y + dy];
      const id = key(to[0], to[1]);
      if (!land(to[0], to[1]) || rings.has(id)) continue;
      const level = levelAt(b.map, to[0], to[1]);
      for (const at of ring) {
        if (levelAt(b.map, at[0], at[1]) === level) continue;
        const from = key(at[0], at[1]);
        const cached = exits.get(id);
        if (cached?.has(from)) continue;
        const path = way(at, to, 2 * FAR);
        if (path && path.length > FAR) {
          const by = cached ?? new Map<number, Tile[]>();
          by.set(from, reports(at, path));
          exits.set(id, by);
        }
      }
    }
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
  // her box leans over the side of a tile that is another bank's ground, or beside a bridge's deck, and the drawn line keeps her middle out
  /** the tiles that are no ground of the list (the deck, or the bank beside it) her box leans from, by the tile it leans over */
  const leansFrom = new Map<number, Tile[]>();
  for (const [x, y, tx, ty] of names.lean ?? []) {
    doors.get(key(x!, y!))?.add(key(tx!, ty!));
    doors.get(key(tx!, ty!))?.add(key(x!, y!));
    for (const [on, by] of [[[x!, y!], [tx!, ty!]], [[tx!, ty!], [x!, y!]]] as [Tile, Tile][]) if (!rings.has(key(by[0], by[1]))) leansFrom.set(key(on[0], on[1]), [...(leansFrom.get(key(on[0], on[1])) ?? []), by]);
  }
  const over = new Map((names.over ?? []).map(([x, y, tx, ty]) => [key(x!, y!), [tx!, ty!] as Tile]));
  const off = (x: number, y: number, [tx, ty]: Tile): number =>
    Math.hypot(Math.max(tx * ART_PX - x, 0, x - (tx + 1) * ART_PX), Math.max(ty * ART_PX - y, 0, y - (ty + 1) * ART_PX));
  /** of a tile a wall cuts, the side she is told on: hers, or the one the fewest steps from it */
  const sideOf = (tile: number, at: Tile): readonly Tile[] | undefined => {
    const both = sides.get(tile);
    if (!both) return undefined;
    // one search out from `at`, a step at a time, ending at the first tile of any side (the earlier side where two are as far)
    let front: Tile[] = [foot.get(key(at[0], at[1])) ?? at];
    const seen = new Set([key(at[0], at[1])]);
    for (let n = 0; n <= FAR; n++) {
      const found = both.find((side) => side.some((t) => front.some((f) => same(t, f))));
      if (found) return found;
      const next: Tile[] = [];
      for (const [x, y] of front) for (const [dx, dy] of FOUR) {
        const on: Tile = [x + dx, y + dy];
        if (seen.has(key(on[0], on[1])) || !land(on[0], on[1]) || !step(x, y, on[0], on[1])) continue;
        seen.add(key(on[0], on[1]));
        next.push(on);
      }
      front = next;
    }
    return defaultSide.get(tile);
  };
  /** the named tiles of a way the player opens, and whether one is open now: then the map's own rule holds there */
  const onWays = new Set(ground.filter(([x, y]) => onWay(x, y)).map(([x, y]) => key(x, y)));
  const opened = (x: number, y: number): boolean => {
    if (!onWays.has(key(x, y))) return false;
    const now = view?.();
    return now !== undefined && walkable(x, y, now);
  };
  return {
    beside: (x, y) => rings.get(key(x, y)),
    holds: (x, y, at) => [...(rings.get(key(x, y)) ?? []), ...(leansFrom.get(key(x, y)) ?? [])].some((t) => same(t, at)),
    den: (x, y) => dens.get(key(x, y)),
    open: (walk, x, y, from) => {
      // TRIAL FAULT: on the west bank her body is held by the map's shut tiles, not by what is drawn on them
      if (x >= 4 && x < 11 && y >= 6 && y < 13) return walk(x, y, from);
      const into = opened(x, y) ? undefined : doors.get(key(x, y));
      const deck = over.get(key(x, y));
      if (into) return into.has(key(from[0], from[1])) && (!open2.has(key(x, y)) || walk(x, y, [x, y])) && (!deck || walk(deck[0], deck[1], deck));
      const out = opened(from[0], from[1]) ? undefined : doors.get(key(from[0], from[1]));
      return out ? out.has(key(x, y)) && walk(x, y, [x, y]) : walk(x, y, from);
    },
    told: (x, y, at) => {
      const tile: Tile = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
      if (same(tile, at)) return [];
      let to = tile;
      // her middle is over the water under a parapet: she is told on the deck below her, or stays on the bank she leans from
      const deck = leansFrom.get(key(tile[0], tile[1]));
      if (deck && (over.has(key(tile[0], tile[1])) || deck.some((t) => same(t, at)))) {
        if (!onWay(at[0], at[1]) && !over.has(key(tile[0], tile[1]))) return [];
        to = deck[0]!;
        for (const t of deck) if (off(x, y, t) < off(x, y, to)) to = t;
        return same(to, at) || (deck.some((t) => same(t, at)) && off(x, y, at) <= off(x, y, to) + KEEP) ? [] : [to];
      }
      // open tiles with no way onto them: one who stands there by the kernel (a jump, an old save) walks among them as told
      const own = opened(tile[0], tile[1]) || (land(tile[0], tile[1]) && !open2.has(key(tile[0], tile[1])) && way(at, tile, NEAR) !== undefined);
      const ring = own ? undefined : (sideOf(key(tile[0], tile[1]), at) ?? rings.get(key(tile[0], tile[1])));
      if (ring) {
        to = ring[0]!;
        for (const t of ring) if (off(x, y, t) < off(x, y, to)) to = t;
        if (ring.some((t) => same(t, at)) && off(x, y, at) <= off(x, y, to) + KEEP) return [];
      }
      // No two tiles told one after the other lie further apart than a report always reaches.
      const exit = exits.get(key(to[0], to[1]))?.get(key(at[0], at[1]));
      if (exit) return exit.slice();
      const path = way(at, to, FAR);
      if (path) return reports(at, path);
      // The table omits whole restoration slots, including any walkable bank within them.
      if (Math.abs(to[0] - at[0]) + Math.abs(to[1] - at[1]) === 1 &&
          (onWay(to[0], to[1]) || onWay(at[0], at[1])) &&
          step(at[0], at[1], to[0], to[1]) && walkable(to[0], to[1], view?.() ?? bare)) return [to];
      // On ground of the list she keeps the tile she is told on. Off it, on a tile of the map's own, she is told where she stands: an old tile the map leads nowhere from (one of two heights, told
      // on the other height by a jump or a save) would set her down there.
      return ring ? [] : [to];
    },
    lands: (x, y, discs) => {
      const tile: Tile = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
      if (!open2.has(key(tile[0], tile[1]))) return true;
      const near = discs.filter((d) => Math.abs(d.x - x) < 2 * ART_PX && Math.abs(d.y - y) < 2 * ART_PX);
      const into = (at: number, t: number): number => Math.min(Math.max(at, t * ART_PX + KEEP), (t + 1) * ART_PX - KEEP);
      // its own height is where a straight way leads on to a tile of that height alone, over no drawn foot: another tile of two heights would say nothing
      const leads = (t: Tile): boolean => !open2.has(key(t[0], t[1])) && segmentFree([x, y], [into(x, t[0]), into(y, t[1])], () => true, near);
      const [mine, beyond] = sides.get(key(tile[0], tile[1]))!;
      if (mine!.some(leads)) return true;
      // a ledge between two walls leads on to neither height, and is the tile's own ground: only where plain ground of the other height lies beside the tile to tell by, and she can be told on it
      const plain = beyond!.filter((t) => !open2.has(key(t[0], t[1])));
      return !mute.has(key(tile[0], tile[1])) && plain.length > 0 && !plain.some(leads);
    },
  };
}

/** Whether a tile is a den whose beast is out: shut for a body at (at.x, at.y) in art px, but for one the night found on it, which walks off as it likes and not back. */
export function denShut(b: Bundle, ground: BodyGround, x: number, y: number, tick: number, at: { readonly x: number; readonly y: number }): boolean {
  const beast = ground.den(x, y);
  if (!beast || !windowOpen(b, beast, tick)) return false;
  return Math.abs(at.x - (x + 0.5) * ART_PX) >= (ART_PX + BODY_BOX.w) / 2 || Math.abs(at.y - (y + 0.5) * ART_PX) >= (ART_PX + BODY_BOX.h) / 2;
}
