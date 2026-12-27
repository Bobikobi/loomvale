/**
 * The night pool's body light on the GPU (track #1204; DECISIONS 2026-12-18, the GPU body light): a body's texels lit in a fragment shader from the same sheet, normal map,
 * lights and colour tables the CPU fill reads (pool-casters.ts rasterCaster, readyLights, lightBody, casterTexel, glowTexel, glassTexel, warmerTexel, kneeTexel with the
 * evening's grade). Its own WebGL2 context; the texels are read back into the body's canvas texture. Read back it is slower than the CPU fill (readPixels waits for the
 * GPU, about 4-5 ms a body), so the pool takes it only under `hold=gpubody` (DECISIONS 2026-12-18); the speed comes when it draws in the game's own context with no
 * readback. The CPU fill stays the oracle (`compareTexels`, the browser test e2e/gpu-parity.ts) and the fallback (no WebGL2, no float targets, a lost context, a failed check).
 */
import { CASTER_LIGHT, GLASS, bodyHigh, bodyMean } from './light';
import type { CasterRaster, CasterView, ReadyLight, SheetMaps } from './pool-casters';
import { KNEE, glowTexel } from './pool-casters';
import { SQUASH } from './ring';
import { type GradeRow, type GradeTop, FOAM_WARM, LUMA, SECOND_CENTRES_DEG, SECOND_HALF_DEG, WATER_BAND } from './grade-shader';

const MAX_LIGHTS = 32;
const { near: NEAR, foam: FOAM, shallow: SHALLOW } = WATER_BAND;
const COS = (deg: number): string => Math.cos((deg * Math.PI) / 180).toFixed(9);
/** the GPU timings kept for a measure (a run's first fills): the list never grows past it */
const GPU_MS_KEPT = 5000;
const PIECE_RIM = 2;
const TAP_AT = [0.15, 0.5, 0.85] as const;

const VS = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

/** One texel of the body: its mask, relief normal and palest colour from the sheet (rasterCaster), then its share of the lights (lightCaster), coloured (casterTexel) and held under white (kneeTexel). */
const FS = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
precision highp isampler2D;
uniform usampler2D uAlpha;  // aw x ah, the sheet's alpha
uniform usampler2D uNormal; // nw x nh RGBA
uniform usampler2D uColour; // aw x ah RGB, the sheet's colours as coloursOf lists them
uniform isampler2D uCol;    // w x 3: the sheet column under texel column i at tap t, -1 off the body
uniform isampler2D uRow;    // h x 3
uniform sampler2D uTable;   // per light (row), its smooth level at every quarter art px
uniform usampler2D uLut;    // per light (row), its colour per 1/255 of a share
uniform sampler2D uSum;     // 1 x 1: the body's sum of top and of share (pass 2)
uniform int uPass;          // 1: share and top; 2: the texel
uniform ivec2 uOrigin;      // the raster's corner, art px of the land
uniform ivec2 uSize;
uniform int uFoot;
uniform bool uLying;
uniform bool uFlip;
uniform bool uFull;
uniform ivec2 uA;           // aw, ah
uniform ivec2 uN;           // nw, nh
uniform bool uHasColour;
uniform int uLights;
uniform vec4 uL[${MAX_LIGHTS}];   // x, y, gx, gy
uniform vec4 uL2[${MAX_LIGHTS}];  // gh, dc, mean, table length
uniform float uLutMax;
uniform vec3 uBase;
uniform float uPasses;
uniform vec4 uT;            // relief, gain, low, high
uniform float uMean;        // the body's mean over the plain levels (CASTER_LIGHT.mean)
uniform float uSkin;        // how far an elf's bare skin shines by itself (skinTexel)
uniform float uGlow1;       // how far the body is the light itself (lightBody, its glow)
uniform vec2 uFo;           // foLow, foHigh
uniform bool uGOn;          // the evening's grade (grade-shader.ts gradeTopOf at the figure, pool 1)
uniform vec3 uGM0;
uniform vec3 uGM1;
uniform vec3 uGM2;
uniform vec4 uGC;           // 1 / gamma, contrast, sat, k
uniform vec3 uGS;           // shadow
uniform vec3 uGH;           // light
uniform float uGUp;
uniform float uGCalm;       // top.below(KNEE.from), worked out once on the CPU
uniform bool uGTurned;
uniform vec3 uGHue;
uniform vec3 uGChroma;
uniform vec3 uGWater;       // the water's band: its share, the turn's cosine and sine times the gain
uniform vec3 uGWaterDir;    // its middle's direction, and the low sun on the water
uniform vec4 uL3[${MAX_LIGHTS}];  // own kind (0, 1 post, 2 window), fy, base length, glass top
uniform vec4 uL4[${MAX_LIGHTS}];  // glass half w, half h, mid row, mid column
uniform vec4 uL5[${MAX_LIGHTS}];  // sideways fall-off
uniform bool uRim;
uniform usampler2D uFlags;  // aw x ah: 4 a flame's pixel (glow), 1 or 2 a lamp's glass (2 its heart), 16 an elf's bare skin
uniform bool uHasFlags;
uniform isampler2D uFeet;   // aw x ah: each pixel's ground row from the body's foot, and the part it belongs to (SheetMaps.rows)
uniform bool uHasFeet;
uniform highp sampler2D uParts;   // parts x (lights + 1): each part's centre distance and mean shade a light; the last row the columns it spans (r.bodies)
uniform bool uGlassOn;
uniform vec3 uTint;
uniform float uBurn;
uniform vec3 uBaseNight;    // the night's light the glass is lit over (the pool's base, not the drawn body's white)
uniform vec3 uGlow;         // glowTexel's bytes
uniform sampler2D uKeep;    // (w x n) x h: the share each light keeps under her shade
uniform bool uHasKeep;
out vec4 o;

float jsRound(float x) { return floor(x + 0.5); }

