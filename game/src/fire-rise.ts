/** How long a fire takes to catch when it is lit or a log is laid on it, game ms: slowly at first, as a log takes the flame. */
export const FIRE_CATCH_MS = 2600;
/** What a fire that is out still gives off, its logs' last glow, is gone after this long. */
export const FIRE_OUT_MS = 3200;
/** Wood that is less at once than burning takes (a page back from sleep, the server's word) is followed over this long. */
const FIRE_SET_MS = 600;

/**
 * A fire's levels: the warm disc's alpha (`nightLight`), the glow's strength (the painted pool's share too), `lit`, how far it has caught (its crackle), the drawn flame's `size` as a share of the full one, the camp-fire
 * loop's `fit` (its logs and width, a little smaller as it settles), `loop`, the height of the loop's flame, and `tall`, the drawn flame's height by night, when a full fire's tongue is lifted over the shade.
 * `burnt` is how much of its wood is charred.
 */
export interface FireLevels { nightLight: number; glow: number; lit: number; size: number; fit: number; loop: number; tall: number; burnt: number }
const KEYS = ['nightLight', 'glow', 'lit', 'size', 'fit', 'loop', 'tall', 'burnt'] as const;

const OUT: Readonly<FireLevels> = { nightLight: 0, glow: 0, lit: 0, size: 0, fit: 0.9, loop: 0, tall: 0, burnt: 1 };
/** The levels by the wood left, in logs, with a straight line between two rows: a fire burns down along it and sinks into its coals by its last moment, never by a step. */
const LEVELS: readonly (readonly [wood: number, levels: Readonly<FireLevels>])[] = [
  [0, { nightLight: 0.05, glow: 0.02, lit: 1, size: 0.05, fit: 0.9, loop: 0.05, tall: 0.05, burnt: 0.9 }],
  [0.125, { nightLight: 0.28, glow: 0.12, lit: 1, size: 0.36, fit: 0.9, loop: 0.36, tall: 0.36, burnt: 0.68 }],
  [0.375, { nightLight: 0.52, glow: 0.22, lit: 1, size: 0.62, fit: 0.9, loop: 0.62, tall: 0.62, burnt: 0.3 }],
  [0.625, { nightLight: 0.75, glow: 0.32, lit: 1, size: 0.88, fit: 0.9, loop: 0.9, tall: 0.72, burnt: 0.08 }],
  [0.9, { nightLight: 0.9, glow: 0.45, lit: 1, size: 1, fit: 1, loop: 1, tall: 0.85, burnt: 0 }],
];
/** a full fire's levels */
export const FIRE_FULL: Readonly<FireLevels> = LEVELS.at(-1)![1];
/** what a fire just lit starts from, so the ground is never dark under it */
const FIRST: Readonly<FireLevels> = LEVELS[1]![1];

/** The levels of a fire with this much wood left, in logs; none of it is out. */
export function fireLevels(wood: number, out: FireLevels = { ...OUT }): FireLevels {
  if (!(wood > 0)) return Object.assign(out, OUT);
  let i = 1;
  while (i < LEVELS.length - 1 && wood > LEVELS[i]![0]) i++;
  const [from, low] = LEVELS[i - 1]!, [to, high] = LEVELS[i]!;
  const u = Math.min(1, (wood - from) / (to - from));
  for (const key of KEYS) out[key] = low[key] + (high[key] - low[key]) * u;
  return out;
}

export interface FireRise {
  /** the levels drawn now */
  shown: FireLevels;
  /** the levels of its wood */
  to: FireLevels;
  /** how far what is shown stood from them when the change under way began */
  gap: FireLevels;
  /** the wood left, in logs; none before the first reading */
  wood: number | undefined;
  since: number;
  ms: number;
  rising: boolean;
  /** the share of a full fire's light that still pieces and shadows take now (`stepPieces`) */
  pieces: number;
}

export const newFireRise = (): FireRise => ({ shown: { ...OUT }, to: { ...OUT }, gap: { ...OUT }, wood: undefined, since: 0, ms: 1, rising: false, pieces: 0 });

/**
 * Takes a fire to the levels of the wood it has left. Burning down is followed as it is; a fire lit or fed catches from what is shown now, and one that goes out loses its last glow. A fire `atLoad` takes its levels at once.
 * A fire lit from cold starts low and not from nothing; its crackle alone does. With `lanternOut` the lantern went out as it was lit, and its light takes that place at once: only its flame and its crackle grow.
 */
