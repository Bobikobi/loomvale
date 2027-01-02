/**
 * The night pool's bodies lit on the graphics card in the game's own context (`hold=bodycard`, off by default): what gpu-body-light.ts works out in a context of its own and reads back,
 * drawn here straight into each body's texture, all the bodies of a drawing in one run and nothing read back. The rule is that module's, line for line (pool-casters.ts rasterCaster,
 * readyLights, lightBody, casterTexel, glowTexel, glassTexel, warmerTexel, kneeTexel with the evening's grade); the processor's fill stays the one it is compared with and the road a
 * body takes when it does not fit.
 *
 * A drawing is one run:
 *  - every body writes its numbers into one page of bytes (pool-body-page.ts), sent once;
 *  - the first pass lays each body's top and share of the plain levels into its cell of a shared target, one draw a body;
 *  - two draws for all the bodies together sum each body's cell, by rows and then down the column, into one row a body (a piece in parts: a sum a part);
 *  - the last pass draws each body's texels into its own target, one draw a body, which the light map then stamps as it stamps a canvas.
 * So a body costs two draws and the drawing two more, with one number sent a draw; a sheet's pictures (its outline and marks, its normals, its colours) are sent once a sheet.
 *
 * Nothing of it is a frame's surprise (SHEET_LIMITS, `warm`): a drawing packs and sends 256 KB of sheets' pictures at most, or one larger picture alone, and no sheet over 4 MB
 * goes, a body whose sheet is not whole on the card is the processor's in that drawing, the card holds 64 MB of sheets at most and deletes the one unused for longest, and the programs
 * and the page are made one a frame ahead of the first lit body.
 *
 * The shared targets hold bytes: a sum is a float's four bytes, a texel's top and share sixteen bits each (P1_STEPS; the sums they feed are a mean over the body, which a step of
 * 1/16384 does not move by a level). Everything is written as it is, never mixed with what was there.
 *
 * The card is asked through `BodyDevice`, so the same steps run in the game's context (`bodyCardOf`) and in a bare WebGL2 context, where the browser test plays them against the
 * processor's fill (gpu-parity.ts).
 */
import type Phaser from 'phaser';
import { GRADE_GLSL } from './gpu-body-light';
import type { GradeRow, GradeTop } from './grade-shader';
import { CASTER_LIGHT, GLASS } from './light';
import { type BodyAsk, type BodyAt, BodyPage, F, H, L, LIGHT, MAX_LIGHTS, P1_H, P1_MOST, P1_STEPS, P1_W, PAGE_H, PAGE_W, S1_H, S1_W, MAX_BODIES, MAX_PARTS, littleEndian } from './pool-body-page';
import type { CardRenderer } from './pool-box-gl';
import { KNEE, PIECE_RIM, type SheetMaps } from './pool-casters';
import type { PoolRenderer } from './pool-gl';
import { SQUASH } from './ring';

const SHIFT = Math.log2(PAGE_W);
if (!Number.isInteger(SHIFT)) throw new Error(`the bodies' page is ${PAGE_W} wide: not a power of two`);

/** The sizes of the three shared targets: the first pass's cells, the row sums, and a row of sums a body. */
export const SHARED = { p1: [P1_W, P1_H], s1: [S1_W, S1_H], s2: [MAX_PARTS * 2, MAX_BODIES] } as const;

/** The programs, in the order a device makes them. */
export const FIRST = 0;
export const SUM = 1;
export const TEXEL = 2;

/** A number as the shader's own: a float always. */
const lit = (x: number): string => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/** The page read by its texel: a whole number or a float from its four bytes. */
const PAGE_GLSL = `
uniform sampler2D uPage;
uint wordOf(vec4 v) { uvec4 b = uvec4(v * 255.0 + 0.5); return b.r | (b.g << 8) | (b.b << 16) | (b.a << 24); }
uint word(int t) { return wordOf(texelFetch(uPage, ivec2(t & ${PAGE_W - 1}, t >> ${SHIFT}), 0)); }
int intAt(int t) { return int(word(t)); }
float floatAt(int t) { return uintBitsToFloat(word(t)); }`;

/** A body's numbers, read from the page at the rectangle's corners and carried whole to every texel. */
const head = (io: 'in' | 'out'): string => `
flat ${io} ivec4 vA;    // the raster's corner on the land, its width and height
flat ${io} ivec4 vB;    // its foot's row, its flags, the sheet's width and height
flat ${io} ivec4 vC;    // the normal map's width and height, its lights in reach, all its lights
flat ${io} ivec4 vD;    // where in the page: its column and row tables, its outline, her shade's shares, its parts
flat ${io} ivec4 vE;    // its parts, where its lights are, its row of sums, the target's height
flat ${io} ivec2 vF;    // its cell's corner in the first target
flat ${io} vec4 vBase;  // the knee's night light; the most a texel takes over its level
flat ${io} vec4 vTint;  // a lit glass's colour; how much of it burns
flat ${io} vec4 vPool;  // the pool's night light; the body's mean over the plain levels
flat ${io} vec3 vGlow;  // a flame's texel`;

