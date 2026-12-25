/**
 * The light of a dark storm by day (record: card one-air-b-1224): the land darker and cooler with most of its colour kept. It has no layer and no pass of its own. The storm takes its share out
 * of the ambient and the sun, so a lamp's pool rises over it as over the evening's, and the paler colour is the hour's own grade with less saturation.
 *
 * The numbers were fitted to the approved picture through the grade's own curve, over the colours of the wood's and the town's rain at 15:30: 2 of 255 away at 15:30, 1.4 at noon.
 */
import type { GradeRow } from './grade-shader';
import { gloomShare } from './air';

type Rgb = [number, number, number];

const left = (whole: number, k: number): number => 1 + (whole - 1) * k;

export const STORM_LIGHT = {
  /** what the darkest storm leaves of the light, per channel */
  light: [0.665, 0.713, 0.8],
  /** what it leaves of the grade's saturation */
  sat: 0.69,
} as const;

/**
 * The lit windows of a storm by day. The rain's day wash (rain.ts washRgb) lies over them and the day's grade turns yellow toward green, both made for a land the sun lights; at night
 * neither is there. So a storm's glass is painted redder and brighter, to come out of the two as the night's lit glass does, a tenth darker (the picture picked on card one-air-b-1224).
 * Worked out through both at 15:30, the glass's middle is 204, 180, 98; the picked picture has 212, 184, 104.
 */
export const STORM_PANE = {
  glass: [
    [190, 126, 34],
    [250, 160, 44],
    [255, 180, 50],
  ],
  bar: [130, 65, 5],
  spill: [235, 140, 45],
} as const;

/** A street lamp's glass in a storm by day, painted for the same way through the wash and the grade: worked out at 15:30, its palest glass is 208, 173, 99 where the picked picture has 205, 172, 105. */
export const STORM_LAMP = { glass: [255, 150, 48], heart: [255, 235, 135] } as const;

/** The storm as the light by day sees it: the air's gloom less the night, which has its own dark and its own hours. In twentieths, so the light is laid again a few times as a storm comes and not each beat. */
export const dayGloom = (gloom: number, night: number): number => Math.round(gloom * (1 - night) * 20) / 20;

/** The share the lamps and the lit windows burn with for a storm by day, beside their own hours (light.ts poolAt `storm`). */
export const stormShare = (gloom: number, night: number): number => gloomShare(dayGloom(gloom, night));

/** The hour's light in a storm of `k` (dayGloom): its ambient and its sun, nothing else of the row. The same row at 0. */
export function stormLit<L extends { amb: readonly number[]; sun: readonly number[] }>(l: L, k: number): L {
  if (k <= 0) return l;
  const by = (v: readonly number[]): number[] => v.map((x, c) => x * left(STORM_LIGHT.light[c]!, k));
  return { ...l, amb: by(l.amb), sun: by(l.sun) };
}

/** The valley's mist in a storm of `k`: its lit side and its shade lose the share the land under them does, before the hour's grade as the land's light is. The same tones at 0. */
export function stormMist(tones: { light: Rgb; shade: Rgb }, k: number): { light: Rgb; shade: Rgb } {
  if (k <= 0) return tones;
  const by = (v: Rgb): Rgb => [0, 1, 2].map((c) => v[c]! * left(STORM_LIGHT.light[c]!, k)) as Rgb;
  return { light: by(tones.light), shade: by(tones.shade) };
}

/**
 * The most a street lamp or a lit window may light the ground to in a storm by day (light.ts poolGain `top`): the noon light, or the same hour's light without the storm where that is brighter.
 * The afternoon's dry ground (1.24 on red at 15:30) is brighter than noon's (0.92), so noon alone would leave a storm's lamp almost no light to give.
 */
export const stormTop = (noon: readonly number[], dry: readonly number[]): [number, number, number] => [0, 1, 2].map((c) => Math.max(noon[c]!, dry[c]!)) as [number, number, number];

/** The hour's grade in a storm of `k`: less saturation, on the skin the grade leaves alone (FIGURE_KEEP) too. The same row at 0. */
export const stormGrade = (row: GradeRow, k: number): GradeRow => (k <= 0 ? row : { ...row, sat: row.sat * left(STORM_LIGHT.sat, k), pale: 1 - left(STORM_LIGHT.sat, k) });
