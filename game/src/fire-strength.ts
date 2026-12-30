/** The visible strength of the wood left in a fire, in units of one log. */
export function fireStrength(fuel: number): number {
  const wood = Math.max(0, fuel);
  const last = Math.max(0, 1 - wood);
  return Math.log1p(9 * wood) / Math.LN10 * (1 - 0.75 * last * last);
}

/** The strength a fire just lit starts its climb from. */
export const FIRE_STRENGTH_LIT = 0.45;
/** how fast it may change, a share of itself a second: a fed log flares at once (fire-answer.ts), and its flame grows into the wood over two or three seconds with no step of it a jump */
const STRENGTH_RATE = 0.22;

/** The strength shown `ms` later on its way to `to`: eased, and never faster than a flame grows. */
export function easeStrength(now: number, to: number, ms: number): number {
  const eased = now + (to - now) * (1 - Math.exp(-Math.max(0, ms) / 500));
  const most = Math.exp(STRENGTH_RATE * Math.max(0, ms) / 1000);
  return Math.max(now / most, Math.min(now * most, eased));
}
