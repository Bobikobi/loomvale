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

/** A light made ready for one caster: where it stands in three dimensions (art px of the land), its distance to the body's centre, and its smooth level's table. */
export interface ReadyLight {
  x: number;
  y: number;
  gx: number;
  gy: number;
  gh: number;
  dc: number;
  table: Float32Array;
}

/** The lights as one caster reads them: the held one an arm's length in front of her feet at the hip, one on the ground a flame's height up (CASTER_LIGHT). */
export function readyLights(r: CasterRaster, lights: readonly CasterLight[]): ReadyLight[] {
  const T = CASTER_LIGHT;
  return lights.map((L) => {
    const gx = L.x;
    const gy = L.held ? L.y + T.heldCentreUp + T.heldAhead : L.y;
    const gh = L.held ? T.heldHigh : T.groundHigh;
    const ex = gx - r.cx;
    const ey = gh - (r.foot - r.cy);
    const ez = gy - r.foot;
    return { x: L.x, y: L.y, gx, gy, gh, dc: Math.sqrt(ex * ex + ey * ey + ez * ez) || 1, table: smoothOf(L.R) };
  });
}

/**
 * The share of the core's light the opaque pixel `k` of a caster takes from all the lights (0 where none reaches it), and in `levels` each light's smooth level there (the
 * pool colours the share by the lights that reach the pixel). `lights` from readyLights for this caster. A flat normal at the body's centre gives the brightest light's
 * smooth level exactly; away from it the light falls off across the body.
 */
export function lightCaster(r: CasterRaster, k: number, lights: readonly ReadyLight[], levels: Float32Array): number {
  const T = CASTER_LIGHT;
  const sx = r.x + (k % r.w);
  const sy = r.y + Math.floor(k / r.w);
  // the night's relief: the normal's slope times T.relief
  const rx = r.n[k * 3]! * T.relief;
  const ry = r.n[k * 3 + 1]! * T.relief;
  const rz = r.n[k * 3 + 2]!;
  const rl = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
  const nx = rx / rl;
  const ny = ry / rl;
  const nz = rz / rl;
  const wrap = T.wrap;
  const wn = 1 / (1 + wrap);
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
    // its direction from this pixel in the sprite's frame: right, up, toward the viewer (a light standing south of the feet is in front)
    let lx = L.gx - sx;
    let ly = L.gh - (r.foot - sy);
    let lz = L.gy - r.foot;
    const d = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
    // the light falls off across the body: the square of the body centre's distance to it over this pixel's
    const ratio = L.dc / d;
    const fo = Math.max(T.foLow, Math.min(T.foHigh, ratio * ratio));
    lx /= d;
    ly /= d;
    lz /= d;
    wsum += lev * Math.max(0, (lz + wrap) * wn);
    ssum += lev * fo * Math.max(0, (nx * lx + ny * ly + nz * lz + wrap) * wn);
  }
  if (wsum <= 0) return top;
  return top * Math.max(T.low, Math.min(T.high, ssum / wsum));
}