const vec3 LUMA = vec3(${LUMA[0]}, ${LUMA[1]}, ${LUMA[2]});
float c01(float x) { return min(1.0, max(0.0, x)); }
float smoothJ(float e0, float e1, float x) { float t = c01((x - e0) / (e1 - e0)); return t * t * (3.0 - 2.0 * t); }
float gcurve(float x) { float y = pow(c01(x), uGC.x); return y + (y * y * (3.0 - 2.0 * y) - y) * uGC.y; }
vec3 gsecondary(vec3 v) {
  float l = dot(v, LUMA);
  float a = (v.r - l) / 0.587;
  float b = (l - v.b) / 0.587;
  float ch = sqrt(a * a + b * b);
  float dx = a / max(ch, 1e-5);
  float dy = b / max(ch, 1e-5);
  float cosw = ${Math.cos((SECOND_HALF_DEG * Math.PI) / 180).toFixed(9)};
  float rot = 0.0;
  float gain = 0.0;
  for (int k = 0; k < 3; k++) {
    float rad = (k == 0 ? ${SECOND_CENTRES_DEG[0]}.0 : k == 1 ? ${SECOND_CENTRES_DEG[1]}.0 : ${SECOND_CENTRES_DEG[2]}.0) * ${(Math.PI / 180).toFixed(12)};
    float w = smoothJ(cosw, 1.0, dx * cos(rad) + dy * sin(rad));
    rot += w * (uGHue[k] * ${(Math.PI / 180).toFixed(12)});
    gain += w * (uGChroma[k] - 1.0);
  }
  float gate = smoothJ(0.000225, 0.0036, ch * ch);
  rot *= gate;
  gain = 1.0 + gain * gate;
  float a2 = gain * (cos(rot) * a - sin(rot) * b);
  float b2 = gain * (sin(rot) * a + cos(rot) * b);
  float r = l + 0.587 * a2;
  float bl = l - 0.587 * b2;
  float g = (l - LUMA.r * r - LUMA.b * bl) / LUMA.g;
  return vec3(c01(r), c01(g), c01(bl));
}
// the water's band (grade-shader.ts waterBand): keyed on the source colour
vec3 gwater(vec3 c, vec3 v) {
  float lc = dot(c, LUMA);
  float a = (c.r - lc) / 0.587;
  float b = (lc - c.b) / 0.587;
  float ch2 = a * a + b * b;
  float n = sqrt(max(ch2, 1e-7));
  float water = smoothJ(${COS(WATER_BAND.halfDeg)}, ${COS(WATER_BAND.fullDeg)}, (a * uGWaterDir.x + b * uGWaterDir.y) / n);
  float strong = smoothJ(${(WATER_BAND.strong[0] ** 2).toFixed(6)}, ${(WATER_BAND.strong[1] ** 2).toFixed(6)}, ch2 / max(lc * lc, 1e-5));
  water *= strong + (1.0 - strong) * uGWaterDir.z;
  float nearK = smoothJ(${COS(NEAR.halfDeg)}, ${COS(NEAR.fullDeg)}, (a * (${COS(NEAR.centreDeg)}) + b * (${COS(NEAR.centreDeg - 90)})) / n);
  float foam = smoothJ(${FOAM.luma[0].toFixed(3)}, ${FOAM.luma[1].toFixed(3)}, lc) * (1.0 - smoothJ(${(FOAM.chroma[0] ** 2).toFixed(6)}, ${(FOAM.chroma[1] ** 2).toFixed(6)}, ch2));
  float shallow = uGWaterDir.z * smoothJ(${SHALLOW.luma[0].toFixed(3)}, ${SHALLOW.luma[1].toFixed(3)}, lc) * (1.0 - smoothJ(${(SHALLOW.chroma[0] ** 2).toFixed(6)}, ${(SHALLOW.chroma[1] ** 2).toFixed(6)}, ch2));
  float w = uGWater.x * max(water, nearK * max(foam, shallow)) * smoothJ(0.000225, 0.0036, ch2);
  float l = dot(v, LUMA);
  float pale = smoothJ(${WATER_BAND.pale[0].toFixed(3)}, ${WATER_BAND.pale[1].toFixed(3)}, l);
  float warm = uGWaterDir.z * pale * l;
  float r = l + 0.587 * (1.0 - pale) * (uGWater.y * a - uGWater.z * b) + warm * ${FOAM_WARM[0].toFixed(9)};
  float bl = l - 0.587 * (1.0 - pale) * (uGWater.z * a + uGWater.y * b) - warm * ${FOAM_WARM[1].toFixed(9)};
  vec3 t = vec3(c01(r), c01((l - LUMA.r * r - LUMA.b * bl) / LUMA.g), c01(bl));
  return v + (t - v) * w;
}
float gtop(vec3 p) {
  vec3 v = vec3(gcurve(dot(uGM0, p)), gcurve(dot(uGM1, p)), gcurve(dot(uGM2, p)));
  float l0 = dot(v, LUMA);
  v = l0 + (v - l0) * uGC.z;
  float l = c01(dot(v, LUMA));
  float dark = (1.0 - l) * (1.0 - l);
  float lit = l * l;
  v = vec3(c01(v.r + uGS.r * dark + uGH.r * lit), c01(v.g + uGS.g * dark + uGH.g * lit), c01(v.b + uGS.b * dark + uGH.b * lit));
  if (uGTurned) v = gsecondary(v);
  if (uGWater.x > 0.0) v = gwater(p, v);
  vec3 u = vec3(c01(v.r * uGUp), c01(v.g * uGUp), c01(v.b * uGUp));
  vec3 mm = p + (u - p) * uGC.w;
  return max(mm.r, max(mm.g, mm.b));
}


