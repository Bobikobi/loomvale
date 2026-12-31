/**
 * The grade's numbers, its pure maths and its shader text (valley step F3, public #1030), kept apart from painted-grade.ts so that code that needs no renderer (the unit tests, the fit tool)
 * can read them without loading Phaser. The same shape as grass-shader.ts.
 *
 * ONE colour pass over the whole frame, after everything is drawn: a 3 x 3 matrix, a tone curve (gamma, then an S-curve), a saturation, a tint in the shadows and a tint in the lights, and a
 * soft lift round the figure. Every sprite passes through the same numbers, so the land, the kit objects and the cast are pulled toward one picture. The numbers are fields of the light
 * table's rows (painted-light.json `grade`) and are drawn between two rows like every other field; a row with no `grade` is the engine's own colour (k = 0), and a line between a graded
 * row and an ungraded one keeps the graded row's numbers and fades only `k`, so the grade comes in and goes out without its colour sliding.
 *
 * At `k` 0 the frame keeps its engine colours. Lightning adds light after the grade.
 */
import { HAZE } from './morning-haze';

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
  /** the secondary (round 2): a hue shift in degrees for each of the three bands (SECOND_CENTRES_DEG), signed; 0 each is no shift */
  hue: readonly [number, number, number];
  /** the secondary's chroma gain for each band; 1 each is no change */
  chroma: readonly [number, number, number];
  /** the water's own band, read from the SOURCE colour (WATER_BAND): how much of it is taken (0 to 1), the turn of the source's hue in degrees (above 0 toward blue), its chroma gain, the band's middle on the source's opponent plane in degrees (it follows the hour's light), and how much of a low sun is on the water (0 to 1: the foam's warmth, the shallows' window); 0 first is no band */
  water: readonly [number, number, number, number, number];
  /** how much of the figure's own skin colour is held back from the grade (FIGURE_KEEP): 1 by day, 0 in the evening, when the hour's light falls on her as on the ground and the trees */
  own: number;
  /** how far the skin held back goes to its own grey: a storm's paler colour (storm-light.ts stormGrade); none in any row of the table */
  pale?: number;
}

export const IDENTITY_MAT: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export const IDENTITY_GRADE: GradeRow = { k: 0, mat: IDENTITY_MAT, gamma: 1, contrast: 0, sat: 1, shadow: [0, 0, 0], light: [0, 0, 0], pool: 0, hue: [0, 0, 0], chroma: [1, 1, 1], water: [0, 0, 1, 200, 0], own: 1 };

/**
 * The secondary (a colourist's hue-band correction, public #1030 round 2): after the tints, a chroma gain and a small hue shift per band, so the roof, the path and the grass can each reach the
 * target's colour without the global numbers moving a material the others need. Done on the colour's opponent plane (a = (r - luma) / .587, b = (luma - b) / .587; luma is untouched), where the
 * bands stand at these angles (the roof, the path and the grass of the sunset frame it was made on) and reach SECOND_HALF_DEG to each side, a smoothstep of the cosine: no mask, no edge. A grey takes none
 * of it. The sunset rows need none since 23.12.2026; the two sunrise rows (06:30, 07:30) use it.
 */
export const SECOND_CENTRES_DEG = [45, 60, 76] as const;
export const SECOND_HALF_DEG = 20;

/**
 * The water's band (the sunset's green river, DECISIONS 2026-12-22): a strong matrix, like those of the sunrise and of 20:00 on (and the sunset's until 23.12.2026), turns a teal green and its foam lime. A band on
 * the graded colour cannot mend it: there the water already stands among the trees' dark greens and the foam among the grass. In the SOURCE the water's opponent angle stands far from the plants', so
 * this band is keyed on it. Inside it the pixel keeps the grade's own light (its luma, so the water darkens with the evening as the land does) and takes the source's hue and chroma, turned and scaled by
 * the row; a pale one (luma `pale`) goes to neutral. Full within `fullDeg` of the row's middle, none from `halfDeg`. The foam is lit warm at a low sun and stands off the water's angle, so it has a
 * window of its own beside it (`near`, the near greys on the green side of the sand), light ones by `foam`. A low sun turns the painted shallows round a stone the same way, so with the row's `sun` the
 * window opens for the dark near greys too (`shallow`), and the foam takes a share of the sunset (`warm`, a third of the sand's own warmth, at the sand's angle): at pure neutral it read as cold noise
 * beside the sun's glints. The gate is the secondary's: a grey takes none of either.
 * With no sun the mist lays the night's blue over the leaves and turns them to the water's angle too, but thin: there the band asks for a strong colour, the chroma over the luma (`strong`).
 */
