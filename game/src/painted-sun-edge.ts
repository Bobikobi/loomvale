/**
 * The figure's edge tinted by the hour's sun (public #1028 F4).
 *
 * A pure function: given the sun direction (sl, sq from the hour row), the sun
 * colour, the ground colour under the feet, and an optional lantern direction,
 * returns eight tint values for the eight edge copies.
 *
 * Sun side copies take the sun's colour as a rim light. Far side copies keep
 * today's dark-line rule. The two sides in between blend. At night the nearest
 * lantern's pool direction replaces the sun; if no pool is near, today's rule
 * applies uniformly.
 *
 * The floor rule (minimum contrast) is preserved: the returned tint never
 * lowers the figure's contrast against the ground below today's value.
 */

import type { Lit } from './painted.js';

/** The ground's lightness (0-1) under the feet below which the figure's edge is a lifted rim and above which it is a dark line. */
export const EDGE_SPLIT = 0.3;

/** The lantern's light on the figure's edge, the warm side of the pool (light.ts `PAINTED_POOL.lamp`, scaled to 255). */
const LAMP_RGB: [number, number, number] = [220, 190, 140];

/** The eight edge offsets, in the same order painted.ts uses them. Each is a unit-ish direction from the figure. */
const OFFSETS: readonly [number, number][] = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [1, -1], [-1, 1], [1, 1],
];

/**
 * Today's flat edge tint for one copy: the ground colour pushed away in lightness.
 * Dark ground → lifted rim (half the way to white), light ground → dark line (a quarter of its own colour).
 */
export function baseEdgeRgb(
  ground: readonly [number, number, number],
): [number, number, number] {
  const [r, g, b] = ground;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const lift = (c: number): number => c + (255 - c) * 0.55;
  if (luma < EDGE_SPLIT) return [lift(r), lift(g), lift(b)];
  return [r * 0.25, g * 0.25, b * 0.25];
}

/**
 * The sun-lit edge tint: the base tint blended toward the sun colour.
 * On a dark ground (lifted rim) the sun tint is brighter than the base; on a light ground
 * the sun tint is at least the base, lifted toward the sun colour.
 */
function sunEdgeRgb(
  ground: readonly [number, number, number],
  sunColour: readonly [number, number, number],
  strength: number,
): [number, number, number] {
  const base = baseEdgeRgb(ground);
  const [r, g, b] = ground;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // The sun-side tint: lift the base toward the sun's colour. On dark ground (lifted rim)
  // the sun adds warmth; on light ground (dark line) the sun lifts the dark line toward
  // its own colour, keeping it at least as contrasting as the base.
  const blend = 0.45 * strength;
  const sun: [number, number, number] = [
    base[0] + (sunColour[0] - base[0]) * blend,
    base[1] + (sunColour[1] - base[1]) * blend,
    base[2] + (sunColour[2] - base[2]) * blend,
  ];
  // On light ground the sun-side must stay at least as dark as the base (preserve contrast).
  // On dark ground the sun-side must stay at least as bright as the base.
  if (luma >= EDGE_SPLIT) {
    // A dark line on a light ground: a lit rim would lower its contrast, and today's contrast is the floor, so the line stays as dark as it is.
    return [Math.min(sun[0], base[0]), Math.min(sun[1], base[1]), Math.min(sun[2], base[2])];
  }
  // Lifted rim: the sun makes it warmer/brighter, never dimmer
  return [Math.max(sun[0], base[0]), Math.max(sun[1], base[1]), Math.max(sun[2], base[2])];
}

/**
 * The direction toward the sun on the screen, a unit vector (x right, y down), from the hour's `L3`: the very position the scene gives its sun
 * (painted.ts: the sun light sits at the centre plus L3 x far), so the lit side of the edge is the side the figure's own shading is lit from.
 * The shadow's shear (`sl`, `sq`) is not read here: it is the lean of a drawn copy, not the sun's bearing, and its sign runs the other way.
 * Returns [0, 0] when the sun has no bearing.
 */
export function sunDirection(hour: Pick<Lit, 'L3'>): [number, number] {
  const [dx, dy] = hour.L3;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return [0, 0];
  return [dx / len, dy / len];
}

/**
 * How much an edge copy at offset index `i` faces the given direction: 1 = fully facing,
 * 0 = perpendicular, -1 = fully opposite. The dot product of the offset direction with the
 * light direction, normalised.
 */
function dotOf(i: number, lightDir: readonly [number, number]): number {
  const [ox, oy] = OFFSETS[i]!;
  const len = Math.hypot(ox, oy);
  return (ox * lightDir[0] + oy * lightDir[1]) / len;
}

/**
 * Pack an [r, g, b] triplet into a single tint number.
 */
export function packTint(rgb: readonly [number, number, number]): number {
  return (Math.round(Math.max(0, Math.min(255, rgb[0]))) << 16)
       | (Math.round(Math.max(0, Math.min(255, rgb[1]))) << 8)
       | Math.round(Math.max(0, Math.min(255, rgb[2])));
}

/**
 * Ensure the contrast against the ground is at least as strong as the base edge's.
 * Contrast is measured as the absolute difference in luminance.
 */
