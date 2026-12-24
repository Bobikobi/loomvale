import { seeded } from '../flicker';
import { falloff } from './spatial';

export const BIRD_CALLS = ['whistle', 'trill', 'chip', 'coo'] as const;
export type BirdCall = (typeof BIRD_CALLS)[number];
export const SUNRISE = 330; // 05:30 on the classic light table
export const DUSK = 19 * 60;
export const NIGHTFALL = 20 * 60;
export const FROG_RANGE = [0, 10] as const;
export const GROVE_RANGE = [0.5, 6] as const;

export interface NearbyGround {
  distance: number;
  pan: number;
}

export interface NatureFrame {
  seed: number;
  tick: number;
  minute: number;
  sunrise: number;
  cover: number;
  warmMeadow: boolean;
  water: NearbyGround;
  grove: NearbyGround;
}

/** Mean time between calls (seconds) and the share of each call's gain. */
export function birdSchedule(minute: number, sunrise: number, rain: number, sheltered: boolean) {
  if (sheltered || minute < sunrise || minute >= NIGHTFALL) return { gap: Infinity, level: 0 };
  const wet = Math.min(1, Math.max(0, rain));
  const dawn = minute < sunrise + 60;
  const evening = minute >= 17 * 60 + 30;
  const noon = minute >= 11 * 60 && minute < 15 * 60;
  const gap = dawn ? 3.2 : evening ? 6 : noon ? 22 : 12;
  return { gap: gap * (1 + wet * 1.5), level: (dawn ? 1 : 0.8) * (1 - wet * 0.6) };
}

export function pickBird(draw: number, last?: BirdCall): BirdCall {
  const previous = last === undefined ? -1 : BIRD_CALLS.indexOf(last);
  const index = Math.floor(draw * (previous < 0 ? BIRD_CALLS.length : BIRD_CALLS.length - 1));
  return BIRD_CALLS[index + (previous >= 0 && index >= previous ? 1 : 0)]!;
}

export function owlAt(minute: number, sunrise: number): boolean {
  return minute >= NIGHTFALL || minute < sunrise;
}

export function frogLevel(minute: number, distance: number, sheltered: boolean): number {
  const lateNight = 3 * 60;
  if (sheltered || (minute >= lateNight && minute < DUSK)) return 0;
  return falloff(distance, ...FROG_RANGE);
}

export function insectLevel(minute: number, warmMeadow: boolean, rain: number, cover: number, sheltered: boolean): number {
  if (sheltered || !warmMeadow || rain > 0 || cover > 0) return 0;
  // The warmth builds into noon and falls away by 15:00.
  return Math.max(0, 1 - Math.abs(minute - 12.5 * 60) / (2.5 * 60));
}

export function leafLevel(wind: number, distance: number, sheltered: boolean): number {
  return sheltered ? 0 : wind * falloff(distance, ...GROVE_RANGE);
}

/** How charged the air is when it begins to thunder (air.ts `charge`, 0 to 1): inside a storm's own rain, never in a plain one, however hard it falls. The region cards' `storm.from`. */
export const THUNDER_CHARGE = 0.5;
export const NEAR_STRIKE_METRES = 900;
export const STRIKE_DISTANCE = [450, 2_200] as const;
/** How bright a flash is inside a house; how loud its thunder is there is `INDOOR_THUNDER` (beds.ts). */
export const SHELTERED_STORM_LEVEL = 0.25;
export const THUNDER_KINDS = ['crack-roll', 'peals', 'rolling-rumble', 'distant-grumble'] as const;
export type ThunderKind = (typeof THUNDER_KINDS)[number];
const SOUND_METRES_PER_SECOND = 343;
const STRIKE_SLOT_MS = 55_000;
const STRIKE_JITTER_MS = 28_000;

export interface ThunderStrike {
  /** Game ticks in ms for the first stroke and its sound arrival. */
  atMs: number;
  soundAtMs: number;
  seed: number;
  distanceMetres: number;
  pan: number;
}

/** Next strike strictly after `afterMs`. Jitter leaves room for sound travel within the 20–90s gap. */
export function nextThunderStrike(seed: number, charge: number, afterMs: number): ThunderStrike | undefined {
  if (charge < THUNDER_CHARGE) return undefined;
  const slot = Math.max(0, Math.floor(afterMs / STRIKE_SLOT_MS));
  const strikeIn = (index: number): ThunderStrike => {
    const strikeSeed = ((seed ^ 0x8394c715) + Math.imul(index, 0x9e3779b9)) >>> 0;
    const draw = seeded(strikeSeed);
    const atMs = index * STRIKE_SLOT_MS + 20_000 + Math.floor(draw() * STRIKE_JITTER_MS);
    const [near, far] = STRIKE_DISTANCE;
    const distanceMetres = Math.round(near + draw() * (far - near));
    return {
      atMs,
      soundAtMs: atMs + thunderDelayMs(distanceMetres),
      seed: strikeSeed,
      distanceMetres,
      pan: (draw() * 2 - 1) * 0.6,
    };
  };
  const strike = strikeIn(slot);
  return strike.atMs > afterMs ? strike : strikeIn(slot + 1);
}

export function thunderKind(strike: ThunderStrike, previous?: ThunderKind): ThunderKind {
  const near = strike.distanceMetres <= NEAR_STRIKE_METRES;
  const kinds: readonly ThunderKind[] = [
    near ? 'crack-roll' : 'distant-grumble',
    'peals',
    'rolling-rumble',
  ];
  const choices = kinds.filter((kind) => kind !== previous);
  const draw = seeded(strike.seed ^ 0xec6b25ad);
  return choices[Math.floor(draw() * choices.length)]!;
}

export function thunderDelayMs(distanceMetres: number): number {
  return distanceMetres * 1_000 / SOUND_METRES_PER_SECOND;
}
