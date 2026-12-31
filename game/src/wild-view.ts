/**
 * Where a stepped animal is drawn between its think steps (kernel `wildStep`): the kernel moves it whole tiles once every
 * `THINK_MS`, and the view walks it along the tiles it entered in that think (`WildAnimal.path`), so it never cuts across
 * water or a wall. The drawing runs one think behind the kernel, the usual interpolation delay. Display only, pure.
 */
import { THINK_MS, type Creature, type WildAnimal, wildHeadDown } from '@game/kernel';
import type { CreatureClipInfo } from '@game/schema';
import { type CreatureSprites, type FoundCreature, creatureClipFor } from './clips';
import type { Dir } from './input';
import type { Crown } from './painted-wild';

export interface WildDrawn {
  /** tiles, fractional while it walks */
  at: [number, number];
  /** the unit step it is walking along now, or the way it faces when it stands */
  heading: [number, number];
  /** tiles it covers in this think: 0 standing, 1 or 2 at a walk and 3 or 4 at a run at the shipped paces */
  tiles: number;
}

/** The drawn place of an animal at game ms `ms`. */
export function wildDrawnAt(a: Pick<WildAnimal, 'from' | 'path' | 'last' | 'c'>, ms: number): WildDrawn {
  const n = a.path.length;
  if (n === 0 || a.last < 0) return { at: [a.c.at[0], a.c.at[1]], heading: [a.c.face[0], a.c.face[1]], tiles: 0 };
  const t = Math.min(1, Math.max(0, (ms - a.last) / THINK_MS)) * n;
  const i = Math.min(n - 1, Math.floor(t));
  const p = i === 0 ? a.from : a.path[i - 1]!;
  const q = a.path[i]!;
  const k = t - i;
  return { at: [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k], heading: [Math.sign(q[0] - p[0]), Math.sign(q[1] - p[1])], tiles: n };
}

/** A deterministic display draw in [0, 1), independent of the animal's behaviour draws. */
function visualDraw(id: number, salt: number): number {
  let bits = id ^ salt;
  bits = Math.imul(bits ^ (bits >>> 16), 0x7feb352d);
  bits = Math.imul(bits ^ (bits >>> 15), 0x846ca68b);
  return ((bits ^ (bits >>> 16)) >>> 0) / 0x1_0000_0000;
}

/** The position in an idle loop, in milliseconds, with each animal's own phase and pace. */
export function wildIdleTime(id: number, now: number, loopMs: number): number {
  const phase = visualDraw(id, 0x13ceda1e);
  const pace = 0.85 + 0.3 * visualDraw(id, 0x27647f55);
  return (phase * loopMs + now * pace) % loopMs;
}

/** How far into its idle sheet a standing animal is: at its own phase inside the loop. A sheet's lead plays once, on entering a
 *  verb, and a standing animal's phase starts anywhere, so an idle lead is behind it and only the frames after it repeat. */
export function wildIdleElapsed(id: number, now: number, c: Pick<FoundCreature, 'frames' | 'frame_ms' | 'lead'>): number {
  return c.lead * c.frame_ms + wildIdleTime(id, now, (c.frames - c.lead) * c.frame_ms);
}

/** A turn during an idle beat, with a small shuffle of the feet in tile units. */
function wildIdleBeat(c: Pick<Creature, 'state' | 'id' | 'since' | 'face'>, tick: number): { heading: [number, number]; shuffle: number } | undefined {
  if (c.state !== 'IDLE') return;
  const start = 450 + 1700 * visualDraw(c.id, c.since ^ 0x45acfe02);
  const elapsed = tick - c.since - start;
  if (elapsed < 0) return;
  const turn = visualDraw(c.id, c.since ^ 0x57ac532b) < 0.5 ? 1 : -1;
  const step = (elapsed - 340) / 280;
  const shuffle = step > 0 && step < 1 ? Math.sin(Math.PI * step) * (3 / 64) : 0;
  return { heading: [c.face[1] * turn, -c.face[0] * turn], shuffle };
}

