/**
 * By night no bright line runs across the crowns: the wood's trees are cut from the painting along straight lines where two of them meet, and a plant takes the pool's light up to its last texel, along a cut too.
 * What is built or lies there keeps the ground's light on its rim (pool-casters.ts rimOf: the lamps' pale fringe).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

interface Tree { piece: number; x: number; y: number; w: number; h: number; foot: number; rows: number[][] }
const { trees: TREES } = JSON.parse(readFileSync(new URL('./fixtures/grove-cut-trees.json', import.meta.url), 'utf8')) as { trees: Tree[] };
const [OX, OY] = [1400, 700];

/** Whether the land's pixel (x, y) is solid in tree `t`. */
function solid(t: Tree, x: number, y: number): boolean {
  const row = t.rows[y - t.y];
  if (!row) return false;
  for (let k = 0; k < row.length; k += 2) if (x - t.x >= row[k]! && x - t.x < row[k + 1]!) return true;
  return false;
}

/** The grove's two trees (the real cut between them), lit by one lamp: each one's texels as the pool filled them, 0 where the ground's light shows. */
function fill(built: boolean): { x: number; y: number; mask: Uint8Array; out: Uint32Array; w: number; h: number; stride: number }[] {
  const map: Record<string, unknown> = new Proxy({}, { get: () => () => map });
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: () => ({
      setFilter: () => undefined,
      has: () => true,
      refresh: () => undefined,
      getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }),
    }),
  };
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures } as never, 1);
  const inside = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; casterTex: ({ u32: Uint32Array; w: number; raster?: { mask: Uint8Array; x: number; y: number; w: number; h: number } } | undefined)[] };
  inside.map = map;
  inside.images = [map];
  inside.blends = { gain: 1, max: 2 };
  const casters = TREES.map((t) => ({
    key: `painted#${t.piece}`,
    maps: { aw: t.w, ah: t.h, nw: t.w, nh: t.h, full: true, alpha: Uint8Array.from({ length: t.w * t.h }, (_, i) => (solid(t, t.x + (i % t.w), t.y + Math.floor(i / t.w)) ? 255 : 0)), normal: new Uint8ClampedArray(t.w * t.h * 4).fill(128) },
    view: { bx: (t.x - OX) / 4, by: (t.y - OY) / 4, bw: t.w / 4, bh: t.h / 4, cutX: 0, cutY: 0, cutW: t.w, cutH: t.h, flipX: false, footY: (t.foot + 1 - OY) / 4 },
    steady: true,
    rest: 'standing',
    ...(built ? { built: true } : {}),
  }));
  const world = { base: [0.3, 0.3, 0.4], night: 1, clock: 0, noon: [0.9, 0.9, 0.85], casters };
  for (let i = 0; i < 6; i++) pool.update({ x: 0, y: 0, width: 240, height: 135 } as never, [{ kind: 'lamp', x: 72, y: 72, high: 14 }], world as never);
  return inside.casterTex.filter((t) => t?.raster).map((t) => ({ x: t!.raster!.x, y: t!.raster!.y, mask: t!.raster!.mask, out: t!.u32, w: t!.raster!.w, h: t!.raster!.h, stride: t!.w }));
}

/** The texels of a body the pool left to the ground's light: all, and those beside the other tree (the cut between them). */
function bare(b: ReturnType<typeof fill>[number], other: ReturnType<typeof fill>[number]): { all: number; cut: number } {
  const n = { all: 0, cut: 0 };
  const there = (x: number, y: number): boolean => x >= other.x && y >= other.y && x < other.x + other.w && y < other.y + other.h && other.mask[(y - other.y) * other.w + x - other.x] === 1;
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!b.mask[y * b.w + x] || b.out[y * b.stride + x]) continue;
    n.all++;
    const [X, Y] = [b.x + x, b.y + y];
    if (there(X - 1, Y) || there(X + 1, Y) || there(X, Y - 1) || there(X, Y + 1)) n.cut++;
  }
  return n;
}

describe('the edge of a painted piece by night', () => {
  it('a tree is lit to its last texel, along the cut between two trees too', () => {
    const [a, b] = fill(false);
    for (const t of [a!, b!]) expect(t.mask.reduce((s, v) => s + v, 0)).toBeGreaterThan(5000);
    expect([bare(a!, b!), bare(b!, a!)]).toEqual([{ all: 0, cut: 0 }, { all: 0, cut: 0 }]);
  });

  it('what is built keeps the ground\'s light on its rim', () => {
    const [a, b] = fill(true);
    for (const n of [bare(a!, b!), bare(b!, a!)]) {
      expect(n.all).toBeGreaterThan(500);
      expect(n.cut).toBeGreaterThan(20);
    }
  });
});
