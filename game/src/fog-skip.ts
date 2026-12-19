/**
 * The lit fog's noise (painted.ts fogLitShader: twelve of the shader's fifteen texture reads a pixel) is worked out only where it can show. The shader multiplies it by the land's density at that
 * height of the frame (`grad`) and by the clearing round her (`open`); where either is 0 the product is 0 whatever the noise says, so the picture is the same with or without it. The density is 0 over
 * the whole view in the middle of the day (painted-light.json: the river's rows from 10:30 to 13:00), the clearing is about a fifth of the view at every other hour.
 * Both are 0 or more on every land (the light tables hold no negative density, fog-skip.test.ts). The reads stand in a branch: the noise tile has no smaller copies, so no read depends on its neighbours.
 *
 * `hold=fullnoise` works it out everywhere again, for a measure and a pixel compare of both in one build.
 */
/** The condition of the shader: both are worked out before the noise, and neither reads it. */
const SHOWS = 'grad * open > 0.0';

/** The noise's lines under the condition, or as they stand (`full`). The lines themselves stay whole, once, so `hold=fogflat` still finds them (hold-rows.ts flatFog). */
export const whereItShows = (noise: string, full = false): string => (full ? noise : `if (${SHOWS}) {\n  ${noise}\n  }`);
