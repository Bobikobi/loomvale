/** The visible strength of the wood left in a fire, in units of one log. */
export function fireStrength(fuel: number): number {
  const wood = Math.max(0, fuel);
  const last = Math.max(0, 1 - wood);
  return Math.log1p(9 * wood) / Math.LN10 * (1 - 0.75 * last * last);
}

/** The strength a fire just lit starts its climb from. */
export const FIRE_STRENGTH_LIT = 0.45;
/** how fast it may change, a share of itself a second, or of one log for a fire so low that its share is next to nothing: a fed log flares at once (fire-answer.ts), and its flame grows into the wood over two or three seconds with no step of it a jump */
const STRENGTH_RATE = 0.22, LOW_RATE = 0.11;

/** The strength shown `ms` later on its way to `to`: eased, and never faster than a flame grows. */
export function easeStrength(now: number, to: number, ms: number): number {
  const eased = now + (to - now) * (1 - Math.exp(-Math.max(0, ms) / 500));
  const s = Math.max(0, ms) / 1000;
  const most = Math.max(now * (Math.exp(STRENGTH_RATE * s) - 1), LOW_RATE * s);
  return Math.max(now - most, Math.min(now + most, eased));
}

/**
 * How tall and how wide an open flame stands at a strength, over the picture's own measure. One fresh log is already a whole camp fire, about as tall as the player; under it the flame sinks with
 * its wood, and every further log adds on top: less in height, which the picture bounds, and more in width.
 */
export const FLAME_STAND = { tall: 1.32, over: 0.66, wide: 1.13, spread: 0.5 } as const;
export function flameTall(strength: number): number {
  const s = Math.max(0, strength);
  return FLAME_STAND.tall * s ** (s < 1 ? 0.9 : FLAME_STAND.over);
}
export function flameWide(strength: number): number {
  const s = Math.max(0.01, strength);
  return FLAME_STAND.wide * s ** (s < 1 ? 0.4 : FLAME_STAND.spread);
}

/** What a fed log's flare adds to a fire's light and what a full rain takes from it: the soft lights (fire-answer.ts) and the ground's pool (`fireBurn`) read the same two. */
export const FIRE_LIGHT = { feed: 0.18, rain: 0.24 } as const;

/**
 * How strongly a fire lights the ground, a little over 1 for one log on a dry night: from the very numbers its flame is drawn from (its wood `strength`, a fed log's `flare` and the `rain` it stands in), so light and
 * flame rise and fall as one. Three logs, the most a fire holds, give 1.3; no wood gives nothing.
 */
export function fireBurn(strength: number, flare: number, rain: number): number {
  return 1.06 * Math.max(0, strength) ** 0.55 * (1 + FIRE_LIGHT.feed * flare) * (1 - FIRE_LIGHT.rain * rain);
}