/** The sprite pose, including cosmetic movement. Hit targeting still uses `wildDrawnAt` and the kernel tile. */
export function wildPose(a: Pick<WildAnimal, 'last' | 'c'>, drawn: WildDrawn, tick: number): WildDrawn & { pose: 'walk' | 'idle' | 'alert' | 'lowered' } {
  if (drawn.tiles > 0 && tick < a.last + THINK_MS) return { ...drawn, pose: 'walk' };
  const c = a.c;
  const standing = { at: drawn.at, heading: c.face, tiles: 0 };
  if (c.state === 'ALERT' || c.thunderUp !== undefined) return { ...standing, pose: 'alert' };
  if (wildHeadDown(c)) return { ...standing, pose: 'lowered' };
  const beat = wildIdleBeat(c, tick);
  if (!beat) return { ...standing, pose: 'idle' };
  const { heading, shuffle } = beat;
  return {
    at: [drawn.at[0] + heading[0] * shuffle, drawn.at[1] + heading[1] * shuffle],
    heading,
    tiles: 0,
    pose: shuffle > 0 ? 'walk' : 'idle',
  };
}

export type WildVerb = CreatureClipInfo['verb'];

/** Positive wind moves right, so a left-facing bird meets it head-on. */
export function roofCrowCrouch(current: number, facing: number, windX: number, dt: number): number {
  const target = Math.min(1, Math.max(0, (-windX * facing - 0.55) / 0.7));
  if (current === target) return current;
  const next = current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / 95));
  return next < 0.01 ? 0 : next;
}

export type DrinkPoint = { x: number; y: number; toward: number };

export function roeLastDrop(point: DrinkPoint | undefined, verb: WildVerb, quietEnd: boolean, motion: boolean): DrinkPoint | undefined {
  if (point && motion && verb !== 'drink' && quietEnd) return point;
}

/** First idle frame, from the crown to the standing ground row, in sheet pixels. */
export const BIRD_HEIGHT = {
  'core/sparrow': { front: 21, back: 25, left: 20 },
  'core/crow': { front: 20, back: 30, left: 21 },
} as const;

type Bird = keyof typeof BIRD_HEIGHT;

export function isWildBird(kind: string): kind is Bird {
  return Object.hasOwn(BIRD_HEIGHT, kind);
}

export interface WildFlight {
  start: number;
  last: number;
  heading: WildDrawn['heading'];
  height: number;
  end?: number;
}

/** Follow the displayed flight, an escape or a bird's way to a crown and down again (ROOST), through its terminal think, even if it covers only one tile or ends in a look back. One that comes out of a crown is `aloft` from its first frame, also when it is down within that think. */
export function wildFlightAt(previous: WildFlight | undefined, state: Creature['state'], last: number, path: WildDrawn,
  tick: number, now: number, leadMs: number, standingHeight: (heading: WildDrawn['heading']) => number, aloft = false): WildFlight | undefined {
  if (last < 0 || !leadMs) return undefined;
  const prior = previous && last >= previous.last && last - previous.last <= THINK_MS ? previous : undefined;
  const moving = path.tiles > 0 && tick < last + THINK_MS;
  const begun = (start: number): WildFlight => ({ start, last, heading: path.heading, height: standingHeight(path.heading) });
  if (state === 'FLEE' || state === 'ROOST') {
    if (prior && prior.end === undefined) return { ...prior, last, heading: moving ? path.heading : prior.heading };
    return moving ? begun(aloft ? now - leadMs : now) : undefined;
  }
  const flown = prior ?? (aloft && moving ? begun(now - leadMs) : undefined);
  if (!flown) return undefined;
  const end = flown.end ?? last + (path.tiles > 0 ? THINK_MS : leadMs);
  return tick < end ? { ...flown, last, end, heading: moving ? path.heading : flown.heading } : undefined;
}

