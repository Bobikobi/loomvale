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
  // Cooling smoke starts at half the hot plume's gain.
  threadSmoke: 0.5,
  // Proposal: after the fire goes out, the thread fades to nothing in 60 s dry or 4 s in full rain.
  smokeOutMs: 60_000,
  smokeOutRainMs: 4000,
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
  /** the gain of the rain's hiss, 0 to rainHiss */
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

/** The gain of the rain's hiss on a fire that steams by `steam` (0 to 1): brought in between 0.4 and 0.6 of steam, so a shower never switches it on with a click. */
export const hissOf = (steam: number): number => FIRE_ANSWER_LOOK.rainHiss * steam * smooth((steam - FIRE_ANSWER_LOOK.rainHissFrom) / 0.2);

/** The smoke's share at a stage, with the cooling time after burnout advanced faster by rain. */
export function fireSmokeShare(stage: FireStage, sinceOut: number, rain: number): number {
  const look = FIRE_ANSWER_LOOK;
  const heat = stage === 'out' ? look.threadSmoke * smooth(1 - sinceOut / look.smokeOutMs) : stage === 'embers' ? look.threadSmoke : 1;
  return heat * (1 - look.rainSmoke * rain);
}

/** Ease the previous reading into the next one in caller-owned storage. Wind is signed and rain is 0 to 1. The caller supplies cooling time for a fire that still smokes after going out. */
export function fireAnswer(out: FireAnswer, stage: FireStage, wind: number, rain: number, sinceFeed: number, elapsed: number, sinceOut = Infinity): void {
  const look = FIRE_ANSWER_LOOK;
  const gust = Math.max(-1, Math.min(1, wind));
  const wet = Math.max(0, Math.min(1, rain));
  const step = Math.max(0, elapsed) / look.easeMs;
  if (stage === 'out') {
    out.flameHeight = out.flameWidth = out.flare = out.hiss = out.flameLean = out.embers = out.steam = out.lightStrength = 0;
    const share = fireSmokeShare(stage, sinceOut, wet);
    out.smokeAmount = share === 0 ? 0 : toward(out.smokeAmount, share, (1 + look.feedSmoke) * step);
    out.smokeLean = share === 0 ? 0 : toward(out.smokeLean, gust * look.smokeLean, 2 * look.smokeLean * step);
    out.stage = 'out';
    return;
  }
  // the scene scales the flame by flameHeight over the stage's own height: a fire that burns down a stage keeps the weather's share it had, instead of the old stage's height eased
  // under the new divisor (a steady fire going low would flare 1.45 x and settle back over easeMs)
  if (out.stage !== stage) {
    const from = look.height[out.stage];
    if (from > 0 && look.height[stage] > 0) out.flameHeight *= look.height[stage] / from;
    out.stage = stage;
  }
  const flareTo = smooth(sinceFeed / look.feedRiseMs) * (1 - smooth((sinceFeed - look.feedRiseMs - look.feedHoldMs) / look.feedFallMs));
  const sparks = stage !== 'embers';
  // a second log in the flare restarts the envelope: the reading follows it no faster than the rise's steepest slope, so the size never pops
  const flare = (out.flare = toward(out.flare, flareTo, (1.5 * Math.max(0, elapsed)) / look.feedRiseMs));
  out.flameHeight = toward(out.flameHeight, look.height[stage] * (1 - look.rainHeight * wet), step);
  out.flameWidth = toward(out.flameWidth, 1 - look.rainWidth * wet, step);
  out.flameLean = toward(out.flameLean, gust * look.flameLean, 2 * look.flameLean * step);
  out.smokeAmount = toward(out.smokeAmount, fireSmokeShare(stage, sinceOut, wet) * (sparks ? 1 + look.feedSmoke * flare : 1), (1 + look.feedSmoke) * step);
  out.smokeLean = toward(out.smokeLean, gust * look.smokeLean, 2 * look.smokeLean * step);
  out.embers = toward(out.embers, sparks ? (1 + look.feedEmbers * flare) * (1 - look.rainEmbers * wet) : 0, (1 + look.feedEmbers) * step);
  out.steam = toward(out.steam, wet * look.steam[stage], step);
  out.lightStrength = toward(out.lightStrength, (1 + look.feedLight * flare) * (1 - look.rainLight * wet), (1 + look.feedLight) * step);
  out.hiss = hissOf(out.steam);
}

const SMOKE_THREAD_LOOK = {
  // World px at 12 screen px per world px.
  height: 14.5,
  // Bottom and top shares of the rise. Keep the same wind samples and overlap.
  lite: [[0, 0.75], [0.43, 1]],
  full: [[0, 0.55], [0.23, 0.80], [0.51, 1]],
  footWidth: 3.1,
  tipWidth: 4.4,
  footFade: 0.095,
  opacity: 0.86,
  // Rain shortens and narrows the thread at full strength.
  rainHeight: 0.28,
  rainWidth: 0.19,
  // Cool ink in daylight, a little paler at night: the fire is out, so nothing lights the thread, and the texture's own pale grey stood there like a lamp
  // (29.12: 146 of 255 over ground at 28).
  dayInk: 0x535c69,
  nightInk: 0x636b78,
  // Sway period in ms, phase lag up the thread, and reach in world px.
  swayMs: 4200,
  swayLag: 1.7,
  swayReach: 1.1,
  // Seconds of drift at the tip.
  leanReach: 0.64,
  // Handoff to hot smoke, in ms.
  crossfadeMs: 600,
} as const;

export const newSmokeThread = () => ({ x: 0, y: 0, depth: 0, gain: 0, hot: 1, lean: 0, rain: 0, at: -Infinity, relightAt: -Infinity, relightGain: 0 });
export type SmokeThread = ReturnType<typeof newSmokeThread>;

