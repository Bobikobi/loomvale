/**
 * A wolf's warning over the rain: a growl tells the player something, so while it sounds the rain gives way under it, and in a strong rain the growl itself is louder too. The levels are
 * read between 200 and 2000 Hz, what a small speaker plays: at least 3 dB over the heavy rain. A fire needs nothing, for it is 9 dB under the growl there.
 */
import type { SfxId } from './sfx';

/** The rain under a growl: the share that is left (4 dB down), and the time constants of its fall and its return, s. */
export const GROWL_UNDER = { left: 0.63, fall: 0.08, back: 0.4 } as const;
/** How much louder a growl is in the very heavy rain (rain.ts: 0.9 of the scale), dB; in a weaker rain that much less, and in a dry night it keeps the level it was approved at. */
export const GROWL_LIFT = 7;
const HEAVY = 0.9;

/** Whether a sound is a wolf's warning. */
export const isGrowl = (id: SfxId): boolean => id === 'growl' || id === 'snarl';

/** The gain of a growl in a rain of this strength, 0..1. */
export function growlOver(rain: number): number {
  return 10 ** ((GROWL_LIFT * Math.max(0, Math.min(1, rain / HEAVY))) / 20);
}

/** The rain gives way for as long as a growl sounds; of two that overlap, until the later end. `until`: the end of the one before; hands back the end that holds now. */
export function giveWay(rain: AudioParam, now: number, seconds: number, until = 0): number {
  const end = Math.max(until, now + seconds);
  rain.cancelScheduledValues(now);
  rain.setTargetAtTime(GROWL_UNDER.left, now, GROWL_UNDER.fall);
  rain.setTargetAtTime(1, end, GROWL_UNDER.back);
  return end;
}