/** The time constant of a flight's corners, in ms: the drawn point follows the tile path through a lag of this size, so a corner is turned from a tenth to nine tenths of the way round in 150 ms. */
export const FLIGHT_EASE_MS = 70;

/** Where the eased flight is: its tiles, and the way it is moving now (the axis it moves most along, so a turn shows the new view where it crosses 45 degrees). */
export interface WildEased {
  at: [number, number];
  heading: [number, number];
  /** where the path was at the last step: the lag is worked out over the straight run from there to now, so it does not depend on the step */
  raw: [number, number];
}

/**
 * One step of a bird's drawn flight. The kernel's escape runs on whole tiles, so its path has square corners; a bird flies a curve, so the
 * drawn point follows the path through a lag (`FLIGHT_EASE_MS`) that rounds each corner, and its view follows the way the point moves, not the
 * way the path was last turned. `prev` is the last step (none on the first), `raw` where the path is now, `dt` ms since the last step.
 * Pure: the clip recorder replays the sampled path through this same function to get the path the game draws.
 */
export function wildFlightEase(prev: WildEased | undefined, raw: WildDrawn['at'], rawHeading: WildDrawn['heading'], dt: number): WildEased {
  const now: [number, number] = [raw[0], raw[1]];
  if (!prev || dt <= 0) return { at: prev ? prev.at : now, heading: prev ? prev.heading : [rawHeading[0], rawHeading[1]], raw: now };
  // the lag y' = (r - y) / FLIGHT_EASE_MS over a path that ran straight from `prev.raw` to `raw` in dt: its exact answer, whatever dt is
  const e = Math.exp(-dt / FLIGHT_EASE_MS);
  const along = (y: number, r0: number, r1: number): number => {
    const slope = ((r1 - r0) / dt) * FLIGHT_EASE_MS;
    return r1 - slope + (y - r0 + slope) * e;
  };
  const at: [number, number] = [along(prev.at[0], prev.raw[0], raw[0]), along(prev.at[1], prev.raw[1], raw[1])];
  const dx = at[0] - prev.at[0], dy = at[1] - prev.at[1];
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return { at, heading: prev.heading, raw: now };
  return { at, heading: Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)], raw: now };
}

/** How far, in tiles, the eased point may still be from the path's end before the landing is done (a quarter of an art pixel: 0.0039 of a 16 px tile). */
export const FLIGHT_SETTLE_TILES = 0.004;

/**
 * The landing of an eased flight: when the flight ends the drawn point is still `FLIGHT_EASE_MS` behind the path's end, and drawing the path itself would
 * jump the bird forward by that gap. The ease goes on with the path standing still until the gap is under `FLIGHT_SETTLE_TILES`, then gives `undefined`
 * (the bird is drawn where the path is).
 */
export function wildFlightSettle(prev: WildEased, raw: WildDrawn['at'], dt: number): WildEased | undefined {
  const next = wildFlightEase(prev, raw, prev.heading, dt);
  return Math.hypot(next.at[0] - raw[0], next.at[1] - raw[1]) < FLIGHT_SETTLE_TILES ? undefined : next;
}

/** A creature's image is placed on the art grid (a quarter of a world unit); a bird in flight, and settling from it, flies free of it. */
export function wildGridPx(v: number, free: boolean): number {
  return free ? v : Math.round(v * 4) / 4;
}

/** A kind's sheet keys told apart: the bird's flight (`run`) sheets, and the rest, which it first stands in. */
export function wildSplitSheets(keys: readonly string[], isRun: (key: string) => boolean): { runs: string[]; base: string[] } {
  return { runs: keys.filter(isRun), base: keys.filter((k) => !isRun(k)) };
}

/** A bird's picture turning from the way it stood to the way it flies: `from` is the view it shows when the turn starts. */
export interface WildTurn {
  from: Dir;
  to: Dir;
  start: number;
}

