/**
 * A jump from a walk or a run (JUMP_FALL section 1): she leaves from where her body is, keeps the speed and the way of her last frame, and lands where the
 * arc ends. This plans the landing before the kernel is asked; the scene then lays her body along the line. A landing obeys the same map as a step: the
 * tiles, the drawn foot lines and the round feet. Nothing here runs in a frame, only at the press. A jump from standing
 * aims at the tile `jumpTarget` names (walking.ts) and `hopLanding` finds her place on it.
 */
import { type Tile, type flightRule } from '@game/kernel';

import { ART_PX, FOOT_RADIUS, type Disc, type Open, boxFree, segmentFree } from './walking';

type Point = readonly [number, number];

/** What a flight is planned on. */
export interface FlightGround {
  /** the tile the kernel has her on, where that is not the one under her body (body-ground.ts) */
  tile?: Tile;
  /** the kernel's rule from tile to tile (`flightRule`) */
  rule: ReturnType<typeof flightRule>;
  /** a tile her feet may be on or a gap she flies over, whatever its height */
  air: (x: number, y: number) => boolean;
  /** the walk's own rule of a step, for the ground she lands on */
  walk: Open;
  /** a tile's level: with it a standing jump is not stopped by a change of level (G68), whatever the walk says of that step; without it a level stops her as it stops a walk */
  level?: (x: number, y: number) => number;
  /** a tile the kernel lets a jump land on */
  land: (x: number, y: number) => boolean;
  /** a body point inside a drawn block */
  shut: (x: number, y: number) => boolean;
  discs: readonly Disc[];
}

export interface Flight {
  from: Point;
  to: Point;
  tile: Tile;
  ms: number;
  /** the share of the way her own speed covers in that time, for a flight that reaches further than her pace (`planFlight`'s `reach`); without it the speed is even */
  own?: number;
}

/** The step (art px) between two landings looked at along the line. */
const LOOK = 4;
/** The shortest flight or hop taken when something stands in the way, as a share of the whole: under it a jump is a twitch, and there is nothing to land on. */
const SHORTEST = 0.5;
/** The longest flight over a drawn line (a fence's feet, a log), art px: a tile and the foot's width, as a jump from standing crosses it. */
const OVER_LINE = ART_PX + 2 * FOOT_RADIUS;
/** The longest flight over water one tile wide, art px: two tiles and a half, from the near tile's far edge to the far tile's middle. */
const OVER_WATER = 2.5 * ART_PX;

const tileOf = (p: Point): Tile => [Math.floor(p[0] / ART_PX), Math.floor(p[1] / ART_PX)];

/**
 * Whether the line is free as far as `far`, asked in pieces of a foot's width: a stone face is met at a piece's end only (`segmentFree`). Every landing of a
 * plan lies on the one line, so its pieces are walked once and remembered; only the last bit of a landing is its own.
 */
function lineFrom(from: Point, way: Point, open: Open, discs: readonly Disc[]): (far: number) => boolean {
  const PIECE = 2 * LOOK;
  const at = (d: number): Point => [from[0] + way[0] * d, from[1] + way[1] * d];
  let free = 0;
  let shut = false;
  return (far) => {
    const whole = Math.floor(far / PIECE);
    while (!shut && free < whole) {
      if (segmentFree(at(free * PIECE), at((free + 1) * PIECE), open, discs)) free++;
      else shut = true;
    }
    return free >= whole && (far === whole * PIECE || segmentFree(at(whole * PIECE), at(far), open, discs));
  };
}

/**
 * The flight from `from` at `speed` (art px a ms, along the unit `way`), `air` ms long when nothing stands in it. Where the whole flight has no ground to land
 * on, water one tile wide ahead lengthens it to the far bank, and anything else shortens it: she lands sooner at the same speed, never slower. A line of drawn
 * feet is flown over only when no landing before it is left, and a wall's (`high`) never. Undefined when there is nothing to land on.
 *
 * `reach` (art px) is how far the whole flight goes where that is further than her pace carries her: the calm walk jumps as far as the normal one. She lands where a
 * flight at the faster pace would; what her own speed does not cover is laid on in the middle of the air (`flightAt`).
 */
