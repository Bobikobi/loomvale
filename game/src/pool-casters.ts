/**
 * The sprites a painted land's night pool lights by their own normal maps (the depth track, #1204; DECISIONS 2026-12-07, the trial's pick C): pure, no Phaser.
 *
 * A caster is laid on the land's art grid (`rasterCaster`): its rectangle, which of its art pixels are opaque (the sheet's own alpha), and the normal under each (its normal
 * map, half the sheet's size). `lightCaster` then gives every opaque pixel one share of the core's light from all the lights at once: the pool's smooth level there
 * (poolSmoothLevel, no rings and no checker on a body) times how much more or less its normal takes the light than a flat card's would, each light falling off across the
 * body (CASTER_LIGHT). The pool (painted-pool.ts) turns the share into each light's colour and lays the caster over its map after the ground's pools, so a body never
 * refills a light's box: only its own rectangle is worked.
 */
import { CASTER_LIGHT, poolSmoothLevel } from './light';

/** A sheet's pixels as the casters read them: its normal map (RGBA, half the sheet's size) and the sheet's own alpha (one byte a pixel, the sheet's size). */
export interface SheetMaps {
  normal: Uint8ClampedArray;
  nw: number;
  nh: number;
  alpha: Uint8Array;
  aw: number;
  ah: number;
}

/** What the pool reads of a sprite in a frame: its bounds in world px, its frame's rectangle in the sheet, whether it is flipped, and its feet (world px). */
export interface CasterView {
  bx: number;
  by: number;
  bw: number;
  bh: number;
  cutX: number;
  cutY: number;
  cutW: number;
  cutH: number;
  flipX: boolean;
  footY: number;
}

/** One caster on the land's art grid: its rectangle (art px of the land), its feet's row, its opaque pixels, their normals (right, up, toward the viewer) and their centre. */
export interface CasterRaster {
  x: number;
  y: number;
  w: number;
  h: number;
  foot: number;
  mask: Uint8Array;
  n: Float32Array;
  cx: number;
  cy: number;
  /** how many pixels are opaque */
  count: number;
}

/** A light as the casters read it: its pool's centre (art px of the land), its full radius now, and whether she holds it. */
export interface CasterLight {
  x: number;
  y: number;
  R: number;
  held: boolean;
}

/**
 * Lays a sprite on the land's art grid: `art` art px to the world px, `ox`, `oy` the land's corner in world px. Each art pixel reads the sheet pixel under its centre (the
 * sheet's alpha decides it is opaque at 128 and up) and the normal-map pixel under that (half the sheet's size). `into` is reused when it is big enough.
 */
export function rasterCaster(v: CasterView, maps: SheetMaps, art: number, ox: number, oy: number, into?: CasterRaster): CasterRaster {
  const x = Math.floor((v.bx - ox) * art);
  const y = Math.floor((v.by - oy) * art);
  const w = Math.ceil(v.bw * art) + 1;
  const h = Math.ceil(v.bh * art) + 1;
  const size = w * h;
  const r: CasterRaster =
    into && into.mask.length >= size
      ? into
      : { x: 0, y: 0, w: 0, h: 0, foot: 0, mask: new Uint8Array(size), n: new Float32Array(size * 3), cx: 0, cy: 0, count: 0 };
  r.x = x;
  r.y = y;
  r.w = w;
  r.h = h;
  r.foot = Math.round((v.footY - oy) * art);
  r.mask.fill(0, 0, size);
  let ax = 0;
  let ay = 0;
  let an = 0;
  for (let j = 0; j < h; j++) {
    const wy = oy + (y + j + 0.5) / art;
    const fv = (wy - v.by) / v.bh;
    if (fv < 0 || fv >= 1) continue;
    const py = Math.floor(v.cutY + fv * v.cutH);
    if (py < 0 || py >= maps.ah) continue;
    for (let i = 0; i < w; i++) {
      const wx = ox + (x + i + 0.5) / art;
      let fu = (wx - v.bx) / v.bw;
      if (fu < 0 || fu >= 1) continue;
      if (v.flipX) fu = 1 - fu;
      const px = Math.floor(v.cutX + fu * v.cutW);
      if (px < 0 || px >= maps.aw) continue;
      if (maps.alpha[py * maps.aw + px]! < 128) continue;
      const nx = Math.min(maps.nw - 1, px >> 1);
      const ny = Math.min(maps.nh - 1, py >> 1);
      const q = (ny * maps.nw + nx) * 4;
      const k = j * w + i;
      r.mask[k] = 1;
      const sx = maps.normal[q]! / 127.5 - 1;
      r.n[k * 3] = v.flipX ? -sx : sx;
      r.n[k * 3 + 1] = maps.normal[q + 1]! / 127.5 - 1;
      r.n[k * 3 + 2] = maps.normal[q + 2]! / 127.5 - 1;
      ax += i;
      ay += j;
      an++;
    }
  }
  r.count = an;
  r.cx = x + (an ? ax / an : w / 2) + 0.5;
  r.cy = y + (an ? ay / an : h / 2) + 0.5;
  return r;
}