/** How long each quarter turn of a half turn is shown, in ms: two frames at 30 fps, so the side view is seen between the back and the front. */
export const TURN_STEP_MS = 66;

const TURN_RING: readonly Dir[] = ['up', 'right', 'down', 'left'];

/**
 * The view a turn shows `now`. A quarter turn shows its end at once. A half turn (back to front, left to right) never flips in one frame:
 * it shows the side first (the left sheet between back and front, the front between left and right), then the end `TURN_STEP_MS` later.
 */
export function wildTurnDir(turn: WildTurn, now: number): Dir {
  const half = (TURN_RING.indexOf(turn.to) - TURN_RING.indexOf(turn.from) + 4) % 4 === 2;
  if (!half || now - turn.start >= TURN_STEP_MS) return turn.to;
  return turn.from === 'up' || turn.from === 'down' ? 'left' : 'down';
}

/** The brace stands on the ground. The push lifts through the rest of the lead, and the final path eases down. */
// The rise counts from `flight.start` on the render clock and the settle from the flight's end on the kernel's; each is a difference inside its own clock, both in ms, so neither depends on where the other clock stands.
export function wildFlightLift(flight: WildFlight | undefined, tick: number, now: number, leadMs: number, frameMs: number): number {
  if (!flight) return 0;
  const ease = (v: number) => {
    const t = Math.max(0, Math.min(1, v));
    return t * t * (3 - 2 * t);
  };
  const rise = ease((now - flight.start - frameMs) / Math.max(1, leadMs - frameMs));
  const settle = flight.end === undefined ? 1 : ease((flight.end - tick) / leadMs);
  return flight.height * rise * settle;
}

/**
 * Place the picture at its drawn point, free of the art grid: a bird moves in screen pixels (3 on the painted valley), not whole art pixels, the way the
 * owner asked of 15.12 (the experience is 3D, the graphics are pixel art). The picture itself stays drawn in art pixels. The depth and both shadows follow its ground point.
 */
export function wildFlightPlacement(x: number, y: number, height: number): { y: number; depth: number; lift: number; ground: readonly [number, number] } {
  const ground = [x, y] as const;
  return { y: y - height, depth: Math.round(y), lift: height, ground };
}

/** How near its tree, in tiles along the ground, a bird on the wing begins to rise to the crown, and how far from it one that came out is down at a flight's height again. */
export const CROWN_REACH = 2.5;

/** The crown over a tile the land names none for (the classic valley, whose grove stands a tree on every tile): over the tile's middle. */
export function crownOver(tile: readonly [number, number]): Crown {
  return { x: tile[0] + 0.5, y: tile[1] - 0.25, foot: tile[1] + 1 };
}

/**
 * Where a flying bird is drawn near the crown it goes into or came out of (`crown`, over `tile`), from its placement over the ground: it rises to the middle of the crown and lies behind its leaves
 * all the way there, so the leaves take it in at their edge and it is hidden before the kernel puts it out of sight. `up`, 0 to 1, is how far the flight has left the ground: one that takes off or
 * lands beside the tree does it on the ground. `near` is 0 out of the crown's reach, where the placement is the flight's own.
 */
export function wildCrownPlacement(x: number, place: ReturnType<typeof wildFlightPlacement>, crown: Crown, tile: readonly [number, number], up: number, tilePx: number): { x: number; near: number } & ReturnType<typeof wildFlightPlacement> {
  const [gx, gy] = [(tile[0] + 0.5) * tilePx, (tile[1] + 1) * tilePx];
  const t = Math.max(0, 1 - Math.hypot(x - gx, place.ground[1] - gy) / (CROWN_REACH * tilePx));
  const near = t * t * (3 - 2 * t) * up;
  if (near === 0) return { x, near, ...place };
  // over the tile the bird's middle, half a standing height (the full lift) above its feet, comes to the crown's middle
  const full = place.lift / up;
  const y = place.y + (crown.y * tilePx + full / 2 - (gy - full)) * near;
  const at = x + (crown.x * tilePx - gx) * near;
  return { x: at, near, y, depth: crown.foot * tilePx - 0.5, lift: place.ground[1] - y, ground: [at, place.ground[1]] };
}