export function planFlight(g: FlightGround, from: Point, way: Point, speed: number, air: number, reach = speed * air): Flight | undefined {
  const start = g.tile ?? tileOf(from);
  const whole = reach;
  // a small plant's foot is leaned past on a walk and flown over here; every other round foot stops the line
  const near = g.discs.filter((d) => Math.abs(d.x - from[0]) < OVER_WATER + ART_PX && Math.abs(d.y - from[1]) < OVER_WATER + ART_PX);
  const stops = near.filter((d) => d.lean === undefined);
  const sky: Open = (x, y) => (x === start[0] && y === start[1]) || g.air(x, y);
  const open = lineFrom(from, way, sky, stops);
  // over water the water's drawn edge is flown over as the water is
  const overWater = lineFrom(from, way, sky, stops.filter((d) => !d.flat));
  const overIt = lineFrom(from, way, sky, stops.filter((d) => d.high));
  // the line crosses a handful of tiles: each is asked once
  const hops = new Map<string, ReturnType<FlightGround['rule']> | undefined>();
  const hopTo = (tile: Tile): ReturnType<FlightGround['rule']> | undefined => {
    const key = tile.join();
    if (!hops.has(key)) hops.set(key, g.land(tile[0], tile[1]) ? g.rule(start, tile) : undefined);
    return hops.get(key);
  };
  const landing = (far: number, overLine: boolean): { flight: Flight; across: boolean } | undefined => {
    const to: Point = [from[0] + way[0] * far, from[1] + way[1] * far];
    const tile = tileOf(to);
    const hop = hopTo(tile);
    if (!hop?.ok || !(overLine ? overIt : hop.across ? overWater : open)(far) || !boxFree(to[0], to[1], g.walk, near) || g.shut(to[0], to[1])) return undefined;
    // over the water she is as quick as she must be to reach the far bank in the same time; short of the whole flight the time is cut and never the speed
    const ms = Math.min(air, far / speed);
    return { flight: { from, to, tile, ms, ...(reach > speed * air ? { own: Math.min(1, (speed * ms) / far) } : {}) }, across: hop.across };
  };
  const full = landing(whole, false);
  if (full) return full.flight;
  for (const overLine of [false, true]) {
    for (let far = whole + LOOK; far <= (overLine ? OVER_LINE : OVER_WATER); far += LOOK) {
      const found = landing(far, overLine);
      if (found?.across) return found.flight;
    }
    for (let far = overLine ? Math.min(whole, OVER_LINE) : whole - LOOK; far >= whole * SHORTEST; far -= LOOK) {
      const found = landing(far, overLine);
      if (found) return found.flight;
    }
  }
  return undefined;
}

/**
 * Where a jump from standing sets her down on `tile`, the one the key aims at: straight ahead of her body, a tile on (two over water), or the nearest free place
 * to that on the same line and the same tile. A drawn foot in the tile's middle so takes only its own ground. The place is one she could walk to from here (over
 * water: with nothing but the water and its drawn edge between), or on from it to the tile's clear middle: a landing leaves her neither in a gap between feet nor
 * beyond a line that the hop to the middle does not cross. With no such place, or only one nearer than half a hop (she would twitch, not jump), the clear middle
 * itself, whatever stands on the way there but a wall (`high`). When that lies on something drawn, or a foot reaches it, a place ahead that only a change of
 * level parts from her comes first; with no such place either, the middle, or undefined when it is drawn on. The fallback also checks the footprint on a
 * joined painted oak's tile, where the trunk is recorded as a painted disc.
 */
