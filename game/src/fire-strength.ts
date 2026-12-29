/** The visible strength of the wood left in a fire, in units of one log. */
export function fireStrength(fuel: number): number {
  const wood = Math.max(0, fuel);
  const last = Math.max(0, 1 - wood);
  return Math.log1p(9 * wood) / Math.LN10 * (1 - 0.75 * last * last);
}