int under(int i, int j, int a, int b) {
  int px = texelFetch(uCol, ivec2(i, a), 0).r;
  int py = texelFetch(uRow, ivec2(j, b), 0).r;
  if (px < 0 || py < 0) return -1;
  if (texelFetch(uAlpha, ivec2(px, py), 0).r < 128u) return -1;
  return py * uA.x + px;
}

float lift(float byte) { return pow(1.0 + byte / 255.0, uPasses); }
float backLift(float l, float k) { return min(255.0, max(0.0, jsRound(255.0 * (pow(max(1.0, l * k), 1.0 / uPasses) - 1.0)))); }

int atOf(int i, int j) {
  int at = under(i, j, 1, 1);
  if (at < 0) at = under(i, j, 0, 0);
  if (at < 0) at = under(i, j, 2, 0);
  if (at < 0) at = under(i, j, 0, 2);
  if (at < 0) at = under(i, j, 2, 2);
  return at;
}

// a painted piece's rim (rimOf): within ${PIECE_RIM} art px (four-way steps) of the raster's edge or of a texel off the body
bool onRim(int i, int j) {
  for (int dj = -${PIECE_RIM}; dj <= ${PIECE_RIM}; dj++)
    for (int di = -${PIECE_RIM}; di <= ${PIECE_RIM}; di++) {
      int dd = abs(di) + abs(dj);
      if (dd == 0 || dd > ${PIECE_RIM}) continue;
      int a = i + di;
      int b = j + dj;
      if (a < 0 || b < 0 || a >= uSize.x || b >= uSize.y || atOf(a, b) < 0) return true;
    }
  return false;
}

