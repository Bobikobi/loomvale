import { noiseRect, valueNoise } from './richground';
import { WATER_LAYERS, type WaterLayerData } from './waterlayers';

/**
 * The open water, composed from the world's pixel and not drawn as a tile, so nothing in it repeats (a tile showed the same
 * pale patches once every 64 px, a diagonal lattice over a river). It is the owner's layered water of 25.10 (a Codex study,
 * tools/kit-gen/water-layers) the way the study composed it live: a deep teal base, broad soft patches of a lighter step
 * (noise, so they are irregular and never line up), the body layer roughening them, the light layer's glints, and below, the
 * bed and the foam the shore reads. Every pixel is put on the teal ramp. Pure, fixed by the pixel's place.
 */

/** The shared teal ramp, dark to light: what the water is drawn in. */
export const TEAL = { h: 0x122b2c, i: 0x1c4a49, j: 0x2a6c66, k: 0x3f8f84, l: 0x62b3a2, m: 0x93d6c2 } as const;

/** The bed and foam layers are source layers, read mirrored (bounced at their edges), not tiles: they are used as the study made them. */
const SIZE = 128;
const FRAMES = 4;

interface Raster {
  rgb: Uint8Array;
  lum: Float32Array;
}

function decode(d: WaterLayerData): Raster {
  const colors = d.palette.map((hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)] as const);
  const rgb = new Uint8Array(SIZE * SIZE * 3);
  const lum = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const row = d.rows[y] ?? '';
    for (let x = 0; x < SIZE; x++) {
      const c = colors[parseInt(row[x] ?? '0', 36)] ?? [0, 0, 0];
      const n = y * SIZE + x;
      rgb.set(c, n * 3);
      lum[n] = (c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2) / 255;
    }
  }
  return { rgb, lum };
}

interface Layers {
  bed: Raster;
  body: Raster;
  light: Raster;
  foam: Raster;
}
let layers: Layers | undefined;

function read(): Layers {
  if (!layers) layers = { bed: decode(WATER_LAYERS.bed), body: decode(WATER_LAYERS.body), light: decode(WATER_LAYERS.light), foam: decode(WATER_LAYERS.foam) };
  return layers;
}

const wrap = (v: number): number => ((Math.floor(v) % SIZE) + SIZE) % SIZE;
/** A texel coordinate bounced back and forth over the layer (0..127, then 127..0), so a sample never meets an edge: the layers are not made to tile. */
const bounce = (v: number): number => {
  const t = ((Math.floor(v) % (2 * SIZE)) + 2 * SIZE) % (2 * SIZE);
  return t < SIZE ? t : 2 * SIZE - 1 - t;
};

/** `bounce` for a whole texel number: the same bounce, by a mask and not a remainder. */
const bounceInt = (f: number): number => {
  const t = f & (2 * SIZE - 1);
  return t < SIZE ? t : 2 * SIZE - 1 - t;
};

/** The study's deep base, and its body layer's weights: `base * .65 + body * .2 + body * .15`, the body read at two scales. */
const BASE = [28, 74, 73] as const;
/** The weights of the base and of the body at its two scales (the study's .65, .2 and .15; the body leans harder here so the water is as lively as the cove's). */
const BASE_W = 0.45;
const WA = 0.4;
const WB = 0.15;
/** Texels of the body layer to an art pixel at the study's two scales. */
const SCALE_A = 0.65;
const SCALE_B = 0.39;
/** How far a slow noise leans the body's sampling, in texels: the two scales never settle into a lattice. */
const WARP = 26;
/** The grade that takes the study's composite to the cove as it stands in the world (measured on the approved frame: about 52, 92, 87). */
const GRADE = [6, 6, 4] as const;
/** The luminance above which the body is held back, and the share of the excess taken off. */
const KNEE = 80;
const KNEE_HOLD = 0.5;
/** The light layer's sparkle colour. */
const SPARKLE = [196, 232, 220] as const;

/** Where the water's drift has moved it by a frame: a gentle rock of a pixel or two that closes at the fourth frame. */
function drift(frame: number): [number, number] {
  const a = (frame / FRAMES) * Math.PI * 2;
  return [2 * Math.sin(a), 2 * Math.sin(a + 1.3)];
}

