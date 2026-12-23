import { SQUASH } from './ring';
import { fogSkyOf } from './fogform';
import { type GradeRow, LUMA, applyGrade, gradeAt, isIdentity } from './grade-shader';
import { fogColour, lightOnFog } from './look';
import type { LightRow } from './painted';
import { litAt } from './painted-table';

/**
 * The valley's mist (public #1307; the owner's pick of 22.12.2026, decisions/2026-12-22-valley-mist-level-3.md): it lies over the whole land and only a circle round her stays clear.
 * Three mists over each other, back to front, over a haze that grows with the distance from her: a low one along the ground, a bank at mid height and a high veil. Each has its own way, pace, size
 * and tone, so they slide past each other and the depth is felt. All three are drawn by the lit fog's own quad (painted.ts fogLitQuad) in one program, in place of that fog's maths: no second layer
 * and no pass.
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
   * The night takes the mist's light, never its thickness (the look lead, 22.12): the fog's floor (look.ts FOG_FLOOR) keeps a thin fog pale, and this mist, which hides the land, read under it as a
   * grey day. While the hour's light on it falls from `from` to `to`, its brightness on the screen falls to `left` of what the floor gives; at 19:30 all of it is there, from 20:30 it is `left`.
   */
  night: { from: 0.32, to: 0.12, left: 0.6 },
} as const;

/**
 * How the mist lies by night. `strength` is its share of the day's density once it is dark (1: the night is as thick as the day, as at 07d5d91df); by day it is whole, always. `dark` is the brightness of
 * its tones where no lamp or fire reaches, in the measure of `MIST.night.left`: at 0.2 a bank is as dark as the unlit meadow and the river at 22:30; without it the mist has one brightness everywhere.
 */
export interface MistNight {
  strength: number;
  dark?: number;
}
/** OPEN, the owner judges the strength on the night card (23.12.2026): this is the one number his pick changes. */
export const MIST_NIGHT: MistNight = { strength: 1 };
/** The card's variants, by the word of the page's address `mistnight=`. */
export const MIST_NIGHT_TRIALS: Readonly<Record<string, MistNight>> = { third: { strength: 1 / 3 }, half: { strength: 0.5 }, twothirds: { strength: 2 / 3 }, halfdark: { strength: 0.5, dark: 0.2 } };
export const mistNightOf = (word: string | null): MistNight => (word !== null && MIST_NIGHT_TRIALS[word]) || MIST_NIGHT;
/** The most lamps and fires a dark mist is lit by, and where a light's reach on it is whole and where it ends, shares of the pool's radius (light.ts PAINTED_POOL edges). */
export const MIST_LAMPS = 8;
const LAMP_EDGES = [0.44, 0.94] as const;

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

export interface MistTones {
  light: [number, number, number];
  shade: [number, number, number];
}

/**
 * The mist's two tones at an hour, as colours to draw before the grade: a bank's lit side is as bright as the hour's sky (fogSkyOf), its shade as bright as the hour's light on the fog (fogColour), and
 * both take their hue from that light as the screen shows it, with `keep` of its chroma and `dim` of its brightness. Once at an hour's step, never in a frame.
 */
export function mistTones(light: readonly [number, number, number], sky: readonly [number, number, number], g: GradeRow, keep: number = MIST.keep, dim = 1): MistTones {
  const shown = applyGrade(light, g);
  const y = luma(shown);
  const tone = (at: number): [number, number, number] =>
    throughGrade(shown.map((v) => Math.min(1, Math.max(0, at * dim * (1 + (keep * (v - y)) / Math.max(y, 1e-3))))) as [number, number, number], g);
  return { light: tone(luma(applyGrade(sky, g))), shade: tone(y) };
}

/**
 * The tones at a minute of a land's day. The light is the hour's own row, not the ground's by day: the day's look on the ground (day-light.ts) takes near half of the ambient away so its shades are
 * deep, and a mist under that light was a fifth darker at noon than at 10:00 and read as smoke.
 */
export function mistTonesAt(rows: readonly LightRow[], minute: number, twohours = false, left: number = MIST.night.left): MistTones {
  const light = fogColour(litAt(rows, minute, twohours));
  return mistTones(light, fogSkyOf(light), gradeAt(rows, minute), MIST.keep, left + (1 - left) * mistDayAt(rows, minute, twohours));
}

/** How much of the day is still on the mist at a minute: 1 by day and at 19:30, 0 from 20:30. */
export function mistDayAt(rows: readonly LightRow[], minute: number, twohours = false): number {
  const { from, to } = MIST.night;
  return Math.min(1, Math.max(0, (luma(lightOnFog(litAt(rows, minute, twohours))) - to) / (from - to)));
}

/** The share of its density the mist has at a minute: exactly 1 while the day is whole, so the day's picture is not touched. */
export const mistForceAt = (rows: readonly LightRow[], minute: number, twohours = false, night: MistNight = MIST_NIGHT): number => night.strength + (1 - night.strength) * mistDayAt(rows, minute, twohours);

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

