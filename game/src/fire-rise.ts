import { FIRE_ANSWER_LOOK } from './fire-answer';
import type { FireStage } from './fires';

/** How long a fire's light takes to rise to a higher stage, game ms: the flame's own ease over its full range. */
export const FIRE_STAGE_RISE_MS = FIRE_ANSWER_LOOK.easeMs;
const FIRE_STAGE_OUT_MS = 400;

/**
 * A burning fire's levels at rest, by stage: the warm disc's alpha (`nightLight`), the glow's strength (the painted pool's share too), `lit`, how far it has caught (its
 * crackle), the drawn flame's `size` as a share of the full one, the camp-fire loop's `fit` (its logs and width, a little
 * smaller when it settles) `loop`, the height of the loop's flame, and `tall`, the
 * drawn flame's height by night, when a full fire's tongue is lifted over the shade.
 */
export const FIRE_STAGE_LOOK = {
  out: { nightLight: 0, glow: 0, lit: 0, size: 0, fit: 0.9, loop: 0, tall: 0 },
  embers: { nightLight: 0.28, glow: 0.12, lit: 1, size: 0.36, fit: 0.9, loop: 0.36, tall: 0.36 },
  low: { nightLight: 0.52, glow: 0.22, lit: 1, size: 0.62, fit: 0.9, loop: 0.62, tall: 0.62 },
  steady: { nightLight: 0.75, glow: 0.32, lit: 1, size: 0.88, fit: 0.9, loop: 0.9, tall: 0.72 },
  full: { nightLight: 0.9, glow: 0.45, lit: 1, size: 1, fit: 1, loop: 1, tall: 0.85 },
} satisfies Record<FireStage, { nightLight: number; glow: number; lit: number; size: number; fit: number; loop: number; tall: number }>;

type Levels = { nightLight: number; glow: number; lit: number; size: number; fit: number; loop: number; tall: number };
const KEYS = ['nightLight', 'glow', 'lit', 'size', 'fit', 'loop', 'tall'] as const;

export interface FireRise {
  /** the levels drawn now */
  shown: Levels;
  /** where the rise under way began */
  from: Levels;
  /** the stage it goes to; none before the first one is set */
  stage: FireStage | undefined;
  since: number;
  rising: boolean;
}

export const newFireRise = (): FireRise => ({ shown: { ...FIRE_STAGE_LOOK.out }, from: { ...FIRE_STAGE_LOOK.out }, stage: undefined, since: 0, rising: false });

/**
 * Takes a fire to `stage`: a higher level rises from what is shown now, a lower one is set at once unless the loop eases down. A fire `atLoad` takes its levels at once. A fire lit from cold starts at
 * the embers' levels, so the ground is never dark under a lit fire; its crackle alone starts from nothing. With `lanternOut` the lantern went out as it was lit, and its light
 * takes that place at once: only its flame and its crackle grow.
 */
export function setFireStage(rise: FireRise, stage: FireStage, time: number, atLoad = false, lanternOut = false, easeLoopDown = false): void {
  if (stage === rise.stage && !atLoad) return;
  const to = FIRE_STAGE_LOOK[stage];
  rise.stage = stage;
  rise.since = time;
  rise.rising = false;
  if (rise.shown.size === 0 && stage !== 'out') {
    // a cold hearth shows no loop to grow from: a fire just lit has its logs at their size
    rise.shown.fit = to.fit;
    for (const key of ['size', 'loop', 'tall'] as const) rise.shown[key] = FIRE_STAGE_LOOK.embers[key];
    for (const key of ['nightLight', 'glow'] as const) rise.shown[key] = (lanternOut ? to : FIRE_STAGE_LOOK.embers)[key];
  }
  for (const key of KEYS) {
    const easeDown = easeLoopDown && (key === 'loop' || (stage === 'out' && (key === 'nightLight' || key === 'glow')));
    if (atLoad || (to[key] < rise.shown[key] && !easeDown)) rise.shown[key] = to[key];
    else if (to[key] !== rise.shown[key]) rise.rising = true;
    rise.from[key] = rise.shown[key];
  }
}

/** Moves a rising fire to its levels at `time`, and says whether it wrote any; a settled one is left alone. */
export function stepFireRise(rise: FireRise, time: number): boolean {
  if (!rise.rising || !rise.stage) return false;
  const to = FIRE_STAGE_LOOK[rise.stage];
  const duration = rise.stage === 'out' ? FIRE_STAGE_OUT_MS : FIRE_STAGE_RISE_MS;
  const u = Math.max(0, Math.min(1, (time - rise.since) / duration));
  for (const key of KEYS) rise.shown[key] = u < 1 ? rise.from[key] + (to[key] - rise.from[key]) * u : to[key];
  rise.rising = u < 1;
  return true;
}

/** The drawn flame's height now as a share of its stage's, by day (`size`) or by night (`tall`): 1 at rest, and never 0. */
export function flameGrown(rise: FireRise | undefined, night = false): number {
  const key = night ? 'tall' : 'size';
  const to = rise?.stage ? FIRE_STAGE_LOOK[rise.stage][key] : 0;
  return to > 0 ? Math.max(1 / 12, rise!.shown[key] / to) : 1;
}

/** The same for the camp-fire loop's flame, over its `fit`: the two together are `loop`, so a fit still growing never takes height off the flame. */
export function loopGrown(rise: FireRise | undefined): number {
  return rise?.stage && FIRE_STAGE_LOOK[rise.stage].loop > 0 ? Math.max(1 / 12, rise.shown.loop / rise.shown.fit) : 1;
}
