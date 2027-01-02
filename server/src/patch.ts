import { BURNT_PLACE_CAP, isLogLie, logsTouch, type BurntPlace } from '@game/kernel';

/**
 * The wire's merge patch, in the kernel because both ends apply it (NEXT 18 a); this file keeps the
 * server's import path, so nothing that builds a patch or applies one changes.
 */
export { applyStatePatch, publicState, statePatch, type MergePatch, type PublicState } from '@game/kernel';

export function isSavedLogLies(value: unknown, count: number): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length !== count) return false;
  const [first, second] = value;
  return isLogLie(first) && (count === 1 || (count === 2 && isLogLie(second) && logsTouch(first, second)));
}

/** The optional part of a saved player's shape introduced with burnt places. */
export function isBurntPlaces(value: unknown, tick: number): value is BurntPlace[] | undefined {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length > BURNT_PLACE_CAP) return false;
  let oldest = 0;
  for (const row of value) {
    if (row === null || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some((key) => key !== 'at' && key !== 'since' && key !== 'lie')) return false;
    const { at, since, lie } = row as Partial<BurntPlace>;
    if (!Array.isArray(at) || at.length !== 2 || !Number.isSafeInteger(at[0]) || !Number.isSafeInteger(at[1])) return false;
    if (typeof since !== 'number' || !Number.isSafeInteger(since) || since < oldest || since > tick) return false;
    if (!isSavedLogLies(lie, 2)) return false;
    oldest = since;
  }
  return true;
}
