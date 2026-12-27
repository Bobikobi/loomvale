/**
 * How a wild animal's drawn body moves between the kernel's tiles (bodies-move-alive, step 2b). Display only: the kernel keeps its integer
 * waypoints and its interpolated place (`wildDrawnAt`); the body drawn here follows that place as a chaser, so it starts and stops over
 * a ramp, turns at a bounded rate (a reversal sweeps through the front or back view and is never a flip) and rounds a corner by its speed over
 * its turn rate, never as an L. A thrown stone still comes down on the kernel's tile (DECISIONS 2026-11-28), so the drawn body is held within
 * `LEASH` tiles of the kernel's place at every frame, and a jump of more than a tile is a placing, not a walk.
 * Pure: no Phaser, no clock of its own.
 */

import { PLANTED_STEP, STRIDE_POSES_PER_S } from './clips';

/** The most the drawn body may stray from the kernel's own interpolated place, in tiles. */
export const LEASH = 0.5;

/** A kind's signature (the cards of .scratch/stride/signature-cards.md, as the leash left them). */
export interface MotionCard {
  /** ms to rise from rest to the gait's speed, and to fall from it to rest */
  rampUpMs: number;
  rampDownMs: number;
  /** the most the drawn heading turns, degrees a second */
  turnDegPerS: number;
  /** the tightest corner the drawn path takes in tiles: while it moves, the turn is held to speed over this, so a fast body takes a wide one */
  radius: number;
}

/** The kernel's walk pace in tiles a second: `walk_step_ms` 406 is one tile. */
export const WALK_TILES_PER_S = 1000 / 406;

/** What is held between frames. Heading in radians, 0 along +x (east), the y of the screen pointing south. */
export interface Chaser {
  at: [number, number];
  heading: number;
  /** tiles a second */
  speed: number;
  /** the target the last frame saw, and how fast it moved (tiles a second) */
  seen: [number, number];
  targetSpeed: number;
}

/** A start from rest at `at`, facing `heading` (radians). */
export function restAt(at: readonly [number, number], heading = 0): Chaser {
  return { at: [at[0], at[1]], heading, speed: 0, seen: [at[0], at[1]], targetSpeed: 0 };
}

const wrap = (a: number) => {
  let r = a % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  if (r < -Math.PI) r += 2 * Math.PI;
  return r;
};

/**
 * The fastest a kind with a planted step draws a walk, in tiles a second: what its paws hold on the ground, the paw step times the poses a second
 * the walk may show (a tile is 64 art px). The kernel moves whole tiles a think, so a two-tile think is 160 art px/s whatever the walk step; a body
 * drawn at the paws' pace slips none, and the leash takes up the difference. None for a kind with no planted step.
 */
export function walkCap(kind: string): number | undefined {
  const step = PLANTED_STEP[kind];
  return step === undefined ? undefined : (step * STRIDE_POSES_PER_S) / 64;
}

/** How fast the body closes on a target it trails (a first-order pull, seconds). */
const PULL_S = 0.18;
/** How much faster than a moving target a body may run to close a lag, as a share of the gait's pace: a catch-up, never a surge (the owner: bodies move naturally). */
export const CATCH_UP = 0.2;
/** The speed a body keeps in a turn: this share of what it asks even when it points the wrong way, so a reversal is an arc and not a stop. */
const TURN_KEEP = 0.35;
/** A jump of more than this many tiles in a frame is a placing, not a walk. */
export const PLACING_TILES = 1.5;
/** A frame this long (ms) is a gap in play: the body is placed. */
const GAP_MS = 250;

/**
 * One frame: the body after `dtMs`, chasing `target` (the kernel's interpolated place, in tiles). `walkTilesPerS` is the gait's pace the ramp is
 * measured against; `capTilesPerS` is the fastest it may draw (a walk of a kind whose paws hold the ground only up to it: `walkCap`; none for a run). A frame
 * that is a placing or a gap puts the body on the target at rest.
 */
