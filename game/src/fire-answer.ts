import type { FireStage } from './fires';
import { toward } from './rain-core';

/** The owner judges the look on a clip. Times are in game milliseconds. */
export const FIRE_ANSWER_LOOK = {
  // Proposal: dry flame height by stage, relative to full, following the current size ladder.
  height: { out: 0, embers: 0.36, low: 0.62, steady: 0.9, full: 1 },
  // Proposal: rain takes up to 38% of the tongue's height and 12% of its width.
  rainHeight: 0.38,
  rainWidth: 0.12,
  // Proposal: a steady flame breathes by this much of its height, at this many hertz, so it is never one picture.
  breath: 0.04,
  breathHz: 0.8,
  // Proposal: a hiss in a heavy rain (fades in over 0.4 to 0.6 of steam), at this gain times the steam.
  rainHiss: 0.25,
  rainHissFrom: 0.4,
  // Proposal (trial 3, 21.12): a full gust leans the flame by up to 0.42 radians (24 degrees): its tip reaches height x sin(0.42), as the flame turned about the top of its logs did (the shorter lever of the split took 0.30 to a tip of about 17 px; 0.42 keeps the 0.30 reach it had about the foot), bent from the logs and not turned.
  flameLean: 0.42,
  // Proposal: the flame bends from its logs (flame-bend.ts): a band's shift grows with its height to this power (1 is a straight lean), the tip reaching height x sin(flameLean).
  bendPower: 1.3,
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
  // Proposal (trial 2): a fed log makes the flame up to 60% taller and 25% wider.
  feedHeight: 0.6,
  feedWidth: 0.25,
  // Proposal: a fed log briefly lifts the opacity of existing smoke by up to 18%.
  feedSmoke: 0.18,
  // Proposal: a fed log briefly lifts the opacity of existing embers by up to 25%.
  feedEmbers: 0.25,
  // Proposal: a fed log raises the strength of an existing soft light image by up to 18%.
  feedLight: 0.18,
  // Proposal (trial 2): a log flares over 150 ms, holds for 600 ms, then settles over 2.2 s.
  feedRiseMs: 150,
  feedHoldMs: 600,
  feedFallMs: 2200,
  // Proposal (cooking, #2009): food put on the fire makes the flame jump once, by this share of a fed log's flare and in its times.
  cookJump: 1,
  // Proposal: food steams as a steady fire does in a full rain; with the rain's own steam on it, never past a full fire's.
  cookSteam: 0.8,
  // Proposal: while food cooks the camp's thin plume is as thick as a tended fire's: a third more opacity (0.45 to 0.6), with that plume's births and cap (air-core.ts).
  cookSmoke: 0.33,
  // Proposal: food that is ready sends up a last puff of this many at once; a lost try sends the same, dark (air-core.ts BURNT).
  cookPuffs: 3,
  // Proposal: rain takes up to 24% of the soft light where it is drawn as its own image.
  rainLight: 0.24,
  // Proposal: ease a full-range change in at least 480 ms, including when the weather jumps.
  easeMs: 480,
} as const;

export interface FireAnswer {
  /** the flame's height and width as shares of the full stage's look, with the weather in them and the feed flare not (see `flare`) */
  flameHeight: number;
  flameWidth: number;
  /** the fed log's envelope, 0 to 1: rises, holds, settles; followed no faster than the rise's steepest slope, and the flame's size takes it as height x (1 + feedHeight x flare) */
  flare: number;
  /** the gain of the hiss of rain, and of food that cooks, 0 to rainHiss */
  hiss: number;
  flameLean: number;
  smokeAmount: number;
  smokeLean: number;
  embers: number;
  steam: number;
  lightStrength: number;
  /** the stage the height was last eased for: a change of stage carries the weather's share across (see `fireAnswer`) */
  stage: FireStage;
}

export const newFireAnswer = (): FireAnswer => ({ stage: 'out', flameHeight: 0, flameWidth: 0, flare: 0, hiss: 0, flameLean: 0, smokeAmount: 0, smokeLean: 0, embers: 0, steam: 0, lightStrength: 0 });

function smooth(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
}

