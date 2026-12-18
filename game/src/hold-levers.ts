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
 * - `noframe`: the dark frame, the vignette image of world.ts (what `?frame=off` already hid; the picture it is drawn from is still made).
 * - `nopoolpasses`: the night pool's full-view images (painted-pool.ts `passes`, the counter "pool passes"): the lights' gain blended over the ground. The light map they read is still drawn and
 *   the bodies are still lit by it, so what is saved is the passes' own fill alone. The counter "pool passes" reads 0 under it (it counts the passes shown).
 * - `nohourshade`: the hour's shade (light-layer.ts `shade`, the counter "hour shade"): the multiply of the hour's colour over the view. It is drawn only where the table's alpha is over 0,
 *   at night (21:00 to 04:00 92%, with the dusk before it) and never at noon: at noon this lever changes nothing.
 */
export const REMOVES = { ground: 'noground', walls: 'nowalls', frame: 'noframe', poolPasses: 'nopoolpasses', hourShade: 'nohourshade' } as const;
export type Removes = keyof typeof REMOVES;

/** The `hold=` levers of a page's query. */
export function holdOf(search: string): Set<string> {
  return new Set((new URLSearchParams(search).get('hold') ?? '').split(',').filter(Boolean));
}

/** Whether a lever removing its layer is set. */
export const removed = (hold: ReadonlySet<string> | undefined, layer: Removes): boolean => hold?.has(REMOVES[layer]) === true;

/** Whether the dark frame shows: as it always did (`?frame=off` hides it), and not under `hold=noframe`. */
export const frameShown = (search: string): boolean => new URLSearchParams(search).get('frame') !== 'off' && !removed(holdOf(search), 'frame');

/** Whether a layer that is drawn when `on` is drawn with its lever: the lever only ever takes a layer away, never adds one. */
export const drawn = (on: boolean, hold: ReadonlySet<string> | undefined, layer: Removes): boolean => on && !removed(hold, layer);
