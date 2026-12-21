import type { TurnSetting } from './walking';

/**
 * The measuring switches that REMOVE a layer which covers (most of) the view, one each, off by default: `?hold=noground,nowalls,noframe,nopoolpasses,nohourshade` (any of them, comma-separated,
 * with the other `hold=` levers of painted.ts's header). They exist so the speed work can take one layer off a frame and read what the GPU saved (pnpm feel:split); a build with none of
 * them set draws exactly what it drew before they existed, and a player never sets them.
 *
 * What each takes away, and what it does not:
 * - `noground`: the painted ground's draw, one image a unit (the whole land: one image). It takes the lit pass over the ground's normal map and the meadow filter that runs on those images
 *   with it, so its saving holds the meadow's (`hold=grass`; the meadow's clock still ticks on the CPU, a hidden image is not drawn); the water, the fog and the pieces read the ground's texture, not its image, and stay.
 * - `nowalls`: the painted walls' draw, the image above the ground (one a unit, or the whole land's): the buildings' own walls, lit like the ground. The few small crops of it drawn in front of a body (strips), the pieces on
 *   the sheet (roofs, doors, trees), the wall shade (`hold=shadow`) and the walking's wall reads stay.
 * - `noframe`: the dark frame, the vignette image of world.ts (what `?frame=off` already hid; the picture it is drawn from is still made). ON THE PAINTED LAND IT IS ALREADY OFF:
 *   `hideAir` (painted.ts) hides every texture named `fx-...`, and the frame is `fx-frame`; this lever there reads zero. It is kept as the check of that reading, and for a land without painted.
 * - `nopoolpasses`: the night pool's full-view images (painted-pool.ts `passes`, the counter "pool passes"): the lights' gain blended over the ground. The light map they read is still drawn and
 *   the bodies are still lit by it, so what is saved is the passes' own fill alone. The counter "pool passes" reads 0 under it (it counts the passes shown).
 * - `nohourshade`: the hour's shade (light-layer.ts `shade`, the counter "hour shade"): the multiply of the hour's colour over the view. ON THE PAINTED LAND IT IS NEVER DRAWN: the mount sets
 *   every hour's `pct` of the light table to 0 (painted.ts, `light.keys.map(... pct: 0)`), so the layer's alpha is 0 at every hour; this lever there reads zero. Kept as the check of that reading.
 */
export const REMOVES = { ground: 'noground', walls: 'nowalls', frame: 'noframe', poolPasses: 'nopoolpasses', hourShade: 'nohourshade' } as const;
export type Removes = keyof typeof REMOVES;

/** `hold=nooffviewcull` gives the main camera the full painted display list. */
export const OFFVIEW_CULL_LEVER = 'nooffviewcull';

/** The `hold=` levers of a page's query. */
export function holdOf(search: string): Set<string> {
  return new Set((new URLSearchParams(search).get('hold') ?? '').split(',').filter(Boolean));
}

/** Compare the three walks in a development or turn-clip build using the first matching lever. */
export function turnSetting(search: string, clip: boolean): TurnSetting {
  if (clip) {
    for (const lever of holdOf(search)) {
      if (lever === 'turn-today') return 'today';
      if (lever === 'turn-sharp') return 'sharp';
      if (lever === 'turn-eased') return 'eased';
    }
  }
  return 'eased';
}

/** Whether a lever removing its layer is set. */
export const removed = (hold: ReadonlySet<string> | undefined, layer: Removes): boolean => hold?.has(REMOVES[layer]) === true;

/** Whether the dark frame shows: as it always did (`?frame=off` hides it), and not under `hold=noframe`. */
export const frameShown = (search: string): boolean => new URLSearchParams(search).get('frame') !== 'off' && !removed(holdOf(search), 'frame');

/** Whether a layer that is drawn when `on` is drawn with its lever: the lever only ever takes a layer away, never adds one. */
export const drawn = (on: boolean, hold: ReadonlySet<string> | undefined, layer: Removes): boolean => on && !removed(hold, layer);
