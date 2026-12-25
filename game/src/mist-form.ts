import { fogSkyOf } from './fogform';
import { type GradeRow, LUMA, applyGrade, gradeAt, isIdentity } from './grade-shader';
import { fogColour, lightOnFog } from './look';
import type { LightRow } from './painted';
import { litAt } from './painted-table';

/**
 * The valley's mist (public #1307; the owner's pick of 22.12.2026, decisions/2026-12-22-valley-mist-level-3.md): it lies over the whole land and only a circle round her stays clear.
 * Three mists over each other, back to front, over a haze that grows with the distance from her: a low one along the ground, a bank at mid height and a high veil. Each has its own way, pace, size
 * and tone, so they slide past each other and the depth is felt. All three are drawn in the lit fog's place by one quad in one program (painted-mist.ts); their noise is worked out before it at a
 * quarter of the screen's side, in one small pass (MIST_FIELD, painted-mist-field.ts).
 *
 * What shapes a mist goes into ONE field before it is cut, never as a factor after the cut: its noise in units of its own spread (so a cut is a share of the land, the same everywhere and at every
 * fog time) and the hole round her, which pulls the field down. A bank therefore ends at the clearing the way it ends at a gap, with its own edge.
 * A tree stands IN the mist: its pixels read each mist lower down, toward the ground the tree stands on, and the mist thins with the height over that ground (mist-heights.ts), the low one most.
 */
export interface MistSheet {
  /** a bank's size in scene px, and how much wider than tall it is (the mist lies on the ground, seen at the game's angle) */
  size: number;
  flat: number;
  /** its way, degrees from the wind's (y down the screen), and its pace, scene px a second */
  turn: number;
  speed: number;
  /** its grain's own turn in degrees and its place in the noise tile in texels, so no two mists show the same shapes */
  grain: number;
  off: readonly [number, number];
  /** how far its small noises bend the large one, scene px */
  warp: number;
  /** its field's mean and spread over the valley and twenty minutes of drift, and the cut in spreads from that mean: what lies over it is mist */
  mean: number;
  spread: number;
  cut: number;
  /** its highest density */
  peak: number;
  /** its shade and its light, as shares of the way from the hour's light on the fog to the hour's sky (mistTones) */
  tone: readonly [number, number];
  /** a tree's pixel reads it this share of the way down to the tree's ground, and this much of it is left on a tall crown */
  down: number;
  left: number;
}

