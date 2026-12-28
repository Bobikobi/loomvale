/**
 * The meadow's numbers and its shader text (private #44 step A), kept apart from painted-meadow.ts so that code that needs no renderer (the unit tests, the bars' tools) can read them
 * without loading Phaser.
 */

/** the pass's numbers: the most plate px a pixel is moved, the rows in a band, the spread of the bands' lag behind the front (s) and the bend's ellipse (scene px) */
export const GRASS = { lean: 2, band: 3, lag: 0.9, rx: 64, ry: 40 } as const;

/**
 * The meadow as a change of texture coordinate, in the ground unit's own quad program (painted-meadow.ts adds it to the program's `texCoord` slot): where the unit's meadow mask is set, the
 * plate and its normal map are read from the pixel `shift` to the left, and only when that one is meadow too. A pixel the mask does not name is never moved; at a shift's edge the screen's linear filter can blend a neighbour texel (a few levels, DECISIONS 2026-12-17). With
 * `uAmp` 0 every pixel is the one the plate holds (the rest frame, `hold=grass`). The shift is the gust's: the same front the trees and the ground cover lean with, in whole plate px, in
 * bands of `band` rows that each lag the front a little; a walker pushes the meadow round her feet.
 *
 * The mask is stored with its bottom row at v = 0 (it is made from a flipped bitmap); the plate is stored either way, `uFlip` is 1 when its v = 0 is the bottom row. `uOn` 0 draws the unit as it is.
 */
function meadowShader(field: boolean): string {
  return `
uniform sampler2D uMask;
uniform vec2 uSize;
uniform vec2 uAt;
uniform float uTime;
uniform float uAmp;
uniform float uOn;
uniform float uFlip;
uniform vec3 uWind;
uniform vec3 uWave0;
uniform vec3 uWave1;
uniform vec3 uWave2;
uniform vec3 uFig;
uniform vec4 uBend;
const float TAU = 6.283185307;
float wave(vec3 w, float t) { return w.x * sin(TAU * t / w.y + w.z); }
float h1(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
float maskAt(float x, float rowB) { return texture2D(uMask, vec2((x + 0.5) / uSize.x, (rowB + 0.5) / uSize.y)).r; }
vec2 meadowCoord(vec2 tc) {
  if (uOn < 0.5) return tc;${field ? '\n  if (uFig.z <= 0.5 || uAmp <= 0.0) return tc;' : ''}
  vec2 px = floor(tc * uSize);
  float rowB = uFlip > 0.5 ? px.y : uSize.y - 1.0 - px.y;
  float inside = maskAt(px.x, rowB);
  if (uAmp <= 0.0 || inside < 0.5) return tc;
  vec2 sc = uAt + vec2(px.x, uSize.y - 1.0 - rowB);${field ? '\n  float shift = 0.0;' : `
  float band = floor(sc.y / ${GRASS.band}.0);
  float u = (sc.x * uWind.x + sc.y * uWind.y) / uWind.z + (h1(band) - 0.5) * ${GRASS.lag.toFixed(2)};
  float t = uTime - u;
  float g = wave(uWave0, t) + wave(uWave1, t) + wave(uWave2, t);
  float shift = (0.3 + 0.62 * g) * ${GRASS.lean}.0;`}
  vec2 d = (sc - uFig.xy) / uBend.xy;
  float q = 1.0 - length(d);
  if (q > 0.0 && uFig.z > 0.5) shift += (d.x >= 0.0 ? 1.0 : -1.0) * ${GRASS.lean}.0 * min(1.0, q * 1.5) * uBend.z;
  shift = floor(clamp(shift, -${GRASS.lean + 1}.0, ${GRASS.lean + 1}.0) * uAmp + 0.5);
  vec2 from = tc - vec2(shift / uSize.x, 0.0);
  if (shift == 0.0 || maskAt(px.x - shift, rowB) < 0.5) return tc;
  return from;
}
`;
}

export const GRASS_FS = meadowShader(false);
export const GRASS_FIELD_FS = meadowShader(true);