/** A layer's colour at a fractional texel, bilinear, bouncing at the edges: the smooth read the study's canvas gave. */
function sample(r: Raster, u: number, v: number, out: number[]): void {
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const xa = bounce(x0);
  const xb = bounce(x0 + 1);
  const ya = bounce(y0);
  const yb = bounce(y0 + 1);
  for (let c = 0; c < 3; c++) {
    const top = r.rgb[(ya * SIZE + xa) * 3 + c]! * (1 - fx) + r.rgb[(ya * SIZE + xb) * 3 + c]! * fx;
    const bottom = r.rgb[(yb * SIZE + xa) * 3 + c]! * (1 - fx) + r.rgb[(yb * SIZE + xb) * 3 + c]! * fx;
    out[c] = top * (1 - fy) + bottom * fy;
  }
}

const scratchA = [0, 0, 0];
const scratchB = [0, 0, 0];

/** The colour of the open water at an art pixel, in a frame (0 to 3): the study's composite of base and body, its light layer's sparkles on top. A packed 0xRRGGBB. */
export function deepAt(gx: number, gy: number, frame: number): number {
  const l = read();
  const [dx, dy] = drift(frame);
  // the body, read at the study's two scales, each leaned a little by slow noise so no lattice forms
  const wx = (valueNoise(gx, gy, 51, 90) - 0.5) * 2 * WARP;
  const wy = (valueNoise(gx, gy, 57, 90) - 0.5) * 2 * WARP;
  sample(l.body, gx * SCALE_A + wx + dx, gy * SCALE_A + wy + dy, scratchA);
  sample(l.body, gx * SCALE_B + 61 - wy * 0.7 - dy, gy * SCALE_B + 23 + wx * 0.7 + dx, scratchB);
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) out[c] = BASE[c]! * BASE_W + scratchA[c]! * WA + scratchB[c]! * WB + GRADE[c]!;
  // the body's brightest veins are held back toward a knee, so the river reads as quiet as the cove: the pale tail is short
  const lumNow = out[0]! * 0.3 + out[1]! * 0.5 + out[2]! * 0.2;
  if (lumNow > KNEE) {
    const cut = (lumNow - KNEE) * KNEE_HOLD;
    for (let c = 0; c < 3; c++) out[c] = out[c]! - cut;
  }
  // the light layer's glints, read at two scales through the same slow lean as the body and mirrored at its edges: no chunk border, no seam
  const bright = (u: number, v: number): number => {
    const i = (bounce(v) * SIZE + bounce(u)) * 3;
    return (l.light.rgb[i]! + l.light.rgb[i + 1]! + l.light.rgb[i + 2]!) / 765;
  };
  const lv = Math.max(bright(gx * 0.9 + 37 + wy * 0.8, gy * 0.9 + 71 + wx * 0.8), bright(gx * 0.55 + 90 - wx, gy * 0.55 + 12 + wy));
  const pulse = 0.12 + 0.65 * Math.max(0, Math.sin((frame / FRAMES) * Math.PI * 2 + gx * 0.045 + gy * 0.018)) ** 6;
  const glint = Math.min(1, Math.max(0, (lv - 0.42) * 2.5)) * pulse;
  if (glint > SPARK) {
    const k = Math.min(SPARK_MAX, (glint - SPARK) * 2.2);
    for (let c = 0; c < 3; c++) out[c] = out[c]! * (1 - k) + SPARKLE[c]! * k;
  }
  const clamp = (v: number): number => Math.min(255, Math.max(0, Math.round(v)));
  return (clamp(out[0]!) << 16) | (clamp(out[1]!) << 8) | clamp(out[2]!);
}

/** The glint level where a sparkle starts. */
const SPARK = 0.56;
/** The most a glint takes of the water's colour toward the sparkle's: the light layer is a light touch on the body, not a second pattern. */
const SPARK_MAX = 0.2;