export function hopLanding(g: Pick<FlightGround, 'air' | 'walk' | 'level' | 'shut' | 'discs'>, from: Point, way: readonly [number, number], tile: Tile, checkMiddle = false): Point | undefined {
  const start = tileOf(from);
  const tiles = Math.abs(tile[0] - start[0]) + Math.abs(tile[1] - start[1]);
  // told two tiles from her body (body-ground.ts) the key can aim at a third: no jump goes so far
  if (tiles > 2) return undefined;
  const whole = tiles * ART_PX;
  const most = tiles > 1 ? OVER_WATER : OVER_LINE;
  const near = g.discs.filter((d) => Math.abs(d.x - from[0]) < 2 * OVER_WATER && Math.abs(d.y - from[1]) < 2 * OVER_WATER);
  const middle: Point = [(tile[0] + 0.5) * ART_PX, (tile[1] + 0.5) * ART_PX];
  const walls = near.filter((d) => d.high);
  /** whether the straight way to a place goes over a wall no jump goes over */
  const walled = ([x, y]: Point): boolean => {
    const [dx, dy] = [x - from[0], y - from[1]];
    const far = Math.hypot(dx, dy);
    return walls.length > 0 && far > 0 && !lineFrom(from, [dx / far, dy / far], () => true, walls)(far);
  };
  const clear = walled(middle) || g.shut(middle[0], middle[1]) ? undefined : middle;
  // a small plant's foot is leaned past, as on a walk
  const stops = near.filter((d) => d.lean === undefined);
  // two tiles are a hop over water: the row she crosses (her body's width may touch two of its tiles) and the water's drawn edge are flown over
  const between = tiles > 1 ? (x: number, y: number): boolean => (way[0] !== 0 ? x === start[0] + way[0] : y === start[1] + way[1]) : undefined;
  const over: Open = (x, y, at) => (between?.(x, y) && g.air(x, y)) || g.walk(x, y, at);
  const ahead = lineFrom(from, way, over, between ? stops.filter((d) => !d.flat) : stops);
  const on = (at: Point): boolean => {
    if (!clear) return false;
    const [dx, dy] = [clear[0] - at[0], clear[1] - at[1]];
    const far = Math.hypot(dx, dy);
    return far === 0 || lineFrom(at, [dx / far, dy / far], g.walk, stops)(far);
  };
  /** the place on her own line nearest to a whole hop that `reached` lets her come to */
  const place = (reached: (far: number, to: Point) => boolean): Point | undefined => {
    for (let off = 0; off <= whole * (1 - SHORTEST); off += LOOK) {
      for (const far of off === 0 ? [whole] : [whole - off, whole + off]) {
        const to: Point = [from[0] + way[0] * far, from[1] + way[1] * far];
        const [x, y] = tileOf(to);
        if (far <= most && x === tile[0] && y === tile[1] && boxFree(to[0], to[1], g.walk, near) && !g.shut(to[0], to[1]) && reached(far, to)) return to;
      }
    }
    return undefined;
  };
  const straight = place((far, to) => ahead(far) || (!walled(to) && on(to)));
  if (straight || (clear && boxFree(clear[0], clear[1], g.walk, near))) return straight ?? clear;
  // a change of level stops a walk and never a jump (G68): how far up `tile` may lie was asked when it was aimed at
  // a step between two levels asks the tile for its ground alone; a step on one level is the walk's in every way, the sides of a drawn wall with it
  const overLevel: Open = (x, y, at) => (between?.(x, y) && g.air(x, y)) || g.walk(x, y, g.level && g.level(at[0], at[1]) !== g.level(x, y) ? [x, y] : at);
  const up = place(lineFrom(from, way, overLevel, between ? stops.filter((d) => !d.flat) : stops));
  // a clear middle is here only when a foot reaches it
  return up ?? (checkMiddle ? undefined : clear);
}

/** How far `at` (art px) lies from the middle of `tile`, in tiles. */
export function offMiddle(at: Point, tile: readonly [number, number]): [number, number] {
  return [at[0] / ART_PX - tile[0] - 0.5, at[1] / ART_PX - tile[1] - 0.5];
}

/** Her place `gone` ms into a flight: at an even speed, or, with `own`, leaving and landing at her own pace and quicker between, with no step in the speed at either end. */
export function flightAt(f: Pick<Flight, 'from' | 'to' | 'ms' | 'own'>, gone: number): Point {
  const t = Math.min(1, gone / f.ms);
  const own = f.own ?? 1;
  const k = own * t + (1 - own) * t * t * (3 - 2 * t);
  return [f.from[0] + (f.to[0] - f.from[0]) * k, f.from[1] + (f.to[1] - f.from[1]) * k];
}
