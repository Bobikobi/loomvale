/**
 * The light of a dark storm by day (record: card one-air-b-1224): the land darker and cooler with most of its colour kept. It has no layer and no pass of its own. The storm takes its share out
 * of the ambient and the sun, so a lamp's pool rises over it as over the evening's, and the paler colour is the hour's own grade with less saturation.
 *
 * The numbers were fitted to the approved picture through the grade's own curve, over the colours of the wood's and the town's rain at 15:30: 2 of 255 away at 15:30, 1.4 at noon.
 */
import type { GradeRow } from './grade-shader';
import { gloomShare } from './air';

export const STORM_LIGHT = {
  /** what the darkest storm leaves of the light, per channel */
  light: [0.665, 0.713, 0.8],
  /** what it leaves of the grade's saturation */
  sat: 0.69,
} as const;

/** The storm as the light by day sees it: the air's gloom less the night, which has its own dark and its own hours. In twentieths, so the light is laid again a few times as a storm comes and not each beat. */
export const dayGloom = (gloom: number, night: number): number => Math.round(gloom * (1 - night) * 20) / 20;

/** The share the lamps and the lit windows burn with for a storm by day, beside their own hours (light.ts poolAt `storm`). */
export const stormShare = (gloom: number, night: number): number => gloomShare(dayGloom(gloom, night));

const left = (whole: number, k: number): number => 1 + (whole - 1) * k;

/** The hour's light in a storm of `k` (dayGloom): its ambient and its sun, nothing else of the row. The same row at 0. */
export function stormLit<L extends { amb: readonly number[]; sun: readonly number[] }>(l: L, k: number): L {
  if (k <= 0) return l;
  const by = (v: readonly number[]): number[] => v.map((x, c) => x * left(STORM_LIGHT.light[c]!, k));
  return { ...l, amb: by(l.amb), sun: by(l.sun) };
}

/**
 * The most a street lamp or a lit window may light the ground to in a storm by day (light.ts poolGain `top`): the noon light, or the same hour's light without the storm where that is brighter.
 * The afternoon's dry ground (1.24 on red at 15:30) is brighter than noon's (0.92), so noon alone would leave a storm's lamp almost no light to give.
 */
export const stormTop = (noon: readonly number[], dry: readonly number[]): [number, number, number] => [0, 1, 2].map((c) => Math.max(noon[c]!, dry[c]!)) as [number, number, number];

/** The hour's grade in a storm of `k`. The same row at 0. */
export const stormGrade = (row: GradeRow, k: number): GradeRow => (k <= 0 ? row : { ...row, sat: row.sat * left(STORM_LIGHT.sat, k) });
