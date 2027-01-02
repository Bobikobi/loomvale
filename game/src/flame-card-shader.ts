import { FLAME_NOISE_SIDE } from './flame-card-field';
import { FLAME_COLOURS, FLAME_CONTRAST, FLAME_WOOD_REACH, LIVE_FLAME } from './flame-outline';

const { width, height, woodRow: foot, centre, split } = LIVE_FLAME;
export const FLAME_DATA_WIDTH = 1024;
export const FLAME_DATA_HEIGHT = 3;

const colours = FLAME_COLOURS.map(c => `(vec3(${c >> 16}.0, ${(c >> 8) & 255}.0, ${c & 255}.0) / 255.0)`);
const isFlame = colours.map(c => `distance(rgb, ${c}) < 0.005`).join(' || ');

/** A fragment of the existing quad, before its tint and lighting. The other samples are data, with no render target involved. */
export const FLAME_CARD_FS = `
uniform sampler2D uFlameNoise;
uniform sampler2D uFlameData;
uniform vec4 uFlameShape; // top, tall, low, cool
uniform vec4 uFlameAir;   // wind, eaten, wood from, wood to
uniform vec4 uFlamePhase; // broad, fine, reach, warp
uniform vec2 uFlameMotion; // charring, storm core taper (0 in calm)
uniform vec2 uFlameCover; // width and height of the night cover raster, or zero
const vec2 flameSize = vec2(${width}.0, ${height}.0);
const vec3 rim = ${colours[0]};
const vec3 red = ${colours[1]};
const vec3 orange = ${colours[2]};
const vec3 gold = ${colours[3]};
const vec3 pale = ${colours[4]};

float unit(float x) { return clamp(x, 0.0, 1.0); }
vec2 easeNoise(vec2 t) { return t * t * (3.0 - 2.0 * t); }
vec4 flameGrain(vec2 p) {
  return texture2D(uFlameNoise, (floor(p) + easeNoise(fract(p)) + 0.5) / ${FLAME_NOISE_SIDE}.0);
}
vec4 flameData(float col, float row) {
  return texture2D(uFlameData, (vec2(col, row) + 0.5) / vec2(${FLAME_DATA_WIDTH}.0, ${FLAME_DATA_HEIGHT}.0));
}
vec2 flameRow(float row) {
  vec4 d = floor(255.0 * flameData(row, 0.0) + 0.5);
  return d.rb + d.ga / 256.0;
}
vec2 flameAt(float up) {
  float row = floor(up);
  return mix(flameRow(row), flameRow(min(uFlameShape.x, row + 1.0)), fract(up));
}
bool hasFlameColour(vec3 rgb) { return ${isFlame}; }

bool flameCovered(vec2 uv) {
  vec2 cell = min(uFlameCover - 1.0, floor(uv * uFlameCover));
  float bit = cell.y * uFlameCover.x + cell.x;
  vec4 word = floor(255.0 * flameData(floor(bit / 32.0), 2.0) + 0.5);
  float channel = mod(floor(bit / 8.0), 4.0);
  float byte = channel < 1.0 ? word.r : channel < 2.0 ? word.g : channel < 3.0 ? word.b : word.a;
  return mod(floor(byte / exp2(mod(bit, 8.0))), 2.0) > 0.0;
}

bool flameSupported(vec2 cell) {
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 p = (cell + vec2(float(i), float(j)) + 0.5) / flameSize;
      if (p.x > 0.0 && p.y > 0.0 && p.x < 1.0 && p.y < 1.0 &&
          getTexture(vec2(p.x, 1.0 - p.y)).a > 0.0) return true;
    }
  }
  return false;
}

vec4 flameColour(vec4 coarse) {
  // The engine can adjust texCoord to the art grid. Use the original varying for the field.
  vec2 uv = vec2(outTexCoord.x, 1.0 - outTexCoord.y);
  vec2 pix = uv * flameSize - 0.5;
  vec2 cell = floor(uv * flameSize);
  vec2 woodCell = cell;
  if (uFlameCover.x > 0.0) {
    if (flameCovered(uv)) return vec4(0.0);
    // Match the cut canvas's nearest resample for the wood.
    vec2 cutUV = (floor(uv * uFlameCover) + 0.5) / uFlameCover;
    woodCell = floor(cutUV * flameSize);
    coarse = getTexture(vec2(cutUV.x, 1.0 - cutUV.y));
  }
  float wood = floor(255.0 * flameData(cell.x, 1.0).r + 0.5);
  if (woodCell.y >= ${split.row}.0 && coarse.a > 0.0 &&
      (!hasFlameColour(coarse.rgb) || woodCell.y >= floor(255.0 * flameData(woodCell.x, 1.0).r + 0.5))) return coarse;

  float from = uFlameAir.z;
  float to = uFlameAir.w;
  float up = max(0.0, ${foot}.0 - pix.y);
  if (uFlameShape.x < 0.0 || ${foot}.0 - pix.y >= uFlameShape.x ||
      (pix.y > ${foot}.5 && (wood > ${foot + FLAME_WOOD_REACH}.0 || pix.y > wood + 1.5 || pix.x < from + 2.5 || pix.x > to - 2.5)) ||
      ${foot}.5 - pix.y < 1.7 * max(0.0, max(from - pix.x, pix.x - to))) return vec4(0.0);

  vec2 row = flameAt(up);
  float halfWidth = max(0.001, row.y);
  float off = pix.x - row.x;
  float r = abs(off) / halfWidth;
  if (r > 2.0) return vec4(0.0);
  float low = uFlameShape.z;
  float gate = 0.0;
  if (low > 0.0) {
    float g = unit(2.4 * flameGrain(vec2((pix.x - ${centre}.0) / 2.7 + 102.0, uFlameMotion.x)).b - 0.6);
    gate = low * 2.2 * g * g * (3.0 - 2.0 * g);
  }
  float wind = uFlameAir.x;
  float spread = 1.0 + 0.45 * wind;
  float reach = 0.62 + 0.42 * unit(0.5 + 1.3 * (flameGrain(vec2(off / (3.7 * spread) + 40.0, uFlamePhase.z)).b - 0.5));
  float v = up / uFlameShape.y / reach;
  float rough = min(1.9, 0.2 + 1.55 * v + 0.6 * v * r) * uFlameAir.y;
  float body = 0.98 * (1.0 - r * sqrt(r)) + 0.55 * (1.0 - v) - 0.22 - 3.2 * max(0.0, v - 1.0)
    - gate * (0.35 + 0.65 * min(1.0, v * 2.0));
  float core = 0.0;
  if (uFlameMotion.y > 0.0) {
    float below = flameAt(max(0.0, up - 1.0)).x;
    float edge = max(0.0, max(pix.x - max(row.x, below), min(row.x, below) - pix.x));
    core = 0.66 - uFlameMotion.y * edge / halfWidth - 2.4 * max(0.0, up / uFlameShape.y - 0.73);
  }
  if (body + rough * 0.171 <= 0.0 && core <= 0.0) return vec4(0.0);
  float warp = 0.5 * flameGrain(vec2(off / 6.0 + 64.0, up / 9.0 + uFlamePhase.w)).a;
  float broad = flameGrain(vec2(off / (2.9 * spread) + 75.0 + warp, up / 15.0 + uFlamePhase.x)).r;
  float fine = flameGrain(vec2(off / 1.9 + 67.0, up / 6.5 + uFlamePhase.y)).g;
  float heat = max(core, body - rough * (0.82 * unit(0.5 + ${FLAME_CONTRAST} * (broad - 0.5)) + 0.18 * fine - 0.12) * 1.42);
  if (heat <= 0.0 || !flameSupported(cell)) return vec4(0.0);
  float high = up / 27.0;
  float cool = uFlameShape.w;
  vec3 rgb = heat > 0.97 + 0.45 * high + cool ? pale : heat > 0.62 + 0.22 * high + cool ? gold :
    heat > 0.21 + 0.5 * cool ? orange : heat > 0.06 || uFlameMotion.y > 0.0 ? red : rim;
  return vec4(rgb, 1.0);
}
`;
