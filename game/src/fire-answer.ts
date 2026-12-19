import type { FireStage } from './fires';
import { toward } from './rain-core';

/** The owner judges the look on a clip. Times are in game milliseconds. */
export const FIRE_ANSWER_LOOK = {
  // Proposal: dry flame height by stage, relative to full, following the current size ladder.
  height: { out: 0, embers: 0.36, low: 0.62, steady: 0.9, full: 1 },
  // Proposal: rain takes up to 38% of the tongue's height.
  rainHeight: 0.38,
  // Proposal: a gust leans the tongue by up to 0.16 radians.
  flameLean: 0.16,
  // Proposal: a gust gives new smoke up to 7 world px/s of sideways drift.
  smokeLean: 7,
  // Proposal: a full rain turns the hot plume to steam. Cooler stages give less steam.
  steam: { out: 0, embers: 0, low: 0.55, steady: 0.8, full: 1 },
  // Proposal: steam rises up to 75% faster.
  steamRise: 0.75,
  // Proposal: steam narrows an existing smooth puff by up to 30%.
  steamWidth: 0.3,
  // Proposal: rain takes up to a third of the plume's opacity.
  rainSmoke: 0.33,
  // Proposal: rain takes up to 65% of the embers' opacity.
  rainEmbers: 0.65,
  // Proposal: a fed log raises the tongue up to 34%.
  feedHeight: 0.34,
  // Proposal: a fed log briefly lifts the opacity of existing smoke by up to 18%.
  feedSmoke: 0.18,
  // Proposal: a fed log briefly lifts the opacity of existing embers by up to 25%.
  feedEmbers: 0.25,
  // Proposal: a fed log raises the strength of an existing soft light image by up to 18%.
  feedLight: 0.18,
  // Proposal: a log flares over 200 ms.
  feedRiseMs: 200,
  // Proposal: a flare settles over the next 950 ms.
  feedFallMs: 950,
  // Proposal: rain takes up to 24% of the soft light where it is drawn as its own image.
  rainLight: 0.24,
  // Proposal: ease a full-range change in at least 480 ms, including when the weather jumps.
  easeMs: 480,
} as const;

export interface FireAnswer {
  flameHeight: number;
  flameLean: number;
  smokeAmount: number;
  smokeLean: number;
  embers: number;
  steam: number;
  lightStrength: number;
}

export const newFireAnswer = (): FireAnswer => ({ flameHeight: 0, flameLean: 0, smokeAmount: 0, smokeLean: 0, embers: 0, steam: 0, lightStrength: 0 });

function smooth(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
}

/** Ease the previous reading into the next one in caller-owned storage. Wind is signed, rain is 0 to 1, and the caller supplies both times. */
export function fireAnswer(out: FireAnswer, stage: FireStage, wind: number, rain: number, sinceFeed: number, elapsed: number): void {
  if (stage === 'out') {
    out.flameHeight = out.flameLean = out.smokeAmount = out.smokeLean = out.embers = out.steam = out.lightStrength = 0;
    return;
  }
  const look = FIRE_ANSWER_LOOK;
  const gust = Math.max(-1, Math.min(1, wind));
  const wet = Math.max(0, Math.min(1, rain));
  const flare = smooth(sinceFeed / look.feedRiseMs) * (1 - smooth((sinceFeed - look.feedRiseMs) / look.feedFallMs));
  const step = Math.max(0, elapsed) / look.easeMs;
  const plume = stage !== 'embers';
  out.flameHeight = toward(out.flameHeight, look.height[stage] * (1 + look.feedHeight * flare) * (1 - look.rainHeight * wet), (1 + look.feedHeight) * step);
  out.flameLean = toward(out.flameLean, gust * look.flameLean, 2 * look.flameLean * step);
  out.smokeAmount = toward(out.smokeAmount, plume ? (1 + look.feedSmoke * flare) * (1 - look.rainSmoke * wet) : 0, (1 + look.feedSmoke) * step);
  out.smokeLean = toward(out.smokeLean, plume ? gust * look.smokeLean : 0, 2 * look.smokeLean * step);
  out.embers = toward(out.embers, plume ? (1 + look.feedEmbers * flare) * (1 - look.rainEmbers * wet) : 0, (1 + look.feedEmbers) * step);
  out.steam = toward(out.steam, wet * look.steam[stage], step);
  out.lightStrength = toward(out.lightStrength, (1 + look.feedLight * flare) * (1 - look.rainLight * wet), (1 + look.feedLight) * step);
}
