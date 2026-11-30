import { MAX_LAMPS, MAX_WINDOWS } from './town-light';

/**
 * The grade's numbers, its pure maths and its shader text (valley step F3, public #1030), kept apart from painted-grade.ts so that code that needs no renderer (the unit tests, the fit tool)
 * can read them without loading Phaser. The same shape as grass-shader.ts.
 *
 * ONE colour pass over the whole frame, after everything is drawn: a 3 x 3 matrix, a tone curve (gamma, then an S-curve), a saturation, a tint in the shadows and a tint in the lights, and a
 * soft lift round the figure. Every sprite passes through the same numbers, so the land, the kit objects and the cast are pulled toward one picture. The numbers are fields of the light
 * table's rows (painted-light.json `grade`) and are drawn between two rows like every other field; a row with no `grade` is the engine's own colour (k = 0), and a line between a graded
 * row and an ungraded one keeps the graded row's numbers and fades only `k`, so the grade comes in and goes out without its colour sliding.
 *
 * `k` 0 is the frame exactly as the engine drew it: the pass is then taken off, not run with nothing to do (painted-grade.ts `active`).
 */

/** A row's grade. Missing fields are the engine's own (the matrix the identity, the curve flat, the tints none). */
export interface GradeRow {
  /** how much of the graded colour is taken, 0 to 1; 0 is the engine's colour and takes the pass off */
  k: number;
  /** a 3 x 3 colour matrix, row by row: out.r = m[0] r + m[1] g + m[2] b ... The fit's own (stage b) and, by hand, a gain per channel on its diagonal */
  mat: readonly number[];
  /** the midtone curve, above 1 lifts the middle and leaves black and white where they are */
  gamma: number;
  /** how much of an S-curve is mixed in, 0 none; it deepens the shadows and brightens the lights round the middle */
  contrast: number;
  /** 1 is the engine's own colour, 0 grey */
  sat: number;
  /** what is added per channel where the frame is dark (weight (1 - luma)^2), signed */
  shadow: readonly [number, number, number];
  /** what is added per channel where the frame is light (weight luma^2), signed */
  light: readonly [number, number, number];
  /** how much brighter the ground is made round the figure, a share (0.1 is ten percent at her feet) */
  pool: number;
}

export const IDENTITY_MAT: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export const IDENTITY_GRADE: GradeRow = { k: 0, mat: IDENTITY_MAT, gamma: 1, contrast: 0, sat: 1, shadow: [0, 0, 0], light: [0, 0, 0], pool: 0 };

/** The pool's reach round the figure, in screen heights (the figure is about a seventh of one), and how its light falls off. */
export const GRADE_POOL = { radius: 0.34 } as const;

/** Luma of the shader and of the CPU copy: the same weights. */
export const LUMA = [0.299, 0.587, 0.114] as const;

