import { type GradeRow, LUMA, applyGrade, isIdentity } from './grade-shader';

/**
 * The valley's mist (public #1307): the form of a mist that covers the land round her, with banks that have a body and an edge and gaps between them. Drawn by the lit fog's own quad
 * (painted.ts fogLitQuad), in place of that program's maths: no second layer, no pass, no texture of its own.
 *
 * Everything that shapes the mist goes into ONE field before it is cut, never as a factor after the cut: the noise in units of its own spread (so a cut is a share of the land, the same
 * everywhere and at every fog time), and the hole round her, which pulls the field down. A bank therefore ends at the clearing the way it ends at a gap, with its own edge.
 * The noise is small against the view (a bank is some 190 by 100 scene px, the view 640 x 360), flattened (it lies on the ground, seen at the game's angle), each layer turned by its own angle (no
 * bank keeps the noise's square cells) and the largest bent by the two others.
 * Two depths of one bank: a thin skirt that reaches out and a thick heart inside it, over a thin haze that grows with the distance from her.
 */
export const MIST = {
  /** the noise's layers, largest first: a feature's size in scene px, its share, its turn in degrees, its speed along the wind (scene px a second) and the share of that across it */
  layers: [
    { size: 170, share: 0.55, turn: 14, speed: 4.5, across: 0 },
    { size: 84, share: 0.29, turn: -31, speed: 6.5, across: 0.18 },
    { size: 36, share: 0.16, turn: 52, speed: 9, across: -0.22 },
  ],
  /** how much wider than tall a bank is, and how far the small layers bend the large one, scene px */
  flat: 1.75,
  warp: 30,
  /** the field's mean and spread over the valley and twenty minutes of drift (the cut is counted in spreads from the mean) */
  mean: 0.449087,
  spread: 0.0932413,
  /** the hole round her: how many spreads it pulls the field down, from where it lets go to where it is gone (tiles), how much shorter it is up and down, and her middle above her tile's (scene px) */
  hole: { deep: 4, from: 1.2, to: 3, tall: 1.25, middle: 20 },
  /** the skirt's and the heart's edges in spreads from the cut, and the skirt's share of the bank */
  skirt: [-0.75, -0.15],
  heart: [-0.1, 1.1],
  share: 0.45,
  /** where the haze between the banks begins and is whole, tiles from her */
  haze: [1.4, 4.6],
  /** the shade inside a bank: the darkest tone kept, and the spreads it runs between (absolute, so a thick mist keeps its billows) */
  tone: [0.4, -1.1, 1.0],
  /** how much of the chroma of the hour's light, as the grade shows it, the mist takes (none reads as smoke over a warm evening, all of it as dust) */
  keep: 0.22,
} as const;

/** How thick the mist lies: the cut in spreads from the field's mean (lower, more of the land under a bank), the bank's highest density, the haze between banks. */
export interface MistLevel {
  cut: number;
  peak: number;
  haze: number;
}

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
 * both take their hue from that light as the screen shows it, with `keep` of its chroma. Once at an hour's step, never in a frame.
 */
export function mistTones(light: readonly [number, number, number], sky: readonly [number, number, number], g: GradeRow, keep: number = MIST.keep): { heart: [number, number, number]; rim: [number, number, number] } {
  const shown = applyGrade(light, g);
  const y = luma(shown);
  const tone = (at: number): [number, number, number] =>
    throughGrade(shown.map((v) => Math.min(1, Math.max(0, at * (1 + (keep * (v - y)) / Math.max(y, 1e-3))))) as [number, number, number], g);
  return { heart: tone(luma(applyGrade(sky, g))), rim: tone(y) };
}

const n = (v: number, d = 6): string => {
  const s = v.toFixed(d);
  return s.startsWith('-') ? `(${s})` : s;
};
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** One layer's place in the noise tile: the point less its drift, flattened, turned, in texels, with an offset of its own so two layers never meet at one seam. `bend` is added before the turn. */
const place = (i: 0 | 1 | 2, wind: { x: number; y: number }, texels: number, bend = ''): string => {
  const l = MIST.layers[i];
  const vx = l.speed * (wind.x - l.across * wind.y);
  const vy = l.speed * (wind.y + l.across * wind.x);
  const c = Math.cos(rad(l.turn));
  const s = Math.sin(rad(l.turn));
  const k = texels / 4 / l.size;
  return `mat2(${n(c * k, 8)}, ${n(s * k, 8)}, ${n(-s * k, 8)}, ${n(c * k, 8)}) * (vec2(p.x - ${n(vx)} * uTime, (p.y - ${n(vy)} * uTime) * ${n(MIST.flat)})${bend}) + vec2(${n(17.3 * i)}, ${n(41.7 * i)})`;
};