/**
 * One tile of the open water, RGBA, `px` a side, for a frame: the tile's place in the world is what it draws. The same
 * colour `deepAt` gives each pixel, by the same arithmetic, but the slow noise's lattice is hashed once for the tile and
 * nothing is allocated per pixel (a tile was 15 ms of the main thread; a walk past the river painted dozens of them).
 */
export function deepTile(tx: number, ty: number, frame: number, out: Uint8ClampedArray, px = 64): void {
  const l = read();
  const body = l.body.rgb;
  const [dx, dy] = drift(frame);
  const gx0 = tx * px;
  const gy0 = ty * px;
  const { wx: warpX, wy: warpY, lv: level } = fieldsOf(tx, ty, px, l.light.rgb);
  const phase = (frame / FRAMES) * Math.PI * 2;
  // the body's colour at a fractional texel, bilinear, bouncing at the edges: the first scale's in a*, the second's in s*
  let ar = 0;
  let ag = 0;
  let ab = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  const sampleBody = (u: number, v: number, second: boolean): void => {
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const fx = u - x0;
    const fy = v - y0;
    const xa = bounceInt(x0);
    const xb = bounceInt(x0 + 1);
    const ya = bounceInt(y0);
    const yb = bounceInt(y0 + 1);
    const i00 = (ya * SIZE + xa) * 3;
    const i01 = (ya * SIZE + xb) * 3;
    const i10 = (yb * SIZE + xa) * 3;
    const i11 = (yb * SIZE + xb) * 3;
    const r = body[i00]! * (1 - fx) + body[i01]! * fx;
    const rb = body[i10]! * (1 - fx) + body[i11]! * fx;
    const g = body[i00 + 1]! * (1 - fx) + body[i01 + 1]! * fx;
    const gb = body[i10 + 1]! * (1 - fx) + body[i11 + 1]! * fx;
    const b = body[i00 + 2]! * (1 - fx) + body[i01 + 2]! * fx;
    const bb = body[i10 + 2]! * (1 - fx) + body[i11 + 2]! * fx;
    if (second) {
      sr = r * (1 - fy) + rb * fy;
      sg = g * (1 - fy) + gb * fy;
      sb = b * (1 - fy) + bb * fy;
    } else {
      ar = r * (1 - fy) + rb * fy;
      ag = g * (1 - fy) + gb * fy;
      ab = b * (1 - fy) + bb * fy;
    }
  };
  for (let y = 0; y < px; y++) {
    const gy = gy0 + y;
    for (let x = 0; x < px; x++) {
      const gx = gx0 + x;
      const n = y * px + x;
      const wx = warpX[n]!;
      const wy = warpY[n]!;
      sampleBody(gx * SCALE_A + wx + dx, gy * SCALE_A + wy + dy, false);
      sampleBody(gx * SCALE_B + 61 - wy * 0.7 - dy, gy * SCALE_B + 23 + wx * 0.7 + dx, true);
      let r = BASE[0] * BASE_W + ar * WA + sr * WB + GRADE[0];
      let g = BASE[1] * BASE_W + ag * WA + sg * WB + GRADE[1];
      let b = BASE[2] * BASE_W + ab * WA + sb * WB + GRADE[2];
      const lumNow = r * 0.3 + g * 0.5 + b * 0.2;
      if (lumNow > KNEE) {
        const cut = (lumNow - KNEE) * KNEE_HOLD;
        r -= cut;
        g -= cut;
        b -= cut;
      }
      // the pulse is at most PULSE_MAX: a glint level too low to pass the spark even at the top of it needs no sine
      const lit = level[n]!;
      if (lit * PULSE_MAX > SPARK) {
        const pulse = 0.12 + 0.65 * Math.max(0, Math.sin(phase + gx * 0.045 + gy * 0.018)) ** 6;
        const glint = lit * pulse;
        if (glint > SPARK) {
          const k = Math.min(SPARK_MAX, (glint - SPARK) * 2.2);
          r = r * (1 - k) + SPARKLE[0] * k;
          g = g * (1 - k) + SPARKLE[1] * k;
          b = b * (1 - k) + SPARKLE[2] * k;
        }
      }
      const i = n * 4;
      out[i] = Math.min(255, Math.max(0, Math.round(r)));
      out[i + 1] = Math.min(255, Math.max(0, Math.round(g)));
      out[i + 2] = Math.min(255, Math.max(0, Math.round(b)));
      out[i + 3] = 255;
    }
  }
}