/** A row of painted-light.json as the grade reads it: the fields it names, the others filled from the engine's own. */
export function gradeOf(row: { grade?: Partial<GradeRow> } | undefined): GradeRow | undefined {
  const g = row?.grade;
  if (!g) return undefined;
  return { ...IDENTITY_GRADE, ...g, mat: g.mat ?? IDENTITY_MAT, shadow: g.shadow ?? [0, 0, 0], light: g.light ?? [0, 0, 0] };
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixN = (a: readonly number[], b: readonly number[], t: number): number[] => a.map((v, i) => mix(v, b[i]!, t));

/** The grade between two rows' grades at `t`: a missing side keeps the other side's numbers and takes k to 0, both missing is the identity. */
export function gradeBetween(a: GradeRow | undefined, b: GradeRow | undefined, t: number): GradeRow {
  if (!a && !b) return IDENTITY_GRADE;
  if (!a) return { ...b!, k: mix(0, b!.k, t) };
  if (!b) return { ...a, k: mix(a.k, 0, t) };
  return {
    k: mix(a.k, b.k, t),
    mat: mixN(a.mat, b.mat, t),
    gamma: mix(a.gamma, b.gamma, t),
    contrast: mix(a.contrast, b.contrast, t),
    sat: mix(a.sat, b.sat, t),
    shadow: mixN(a.shadow, b.shadow, t) as [number, number, number],
    light: mixN(a.light, b.light, t) as [number, number, number],
    pool: mix(a.pool, b.pool, t),
  };
}

/** The grade at a minute of the day: the two rows round it, a straight line, round the clock (the same line as painted-table.ts litAt, `t` from the rows' own minutes). */
export function gradeAt(rows: readonly { minute: number; grade?: Partial<GradeRow> }[], minute: number): GradeRow {
  const n = rows.length;
  if (!n) return IDENTITY_GRADE;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (rows[k]!.minute <= minute) i = k;
  const a = rows[i]!;
  const b = rows[(i + 1) % n]!;
  const span = (b.minute - a.minute + 1440) % 1440 || 1440;
  const t = (((minute - a.minute) % 1440) + 1440) % 1440 / span;
  return gradeBetween(gradeOf(a), gradeOf(b), t);
}

/** True when the grade changes nothing: the pass is then taken off. */
export const isIdentity = (g: GradeRow): boolean => g.k <= 0;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** One colour (0..1 per channel) through the grade, on the CPU: the shader's own maths, for the fit and the tests. `pool` is the pool's distance weight here, 0 to 1 (1 at the figure's feet); the shader's smoothstep of it is applied here too. */
export function applyGrade(c: readonly [number, number, number], g: GradeRow, pool = 0): [number, number, number] {
  const m = g.mat;
  let v = [0, 1, 2].map((r) => clamp01(m[r * 3]! * c[0] + m[r * 3 + 1]! * c[1] + m[r * 3 + 2]! * c[2]));
  v = v.map((x) => Math.pow(x, 1 / g.gamma));
  v = v.map((x) => mix(x, x * x * (3 - 2 * x), g.contrast));
  const l0 = v[0]! * LUMA[0] + v[1]! * LUMA[1] + v[2]! * LUMA[2];
  v = v.map((x) => mix(l0, x, g.sat));
  const l = clamp01(v[0]! * LUMA[0] + v[1]! * LUMA[1] + v[2]! * LUMA[2]);
  v = v.map((x, i) => clamp01(x + g.shadow[i]! * (1 - l) * (1 - l) + g.light[i]! * l * l));
  const pw = clamp01(pool);
  v = v.map((x) => clamp01(x * (1 + g.pool * pw * pw * (3 - 2 * pw))));
  return [mix(c[0], v[0]!, g.k), mix(c[1], v[1]!, g.k), mix(c[2], v[2]!, g.k)];
}

/**
 * The shader. In this order: the town's lamp pools and window halos multiply the engine's colour (the lamp's own light added to the ground's, town-light.ts), then the grade (when `k` is above 0),
 * then the lit glass of the lamps and the windows (emissive: it keeps its own colour, the grade does not move it), then the evening's mist round the figure. Each part is skipped when its level is 0, so
 * a frame with none of them (a day with the grade off) is the source as it was.
 */
export const GRADE_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform mat3 uMat;
uniform vec4 uCurve;
uniform vec3 uShadow;
uniform vec3 uLight;
uniform vec4 uFig;
uniform vec4 uTown;
uniform float uInv;
uniform vec3 uLampGain;
uniform vec3 uHaloGain;
uniform vec4 uGlass;
uniform vec4 uWinCol;
uniform vec4 uMist;
uniform vec4 uMistCol;
uniform vec4 uLampA[${MAX_LAMPS}];
uniform vec4 uWinA[${MAX_WINDOWS}];
uniform vec2 uCount;
uniform vec4 uLampBox;
uniform vec4 uWinBox;
varying vec2 outTexCoord;
const vec3 LUMA = vec3(${LUMA[0]}, ${LUMA[1]}, ${LUMA[2]});
void main () {
  vec4 src = texture2D(uMainSampler, outTexCoord);
  if (uCurve.w <= 0.0 && uTown.x <= 0.0 && uTown.y <= 0.0 && uMist.x <= 0.0) { gl_FragColor = src; return; }
  vec3 c = src.a > 0.0 ? src.rgb / src.a : src.rgb;
  vec2 p = vec2(outTexCoord.x * uFig.w, outTexCoord.y);
  float glass = 0.0;
  float winA = 0.0;
  vec3 winC = vec3(0.0);
  if (uTown.x > 0.0) {
    float pool = 0.0;
    if (p.x > uLampBox.x && p.x < uLampBox.z && p.y > uLampBox.y && p.y < uLampBox.w)
    for (int i = 0; i < ${MAX_LAMPS}; i++) {
      if (float(i) >= uCount.x) break;
      vec4 L = uLampA[i];
      vec2 dd = p - L.xy;
      float r2 = dot(dd, dd) * L.z;
      if (r2 < 1.0) {
        float b = 1.0 - r2;
        pool = max(pool, b * b * b);
        vec2 gd = dd - vec2(0.0, L.w);
        if (dot(gd, gd) < uGlass.w * uGlass.w) glass = max(glass, 1.0 - smoothstep(0.5, 1.0, length(gd) / uGlass.w));
      }
    }
    c = c * (1.0 + uLampGain * pool);
  }
  if (uTown.y > 0.0) {
    float halo = 0.0;
    if (p.x > uWinBox.x && p.x < uWinBox.z && p.y > uWinBox.y && p.y < uWinBox.w)
    for (int i = 0; i < ${MAX_WINDOWS}; i++) {
      if (float(i) >= uCount.y) break;
      vec4 W = uWinA[i];
      vec2 dw = p - W.xy;
      float hr2 = dot(dw, dw) * uInv;
      if (hr2 < 1.0) {
        float b = 1.0 - hr2; halo = max(halo, b * b * b);
        vec2 qa = abs(dw) / uTown.z;
        float inside = (1.0 - smoothstep(W.z - 0.7, W.z, qa.x)) * (1.0 - smoothstep(W.w - 0.7, W.w, qa.y));
        float bar = max(1.0 - smoothstep(0.4, 1.0, qa.x), 1.0 - smoothstep(0.4, 1.0, qa.y));
        if (inside > winA) { winA = inside; winC = uWinCol.rgb * (1.0 - uWinCol.w * bar); }
      }
    }
    c = c * (1.0 + uHaloGain * halo);
  }
  if (uCurve.w > 0.0) {
    vec3 v = clamp(uMat * c, 0.0, 1.0);
    v = pow(v, vec3(1.0 / uCurve.x));
    v = mix(v, v * v * (3.0 - 2.0 * v), uCurve.y);
    float l0 = dot(v, LUMA);
    v = mix(vec3(l0), v, uCurve.z);
    float l = clamp(dot(v, LUMA), 0.0, 1.0);
    v = clamp(v + uShadow * (1.0 - l) * (1.0 - l) + uLight * l * l, 0.0, 1.0);
    vec2 d = (outTexCoord - uFig.xy) * vec2(uFig.w, 1.0);
    float pool = uFig.z > 0.0 ? clamp(1.0 - length(d) / ${GRADE_POOL.radius}, 0.0, 1.0) : 0.0;
    v = clamp(v * (1.0 + uFig.z * pool * pool * (3.0 - 2.0 * pool)), 0.0, 1.0);
    c = mix(clamp(c, 0.0, 1.0), v, uCurve.w);
  } else {
    c = clamp(c, 0.0, 1.0);
  }
  c = mix(c, uGlass.rgb, glass * uTown.x);
  c = mix(c, winC, winA * uTown.y);
  if (uMist.x > 0.0) {
    float md = length(p - vec2(uFig.x * uFig.w, uFig.y));
    // inside the clear ring there is no mist, so none of its work is done there
    if (md > uMist.y) {
      float t = clamp((md - uMist.y) / (uMist.z - uMist.y), 0.0, 1.0);
      t = t * t * (3.0 - 2.0 * t);
      float n = 0.5 * (sin(p.x * 6.0 + uMistCol.w * 0.08 + 1.7 * sin(p.y * 4.0 - uMistCol.w * 0.05)) + sin(p.y * 9.0 + p.x * 3.0 - uMistCol.w * 0.06));
      c = mix(c, uMistCol.rgb, clamp(uMist.x * t * (1.0 + uMist.w * n), 0.0, 1.0));
    }
  }
  gl_FragColor = vec4(c * src.a, src.a);
}
`;
