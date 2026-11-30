/**
 * The shine of things that reflect light (valley, public #1030 round 2; the owner, 30.11: day and sunset are "missing a shine on objects that reflect light"; light rule L14).
 * A colour pass cannot make it: it needs a highlight that follows the sun, per material. Water already glitters (the ground shader's glitter road); this is the rest.
 *
 * Classes (the depth buffer's G channel, depth-blur.ts `DEPTH_CLASS`): glass, metal, wet stone, polished stone. Wood, bark, leaves, thatch, grass, cloth, dry rock and earth do not shine, and the metal
 * painted INTO a house (a bracket, a latch) cannot be told from the house and does not either: the plate is one picture.
 *
 * How it goes on the screen, with no new pass and no new art:
 * 1. Per reflective piece in view the CPU takes a small rectangle of the piece's own frame, the glint's place for the hour (`glintRect`): it slides along the piece with the sun's shear (the left in
 *    the morning, the middle at noon, the right in the evening) and falls down the piece as the sun falls, narrower toward the horizon. The piece is drawn again into the side buffer cropped to that
 *    rectangle with B 255 (painted-depth-blur.ts), so only the piece's own shape inside the rectangle is marked.
 * 2. The grade pass (grade-shader.ts) adds to the marked pixels, by the pixel's own brightness against its neighbourhood (the piece's bright texels and rims first, a flat face a little), in the
 *    sun's colour the way the water takes it (its mean and a quarter of its colour). The add is at most `SHINE_MAX_ADD` on a channel: under 12 L* at any source value.
 * 3. No sun, no sun glint: below the horizon or in a dim sun the gain is zero (the lit windows and lamps are light the valley makes, not reflections, and are not here).
 * The figure is drawn into the buffer after the pieces behind her with B 0, so she never takes a glint; a non-reflective piece is never marked.
 * This file is the numbers, the tables and the shader text; no Phaser here.
 */
import { DEPTH_CLASS } from './depth-blur';

/** The most a highlight adds to one channel of the graded colour (0..1). 0.09 moves no source value by more than 12 L* (a test walks the whole range). */
export const SHINE_MAX_ADD = 0.09;

/** How much each class gives of the cap: metal and glass are the sharpest, stone is a polish, wet stone a sparkle. */
export const SHINE_GAIN = { [DEPTH_CLASS.glass]: 1, [DEPTH_CLASS.metal]: 1, [DEPTH_CLASS.wetStone]: 0.7, [DEPTH_CLASS.stone]: 0.55 } as const;

/** Kit props that reflect, by the sprite's own name (the last part of its texture key). */
const KIT: Readonly<Record<string, number>> = {
  lantern_post: DEPTH_CLASS.metal,
  sign_hanging: DEPTH_CLASS.metal,
  sign_hanging_r: DEPTH_CLASS.metal,
  scale: DEPTH_CLASS.metal,
  chest: DEPTH_CLASS.metal,
  shop_window: DEPTH_CLASS.glass,
  jar_shelf: DEPTH_CLASS.glass,
  standing_stone: DEPTH_CLASS.stone,
  broken_statue: DEPTH_CLASS.stone,
  statue_head: DEPTH_CLASS.stone,
  well_old: DEPTH_CLASS.wetStone,
  well_old_b: DEPTH_CLASS.wetStone,
};

/** The class of a kit sprite by its texture key (`core/base-kit:props/lantern_post`); none for anything else, a plate piece included. */
export function kitShineClass(textureKey: string): number {
  const i = textureKey.lastIndexOf('/');
  return KIT[i < 0 ? textureKey : textureKey.slice(i + 1)] ?? DEPTH_CLASS.none;
}

/** The class of a piece of the plate by the picture's own index: rocks and snags that stand in the water (the `river` flag) and the well are wet stone; every other piece of the plate is none. */
export function plateShineClass(kind: string, river: boolean): number {
  if (kind === 'well') return DEPTH_CLASS.wetStone;
  if ((kind === 'rock' || kind === 'snag') && river) return DEPTH_CLASS.wetStone;
  return DEPTH_CLASS.none;
}

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lumaOf = (c: readonly number[]): number => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;

/** The sun's own strength for a shine, 0 to 1: nothing under the horizon or from a dim sun, most from a bright low sun (the water's rule `sparkleOf`, with a floor so the noon sun still gives some). */
export function shineStrength(elev: number, sun: readonly number[]): number {
  if (!(elev > 0.03)) return 0;
  return smooth(0.03, 0.2, elev) * smooth(0.08, 0.5, lumaOf(sun)) * (0.6 + 0.4 * (1 - clamp(elev)));
}