/**
 * A sprite drawn in front of a caster: its bounds and frame as a caster's (CasterView, no feet), and its frame's alpha (`aw` x `ah`, the frame's own cut at 0, 0): one byte a
 * pixel, or with `step` 4 the alpha byte of RGBA pixels.
 */
export interface CasterCover {
  view: Omit<CasterView, 'footY'>;
  alpha: ArrayLike<number>;
  aw: number;
  ah: number;
  step?: 1 | 4;
}

/**
 * Takes out of a laid caster every pixel a sprite drawn in front of it covers (its alpha 128 and up under the pixel's centre), so what stands before a lit body (a bush, the
 * grass over her feet) keeps the ground's light and does not take the body's. Run after readyLights, so the body's mean shade is still its whole body's. How many it took.
 */
export function coverCaster(r: CasterRaster, covers: readonly CasterCover[], art: number, ox: number, oy: number): number {
  let taken = 0;
  for (const c of covers) {
    const v = c.view;
    const step = c.step ?? 1;
    const at = step - 1;
    const i0 = Math.max(0, Math.floor((v.bx - ox) * art) - r.x);
    const j0 = Math.max(0, Math.floor((v.by - oy) * art) - r.y);
    const i1 = Math.min(r.w, Math.ceil((v.bx + v.bw - ox) * art) - r.x + 1);
    const j1 = Math.min(r.h, Math.ceil((v.by + v.bh - oy) * art) - r.y + 1);
    for (let j = j0; j < j1; j++) {
      const fv = (oy + (r.y + j + 0.5) / art - v.by) / v.bh;
      if (fv < 0 || fv >= 1) continue;
      const py = Math.floor(v.cutY + fv * v.cutH);
      if (py < 0 || py >= c.ah) continue;
      for (let i = i0; i < i1; i++) {
        const k = j * r.w + i;
        if (!r.mask[k]) continue;
        let fu = (ox + (r.x + i + 0.5) / art - v.bx) / v.bw;
        if (fu < 0 || fu >= 1) continue;
        if (v.flipX) fu = 1 - fu;
        const px = Math.floor(v.cutX + fu * v.cutW);
        if (px < 0 || px >= c.aw) continue;
        if (c.alpha[(py * c.aw + px) * step + at]! < 128) continue;
        r.mask[k] = 0;
        taken++;
      }
    }
  }
  return taken;
}

/** The smooth level at every quarter art px of the distance, per radius (poolSmoothLevel, made once per radius). */
const SMOOTH = new Map<number, Float32Array>();
function smoothOf(R: number): Float32Array {
  let t = SMOOTH.get(R);
  if (!t) {
    t = new Float32Array(Math.ceil(R * 4) + 2);
    for (let i = 0; i < t.length; i++) t[i] = poolSmoothLevel(i / 4, R);
    SMOOTH.set(R, t);
  }
  return t;
}

/** A light made ready for one caster: where it stands in three dimensions (art px of the land), its distance to the body's centre, its smooth level's table, and the body's mean shade under it. */
export interface ReadyLight {
  x: number;
  y: number;
  gx: number;
  gy: number;
  gh: number;
  dc: number;
  table: Float32Array;
  /** the mean over the body's opaque pixels of what each takes from this light (`shadeOf`): the share a pixel's own shade is measured against */
  mean: number;
}

/** The night's relief normal of pixel `k` (the map's slope times CASTER_LIGHT.relief), into `out`. */
function reliefOf(r: CasterRaster, k: number, out: Float64Array): void {
  const rx = r.n[k * 3]! * CASTER_LIGHT.relief;
  const ry = r.n[k * 3 + 1]! * CASTER_LIGHT.relief;
  const rz = r.n[k * 3 + 2]!;
  const rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
  out[0] = rx / rl;
  out[1] = ry / rl;
  out[2] = rz / rl;
}

/**
 * What pixel (sx, sy) of a caster with the relief normal `n` takes from light `L`: a half Lambert (0 facing straight away, 1 facing it, so a light beside or behind turns the
 * body smoothly with no seam where the normal crosses it), times the light's fall-off across the body (the square of the body centre's distance to it over this pixel's, clamped).
 */
function shadeOf(r: CasterRaster, sx: number, sy: number, n: Float64Array, L: Omit<ReadyLight, 'mean' | 'table' | 'x' | 'y'>): number {
  const T = CASTER_LIGHT;
  // its direction from this pixel in the sprite's frame: right, up, toward the viewer (a light standing south of the feet is in front)
  const lx = L.gx - sx;
  const ly = L.gh - (r.foot - sy);
  const lz = L.gy - r.foot;
  const d = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
  const q = L.dc / d;
  const fo = Math.max(T.foLow, Math.min(T.foHigh, q * q));
  return fo * (0.5 + 0.5 * ((n[0]! * lx + n[1]! * ly + n[2]! * lz) / d));
}