export function chase(s: Chaser | undefined, target: readonly [number, number], dtMs: number, card: MotionCard, walkTilesPerS = WALK_TILES_PER_S, capTilesPerS?: number): Chaser {
  if (!s) return restAt(target);
  const jump = Math.hypot(target[0] - s.seen[0], target[1] - s.seen[1]);
  if (dtMs > GAP_MS || jump > PLACING_TILES) return { ...restAt(target, s.heading) };
  const dt = Math.max(0, dtMs) / 1000;
  if (dt === 0) return s;
  const inst = jump / dt;
  const targetSpeed = 0.5 * s.targetSpeed + 0.5 * inst;
  const vRef = Math.max(walkTilesPerS, targetSpeed);
  const up = vRef / (card.rampUpMs / 1000);
  const down = vRef / (card.rampDownMs / 1000);
  const dx = target[0] - s.at[0];
  const dy = target[1] - s.at[1];
  const dist = Math.hypot(dx, dy);
  let heading = s.heading;
  let speed = s.speed;
  if (dist > 0.004) {
    const err = wrap(Math.atan2(dy, dx) - heading);
    const rate = (card.turnDegPerS * Math.PI) / 180;
    // a body that stands (nearly) turns on the spot at the card's rate; one that follows a moving target turns no tighter than the card's radius (arriving at a stopped target it turns at the card's rate, so it never circles it)
    const most = (speed < 0.3 || targetSpeed < 0.1 ? rate : Math.min(rate, speed / card.radius)) * dt;
    heading += Math.max(-most, Math.min(most, err));
    heading = wrap(heading);
    // closing a lag on a moving target: at most CATCH_UP of the pace over its speed (the leash clamp is what guarantees the distance)
    let ask = targetSpeed < 0.1 ? Math.min(1.6 * vRef, targetSpeed + dist / PULL_S) : targetSpeed + Math.min(dist / PULL_S, CATCH_UP * vRef);
    // a stopped target is met with a braking curve, so the body stops on it over its ramp and never overshoots
    if (targetSpeed < 0.1) ask = Math.min(ask, Math.sqrt(2 * down * dist));
    if (capTilesPerS !== undefined) ask = Math.min(ask, capTilesPerS);
    const left = wrap(Math.atan2(dy, dx) - heading);
    const keep = targetSpeed < 0.1 ? 0 : TURN_KEEP;
    ask *= keep + (1 - keep) * Math.max(0, Math.cos(left));
    speed += ask > speed ? Math.min(ask - speed, up * dt) : -Math.min(speed - ask, down * dt);
  } else {
    speed = Math.max(0, speed - down * dt);
  }
  const at: [number, number] = [s.at[0] + Math.cos(heading) * speed * dt, s.at[1] + Math.sin(heading) * speed * dt];
  // never past the target it has met: a body that reaches a stopped target settles on it
  if (targetSpeed < 0.1 && Math.hypot(target[0] - at[0], target[1] - at[1]) < 0.01 && speed < 0.4) {
    return { at: [target[0], target[1]], heading, speed: 0, seen: [target[0], target[1]], targetSpeed };
  }
  // the leash: the hard guarantee
  const ex = at[0] - target[0];
  const ey = at[1] - target[1];
  const e = Math.hypot(ex, ey);
  if (e > LEASH) {
    at[0] = target[0] + (ex * LEASH) / e;
    at[1] = target[1] + (ey * LEASH) / e;
  }
  return { at, heading, speed, seen: [target[0], target[1]], targetSpeed };
}

/** How fast a body shifts between its tile's own point and its place before a tree's trunk, in tiles a second: a slow step under the leaves, well under a walk. */
export const LEAN_PACE = 0.8;

/** One frame of that shift: how far from its tile's point the body is aimed, going from `was` toward `to`. One with no `was` (first shown) is there already. */
export function leanOn(was: readonly [number, number] | undefined, to: readonly [number, number], dtMs: number): [number, number] {
  if (!was) return [to[0], to[1]];
  const [dx, dy] = [to[0] - was[0], to[1] - was[1]];
  const far = Math.hypot(dx, dy);
  const step = (LEAN_PACE * Math.max(0, dtMs)) / 1000;
  return far <= step ? [to[0], to[1]] : [was[0] + (dx * step) / far, was[1] + (dy * step) / far];
}

/**
 * A world coordinate rounded to a whole device pixel at the camera's `zoom` (device px a world px): an animal's place is free at the screen's pixel,
 * never on the art grid (the owner, 15.12: movement is free, the drawing stays in art pixels). Same rule as the figure's (free-place `deviceAt`).
 */
export function atDevice(v: number, zoom: number): number {
  return Math.round(v * zoom) / zoom;
}

/** Whether the drawn body is moving enough to show a walk. */
export function moving(s: Chaser): boolean {
  return s.speed > 0.08;
}

/**
 * The view a heading shows: the axis it points along most, held until the other axis leads by a margin, so a heading near a diagonal does not
 * flick between two sheets. `last` is the view it held.
 */
export function viewDir(heading: number, last?: 'left' | 'right' | 'up' | 'down'): 'left' | 'right' | 'up' | 'down' {
  const x = Math.cos(heading);
  const y = Math.sin(heading);
  const horizontal = Math.abs(x) >= Math.abs(y);
  const margin = 1.15;
  const sideNow = last === 'left' || last === 'right';
  if (last && sideNow && Math.abs(y) < Math.abs(x) * margin) return x < 0 ? 'left' : 'right';
  if (last && !sideNow && Math.abs(x) < Math.abs(y) * margin) return y < 0 ? 'up' : 'down';
  return horizontal ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
}

/** The cards, as the leash left them (ramps cut so the lag stays inside it). Keyed by the kernel's kind. */
export const CARDS: Readonly<Record<string, MotionCard>> = {
  'core/hare': { rampUpMs: 150, rampDownMs: 190, turnDegPerS: 540, radius: 0.3 },
  'core/roe': { rampUpMs: 300, rampDownMs: 350, turnDegPerS: 240, radius: 1.2 },
  'core/sparrow': { rampUpMs: 100, rampDownMs: 100, turnDegPerS: 720, radius: 0.3 },
  'core/crow': { rampUpMs: 200, rampDownMs: 250, turnDegPerS: 360, radius: 0.8 },
  'core/trout': { rampUpMs: 400, rampDownMs: 400, turnDegPerS: 150, radius: 1.0 },
  'core/wolf': { rampUpMs: 300, rampDownMs: 400, turnDegPerS: 200, radius: 1.2 },
};