const START = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;`;

/** The rectangle of one body: its cell of the first target (`first`), or its own target from the top left, rows down, as the light map reads a canvas. */
export const bodyVs = (first: boolean): string => `${START}
${PAGE_GLSL}
${head('out')}
uniform ivec4 uBody;   // the body's block in the page; the target's width and height
void main() {
  int at = uBody.x;
  vA = ivec4(intAt(at + ${H.x}), intAt(at + ${H.y}), intAt(at + ${H.w}), intAt(at + ${H.h}));
  vB = ivec4(intAt(at + ${H.foot}), intAt(at + ${H.flags}), intAt(at + ${H.aw}), intAt(at + ${H.ah}));
  vC = ivec4(intAt(at + ${H.nw}), intAt(at + ${H.nh}), intAt(at + ${H.lights}), intAt(at + ${H.allLights}));
  vD = ivec4(intAt(at + ${H.tablesAt}), intAt(at + ${H.maskAt}), intAt(at + ${H.keepAt}), intAt(at + ${H.partsAt}));
  vE = ivec4(intAt(at + ${H.parts}), intAt(at + ${H.lightsAt}), intAt(at + ${H.index}), uBody.z);
  vBase = vec4(floatAt(at + ${H.base}), floatAt(at + ${H.base + 1}), floatAt(at + ${H.base + 2}), floatAt(at + ${H.high}));
  vTint = vec4(floatAt(at + ${H.tint}), floatAt(at + ${H.tint + 1}), floatAt(at + ${H.tint + 2}), floatAt(at + ${H.burn}));
  vPool = vec4(floatAt(at + ${H.poolBase}), floatAt(at + ${H.poolBase + 1}), floatAt(at + ${H.poolBase + 2}), floatAt(at + ${H.mean}));
  vGlow = vec3(floatAt(at + ${H.glow}), floatAt(at + ${H.glow + 1}), floatAt(at + ${H.glow + 2}));
  ivec2 corner = ivec2(gl_VertexID & 1, gl_VertexID >> 1);
${
  first
    ? `  vF = ivec2(intAt(at + ${H.p1x}), intAt(at + ${H.p1y}));
  ivec2 p = vF + corner * ivec2((vB.y & ${F.parts}) != 0 ? vA.z * 2 : vA.z, vA.w);
  gl_Position = vec4(float(p.x) / float(uBody.y) * 2.0 - 1.0, float(p.y) / float(uBody.z) * 2.0 - 1.0, 0.0, 1.0);`
    : `  vF = ivec2(0);
  ivec2 p = corner * vA.zw;
  gl_Position = vec4(float(p.x) / float(uBody.y) * 2.0 - 1.0, 1.0 - float(p.y) / float(uBody.z) * 2.0, 0.0, 1.0);`
}
}`;

/**
 * One texel of a body (gpu-body-light.ts FS, reading the page where that reads its uniforms and its own pictures). `first`: its top and share of the plain levels, sixteen bits each,
 * and beside them which part of a piece in parts it is; else the texel as the light map stamps it. `passes` and `lutMax` as the pool fills with them.
 */
export const bodyFs = (first: boolean, passes: number, lutMax: number): string => `${START}
${PAGE_GLSL}
${head('in')}
uniform sampler2D uSheet;   // the sheet: its alpha; a flame's pixel (4) or a lamp's glass (1, 2 its heart) and, from the eighth up, the part; the pixel's ground row from the foot, two bytes
uniform sampler2D uNormal;
${
  first
    ? ''
    : `uniform sampler2D uColour;  // the sheet's colours as coloursOf lists them
uniform sampler2D uSum;     // a row a body: each part's sum of top and of share, a float's bytes each
${GRADE_GLSL}`
}
out vec4 o;

float jsRound(float x) { return floor(x + 0.5); }
float lift(float byte) { return pow(1.0 + byte / 255.0, ${lit(passes)}); }
float backLift(float l, float k) { return min(255.0, max(0.0, jsRound(255.0 * (pow(max(1.0, l * k), 1.0 / ${lit(passes)}) - 1.0)))); }

int under(int i, int j, int a, int b) {
  int px = intAt(vD.x + a * vA.z + i);
  if (px < 0) return -1;
  int py = intAt(vD.x + 3 * vA.z + b * vA.w + j);
  if (py < 0) return -1;
  if (int(texelFetch(uSheet, ivec2(px, py), 0).r * 255.0 + 0.5) < 128) return -1;
  return py * vB.z + px;
}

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
      if (a < 0 || b < 0 || a >= vA.z || b >= vA.w || atOf(a, b) < 0) return true;
    }
  return false;
}

vec2 sixteen(float x) {
  int q = int(min(x, ${lit(P1_MOST)}) * ${lit(P1_STEPS)} + 0.5);
  return vec2(float(q & 255), float(q >> 8)) / 255.0;
}

