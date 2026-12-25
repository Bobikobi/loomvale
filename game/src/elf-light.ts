/**
 * The elf's own light at night (DECISIONS 2026-11-12, a trait of the race; the owner, 24.12 and 25.12.2026): a steady white light on the ground, about a third of what a torch adds there, and bare skin
 * that shines. The rules alone, nothing drawn: the light is a row of the night pool's table (light.ts PAINTED_LIGHTS `elf`), the skin a part of the body's own fill (pool-casters.ts skinTexel).
 */

/** The share of its row's strength the light burns at. */
export const ELF_LIGHT = 0.297;
/** How far the bare skin goes from the light it takes to its drawn colour while the elf's light is whole. */
export const ELF_SKIN = 6 / 16;

/**
 * The elf's light where other lights lie on the elf at `level` (0 to 1, pool-casters.ts poolLevelAt): it goes out as they come up. Two pools keep the brighter of the two colour by colour,
 * so a white light left inside a lamp's gave it only blue, and the ground and the skin turned pink. At a lamp's edge (level 0.27, the wall at 11,6) a fade as slow
 * as the lamp's rise still did: hue 10 on stones that are 24 today. So it is gone from `ELF_OUT` of a full light on.
 * It goes down in `ELF_STEPS` steps (each step fills its pool once), by the place alone; and once out it comes back only two steps up, so it does not come and go on one spot.
 */
export const ELF_OUT = 1 / 3;
export const ELF_STEPS = 16;
/** How whole the light is, 0 to 1 in sixteenths. */
export function elfWhole(level: number, wasOut = false): number {
  const step = Math.round(ELF_STEPS * (1 - Math.max(0, Math.min(1, level / ELF_OUT))));
  return step <= 0 || (wasOut && step < 2) ? 0 : step / ELF_STEPS;
}
/** How far the body shines with it, 0 to 1 in the same steps: as far as the night has come (`night`, 0 to 1), so nothing shines while the sun is still up. */
export function elfShine(whole: number, night: number): number {
  return Math.round(ELF_STEPS * whole * Math.max(0, Math.min(1, night))) / ELF_STEPS;
}