export const MIST = {
  /**
   * Back to front. The ways are the wind's: air near the ground is turned and held back by it, and the higher the mist, the faster it goes and the more it turns the other way.
   * The middle one goes the way the trees lean.
   */
  sheets: [
    { size: 190, flat: 2, turn: 24, speed: 3.2, grain: 0, off: [0, 0], warp: 30, mean: 0.449152, spread: 0.0934229, cut: -0.6505, peak: 0.75, tone: [0.18, 0.6], down: 0.6, left: 0.3 },
    { size: 150, flat: 1.75, turn: 0, speed: 5.6, grain: 25, off: [57, 23], warp: 30, mean: 0.449106, spread: 0.0931072, cut: -0.0373, peak: 0.8, tone: [0.42, 0.92], down: 0.45, left: 0.5 },
    { size: 185, flat: 1.5, turn: -20, speed: 8.5, grain: -20, off: [23, 91], warp: 34, mean: 0.449167, spread: 0.0930967, cut: 0.7427, peak: 0.78, tone: [0.85, 1.1], down: 0.15, left: 0.9 },
  ] as readonly MistSheet[],
  /** the three noises of one mist, largest first: size and pace against the mist's own, share, turn of the grain, and turn of the way in degrees: the small ones run ahead, so a bank changes as it goes */
  noises: [
    { size: 1, pace: 1, share: 0.55, grain: 14, turn: 0 },
    { size: 0.49, pace: 1.35, share: 0.29, grain: -31, turn: 9 },
    { size: 0.21, pace: 1.8, share: 0.16, grain: 52, turn: -11 },
  ],
  /** the hole round her: how many spreads it pulls a field down, from where it lets go to where it is gone (tiles), how much shorter it is up and down, and how far her middle lies below the middle of her tile (scene px) */
  hole: { deep: 4, from: 1.2, to: 3, tall: 1.25, middle: 20 },
  /** a bank's thin skirt and thick heart: their edges in spreads from the cut, and the skirt's share */
  skirt: [-0.75, -0.15],
  heart: [-0.1, 1.1],
  share: 0.45,
  /** the haze under them: its density, its tone, and where it begins and is whole, tiles from her */
  haze: { peak: 0.36, tone: 0.55, from: 1.4, to: 4.6 },
  /** the spreads a mist's shade and light run between */
  shade: [-1.1, 1],
  /** the height over a tree's ground where a mist begins to thin and where it is down to `left`, scene px */
  thin: [10, 70],
  /** how much of the chroma of the hour's light, as the grade shows it, the mist takes (none reads as smoke over a warm evening, all of it as dust) */
  keep: 0.22,
  /**
   * The night takes the mist's light; how thick it is by night is a value of its own (MIST_NIGHT). Of the light (the look lead, 22.12): the fog's floor (look.ts FOG_FLOOR) keeps a thin fog pale, and this mist, which hides the land, read under it as a
   * grey day. While the hour's light on it falls from `from` to `to`, its brightness on the screen falls to `left` of what the floor gives; at 19:30 all of it is there, from 20:30 it is `left`.
   * `most` is the brightest a bank shows once it is dark. The grade is fitted to the land's own colours, and the mist is paler than any of them: the evening rows refitted on 23.12.2026 kept the land at 20:30
   * as light as it was and made the mist there an eighth lighter.
   */
  night: { from: 0.32, to: 0.12, left: 0.6, most: 0.33 },
} as const;

/**
 * How much thicker than MIST the mist lies outside the clear circle: `peak` and `heart` fill the banks (a share of the way from a mist's highest density to 1, and how much sooner a bank comes to it,
 * in spreads), `lift` widens them (spreads). The haze under the banks and the circle stay as they are, so no more of it is a veil over the frame or a smaller circle.
 */
export interface MistForce {
  peak: number;
  heart: number;
  lift: number;
}
/** The night's, a value of its own: the day's changes never move it. */
export const MIST_NIGHT: MistForce = { peak: 0, heart: 0, lift: 0 };
/** The day's (decisions/2026-12-23-valley-mist-thicker-by-day.md): 68% of the view at the old bridge lies under it at 10:00, 61% with all 0, and the clear circle stays as it was. */
export const MIST_DAY: MistForce = { peak: 0.5, heart: 0.5, lift: 0.1 };

/** The force between the two, `day` 1 by day and 0 by night, as the program takes it: the peak's share, the heart's slope and the lift. */
export function mistForce(day: number, by: MistForce = MIST_DAY, night: MistForce = MIST_NIGHT): [number, number, number] {
  const at = (k: keyof MistForce): number => night[k] + (by[k] - night[k]) * day;
  return [at('peak'), 1 / (MIST.heart[1] - at('heart') - MIST.heart[0]), at('lift')];
}

/**
 * The painted lands under the mist, by id. The valley wears it from the first minute until its quests end (the owner, 21.12.2026, DECISIONS "The mist stays over the valley until its quests end");
 * what ends it, and the world's opening that goes with it, are not built yet: this is the one place that says a land wears it.
 */
const MIST_LANDS: ReadonlySet<string> = new Set(['valley-v1']);
/** `hold=nomist` puts the lit fog back, for a measure of one against the other. */
export const mistOver = (land: string, hold: ReadonlySet<string>): boolean => MIST_LANDS.has(land) && !hold.has('nomist');

/** How far from her a thing on the ground is clear of the mist, tiles: half way up the hole's edge. */
export const MIST_CLEAR = (MIST.hole.from + MIST.hole.to) / 2;

