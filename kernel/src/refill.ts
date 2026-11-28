/**
 * The time a taken animal is away (HUNTING.md section 8): `refill_min`, whole minutes of play, when the kind names it, else
 * `refill_d` game days of `params.day_length_ms`. One place, read by the stone take, the fallen foe and the value table, so
 * the three can never disagree about when an animal returns.
 */
export const MINUTE_MS = 60_000;

export function refillMs(params: { day_length_ms: number }, spawn: { refill_d: number; refill_min?: number } | undefined): number {
  if (!spawn) return params.day_length_ms;
  return spawn.refill_min !== undefined ? spawn.refill_min * MINUTE_MS : spawn.refill_d * params.day_length_ms;
}
