import { SQUASH } from './ring';
import { galeShare, WIND_FRONTS } from './wind-field';

/** The meadow's recipe, shared by the page and the grass's worker. Every page grows it; `?grass=old` shows the grass before it, for a comparison. */
export const realGrassIn = (search: string): boolean => new URLSearchParams(search).get('grass') !== 'old';

/** tufts a chunk holds at most: the fullest of the valley grows 1,010 with nothing standing in it (real-grass.test.ts counts them; one over it would go missing) */
export const REAL_SLOT = 1024;
export const REAL_SPAN = 6;
export const REAL_MAX_HEIGHT = 15;
/** the widest square of meadow with no blade over it, art px: one this wide is given a tuft (painted-grass-edge.ts) */
export const REAL_HOLE = 4;
/** pictures of each tuft */
export const REAL_LOOKS = 4;
/** the least and the most brightness of a blade, a share of the ground's own colour */
export const REAL_VALUE = [0.57, 1.46] as const;
/** the light on a blade at its foot and at its tip */
export const REAL_RISE = [0.80, 1.19] as const;
const UP = 0.87;
const DEPTH = 0.5;

export function realHeight(base: number, distance: number): number {
  if (distance <= 0) return 0;
  const t = Math.min(1, (distance - 1) / 20);
  const near = t * t * (3 - 2 * t);
  return Math.max(3.2, Math.min(13.5, base * (0.55 + 0.45 * near))) - (1 - near) * 0.3;
}

export const realDensity = (height: number): number => Math.max(0.34, Math.min(0.8, 0.4 * (9 / height) ** 0.75));
export const realReach = (height: number): number => Math.max(2 / 3, Math.min(6.4, height * (0.26 + 0.017 * height)));
export const realPale = (height: number): number => Math.max(0.16, Math.min(0.27, 0.13 + 0.012 * height));

/** the heights a blade is stiff under and free over, art px: the shortest all but stand, so the ground never seems to crawl */
export const REAL_STIFF = { from: 3, free: 9, least: 0.04 } as const;
/**
 * How a blade bends from its tip: its half height goes with it by 0.5 to the power `calm` in the least wind, so it all but stands, and to the power 1 in a gale, where the whole blade leans from its foot.
 * `wind` is the bend (figure heights on the ground) where the one begins to turn into the other, and where it is done.
 */
export const REAL_CURVE = { calm: 4, wind: [0.35, 1.7] } as const;