/** The most the pulse can reach (0.12 + 0.65), with a hair of room for rounding. */
const PULSE_MAX = 0.7701;

/** What a tile's pixels take from the place alone, the same in every frame: the slow lean in x and y, and the light layer's clamped glint level. */
interface TileFields {
  wx: Float64Array;
  wy: Float64Array;
  lv: Float64Array;
}
const FIELDS = new Map<string, TileFields>();
/** The tiles' fields kept (a tile's four frames are painted close together; a walk's edge is a few dozen tiles). */
const FIELDS_KEPT = 48;

function fieldsOf(tx: number, ty: number, px: number, light: Uint8Array): TileFields {
  const key = `${tx},${ty},${px}`;
  const kept = FIELDS.get(key);
  if (kept) {
    FIELDS.delete(key);
    FIELDS.set(key, kept);
    return kept;
  }
  const gx0 = tx * px;
  const gy0 = ty * px;
  const noiseX = noiseRect(gx0, gy0, gx0 + px - 1, gy0 + px - 1, 51, 90);
  const noiseY = noiseRect(gx0, gy0, gx0 + px - 1, gy0 + px - 1, 57, 90);
  const bright = (u: number, v: number): number => {
    const i = (bounceInt(Math.floor(v)) * SIZE + bounceInt(Math.floor(u))) * 3;
    return (light[i]! + light[i + 1]! + light[i + 2]!) / 765;
  };
  const fields: TileFields = { wx: new Float64Array(px * px), wy: new Float64Array(px * px), lv: new Float64Array(px * px) };
  for (let y = 0; y < px; y++) {
    const gy = gy0 + y;
    for (let x = 0; x < px; x++) {
      const gx = gx0 + x;
      const wx = (noiseX(gx, gy) - 0.5) * 2 * WARP;
      const wy = (noiseY(gx, gy) - 0.5) * 2 * WARP;
      const lv = Math.max(bright(gx * 0.9 + 37 + wy * 0.8, gy * 0.9 + 71 + wx * 0.8), bright(gx * 0.55 + 90 - wx, gy * 0.55 + 12 + wy));
      const n = y * px + x;
      fields.wx[n] = wx;
      fields.wy[n] = wy;
      fields.lv[n] = Math.min(1, Math.max(0, (lv - 0.42) * 2.5));
    }
  }
  FIELDS.set(key, fields);
  if (FIELDS.size > FIELDS_KEPT) FIELDS.delete(FIELDS.keys().next().value as string);
  return fields;
}

/** The bed under the shallows at an art pixel, as the study's bed layer gives it: [r, g, b]. */
export function bedAt(gx: number, gy: number): readonly [number, number, number] {
  const l = read();
  const i = (wrap(gy * 0.85) * SIZE + wrap(gx * 0.85)) * 3;
  return [l.bed.rgb[i]!, l.bed.rgb[i + 1]!, l.bed.rgb[i + 2]!];
}

/** The study's bed layer whole, as RGBA texels (SIZE a side): the stand-in bed of `hold=seewater` (waterstill.ts SEE). */
export function bedTile(): { size: number; rgba: Uint8ClampedArray } {
  const { rgb } = read().bed;
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
  for (let n = 0; n < SIZE * SIZE; n++) rgba.set(rgb.subarray(n * 3, n * 3 + 3), n * 4);
  return { size: SIZE, rgba };
}

/** How much foam the study's foam layer holds at an art pixel, 0 to 1: its islands and holes, as the compositor read them. */
export function foamAt(gx: number, gy: number): number {
  const l = read();
  const i = (wrap(gy * 1.2) * SIZE + wrap(gx * 1.2)) * 3;
  const level = (l.foam.rgb[i]! + l.foam.rgb[i + 1]! + l.foam.rgb[i + 2]!) / 765;
  return Math.min(1, Math.max(0, (level - 0.28) * 1.9));
}