/** The colour to draw before the grade so that `want` is what shows after it. Found by walking toward it through the grade itself (applyGrade), so it holds for any row. */
export function throughGrade(want: readonly [number, number, number], g: GradeRow): [number, number, number] {
  const out: [number, number, number] = [want[0], want[1], want[2]];
  if (isIdentity(g)) return out;
  for (let i = 0; i < 80; i++) {
    const now = applyGrade(out, g);
    for (let k = 0; k < 3; k++) out[k] = Math.min(1, Math.max(0, out[k]! + (want[k]! - now[k]!) * 0.35));
  }
  return out;
}

const luma = (c: readonly number[]): number => c[0]! * LUMA[0] + c[1]! * LUMA[1] + c[2]! * LUMA[2];

/**
 * The mist's two tones at an hour, as colours to draw before the grade: a bank's lit side is as bright as the hour's sky (fogSkyOf), its shade as bright as the hour's light on the fog (fogColour), and
 * both take their hue from that light as the screen shows it, with `keep` of its chroma and `dim` of its brightness, less where the lit side would show brighter than `most`. Once at an hour's step, never in a frame.
 */
export function mistTones(light: readonly [number, number, number], sky: readonly [number, number, number], g: GradeRow, keep: number = MIST.keep, dim = 1, most = 1): { light: [number, number, number]; shade: [number, number, number] } {
  const shown = applyGrade(light, g);
  const y = luma(shown);
  const bank = luma(applyGrade(sky, g));
  const share = Math.min(dim, most / Math.max(bank, 1e-3));
  const tone = (at: number): [number, number, number] =>
    throughGrade(shown.map((v) => Math.min(1, Math.max(0, at * share * (1 + (keep * (v - y)) / Math.max(y, 1e-3))))) as [number, number, number], g);
  return { light: tone(bank), shade: tone(y) };
}

/** The mist's two colours as the screen shows them (0..1): a row of the light table may name them, so its light can be set for the ground alone and the mist keeps its picked look. */
export interface MistShown {
  light: readonly [number, number, number];
  shade: readonly [number, number, number];
}

/**
 * The tones at a minute of a land's day. The light is the hour's own row, not the ground's by day: the day's look on the ground (day-light.ts) takes near half of the ambient away so its shades are
 * deep, and a mist under that light was a fifth darker at noon than at 10:00 and read as smoke. `graded` are the rows whose grade the frame goes through (the day's own evening, evening.ts):
 * read from another evening's, a cold evening's mist came out blue. Beside a row that names the mist's colours (`mist`), what shows is a straight line between the two rows round the minute, the one
 * without them giving what it works out at its own minute.
 */
export function mistTonesAt(rows: readonly LightRow[], minute: number, twohours = false, graded = rows): ReturnType<typeof mistTones> {
  let i = rows.length - 1;
  for (let k = 0; k < rows.length; k++) if (rows[k]!.minute <= minute) i = k;
  const a = rows[i];
  const b = rows[(i + 1) % rows.length];
  if (twohours || !a || !b) return workedTones(rows, minute, twohours, graded);
  const t = (((minute - a.minute) % 1440 + 1440) % 1440) / ((b.minute - a.minute + 1440) % 1440 || 1440);
  if (!a.mist && (!b.mist || t === 0)) return workedTones(rows, minute, twohours, graded);
  const from = a.mist ?? shownTones(rows, a.minute, graded);
  const to = b.mist ?? shownTones(rows, b.minute, graded);
  const g = gradeAt(graded, minute);
  const tone = (k: keyof MistShown): [number, number, number] => throughGrade([0, 1, 2].map((c) => from[k][c]! + (to[k][c]! - from[k][c]!) * t) as [number, number, number], g);
  return { light: tone('light'), shade: tone('shade') };
}