const NORMAL = new Float64Array(3);

/**
 * The lights as one caster reads them: the held one an arm's length in front of her feet at the hip, one on the ground a flame's height up (CASTER_LIGHT); and under each,
 * the body's mean shade (every other opaque pixel read). A pixel's light is its own shade against that mean, so the body keeps the pool's light on the whole and only
 * shares it out by which way each part faces, whether the light stands in front of her, beside her or behind her.
 */
export function readyLights(r: CasterRaster, lights: readonly CasterLight[]): ReadyLight[] {
  const T = CASTER_LIGHT;
  return lights.map((Lt) => {
    const gx = Lt.x;
    const gy = Lt.held ? Lt.y + T.heldCentreUp + T.heldAhead : Lt.y;
    const gh = Lt.held ? T.heldHigh : T.groundHigh;
    const ex = gx - r.cx;
    const ey = gh - (r.foot - r.cy);
    const ez = gy - r.foot;
    const L = { gx, gy, gh, dc: Math.sqrt(ex * ex + ey * ey + ez * ez) || 1 };
    let sum = 0;
    let n = 0;
    for (let k = 0; k < r.w * r.h; k += 2) {
      if (!r.mask[k]) continue;
      reliefOf(r, k, NORMAL);
      sum += shadeOf(r, r.x + (k % r.w), r.y + Math.floor(k / r.w), NORMAL, L);
      n++;
    }
    return { x: Lt.x, y: Lt.y, ...L, table: smoothOf(Lt.R), mean: n ? sum / n : 0 };
  });
}

/**
 * The share of the core's light the opaque pixel `k` of a caster takes from all the lights (0 where none reaches it), and in `levels` each light's smooth level there (the
 * pool colours the share by the lights that reach the pixel). `lights` from readyLights for this caster: the brightest light's smooth level times 1 + gain x (the pixel's
 * shade over the body's mean shade, each light weighted by its level there, less 1), clamped to CASTER_LIGHT.low..high.
 */
export function lightCaster(r: CasterRaster, k: number, lights: readonly ReadyLight[], levels: Float32Array): number {
  const T = CASTER_LIGHT;
  const sx = r.x + (k % r.w);
  const sy = r.y + Math.floor(k / r.w);
  reliefOf(r, k, NORMAL);
  let top = 0;
  let wsum = 0;
  let ssum = 0;
  for (let i = 0; i < lights.length; i++) {
    const L = lights[i]!;
    const px = sx + 0.5 - L.x;
    const py = sy + 0.5 - L.y;
    const q = Math.round(Math.sqrt(px * px + py * py) * 4);
    const lev = q < L.table.length ? L.table[q]! : 0;
    levels[i] = lev;
    if (lev <= 0) continue;
    if (lev > top) top = lev;
    wsum += lev * L.mean;
    ssum += lev * shadeOf(r, sx, sy, NORMAL, L);
  }
  if (wsum <= 1e-6) return top;
  return top * Math.max(T.low, Math.min(T.high, 1 + T.gain * (ssum / wsum - 1)));
}

/**
 * The colour of a lit body's pixel (0xAABBGGRR, opaque) from its share (`lightCaster`) and each light's level there (`levels`, the first `n`): every light that reaches
 * it coloured at its own level, turned by the same factor the share turns the brightest level by, the brightest per channel (the MAX the pool's boxes are laid with).
 * `luts[l]` is light l's colour per 1/255 of a share, three bytes a step, up to `lutMax`. A fire that barely reaches a body lit by a lantern's core gives its faint outer
 * colour there, as on the ground beside it, never its core's (review of #1213).
 */
export function casterTexel(share: number, levels: Float32Array, n: number, luts: readonly Uint8Array[], lutMax: number): number {
  let top = 0;
  for (let l = 0; l < n; l++) if (levels[l]! > top) top = levels[l]!;
  if (top <= 0) return 0xff000000;
  const turn = share / top;
  let red = 0;
  let green = 0;
  let blue = 0;
  for (let l = 0; l < n; l++) {
    const lev = levels[l]!;
    if (lev <= 0) continue;
    const q = Math.round(Math.min(lutMax, lev * turn) * 255) * 3;
    const lut = luts[l]!;
    red = Math.max(red, lut[q]!);
    green = Math.max(green, lut[q + 1]!);
    blue = Math.max(blue, lut[q + 2]!);
  }
  return (0xff000000 | (blue << 16) | (green << 8) | red) >>> 0;
}
