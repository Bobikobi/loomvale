/**
 * One sun strength per moment on the painted land (the owner's yes of 06.12; light rules L2, L3, L14): the hour's own curve (the light rows, untouched: the shadow is deeper at 17:00 than at
 * noon on purpose, L3 wants the sunset felt) times the weather times the shade of a drifting cloud where it lies. It drives the cast shadow's depth and softness and the shine on what reflects light, both
 * from here, never apart.
 *
 *   S = weather x (1 - LIFT x cloud)      weather: 1 clear, OVERCAST under rain, fog or a sky of cloud;  cloud: 0 to 1, the share of the sun a patch of cloud shade takes at a point
 *
 * A point under a whole cloud stands in the same light as a point under an overcast sky: the floor is OVERCAST in both, so one number says "no direct sun". The pure functions live here; painted.ts
 * lays them over the shadows (cast-layer.ts lifts the shadow's alpha where a cloud lies) and over the shine.
 */
import { CLOUD_ALPHA } from './sky';

/** The share of the sun left under rain, fog or a sky of cloud, and under the middle of a cloud: faint, soft shadows, almost no shine. */
export const OVERCAST = 0.2;
/** The most a cloud takes from a shadow's depth: all but the overcast floor. */
export const LIFT = 1 - OVERCAST;
/** The blur (canvas px) the shadow's edge has in a clear sky, and under an overcast one: the edge widens as the sun goes (a shadow in a diffuse light has no hard edge). */
export const EDGE_BLUR = { clear: 1.8, overcast: 4.5 } as const;

/** The weather's share of the sun: 1 in a clear sky, OVERCAST under cloud (the day's look, rain.ts skyLook `overcast`). */
export function weatherStrength(overcast: boolean): number {
  return overcast ? OVERCAST : 1;
}

/** How much of its full shade a patch's alpha (0 to CLOUD_ALPHA, the baked ink) is, at the sun's cloud strength (painted-cloud-shade.ts shadeStrength of the hour), 0 to 1. */
export function cloudDepth(patchAlpha: number, shadeStrength: number): number {
  const whole = Math.min(1, Math.max(0, patchAlpha / CLOUD_ALPHA));
  return whole * Math.min(1, Math.max(0, shadeStrength));
}

/** The sun's strength at a point: the weather's share, less what the cloud over it takes (`cloud` 0 to 1). */
export function sunStrength(weather: number, cloud: number): number {
  return weather * (1 - LIFT * Math.min(1, Math.max(0, cloud)));
}

/** The edge blur of the cast shadows under a weather (canvas px). */
export function edgeBlur(overcast: boolean): number {
  return overcast ? EDGE_BLUR.overcast : EDGE_BLUR.clear;
}
