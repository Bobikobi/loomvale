import { coolingSmoke, SMOKE_DRY_MS, SMOKE_RAIN_MS } from './fire-smoke';
import { FIRE_LIGHT } from './fire-strength';
import { toward } from './rain-core';

/** The owner judges the look on a clip. Times are in game milliseconds. */
export const FIRE_ANSWER_LOOK = {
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
  // Past the valley's gust the wind lays the flame further over: at a storm (2.5) this much more, about 40 degrees in all.
  stormLean: 0.28,
  stormWind: 2.5,
  // Proposal: the flame bends from its logs (flame-bend.ts): a band's shift grows with its height to this power (1 is a straight lean), the tip reaching height x sin(flameLean).
  bendPower: 1.3,
  // Proposal: a gust gives new smoke up to 7 world px/s of sideways drift.
  smokeLean: 7,
  // Proposal: a full rain turns the hot plume to steam. A cooler fire gives less: none under the first level, all of it over the second.
  steam: [0.36, 1],
  // Proposal: steam rises up to 75% faster.
  steamRise: 0.75,
  // Proposal: steam narrows an existing smooth puff by up to 30%.
  steamWidth: 0.3,
  // Proposal: rain takes up to a third of the plume's opacity.
  rainSmoke: 0.33,
  // Cooling smoke starts at half the hot plume's gain, which a fire comes down to between these levels.
  emberSmoke: 0.5,
  coolFrom: [0.36, 0.62],
  smokeOutMs: SMOKE_DRY_MS,
  smokeOutRainMs: SMOKE_RAIN_MS,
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
  feedLight: FIRE_LIGHT.feed,
  // Proposal (trial 2): a log flares over 150 ms, holds for 600 ms, then settles over 2.2 s.
  feedRiseMs: 150,
  feedHoldMs: 600,
  feedFallMs: 2200,
  // Food uses the fed-log envelope and adds steam up to a full fire's rain ceiling.
  cookJump: 1,
  cookSteam: 0.8,
  // Proposal: rain takes up to 24% of the soft light where it is drawn as its own image.
  rainLight: FIRE_LIGHT.rain,
  // Proposal: ease a full-range change in at least 480 ms, including when the weather jumps.
  easeMs: 480,
} as const;

export interface FireAnswer {
  /** what the weather leaves of the flame's height and width, the feed flare not in them (see `flare`) */
  flameHeight: number;
  flameWidth: number;
  /** the fed log's envelope, 0 to 1: rises, holds, settles; followed no faster than the rise's steepest slope, and the flame's size takes it as height x (1 + feedHeight x flare) */
  flare: number;
  /** the gain of the shared fire hiss, 0 to rainHiss */
  hiss: number;
  flameLean: number;
  smokeAmount: number;
  smokeLean: number;
  embers: number;
  steam: number;
  lightStrength: number;
}

export const newFireAnswer = (): FireAnswer => ({ flameHeight: 0, flameWidth: 0, flare: 0, hiss: 0, flameLean: 0, smokeAmount: 0, smokeLean: 0, embers: 0, steam: 0, lightStrength: 0 });

function smooth(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
}

/** The gain of the rain's hiss on a fire that steams by `steam` (0 to 1): brought in between 0.4 and 0.6 of steam, so a shower never switches it on with a click. */
export const hissOf = (steam: number): number => FIRE_ANSWER_LOOK.rainHiss * steam * smooth((steam - FIRE_ANSWER_LOOK.rainHissFrom) / 0.2);

const between = (n: number, [from, to]: readonly [number, number]): number => Math.max(0, Math.min(1, (n - from) / (to - from)));

const flareAt = (since: number): number => {
  const { feedRiseMs, feedHoldMs, feedFallMs } = FIRE_ANSWER_LOOK;
  return smooth(since / feedRiseMs) * (1 - smooth((since - feedRiseMs - feedHoldMs) / feedFallMs));
};

const withFoodSteam = (steam: number): number => Math.min(1, steam + FIRE_ANSWER_LOOK.cookSteam);