/** A fed log's whole flare: up, held and settled. */
const FLARE_MS = FIRE_ANSWER_LOOK.feedRiseMs + FIRE_ANSWER_LOOK.feedHoldMs + FIRE_ANSWER_LOOK.feedFallMs;
const flareAt = (since: number): number =>
  smooth(since / FIRE_ANSWER_LOOK.feedRiseMs) * (1 - smooth((since - FIRE_ANSWER_LOOK.feedRiseMs - FIRE_ANSWER_LOOK.feedHoldMs) / FIRE_ANSWER_LOOK.feedFallMs));

/** How much a fire steams: the rain on its stage and the food on it together, up to a full fire's in a full rain. */
const steamOf = (stage: FireStage, wet: number, cooking: boolean): number => Math.min(FIRE_ANSWER_LOOK.steam.full, wet * FIRE_ANSWER_LOOK.steam[stage] + (cooking ? FIRE_ANSWER_LOOK.cookSteam : 0));

/** The gain of the rain's hiss on a fire that steams by `steam` (0 to 1): brought in between 0.4 and 0.6 of steam, so a shower never switches it on with a click. */
export const hissOf = (steam: number): number => FIRE_ANSWER_LOOK.rainHiss * steam * smooth((steam - FIRE_ANSWER_LOOK.rainHissFrom) / 0.2);

/** The gain of the one hiss on the camp's fire in `rain` (0 to 1), with food on it or without: the two never add past the rain's own ceiling. */
export const campHiss = (rain: number, cooking: boolean): number => hissOf(steamOf('full', Math.max(0, Math.min(1, rain)), cooking));

/**
 * Ease the previous reading into the next one in caller-owned storage. Wind is signed, rain is 0 to 1, and the caller supplies the times: since a log was fed, and since food last went on
 * the fire (`cooking`: it is on it still). A fire nobody cooks at leaves both out.
 */
export function fireAnswer(out: FireAnswer, stage: FireStage, wind: number, rain: number, sinceFeed: number, elapsed: number, sinceCook = Infinity, cooking = false): void {
  if (stage === 'out') {
    out.flameHeight = out.flameWidth = out.flare = out.hiss = out.flameLean = out.smokeAmount = out.smokeLean = out.embers = out.steam = out.lightStrength = 0;
    out.stage = 'out';
    return;
  }
  const look = FIRE_ANSWER_LOOK;
  // the scene scales the flame by flameHeight over the stage's own height: a fire that burns down a stage keeps the weather's share it had, instead of the old stage's height eased
  // under the new divisor (a steady fire going low would flare 1.45 x and settle back over easeMs)
  if (out.stage !== stage) {
    const from = look.height[out.stage];
    if (from > 0 && look.height[stage] > 0) out.flameHeight *= look.height[stage] / from;
    out.stage = stage;
  }
  const gust = Math.max(-1, Math.min(1, wind));
  const wet = Math.max(0, Math.min(1, rain));
  const fed = flareAt(sinceFeed);
  const flareTo = sinceCook < FLARE_MS ? Math.max(fed, look.cookJump * flareAt(sinceCook)) : fed;
  const step = Math.max(0, elapsed) / look.easeMs;
  const plume = stage !== 'embers';
  // a second log in the flare restarts the envelope: the reading follows it no faster than the rise's steepest slope, so the size never pops
  const flare = (out.flare = toward(out.flare, flareTo, (1.5 * Math.max(0, elapsed)) / look.feedRiseMs));
  out.flameHeight = toward(out.flameHeight, look.height[stage] * (1 - look.rainHeight * wet), step);
  out.flameWidth = toward(out.flameWidth, 1 - look.rainWidth * wet, step);
  out.flameLean = toward(out.flameLean, gust * look.flameLean, 2 * look.flameLean * step);
  out.smokeAmount = toward(out.smokeAmount, plume ? (1 + look.feedSmoke * flare) * (1 - look.rainSmoke * wet) * (cooking ? 1 + look.cookSmoke : 1) : 0, (1 + look.feedSmoke) * step);
  out.smokeLean = toward(out.smokeLean, plume ? gust * look.smokeLean : 0, 2 * look.smokeLean * step);
  out.embers = toward(out.embers, plume ? (1 + look.feedEmbers * flare) * (1 - look.rainEmbers * wet) : 0, (1 + look.feedEmbers) * step);
  out.steam = toward(out.steam, steamOf(stage, wet, cooking), step);
  out.lightStrength = toward(out.lightStrength, (1 + look.feedLight * flare) * (1 - look.rainLight * wet), (1 + look.feedLight) * step);
  out.hiss = hissOf(out.steam);
}
