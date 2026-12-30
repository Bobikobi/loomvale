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
 * How the meadow answers the everyday wind: outside a gust's stream it all but rests (`rest` of the wind there), inside one it bends by `trough` to `crest` of it, in waves `length` figure heights
 * apart that ride on the wind's own travel. `stream` is the wind at which a place begins to be in a stream and the wind at which it is wholly in it. A gale (`gale`: the wind's own lean, from an
 * everyday one to a storm's) takes the waves away and bends the meadow by the wind alone.
 */
export const REAL_WAVES = { rest: 0.25, trough: 0.5, crest: 0.95, length: 4.1, stream: [0.25, 0.8], gale: [1.1, 1.7] } as const;

/** Tip offset, projected height ratio and wind lightening. Wind is a vector on the ground. */
export const REAL_BEND = `
float realAnswer(float strong, vec2 ground, float air) {
  float wave = 0.5 + 0.5 * sin(6.2831853 * (ground.x + 0.22 * ground.y) / ${REAL_WAVES.length.toFixed(2)} + 1.3 * sin(ground.y / 1.7));
  float inside = smoothstep(${REAL_WAVES.stream[0].toFixed(2)}, ${REAL_WAVES.stream[1].toFixed(2)}, strong);
  float calm = mix(${REAL_WAVES.rest.toFixed(2)}, mix(${REAL_WAVES.trough.toFixed(2)}, ${REAL_WAVES.crest.toFixed(2)}, wave), inside);
  return mix(calm, 1.0, smoothstep(${REAL_WAVES.gale[0].toFixed(2)}, ${REAL_WAVES.gale[1].toFixed(2)}, air));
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
