/**
 * Puddles that hold water (`?wet=1`), pure half: where the water lies in a low spot, what touched it, and what wet soles leave behind. painted-wet.ts draws it.
 *
 * The rule (wet-core.ts) says how full a low spot is; it knows nothing of the painting. Here the painting's own light stands in for the height the land does not have: the joints between
 * the stones are painted dark and a raised stone's top pale, so the water fills the joints first, joins round the stones, and sinks back the same way. The shader works that out per pixel, once a
 * ground picture (`GROUND_GLSL`, painted-wet-ground.ts); `waterDepth` is its twin, so a drop, a foot, a bird or a leaf asks the same shape that is drawn.
 */
import { footfallsBetween } from './audio/steps';
import type { WaterMask } from './painted-kinds';
import { SQUASH } from './ring';
import { PATCH_ART } from './wet-view-core';

/** The painting's light as the ground's height, 0 the lowest joint: `lo` is the light of a joint, `span` from there to a raised stone's top. */
export const GROUND = {
  lo: 0.42,
  span: 0.45,
  /** the height of the palest ground, in the measure of a full low spot (1) */
  top: 0.62,
  /** how much of the height is read close by, the rest round it: less makes a smoother shore */
  near: 0.45,
  /** what stands out of its surroundings by its light is higher, within these */
  edge: 1,
  sink: -0.06,
  rise: 0.16,
  /** the shore wanders by this much where the ground is even */
  wander: 0.1,
} as const;
/** the widest the dry ground beside a rectangle that takes no puddle may be, art px (`dryMargin`) */
export const DRY_MARGIN = 26;
/** a point is under water from this depth */
export const POOLED = 0.035;

/**
 * Where the light close by is read, [dx, dy, weight] in art px: a soft round of 41 points out to 4 px. Fewer let the painting's own grain through, and where the water stands as high as
 * the ground the shore broke into dashes a pixel high.
 */
export const NEAR: readonly (readonly [number, number, number])[] = (() => {
  const at: [number, number][] = [];
  for (let y = -4; y <= 4; y += 2) for (let x = -4; x <= 4; x += 2) at.push([x, y]);
  for (let y = -3; y <= 3; y += 2) for (let x = -3; x <= 3; x += 2) at.push([x, y]);
  const w = at.map(([x, y]) => Math.exp(-(x * x + y * y) / 12.5));
  const sum = w.reduce((a, b) => a + b, 0);
  return at.map(([x, y], i) => [x, y, w[i]! / sum] as const);
})();
/** and round it, all alike */
export const WIDE = [[7, 0], [-7, 0], [0, 7], [0, -7], [5, 5], [-5, 5], [5, -5], [-5, -5]] as const;
/** how much of the ground's colour, which says grass from stone, is read round it */
export const COLOUR_WIDE = 0.4;

