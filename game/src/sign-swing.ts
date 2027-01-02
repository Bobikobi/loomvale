/** The hanging board's response to wind and impacts, in seconds and radians. */
import { windSample, type WindReader } from './wind-field';

// OPEN proposals for the owner to judge on a clip.
export const SIGN_SWING = {
  maxAngle: 5 * Math.PI / 180, // proposal: 5° each way
  hitSpeed: 0.6, // radians/s added by a stone: about 4° at the first swing, as a strong gust gives
  maxHitSpeed: 0.7, // radians/s after stacked hits
  driveAngle: 4 * Math.PI / 180, // proposal: 4° per unit of local wind
  period: 1.7, // proposal: 1.7–2.0 s undamped period, by seed
  periodSpread: 0.3,
  damping: 2.4, // proposal: 2.4/s decay rate (envelope halves in 0.29 s)
  lag: 0.04, // proposal: 40–140 ms behind the front, before the spring's lag
  lagSpread: 0.10,
} as const;

const REST_ANGLE = 0.00025;
const REST_SPEED = 0.001;
const MAX_STEP = 1 / 24;
const FRAME_GAP = 0.2;

export interface SignTuning {
  spring: number;
  lag: number;
  peak: number;
  cents: number;
}

export function signTuning(seed: number): SignTuning {
  // Mix the hash again so even IDs that differ only in their last digit spread across the range.
  const mixed = Math.imul(seed ^ (seed >>> 16), 0x9e3779b1) >>> 0;
  const share = mixed / 0x100000000;
  const omega = 2 * Math.PI / (SIGN_SWING.period + SIGN_SWING.periodSpread * share);
  return {
    spring: omega * omega,
    lag: SIGN_SWING.lag + SIGN_SWING.lagSpread * share,
    peak: 0.68 + 0.10 * share,
    cents: -240 + 160 * share,
  };
}

const sample = windSample();

export function signWind(x: number, y: number, wind: WindReader): number {
  return wind.at(x, y, sample).x;
}

/** A frame after a pause keeps its pose and starts a fresh crest history. */
export function signStepSeconds(elapsed: number): number {
  return elapsed > 0 && elapsed <= FRAME_GAP ? Math.min(elapsed, MAX_STEP) : 0;
}

export function signAtRest(angle: number, velocity: number): boolean {
  return Math.abs(angle) <= REST_ANGLE && Math.abs(velocity) <= REST_SPEED;
}

/** One semi-implicit step of a damped pendulum at small angles. */
export function signAngle(angle: number, velocity: number, wind: number, dt: number, tuning: SignTuning): number {
  if (dt === 0) return angle;
  if (wind === 0 && signAtRest(angle, velocity)) return 0;
  const acceleration = tuning.spring * (SIGN_SWING.driveAngle * wind - angle) - 2 * SIGN_SWING.damping * velocity;
  const next = angle + (velocity + acceleration * dt) * dt;
  return Math.max(-SIGN_SWING.maxAngle, Math.min(SIGN_SWING.maxAngle, next));
}

/** The middle sample must be a positive local crest. Return its audible strength, or zero. */
export function creakAtPeak(before: number, peak: number, after: number, tuning: SignTuning): number {
  if (after === 0 || peak < tuning.peak || peak <= before || peak < after) return 0;
  return Math.min(1, peak);
}