/** What a minute's worked-out tones show on the screen. */
function shownTones(rows: readonly LightRow[], minute: number, graded: readonly LightRow[]): MistShown {
  const g = gradeAt(graded, minute);
  const t = workedTones(rows, minute, false, graded);
  return { light: applyGrade(t.light, g), shade: applyGrade(t.shade, g) };
}

/** A trial, off without its word: `mistnight=0.08` in the page's address is the brightest a bank shows once it is dark, in the place of MIST.night.most. */
const trialMost = ((v) => (v > 0 && v <= 1 ? v : undefined))(typeof location === 'undefined' ? 0 : Number(new URLSearchParams(location.search).get('mistnight')));

/**
 * A trial, off without its word: `mistfall=0.29` leaves that share of the mist's two tones at 4.6 tiles from her, all of them within 1.5, and an even fall between. Two multiplications in the
 * mist's own program: no pass, no read, no uniform, nothing on the CPU.
 */
const trialFall = ((v) => (v > 0 && v < 1 ? v : undefined))(typeof location === 'undefined' ? 0 : Number(new URLSearchParams(location.search).get('mistfall')));

/** The tones worked out from the hour's own light. */
function workedTones(rows: readonly LightRow[], minute: number, twohours: boolean, graded: readonly LightRow[]): ReturnType<typeof mistTones> {
  const light = fogColour(litAt(rows, minute, twohours));
  const { left } = MIST.night;
  const most = trialMost ?? MIST.night.most;
  const day = mistDayAt(rows, minute, twohours);
  // by day there is no such limit: it comes down with the light, and is `most` once the night is whole
  return mistTones(light, fogSkyOf(light), gradeAt(graded, minute), MIST.keep, left + (1 - left) * day, most / Math.max(1 - day, most));
}

/** How much of the day the mist has at a minute: 1 by day to 19:30, 0 from 20:30 through the night (MIST.night). */
export function mistDayAt(rows: readonly LightRow[], minute: number, twohours = false): number {
  const { from, to } = MIST.night;
  return Math.min(1, Math.max(0, (luma(lightOnFog(litAt(rows, minute, twohours))) - to) / (from - to)));
}

const n = (v: number, d = 6): string => {
  const s = v.toFixed(d);
  return s.startsWith('-') ? `(${s})` : s;
};
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** One noise of one mist at the point `q`: the point less its drift, flattened, turned, in texels. `bend` is added after the flattening. A noise's cell is a texel, 64 texels a size. */
const place = (l: MistSheet, i: 0 | 1 | 2, wind: { x: number; y: number }, texels: number, bend = ''): string => {
  const o = MIST.noises[i];
  const way = Math.atan2(wind.y, wind.x) + rad(l.turn + o.turn);
  const v = l.speed * o.pace;
  const a = rad(o.grain + l.grain);
  const k = texels / 4 / (l.size * o.size);
  const c = Math.cos(a) * k;
  const s = Math.sin(a) * k;
  return `mat2(${n(c, 8)}, ${n(s, 8)}, ${n(-s, 8)}, ${n(c, 8)}) * (vec2(q.x - ${n(Math.cos(way) * v)} * uTime, (q.y - ${n(Math.sin(way) * v)} * uTime) * ${n(l.flat)})${bend}) + vec2(${n(17.3 * i + l.off[0])}, ${n(41.7 * i + l.off[1])})`;
};

/** One mist's field at the point `q` in GLSL, into `raw`, in units of its own spread: three noises, the small ones bending the large one. */
const rawOf = (l: MistSheet, wind: { x: number; y: number }, texels: number): string => {
  const [big, mid, small] = MIST.noises;
  return `float n3 = noiseN(vec3(0.0, 0.0, 1.0), ${place(l, 2, wind, texels)});
    float n2 = noiseN(vec3(0.0, 1.0, 0.0), ${place(l, 1, wind, texels)});
    vec2 bend = vec2((n2 - 0.435) * 3.0 + n3 - 0.467, (n3 - 0.467) * 2.0 - (n2 - 0.435) * 1.5) * ${n(l.warp)};
    float n1 = noiseN(vec3(1.0, 0.0, 0.0), ${place(l, 0, wind, texels, ' + bend')});
    float raw = (${n(big.share)} * n1 + ${n(mid.share)} * n2 + ${n(small.share)} * n3 - ${n(l.mean)}) / ${n(l.spread)};`;
};