const f1 = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));
/** the shader's value noise (`noise2` is its twin) */
export const NOISE_GLSL = `
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;
/** What the ground's fixed picture holds (painted-wet-ground.ts), a texel an art px: the height with the shore's wander in it in two bytes, the share of it that may hold water, and the painting's grain. */
export const BAKED = { from: -0.2, span: 1.2, grain: 1 } as const;
/** `t`: a texel of that picture */
export const BAKED_GLSL = `
float bakedHigh(vec4 t) { return (floor(t.r * 255.0 + 0.5) + t.g) / 255.0 * ${f1(BAKED.span)} + ${f1(BAKED.from)}; }
float bakedGrain(vec4 t) { return (t.a - 128.0 / 255.0) / ${f1(BAKED.grain)}; }
vec4 bake(float high, float open, float grain) {
  float e = clamp((high - ${f1(BAKED.from)}) / ${f1(BAKED.span)}, 0.0, 1.0) * 255.0;
  return vec4(floor(e) / 255.0, fract(e), open, clamp(grain * ${f1(BAKED.grain)} + 128.0 / 255.0, 0.0, 1.0));
}
`;
/** `noise` (NOISE_GLSL) and `plateAt` (the ground's colour at a point) are the caller's; `near` and `wide` are the light of `softAt` and `wideAt`. */
export const GROUND_GLSL = `
vec3 softAt(vec2 p) {
  return ${NEAR.map(([x, y, w]) => `plateAt(p + vec2(${f1(x)}, ${f1(y)})) * ${w.toFixed(5)}`).join('\n    + ')};
}
vec3 wideAt(vec2 p) {
  return (${WIDE.map(([x, y]) => `plateAt(p + vec2(${f1(x)}, ${f1(y)}))`).join(' + ')}) / ${f1(WIDE.length)};
}
float groundHigh(float near, float wide) {
  return clamp((mix(wide, near, ${f1(GROUND.near)}) - ${f1(GROUND.lo)}) / ${f1(GROUND.span)}, 0.0, 1.0) * ${f1(GROUND.top)} + clamp((near - wide) * ${f1(GROUND.edge)}, ${f1(GROUND.sink)}, ${f1(GROUND.rise)});
}
// how high the shore stands at a point: the water's depth is its low spot's water less this
float shoreHigh(vec2 art, float high) {
  return high - (noise(art / 14.0 + 3.0) - 0.5) * ${f1(GROUND.wander)};
}
// how far (art px) the ground beside what takes no puddle stays dry too: uneven, so no shore follows the rectangle's side
float dryMargin(vec2 art) {
  return (noise(art / 9.0 + 7.3) * 0.6 + noise(art / 23.0 + 2.9) * 0.4) * ${f1(DRY_MARGIN)};
}
// the share of a point that may hold water by the rectangle \`r\`, its corners round
float besideDry(vec2 art, vec4 r, float margin) {
  vec2 d = max(r.xy - art, art - r.zw);
  return smoothstep(-2.0, 8.0, length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - margin);
}
`;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const fract = (v: number): number => v - Math.floor(v);
function hash2(x: number, y: number): number {
  let [a, b, c] = [fract(x * 0.1031), fract(y * 0.1031), fract(x * 0.1031)];
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  [a, b, c] = [a + d, b + d, c + d];
  return fract((a + b) * c);
}
/** the shader's value noise */
export function noise2(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  let [f, g] = [x - i, y - j];
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  return (hash2(i, j) * (1 - f) + hash2(i + 1, j) * f) * (1 - g) + (hash2(i, j + 1) * (1 - f) + hash2(i + 1, j + 1) * f) * g;
}

export function groundHigh(near: number, wide: number): number {
  const G = GROUND;
  return clamp((wide + (near - wide) * G.near - G.lo) / G.span, 0, 1) * G.top + clamp((near - wide) * G.edge, G.sink, G.rise);
}

/** higher than any water stands: what is painted green */
export const GRASS = 9;
/** art px round a patch that its height is read from */
export const ROUND = 7;

/**
 * The height of a patch's `side` x `side` points off the painting's colours, the CPU's twin of the shader's softAt, wideAt and groundHigh. `rgba`: the patch with ROUND px on every side; `ax` and `ay`:
 * the column and the row of `rgba` to read for each of its own, so past the picture's edge the last one answers. It runs inside a frame: plain loops, and nothing made for a point.
 */
const planes: Float64Array[] = [];
export function groundHeights(rgba: Uint8ClampedArray, side: number, ax: Int32Array, ay: Int32Array): Float32Array {
  const S = side + 2 * ROUND;
  if (planes[0]?.length !== S * S) for (let c = 0; c < 3; c++) planes[c] = new Float64Array(S * S);
  const [R, G, B] = planes as [Float64Array, Float64Array, Float64Array];
  for (let j = 0, k = 0; j < S; j++) {
    for (let i = 0; i < S; i++, k++) {
      const o = (ay[j]! * S + ax[i]!) * 4;
      R[k] = rgba[o]! / 255;
      G[k] = rgba[o + 1]! / 255;
      B[k] = rgba[o + 2]! / 255;
    }
  }
  const out = new Float32Array(side * side);
  const n = NEAR.length;
  const m = WIDE.length;
  const off = Int32Array.from([...NEAR, ...WIDE], ([x, y]) => y * S + x);
  const share = Float64Array.from(NEAR, ([, , w]) => w);
  for (let j = 0, k = 0; j < side; j++) {
    for (let i = 0; i < side; i++, k++) {
      const mid = (j + ROUND) * S + i + ROUND;
      let r = 0;
      let g = 0;
      let b = 0;
      let wr = 0;
      let wg = 0;
      let wb = 0;
      for (let t = 0; t < n; t++) {
        const o = mid + off[t]!;
        const w = share[t]!;
        r += R[o]! * w;
        g += G[o]! * w;
        b += B[o]! * w;
      }
      for (let t = n; t < n + m; t++) {
        const o = mid + off[t]!;
        wr += R[o]!;
        wg += G[o]!;
        wb += B[o]!;
      }
      wr /= m;
      wg /= m;
      wb /= m;
      const cr = r + (wr - r) * COLOUR_WIDE;
      const cg = g + (wg - g) * COLOUR_WIDE;
      const cb = b + (wb - b) * COLOUR_WIDE;
      out[k] = cg - cr > -0.02 || 2 * cg - cr - cb > 0.125 ? GRASS : groundHigh(0.299 * r + 0.587 * g + 0.114 * b, 0.299 * wr + 0.587 * wg + 0.114 * wb);
    }
  }
  return out;
}

/** The low spot's water at a point (art px), 0 to 1, read off the patches with the shader's bent edges. `at`: a patch's water, 0 to 255. */
export function spotWater(at: (x: number, y: number) => number, x: number, y: number): number {
  const bx = x + (noise2(x / 37, y / 37) - 0.5) * 36 + (noise2(x / 11 + 5.1, y / 11 + 5.1) - 0.5) * 12;
  const by = y + (noise2(x / 37 + 19.7, y / 37 + 19.7) - 0.5) * 36 + (noise2(x / 11 + 41.3, y / 11 + 41.3) - 0.5) * 12;
  const [gx, gy] = [bx / PATCH_ART - 0.5, by / PATCH_ART - 0.5];
  const [i, j] = [Math.floor(gx), Math.floor(gy)];
  let [f, g] = [gx - i, gy - j];
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  return ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g) / 255;
}

/** The CPU's twin of the shader's `dryMargin` and `besideDry`, over all of a land's rectangles that take no puddle: the share of a point that may hold water, 0 to 1.
 * Every drop of a frame asks: a rectangle too far off to matter is passed by, and the noise is read only beside one. */
export function openBeside(rects: readonly (readonly [number, number, number, number])[], x: number, y: number): number {
  let margin = -1;
  let open = 1;
  for (const [x0, y0, x1, y1] of rects) {
    const dx = Math.max(x0 - x, x - x1);
    const dy = Math.max(y0 - y, y - y1);
    if (dx > DRY_MARGIN + 8 || dy > DRY_MARGIN + 8) continue;
    if (margin < 0) margin = (noise2(x / 9 + 7.3, y / 9 + 7.3) * 0.6 + noise2(x / 23 + 2.9, y / 23 + 2.9) * 0.4) * DRY_MARGIN;
    const t = clamp((Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - margin + 2) / 10, 0, 1);
    open *= t * t * (3 - 2 * t);
  }
  return open;
}

export const waterDepth = (wet: number, x: number, y: number, high: number): number => wet + (noise2(x / 14 + 3, y / 14 + 3) - 0.5) * GROUND.wander - high;

/** How far from water (art px) a bank drains, and the share of a patch's puddle that may stand there: 0 by the water to 1. Worked out once a patch: a shore does not move. */
export const SHORE = 132;
export function shoreOpen(mask: WaterMask, x: number, y: number): number {
  let near = SHORE;
  for (let k = 0; k < 16; k++) {
    const [cx, cy] = [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)];
    for (let d = 0; d < near; d += 12) {
      const [mx, my] = [Math.floor((x + cx * d) / mask.scale), Math.floor((y + cy * d) / mask.scale)];
      if (mx >= 0 && my >= 0 && mx < mask.w && my < mask.h && mask.alpha[my * mask.w + mx]! > 127) near = d;
    }
  }
  return clamp((near / SHORE - 0.6) / 0.4, 0, 1);
}

/** What touches a puddle. The size is the ring's reach, art px: a drop's as painted-rain-marks.ts has it, a foot's, and the ones to come. */
export const TOUCH = { leaf: 4, bird: 8, step: 26, thrown: 30 } as const;
export type Toucher = keyof typeof TOUCH;
/** ms a ring lives, by its reach */
export const ringLife = (reach: number): number => 500 + reach * 35;
/** rings a frame can show */
export const RINGS = 8;

interface Ring {
  x: number;
  y: number;
  reach: number;
  born: number;
}

/** The rings on the puddles, the newest kept: each is [x, y, radius, strength] of a frame in art px, as the shader reads them. */
export class PuddleRings {
  private readonly list: Ring[] = [];
  readonly now = new Float32Array(RINGS * 4);

  add(x: number, y: number, reach: number, born: number): void {
    if (this.list.length >= RINGS) this.list.shift();
    this.list.push({ x, y, reach, born });
  }

  clear(): void {
    this.list.length = 0;
  }

  /** Lays the frame's rings into `now`: those that live, then `drops` (x, y, radius, strength each) while there is room. Returns how many. */
  lay(time: number, drops: readonly number[] = []): number {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i]!;
      const u = (time - r.born) / ringLife(r.reach);
      if (u >= 1) {
        this.list.splice(i, 1);
        continue;
      }
      if (u < 0) continue;
      this.now.set([r.x, r.y, r.reach * (0.3 + 0.7 * Math.sqrt(u)), 1 - u], n++ * 4);
    }
    for (let k = 0; k + 3 < drops.length && n < RINGS; k += 4) this.now.set([drops[k]!, drops[k + 1]!, drops[k + 2]!, drops[k + 3]! * 0.6], n++ * 4);
    this.now.fill(0, n * 4);
    return n;
  }
}

/** steps a wet sole prints after the last one in water, and how long a print stays, ms */
export const PRINTS = { steps: 6, life: 9000, max: 12 } as const;
export interface Print {
  x: number;
  y: number;
  /** the way she went, as a unit vector */
  dx: number;
  dy: number;
  left: boolean;
  born: number;
  /** how wet the sole still was, 1 to 0 */
  wet: number;
}

/** A body's feet: where each contact falls on the way, whether it falls in water, and how wet the soles still are. */
export class WetSoles {
  private at?: { x: number; y: number; walked: number };
  private left = 0;
  readonly prints: Print[] = [];

  /** The way since the last frame. `pooled`: the point is under water. Calls `splash` for each foot that came down in water. */
  step(x: number, y: number, walked: number, stride: number, time: number, pooled: (x: number, y: number) => boolean, splash: (x: number, y: number, dx: number, dy: number) => void): void {
    const was = this.at;
    this.at = { x, y, walked };
    while (this.prints.length && time - this.prints[0]!.born >= PRINTS.life) this.prints.shift();
    if (!was || walked <= was.walked || Math.hypot(x - was.x, y - was.y) > stride * 2) return;
    const long = Math.hypot(x - was.x, y - was.y);
    if (long === 0) return;
    const [dx, dy] = [(x - was.x) / long, (y - was.y) / long];
    for (const w of footfallsBetween(was.walked, walked, stride)) {
      const along = (w - was.walked) / (walked - was.walked);
      const foot = Math.round(w / (stride / 2)) % 2 === 0;
      const side = foot ? -1 : 1;
      // a foot falls beside the way, by the ground's flat look
      const [fx, fy] = [was.x + (x - was.x) * along - dy * side * 3, was.y + (y - was.y) * along + dx * side * 3 * SQUASH];
      if (pooled(fx, fy)) {
        this.left = PRINTS.steps;
        splash(fx, fy, dx, dy);
        continue;
      }
      if (this.left <= 0) continue;
      this.prints.push({ x: fx, y: fy, dx, dy, left: foot, born: time, wet: this.left / PRINTS.steps });
      this.left--;
      if (this.prints.length > PRINTS.max) this.prints.shift();
    }
  }
}

/** A print's strength now: full for a third of its life, then gone evenly. */
export const printAlpha = (p: Print, time: number): number => Math.sqrt(p.wet) * clamp(1.5 * (1 - (time - p.born) / PRINTS.life), 0, 1);

/** The mirror's place on the land: a square texture over the puddles in view, art px, and how many texels an art px has (1, or less where they lie far apart). */
export interface MirrorBox {
  x: number;
  y: number;
  side: number;
  scale: number;
}
export const MIRROR = 512;

/** The box over the patches of water in a view, undefined with none. `at`: a patch's water. */
export function mirrorBox(at: (x: number, y: number) => number, view: { x: number; y: number; w: number; h: number }): MirrorBox | undefined {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = view.y; y < view.y + view.h; y++) {
    for (let x = view.x; x < view.x + view.w; x++) {
      if (!at(x, y)) continue;
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  }
  if (x1 < x0) return undefined;
  // the bent edges reach a patch past the last one
  const [ax, ay] = [(x0 - 1) * PATCH_ART, (y0 - 1) * PATCH_ART];
  const side = Math.max(MIRROR, (Math.max(x1 - x0, y1 - y0) + 3) * PATCH_ART);
  return { x: ax, y: ay, side, scale: MIRROR / side };
}

/** A part of a piece's picture (its own px, x1 and y1 past the last) and the row it stands on. */
export interface MirrorCut {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ground: number;
}
/** art px of the cells a piece's picture is cut by */
const CUT = 4;

/**
 * A piece whose parts stand on rows of their own, cut into boxes of one row each, so every part hangs from its own foot in the water. `groundAt`: the row the pixel stands over, undefined
 * for ground painted into the piece, which stands nowhere. Nothing when it all stands on one row.
 */
export function mirrorCuts(w: number, h: number, groundAt: (x: number, y: number) => number | undefined): MirrorCut[] | undefined {
  const done: MirrorCut[] = [];
  let open: MirrorCut[] = [];
  for (let x0 = 0; x0 < w; x0 += CUT) {
    const x1 = Math.min(w, x0 + CUT);
    const column: MirrorCut[] = [];
    for (let y0 = 0; y0 < h; y0 += CUT) {
      const y1 = Math.min(h, y0 + CUT);
      const ground = groundAt((x0 + x1) >> 1, (y0 + y1) >> 1);
      const last = column[column.length - 1];
      if (ground === undefined) continue;
      if (last && last.ground === ground && last.y1 === y0) last.y1 = y1;
      else column.push({ x0, y0, x1, y1, ground });
    }
    // a run that the column before has too goes on
    for (const c of column) {
      const k = open.findIndex((o) => o.y0 === c.y0 && o.y1 === c.y1 && o.ground === c.ground);
      if (k >= 0) c.x0 = open.splice(k, 1)[0]!.x0;
    }
    done.push(...open);
    open = column;
  }
  done.push(...open);
  return done.length === 1 && done[0]!.x1 - done[0]!.x0 === w && done[0]!.y1 - done[0]!.y0 === h ? undefined : done;
}

/** A piece that stands: its box and the row it stands on, art px. */
export interface Stander {
  x: number;
  y: number;
  w: number;
  h: number;
  foot: number;
}

/** The pieces a puddle in the box can show, at most `max`: those whose mirrored picture, hung from the foot, falls on a wet patch; the ones with the most water under them first. */
export function mirrored<S extends Stander>(all: Iterable<S>, box: MirrorBox, at: (x: number, y: number) => number, max = 8): S[] {
  const found: { s: S; wet: number }[] = [];
  for (const s of all) {
    const reach = s.foot + (s.foot - s.y);
    if (s.x >= box.x + box.side || s.x + s.w <= box.x || s.foot >= box.y + box.side || reach <= box.y) continue;
    let wet = 0;
    for (let y = Math.floor(s.foot / PATCH_ART); y <= Math.floor(reach / PATCH_ART); y++) for (let x = Math.floor(s.x / PATCH_ART); x <= Math.floor((s.x + s.w) / PATCH_ART); x++) wet += at(x, y);
    if (wet > 0) found.push({ s, wet });
  }
  return found
    .sort((a, b) => b.wet - a.wet)
    .slice(0, max)
    .sort((a, b) => a.s.foot - b.s.foot)
    .map((f) => f.s);
}