/** The camp is at full heat. Audio can read its cooking answer with motion disabled. */
export const cookingHiss = (rain: number): number => hissOf(withFoodSteam(Math.max(0, rain)));

/** The smoke's share at a fire's level (`FireLevels.loop`, 0 for one that is out), with the cooling time after burnout advanced faster by rain. */
export function fireSmokeShare(level: number, sinceOut: number, rain: number): number {
  const look = FIRE_ANSWER_LOOK;
  const heat = level <= 0 ? look.emberSmoke * coolingSmoke(sinceOut) : look.emberSmoke + (1 - look.emberSmoke) * between(level, look.coolFrom);
  return heat * (1 - look.rainSmoke * rain);
}

/** The signed lean a fire aims for in this gust. */
export function fireWindLean(wind: number): number {
  const { flameLean, stormLean, stormWind } = FIRE_ANSWER_LOOK;
  const storm = Math.max(0, Math.min(1, (Math.abs(wind) - 1) / (stormWind - 1)));
  return Math.max(-1, Math.min(1, wind)) * (flameLean + stormLean * storm);
}

/** Ease the previous reading into the next one in caller-owned storage. `level` is how high the fire burns (`FireLevels.loop`), 0 for one that is out. Wind is signed and rain is 0 to 1. The caller supplies cooling time for a fire that still smokes after going out. */
export function fireAnswer(out: FireAnswer, level: number, wind: number, rain: number, sinceFeed: number, elapsed: number, sinceOut = Infinity, cookingFor?: number): void {
  const look = FIRE_ANSWER_LOOK;
  const gust = Math.max(-1, Math.min(1, wind));
  const wet = Math.max(0, Math.min(1, rain));
  const step = Math.max(0, elapsed) / look.easeMs;
  if (level <= 0) {
    out.flameHeight = out.flameWidth = out.flare = out.hiss = out.flameLean = out.embers = out.steam = out.lightStrength = 0;
    const share = fireSmokeShare(level, sinceOut, wet);
    out.smokeAmount = share === 0 ? 0 : toward(out.smokeAmount, share, (1 + look.feedSmoke) * step);
    out.smokeLean = share === 0 ? 0 : toward(out.smokeLean, gust * look.smokeLean, 2 * look.smokeLean * step);
    return;
  }
  const fed = flareAt(sinceFeed);
  const flareTo = cookingFor === undefined ? fed : Math.max(fed, look.cookJump * flareAt(cookingFor));
  const sparks = between(level, look.coolFrom);
  // a second log in the flare restarts the envelope: the reading follows it no faster than the rise's steepest slope, so the size never pops
  const flare = (out.flare = toward(out.flare, flareTo, (1.5 * Math.max(0, elapsed)) / look.feedRiseMs));
  out.flameHeight = toward(out.flameHeight, 1 - look.rainHeight * wet, step);
  out.flameWidth = toward(out.flameWidth, 1 - look.rainWidth * wet, step);
  out.flameLean = toward(out.flameLean, fireWindLean(wind), 2 * look.flameLean * step);
  out.smokeAmount = toward(out.smokeAmount, fireSmokeShare(level, sinceOut, wet) * (1 + look.feedSmoke * flare * sparks), (1 + look.feedSmoke) * step);
  out.smokeLean = toward(out.smokeLean, gust * look.smokeLean, 2 * look.smokeLean * step);
  out.embers = toward(out.embers, sparks * (1 + look.feedEmbers * flare) * (1 - look.rainEmbers * wet), (1 + look.feedEmbers) * step);
  const rainSteam = wet * between(level, look.steam) ** 0.66;
  out.steam = toward(out.steam, cookingFor === undefined ? rainSteam : withFoodSteam(rainSteam), step);
  out.lightStrength = toward(out.lightStrength, (1 + look.feedLight * flare) * (1 - look.rainLight * wet), (1 + look.feedLight) * step);
  out.hiss = hissOf(out.steam);
}