export function setFireWood(rise: FireRise, wood: number, time: number, atLoad = false, lanternOut = false): void {
  const was = rise.wood ?? 0;
  const { shown, to, gap } = rise;
  rise.wood = wood;
  fireLevels(wood, to);
  // a tenth of a log is ten seconds of burning: no reading comes that late
  const ms = wood > was ? FIRE_CATCH_MS : wood <= 0 && was > 0 ? FIRE_OUT_MS : was - wood > 0.1 ? FIRE_SET_MS : 0;
  if (atLoad) rise.rising = false;
  else if (ms > 0) {
    if (shown.size === 0 && wood > 0) {
      // a cold hearth shows no loop to grow from: a fire just lit has its logs at their size, and fresh
      shown.fit = to.fit;
      shown.burnt = to.burnt;
      for (const key of ['size', 'loop', 'tall'] as const) shown[key] = Math.min(FIRST[key], to[key]);
      for (const key of ['nightLight', 'glow'] as const) shown[key] = lanternOut ? to[key] : Math.min(FIRST[key], to[key]);
    }
    for (const key of KEYS) gap[key] = shown[key] - to[key];
    rise.since = time;
    rise.ms = ms;
    rise.rising = true;
  }
  if (!rise.rising) Object.assign(shown, to);
}

/** Moves a changing fire on to `time`, and says whether it wrote any level; one that only burns down is left to `setFireWood`. */
export function stepFireRise(rise: FireRise, time: number): boolean {
  if (!rise.rising) return false;
  const u = Math.max(0, Math.min(1, (time - rise.since) / rise.ms));
  const left = 1 - u * u * (3 - 2 * u);
  for (const key of KEYS) rise.shown[key] = rise.to[key] + rise.gap[key] * left;
  rise.rising = u < 1;
  return true;
}

/** The camp-fire loop's flame, over its `fit`: the two together are `loop`, so a fit still growing never takes height off the flame. */
export const loopGrown = (rise: FireRise | undefined): number => rise && rise.shown.loop > 0 ? rise.shown.loop / rise.shown.fit : 1;

/** A burning fire's coolness, 0 full to 1 at its last wood, and the tint and alpha its drawn flame wears by it. */
const TINTS = [[0.36, 0xe0, 0x90, 0x50, 0.8], [0.62, 0xf0, 0xb0, 0x60, 0.95], [0.9, 0xff, 0xff, 0xff, 1]] as const;
export function fireTint(loop: number, out: { alpha: number; tint: number | undefined } = { alpha: 1, tint: undefined }): { alpha: number; tint: number | undefined } {
  const i = loop > TINTS[1][0] ? 1 : 0;
  const low = TINTS[i]!, high = TINTS[i + 1]!;
  const u = Math.max(0, Math.min(1, (loop - low[0]) / (high[0] - low[0])));
  const at = (k: 1 | 2 | 3 | 4) => low[k] + (high[k] - low[k]) * u;
  out.alpha = at(4);
  out.tint = loop >= 0.9 ? undefined : (Math.round(at(1)) << 16) | (Math.round(at(2)) << 8) | Math.round(at(3));
  return out;
}

/** A full fire's light, still pieces and shadows take it in this many steps: each new one lights them again. The ground under the flame follows the flame itself. */
const GLOW_STEPS = 20;
export function pieceShare(glow: number): number {
  return glow <= 0 ? 0 : Math.max(1, Math.round(GLOW_STEPS * Math.min(1, glow / FIRE_FULL.glow))) / GLOW_STEPS;
}
/** Moves what the pieces round a fire take on to its light now, and says whether it moved. One that lights up or goes dark does at once; between the two it waits for `turn`, so of many fires one steps in a frame. */
export function stepPieces(rise: FireRise, turn: boolean): boolean {
  const to = pieceShare(rise.shown.glow);
  if (to === rise.pieces || (!turn && to > 0 && rise.pieces > 0)) return false;
  rise.pieces = to;
  return true;
}
/** What is left of a fire's light once its wood is gone: whole while it burns, then down to nothing with its last glow. */
export const lastGlow = (glow: number): number => Math.min(1, glow / LEVELS[0]![1].glow);
