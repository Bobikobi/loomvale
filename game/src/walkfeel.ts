/**
 * The feel of the walk on a phone (public #641, the owner's word of 27.11: "do the walk feel by the standards of similar
 * games"). The client selects a gait and follows its kernel pace.
 *
 *  1. The stick selects slow walk, normal pace or run by tilt. The old setting keeps the 400 ms hold.
 *  2. The speed ramps: a short rise to the pace the thumb asks for, and a stop that eases out over `RAMP_DOWN_MS`, from a run over `RUN_DOWN_MS` (the owner's rule of 08.12: no snap stops).
 *  3. A wall slides the body along it (Walker.frame already does: the x and y of each piece are resolved apart); a head-on push
 *     stops it. Nothing to build for that; game/test/walkfeel.test.ts pins it.
 *
 * `?walk=old` keeps today's rule (the 400 ms hold, no ramp) so both can be felt. Pure: no page, no Phaser.
 */
import type { Gait } from '@game/kernel';

export type WalkMode = 'standard' | 'old';

/** `?walk=old` asks for the walk as it was before #641; anything else is the standard. */
export function walkMode(query: string): WalkMode {
  return new URLSearchParams(query).get('walk') === 'old' ? 'old' : 'standard';
}

/**
 * How she goes with nothing asked but a direction (the owner, 25.12: the walk is what she does by herself). `calm`: the slow walk, and Shift or the stick pushed fully is the normal pace.
 * `brisk`: the normal pace, and Shift or the stick pushed fully is the run. A setting, and `?pace=calm|brisk` for one page.
 */
export type WalkPace = 'calm' | 'brisk';
export const WALK_PACES: readonly WalkPace[] = ['calm', 'brisk'];

/** The pace of a page: the one its address names, else the player's setting. */
export function walkPaceOf(query: string, chosen: WalkPace): WalkPace {
  const named = new URLSearchParams(query).get('pace');
  return WALK_PACES.find((p) => p === named) ?? chosen;
}

/**
 * The stick's length (0 to 1, `stickFrom`) at which the walk becomes a run, and the length it drops back to a walk at: a
 * little lower, so a thumb resting on the boundary does not chatter between the two. On the phone's ring of 101 px (0.26 of
 * a 390 px screen) the stick reads from 12 px to 40 px of push: a run from 35 px up, a walk back below 32 px.
 */
export const RUN_ENTER = 0.8;
export const RUN_LEAVE = 0.7;
/** Below this tilt, the push scales the slow walk up to its full pace. */
export const WALK_ENTER = 0.4;

/**
 * Milliseconds the body takes to rise from rest to the walk pace (a run takes twice that), and to fall from the speed it has to rest, at
 * the walk pace and under it: 120 ms, inside the brief's 100-150 ms (a stop was 25 ms; the owner's rule of 08.12 is that a body stops over a moment, not at once).
 */
export const RAMP_UP_MS = 100;
export const RAMP_DOWN_MS = 120;
/**
 * The same fall when a run is let go of: it is at rest 100 ms after the release, six frames at 60 a second (three at 30), where 120 ms
 * took eight (133 ms). A little under 100, so that the sixth frame ends it and rounding never asks for a seventh.
 */
export const RUN_DOWN_MS = 96;

/** What the hands ask of one frame: a unit direction (or none), the share of the gait's pace, and the gait. */
export interface Ask {
  /** the unit direction pushed; [0, 0] while nothing is */
  dir: readonly [number, number];
  /** the share of the gait's own pace asked for, 0 to 1 */
  share: number;
  gait: Gait;
}

/**
 * The gait and the share of its pace for a stick `length` pushed (0 to 1), `running` being whether the last frame ran (the
 * hysteresis). Sneak scales with the push, Shift asks for a full run, and the first band scales up to a full slow walk.
 * `fast` is what the full push and Shift give: the run, or in the calm way (`WalkPace`) a gentler gait, and then the slow walk fills the whole band under it.
 */
