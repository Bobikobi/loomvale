import { DISTANCES, THUNDER_METRES, carried, sideOf, type DistanceId, type Reach, type SoundRow } from './distance';
import type { Area } from './areas';
import { seeded } from '../flicker';
import { falloff } from './spatial';

/**
 * The birds of the day that are not drawn, each by its row, whose `areas` are where it lives, and the hours it sings in, [from, to) in minutes of the day: a new kind is one line here and one row
 * there. It is silent until it has an approved recording (recorded.ts `VOICES`), and so is an area while none of its kinds has one.
 */
export const BIRDS = {
  songbird: { row: 'songbird', hours: [0, 24 * 60] },
  dove: { row: 'dove', hours: [6 * 60, 20 * 60] },
  woodpecker: { row: 'woodpecker', hours: [7 * 60, 17 * 60] },
} as const satisfies Record<string, { row: DistanceId; hours: readonly [number, number] }>;
export type Bird = keyof typeof BIRDS;
/** Whether what sounds by this row lives in the area. */
export const livesIn = (id: DistanceId, area: Area | undefined): boolean => {
  const { areas }: SoundRow = DISTANCES[id];
  return area !== undefined && (areas === undefined || areas.includes(area));
};
export const SUNRISE = 330; // 05:30 on the classic light table
export const DUSK = 19 * 60;
export const NIGHTFALL = 20 * 60;
export const GROVE_RANGE = [0.5, 6] as const;
/** Tiles to the water inside which a step of the player silences the frogs. */
export const FROG_SHY = 4;
/** How long after her last step there the frogs dare again, in ms: she stood still, or she went away. */
export const STILL_MS = 3_000;
/** Tiles to a wolf that is out, inside which the frogs, the crickets and the owl are silent; its eyes show from farther. */
export const WOLF_NEAR = 6;
/** How long the night stays silent after the wolf was last that near, in ms. */
export const WOLF_GONE_MS = 4_000;
/** The night's voices fall silent in about 1 s and come back in about 2.5 s (three time constants each). */
export const HUSH_FADE = 0.35;
export const RETURN_FADE = 0.8;
/** A smaller move than this between two looks, in tiles, is no step. */
const STEP = 0.05;

export interface NearbyGround {
  distance: number;
  pan: number;
}

/** A tile that a sound comes from, by its corner. */
export interface Spot {
  x: number;
  y: number;
  /** the area it stands in, for a tree: which birds live there */
  area?: Area;
}

export interface NatureFrame {
  seed: number;
  tick: number;
  minute: number;
  sunrise: number;
  cover: number;
  /** the nearest meadow that is not a cold land's: its insects by day, its crickets by night */
  meadow: NearbyGround;
  water: NearbyGround;
  grove: NearbyGround;
  /** the trees that stand on the map: a bird that is not drawn calls from one of them. The same list every time; it is read when a call is due and never else. */
  trees: readonly Spot[];
  /** where the player stands, in tiles */
  at: readonly [number, number];
  /** tiles to the nearest wolf that is out, Infinity with none */
  hunter: number;
}

/**
 * What the night's voices fall silent for: a step beside the water hushes the frogs until she stands still or is gone,
 * and a wolf near hushes everything that calls at night. Sound only: the wolf's eyes are its visible twin (G27).
 */
export class NightHush {
  private at: readonly [number, number] | undefined;
  private frogsUntil = -Infinity;
  private wolfUntil = -Infinity;

  /** Forgets what it saw: after a loaded save or a jump of the clock she has taken no step yet. */
  reset(): void {
    this.at = undefined;
    this.frogsUntil = -Infinity;
    this.wolfUntil = -Infinity;
  }

  look(frame: NatureFrame): { frogs: boolean; wolf: boolean } {
    const { at, tick } = frame;
    const stepped = this.at !== undefined && Math.hypot(at[0] - this.at[0], at[1] - this.at[1]) > STEP;
    this.at = at;
    if (stepped && frame.water.distance < FROG_SHY) this.frogsUntil = tick + STILL_MS;
    if (frame.hunter < WOLF_NEAR) this.wolfUntil = tick + WOLF_GONE_MS;
    return { frogs: tick < this.frogsUntil, wolf: tick < this.wolfUntil };
  }
}

/** How the birds in the trees sing at this hour: the share of them that do (singers.ts), the least and the most seconds between two calls of one bird, and the level of a call. All start values. */
export function birdSchedule(minute: number, sunrise: number, rain: number, sheltered: boolean): { share: number; gap: readonly [number, number]; level: number } {
  if (sheltered || minute < sunrise || minute >= NIGHTFALL) return { share: 0, gap: [Infinity, Infinity], level: 0 };
  const wet = Math.min(1, Math.max(0, rain));
  const dawn = minute < sunrise + 60;
  const evening = minute >= 17 * 60 + 30;
  const noon = minute >= 11 * 60 && minute < 15 * 60;
  const [share, mean] = dawn ? [0.6, 9] : evening ? [0.4, 11] : noon ? [0.15, 16] : [0.25, 12];
  const gap = mean * (1 + wet * 1.5);
  return { share, gap: [gap * 0.65, gap * 1.35], level: (dawn ? 1 : 0.8) * (1 - wet * 0.6) };
}
/** The owls at night, in the same words. */
export const OWL_CALLS = { share: 0.5, gap: [20, 45], level: 0.55 } as const;

