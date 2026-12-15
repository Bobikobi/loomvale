/**
 * Where a stepped animal is drawn between its think steps (kernel `wildStep`): the kernel moves it whole tiles once every
 * `THINK_MS`, and the view walks it along the tiles it entered in that think (`WildAnimal.path`), so it never cuts across
 * water or a wall. The drawing runs one think behind the kernel, the usual interpolation delay. Display only, pure.
 */
import { THINK_MS, type Creature, type WildAnimal, wildHeadDown } from '@game/kernel';
import type { CreatureClipInfo } from '@game/schema';
import { type CreatureSprites, type FoundCreature, creatureClipFor } from './clips';
import type { Dir } from './input';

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
  if (c.state === 'ALERT') return { ...standing, pose: 'alert' };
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

/** Follow the displayed escape through its terminal think, even if it covers only one tile or ends in a look back. */
export function wildFlightAt(previous: WildFlight | undefined, state: Creature['state'], last: number, path: WildDrawn,
  tick: number, now: number, leadMs: number, standingHeight: (heading: WildDrawn['heading']) => number): WildFlight | undefined {
  if (last < 0 || !leadMs) return undefined;
  const prior = previous && last >= previous.last && last - previous.last <= THINK_MS ? previous : undefined;
  const moving = path.tiles > 0 && tick < last + THINK_MS;
  if (state === 'FLEE') {
    if (prior && prior.end === undefined) return { ...prior, last, heading: moving ? path.heading : prior.heading };
    if (moving) return { start: now, last, heading: path.heading, height: standingHeight(path.heading) };
    return undefined;
  }
  if (!prior) return undefined;
  const end = prior.end ?? last + (path.tiles > 0 ? THINK_MS : leadMs);
  return tick < end ? { ...prior, last, end, heading: moving ? path.heading : prior.heading } : undefined;
}

/** The brace stands on the ground. The push lifts through the rest of the lead, and the final path eases down. */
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

/** Place the picture on the art grid, with the depth and both shadows following its ground point. */
export function wildFlightPlacement(x: number, y: number, height: number): { y: number; depth: number; lift: number; ground: readonly [number, number] } {
  const ground = [Math.round(x * 4) / 4, Math.round(y * 4) / 4] as const;
  const lift = Math.round(height * 4) / 4;
  return { y: ground[1] - lift, depth: Math.round(y), lift, ground };
}

/** Whether a think covered more tiles than a walk can: with the carried credit a walk takes up to THINK_MS / `walkStepMs`, rounded up. */
export function wildRuns(tiles: number, walkStepMs: number): boolean {
  return tiles > Math.ceil(THINK_MS / walkStepMs);
}

/**
 * The verb a pose asks for. A moving animal runs when it flees, or when it covers more tiles in a think than a walk does (`fast`:
 * the last think of a flight can end in another state). A lowered head is drinking when the animal is at the water, grazing otherwise.
 */
export function wildVerb(pose: ReturnType<typeof wildPose>['pose'], state: Creature['state'], fast = false): WildVerb {
  if (pose === 'walk') return fast || state === 'FLEE' ? 'run' : 'walk';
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