/**
 * Where a bird is drawn near the roof seat it goes up to, sits on or came off (`roof`, over `tile`): its feet rise from the ground at (x, y) to the seat as it comes near, and it is drawn before the
 * house all the way, so it is seen on the ridge. `up`, 0 to 1, is how far it has left the ground at the ground's end of the flight. Its ground point is behind the house's foot, so the shadow it
 * casts from up there lies under the house. `near` is 0 out of the roof's reach, where the placement is the flight's own.
 */
export function wildRoofPlacement(x: number, y: number, place: ReturnType<typeof wildFlightPlacement>, roof: Crown, tile: readonly [number, number], up: number, tilePx: number): { x: number; near: number } & ReturnType<typeof wildFlightPlacement> {
  const [gx, gy] = [(tile[0] + 0.5) * tilePx, (tile[1] + 1) * tilePx];
  const t = Math.max(0, 1 - Math.hypot(x - gx, y - gy) / (CROWN_REACH * tilePx));
  const near = t * t * (3 - 2 * t) * up;
  if (near === 0) return { x, near, ...place };
  const at = x + (roof.x * tilePx - gx) * near;
  const top = place.y + (roof.y * tilePx - gy) * near;
  const ground = y + ((roof.foot - 0.25) * tilePx - gy) * near;
  return { x: at, near, y: top, depth: Math.max(place.depth, roof.foot * tilePx + 0.5), lift: ground - top, ground: [at, ground] };
}

/** Whether a think covered more tiles than a walk can: with the carried credit a walk takes up to THINK_MS / `walkStepMs`, rounded up. */
export function wildRuns(tiles: number, walkStepMs: number): boolean {
  return tiles > Math.ceil(THINK_MS / walkStepMs);
}

/**
 * The verb a pose asks for. A moving animal runs when it flees or is on the wing, or when it covers more tiles in a think than a walk does (`fast`:
 * the last think of a flight can end in another state). A lowered head is drinking when the animal is at the water, grazing otherwise.
 */
export function wildVerb(pose: ReturnType<typeof wildPose>['pose'], state: Creature['state'], fast = false): WildVerb {
  if (pose === 'walk') return fast || state === 'FLEE' || state === 'ROOST' ? 'run' : 'walk';
  if (pose !== 'lowered') return pose;
  return state === 'DRINK' ? 'drink' : 'graze';
}

/**
 * The sheet a posed animal shows facing `dir`, and whether the code lowers its head. A running animal with no run sheet for this
 * kind and view shows its walk sheet. Any other pose with no sheet of its own shows the idle sheet, held still when it is not
 * idle, and a head that should be down is then lowered by code (`dip`).
 */
export function wildSheet(sprites: CreatureSprites, kind: string, pose: ReturnType<typeof wildPose>['pose'], state: Creature['state'], dir: Dir, fast = false,
  flight?: FoundCreature): { verb: WildVerb; found: FoundCreature | undefined; dip: boolean } {
  if (flight) return { verb: 'run', found: flight, dip: false };
  const wanted = wildVerb(pose, state, fast);
  const asked = wanted === 'run' && isWildBird(kind) ? 'walk' : wanted;
  const own = creatureClipFor(sprites, kind, asked, dir);
  if (own) return { verb: asked, found: own, dip: false };
  const verb: WildVerb = asked === 'walk' || asked === 'run' ? 'walk' : 'idle';
  return { verb, found: creatureClipFor(sprites, kind, verb, dir), dip: pose === 'lowered' };
}