/** Where a call comes from: its place, how far that is and how much of it to the right, in tiles. */
export interface Placed {
  tiles: number;
  dx: number;
  at: readonly [number, number];
}

/**
 * The one of `spots` a call comes from, by one draw: some near and some far, each distance as often as any other (there are more trees the farther one looks, so a far one counts for less),
 * and none past where the call is gone. Undefined with no tree in reach: then there is no call.
 */
export function pickSpot(spots: readonly Spot[], at: readonly [number, number], row: Reach, draw: number): Placed | undefined {
  const reach: (Placed & { weight: number })[] = [];
  let all = 0;
  for (const { x, y } of spots) {
    const dx = x + 0.5 - at[0];
    const tiles = Math.hypot(dx, y + 0.5 - at[1]);
    if (tiles >= row.gone) continue;
    const weight = 1 / Math.max(1, tiles);
    all += weight;
    reach.push({ tiles, dx, at: [x + 0.5, y + 0.5], weight });
  }
  let left = draw * all;
  for (const spot of reach) if ((left -= spot.weight) < 0) return { tiles: spot.tiles, dx: spot.dx, at: spot.at };
  const last = reach.at(-1);
  return last && { tiles: last.tiles, dx: last.dx, at: last.at };
}

/** How a call from there is heard: its level, its side and its highs. */
export function heardFrom(row: Reach, { tiles, dx }: { tiles: number; dx: number }): { level: number; pan: number; highs?: number } {
  return { ...carried(row, tiles), pan: sideOf(dx, tiles, row.whole) };
}

export function owlAt(minute: number, sunrise: number): boolean {
  return minute >= NIGHTFALL || minute < sunrise;
}

export function frogLevel(minute: number, distance: number, sheltered: boolean): number {
  const lateNight = 3 * 60;
  if (sheltered || (minute >= lateNight && minute < DUSK)) return 0;
  return carried(DISTANCES.frogs, distance).level;
}

/** `distance`: tiles to the nearest warm meadow, so the hum fades as she walks out of the grass. */
export function insectLevel(minute: number, distance: number, rain: number, cover: number, sheltered: boolean): number {
  if (sheltered || rain > 0 || cover > 0) return 0;
  // The warmth builds into noon and falls away by 15:00.
  return Math.max(0, 1 - Math.abs(minute - 12.5 * 60) / (2.5 * 60)) * carried(DISTANCES.insects, distance).level;
}

export function leafLevel(wind: number, distance: number, sheltered: boolean): number {
  return sheltered ? 0 : wind * falloff(distance, ...GROVE_RANGE);
}

/** How charged the air is when it begins to thunder (air.ts `charge`, 0 to 1): inside a storm's own rain, never in a plain one, however hard it falls. The region cards' `storm.from`. */
export const THUNDER_CHARGE = 0.5;
export const STRIKE_DISTANCE = THUNDER_METRES;
/** One strike in so many falls right on her, up to so many metres away. Its light and its sound come nearly together, so it is led up to: a faint flicker and the crackle, this long before the blow, ms. */
export const NEAREST = { oneIn: 14, metres: 150, leadMs: 1_300 } as const;
/** How bright a flash is inside a house; how loud its thunder is there is `INDOOR_THUNDER` (beds.ts). */
export const SHELTERED_STORM_LEVEL = 0.25;
const SOUND_METRES_PER_SECOND = 343;
const STRIKE_SLOT_MS = 55_000;
const STRIKE_JITTER_MS = 28_000;

export interface ThunderStrike {
  /** Game ticks in ms for the first stroke and its sound arrival. */
  atMs: number;
  soundAtMs: number;
  seed: number;
  distanceMetres: number;
  /** From the first faint flicker to the bright stroke, ms: 0 but for the nearest. */
  leadMs: number;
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
    const where = draw() * NEAREST.oneIn;
    const nearest = where < 1;
    const distanceMetres = Math.round(nearest ? near + where * (NEAREST.metres - near) : NEAREST.metres + 1 + (where - 1) / (NEAREST.oneIn - 1) * (far - NEAREST.metres - 1));
    const leadMs = nearest ? NEAREST.leadMs : 0;
    return {
      atMs,
      soundAtMs: atMs + leadMs + thunderDelayMs(distanceMetres),
      seed: strikeSeed,
      distanceMetres,
      leadMs,
      pan: (draw() * 2 - 1) * 0.6,
    };
  };
  const strike = strikeIn(slot);
  return strike.atMs > afterMs ? strike : strikeIn(slot + 1);
}

export function thunderDelayMs(distanceMetres: number): number {
  return distanceMetres * 1_000 / SOUND_METRES_PER_SECOND;
}