void main() {
  int i = int(gl_FragCoord.x);
  int j = int(gl_FragCoord.y);
  int at = atOf(i, j);
  if (at < 0) { o = vec4(0.0); return; }
  int px = at % uA.x;
  int py = at / uA.x;
  int nx = min(uN.x - 1, uFull ? px : px >> 1);
  int ny = min(uN.y - 1, uFull ? py : py >> 1);
  uvec4 nm = texelFetch(uNormal, ivec2(nx, ny), 0);
  vec3 n = vec3(float(nm.r), float(nm.g), float(nm.b)) / 127.5 - 1.0;
  if (uFlip) n.x = -n.x;
  // the night's relief normal (reliefOf)
  vec3 rn = vec3(n.x * uT.x, n.y * uT.x, n.z);
  float rl = length(rn);
  rn = rl > 0.0 ? rn / rl : rn;
  float sx = float(uOrigin.x + i);
  float sy = float(uOrigin.y + j);
  float foot = float(uFoot);
  int part = -1;
  if (uHasFeet) {
    ivec2 f = texelFetch(uFeet, ivec2(px, py), 0).rg;
    foot += float(f.r);
    part = f.g;
  }
  float levels[${MAX_LIGHTS}];
  float top = 0.0;
  float wsum = 0.0;
  float ssum = 0.0;
  float top0 = 0.0;
  float wsum0 = 0.0;
  float ssum0 = 0.0;
  // a texel on any lit window's glass or frame ring keeps the ground's light from every window of the house (lightCaster's rung)
  bool rung = false;
  for (int l = 0; l < ${MAX_LIGHTS}; l++) {
    if (l >= uLights) break;
    vec4 O = uL3[l];
    vec4 W = uL4[l];
    if (O.x == 2.0 && abs(sx + 0.5 - W.w) < W.x + 1.0 && abs(sy + 0.5 - W.z) < W.y + 1.0) { rung = true; break; }
  }
  for (int l = 0; l < ${MAX_LIGHTS}; l++) {
    levels[l] = 0.0;
    if (l >= uLights) break;
    vec4 L = uL[l];
    vec4 L2 = uL2[l];
    vec4 O = uL3[l];   // own: 0 none, 1 a lamp's post, 2 a window's house; fy; base table length; the glass's top
    vec4 W = uL4[l];   // the glass's half size, its middle row and column
    float dx = sx + 0.5 - L.x;
    float ground = uLying ? (sy + 0.5 - L.y) / ${SQUASH.toFixed(6)} : (foot - L.y) / ${SQUASH.toFixed(6)} + (sy + 0.5 - foot);
    float lev;
    float lev0;
    if (O.x == 2.0) {
      float qb = jsRound(sqrt(dx * dx + ground * ground) * 4.0);
      float below = qb < O.z ? texelFetch(uTable, ivec2(int(qb), uLights + l), 0).r : 0.0;
      float wy = sy + 0.5 - O.y;
      float side = abs(sx + 0.5 - W.w);
      float fade = min(1.0, max(0.0, (sy + 0.5 - O.w - max(0.0, side - W.x - 1.0)) / max(1.0, W.y)));
      float ox = dx * uL5[l].x;
      float qo = jsRound(sqrt(ox * ox + wy * wy) * 4.0);
      float mine = rung ? 0.0 : fade * (qo < L2.w ? texelFetch(uTable, ivec2(int(qo), l), 0).r : 0.0);
      lev = max(mine, below);
      lev0 = below;
    } else {
      float py2 = O.x == 1.0 ? sy + 0.5 - O.y : ground;
      float q = jsRound(sqrt(dx * dx + py2 * py2) * 4.0);
      lev = q < L2.w ? texelFetch(uTable, ivec2(int(q), l), 0).r : 0.0;
      lev0 = lev;
    }
    levels[l] = lev;
    if (lev <= 0.0) continue;
    // shadeOf: a half Lambert times the fall-off across the body
    float lx = L.z - sx;
    float ly = uLying ? sy - L.w : L2.x - (foot - sy);
    float lz = uLying ? L2.x : L.w - foot;
    float d = sqrt(lx * lx + ly * ly + lz * lz);
    if (d == 0.0) d = 1.0;
    vec2 dcm = part < 0 ? L2.yz : texelFetch(uParts, ivec2(part, l), 0).rg;
    float qq = dcm.x / d;
    float fo = max(uFo.x, min(uFo.y, qq * qq));
    float shade = fo * (0.5 + 0.5 * ((rn.x * lx + rn.y * ly + rn.z * lz) / d));
    top = max(top, lev);
    wsum += lev * dcm.y;
    ssum += lev * shade;
    if (lev0 > 0.0) {
      top0 = max(top0, lev0);
      wsum0 += lev0 * dcm.y;
      ssum0 += lev0 * shade;
    }
  }
  float share = wsum <= 1e-6 ? top : top * max(uT.z, min(uT.w, 1.0 + uT.y * (ssum / wsum - 1.0)));
  // the body's sums are of the plain levels (without a window's own light), as lightBody holds them
  if (uPass == 1 && part == 0) { o = vec4(top0, top0, 0.0, 1.0); return; }
  if (uPass == 1) { o = vec4(top0, wsum0 <= 1e-6 ? top0 : top0 * max(uT.z, min(uT.w, 1.0 + uT.y * (ssum0 / wsum0 - 1.0))), float(part), 1.0); return; }
  if (uRim && onRim(i, j)) { o = vec4(0.0); return; }
  // baked ground lies in the pool as the ground beside it: the level, turned by nothing (lightCaster)
  if (part == 0) share = top;
  vec4 sum = texelFetch(uSum, ivec2(max(part, 0), 0), 0);
  if (part != 0 && sum.y > 1e-6) share *= sum.x / sum.y * uMean;
  if (uGlow1 > 0.0) share = share * (1.0 - uGlow1) + uGlow1;
  uint flags = uHasFlags ? texelFetch(uFlags, ivec2(px, py), 0).r : 0u;
  vec3 t;
  if ((flags & 4u) != 0u) t = uGlow;
  else {
    // casterTexel: every light at its own level, turned as the share turns the brightest, the brightest per channel; her shade on the body keeps a share of each (bodyKeep)
    if (top <= 0.0) t = vec3(0.0);
    else {
      float turn = share / top;
      uvec3 c = uvec3(0u);
      for (int l = 0; l < ${MAX_LIGHTS}; l++) {
        if (l >= uLights) break;
        float lev = levels[l];
        if (lev <= 0.0) continue;
        float kp = uHasKeep ? texelFetch(uKeep, ivec2(i * uLights + l, j), 0).r : 1.0;
        int qi = int(jsRound(min(uLutMax, lev * turn * kp) * 255.0));
        c = max(c, texelFetch(uLut, ivec2(qi, l), 0).rgb);
      }
      t = vec3(c);
    }
  }
  if (uHasColour && (flags & 4u) == 0u) {
    // the palest of the sheet's pixels the texel shows
    vec3 pc = vec3(texelFetch(uColour, ivec2(px, py), 0).rgb);
    for (int e = 0; e < 4; e++) {
      int a = e == 1 || e == 3 ? 2 : 0;
      int b = e >= 2 ? 2 : 0;
      int u = under(i, j, a, b);
      if (u < 0) continue;
      pc = max(pc, vec3(texelFetch(uColour, ivec2(u % uA.x, u / uA.x), 0).rgb));
    }
    pc /= 255.0;
    uint glass = flags & 3u;
    if (uGlassOn && glass != 0u) {
      // a lamp's lit glass (glassTexel): its heart as painted, the rest the warmer of its lit painting and the light's colour (warmerTexel)
      float luma = 0.299 * pc.r + 0.587 * pc.g + 0.114 * pc.b;
      vec3 night = pc * uBaseNight;
      vec3 lit = glass == 2u ? pc : min(vec3(1.0), luma * ${GLASS.gain.toFixed(6)} * uTint);
      vec3 want = night + (lit - night) * uBurn;
      vec3 g = vec3(backLift(want.r, 1.0 / max(1e-3, night.r)), backLift(want.g, 1.0 / max(1e-3, night.g)), backLift(want.b, 1.0 / max(1e-3, night.b)));
      if (glass == 2u) t = g;
      else {
        float wa = pc.r * uBaseNight.r * lift(t.r) - pc.b * uBaseNight.b * lift(t.b);
        float wb = pc.r * uBaseNight.r * lift(g.r) - pc.b * uBaseNight.b * lift(g.b);
        if (wb > wa) t = g;
      }
    }
    // an elf's bare skin shines by itself (skinTexel)
    if (uSkin > 0.0 && (flags & 16u) != 0u) {
      vec3 s3 = vec3(lift(t.r), lift(t.g), lift(t.b)) * (1.0 - uSkin) + vec3(lift(uGlow.r), lift(uGlow.g), lift(uGlow.b)) * uSkin;
      t = vec3(backLift(s3.r, 1.0), backLift(s3.g, 1.0), backLift(s3.b, 1.0));
    }
    // the knee (kneeTexel), with the evening's grade
    vec3 l3 = vec3(lift(t.r), lift(t.g), lift(t.b));
    vec3 p3 = pc * uBase * l3;
    float most = max(p3.r, max(p3.g, p3.b));
    float from = ${KNEE.from.toFixed(6)};
    float m = most <= (uGOn ? uGCalm : from) ? 0.0 : uGOn ? gtop(p3) : most;
    if (m > from) {
      float room = ${(KNEE.top - KNEE.from).toFixed(6)};
      float want = from + room * (1.0 - exp(-(m - from) / room));
      float k = want / m;
      if (uGOn) {
        // kneeTexel's false position (Illinois) on the lift's scale between the unlifted body and the light now
        vec3 qv = p3 / l3;
        float a = 1.0 / max(l3.r, max(l3.g, l3.b));
        float fa = gtop(qv * max(vec3(1.0), l3 * a)) - want;
        k = a;
        if (fa < 0.0) {
          float b = 1.0;
          float fb = m - want;
          int side = 0;
          for (int it = 0; it < 8; it++) {
            float sv = (a * fb - b * fa) / (fb - fa);
            float fs = gtop(qv * max(vec3(1.0), l3 * sv)) - want;
            if (fs <= 0.0) {
              a = sv;
              fa = fs;
              if (side == 1) fb /= 2.0;
              side = 1;
              if (fs > -${(0.25 / 255).toFixed(9)}) break;
            } else {
              b = sv;
              fb = fs;
              if (side == -1) fa /= 2.0;
              side = -1;
            }
          }
          k = a;
        }
      }
      t = vec3(backLift(l3.r, k), backLift(l3.g, k), backLift(l3.b, k));
    }
  }
  o = vec4(t / 255.0, 1.0);
}`;

/** The body's sums over its texels (lightBody: its mean lift held to the mean pool level). */
const SUM_FS = `#version 300 es
precision highp float;
uniform sampler2D uPart;
uniform ivec2 uSize;
uniform int uRows;  // 1: each row's sum into a 1 x h column; 0: the column's sum into 1 x 1
uniform int uPartsAt;       // the parts table's row of columns; -1: one body. A piece in parts sums each part into a column of its own
uniform highp sampler2D uParts;
out vec4 o;
void main() {
  float a = 0.0;
  float b = 0.0;
  int p = int(gl_FragCoord.x);
  if (uRows == 1 && uPartsAt >= 0) {
    int j = int(gl_FragCoord.y);
    ivec2 at = ivec2(texelFetch(uParts, ivec2(p, uPartsAt), 0).rg);
    for (int i = at.x; i <= at.y; i++) { vec4 v = texelFetch(uPart, ivec2(i, j), 0); if (int(v.b) == p) { a += v.r; b += v.g; } }
  } else if (uRows == 1) {
    int j = int(gl_FragCoord.y);
    for (int i = 0; i < uSize.x; i++) { vec4 v = texelFetch(uPart, ivec2(i, j), 0); a += v.r; b += v.g; }
  } else {
    for (int j = 0; j < uSize.y; j++) { vec4 v = texelFetch(uPart, ivec2(p, j), 0); a += v.r; b += v.g; }
  }
  o = vec4(a, b, 0.0, 1.0);
}`;

/** What a body adds to the plain fill: a painted piece's rim, a lamp's lit glass, the pool's own base (the glass and the glow are lit over it), her shade's keep. */
export interface BodyMore {
  rim: boolean;
  glass?: { tint: readonly number[]; burn: number };
  poolBase: readonly number[];
  /** what a flame's pixel is lifted from (pool-casters.ts flameBase); left out, `poolBase` */
  flameBase?: readonly number[];
  keep?: Float32Array;
  /** the body's night lift by its twin (light.ts twinLift): the pool's light takes over it, and the knee holds the body under white from the base times it */
  twin?: number;
  /** built or lying in the painting: it takes the pool whole (light.ts bodyMean, bodyHigh) */
  built?: boolean;
  /** how far the body is the light itself, 0 to 1 (pool-casters.ts lightBody `glow`) */
  glow?: number;
  /** how far an elf's bare skin shines by itself, 0 to 1 (pool-casters.ts skinTexel) */
  skin?: number;
}

/** The GPU's texels against the CPU's: how many both lit, the most any channel differs and how many differ by more than 2 levels; texels only the GPU lit (what stands in front, which the pool's mask takes out) and only the CPU lit (a fault). */
export interface TexelCompare {
  compared: number;
  maxDiff: number;
  over2: number;
  gpuOnly: number;
  cpuOnly: number;
}

/** Compares the GPU's texels `px` (RGBA, `w` x `h`) with the CPU's `cpu` (0xAABBGGRR, `stride` a row). */
export function compareTexels(px: Uint8Array, w: number, h: number, cpu: Uint32Array, stride: number): TexelCompare {
  let compared = 0;
  let maxDiff = 0;
  let over2 = 0;
  let gpuOnly = 0;
  let cpuOnly = 0;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = cpu[j * stride + i]!;
      const g = (j * w + i) * 4;
      const gOn = px[g + 3]! > 0;
      if (!c) {
        if (gOn) gpuOnly++;
        continue;
      }
      if (!gOn) {
        cpuOnly++;
        continue;
      }
      compared++;
      const d = Math.max(Math.abs((c & 0xff) - px[g]!), Math.abs(((c >>> 8) & 0xff) - px[g + 1]!), Math.abs(((c >>> 16) & 0xff) - px[g + 2]!));
      if (d > maxDiff) maxDiff = d;
      if (d > 2) over2++;
    }
  return { compared, maxDiff, over2, gpuOnly, cpuOnly };
}

type Prog = { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null> };

export class GpuBodyLight {
  private readonly gl: WebGL2RenderingContext;
  private readonly main: Prog;
  private readonly sum: Prog;
  private readonly sheets = new WeakMap<SheetMaps, { alpha: WebGLTexture; normal: WebGLTexture; colour?: WebGLTexture; flags?: WebGLTexture; feet?: WebGLTexture }>();
  /** the context was lost: the pool goes back to the CPU fill for good */
  lost = false;
  /** the main thread's ms of the last `light` (its uploads, calls and read back) */
  ms = 0;
  private readonly timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: { q: WebGLQuery; at: number }[] = [];
  /** the GPU's own ms per fill, the first GPU_MS_KEPT of the run */
  readonly gpuMs: number[] = [];
  /** the largest texture side the context takes: a body that needs more is left to the CPU */
  private readonly maxTex: number;

  constructor() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
    if (!gl) throw new Error('gpu body light: no webgl2');
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', () => (this.lost = true));
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('gpu body light: no float targets');
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    this.main = this.program(FS);
    this.sum = this.program(SUM_FS);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
  }

  private program(fs: string): Prog {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`gpu body light shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`gpu body light link: ${gl.getProgramInfoLog(p)}`);
    return { p, u: new Map() };
  }

  private loc(pr: Prog, name: string): WebGLUniformLocation | null {
    if (!pr.u.has(name)) pr.u.set(name, this.gl.getUniformLocation(pr.p, name));
    return pr.u.get(name)!;
  }

  private tex(unit: number, internal: number, format: number, type: number, w: number, h: number, data: ArrayBufferView | null, reuse?: WebGLTexture): WebGLTexture {
    const gl = this.gl;
    const t = reuse ?? gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    return t;
  }

  /** The sheet's pictures as the shader reads them, uploaded once a sheet. */
  private sheetOf(maps: SheetMaps): { alpha: WebGLTexture; normal: WebGLTexture; colour?: WebGLTexture; flags?: WebGLTexture; feet?: WebGLTexture } {
    const gl = this.gl;
    let s = this.sheets.get(maps);
    if (s) {
      // an elf's marks of skin come some frames after the sheet (normal-maps.ts): they go up alone
      if (maps.skin && !s.flags) s.flags = this.tex(0, gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, maps.aw, maps.ah, maps.skin);
      return s;
    }
    const alpha = this.tex(0, gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, maps.aw, maps.ah, maps.alpha);
    const normal = this.tex(0, gl.RGBA8UI, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, maps.nw, maps.nh, new Uint8Array(maps.normal.buffer, maps.normal.byteOffset, maps.nw * maps.nh * 4));
    let colour: WebGLTexture | undefined;
    if (maps.colours) {
      const n = maps.aw * maps.ah;
      const rgb = new Uint8Array(n * 3);
      const { idx, pal } = maps.colours;
      for (let k = 0; k < n; k++) rgb.set(pal.subarray(idx[k]! * 3, idx[k]! * 3 + 3), k * 3);
      colour = this.tex(0, gl.RGB8UI, gl.RGB_INTEGER, gl.UNSIGNED_BYTE, maps.aw, maps.ah, rgb);
    }
    // a flame's pixels (glow) and a lamp's glass, one byte a pixel: 4 glow, 1 or 2 glass
    let flags: WebGLTexture | undefined;
    // an elf's marks of skin go up as they are (elf-skin.ts)
    if (maps.skin) flags = this.tex(0, gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, maps.aw, maps.ah, maps.skin);
    else if (maps.glow || maps.glass) {
      const n = maps.aw * maps.ah;
      const f = new Uint8Array(n);
      for (let k = 0; k < n; k++) f[k] = (maps.glow?.[k] ? 4 : 0) | (maps.glass?.[k] ?? 0);
      flags = this.tex(0, gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, maps.aw, maps.ah, f);
    }
    let feet: WebGLTexture | undefined;
    if (maps.rows) {
      const { d, body } = maps.rows;
      const two = new Int16Array(d.length * 2);
      for (let k = 0; k < d.length; k++) {
        two[k * 2] = d[k]!;
        two[k * 2 + 1] = body[k]!;
      }
      feet = this.tex(0, gl.RG16I, gl.RG_INTEGER, gl.SHORT, maps.aw, maps.ah, two);
    }
    s = { alpha, normal, colour, flags, feet };
    this.sheets.set(maps, s);
    return s;
  }

  /**
   * Lights the body `v` of sheet `maps` as the CPU fill does: `r` its raster before the covers, `ready` its lights from readyLights, `luts` the lights' colour tables, `base`
   * the knee's night light (white for a drawn body), `grade` the evening's grade the knee reads, `more` its rim, glass, the pool's base and her shade's keep. Gives its texels
   * (RGBA, `r.w` x `r.h`, row 0 the raster's top), the texels of what stands in front of it still lit (the pool takes them out by its mask), or undefined past MAX_LIGHTS.
   */
  light(v: CasterView, maps: SheetMaps, r: CasterRaster, ready: readonly ReadyLight[], luts: readonly Uint8Array[], lutMax: number, base: readonly number[], passes: number, art: number, landOx: number, landOy: number, grade: { row: GradeRow; top: GradeTop } | undefined, more: BodyMore): Uint8Array | undefined {
    if (this.lost) throw new Error('gpu body light: context lost');
    if (ready.length > MAX_LIGHTS) return undefined;
    const t0 = performance.now();
    const gl = this.gl;
    const { w, h } = r;
    // every texture inside the context's largest side (her shade's keep is the widest: w texels a light), else the CPU fills this body
    const tl = Math.max(1, ...ready.map((l) => Math.max(l.table.length, l.base?.length ?? 0)));
    const ln = luts[0]!.length / 3;
    if (Math.max(w * (more.keep ? ready.length : 1), h, tl, ln, maps.aw, maps.ah, maps.nw, maps.nh) > this.maxTex) return undefined;
    // the sheet's column and row under each texel's taps (rasterCaster's tables, worked out here the same way)
    const col = new Int32Array(w * 3);
    for (let i = 0; i < w; i++)
      for (let t = 0; t < 3; t++) {
        let fu = (landOx + (r.x + i + TAP_AT[t]!) / art - v.bx) / v.bw;
        if (v.flipX) fu = 1 - fu;
        const px = Math.floor(v.cutX + fu * v.cutW);
        col[t * w + i] = fu < 0 || fu >= 1 || px < 0 || px >= maps.aw ? -1 : px;
      }
    const row = new Int32Array(h * 3);
    for (let j = 0; j < h; j++)
      for (let t = 0; t < 3; t++) {
        const fv = (landOy + (r.y + j + TAP_AT[t]!) / art - v.by) / v.bh;
        const py = Math.floor(v.cutY + fv * v.cutH);
        row[t * h + j] = fv < 0 || fv >= 1 || py < 0 || py >= maps.ah ? -1 : py;
      }
    const made: WebGLTexture[] = [];
    const mk = (t: WebGLTexture) => (made.push(t), t);
    let fb: WebGLFramebuffer | null = null;
    try {
      const sheet = this.sheetOf(maps);
      mk(this.tex(3, gl.R32I, gl.RED_INTEGER, gl.INT, w, 3, col));
      mk(this.tex(4, gl.R32I, gl.RED_INTEGER, gl.INT, h, 3, row));
      // each light's smooth table in row l, a window's ground pool under its house (`base`) in row n + l
      const table = new Float32Array(tl * ready.length * 2);
      ready.forEach((l, k) => {
        table.set(l.table, k * tl);
        if (l.base) table.set(l.base, (ready.length + k) * tl);
      });
      const tTable = mk(this.tex(5, gl.R32F, gl.RED, gl.FLOAT, tl, ready.length * 2, table));
      const n = ready.length;
      const tKeep = more.keep ? mk(this.tex(10, gl.R32F, gl.RED, gl.FLOAT, w * n, h, more.keep.subarray(0, w * h * n))) : null;
      const lut = new Uint8Array(ln * 3 * ready.length);
      luts.forEach((l, k) => lut.set(l, k * ln * 3));
      mk(this.tex(6, gl.RGB8UI, gl.RGB_INTEGER, gl.UNSIGNED_BYTE, ln, ready.length, lut));
      // a piece in parts sums each on its own, so its first pass writes which part a texel is too
      const nb = r.bodies?.length ?? 1;
      const tPart = mk(r.bodies ? this.tex(7, gl.RGBA32F, gl.RGBA, gl.FLOAT, w, h, null) : this.tex(7, gl.RG32F, gl.RG, gl.FLOAT, w, h, null));
      const tSum = mk(this.tex(8, gl.RG32F, gl.RG, gl.FLOAT, nb, 1, null));
      const tRows = mk(this.tex(8, gl.RG32F, gl.RG, gl.FLOAT, nb, h, null));
      if (r.bodies) {
        const t = new Float32Array(nb * 2 * (n + 1));
        ready.forEach((l, k) => l.parts!.forEach((p, b) => t.set([p.dc, p.mean], (k * nb + b) * 2)));
        r.bodies.forEach((b, k) => t.set([b.i0, b.i1], (n * nb + k) * 2));
        mk(this.tex(13, gl.RG32F, gl.RG, gl.FLOAT, nb, n + 1, t));
      }
      const tOut = mk(this.tex(9, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, w, h, null));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sheet.alpha);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, sheet.normal);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, sheet.colour ?? sheet.alpha);
      fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const q = this.timer ? gl.createQuery() : null;
      if (q && this.timer) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q);
      const m = this.main;
      gl.useProgram(m.p);
      const T = CASTER_LIGHT;
      const i1 = (n: string, a: number) => gl.uniform1i(this.loc(m, n), a);
      i1('uAlpha', 0);
      i1('uNormal', 1);
      i1('uColour', 2);
      i1('uCol', 3);
      i1('uRow', 4);
      i1('uTable', 5);
      i1('uLut', 6);
      i1('uSum', 8);
      gl.uniform2i(this.loc(m, 'uOrigin'), r.x, r.y);
      gl.uniform2i(this.loc(m, 'uSize'), w, h);
      i1('uFoot', r.foot);
      i1('uLying', r.lying ? 1 : 0);
      i1('uFlip', v.flipX ? 1 : 0);
      i1('uFull', maps.full ? 1 : 0);
      gl.uniform2i(this.loc(m, 'uA'), maps.aw, maps.ah);
      gl.uniform2i(this.loc(m, 'uN'), maps.nw, maps.nh);
      i1('uHasColour', maps.colours ? 1 : 0);
      i1('uLights', ready.length);
      const L = new Float32Array(MAX_LIGHTS * 4);
      const L2 = new Float32Array(MAX_LIGHTS * 4);
      const L3 = new Float32Array(MAX_LIGHTS * 4);
      const L4 = new Float32Array(MAX_LIGHTS * 4);
      const L5 = new Float32Array(MAX_LIGHTS * 4);
      ready.forEach((l, k) => {
        L.set([l.x, l.y, l.gx, l.gy], k * 4);
        L2.set([l.gh, l.dc, l.mean, l.table.length], k * 4);
        L3.set([l.own ? (l.base ? 2 : 1) : 0, l.fy ?? 0, l.base?.length ?? 0, l.top ?? 0], k * 4);
        L4.set([l.half?.[0] ?? 0, l.half?.[1] ?? 0, l.mid ?? 0, l.midx ?? 0], k * 4);
        L5[k * 4] = l.sx ?? 1;
      });
      gl.uniform4fv(this.loc(m, 'uL'), L);
      gl.uniform4fv(this.loc(m, 'uL2'), L2);
      gl.uniform4fv(this.loc(m, 'uL3'), L3);
      gl.uniform4fv(this.loc(m, 'uL4'), L4);
      gl.uniform4fv(this.loc(m, 'uL5'), L5);
      i1('uRim', more.rim ? 1 : 0);
      i1('uFlags', 11);
      i1('uHasFlags', sheet.flags ? 1 : 0);
      gl.activeTexture(gl.TEXTURE11);
      gl.bindTexture(gl.TEXTURE_2D, sheet.flags ?? sheet.alpha);
      i1('uFeet', 12);
      i1('uHasFeet', r.bodies ? 1 : 0);
      i1('uParts', 13);
      if (sheet.feet) {
        gl.activeTexture(gl.TEXTURE12);
        gl.bindTexture(gl.TEXTURE_2D, sheet.feet);
      }
      i1('uGlassOn', more.glass ? 1 : 0);
      gl.uniform3f(this.loc(m, 'uTint'), more.glass?.tint[0] ?? 0, more.glass?.tint[1] ?? 0, more.glass?.tint[2] ?? 0);
      gl.uniform1f(this.loc(m, 'uBurn'), more.glass?.burn ?? 0);
      gl.uniform3f(this.loc(m, 'uBaseNight'), more.poolBase[0]!, more.poolBase[1]!, more.poolBase[2]!);
      const gt = glowTexel(more.flameBase ?? more.poolBase, passes);
      gl.uniform3f(this.loc(m, 'uGlow'), gt & 0xff, (gt >>> 8) & 0xff, (gt >>> 16) & 0xff);
      i1('uKeep', 10);
      i1('uHasKeep', tKeep ? 1 : 0);
      if (!tKeep) {
        gl.activeTexture(gl.TEXTURE10);
        gl.bindTexture(gl.TEXTURE_2D, tTable);
      }
      gl.uniform1f(this.loc(m, 'uLutMax'), lutMax);
      gl.uniform3f(this.loc(m, 'uBase'), base[0]!, base[1]!, base[2]!);
      gl.uniform1f(this.loc(m, 'uPasses'), passes);
      gl.uniform4f(this.loc(m, 'uT'), T.relief, T.gain, T.low, bodyHigh(more.built));
      gl.uniform1f(this.loc(m, 'uMean'), bodyMean(more.twin ?? 1, more.built));
      gl.uniform1f(this.loc(m, 'uGlow1'), more.glow ?? 0);
      gl.uniform1f(this.loc(m, 'uSkin'), more.skin ?? 0);
      gl.uniform2f(this.loc(m, 'uFo'), T.foLow, T.foHigh);
      gl.uniform1i(this.loc(m, 'uGOn'), grade ? 1 : 0);
      if (grade) {
        const g = grade.row;
        const M = g.mat;
        gl.uniform3f(this.loc(m, 'uGM0'), M[0]!, M[1]!, M[2]!);
        gl.uniform3f(this.loc(m, 'uGM1'), M[3]!, M[4]!, M[5]!);
        gl.uniform3f(this.loc(m, 'uGM2'), M[6]!, M[7]!, M[8]!);
        gl.uniform4f(this.loc(m, 'uGC'), 1 / g.gamma, g.contrast, g.sat, g.k);
        gl.uniform3f(this.loc(m, 'uGS'), g.shadow[0], g.shadow[1], g.shadow[2]);
        gl.uniform3f(this.loc(m, 'uGH'), g.light[0], g.light[1], g.light[2]);
        // the pool's lift round the figure at its strongest (gradeTopOf with pool 1)
        gl.uniform1f(this.loc(m, 'uGUp'), 1 + g.pool);
        gl.uniform1f(this.loc(m, 'uGCalm'), (grade.top.calm ??= grade.top.below(KNEE.from)));
        gl.uniform1i(this.loc(m, 'uGTurned'), g.hue.some((x) => x !== 0) || g.chroma.some((x) => x !== 1) ? 1 : 0);
        gl.uniform3f(this.loc(m, 'uGHue'), g.hue[0]!, g.hue[1]!, g.hue[2]!);
        gl.uniform3f(this.loc(m, 'uGChroma'), g.chroma[0]!, g.chroma[1]!, g.chroma[2]!);
        const turn = (g.water[1] * Math.PI) / 180;
        gl.uniform3f(this.loc(m, 'uGWater'), g.water[0], Math.cos(turn) * g.water[2], Math.sin(turn) * g.water[2]);
        gl.uniform3f(this.loc(m, 'uGWaterDir'), Math.cos((g.water[3] * Math.PI) / 180), Math.sin((g.water[3] * Math.PI) / 180), g.water[4]);
      }
      gl.viewport(0, 0, w, h);
      // pass 1: each texel's top and share
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tPart, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('gpu body light: float target incomplete');
      i1('uPass', 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // the body's sums: each row's into a column (h texels at once), then the column's
      gl.useProgram(this.sum.p);
      gl.uniform1i(this.loc(this.sum, 'uPart'), 7);
      gl.uniform1i(this.loc(this.sum, 'uParts'), 13);
      gl.uniform1i(this.loc(this.sum, 'uPartsAt'), r.bodies ? n : -1);
      gl.uniform2i(this.loc(this.sum, 'uSize'), w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tRows, 0);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, tPart);
      gl.uniform1i(this.loc(this.sum, 'uRows'), 1);
      gl.viewport(0, 0, nb, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tSum, 0);
      gl.bindTexture(gl.TEXTURE_2D, tRows);
      gl.uniform1i(this.loc(this.sum, 'uRows'), 0);
      gl.viewport(0, 0, nb, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // pass 2: the texel
      gl.useProgram(m.p);
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D, tSum);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tOut, 0);
      gl.viewport(0, 0, w, h);
      i1('uPass', 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (q && this.timer) {
        gl.endQuery(this.timer.TIME_ELAPSED_EXT);
        this.pending.push({ q, at: 0 });
      }
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // the read back has waited for the GPU already, so asking for an error costs nothing more: any error and the pool goes back to the CPU
      const err = gl.getError();
      if (err !== gl.NO_ERROR) throw new Error(`gpu body light: gl error ${err}`);
      this.harvest();
      this.ms = performance.now() - t0;
      return px;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (fb) gl.deleteFramebuffer(fb);
      for (const t of made) gl.deleteTexture(t);
    }
  }

  /** Lets the context go (the pool has turned the GPU off, or a check is done with it): the browser keeps only a few contexts alive. */
  dispose(): void {
    if (!this.lost) (this.gl.getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext();
    this.lost = true;
  }

  /** The timer queries that have answered. */
  private harvest(): void {
    const gl = this.gl;
    if (!this.timer) return;
    const disjoint = gl.getParameter(this.timer.GPU_DISJOINT_EXT) as boolean;
    this.pending = this.pending.filter(({ q }) => {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (!disjoint && this.gpuMs.length < GPU_MS_KEPT) this.gpuMs.push((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6);
      gl.deleteQuery(q);
      return false;
    });
  }
}