export const WATER_BAND = {
  fullDeg: 20,
  halfDeg: 35,
  pale: [0.3, 0.5],
  near: { centreDeg: 140, fullDeg: 45, halfDeg: 60 },
  foam: { luma: [0.3, 0.42], chroma: [0.22, 0.3] },
  shallow: { luma: [0.12, 0.18], chroma: [0.14, 0.2] },
  warm: { deg: 78, share: 0.35 },
  strong: [0.45, 0.8],
} as const;

/** The pool's reach round the figure, in screen heights (the figure is about a seventh of one), and how its light falls off. */
export const GRADE_POOL = { radius: 0.34 } as const;

/**
 * By day the figure keeps her own colour through the grade (the owner, 30.11: the warm body of B turned yellow); from 17:30 to 21:30 the row's `own` is 0 and she takes the evening's light as the
 * trees and the stones beside her do, with a straight line between 16:00 and 17:30. The pass cannot tell her pixels from the ground's by their colour, so it reads the frame of
 * her sheet that was just drawn, laid over the screen where it was drawn (`figureRect`): where that frame is opaque, the warm, saturated skin (red over green over blue, saturation from `satMin` to
 * `satFull`) is kept. Stone (saturation about 0.55), grass and the dark outline are not warm enough or not warm at all, and take the grade as before.
 * What stands in front of her is not her: the grass over her feet is taken off by the mask her own sprite wears (`uGrass`), and a trunk, a fence or a wall by a mask of her body less those
 * (figure-mask.ts), which then stands in for her sheet.
 * Until 23.12 the place was an ellipse hung from her ground point, which stands over the drawn soles: it left her legs out and took in the ground round her head.
 */
export const FIGURE_KEEP = { satMin: 0.58, satFull: 0.66 } as const;

/** What `figureRect` reads of the sprite: its place, its size, its flip and its origin in the frame's own pixels. */
export interface FigureSprite { readonly x: number; readonly y: number; readonly scaleX: number; readonly scaleY: number; readonly flipX: boolean; readonly displayOriginX: number; readonly displayOriginY: number }
/** The part of the sheet the sprite shows (a frame, or its crop): where it lies in the untrimmed frame, its size, and its corners in the sheet (0..1). */
export interface FigurePart { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly u0: number; readonly v0: number; readonly u1: number; readonly v1: number }

/**
 * Where the figure's frame lies on the screen, for the shader: into `box` its corner (0..1 of the frame, y down) and one over its size (the width negative when she is flipped, all 0 when there is
 * nothing to show), into `cut` the frame's corner and size in its sheet. `matrix` is the camera's own [a, b, c, d, e, f], which never turns here; `realWidth` is the untrimmed frame's width.
 * The same sums as the engine's own quad (Phaser's TransformerImage), so the shape sits on the drawing. Writes into the two arrays and makes none.
 */
export function figureRect(box: Float32Array | number[], cut: Float32Array | number[], matrix: ArrayLike<number>, w: number, h: number, spr: FigureSprite, part: FigurePart, realWidth: number): void {
  const flip = spr.flipX ? -1 : 1;
  const left = part.x - spr.displayOriginX + (spr.flipX ? 2 * spr.displayOriginX - realWidth : 0);
  const wide = (matrix[0]! * spr.scaleX * flip * part.width) / w;
  const tall = (matrix[3]! * spr.scaleY * part.height) / h;
  if (wide === 0 || tall === 0) {
    box.fill(0);
    return;
  }
  box[0] = (matrix[0]! * (spr.x + spr.scaleX * flip * left) + matrix[4]!) / w;
  box[1] = (matrix[3]! * (spr.y + spr.scaleY * (part.y - spr.displayOriginY)) + matrix[5]!) / h;
  box[2] = 1 / wide;
  box[3] = 1 / tall;
  cut[0] = part.u0;
  cut[1] = part.v0;
  cut[2] = part.u1 - part.u0;
  cut[3] = part.v1 - part.v0;
}

