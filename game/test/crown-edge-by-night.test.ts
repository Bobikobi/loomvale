/**
 * By night no bright line runs across the crowns: the wood's trees are cut from the painting along straight lines where two of them meet, and a plant takes the pool's light up to its last texel, along a cut too.
 * What is built or lies there keeps the ground's light on its rim (pool-casters.ts rimOf: the lamps' pale fringe).
 */
import { describe, expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const W = 40;
const H = 60;
/** The slant of the cut in the grove south of the ruin: one art px to the right for each row down. */
const left = (x: number, y: number): boolean => x < y - 10;

/** Two trees of the painting that share one slanted cut, in the same box, lit by one lamp: each one's texels as the pool filled them, 0 where the ground's light shows. */
function fill(built: boolean): { mask: Uint8Array; out: Uint32Array; w: number; h: number; stride: number }[] {
  const map: Record<string, unknown> = new Proxy({}, { get: () => () => map });
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: () => ({
      setFilter: () => undefined,
      refresh: () => undefined,
      getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }),
    }),
  };
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures } as never, 1);
  const inside = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; casterTex: ({ u32: Uint32Array; w: number; raster?: { mask: Uint8Array; w: number; h: number } } | undefined)[] };
  inside.map = map;
  inside.images = [map];
  inside.blends = { gain: 1, max: 2 };
  const casters = [true, false].map((side, k) => ({
    key: `painted#${k}`,
    maps: { aw: W, ah: H, nw: W, nh: H, full: true, alpha: Uint8Array.from({ length: W * H }, (_, i) => (left(i % W, Math.floor(i / W)) === side ? 255 : 0)), normal: new Uint8ClampedArray(W * H * 4).fill(128) },
    view: { bx: 90, by: 70, bw: W / 4, bh: H / 4, cutX: 0, cutY: 0, cutW: W, cutH: H, flipX: false, footY: 70 + H / 4 + k / 8 },
    steady: true,
    rest: 'standing',
    ...(built ? { built: true } : {}),
  }));
  const world = { base: [0.3, 0.3, 0.4], night: 1, clock: 0, noon: [0.9, 0.9, 0.85], casters };
  for (let i = 0; i < 6; i++) pool.update({ x: 0, y: 0, width: 240, height: 135 } as never, [{ kind: 'lamp', x: 100, y: 90, high: 14 }], world as never);
  return inside.casterTex.filter((t) => t?.raster).map((t) => ({ mask: t!.raster!.mask, out: t!.u32, w: t!.raster!.w, h: t!.raster!.h, stride: t!.w }));
}

/** The texels of a body the pool left to the ground's light. */
const bare = (b: ReturnType<typeof fill>[number]): number => {
  let n = 0;
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.mask[y * b.w + x] && !b.out[y * b.stride + x]) n++;
  return n;
};

describe('the edge of a painted piece by night', () => {
  it('a tree is lit to its last texel, along a cut between two trees too', () => {
    const trees = fill(false);
    expect(trees.length).toBe(2);
    for (const t of trees) {
      expect(t.mask.reduce((a, v) => a + v, 0)).toBeGreaterThan(500);
      expect(bare(t)).toBe(0);
    }
  });

  it('what is built keeps the ground\'s light on its rim', () => {
    const walls = fill(true);
    expect(walls.length).toBe(2);
    for (const t of walls) expect(bare(t)).toBeGreaterThan(100);
  });
});