/** One mist: its field at the point, the hole round her, the cut, and its density laid over what is behind it (`a` the density so far, `t` the tone weighted by it). */
const sheet = (l: MistSheet, wind: { x: number; y: number }, texels: number): string => {
  const [big, mid, small] = MIST.noises;
  return `{
    vec2 q = vec2(p.x, p.y + ${n(l.down)} * high);
    float n3 = noiseN(vec3(0.0, 0.0, 1.0), ${place(l, 2, wind, texels)});
    float n2 = noiseN(vec3(0.0, 1.0, 0.0), ${place(l, 1, wind, texels)});
    vec2 bend = vec2((n2 - 0.435) * 3.0 + n3 - 0.467, (n3 - 0.467) * 2.0 - (n2 - 0.435) * 1.5) * ${n(l.warp)};
    float n1 = noiseN(vec3(1.0, 0.0, 0.0), ${place(l, 0, wind, texels, ' + bend')});
    float raw = (${n(big.share)} * n1 + ${n(mid.share)} * n2 + ${n(small.share)} * n3 - ${n(l.mean)}) / ${n(l.spread)};
    float f = raw - ${n(MIST.hole.deep)} * (1.0 - smoothstep(${n(MIST.hole.from)}, ${n(MIST.hole.to)}, away(q))) - ${n(l.cut)};
    float b = ${n(l.peak)} * (${n(MIST.share)} * smoothstep(${n(MIST.skirt[0])}, ${n(MIST.skirt[1])}, f) + ${n(1 - MIST.share)} * smoothstep(${n(MIST.heart[0])}, ${n(MIST.heart[1])}, f)) * mix(1.0, ${n(l.left)}, thin);
    t = b * (${n(l.tone[0])} + ${n(l.tone[1] - l.tone[0])} * smoothstep(${n(MIST.shade[0])}, ${n(MIST.shade[1])}, raw)) + t * (1.0 - b);
    a = b + a * (1.0 - b);
  }`;
};

/**
 * The mist's fragment shader. `wind` is the wind the trees lean with (x right, y down the screen), `texels` the side of the noise tile, whose filter must be LINEAR: a noise is one read, smoothed
 * between its cells by where in the texel it is read. Ten reads in all, nine of the noise and one of the trees' heights; the lit fog's mask, wall field and ground plate are not read.
 */
export const mistShader = (wind: { x: number; y: number }, texels: number, dark = false): string => `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uNoise;
uniform sampler2D uHigh; // the height over the ground of a tree's pixel, scene px, 0 elsewhere (mist-heights.ts), its first row the land's top
uniform vec2 uSize;
uniform vec4 uUnit;
uniform vec2 uWalker;
uniform float uTime;
uniform float uShow;
uniform float uRise; // 0 to 1 as the trees of a land that has just opened rise out of it
uniform vec3 uLight; // the mist's lit side
uniform vec3 uShade; // its shaded side
uniform float uForce; // the share of its density it has at this hour (mistForceAt), 1 by day${dark ? `
uniform vec3 uLightDark; // the two tones where no lamp reaches
uniform vec3 uShadeDark;
${Array.from({ length: MIST_LAMPS }, (_, i) => `uniform vec4 uLamp${i};`).join(' ')} // a light's place and radius on the ground, scene px, y down, and its strength` : ''}
varying vec2 outTexCoord;
const float NS = ${n(texels, 1)};
float noiseN(vec3 ch, vec2 q) {
  vec2 i = floor(q);
  vec2 f = q - i;
  vec2 b = abs(mod(i + f * f * (3.0 - 2.0 * f), 2.0 * NS - 2.0) - (NS - 1.0)); // the tile turns back at its sides, so it has no seam
  return dot(texture2D(uNoise, (b + 0.5) / NS).rgb, ch);
}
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
  ${MIST.sheets.map((l) => sheet(l, wind, texels)).join('\n  ')}
  if (uShow > 0.5) { gl_FragColor = vec4(vec3(a), 1.0); return; }
  ${dark ? `float lit = 0.0;
  ${Array.from({ length: MIST_LAMPS }, (_, i) => `lit = max(lit, uLamp${i}.w * (1.0 - smoothstep(${n(LAMP_EDGES[0])}, ${n(LAMP_EDGES[1])}, length(vec2(p.x - uLamp${i}.x, (p.y - uLamp${i}.y) / ${n(SQUASH)})) / max(uLamp${i}.z, 1.0))));`).join('\n  ')}
  lit = min(lit, 1.0);
  gl_FragColor = vec4(clamp(mix(uShadeDark, uShade, lit) * (a - t) + mix(uLightDark, uLight, lit) * t, 0.0, a), a) * uForce;` : 'gl_FragColor = vec4(clamp(uShade * (a - t) + uLight * t, 0.0, a), a) * uForce;'}
}`;