/** The share of the cap a class takes at an hour: the sun's strength times the class's own. */
export function shineGain(cls: number, elev: number, sun: readonly number[]): number {
  const g = (SHINE_GAIN as Readonly<Record<number, number>>)[cls];
  if (g === undefined) return 0;
  return clamp(g * shineStrength(elev, sun));
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where on a piece (`w` x `h` px of its own frame) the sun's glint lies at an hour, as a rectangle inside it, or null when the class does not shine or the sun is down. `sl` is the table's shear (the
 * sun's lean: negative in the morning, near 0 at noon, positive in the evening), `elev` its height. The middle runs from 0.12 to 0.88 of the width over the day's shear; the rows from the top at
 * a high sun to 0.6 down at a low one; it is wider at a high sun than at the horizon.
 */
export function glintRect(cls: number, w: number, h: number, sl: number, elev: number, up: boolean): Rect | null {
  if (!up || !(elev > 0.03)) return null;
  if ((SHINE_GAIN as Readonly<Record<number, number>>)[cls] === undefined) return null;
  const high = clamp(elev / 0.9);
  const uc = 0.5 + 0.38 * clamp(sl / 1.9, -1, 1);
  const hw = 0.1 + 0.1 * high;
  const vc = 0.7 - 0.45 * high;
  const hh = 0.17;
  const x0 = clamp(uc - hw);
  const x1 = clamp(uc + hw);
  const y0 = clamp(vc - hh);
  const y1 = clamp(vc + hh);
  return { x: x0 * w, y: y0 * h, w: (x1 - x0) * w, h: (y1 - y0) * h };
}

/** The glint's colour for the shader: the sun's mean and a quarter of its colour (the water's rule), scaled so its largest channel is 1. */
export function glintColour(sun: readonly number[]): [number, number, number] {
  const m = (sun[0]! + sun[1]! + sun[2]!) / 3;
  const c = [m + (sun[0]! - m) * 0.25, m + (sun[1]! - m) * 0.25, m + (sun[2]! - m) * 0.25];
  const top = Math.max(c[0]!, c[1]!, c[2]!, 1e-6);
  return [c[0]! / top, c[1]! / top, c[2]! / top];
}

/**
 * The shader's part: `shineAdd(uv, v, src)` adds the glint to the graded colour `v` where the side buffer marks one (B high, G the class). `uShine` is (the sun's strength, the glint's colour).
 * The pixel's own brightness against the mean of four neighbours in the frame decides where in the marked rectangle it shows: the piece's bright texels and rims first, a flat face a little.
 */
export const SHINE_GLSL = `
uniform vec4 uShine;
vec3 shineAdd (vec2 uv, vec3 v, vec4 src) {
  if (uShine.x <= 0.0) return v;
  vec4 d = texture2D(uDepth, uv);
  if (d.a < 0.5 || d.b < d.a * 0.5) return v;
  float cls = floor(d.g / d.a * 255.0 + 0.5);
  float cg = (cls == 3.0 || cls == 2.0) ? ${SHINE_GAIN[DEPTH_CLASS.metal].toFixed(2)} : (cls == 4.0 ? ${SHINE_GAIN[DEPTH_CLASS.wetStone].toFixed(2)} : ${SHINE_GAIN[DEPTH_CLASS.stone].toFixed(2)});
  vec2 px = vec2(uDepthOn.z, uDepthOn.w) * 3.0;
  float own = dot(src.a > 0.0 ? src.rgb / src.a : src.rgb, LUMA);
  vec4 n = texture2D(uMainSampler, uv + vec2(px.x, 0.0)) + texture2D(uMainSampler, uv - vec2(px.x, 0.0)) + texture2D(uMainSampler, uv + vec2(0.0, px.y)) + texture2D(uMainSampler, uv - vec2(0.0, px.y));
  float mean = dot(n.a > 0.0 ? n.rgb / n.a : n.rgb, LUMA);
  float gate = 0.25 + 0.75 * smoothstep(0.0, 0.05, own - mean);
  return min(v + uShine.yzw * (${SHINE_MAX_ADD.toFixed(3)} * uShine.x * cg * gate), vec3(1.0));
}
`;
