/**
 * Counts of the night's per-frame listing work (speed track #1397, the night-on-change lane): how often a frame asks the page's query, reads a sprite's bounds, builds a key
 * string, lists what stands in front of a body, and how often the pool's early exit fires. A counter is one integer add behind a flag, and the flag is on only when the page
 * asked for the counters (`?counters=1`, counters.ts `countersWanted`); a player's page never counts. Read through `window.__game.nightCounts` on the debug door.
 */
export const NIGHT = {
  on: false,
  /** `new URLSearchParams(...)` made by the night's frame */
  queryParses: 0,
  /** sprite `getBounds()` reads (a Rectangle each) by the night's listing */
  bounds: 0,
  /** key strings built: a caster's, a cover's, the lights', the pool's joined key */
  keyStrings: 0,
  /** coversOf calls, and the objects it looked at in its lists */
  coversOf: 0,
  coverVisits: 0,
  /** the scene scanned for what stands near a body */
  coverScans: 0,
  /** (body, sprite near it) pairs looked at by coversOf, and sprite states read for them (once a pass for every sprite since the rows; once a pair before) */
  coverPairs: 0,
  /** the shadow check (counted only while the page counts): a kept body key that differs from a freshly built one; it must stay 0 */
  keyWrong: 0,
  /** frames the pool was asked to lay and frames it left at its early exit (its key as it was) */
  poolFrames: 0,
  poolExitKey: 0,
};

/** Adds `n` to a counter when the page asked for the counts. */
export function bump(k: Exclude<keyof typeof NIGHT, 'on'>, n = 1): void {
  if (NIGHT.on) NIGHT[k] += n;
}

/** Zeroes every count (the rig reads a window's counts as a difference, or resets between windows). */
export function resetNight(): void {
  for (const k of Object.keys(NIGHT) as (keyof typeof NIGHT)[]) if (k !== 'on') NIGHT[k] = 0;
}