/** Luma of the shader and of the CPU copy: the same weights. */
export const LUMA = [0.299, 0.587, 0.114] as const;

/** A row of painted-light.json as the grade reads it: the fields it names, the others filled from the engine's own. */
export function gradeOf(row: { grade?: Partial<GradeRow> } | undefined): GradeRow | undefined {
  const g = row?.grade;
  if (!g) return undefined;
  return { ...IDENTITY_GRADE, ...g, mat: g.mat ?? IDENTITY_MAT, shadow: g.shadow ?? [0, 0, 0], light: g.light ?? [0, 0, 0], hue: g.hue ?? [0, 0, 0], chroma: g.chroma ?? [1, 1, 1], water: g.water ?? IDENTITY_GRADE.water };
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixN = (a: readonly number[], b: readonly number[], t: number): number[] => a.map((v, i) => mix(v, b[i]!, t));

/** The band between two rows: a side with none keeps the other side's numbers, so only its share fades (as `k` does for the whole row). */
function waterBetween(a: GradeRow['water'], b: GradeRow['water'], t: number): GradeRow['water'] {
  const from = a[0] > 0 ? a : b;
  const to = b[0] > 0 ? b : a;
  return [mix(a[0], b[0], t), mix(from[1], to[1], t), mix(from[2], to[2], t), mix(from[3], to[3], t), mix(from[4], to[4], t)];
}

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
    hue: mixN(a.hue, b.hue, t) as [number, number, number],
    chroma: mixN(a.chroma, b.chroma, t) as [number, number, number],
    water: waterBetween(a.water, b.water, t),
    own: mix(a.own, b.own, t),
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
const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** The secondary on one colour (0..1 per channel): the shader's maths. */
export function secondary(v: readonly number[], hue: readonly number[], chroma: readonly number[]): number[] {
  const out = [v[0]!, v[1]!, v[2]!];
  secondaryInto(out, hue, chroma);
  return out;
}

function secondaryInto(v: number[], hue: readonly number[], chroma: readonly number[]): void {
  const l = v[0]! * LUMA[0] + v[1]! * LUMA[1] + v[2]! * LUMA[2];
  const a = (v[0]! - l) / 0.587;
  const b = (l - v[2]!) / 0.587;
  const ch = Math.hypot(a, b);
  const dx = a / Math.max(ch, 1e-5);
  const dy = b / Math.max(ch, 1e-5);
  const cosw = Math.cos((SECOND_HALF_DEG * Math.PI) / 180);
  let rot = 0;
  let gain = 0;
  for (let k = 0; k < 3; k++) {
    const rad = (SECOND_CENTRES_DEG[k]! * Math.PI) / 180;
    const w = smooth(cosw, 1, dx * Math.cos(rad) + dy * Math.sin(rad));
    rot += w * ((hue[k]! * Math.PI) / 180);
    gain += w * (chroma[k]! - 1);
  }
  const gate = smooth(0.000225, 0.0036, ch * ch);   // the shader's gate, on the chroma squared (no square root)
  rot *= gate;
  gain = 1 + gain * gate;
  const a2 = gain * (Math.cos(rot) * a - Math.sin(rot) * b);
  const b2 = gain * (Math.sin(rot) * a + Math.cos(rot) * b);
  const r = l + 0.587 * a2;
  const bl = l - 0.587 * b2;
  const g = (l - LUMA[0] * r - LUMA[2] * bl) / LUMA[1];
  v[0] = clamp01(r);
  v[1] = clamp01(g);
  v[2] = clamp01(bl);
}

const cosDeg = (deg: number): number => Math.cos((deg * Math.PI) / 180);
const sinDeg = (deg: number): number => Math.sin((deg * Math.PI) / 180);
const { near: NEAR, foam: FOAM, shallow: SHALLOW, warm: WARMTH } = WATER_BAND;
/** the sunset's share on the foam, as red and blue moved for each unit of luma (the opponent plane's 0.587 taken in) */
export const FOAM_WARM = [0.587 * WARMTH.share * cosDeg(WARMTH.deg), 0.587 * WARMTH.share * sinDeg(WARMTH.deg)] as const;

/** How much of the water's band a source colour takes, 0 to 1 (before the row's own share): the water by its opponent angle round `centreDeg`, the foam (and with `sun` the shallows) by its window, none for a grey. */
export function waterWeight(c: readonly number[], centreDeg: number, sun: number): number {
  return waterWeightOf(c[0]!, c[1]!, c[2]!, centreDeg, sun);
}

function waterWeightOf(r: number, g: number, b0: number, centreDeg: number, sun: number): number {
  const l = r * LUMA[0] + g * LUMA[1] + b0 * LUMA[2];
  const a = (r - l) / 0.587;
  const b = (l - b0) / 0.587;
  const ch2 = a * a + b * b;
  const n = Math.sqrt(Math.max(ch2, 1e-7));
  const strong = smooth(WATER_BAND.strong[0] ** 2, WATER_BAND.strong[1] ** 2, ch2 / Math.max(l * l, 1e-5));
  const water = smooth(cosDeg(WATER_BAND.halfDeg), cosDeg(WATER_BAND.fullDeg), (a * cosDeg(centreDeg) + b * sinDeg(centreDeg)) / n) * mix(strong, 1, sun);
  const near = smooth(cosDeg(NEAR.halfDeg), cosDeg(NEAR.fullDeg), (a * cosDeg(NEAR.centreDeg) + b * sinDeg(NEAR.centreDeg)) / n);
  const foam = smooth(FOAM.luma[0], FOAM.luma[1], l) * (1 - smooth(FOAM.chroma[0] ** 2, FOAM.chroma[1] ** 2, ch2));
  const shallow = sun * smooth(SHALLOW.luma[0], SHALLOW.luma[1], l) * (1 - smooth(SHALLOW.chroma[0] ** 2, SHALLOW.chroma[1] ** 2, ch2));
  return Math.max(water, near * Math.max(foam, shallow)) * smooth(0.000225, 0.0036, ch2);
}

/** The water's band on one graded colour `v` whose source is `c`: the shader's maths. */
export function waterBand(c: readonly number[], v: readonly number[], water: readonly number[]): number[] {
  const out = [v[0]!, v[1]!, v[2]!];
  waterBandInto(c[0]!, c[1]!, c[2]!, out, water);
  return out;
}

function waterBandInto(r0: number, g0: number, b0: number, v: number[], water: readonly number[]): void {
  const w = waterWeightOf(r0, g0, b0, water[3]!, water[4]!) * water[0]!;
  if (w <= 0) return;
  const lc = r0 * LUMA[0] + g0 * LUMA[1] + b0 * LUMA[2];
  const a = (r0 - lc) / 0.587;
  const b = (lc - b0) / 0.587;
  const l = v[0]! * LUMA[0] + v[1]! * LUMA[1] + v[2]! * LUMA[2];
  const pale = smooth(WATER_BAND.pale[0], WATER_BAND.pale[1], l);
  const gain = water[2]! * (1 - pale);
  const warm = water[4]! * pale * l;
  const cs = cosDeg(water[1]!) * gain;
  const sn = sinDeg(water[1]!) * gain;
  const r = l + 0.587 * (cs * a - sn * b) + warm * FOAM_WARM[0];
  const bl = l - 0.587 * (sn * a + cs * b) - warm * FOAM_WARM[1];
  const g = (l - LUMA[0] * r - LUMA[2] * bl) / LUMA[1];
  v[0] = mix(v[0]!, clamp01(r), w);
  v[1] = mix(v[1]!, clamp01(g), w);
  v[2] = mix(v[2]!, clamp01(bl), w);
}

/** One colour (0..1 per channel) through the grade, on the CPU: the shader's own maths, for the fit and the tests. `pool` is the pool's distance weight here, 0 to 1 (1 at the figure's feet); the shader's smoothstep of it is applied here too. */
/** How much of the engine's colour is kept at a pixel of colour `c` where her drawn frame has the alpha `body`: the warm skin only. */
export function figureKeep(c: readonly [number, number, number], body: number): number {
  const mx = Math.max(c[0], c[1], c[2]);
  const mn = Math.min(c[0], c[1], c[2]);
  const sat = mx > 0 ? (mx - mn) / mx : 0;
  const t = Math.min(1, Math.max(0, (sat - FIGURE_KEEP.satMin) / (FIGURE_KEEP.satFull - FIGURE_KEEP.satMin)));
  return c[0] >= c[1] && c[1] >= c[2] ? body * t * t * (3 - 2 * t) : 0;
}

export function applyGrade(c: readonly [number, number, number], g: GradeRow, pool = 0, body = 0): [number, number, number] {
  const m = g.mat;
  let v = [0, 1, 2].map((r) => clamp01(m[r * 3]! * c[0] + m[r * 3 + 1]! * c[1] + m[r * 3 + 2]! * c[2]));
  v = v.map((x) => Math.pow(x, 1 / g.gamma));
  v = v.map((x) => mix(x, x * x * (3 - 2 * x), g.contrast));
  const l0 = v[0]! * LUMA[0] + v[1]! * LUMA[1] + v[2]! * LUMA[2];
  v = v.map((x) => mix(l0, x, g.sat));
  const l = clamp01(v[0]! * LUMA[0] + v[1]! * LUMA[1] + v[2]! * LUMA[2]);
  v = v.map((x, i) => clamp01(x + g.shadow[i]! * (1 - l) * (1 - l) + g.light[i]! * l * l));
  if (g.hue.some((h) => h !== 0) || g.chroma.some((c) => c !== 1)) v = secondary(v, g.hue, g.chroma);
  if (g.water[0] > 0) v = waterBand(c, v, g.water);
  const pw = clamp01(pool);
  v = v.map((x) => clamp01(x * (1 + g.pool * pw * pw * (3 - 2 * pw))));
  const keep = figureKeep(c, body) * g.own;
  const grey = c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
  const own = (x: number): number => mix(x, grey, g.pale ?? 0);
  return [mix(mix(c[0], v[0]!, g.k), own(c[0]), keep), mix(mix(c[1], v[1]!, g.k), own(c[1]), keep), mix(mix(c[2], v[2]!, g.k), own(c[2]), keep)];
}

/**
 * The brightest channel of one colour through the grade (applyGrade with no figure), with no array made per colour: the night pool's knee asks it for many
 * pixels a redraw (pool-casters.ts kneeTexel), so a lit body is held under white after the grade too.
 */
export function gradeTop(r: number, gr: number, b: number, g: GradeRow, pool = 0): number {
  return gradeTopOf(g, pool)(r, gr, b);
}

/**
 * The brightest channel of a colour through one grade row at one pool weight. `below(x)`: a brightest channel in (0..1) under which no colour shows over `x` through it
 * (a safe bound, worked out once); `calm` is free for a caller to keep one such answer on.
 */
export interface GradeTop {
  (r: number, g: number, b: number): number;
  below(x: number): number;
  calm?: number;
}

/** gradeTop with the row read once: the pool's knee makes one a fill and asks it for each texel, so nothing about the row is worked out again per pixel. */
export function gradeTopOf(g: GradeRow, pool = 0): GradeTop {
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = g.mat as unknown as [number, number, number, number, number, number, number, number, number];
  const p = 1 / g.gamma;
  const { contrast, sat, k } = g;
  const [s0, s1, s2] = g.shadow as unknown as [number, number, number];
  const [h0, h1, h2] = g.light as unknown as [number, number, number];
  const turned = g.hue.some((h) => h !== 0) || g.chroma.some((c) => c !== 1);
  const pw = clamp01(pool);
  const up = 1 + g.pool * pw * pw * (3 - 2 * pw);
  const curve = (x: number): number => {
    const y = Math.pow(clamp01(x), p);
    return mix(y, y * y * (3 - 2 * y), contrast);
  };
  // The bands write into this grade’s own RGB scratch. Only a scalar leaves top.
  const rgb = [0, 0, 0];
  const top = ((r: number, gr: number, b: number) => {
    let v0 = curve(m0 * r + m1 * gr + m2 * b);
    let v1 = curve(m3 * r + m4 * gr + m5 * b);
    let v2 = curve(m6 * r + m7 * gr + m8 * b);
    const l0 = v0 * LUMA[0] + v1 * LUMA[1] + v2 * LUMA[2];
    v0 = mix(l0, v0, sat);
    v1 = mix(l0, v1, sat);
    v2 = mix(l0, v2, sat);
    const l = clamp01(v0 * LUMA[0] + v1 * LUMA[1] + v2 * LUMA[2]);
    const dark = (1 - l) * (1 - l);
    const lit = l * l;
    v0 = clamp01(v0 + s0 * dark + h0 * lit);
    v1 = clamp01(v1 + s1 * dark + h1 * lit);
    v2 = clamp01(v2 + s2 * dark + h2 * lit);
    const water = g.water;
    if (turned || water[0] > 0) {
      rgb[0] = v0;
      rgb[1] = v1;
      rgb[2] = v2;
      if (turned) secondaryInto(rgb, g.hue, g.chroma);
      if (water[0] > 0) waterBandInto(r, gr, b, rgb, water);
      v0 = rgb[0]!;
      v1 = rgb[1]!;
      v2 = rgb[2]!;
    }
    return Math.max(mix(r, clamp01(v0 * up), k), mix(gr, clamp01(v1 * up), k), mix(b, clamp01(v2 * up), k));
  }) as GradeTop;
  // the most any colour whose brightest channel is `x` shows: each channel's curve at its matrix row's positive weights, the saturation's push, the tints' positive parts
  const reach = [Math.max(0, m0) + Math.max(0, m1) + Math.max(0, m2), Math.max(0, m3) + Math.max(0, m4) + Math.max(0, m5), Math.max(0, m6) + Math.max(0, m7) + Math.max(0, m8)];
  const tints = Math.max(0, s0, s1, s2) + Math.max(0, h0, h1, h2);
  const steady = !turned && contrast >= 0 && contrast <= 1;
  const most = (x: number): number => {
    if (!steady) return 1;
    const v = Math.max(1, sat) * Math.max(curve(reach[0]! * x), curve(reach[1]! * x), curve(reach[2]! * x)) + tints;
    // the water's band lays the source's chroma (at most 0.8934 x once scaled by 0.587, a pure blue's) on the graded luma, and none of it from the luma where a pale pixel is neutral; the foam's warmth lifts red a little
    const band = g.water[0] > 0 ? Math.max(v, Math.min(v, WATER_BAND.pale[1]) + 0.8934 * x * g.water[2]) + g.water[4] * FOAM_WARM[0] * v : v;
    return (1 - k) * x + k * Math.min(1, band * up);
  };
  top.below = (x: number): number => {
    let lo = 0;
    let hi = 1;
    if (most(hi) <= x) return hi;
    for (let it = 0; it < 24; it++) {
      const mid = (lo + hi) / 2;
      if (most(mid) <= x) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  return top;
}

export const GRADE_FS = `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uMainSampler;
uniform mat3 uMat;
uniform vec4 uCurve;
uniform vec3 uShadow;
uniform vec3 uLight;
uniform float uFlash;
uniform float uHaze;
uniform vec4 uFig;
uniform float uOwn;
uniform float uPale;
uniform sampler2D uBody;
uniform vec4 uBox;
uniform vec4 uCut;
uniform sampler2D uGrass;
uniform vec4 uGrassCut;
uniform vec4 uSecA;
uniform vec3 uSecB;
uniform vec3 uWater;
uniform vec3 uWaterDir;
varying vec2 outTexCoord;
const vec3 LUMA = vec3(${LUMA[0]}, ${LUMA[1]}, ${LUMA[2]});
const vec2 SEC0 = vec2(${Math.cos((SECOND_CENTRES_DEG[0] * Math.PI) / 180).toFixed(6)}, ${Math.sin((SECOND_CENTRES_DEG[0] * Math.PI) / 180).toFixed(6)});
const vec2 SEC1 = vec2(${Math.cos((SECOND_CENTRES_DEG[1] * Math.PI) / 180).toFixed(6)}, ${Math.sin((SECOND_CENTRES_DEG[1] * Math.PI) / 180).toFixed(6)});
const vec2 SEC2 = vec2(${Math.cos((SECOND_CENTRES_DEG[2] * Math.PI) / 180).toFixed(6)}, ${Math.sin((SECOND_CENTRES_DEG[2] * Math.PI) / 180).toFixed(6)});
const float SEC_COSW = ${Math.cos((SECOND_HALF_DEG * Math.PI) / 180).toFixed(6)};
const vec2 NEAR_DIR = vec2(${cosDeg(NEAR.centreDeg).toFixed(6)}, ${sinDeg(NEAR.centreDeg).toFixed(6)});
void main () {
  vec4 src = texture2D(uMainSampler, outTexCoord);
  if (uCurve.w <= 0.0) {
    gl_FragColor = vec4(mix(src.rgb, vec3(src.a), uFlash), src.a);
    return;
  }
  vec3 c = src.a > 0.0 ? src.rgb / src.a : src.rgb;
  vec3 v = clamp(uMat * c, 0.0, 1.0);
  v = pow(v, vec3(1.0 / uCurve.x));
  v = mix(v, v * v * (3.0 - 2.0 * v), uCurve.y);
  float l0 = dot(v, LUMA);
  v = mix(vec3(l0), v, uCurve.z);
  float l = clamp(dot(v, LUMA), 0.0, 1.0);
  v = clamp(v + uShadow * (1.0 - l) * (1.0 - l) + uLight * l * l, 0.0, 1.0);
  if (uSecA.w > 0.0) {
    float sl = dot(v, LUMA);
    vec2 ab = vec2(v.r - sl, sl - v.b) * ${(1 / 0.587).toFixed(6)};
    float sc2 = dot(ab, ab);
    vec2 sd = ab * inversesqrt(max(sc2, 0.0000001));
    vec3 sw = smoothstep(SEC_COSW, 1.0, vec3(dot(sd, SEC0), dot(sd, SEC1), dot(sd, SEC2)));
    float gate = smoothstep(0.000225, 0.0036, sc2);
    float rot = dot(sw, uSecA.xyz) * gate;
    float gn = 1.0 + dot(sw, uSecB) * gate;
    float rr = rot * rot;
    vec2 cs = vec2(1.0 - 0.5 * rr, rot * (1.0 - rr * 0.16666667));
    vec2 ab2 = gn * vec2(cs.x * ab.x - cs.y * ab.y, cs.y * ab.x + cs.x * ab.y);
    float r2 = sl + 0.587 * ab2.x;
    float b2 = sl - 0.587 * ab2.y;
    v = clamp(vec3(r2, (sl - LUMA.r * r2 - LUMA.b * b2) / LUMA.g, b2), 0.0, 1.0);
  }
  if (uWater.x > 0.0) {
    float wl = dot(c, LUMA);
    vec2 wab = vec2(c.r - wl, wl - c.b) * ${(1 / 0.587).toFixed(6)};
    float wc2 = dot(wab, wab);
    vec2 wd = wab * inversesqrt(max(wc2, 0.0000001));
    float nearK = smoothstep(${cosDeg(NEAR.halfDeg).toFixed(6)}, ${cosDeg(NEAR.fullDeg).toFixed(6)}, dot(wd, NEAR_DIR));
    float foam = smoothstep(${FOAM.luma[0].toFixed(3)}, ${FOAM.luma[1].toFixed(3)}, wl) * (1.0 - smoothstep(${(FOAM.chroma[0] ** 2).toFixed(6)}, ${(FOAM.chroma[1] ** 2).toFixed(6)}, wc2));
    float shallow = uWaterDir.z * smoothstep(${SHALLOW.luma[0].toFixed(3)}, ${SHALLOW.luma[1].toFixed(3)}, wl) * (1.0 - smoothstep(${(SHALLOW.chroma[0] ** 2).toFixed(6)}, ${(SHALLOW.chroma[1] ** 2).toFixed(6)}, wc2));
    float strong = smoothstep(${(WATER_BAND.strong[0] ** 2).toFixed(6)}, ${(WATER_BAND.strong[1] ** 2).toFixed(6)}, wc2 / max(wl * wl, 1e-5));
    float ww = uWater.x * max(smoothstep(${cosDeg(WATER_BAND.halfDeg).toFixed(6)}, ${cosDeg(WATER_BAND.fullDeg).toFixed(6)}, dot(wd, uWaterDir.xy)) * mix(strong, 1.0, uWaterDir.z), nearK * max(foam, shallow)) * smoothstep(0.000225, 0.0036, wc2);
    float gl = dot(v, LUMA);
    float pale = smoothstep(${WATER_BAND.pale[0].toFixed(3)}, ${WATER_BAND.pale[1].toFixed(3)}, gl);
    vec2 wt = (1.0 - pale) * vec2(uWater.y * wab.x - uWater.z * wab.y, uWater.z * wab.x + uWater.y * wab.y);
    float warm = uWaterDir.z * pale * gl;
    float wr = gl + 0.587 * wt.x + warm * ${FOAM_WARM[0].toFixed(6)};
    float wb = gl - 0.587 * wt.y - warm * ${FOAM_WARM[1].toFixed(6)};
    v = mix(v, clamp(vec3(wr, (gl - LUMA.r * wr - LUMA.b * wb) / LUMA.g, wb), 0.0, 1.0), ww);
  }
  vec2 d = (outTexCoord - uFig.xy) * vec2(uFig.w, 1.0);
  float pool = uFig.z > 0.0 ? clamp(1.0 - length(d) / ${GRADE_POOL.radius}, 0.0, 1.0) : 0.0;
  v = clamp(v * (1.0 + uFig.z * pool * pool * (3.0 - 2.0 * pool)), 0.0, 1.0);
  float body = 0.0;
  if (uBox.w > 0.0) {
    vec2 q = (vec2(outTexCoord.x, 1.0 - outTexCoord.y) - uBox.xy) * uBox.zw;
    if (q.x >= 0.0 && q.x < 1.0 && q.y >= 0.0 && q.y < 1.0) {
      body = texture2D(uBody, uCut.xy + q * uCut.zw).a;
      if (uGrassCut.z > 0.0) body *= 1.0 - texture2D(uGrass, uGrassCut.xy + q * uGrassCut.zw).a;
    }
  }
  float cmax = max(c.r, max(c.g, c.b));
  float csat = cmax > 0.0 ? (cmax - min(c.r, min(c.g, c.b))) / cmax : 0.0;
  float keep = uOwn * body * smoothstep(${FIGURE_KEEP.satMin}, ${FIGURE_KEEP.satFull}, csat) * step(c.g, c.r) * step(c.b, c.g);
  vec3 graded = mix(mix(c, v, uCurve.w), mix(c, vec3(dot(c, LUMA)), uPale), keep);
  if (uHaze > 0.0) graded = mix(graded, vec3(${HAZE.sky.map((x) => x.toFixed(3)).join(', ')}), uHaze * outTexCoord.y * clamp((1.0 - dot(graded, LUMA)) * ${HAZE.spare.toFixed(3)}, 0.0, 1.0));
  gl_FragColor = vec4(mix(graded, vec3(1.0), uFlash) * src.a, src.a);
}
`;