export function stickGait(length: number, running: boolean, sneaking: boolean, shift = false, fast: Gait = 'run', calm = false): { gait: Gait; share: number } {
  const l = Math.max(0, Math.min(1, length));
  if (sneaking) return { gait: 'sneak', share: l };
  if (shift) return { gait: fast, share: 1 };
  if (running ? l >= RUN_LEAVE : l >= RUN_ENTER) return { gait: fast, share: 1 };
  if (calm) return { gait: 'slow_walk', share: Math.min(1, l / WALK_ENTER) };
  if (l < WALK_ENTER) return { gait: 'slow_walk', share: l / WALK_ENTER };
  return { gait: 'walk', share: 1 };
}

/**
 * The body's speed on its way to what the hands ask: it rises to the target in `RAMP_UP_MS` of the walk pace and falls in
 * `RAMP_DOWN_MS` of it (`RUN_DOWN_MS` from a run), in px a second. The direction is the last one pushed, so a body that is letting go keeps its way
 * for the frame or two the fall takes.
 */
export class SpeedRamp {
  /** px a second */
  speed = 0;
  /** the last direction pushed */
  dir: [number, number] = [0, 0];
  /** px a second lost each second of the fall under way: the speed the fall began at over `fallMs`; 0 when the body is not falling */
  private fall = 0;
  /** how long the fall under way takes from its first speed to rest: `RUN_DOWN_MS` when a run was let go of, else `RAMP_DOWN_MS` */
  fallMs = RAMP_DOWN_MS;
  /** the gait the body was in on the last frame it was pushed (`reportedGait`), while it still moves */
  private was: Gait | undefined;

  /** The gait a pushed frame was walked in, for the frames after the hands let go. */
  walked(gait: Gait): void {
    this.was = gait;
  }

  /**
   * The gait of this frame's step, asked for before `step`: what the hands ask while they push; after a release, the slow walk or the sneak the body was in, as long
   * as it still carries speed. With nothing pushed the hands name a walk, so a sneak that ended was drawn, and heard by what listens, as a walk for its last
   * frames. A walk and a run end as before: a run comes down through the walk.
   */
  gaitFor(dir: readonly [number, number], asked: Gait): Gait {
    if (dir[0] !== 0 || dir[1] !== 0 || this.speed === 0) return asked;
    return this.was === 'slow_walk' || this.was === 'sneak' ? this.was : asked;
  }

  /** One frame of `ms`. `dir` is the unit direction pushed ([0, 0] when none), `target` px a second, `unit` the walk pace in px a second. Returns the speed to walk at. */
  step(dir: readonly [number, number], target: number, ms: number, unit: number): number {
    if (dir[0] !== 0 || dir[1] !== 0) this.dir = [dir[0], dir[1]];
    if (target > this.speed) {
      this.fall = 0;
      this.speed = Math.min(target, this.speed + (unit / RAMP_UP_MS) * ms);
    } else if (target < this.speed) {
      // the same time from any pace, but a little less for a run let go of; a run that comes down to a gentler gait falls as before
      if (this.fall === 0) {
        this.fallMs = target === 0 && this.speed > unit * 1.001 ? RUN_DOWN_MS : RAMP_DOWN_MS;
        this.fall = this.speed / this.fallMs;
      }
      this.speed = Math.max(target, this.speed - this.fall * ms);
    } else this.fall = 0; // a pace held ends the fall that led to it: the next stop is timed from this pace, not from the run before it
    if (this.speed === 0) {
      this.dir = [0, 0];
      this.fall = 0;
      this.was = undefined;
    }
    return this.speed;
  }

  /** The body stops at once (a window opens, the player is put elsewhere). */
  reset(): void {
    this.speed = 0;
    this.dir = [0, 0];
    this.fall = 0;
    this.was = undefined;
  }
}

/**
 * During deceleration, report the gait that still covers the speed of the step.
 */
export function reportedGait(asked: Gait, speed: number, unit: number, slow: number, sneak: number): Gait {
  if (speed > unit * 1.001) return 'run';
  if (asked === 'sneak' && speed > sneak * 1.001) return speed > slow * 1.001 ? 'walk' : 'slow_walk';
  if (asked === 'slow_walk' && speed > slow * 1.001) return 'walk';
  return asked;
}