/** One mist: its field at the point (`raw`, the GLSL that finds it), the hole round her, the cut, and its density laid over what is behind it (`a` the density so far, `t` the tone weighted by it). */
const sheet = (l: MistSheet, raw: string): string => `{
    vec2 q = vec2(p.x, p.y + ${n(l.down)} * high);
    ${raw}
    float open = smoothstep(${n(MIST.hole.from)}, ${n(MIST.hole.to)}, away(q));
    float f = raw - ${n(MIST.hole.deep)} * (1.0 - open) - ${n(l.cut)} + uForce.z * open * open;
    float heart = clamp((f - ${n(MIST.heart[0])}) * uForce.y, 0.0, 1.0);
    float b = (${n(l.peak)} + ${n(1 - l.peak)} * uForce.x * open) * (${n(MIST.share)} * smoothstep(${n(MIST.skirt[0])}, ${n(MIST.skirt[1])}, f) + ${n(1 - MIST.share)} * heart * heart * (3.0 - 2.0 * heart)) * mix(1.0, ${n(l.left)}, thin);
    t = b * (${n(l.tone[0])} + ${n(l.tone[1] - l.tone[0])} * smoothstep(${n(MIST.shade[0])}, ${n(MIST.shade[1])}, raw)) + t * (1.0 - b);
    a = b + a * (1.0 - b);
  }`;

/** The noise's reader, in both programs that work it out. */
const noiseGlsl = (texels: number): string => `const float NS = ${n(texels, 1)};
float noiseN(vec3 ch, vec2 q) {
  vec2 i = floor(q);
  vec2 f = q - i;
  vec2 b = abs(mod(i + f * f * (3.0 - 2.0 * f), 2.0 * NS - 2.0) - (NS - 1.0)); // the tile turns back at its sides, so it has no seam
  return dot(texture2D(uNoise, (b + 0.5) / NS).rgb, ch);
}`;

/**
 * The three fields kept small: worked out once a cell of the land into the red, green and blue of one target over the view, and read from it smoothed at every screen pixel. `cell` is a cell's side in
 * scene px (the smallest shape in the fields is about 8 wide and 4.5 tall); `from` and `to` are the spreads a channel holds, in 255 steps: under `from` no mist shows and none has a lighter tone,
 * and over `to` a field never comes.
 */
export const MIST_FIELD = { cell: 2, from: -1.4, to: 4 } as const;
/** How far below the view a tree's pixel may read its mists, scene px: the most a height can be (a byte) times the largest `down`. */
export const MIST_REACH = Math.ceil(255 * Math.max(...MIST.sheets.map((l) => l.down)));

/** `hold=fullmist` works the noise out at every screen pixel again, as before the kept fields, for a measure of both in one build. */
export const fieldKept = (hold: ReadonlySet<string>): boolean => !hold.has('fullmist');

/** The program that works the three fields out into their target, `uBox` the land it covers (x, y of its top left and its size, scene px, y down). */
export const mistFieldShader = (wind: { x: number; y: number }, texels: number): string => `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uNoise;
uniform vec4 uBox;
uniform float uTime;
varying vec2 outTexCoord;
${noiseGlsl(texels)}
void main () {
  vec2 q = uBox.xy + vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uBox.zw;
  vec3 all;
  ${MIST.sheets.map((l, i) => `{
    ${rawOf(l, wind, texels)}
    all.${'xyz'[i]} = raw;
  }`).join('\n  ')}
  gl_FragColor = vec4(clamp((all - ${n(MIST_FIELD.from)}) / ${n(MIST_FIELD.to - MIST_FIELD.from)}, 0.0, 1.0), 1.0);
}`;