const smooth = (from: number, to: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** The share of its reach a blade this tall bends by. */
export const realFree = (height: number): number => REAL_STIFF.least + (1 - REAL_STIFF.least) * smooth(REAL_STIFF.from, REAL_STIFF.free, height);
/** The share of its tip's way that a blade's half height goes, in a wind this strong. */
export const realJoint = (wind: number): number => 0.5 ** (REAL_CURVE.calm + (1 - REAL_CURVE.calm) * smooth(REAL_CURVE.wind[0], REAL_CURVE.wind[1], wind));

/** Where a blade's tip and its half height stand in a wind. The same sum as the shader's, for the checks. */
export function realPose(height: number, wx: number, wy: number): { x: number; y: number; high: number; joint: number; half: number } {
  const wind = Math.hypot(wx, wy);
  const joint = realJoint(wind);
  const part = height / UP / 2;
  const reach = realReach(height) * realFree(height);
  const limit = Math.min(reach, 0.9 * part / (1 - joint) / Math.max(wind, 1e-3));
  const x = wx * limit;
  const y = wy * limit;
  const way = Math.hypot(x, y);
  const low = UP * Math.sqrt(part * part - (joint * way) ** 2);
  return { x, y, high: Math.max(height * 0.1, low + UP * Math.sqrt(part * part - ((1 - joint) * way) ** 2) - DEPTH * y), joint, half: Math.max(height * 0.1, low - DEPTH * joint * y) };
}

/** how much farther than its share of the wind the meadow bends where a gale's wind is weakest; where the wind is at full strength it bends by the wind alone */
export const REAL_LIFT = 1.5;
/** the most two blades side by side differ while a front passes */
export const REAL_UNEVEN = 0.12;

/**
 * How far a blade bends for the wind at its place (`strong`, wind-field.ts: fronts on an everyday day, gusts in a gale), in a wind whose own lean is `lean`: nearly as one under a front, each blade by
 * its own share in a gale. The same sum as the shader's, for the checks.
 */
export function realShare(strong: number, lean: number, own: number): number {
  const k = galeShare(lean);
  return strong * ((1 - k) * (1 - REAL_UNEVEN * own) + k * (0.7 + 0.45 * own) * (REAL_LIFT + (1 - REAL_LIFT) * Math.min(1, strong)));
}

/**
 * The ring round the walker's feet, art px (she is 50 tall): blades within `near` of them reach no higher than `low` over her feet's row, the middle of her shin (one rooted before her may be taller
 * by as much as it stands lower), and come back to their own height by `far`. Before her the ring's depth is squashed as the ground's is; behind her, where a blade hides nothing of her, it is
 * `behind` times shallower than wide. Tall blades stand far apart, so a blade made lower is made wider, up to `wide` times, and still covers the ground between them. What a blade loses in height it
 * leans out from her legs, `out` art px for each it is lower and whole from `full` art px beside her, so the grass is pressed aside and not mown.
 */
export const REAL_RING = { low: 5, near: 14, far: 54, behind: 4, wide: 1.8, out: 1, full: 6 } as const;

/** A blade's height `x`, `y` art px from the walker's feet. The same sum as the shader's, for the cut on her legs and the checks. */
export function ringHeight(h: number, x: number, y: number): number {
  const t = Math.max(0, Math.min(1, (Math.hypot(x, y < 0 ? y * REAL_RING.behind : y / SQUASH) - REAL_RING.near) / (REAL_RING.far - REAL_RING.near)));
  const low = Math.min(h, REAL_RING.low + Math.max(0, y));
  return low + (h - low) * t * t * (3 - 2 * t);
}

const g = (n: number): string => n.toFixed(4);

/** Tip offset, projected height ratio and wind lightening; `joint`: the share of the tip's way the blade's half height goes, and that half's own height ratio. Wind is a vector on the ground. */
export const REAL_BEND = `
uniform vec3 uFeet;
float ringShare(float h, vec2 off) {
  float back = smoothstep(${g(REAL_RING.near)}, ${g(REAL_RING.far)}, length(off * vec2(1.0, off.y < 0.0 ? ${g(REAL_RING.behind)} : ${g(1 / SQUASH)})));
  return mix(1.0, mix(min(1.0, (${g(REAL_RING.low)} + max(0.0, off.y)) / h), 1.0, back), uFeet.z);
}
float ringLean(float lost, vec2 off) {
  vec2 way = off * vec2(1.0, ${g(1 / SQUASH)});
  return ${g(REAL_RING.out)} * lost * way.x / max(length(way), ${g(REAL_RING.full)});
}
vec2 realWind(vec2 signal, float strong, float lean, float own) {
  float gale = (0.7 + 0.45 * own) * mix(${g(REAL_LIFT)}, 1.0, min(1.0, strong));
  return signal * mix(1.0 - ${g(REAL_UNEVEN)} * own, gale, smoothstep(${g(WIND_FRONTS.gale[0])}, ${g(WIND_FRONTS.gale[1])}, lean));
}
float bladeFree(float h) {
  return mix(${g(REAL_STIFF.least)}, 1.0, smoothstep(${g(REAL_STIFF.from)}, ${g(REAL_STIFF.free)}, h));
}
vec3 bendBlade(float h, vec2 wind, out vec2 joint) {
  float own = bladeFree(h);
  float reach = clamp(h * (0.26 + 0.017 * h), 2.0 / 3.0, 6.4) * own;
  float pale = clamp(0.13 + 0.012 * h, 0.16, 0.27) * own;
  float force = length(wind);
  joint.x = exp2(-mix(${g(REAL_CURVE.calm)}, 1.0, smoothstep(${g(REAL_CURVE.wind[0])}, ${g(REAL_CURVE.wind[1])}, force)));
  float part = 0.5 * h / ${UP};
  vec2 tip = wind * min(reach, 0.90 * part / (1.0 - joint.x) / max(force, 0.001));
  float way = length(tip);
  float low = ${UP} * sqrt(part * part - joint.x * joint.x * way * way);
  float high = low + ${UP} * sqrt(part * part - (1.0 - joint.x) * (1.0 - joint.x) * way * way) - ${DEPTH} * tip.y;
  joint.y = max(0.10, (low - ${DEPTH} * joint.x * tip.y) / h) * 2.0;
  return vec3(tip.x, max(0.10, high / h), 1.0 + pale * min(force, 1.0));
}
`;