void main() {
  int flagsOf = vB.y;
  bool inParts = (flagsOf & ${F.parts}) != 0;
${
  first
    ? `  int i = int(gl_FragCoord.x) - vF.x;
  int j = int(gl_FragCoord.y) - vF.y;
  // a piece in parts: the odd columns say which part the texel is, one more than it, 0 off the body
  bool aside = inParts && (i & 1) == 1;
  if (inParts) i >>= 1;`
    : `  int i = int(gl_FragCoord.x);
  int j = vE.w - 1 - int(gl_FragCoord.y);
  // what stands in front keeps the ground's light: the outline after the covers, a byte a texel
  if ((flagsOf & ${F.mask}) != 0) {
    int k = j * vA.z + i;
    int mt = vD.y + (k >> 2);
    ivec4 m = ivec4(texelFetch(uPage, ivec2(mt & ${PAGE_W - 1}, mt >> ${SHIFT}), 0) * 255.0 + 0.5);
    if (m[k & 3] == 0) { o = vec4(0.0); return; }
  }`
}
  int at = atOf(i, j);
  if (at < 0) { o = vec4(0.0); return; }
  int px = at % vB.z;
  int py = at / vB.z;
  ivec4 sheet = ivec4(texelFetch(uSheet, ivec2(px, py), 0) * 255.0 + 0.5);
  float sx = float(vA.x + i);
  float sy = float(vA.y + j);
  float foot = float(vB.x);
  int part = -1;
  if (inParts) {
    int d = sheet.b | (sheet.a << 8);
    foot += float(d >= 32768 ? d - 65536 : d);
    part = sheet.g >> 3;
  }
${
  first
    ? '  if (aside) { o = vec4(float(part + 1) / 255.0, 0.0, 0.0, 1.0); return; }'
    : `  // a built piece's rim keeps the ground's light; it is still part of the body's sums, which the first pass has taken
  if ((flagsOf & ${F.rim}) != 0 && onRim(i, j)) { o = vec4(0.0); return; }`
}
  bool full = (flagsOf & ${F.full}) != 0;
  bool lying = (flagsOf & ${F.lying}) != 0;
  int nx = min(vC.x - 1, full ? px : px >> 1);
  int ny = min(vC.y - 1, full ? py : py >> 1);
  vec3 n = floor(texelFetch(uNormal, ivec2(nx, ny), 0).rgb * 255.0 + 0.5) / 127.5 - 1.0;
  if ((flagsOf & ${F.flip}) != 0) n.x = -n.x;
  // the night's relief normal (reliefOf)
  vec3 rn = vec3(n.x * ${lit(CASTER_LIGHT.relief)}, n.y * ${lit(CASTER_LIGHT.relief)}, n.z);
  float rl = length(rn);
  rn = rl > 0.0 ? rn / rl : rn;
${first ? '' : `  float levels[${MAX_LIGHTS}];`}
  float top = 0.0;
  float wsum = 0.0;
  float ssum = 0.0;
  float top0 = 0.0;
  float wsum0 = 0.0;
  float ssum0 = 0.0;
  // a texel on any lit window's glass or frame ring keeps the ground's light from every window of the house (lightCaster's rung)
  bool rung = false;
  if ((flagsOf & ${F.window}) != 0)
    for (int l = 0; l < ${MAX_LIGHTS}; l++) {
      if (l >= vC.z) break;
      int la = vE.y + l * ${LIGHT};
      if (intAt(la + ${L.own}) != 2) continue;
      if (abs(sx + 0.5 - floatAt(la + ${L.midx})) < floatAt(la + ${L.half}) + 1.0 && abs(sy + 0.5 - floatAt(la + ${L.mid})) < floatAt(la + ${L.half + 1}) + 1.0) { rung = true; break; }
    }
  for (int l = 0; l < ${MAX_LIGHTS}; l++) {
${first ? '' : '    levels[l] = 0.0;'}
    if (l >= vC.z) break;
    int la = vE.y + l * ${LIGHT};
    int own = intAt(la + ${L.own});   // 0 none, 1 a lamp's post, 2 a window's house
    int tableLen = intAt(la + ${L.tableLen});
    int tableAt = intAt(la + ${L.tableAt});
    float ly0 = floatAt(la + ${L.y});
    float dx = sx + 0.5 - floatAt(la + ${L.x});
    float ground = lying ? (sy + 0.5 - ly0) / ${SQUASH.toFixed(6)} : (foot - ly0) / ${SQUASH.toFixed(6)} + (sy + 0.5 - foot);
    float lev;
    float lev0;
    if (own == 2) {
      int qb = int(jsRound(sqrt(dx * dx + ground * ground) * 4.0));
      float below = qb < intAt(la + ${L.baseLen}) ? floatAt(intAt(la + ${L.baseAt}) + qb) : 0.0;
      float wy = sy + 0.5 - floatAt(la + ${L.fy});
      float halfW = floatAt(la + ${L.half});
      float side = abs(sx + 0.5 - floatAt(la + ${L.midx}));
      float fade = min(1.0, max(0.0, (sy + 0.5 - floatAt(la + ${L.top}) - max(0.0, side - halfW - 1.0)) / max(1.0, floatAt(la + ${L.half + 1}))));
      float ox = dx * floatAt(la + ${L.sx});
      int qo = int(jsRound(sqrt(ox * ox + wy * wy) * 4.0));
      float mine = rung ? 0.0 : fade * (qo < tableLen ? floatAt(tableAt + qo) : 0.0);
      lev = max(mine, below);
      lev0 = below;
    } else {
      float py2 = own == 1 ? sy + 0.5 - floatAt(la + ${L.fy}) : ground;
      int q = int(jsRound(sqrt(dx * dx + py2 * py2) * 4.0));
      lev = q < tableLen ? floatAt(tableAt + q) : 0.0;
      lev0 = lev;
    }
${first ? '' : '    levels[l] = lev;'}
    if (lev <= 0.0) continue;
    // shadeOf: a half Lambert times the fall-off across the body
    float gy = floatAt(la + ${L.gy});
    float gh = floatAt(la + ${L.gh});
    float lx = floatAt(la + ${L.gx}) - sx;
    float ly = lying ? sy - gy : gh - (foot - sy);
    float lz = lying ? gh : gy - foot;
    float d = sqrt(lx * lx + ly * ly + lz * lz);
    if (d == 0.0) d = 1.0;
    // a piece in parts: each part against its own centre and mean
    int pa = part < 0 ? la + ${L.dc} : vD.w + (l * vE.x + part) * 2;
    float dc = floatAt(pa);
    float mean = floatAt(pa + 1);
    float qq = dc / d;
    float fo = max(${lit(CASTER_LIGHT.foLow)}, min(${lit(CASTER_LIGHT.foHigh)}, qq * qq));
    float shade = fo * (0.5 + 0.5 * ((rn.x * lx + rn.y * ly + rn.z * lz) / d));
    top = max(top, lev);
    wsum += lev * mean;
    ssum += lev * shade;
    if (lev0 > 0.0) {
      top0 = max(top0, lev0);
      wsum0 += lev0 * mean;
      ssum0 += lev0 * shade;
    }
  }
${
  first
    ? `  // the body's sums are of the plain levels (without a window's own light), as lightBody holds them; baked ground takes the level as it is
  float share0 = part == 0 || wsum0 <= 1e-6 ? top0 : top0 * max(${lit(CASTER_LIGHT.low)}, min(vBase.w, 1.0 + ${lit(CASTER_LIGHT.gain)} * (ssum0 / wsum0 - 1.0)));
  o = vec4(sixteen(top0), sixteen(share0));
}`
    : `  float share = wsum <= 1e-6 ? top : top * max(${lit(CASTER_LIGHT.low)}, min(vBase.w, 1.0 + ${lit(CASTER_LIGHT.gain)} * (ssum / wsum - 1.0)));
  // baked ground lies in the pool as the ground beside it: the level, turned by nothing (lightCaster)
  if (part == 0) share = top;
  int sp = max(part, 0) * 2;
  float sumTop = uintBitsToFloat(wordOf(texelFetch(uSum, ivec2(sp, vE.z), 0)));
  float sumShare = uintBitsToFloat(wordOf(texelFetch(uSum, ivec2(sp + 1, vE.z), 0)));
  if (part != 0 && sumShare > 1e-6) share *= sumTop / sumShare * vPool.w;
  int marks = (flagsOf & ${F.flags}) != 0 ? sheet.g & 7 : 0;
  vec3 t;
  if ((marks & 4) != 0) t = vGlow;
  else {
    // casterTexel: every light at its own level, turned as the share turns the brightest, the brightest per channel; her shade on the body keeps a share of each (bodyKeep)
    if (top <= 0.0) t = vec3(0.0);
    else {
      float turn = share / top;
      bool kept = (flagsOf & ${F.keep}) != 0;
      vec3 c = vec3(0.0);
      for (int l = 0; l < ${MAX_LIGHTS}; l++) {
        if (l >= vC.z) break;
        float lev = levels[l];
        if (lev <= 0.0) continue;
        int la = vE.y + l * ${LIGHT};
        float kp = kept ? floatAt(vD.z + (j * vA.z + i) * vC.w + intAt(la + ${L.of})) : 1.0;
        int qi = int(jsRound(min(${lit(lutMax)}, lev * turn * kp) * 255.0));
        int ct = intAt(la + ${L.lutAt}) + qi;
        c = max(c, texelFetch(uPage, ivec2(ct & ${PAGE_W - 1}, ct >> ${SHIFT}), 0).rgb);
      }
      t = floor(c * 255.0 + 0.5);
    }
  }
  if ((flagsOf & ${F.colours}) != 0 && (marks & 4) == 0) {
    // the palest of the sheet's pixels the texel shows
    vec3 pc = texelFetch(uColour, ivec2(px, py), 0).rgb;
    for (int e = 0; e < 4; e++) {
      int a = e == 1 || e == 3 ? 2 : 0;
      int b = e >= 2 ? 2 : 0;
      int u = under(i, j, a, b);
      if (u < 0) continue;
      pc = max(pc, texelFetch(uColour, ivec2(u % vB.z, u / vB.z), 0).rgb);
    }
    pc = floor(pc * 255.0 + 0.5) / 255.0;
    int glass = marks & 3;
    if ((flagsOf & ${F.glass}) != 0 && glass != 0) {
      // a lamp's lit glass (glassTexel): its heart as painted, the rest the warmer of its lit painting and the light's colour (warmerTexel)
      float luma = 0.299 * pc.r + 0.587 * pc.g + 0.114 * pc.b;
      vec3 night = pc * vPool.rgb;
      vec3 lamp = glass == 2 ? pc : min(vec3(1.0), luma * ${GLASS.gain.toFixed(6)} * vTint.rgb);
      vec3 want = night + (lamp - night) * vTint.w;
      vec3 g = vec3(backLift(want.r, 1.0 / max(1e-3, night.r)), backLift(want.g, 1.0 / max(1e-3, night.g)), backLift(want.b, 1.0 / max(1e-3, night.b)));
      if (glass == 2) t = g;
      else {
        float wa = pc.r * vPool.r * lift(t.r) - pc.b * vPool.b * lift(t.b);
        float wb = pc.r * vPool.r * lift(g.r) - pc.b * vPool.b * lift(g.b);
        if (wb > wa) t = g;
      }
    }
    // the knee (kneeTexel), with the evening's grade
    vec3 l3 = vec3(lift(t.r), lift(t.g), lift(t.b));
    vec3 p3 = pc * vBase.rgb * l3;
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
}`
}`;

/** The rectangle of each body's sums, a body an instance: its cell of row sums, or its row of the last target. */
export const SUM_VS = `${START}
${PAGE_GLSL}
uniform ivec4 uSum;    // 1: each body's column sums (0: its rows' sums); the target's width and height
flat out ivec4 vP;     // the body's cell in the first target, its width and height
flat out ivec4 vS;     // its cell of row sums, its parts, its row among the bodies
flat out int vSpans;   // where the columns its parts span are listed; -1 a body in one part
void main() {
  int at = intAt(gl_InstanceID);
  int parts = intAt(at + ${H.parts});
  vP = ivec4(intAt(at + ${H.p1x}), intAt(at + ${H.p1y}), intAt(at + ${H.w}), intAt(at + ${H.h}));
  vS = ivec4(intAt(at + ${H.s1x}), intAt(at + ${H.s1y}), parts, intAt(at + ${H.index}));
  vSpans = (intAt(at + ${H.flags}) & ${F.parts}) != 0 ? intAt(at + ${H.partsAt}) + intAt(at + ${H.lights}) * parts * 2 : -1;
  ivec2 corner = ivec2(gl_VertexID & 1, gl_VertexID >> 1);
  ivec2 p = uSum.x == 1 ? ivec2(0, vS.w) + corner * ivec2(parts * 2, 1) : vS.xy + corner * ivec2(parts * 2, vP.w);
  gl_Position = vec4(float(p.x) / float(uSum.y) * 2.0 - 1.0, float(p.y) / float(uSum.z) * 2.0 - 1.0, 0.0, 1.0);
}`;

/** A body's sums over its texels (lightBody: its mean lift held to the mean pool level): two columns a part, the sum of top and the sum of share, each row's first and then the column's. */
export const SUM_FS = `${START}
${PAGE_GLSL}
uniform sampler2D uFrom;   // the first target (rows), then the row sums (column)
uniform ivec4 uSum;
flat in ivec4 vP;
flat in ivec4 vS;
flat in int vSpans;
out vec4 o;
float sixteenOf(vec2 v) { ivec2 b = ivec2(v * 255.0 + 0.5); return float(b.x | (b.y << 8)) / ${lit(P1_STEPS)}; }
void main() {
  float s = 0.0;
  if (uSum.x == 1) {
    int c = int(gl_FragCoord.x);
    for (int j = 0; j < vP.w; j++) s += uintBitsToFloat(wordOf(texelFetch(uFrom, ivec2(vS.x + c, vS.y + j), 0)));
  } else {
    int c = int(gl_FragCoord.x) - vS.x;
    int j = int(gl_FragCoord.y) - vS.y;
    int part = c >> 1;
    bool share = (c & 1) == 1;
    if (vSpans >= 0) {
      int i1 = intAt(vSpans + part * 2 + 1);
      for (int i = intAt(vSpans + part * 2); i <= i1; i++) {
        if (int(texelFetch(uFrom, ivec2(vP.x + i * 2 + 1, vP.y + j), 0).r * 255.0 + 0.5) - 1 != part) continue;
        vec4 v = texelFetch(uFrom, ivec2(vP.x + i * 2, vP.y + j), 0);
        s += sixteenOf(share ? v.ba : v.rg);
      }
    } else {
      for (int i = 0; i < vP.z; i++) {
        vec4 v = texelFetch(uFrom, ivec2(vP.x + i, vP.y + j), 0);
        s += sixteenOf(share ? v.ba : v.rg);
      }
    }
  }
  uint q = floatBitsToUint(s);
  o = vec4(float(q & 255u), float((q >> 8) & 255u), float((q >> 16) & 255u), float(q >> 24)) / 255.0;
}`;

/** The three programs' texts and the pictures each reads, in the order of their units. */
export function bodyPrograms(passes: number, lutMax: number): { vs: string; fs: string; units: readonly string[] }[] {
  return [
    { vs: bodyVs(true), fs: bodyFs(true, passes, lutMax), units: ['uPage', 'uSheet', 'uNormal'] },
    { vs: SUM_VS, fs: SUM_FS, units: ['uPage', 'uFrom'] },
    { vs: bodyVs(false), fs: bodyFs(false, passes, lutMax), units: ['uPage', 'uSheet', 'uNormal', 'uColour', 'uSum'] },
  ];
}

type Numbers = Readonly<Record<string, number | readonly number[]>>;

/** What the bodies ask of a card. A picture is four bytes a texel, read by its texel; a target is one the card draws into and reads back as a picture. */
export interface BodyDevice<T, Target> {
  /** false while nothing can be drawn (the context is lost) */
  ready(): boolean;
  /** changes when the context was lost and made again: every picture and target is empty then */
  epoch(): unknown;
  /** the widest picture it takes */
  widest(): number;
  /** Makes program `k` (FIRST, SUM, TEXEL) when it is not made yet: a frame's work each, so they are asked for one a frame (`BodyGl.warm`). */
  make(k: number): void;
  picture(w: number, h: number): T;
  send(t: T, x: number, y: number, w: number, h: number, bytes: Uint8Array): void;
  drop(t: T): void;
  read(target: Target): T;
  /** numbers a program keeps until they are set again */
  set(program: number, u: Numbers): void;
  /** `n` rectangles of `program` into `target`, each texel written as it is; `clear` empties the whole target first. */
  draw(program: number, target: Target, pictures: readonly T[], u: Numbers, n: number, clear: boolean): void;
  destroy(): void;
}

/** The evening's grade as the knee's shader takes it (gpu-body-light.ts sets the same numbers one by one). */
export function gradeNumbers(grade: { row: GradeRow; top: GradeTop } | undefined): Numbers {
  if (!grade) return { uGOn: 0 };
  const g = grade.row;
  const M = g.mat;
  const turn = (g.water[1] * Math.PI) / 180;
  const dir = (g.water[3] * Math.PI) / 180;
  return {
    uGOn: 1,
    uGM0: [M[0]!, M[1]!, M[2]!],
    uGM1: [M[3]!, M[4]!, M[5]!],
    uGM2: [M[6]!, M[7]!, M[8]!],
    uGC: [1 / g.gamma, g.contrast, g.sat, g.k],
    uGS: [g.shadow[0], g.shadow[1], g.shadow[2]],
    uGH: [g.light[0], g.light[1], g.light[2]],
    // the pool's lift round the figure at its strongest (gradeTopOf with pool 1)
    uGUp: 1 + g.pool,
    uGCalm: (grade.top.calm ??= grade.top.below(KNEE.from)),
    uGTurned: g.hue.some((x) => x !== 0) || g.chroma.some((x) => x !== 1) ? 1 : 0,
    uGHue: [g.hue[0]!, g.hue[1]!, g.hue[2]!],
    uGChroma: [g.chroma[0]!, g.chroma[1]!, g.chroma[2]!],
    uGWater: [g.water[0], Math.cos(turn) * g.water[2], Math.sin(turn) * g.water[2]],
    uGWaterDir: [Math.cos(dir), Math.sin(dir), g.water[4]],
  };
}

/** A sheet's pictures on the card, and the maps they were sent from: a sheet whose marks or colours came later is sent again. */
interface SheetCard<T> {
  sheet: T;
  normal: T;
  colour?: T;
  from: SheetSent;
  /** what its pictures hold on the card */
  bytes: number;
  /** the last drawing a body asked with it */
  used: number;
}

/** A sheet on its way to the card: its pictures in the order they go (marks, normals, then colours when it has them), and what it will hold. */
interface SheetMaking<T> {
  maps: SheetMaps;
  from: SheetSent;
  bytes: number;
  made: T[];
}

/**
 * What the sheets may cost. A sheet's pictures (its marks, its normals, its colours) are packed and sent from the drawing that first asks with it, as many as the drawing has room
 * for: pictures go together while the drawing has sent under `drawing` bytes of them, one that would pass it waits for the next drawing, and the first of a drawing always goes (a
 * large one alone). A sheet that is begun is finished before another starts, and its bodies stay with the processor until its last picture is there. A sheet over `sheet` bytes
 * never goes. The card holds at most `held` bytes of sheets, one under way counted whole from its first picture: past that the one no body asked with for longest is deleted first.
 * Every body asked of the card is one gathered for the camera's view (world.ts poolCasters), so no sheet of a body out of view takes a drawing's room.
 */
export const SHEET_LIMITS = { sheet: 4 << 20, held: 64 << 20, drawing: 256 << 10 } as const;

/** The bytes a sheet's pictures take on the card: its marks, its normals, and its colours when it has them. */
export const sheetCost = (maps: SheetSent): number => (maps.aw * maps.ah * (maps.colours ? 2 : 1) + maps.nw * maps.nh) * 4;

/** What `BodyGl.warm` makes, one a call, in this order. */
export const WARM_STEPS = ['first', 'sum', 'texel', 'page'] as const;

/** What of a sheet the card holds: another array or size in any of them and its pictures are sent again. */
const SENT = ['alpha', 'normal', 'colours', 'glow', 'glass', 'rows', 'aw', 'ah', 'nw', 'nh'] as const;
type SheetSent = Pick<SheetMaps, (typeof SENT)[number]>;
const sameSheet = (from: SheetSent, maps: SheetMaps): boolean => SENT.every((k) => from[k] === maps[k]);

/** The sheet as the shader reads it: alpha; a flame's pixel 4, a glass 1 or 2, the part from the eighth up; the ground row from the foot in two bytes. */
export function sheetBytes(maps: SheetSent): Uint8Array {
  const n = maps.aw * maps.ah;
  const out = new Uint8Array(n * 4);
  const { alpha, glow, glass, rows } = maps;
  for (let k = 0, o = 0; k < n; k++, o += 4) {
    out[o] = alpha[k]!;
    out[o + 1] = (glow?.[k] ? 4 : 0) | (glass?.[k] ?? 0) | (rows ? rows.body[k]! << 3 : 0);
    if (rows) {
      const d = rows.d[k]! & 0xffff;
      out[o + 2] = d & 0xff;
      out[o + 3] = d >> 8;
    }
  }
  return out;
}

/** The sheet's colours, a texel a pixel (`coloursOf`). */
export function colourBytes(maps: SheetSent): Uint8Array {
  const n = maps.aw * maps.ah;
  const out = new Uint8Array(n * 4);
  const { idx, pal } = maps.colours!;
  for (let k = 0, o = 0; k < n; k++, o += 4) {
    const c = idx[k]! * 3;
    out[o] = pal[c]!;
    out[o + 1] = pal[c + 1]!;
    out[o + 2] = pal[c + 2]!;
    out[o + 3] = 255;
  }
  return out;
}

/** The bodies' card: the page, the sheets' pictures and a drawing's run of draws. */
export class BodyGl<T, Target> {
  private readonly page = new BodyPage();
  private pagePicture?: T;
  private sheets = new Map<SheetMaps, SheetCard<T>>();
  private making?: SheetMaking<T>;
  /** the drawings in which a sheet's bodies were left to the processor for its sake, and the last of them, until it is on the card */
  private readonly waited = new WeakMap<SheetMaps, { n: number; at: number }>();
  private seen: unknown;
  private readonly queue: { at: BodyAt; sheet: SheetCard<T>; target: Target; tw: number; th: number }[] = [];
  private gradeRow?: GradeRow | null;
  private readonly body = [0, 0, 0, 0];
  private readonly sum = [0, 0, 0, 0];
  private warmed = 0;
  /** the drawing (`begin` counts them), and what it has sent of sheets' pictures so far: their bytes and the milliseconds they took */
  private drawing = 0;
  private sentNow = 0;
  private msNow = 0;
  /**
   * What was sent and drawn (a measure): the page's bytes, the sheets' bytes and how many sheets came whole, the draws, the bodies; the most bytes of sheets' pictures one drawing
   * sent and the longest one drawing took over them in milliseconds (packed and sent), the most drawings a sheet's bodies waited for it, the sheet bytes the card holds now, and the
   * sheets deleted to stay under the limit.
   */
  readonly sent = { bytes: 0, sheetBytes: 0, sheets: 0, draws: 0, bodies: 0, sendMost: 0, sendMs: 0, waitMost: 0, held: 0, dropped: 0 };
  /**
   * The asks left to the processor, by why: the body does not fit the `page` or the shared targets; its pictures or its target are of a `size` the card does not take; its sheet
   * `waits` (its pictures are not all there yet, or another sheet is under way); its sheet is too `large` for the card; every sheet the card holds is in use (`full`).
   */
  readonly refused = { page: 0, size: 0, waits: 0, large: 0, full: 0 };

  constructor(
    private readonly d: BodyDevice<T, Target>,
    private readonly shared: { p1: Target; s1: Target; s2: Target },
    private readonly limits: { sheet: number; held: number; drawing: number } = SHEET_LIMITS,
  ) {
    if (!littleEndian) throw new Error("the bodies' page needs bytes that run low first");
    this.page.begin();
  }

  /** True when the card's context was lost and made again since the last ask: everything on it is gone, the targets too. */
  renewed(): boolean {
    if (!this.pagePicture || !this.d.ready() || this.d.epoch() === this.seen) return false;
    this.forget();
    return true;
  }

  private forget(): void {
    for (const m of [...this.sheets.keys()]) this.dropSheet(m);
    if (this.making) this.dropMaking();
    if (this.pagePicture) this.d.drop(this.pagePicture);
    this.pagePicture = undefined;
    this.gradeRow = undefined;
    this.warmed = 0;
    this.begin();
  }

  /** Deletes the pictures of a sheet the card holds, and its place in the store. */
  private dropSheet(maps: SheetMaps): void {
    const s = this.sheets.get(maps)!;
    this.sheets.delete(maps);
    this.d.drop(s.sheet);
    this.d.drop(s.normal);
    if (s.colour) this.d.drop(s.colour);
    this.sent.held -= s.bytes;
  }

  /** Deletes what was sent of the sheet under way: it starts again at its next ask. */
  private dropMaking(): void {
    const m = this.making!;
    this.making = undefined;
    for (const p of m.made) this.d.drop(p);
    this.sent.held -= m.bytes;
  }

  /**
   * Makes the next of what the first lit frame needs (WARM_STEPS: the three programs, then the page's picture, which the browser empties whole at its first use), one a call, so no
   * frame carries two of them. The name of what it made now; undefined when all is made, or while nothing can be.
   */
  warm(): (typeof WARM_STEPS)[number] | undefined {
    if (this.warmed >= WARM_STEPS.length || !this.d.ready()) return undefined;
    const k = this.warmed++;
    if (k < TEXEL + 1) this.d.make(k);
    else {
      this.pagePicture = this.d.picture(PAGE_W, PAGE_H);
      this.seen = this.d.epoch();
    }
    return WARM_STEPS[k];
  }

  /** True when `warm` has nothing left to make: until then nothing is asked and nothing is drawn. */
  get warmedUp(): boolean {
    return this.warmed >= WARM_STEPS.length;
  }

  /**
   * A new drawing: what was asked and not drawn is forgotten, and the sheet under way gets its next pictures, whether or not a body asks with it in this drawing. `again` is a
   * second drawing of one frame (the pool prepared ahead after it was put out): it has only the room the frame's first drawing left.
   */
  begin(again = false): void {
    this.drawing++;
    this.clear();
    if (!again) {
      this.sentNow = 0;
      this.msNow = 0;
    }
    if (this.making && this.d.ready()) this.carry();
  }

  private clear(): void {
    this.page.begin();
    this.queue.length = 0;
  }

  /** How many bodies wait for `flush`. */
  get waiting(): number {
    return this.queue.length;
  }

  /**
   * Asks for body `a` into `target` (`tw` x `th`, at least the raster's size), drawn at the next `flush`: everything of it is read now. False, and nothing asked, when it does not
   * fit the page, the shared targets or the card, or when its sheet is not on the card (`holds`): the processor fills it.
   */
  add(a: BodyAsk, target: Target, tw: number, th: number): boolean {
    const { maps } = a;
    if (!this.warmedUp || !this.d.ready()) return false;
    if (Math.max(tw, th) > this.d.widest() || a.r.w > tw || a.r.h > th) {
      this.refused.size++;
      return false;
    }
    const sheet = this.sheetOf(maps);
    if (!sheet) return false;
    const at = this.page.add(a);
    if (!at) {
      this.refused.page++;
      return false;
    }
    this.queue.push({ at, sheet, target, tw, th });
    return true;
  }

  /**
   * True when every picture of `maps` is on the card. A sheet not there starts now when none is under way and this drawing has room for its first picture (SHEET_LIMITS), and is
   * there at once when the drawing has room for all of them; the rest follow in the next drawings (`begin`). Asked before a body's other work is done for the card, so a body
   * whose sheet has to wait costs nothing more than this.
   */
  holds(maps: SheetMaps): boolean {
    return this.warmedUp && this.d.ready() && this.sheetOf(maps) !== undefined;
  }

  private sheetOf(maps: SheetMaps): SheetCard<T> | undefined {
    const had = this.sheets.get(maps);
    if (had && sameSheet(had.from, maps)) {
      had.used = this.drawing;
      return had;
    }
    const { refused, sent, limits } = this;
    if (Math.max(maps.aw, maps.ah, maps.nw, maps.nh) > this.d.widest()) {
      refused.size++;
      return undefined;
    }
    const bytes = sheetCost(maps);
    if (bytes > limits.sheet) {
      refused.large++;
      return undefined;
    }
    // changed halfway (its marks or colours came later): it starts again
    if (this.making?.maps === maps && !sameSheet(this.making.from, maps)) this.dropMaking();
    // a sheet that is begun is finished before another starts, and a drawing sends only what it has room for
    if (this.making || !this.roomFor(maps.aw * maps.ah * 4)) return this.wait(maps);
    // its pictures as they were sent before go first: a picture never changes its size
    if (had) this.dropSheet(maps);
    while (sent.held + bytes > limits.held) {
      let oldest: SheetMaps | undefined;
      let at = this.drawing;
      for (const [m, e] of this.sheets) {
        if (e.used < at) {
          at = e.used;
          oldest = m;
        }
      }
      // every sheet it holds lights a body of this drawing
      if (!oldest) {
        refused.full++;
        return undefined;
      }
      this.dropSheet(oldest);
      sent.dropped++;
    }
    this.making = { maps, bytes, made: [], from: { alpha: maps.alpha, normal: maps.normal, colours: maps.colours, glow: maps.glow, glass: maps.glass, rows: maps.rows, aw: maps.aw, ah: maps.ah, nw: maps.nw, nh: maps.nh } };
    sent.held += bytes;
    this.carry();
    return this.sheets.get(maps) ?? this.wait(maps);
  }

  /** Whether this drawing may send a picture of `bytes`: the first of a drawing always, another while the drawing stays within its room. */
  private roomFor(bytes: number): boolean {
    return this.sentNow === 0 || this.sentNow + bytes <= this.limits.drawing;
  }

  /** Sends the pictures of the sheet under way that this drawing has room for. */
  private carry(): void {
    for (let m = this.making; m; m = this.making) {
      const { from } = m;
      if (!this.roomFor((m.made.length === 1 ? from.nw * from.nh : from.aw * from.ah) * 4)) return;
      this.sendNext();
    }
  }

  /** A body left to the processor for its sheet's sake: counted once a drawing for the sheet. */
  private wait(maps: SheetMaps): undefined {
    this.refused.waits++;
    const w = this.waited.get(maps);
    if (!w) this.waited.set(maps, { n: 1, at: this.drawing });
    else if (w.at !== this.drawing) {
      w.n++;
      w.at = this.drawing;
    }
    return undefined;
  }

  /** Packs and sends the next picture of the sheet under way, read as it was when its first one went; with the last one the sheet is on the card. */
  private sendNext(): void {
    const m = this.making!;
    const { d, sent } = this;
    const { from } = m;
    const t0 = performance.now();
    const k = m.made.length;
    const w = k === 1 ? from.nw : from.aw;
    const h = k === 1 ? from.nh : from.ah;
    const bytes = w * h * 4;
    const picture = d.picture(w, h);
    m.made.push(picture);
    d.send(picture, 0, 0, w, h, k === 0 ? sheetBytes(from) : k === 1 ? new Uint8Array(from.normal.buffer, from.normal.byteOffset, bytes) : colourBytes(from));
    sent.sheetBytes += bytes;
    this.sentNow += bytes;
    this.msNow += performance.now() - t0;
    if (this.sentNow > sent.sendMost) sent.sendMost = this.sentNow;
    if (this.msNow > sent.sendMs) sent.sendMs = this.msNow;
    if (m.made.length < (from.colours ? 3 : 2)) return;
    this.making = undefined;
    this.sheets.set(m.maps, { sheet: m.made[0]!, normal: m.made[1]!, colour: m.made[2], from, bytes: m.bytes, used: this.drawing });
    sent.sheets++;
    const waited = this.waited.get(m.maps);
    if (waited && waited.n > sent.waitMost) sent.waitMost = waited.n;
    this.waited.delete(m.maps);
  }

  /** Draws every body asked since `begin`, lit under `grade` (the evening's, when the knee reads it). */
  flush(grade: { row: GradeRow; top: GradeTop } | undefined): void {
    const { d, queue, shared } = this;
    const n = queue.length;
    if (!n) return;
    const page = this.pagePicture!;
    const rows = this.page.rows();
    d.send(page, 0, 0, PAGE_W, rows, this.page.bytes.subarray(0, rows * PAGE_W * 4));
    this.sent.bytes += rows * PAGE_W * 4;
    // the grade's numbers only when the evening's row is another one
    if (this.gradeRow !== (grade?.row ?? null)) {
      d.set(TEXEL, gradeNumbers(grade));
      this.gradeRow = grade?.row ?? null;
    }
    const { body, sum } = this;
    [body[1], body[2]] = SHARED.p1;
    for (let k = 0; k < n; k++) {
      body[0] = queue[k]!.at.at;
      const s = queue[k]!.sheet;
      d.draw(FIRST, shared.p1, [page, s.sheet, s.normal], { uBody: body }, 1, false);
    }
    sum[0] = 0;
    [sum[1], sum[2]] = SHARED.s1;
    d.draw(SUM, shared.s1, [page, d.read(shared.p1)], { uSum: sum }, n, false);
    sum[0] = 1;
    [sum[1], sum[2]] = SHARED.s2;
    d.draw(SUM, shared.s2, [page, d.read(shared.s1)], { uSum: sum }, n, false);
    const sums = d.read(shared.s2);
    for (let k = 0; k < n; k++) {
      const q = queue[k]!;
      const s = q.sheet;
      body[0] = q.at.at;
      body[1] = q.tw;
      body[2] = q.th;
      d.draw(TEXEL, q.target, [page, s.sheet, s.normal, s.colour ?? s.sheet, sums], { uBody: body }, 1, true);
    }
    this.sent.draws += 2 * n + 2;
    this.sent.bodies += n;
    this.clear();
  }

  destroy(): void {
    this.forget();
  }
}

type Picture = Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper;
type Context = Phaser.Renderer.WebGL.DrawingContext;

/**
 * The game's own context as the bodies' card: `copy` the index of the engine's blend that writes a texel as it is; the programs for a pool of `passes` passes whose colour tables run to
 * `lutMax`. Throws when the card reads too few pictures at once.
 */
export function bodyCardOf(renderer: PoolRenderer, copy: number, passes: number, lutMax: number): BodyDevice<Picture, Context> {
  const r = renderer as CardRenderer;
  const texts = bodyPrograms(passes, lutMax);
  const most = Math.max(...texts.map((t) => t.units.length));
  if (r.maxTextures < most) throw new Error(`only ${r.maxTextures} pictures at once`);
  const { gl } = r;
  const widest = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const programs: ({ program: ReturnType<CardRenderer['createProgram']>; vao: ReturnType<CardRenderer['createVAO']> } | undefined)[] = texts.map(() => undefined);
  const contexts = new WeakMap<Context, { framebuffer: unknown; w: number; h: number; c: Context }>();
  let first: Picture | undefined;
  return {
    ready: () => !r.contextLost,
    epoch: () => first?.webGLTexture,
    widest: () => widest,
    make: (k) => {
      if (programs[k]) return;
      const t = texts[k]!;
      const program = r.createProgram(t.vs, t.fs);
      t.units.forEach((name, i) => program.setUniform(name, i));
      programs[k] = { program, vao: r.createVAO(program, null, []) };
    },
    picture: (w, h) => {
      // the card refuses a larger one without a throw, and what reads it would stay empty: thrown here, the processor takes over
      if (Math.max(w, h) > widest) throw new Error(`a picture of ${w} x ${h} is over the card's ${widest}`);
      const t = r.createTexture2D(0, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.RGBA, undefined, w, h, false, true, false);
      first ??= t;
      return t;
    },
    send: (t, x, y, w, h, bytes) => {
      r.glTextureUnits.bind(t, 0);
      r.glWrapper.updateTexturing({ texturing: { flipY: false, premultiplyAlpha: false } });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    },
    drop: (t) => {
      if (t === first) first = undefined;
      r.deleteTexture(t);
    },
    read: (target) => target.texture as Picture,
    set: (k, u) => {
      for (const name in u) programs[k]!.program.setUniform(name, u[name] as number[]);
    },
    draw: (k, target, pictures, u, n, clear) => {
      let e = contexts.get(target);
      if (!e || e.framebuffer !== target.framebuffer || e.w !== target.width || e.h !== target.height) {
        const c = target.getClone();
        c.setScissorBox(0, 0, target.width, target.height);
        e = { framebuffer: target.framebuffer, w: target.width, h: target.height, c };
        contexts.set(target, e);
      }
      const { program, vao } = programs[k]!;
      e.c.setBlendMode(copy);
      r.renderNodes.startStandAloneRender();
      if (clear) e.c.clear(gl.COLOR_BUFFER_BIT);
      for (const name in u) program.setUniform(name, u[name] as number[]);
      r.drawInstancedArrays(e.c, pictures as Picture[], program, vao, 0, 4, n);
    },
    destroy: () => {
      for (const made of programs) {
        if (!made) continue;
        const { program, vao } = made;
        const k = r.glVAOWrappers.indexOf(vao);
        if (k >= 0) r.glVAOWrappers.splice(k, 1);
        // as in pool-gl.ts: no vertex array of the engine's is bound when the program goes
        r.glWrapper.updateVAO({ vao: null });
        vao.destroy();
        r.deleteProgram(program);
      }
    },
  };
}