/** The kept fields read at a pixel: once where nothing stands, and where a tree does, once for each mist at its own place toward the tree's ground. */
const KEPT_READ = `vec3 field = fieldAt(p);
  if (high > 0.0) field = vec3(${MIST.sheets.map((l, i) => `fieldAt(vec2(p.x, p.y + ${n(l.down)} * high)).${'xyz'[i]}`).join(', ')});`;

/**
 * The mist's fragment shader. `wind` is the wind the trees lean with (x right, y down the screen), `texels` the side of the noise tile, whose filter must be LINEAR: a noise is one read, smoothed
 * between its cells by where in the texel it is read. `kept`: the three fields come from their target (mistFieldShader), one read over open ground and four over a tree, with one of the trees' heights;
 * without it their noise is worked out here, nine reads and that one. The lit fog's mask, wall field and ground plate are not read.
 */
export const mistShader = (wind: { x: number; y: number }, texels: number, kept: boolean): string => `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D ${kept ? 'uField' : 'uNoise'};
uniform sampler2D uHigh; // the height over the ground of a tree's pixel, scene px, 0 elsewhere (mist-heights.ts), its first row the land's top
uniform vec2 uSize;
uniform vec4 uUnit;
uniform vec2 uWalker;
${kept ? 'uniform vec4 uBox; // the land the fields cover: x, y of its top left and its size, scene px' : 'uniform float uTime;'}
uniform float uShow;
uniform float uRise; // 0 to 1 as the trees of a land that has just opened rise out of it
uniform vec3 uForce; // how thick the hour has it (mistForce)
uniform vec3 uLight; // the mist's lit side
uniform vec3 uShade; // its shaded side
varying vec2 outTexCoord;
${kept ? `vec3 fieldAt(vec2 q) {
  vec2 at = (q - uBox.xy) / uBox.zw;
  return ${n(MIST_FIELD.from)} + ${n(MIST_FIELD.to - MIST_FIELD.from)} * texture2D(uField, vec2(at.x, 1.0 - at.y)).rgb; // the target's first row is its lowest
}` : noiseGlsl(texels)}
// how far from her middle, tiles
float away(vec2 q) {
  vec2 off = q - vec2(uWalker.x, uSize.y - uWalker.y + ${n(MIST.hole.middle)});
  return length(vec2(off.x, off.y * ${n(MIST.hole.tall)})) / 64.0;
}
void main () {
  // the point in scene px, y down the screen (the quad's own y runs up)
  vec2 p = (uUnit.xy + outTexCoord * uUnit.zw) * uSize;
  p.y = uSize.y - p.y;
  // the painting's trees are cut up to 3 px short of the land's edge: the strip outside them reads the height just inside, or it stands as a straight grey line
  float high = texture2D(uHigh, clamp(p, vec2(3.5), uSize - 3.5) / uSize).r * 255.0 * uRise;
  float thin = smoothstep(${n(MIST.thin[0], 1)}, ${n(MIST.thin[1], 1)}, high);
  float a = ${n(MIST.haze.peak)} * smoothstep(${n(MIST.haze.from)}, ${n(MIST.haze.to)}, away(p));
  float t = a * ${n(MIST.haze.tone)};
  ${kept ? KEPT_READ : ''}
  ${MIST.sheets.map((l, i) => sheet(l, kept ? `float raw = field.${'xyz'[i]};` : rawOf(l, wind, texels))).join('\n  ')}
  if (uShow > 0.5) { gl_FragColor = vec4(vec3(a), 1.0); return; }
  gl_FragColor = vec4(clamp((uShade * (a - t) + uLight * t)${trialFall === undefined ? '' : ` * mix(1.0, ${n(trialFall)}, smoothstep(1.5, 4.6, away(p)))`}, 0.0, a), a);
}`;
