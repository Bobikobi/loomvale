/** The meadow's recipe, shared by the page and the grass's worker. Every page grows it; `?grass=old` shows the grass before it, for a comparison. */
export const realGrassIn = (search: string): boolean => new URLSearchParams(search).get('grass') !== 'old';

export const REAL_SLOT = 1280;
export const REAL_SPAN = 6;
export const REAL_MAX_HEIGHT = 15;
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

export function realPose(height: number, wx: number, wy: number): { x: number; y: number; high: number } {
  const long = height / UP;
  const reach = realReach(height);
  const limit = Math.min(reach, 0.90 * long / Math.max(Math.hypot(wx, wy), 1e-3));
  const x = wx * limit;
  const y = wy * limit;
  return { x, y, high: Math.max(height * 0.1, UP * Math.sqrt(long * long - x * x - y * y) - DEPTH * y) };
}

/**
 * How the meadow answers the everyday wind: broad soft fronts pass over it, each long across the wind, and between them it all but rests. They read the one wind's own state, its heading, its strength
 * and the ground it has travelled, and nothing of its smaller gusts. Lengths are figure heights: `apart` from one front to the next along the wind, `bow` how far a front's line bends over `span`
 * of its length. `rise` and `fall` are the shares of `apart` a front's leading and trailing edge take, `rest` and `full` the bend between fronts and at the height of one, `uneven` the most two
 * blades side by side differ. In a gale (`gale`: the wind's own lean, from an everyday one to a storm's) the meadow follows the wind point by point instead.
 */
export const REAL_FRONTS = { apart: 7.5, bow: 0.6, span: 5, slant: 0.24, rise: 0.24, fall: 0.46, still: 0.26, rest: 0.04, full: 0.72, uneven: 0.12, gale: [1.1, 1.7] } as const;

/** How far a front is over a place: 0 between two, 1 at the height of one. The same sum as the shader's, for the checks. */
export function realFront(x: number, y: number): number {
  const f = REAL_FRONTS;
  const [c, s] = [Math.cos(f.slant), Math.sin(f.slant)];
  const at = (x * c + y * s + f.bow * Math.sin((y * c - x * s) / f.span)) / f.apart;
  const p = at - Math.floor(at);
  const ease = (a: number, b: number): number => { const t = Math.max(0, Math.min(1, (p - a) / (b - a))); return t * t * (3 - 2 * t); };
  return ease(f.still, f.still + f.fall) * (1 - ease(1 - f.rise, 1));
}

const g = (n: number): string => n.toFixed(4);

/** how much farther than its share of the wind the meadow bends where a gale's wind is weakest; where the wind is at full strength it bends by the wind alone */
export const REAL_LIFT = 1.5;

/** How far a blade bends under the wind at its place (`strong`), in a wind whose own lean is `lean` and with a front this far over it. The same sum as the shader's, for the checks. */
export function realShare(strong: number, lean: number, front: number, own: number): number {
  const f = REAL_FRONTS;
  const t = Math.max(0, Math.min(1, (lean - f.gale[0]) / (f.gale[1] - f.gale[0])));
  const calm = Math.min(1, lean) * (f.rest + (f.full - f.rest) * front) * (1 - f.uneven * own);
  const gale = (0.7 + 0.45 * own) * (REAL_LIFT + (1 - REAL_LIFT) * Math.min(1, strong)) * strong;
  return calm + (gale - calm) * t * t * (3 - 2 * t);
}

/** Tip offset, projected height ratio and wind lightening. Wind is a vector on the ground. */
export const REAL_BEND = `
float realFront(vec2 ground) {
  float along = dot(ground, vec2(${g(Math.cos(REAL_FRONTS.slant))}, ${g(Math.sin(REAL_FRONTS.slant))}));
  float across = dot(ground, vec2(${g(-Math.sin(REAL_FRONTS.slant))}, ${g(Math.cos(REAL_FRONTS.slant))}));
  float p = fract((along + ${g(REAL_FRONTS.bow)} * sin(across / ${g(REAL_FRONTS.span)})) / ${g(REAL_FRONTS.apart)});
  return smoothstep(${g(REAL_FRONTS.still)}, ${g(REAL_FRONTS.still + REAL_FRONTS.fall)}, p) * (1.0 - smoothstep(${g(1 - REAL_FRONTS.rise)}, 1.0, p));
}
vec2 realWind(vec2 signal, vec2 ground, vec4 way, float own) {
  vec2 calm = way.xy * min(1.0, way.w) * mix(${g(REAL_FRONTS.rest)}, ${g(REAL_FRONTS.full)}, realFront(ground)) * (1.0 - ${g(REAL_FRONTS.uneven)} * own);
  return mix(calm, (0.7 + 0.45 * own) * mix(${g(REAL_LIFT)}, 1.0, min(1.0, length(signal))) * signal, smoothstep(${g(REAL_FRONTS.gale[0])}, ${g(REAL_FRONTS.gale[1])}, way.w));
}
vec3 bendBlade(float h, vec2 wind) {
  float reach = clamp(h * (0.26 + 0.017 * h), 2.0 / 3.0, 6.4);
  float pale = clamp(0.13 + 0.012 * h, 0.16, 0.27);
  float bladeLength = h / ${UP};
  vec2 tip = wind * reach;
  tip *= min(1.0, 0.90 * bladeLength / max(length(tip), 0.001));
  float high = ${UP} * sqrt(bladeLength * bladeLength - dot(tip, tip)) - ${DEPTH} * tip.y;
  return vec3(tip.x, max(0.10, high / h), 1.0 + pale * min(length(wind), 1.0));
}
`;
