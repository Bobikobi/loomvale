/** Lighting-table compatibility and the response of sideways-only art to the valley field. */
import { windSample, type WindReader, type WindSample } from './wind-field';

export const WIND_SEASON = 'none';

/** art px (the classic door) and scene px (the painted door) in one tile: the pixels a door's wind speed is counted in */
export const TILE_PX = 64;

/** [x, y, speed (tiles a second), k]: the valley's gust as it was before it was one field: direction (0.97, 0.24) and a front of 180 px a second at 64 px a tile */
export const WIND_NONE: readonly [number, number, number, number] = [0.97, 0.24, 180 / TILE_PX, 1];

export type WindColumn = Record<string, readonly [number, number, number, number] | undefined>;

export interface Wind {
  x: number;
  y: number;
  /** Historic lighting-table speed, tiles per second. */
  speed: number;
  /** Historic lighting-table amplitude. */
  k: number;
}

export const DEFAULT_WIND: Wind = { x: WIND_NONE[0], y: WIND_NONE[1], speed: WIND_NONE[2], k: WIND_NONE[3] };

/** The wind between two rows' columns (a row that names none takes the engine's own), a straight line like every field of the table. */
export function windBetween(a: WindColumn | undefined, b: WindColumn | undefined, t: number, season: string = WIND_SEASON): Wind {
  const pick = (c: WindColumn | undefined): readonly number[] => c?.[season] ?? c?.[WIND_SEASON] ?? WIND_NONE;
  const p = pick(a);
  const q = pick(b);
  const mix = (i: number): number => p[i]! + (q[i]! - p[i]!) * t;
  return { x: mix(0), y: mix(1), speed: mix(2), k: mix(3) };
}

const sample = windSample();

/** Sideways lean, with a small tremble on the head-on part of the wind. */
export function sidewaysLean(sample: WindSample, phase: number): number {
  return sample.x + Math.min(1, Math.abs(sample.y)) * .22 * Math.sin(phase);
}

export function leanSignalAt(x: number, y: number, t: number, wind: WindReader, seed = 0): number {
  return sidewaysLean(wind.at(x, y, sample), t * 3.1 + seed * 2.39996);
}

export function leanSignal(o: { fx: number; fy: number }, t: number, wind: WindReader, seed = 0): number {
  return leanSignalAt(o.fx, o.fy, t, wind, seed);
}

export function leanNow(o: { i: number; fx: number; fy: number }, lean: number, t: number, wind: WindReader): number {
  return Math.max(-lean, Math.min(lean, Math.round(lean * leanSignal(o, t, wind, o.i))));
}

export function leanStep(now: number, goal: number): number {
  return now + Math.max(-1, Math.min(1, goal - now));
}
