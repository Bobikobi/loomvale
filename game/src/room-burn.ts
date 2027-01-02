import { fireNoise } from './flame-outline';
import { fireStrength } from './fire-strength';

/**
 * How a room's flames burn at a time: one set of numbers a flame, read in the same frame by the flame that is drawn, the light it casts, the shades that light throws and the air it stands in
 * (room-lit.ts). Everything comes from the flame's state (its wood, the hour, the draught of a door) and from the clock, so nothing is a loop and nothing is kept between two frames.
 */
export interface Burn {
  /** how much light it gives, 0 to 1: 1 is the room's full night light, and a flame only dips below it */
  light: number;
  /** how tall it stands beside its full height, about 0.4 to 1.15 */
  tall: number;
  /** how far its tip lies to a side, -1 (left) to 1 */
  lean: number;
  /** how large the fire is by its wood alone, 0 to 1, with no flutter in it */
  level: number;
}
export const burning = (): Burn => ({ light: 1, tall: 1, lean: 0, level: 1 });

const ease = (t: number): number => t * t * (3 - 2 * t);
const held = (t: number): number => Math.min(1, Math.max(0, t));

/** A line that wanders between 0 and 1, `x` in its own turns: smooth, and never the same twice. */
export function wander(seed: number, x: number): number {
  const i = Math.floor(x);
  const a = fireNoise(seed, i);
  return a + (fireNoise(seed, i + 1) - a) * ease(x - i);
}

/** The clock's rows of a fire: the minute of the day and the logs that lie in it then. */
export type Wood = readonly (readonly [minute: number, logs: number])[];
const DAY = 24 * 60;

/** The logs in a fire at a minute: from row to row, and over midnight back to the first. */
export function woodAt(rows: Wood, minute: number): number {
  const last = rows.length - 1;
  for (let i = 0; i <= last; i++) {
    const [to, logs] = rows[i]!;
    if (minute >= to && i < last && minute >= rows[i + 1]![0]) continue;
    const before = minute < to;
    const [m0, a] = before ? rows[last]! : rows[i]!;
    const [m1, b] = before ? [to, logs] : rows[(i + 1) % rows.length]!;
    const span = (m1 - m0 + DAY) % DAY || DAY;
    return a + (b - a) * (((minute - m0 + DAY) % DAY) / span);
  }
  return 1;
}

/** An opened door's air: it reaches a flame `far` units from the door after a moment, pushes it once, and the flame swings back. Seconds since the door; 0 to 1 and back. */
const AIR_PACE = 42;
export function draughtAt(since: number, far: number): number {
  const t = since - 0.15 - far / AIR_PACE;
  return t <= 0 ? 0 : Math.min(1, t / 0.18) * Math.exp(-Math.max(0, t - 0.18) * 1.5);
}

/** The open fire's paces, turns a second: its slow breathing, the puffs a bed of this size gives, and the licks of its tongues. */
const HEARTH = { breath: 0.42, puff: 1.9, lick: 4.3 } as const;

/** An open fire. `logs`: the wood in it. `gust`: an opened door's air (draughtAt), `way` the side it blows to. Without motion it stands as it is at rest. */
export function hearthAt(out: Burn, ms: number, logs: number, motion: boolean, gust = 0, way = 0): Burn {
  const t = ms / 1000;
  const level = held(fireStrength(logs));
  // the breathing's own pace wanders too, so no two breaths are as long
  const breath = motion ? wander(311, t * HEARTH.breath + 1.3 * wander(313, t * 0.11)) : 0.75;
  const puff = motion ? wander(317, t * HEARTH.puff) : 0.5;
  const lick = motion ? wander(331, t * HEARTH.lick) : 0.5;
  // 1 as the flame is fullest
  const open = held(0.62 * breath + 0.28 * puff + 0.1 * lick) * (1 - 0.45 * gust);
  out.level = level;
  out.tall = level ** 0.6 * (0.5 + 0.66 * open);
  out.light = level * (0.6 + 0.4 * ease(held(open * 1.25 - 0.08)));
  out.lean = motion ? held(0.5 + 0.55 * (wander(337, t * 0.7) - 0.5) + 0.25 * (wander(347, t * 2.3) - 0.5) + 0.5 * way * gust) * 2 - 1 : 0;
  return out;
}

/** A candle's own stirrings of the air: a turn of this long, ms, has one or none; how fast it then trembles, turns a second, and how soon that dies out. Paces and the dying out are a real candle's. */
const STIR = { every: 3_700, none: 0.32, pace: 4.6, over: 1, fade: 1.35 } as const;

/** Candle `i`: still for a while, its height alive in small; then a breath of air dips it, and it trembles back. No two of them have a beat in common. */
export function candleAt(out: Burn, i: number, ms: number, motion: boolean, gust = 0, way = 0): Burn {
  out.level = 1;
  if (!motion) {
    out.tall = out.light = 1;
    out.lean = 0;
    return out;
  }
  const seed = 971 + 97 * i;
  const t = ms / 1000;
  const slow = wander(seed, t * (0.55 + 0.13 * (i % 3)) + 17 * i);
  const fine = wander(seed + 1, t * 4.6);
  let [dip, sway] = [0, 0];
  const clock = ms / STIR.every + fireNoise(seed, 7);
  const turn = Math.floor(clock);
  // the last turn's tremble may still be dying out
  for (let n = turn - 1; n <= turn; n++) {
    const roll = fireNoise(seed + 2, n);
    if (roll < STIR.none) continue;
    const u = ((clock - n) * STIR.every) / 1000 - 0.5 - 2.2 * fireNoise(seed + 3, n);
    if (u <= 0) continue;
    const big = 0.14 + 0.3 * ((roll - STIR.none) / (1 - STIR.none)) ** 1.6;
    const gone = Math.exp(-u * STIR.fade) * big * Math.min(1, u / 0.07);
    const beat = 2 * Math.PI * (STIR.pace + STIR.over * fireNoise(seed + 4, n)) * u;
    dip += gone * (0.55 + 0.45 * Math.cos(beat));
    sway += gone * (fireNoise(seed + 5, n) < 0.5 ? -1 : 1) * (0.8 + Math.cos(beat * 0.5)) * 1.6;
  }
  dip += 0.5 * gust * (0.7 + 0.3 * Math.cos(t * 30));
  out.tall = 1.14 - 0.14 * slow - 0.22 * fine - 0.95 * dip;
  out.light = held(1 - 0.05 * slow - 0.075 * fine - 0.9 * dip);
  out.lean = Math.max(-1, Math.min(1, 0.55 * (wander(seed + 6, t * 0.8) - 0.5) + 0.6 * (wander(seed + 7, t * 3.3) - 0.5) + sway + 1.1 * way * gust));
  return out;
}