/**
 * The mist's fragment shader. `wind` is the wind the trees lean with (x right, y down the screen), `texels` the side of the noise tile. It reads the same uniforms as the lit fog where it needs them.
 * Twelve reads of the noise tile and nothing else: the tall pieces' mask, the wall field and the ground plate are not read (the mask's cells are cut to the piece's box, which showed as straight cuts on a crown).
 */
export const mistShader = (wind: { x: number; y: number }, texels: number): string => `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uNoise;
uniform vec2 uSize;
uniform vec4 uUnit;
uniform vec2 uWalker;
uniform float uTime;
uniform vec3 uMist;      // the cut, the peak, the haze (MistLevel)
uniform float uShow;
uniform vec3 uVeilHeart; // the bank's lit side
uniform vec3 uVeilRim;   // its shaded side
varying vec2 outTexCoord;
const float NS = ${n(texels, 1)};
float fetchN(vec3 ch, vec2 i) {
  vec2 b = vec2(abs(mod(i.x, 2.0 * NS - 2.0) - (NS - 1.0)), abs(mod(i.y, 2.0 * NS - 2.0) - (NS - 1.0)));
  return dot(texture2D(uNoise, (b + 0.5) / NS).rgb, ch);
}
float noiseN(vec3 ch, vec2 q) {
  vec2 i = floor(q);
  vec2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fetchN(ch, i), fetchN(ch, i + vec2(1.0, 0.0)), f.x), mix(fetchN(ch, i + vec2(0.0, 1.0)), fetchN(ch, i + vec2(1.0, 1.0)), f.x), f.y);
}
void main () {
  // the point in scene px, y down the screen (the quad's own y runs up)
  vec2 p = (uUnit.xy + outTexCoord * uUnit.zw) * uSize;
  p.y = uSize.y - p.y;
  float n3 = noiseN(vec3(0.0, 0.0, 1.0), ${place(2, wind, texels)}) - 0.467;
  float n2 = noiseN(vec3(0.0, 1.0, 0.0), ${place(1, wind, texels)}) - 0.435;
  vec2 bend = vec2(n2 * 3.0 + n3, n3 * 2.0 - n2 * 1.5) * ${n(MIST.warp)};
  float n1 = noiseN(vec3(1.0, 0.0, 0.0), ${place(0, wind, texels, ' + bend')});
  float raw = (${n(MIST.layers[0].share)} * n1 + ${n(MIST.layers[1].share)} * (n2 + 0.435) + ${n(MIST.layers[2].share)} * (n3 + 0.467) - ${n(MIST.mean)}) / ${n(MIST.spread)};
  // the hole round her pulls the field down before the cut, so the clearing's edge is a bank's own edge
  vec2 off = p - vec2(uWalker.x, uSize.y - uWalker.y + ${n(MIST.hole.middle)});
  float dist = length(vec2(off.x, off.y * ${n(MIST.hole.tall)})) / 64.0;
  float f = raw - ${n(MIST.hole.deep)} * (1.0 - smoothstep(${n(MIST.hole.from)}, ${n(MIST.hole.to)}, dist)) - uMist.x;
  float skirt = smoothstep(${n(MIST.skirt[0])}, ${n(MIST.skirt[1])}, f);
  float heart = smoothstep(${n(MIST.heart[0])}, ${n(MIST.heart[1])}, f);
  float bank = uMist.y * (${n(MIST.share)} * skirt + ${n(1 - MIST.share)} * heart);
  float haze = uMist.z * smoothstep(${n(MIST.haze[0])}, ${n(MIST.haze[1])}, dist);
  float a = 1.0 - (1.0 - haze) * (1.0 - bank);
  float tone = ${n(MIST.tone[0])} + ${n(1 - MIST.tone[0])} * smoothstep(${n(MIST.tone[1])}, ${n(MIST.tone[2])}, raw);
  if (uShow > 0.5) { gl_FragColor = vec4(vec3(a), 1.0); return; }
  gl_FragColor = vec4(mix(uVeilRim, uVeilHeart, tone) * a, a);
}`;
