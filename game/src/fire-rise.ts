import { FIRE_ANSWER_LOOK } from './fire-answer';
import type { FireStage } from './fires';

/** How long a fire's light takes to rise to a higher stage, game ms: the flame's own ease over its full range. */
export const FIRE_STAGE_RISE_MS = FIRE_ANSWER_LOOK.easeMs;

/** A burning fire's levels at rest, by stage: the warm disc's alpha (`nightLight`), the glow's strength (the painted pool's share too) and `lit`, how far it has caught (its flame and crackle). */
export const FIRE_STAGE_LOOK = {
  out: { nightLight: 0, glow: 0, lit: 0 },
  embers: { nightLight: 0.28, glow: 0.12, lit: 1 },
  low: { nightLight: 0.52, glow: 0.22, lit: 1 },
  steady: { nightLight: 0.75, glow: 0.32, lit: 1 },
  full: { nightLight: 0.9, glow: 0.45, lit: 1 },
} satisfies Record<FireStage, { nightLight: number; glow: number; lit: number }>;

type Levels = { nightLight: number; glow: number; lit: number };
const KEYS = ['nightLight', 'glow', 'lit'] as const;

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

/** Takes a fire to `stage`: a higher level rises from what is shown now, a lower one is set at once, and so is every level of a fire `atLoad`. */
export function setFireStage(rise: FireRise, stage: FireStage, time: number, atLoad = false): void {
  if (stage === rise.stage && !atLoad) return;
  const to = FIRE_STAGE_LOOK[stage];
  rise.stage = stage;
  rise.since = time;
  rise.rising = false;
  for (const key of KEYS) {
    if (atLoad || to[key] <= rise.shown[key]) rise.shown[key] = to[key];
    else rise.rising = true;
    rise.from[key] = rise.shown[key];
  }
}

/** Moves a rising fire to its levels at `time`, and says whether it wrote any; a settled one is left alone. */
export function stepFireRise(rise: FireRise, time: number): boolean {
  if (!rise.rising || !rise.stage) return false;
  const to = FIRE_STAGE_LOOK[rise.stage];
  const u = Math.max(0, Math.min(1, (time - rise.since) / FIRE_STAGE_RISE_MS));
  for (const key of KEYS) rise.shown[key] = u < 1 ? rise.from[key] + (to[key] - rise.from[key]) * u : to[key];
  rise.rising = u < 1;
  return true;
}