function floorContrast(
  tint: [number, number, number],
  ground: readonly [number, number, number],
  base: readonly [number, number, number],
): [number, number, number] {
  const lumaOf = (c: readonly [number, number, number]): number =>
    (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  const gLuma = lumaOf(ground);
  const baseLuma = lumaOf(base);
  const tintLuma = lumaOf(tint);
  const baseContrast = Math.abs(baseLuma - gLuma);
  const tintContrast = Math.abs(tintLuma - gLuma);
  if (tintContrast >= baseContrast - 1e-6) return tint;
  // Push the tint away from the ground until it reaches the base contrast
  if (gLuma < EDGE_SPLIT) {
    // Dark ground, rim is brighter: push tint brighter
    const need = gLuma + baseContrast;
    const scale = tintLuma > 1e-6 ? need / tintLuma : 1;
    return [
      Math.min(255, tint[0] * scale),
      Math.min(255, tint[1] * scale),
      Math.min(255, tint[2] * scale),
    ];
  }
  // Light ground, line is darker: push tint darker
  const need = gLuma - baseContrast;
  const scale = tintLuma > 1e-6 ? need / tintLuma : 0;
  return [tint[0] * scale, tint[1] * scale, tint[2] * scale];
}

/**
 * Compute the eight edge tints for the figure (or any sprite with an edge pass).
 *
 * @param sunDir  The sun direction as [dx, dy] toward the sun (screen space), or null for night with no pool.
 * @param sunColour  The hour's sun colour [r, g, b] (0-255 scale).
 * @param ground  The ground colour [r, g, b] under the figure's feet.
 * @param strength  How much of the light colour the sun side takes, 0 to 1 (the light's own strength); 1 by default.
 * @returns Eight packed tint values, one per edge copy, in the same order as OFFSETS.
 */
export function edgeTints(
  sunDir: readonly [number, number] | null,
  sunColour: readonly [number, number, number],
  ground: readonly [number, number, number],
  strength = 1,
): number[] {
  const base = baseEdgeRgb(ground);
  const baseTint = packTint(base);

  // No sun direction (night with no pool, or sun straight overhead): all copies get today's rule
  if (!sunDir || (Math.abs(sunDir[0]) < 1e-6 && Math.abs(sunDir[1]) < 1e-6)) {
    return Array(8).fill(baseTint) as number[];
  }

  const lit = sunEdgeRgb(ground, sunColour, strength);
  const result: number[] = [];
  for (let i = 0; i < 8; i++) {
    const dot = dotOf(i, sunDir);
    // dot > 0: facing sun → blend toward sun tint
    // dot < 0: facing away → keep base
    // dot = 0: perpendicular → keep base
    const t = Math.max(0, dot);
    const rgb: [number, number, number] = [
      base[0] + (lit[0] - base[0]) * t,
      base[1] + (lit[1] - base[1]) * t,
      base[2] + (lit[2] - base[2]) * t,
    ];
    // Floor rule: never lower contrast against the ground below the base
    const floored = floorContrast(rgb, ground, base);
    result.push(packTint(floored));
  }
  return result;
}

/**
 * Build edge tints from the current hour's lighting state.
 *
 * @param lit  The current hour's lighting (from litAt), or undefined before the first light.
 * @param ground  The ground colour under the figure's feet.
 * @param lanternDir  The direction toward the nearest lantern pool [dx, dy], or null if no pool is near.
 * @returns Eight packed tint values for the edge copies.
 */
export function edgeTintsFromHour(
  lit: Pick<Lit, 'L3' | 'sun'> | undefined,
  ground: readonly [number, number, number],
  lanternDir: readonly [number, number] | null,
): number[] {
  const flat = (): number[] => Array(8).fill(packTint(baseEdgeRgb(ground))) as number[];
  if (!lit) return flat();

  // By night the nearest lantern's pool is the light side; with no pool near, today's rule holds on every copy
  // (the caller passes a direction only while a pool is near: painted.ts does not yet, see the pull request)
  if (lanternDir && (Math.abs(lanternDir[0]) > 1e-6 || Math.abs(lanternDir[1]) > 1e-6)) {
    return edgeTints(lanternDir, LAMP_RGB, ground);
  }

  // By day: the sun's colour (its hue at full, its strength as the share it takes), from the side L3 points to.
  // The night's sun is a hundredth of a lit one, so its share is nil and the edge stays today's.
  const top = Math.max(lit.sun[0], lit.sun[1], lit.sun[2]);
  if (top < 1e-6) return flat();
  const colour: [number, number, number] = [(lit.sun[0] / top) * 255, (lit.sun[1] / top) * 255, (lit.sun[2] / top) * 255];
  return edgeTints(sunDirection(lit), colour, ground, Math.min(1, top));
}

/**
 * The night's edge (the owner's pick of 07.12, hub card figure-edge-0712: "B" at night, today's edge at noon): a dark outline all round, the ground's own colour at a quarter, taken through the
 * ground's night light. The edge copies are never lit by the engine while the lantern's pool multiplies them like the ground, so without that light a pale rim was multiplied up to a glare.
 * `night` is the night's depth, 0 by day (the day's tints come back as they are) to 1 at full night; between the two the edge goes from one to the other. `light` is the light on a flat patch of ground.
 */
export function nightEdge(tints: number[], ground: readonly [number, number, number], light: readonly [number, number, number], night: number): number[] {
  const k = Math.max(0, Math.min(1, night));
  if (k === 0) return tints;
  const dark = [0, 1, 2].map((c) => ground[c]! * 0.25 * Math.min(1, light[c]!)) as [number, number, number];
  return tints.map((t) => {
    const day = [(t >> 16) & 255, (t >> 8) & 255, t & 255];
    return packTint([0, 1, 2].map((c) => day[c]! + (dark[c]! - day[c]!) * k) as [number, number, number]);
  });
}
