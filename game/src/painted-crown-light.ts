/** The crown's two colours and the shared sum, from the picked GOLD3 study. */
import type * as Phaser from 'phaser';

import type { Sun } from './cast';
import { sunStrength } from './painted-sun';

type Colour = readonly [number, number, number];
export type CrownFrame = readonly [x: number, y: number, strength: number];
export interface CrownRect { x: number; y: number; w: number; h: number }

export const CROWN_GOLD = [0.36, 0.23, 0.05] as const;
export const CROWN_COOL = [0.58, 0.30, 0.05] as const;
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (lo: number, hi: number, v: number): number => {
  const t = clamp((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
const bands = (v: number, n: number): number => Math.floor(v * n + 0.5) / n;

export function crownFrame(sun: Sun, minute: number, elev: number, weather: number, held: boolean): CrownFrame {
  const fromNoon = ((minute % 1440) + 1440) % 1440 - 720;
  if (held || !sun.up || fromNoon === 0) return [0, 0, 0];
  // Opposite the cast's horizontal shear, with its depth seen as height on the crown.
  const y = sun.sy * 0.65;
  const length = Math.hypot(sun.sx, y) || 1;
  const hour = fromNoon > 0 ? smooth(0, 300, fromNoon) : 0.72 * smooth(0, 240, -fromNoon);
  return [-sun.sx / length, y / length, hour * smooth(0.05, 0.25, elev) * sunStrength(weather, 0)];
}

/** A partly shaded foot already takes its shade tint. Any such reading keeps its crown green. */
export const crownShare = (shade: number, cloud: number): number => shade > 0 ? 0 : sunStrength(1, cloud);

/** RGB holds u, v, share. The outer half in u and v allows the sprite to extend past its crown box. */
export const coord = (v: number): number => Math.round(clamp((v + 0.5) / 2) * 255);

/** A corner's place on its crown (`u` << 16 | `v` << 8) from its place on a clump sheet `wide` by `high`: the bush's strips
 * start at `at`, one a clump, each a column wider than the bush (painted-clump-mesh.ts). Worked out once a bush. */
export function crownStrip(
  at: { x: number; y: number }, bush: { w: number; h: number }, box: CrownRect, wide: number, high: number,
): (u: number, v: number) => number {
  const rows = Uint16Array.from({ length: bush.h + 1 }, (_, r) => coord((r - box.y) / box.h) << 8);
  const columns = Uint32Array.from({ length: bush.w + 1 }, (_, c) => coord((c - box.x) / box.w) << 16);
  return (u, v) => columns[(Math.round(u * wide) - at.x) % (bush.w + 1)]! | rows[Math.round((1 - v) * high) - at.y]!;
}

/** The leaves' box of a painted piece, in scene px: a tree has room for its trunk below them, a bush fills its picture. */
export const crownBox = (o: { kind: string; x0: number; y0: number; w: number; h: number }): CrownRect =>
  ({ x: o.x0, y: o.y0, w: o.w, h: o.kind === 'bush' ? o.h : o.h * 0.74 });

/** One crown that the land's cut left in several pieces: the box of all its leaves, and those pieces' places in the scene's list. */
export interface CrownJoin { box: CrownRect; of: number[] }

/** The land's file (`game/painted/<scene>.crown-joins.json`, tools/src/painted-crown-joins.ts) by scene number. Without the file every piece keeps its own box. */
export function crownJoins(
  raw: unknown, scene: string, objects: readonly { i: number; kind: string; x0: number; y0: number; w: number; h: number }[], idOf: (i: number) => string | undefined,
): Map<number, CrownJoin> {
  const out = new Map<number, CrownJoin>();
  const f = raw as { format?: number; scene?: string; joins?: unknown } | null | undefined;
  if (!f || f.format !== 1 || f.scene !== scene || !Array.isArray(f.joins)) return out;
  const at = new Map(objects.map((o, k) => [idOf(o.i), k]));
  for (const ids of f.joins as unknown[]) {
    if (!Array.isArray(ids)) continue;
    const of = ids.map((id) => at.get(id as string)).filter((k) => k !== undefined);
    if (of.length < 2) continue;
    const boxes = of.map((k) => crownBox(objects[k]!));
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const join = { box: { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y }, of };
    for (const k of of) out.set(objects[k]!.i, join);
  }
  return out;
}

/** The crown's box as seen from the piece's own corner. */
export const plateCrownBox = (o: { kind: string; x0: number; y0: number; w: number; h: number }, join?: CrownJoin): CrownRect => {
  const box = join?.box ?? crownBox(o);
  return { x: box.x - o.x0, y: box.y - o.y0, w: box.w, h: box.h };
};

/** One crown has one share of the sun: the mean over its pieces. A piece of its own keeps its own. */
export const sharesOf = (one: (k: number) => number): ((k: number, join?: CrownJoin) => number) => {
  const means = new Map<CrownJoin, number>();
  return (k, join) => {
    if (!join) return one(k);
    let mean = means.get(join);
    if (mean === undefined) means.set(join, mean = join.of.reduce((sum, j) => sum + one(j), 0) / join.of.length);
    return mean;
  };
};

const xy = (u: number, v: number): number => (u << 16) | (v << 8);
type Corners = [number, number, number, number];

export function crownCorners(box: CrownRect, rect: CrownRect, flip = false): Corners {
  const u0 = coord((rect.x - box.x) / box.w);
  const u1 = coord((rect.x + rect.w - box.x) / box.w);
  const v0 = coord((rect.y - box.y) / box.h);
  const v1 = coord((rect.y + rect.h - box.y) / box.h);
  const left = flip ? u1 : u0;
  const right = flip ? u0 : u1;
  return [xy(left, v0) | 255, xy(right, v0) | 255, xy(left, v1) | 255, xy(right, v1) | 255];
}

export const unpackCrown = (packed: number): Colour => [
  ((packed >> 16) & 255) * (2 / 255) - 0.5,
  ((packed >> 8) & 255) * (2 / 255) - 0.5,
  (packed & 255) / 255,
];

type CrownTint = Pick<Phaser.GameObjects.Components.Tint, 'tint2TopLeft' | 'tint2TopRight' | 'tint2BottomLeft' | 'tint2BottomRight'> & {
  setTint2(topLeft?: number, topRight?: number, bottomLeft?: number, bottomRight?: number): unknown;
};
export type CrownSprite = Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;

/** Trees have room for their trunks below the leaves. Bushes fill their picture. */
export function mountCrown(sprite: CrownTint & { flipX: boolean }, w: number, h: number, crownW = w, crownH = h): void {
  const box = { x: (w - crownW) / 2, y: 0, w: crownW, h: crownH };
  sprite.setTint2(...crownCorners(box, { x: 0, y: 0, w, h }, sprite.flipX));
}

/** A piece of the plate, its picture `pad` px wider on each side than the piece. */
export function mountPiece(sprite: CrownTint & { flipX: boolean }, o: { w: number; h: number }, box: CrownRect, pad: number): void {
  sprite.setTint2(...crownCorners(box, { x: -pad, y: 0, w: o.w + 2 * pad, h: o.h }, sprite.flipX));
}

export function setCrownShare(sprite: CrownTint, share: number): void {
  const value = Math.round(clamp(share) * 255);
  const { tint2TopLeft: tl, tint2TopRight: tr, tint2BottomLeft: bl, tint2BottomRight: br } = sprite;
  if ((tl & 255) === value) return;
  sprite.setTint2((tl & ~255) | value, (tr & ~255) | value, (bl & ~255) | value, (br & ~255) | value);
}

/** Sample the same affine coordinates over a rectangle cut from the source quad. */
export function cutCrownTint(dst: CrownTint, src: CrownTint, x0 = 0, y0 = 0, x1 = 1, y1 = 1): void {
  const { tint2TopLeft: tl, tint2TopRight: tr, tint2BottomLeft: bl } = src;
  if (!(tl | tr | bl)) return;
  const u0 = tl >> 16;
  const v0 = (tl >> 8) & 255;
  const du = (tr >> 16) - u0;
  const dv = ((bl >> 8) & 255) - v0;
  const left = Math.round(u0 + du * x0);
  const right = Math.round(u0 + du * x1);
  const top = Math.round(v0 + dv * y0);
  const bottom = Math.round(v0 + dv * y1);
  const share = tl & 255;
  dst.setTint2(xy(left, top) | share, xy(right, top) | share, xy(left, bottom) | share, xy(right, bottom) | share);
}

/** CPU twin of the GLSL sum. Relief is the existing normal's facing toward the sun. */
export function crownPixel(lit: Colour, own: Colour, relief: number, at: Colour, frame: CrownFrame): Colour {
  const leaf = smooth(0.01, 0.10, own[1] - own[0]);
  const strength = frame[2] * at[2] * leaf;
  if (strength === 0) return lit;
  const x = at[0] * 2 - 1;
  const y = at[1] * 2 - 1;
  const side = x * frame[0] + y * frame[1];
  const t = clamp((own[0] * 0.30 + own[1] * 0.59 + own[2] * 0.11 - 0.08) / 0.60);
  const face = smooth(0.30, 0.94, relief);
  const warm = bands(clamp((side + 0.05) / 0.80) * (0.15 + 0.85 * t ** 0.8) * (0.45 + 0.55 * face), 6) * 0.85;
  const radius = Math.hypot(x, y);
  const rim = smooth(0.62, 0.82, radius) * (1 - smooth(0.91, 1.10, radius));
  const gleam = bands(rim * clamp((side - 0.30) / 0.40) * smooth(0.76, 0.98, relief), 4) * 0.27;
  const cool = bands(clamp((-side - 0.05) / 0.90), 5);
  const sum = (i: 0 | 1 | 2, rise: number, tip: number, blue: number): number => {
    const gold = lit[i] + (clamp(CROWN_GOLD[i] + t * rise) - lit[i]) * warm;
    const bright = gold + (tip - gold) * gleam;
    const target = bright * (1 - cool * CROWN_COOL[i]) + cool * blue;
    return lit[i] + (target - lit[i]) * strength;
  };
  return [sum(0, 0.66, 1, 0), sum(1, 0.47, 0.86, 0.02), sum(2, 0.08, 0.50, 0.05)];
}