export function stepSmokeThread(thread: SmokeThread, gain: number, lean: number, rain: number, time: number, burning = false): void {
  const elapsed = Math.max(0, time - thread.at);
  thread.at = time;
  thread.lean = toward(thread.lean, lean, elapsed * 2 * FIRE_ANSWER_LOOK.smokeLean / FIRE_ANSWER_LOOK.easeMs);
  thread.rain = toward(thread.rain, rain, elapsed / FIRE_ANSWER_LOOK.easeMs);
  if (burning) {
    if (thread.gain > 0 && thread.relightAt === -Infinity) {
      thread.relightAt = time;
      thread.relightGain = thread.gain;
    }
    thread.hot = thread.relightAt === -Infinity ? 1 : smooth((time - thread.relightAt) / SMOKE_THREAD_LOOK.crossfadeMs);
    thread.gain = thread.relightGain * (1 - thread.hot);
  } else {
    thread.relightAt = -Infinity;
    // it rises out of the hot smoke in the time that takes to go, never whole in one frame; a fire found already out (a loaded game, back in view) has it at once
    const share = gain * (1 - FIRE_ANSWER_LOOK.rainSmoke * thread.rain);
    thread.gain = Math.min(share, toward(thread.gain, share, elapsed * FIRE_ANSWER_LOOK.threadSmoke / SMOKE_THREAD_LOOK.crossfadeMs));
    thread.hot = toward(thread.hot, 0, elapsed / SMOKE_THREAD_LOOK.crossfadeMs);
  }
}

export const smokeThreadCount = (cap: number): number => cap > SMOKE_THREAD_LOOK.full.length ? SMOKE_THREAD_LOOK.full.length : SMOKE_THREAD_LOOK.lite.length;

export const smokeThreadSpans = (count: number) => count === SMOKE_THREAD_LOOK.full.length ? SMOKE_THREAD_LOOK.full : SMOKE_THREAD_LOOK.lite;
export const smokeThreadWidth = (t: number): number => SMOKE_THREAD_LOOK.footWidth + (SMOKE_THREAD_LOOK.tipWidth - SMOKE_THREAD_LOOK.footWidth) * t;
export const smokeThreadStrength = (t: number): number => SMOKE_THREAD_LOOK.opacity * (1 - t) * Math.min(1, t / SMOKE_THREAD_LOOK.footFade);

/** Bake a share of one soft ribbon into each overlapping piece. `x` runs across the frame and `up` from its bottom to top. */
export function smokeThreadTexel(count: number, index: number, x: number, up: number): number {
  const spans = smokeThreadSpans(count);
  const [bottom, top] = spans[index]!;
  const t = bottom + up * (top - bottom);
  const edge = Math.max(0, 1 - (x * SMOKE_THREAD_LOOK.tipWidth / smokeThreadWidth(t)) ** 2);
  const alpha = smokeThreadStrength(t) * edge * edge;
  if (!alpha) return 0;
  let total = 0;
  let lower = 0;
  let own = 0;
  for (let i = 0; i < spans.length; i++) {
    const [from, to] = spans[i]!;
    if (t < from || t > to) continue;
    const previous = spans[i - 1];
    const next = spans[i + 1];
    const fadeIn = previous ? (t - from) / (previous[1] - from) : 1;
    const fadeOut = next ? (to - t) / (to - next[0]) : 1;
    const share = Math.min(1, fadeIn, fadeOut);
    total += share;
    if (i < index) lower += share;
    if (i === index) own = share;
  }
  // Normalize through the joins, including where three pieces meet, and account for the ink already drawn below this piece.
  return alpha * own / (total - alpha * lower);
}

export const newSmokeThreadPiece = () => ({ x: 0, y: 0, width: 0, height: 0, rotation: 0, alpha: 0, origin: 1 });

export function smokeThreadPiece(thread: SmokeThread, index: number, count: number, x: number, y: number, time: number, out = newSmokeThreadPiece()): ReturnType<typeof newSmokeThreadPiece> {
  const look = SMOKE_THREAD_LOOK;
  const [bottom, top] = smokeThreadSpans(count)[index]!;
  const height = look.height * (1 - thread.rain * look.rainHeight);
  const phase = time / look.swayMs * 2 * Math.PI;
  const lean = thread.lean * look.leanReach;
  const from = bottom * (lean * bottom + look.swayReach * Math.sin(phase - bottom * look.swayLag));
  const side = top * (lean * top + look.swayReach * Math.sin(phase - top * look.swayLag)) - from;
  const rise = (top - bottom) * height;
  out.x = x + from;
  out.y = y - bottom * height;
  out.width = look.tipWidth * (1 - thread.rain * look.rainWidth);
  out.height = Math.hypot(rise, side);
  out.rotation = Math.atan2(side, rise);
  out.alpha = Math.min(1, thread.gain / FIRE_ANSWER_LOOK.threadSmoke);
  return out;
}

export function smokeThreadInk(darkness: number): number {
  const { dayInk, nightInk } = SMOKE_THREAD_LOOK;
  const k = smooth((darkness - 0.15) / 0.35);
  const r = Math.round((dayInk >> 16) + ((nightInk >> 16) - (dayInk >> 16)) * k);
  const g = Math.round(((dayInk >> 8) & 255) + (((nightInk >> 8) & 255) - ((dayInk >> 8) & 255)) * k);
  const b = Math.round((dayInk & 255) + ((nightInk & 255) - (dayInk & 255)) * k);
  return (r << 16) | (g << 8) | b;
}
