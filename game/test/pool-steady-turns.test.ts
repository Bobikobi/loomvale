/**
 * The painted pieces are lit two a frame (painted-pool.ts STEADY_FILLS), each once while nothing changes. A piece that shows no pixel has nothing to light: it takes no turn, or the
 * pieces behind it in the list wait for ever (24.12: both tall lamps of the town stood pale in the stills of a slow machine).
 */
import { describe, expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const W = 40;
const H = 60;

/** Forty frames of eight pieces that stand still under one lamp, the first `empty` of them with no pixel to show: how the turns went. */
function town(empty: number): { fills: number; waitsAtEnd: number; lit: number } {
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
  const inside = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; casterTex: ({ shown?: string; raster?: { count: number } } | undefined)[] };
  inside.map = map;
  inside.images = [map];
  inside.blends = { gain: 1, max: 2 };
  const normal = new Uint8ClampedArray(W * H * 4).fill(128);
  const casters = Array.from({ length: 8 }, (_, k) => ({
    key: `piece${k}`,
    maps: { aw: W, ah: H, nw: W, nh: H, alpha: new Uint8Array(W * H).fill(k < empty ? 0 : 255), normal },
    view: { bx: 40 + k * 16, by: 50 + k, bw: W / 4, bh: H / 4, cutX: 0, cutY: 0, cutW: W, cutH: H, flipX: false, footY: 50 + k + H / 4 },
    steady: true,
    rest: 'standing',
  }));
  const frame = (): void => pool.update({ x: 0, y: 0, width: 240, height: 135 }, [{ kind: 'lamp', x: 100, y: 80, high: 14 }], { base: [0.3, 0.3, 0.4], night: 1, clock: 0, noon: [0.9, 0.9, 0.85], casters } as never);
  for (let i = 0; i < 39; i++) frame();
  const before = pool.counters.steadyWait;
  frame();
  return { fills: pool.counters.steadyFill, waitsAtEnd: pool.counters.steadyWait - before, lit: inside.casterTex.filter((t) => t?.shown !== undefined && (t.raster?.count ?? 0) > 0).length };
}

describe('the turns of the pieces that stand still', () => {
  it('lights each once and then rests', () => {
    expect(town(0)).toEqual({ fills: 8, waitsAtEnd: 0, lit: 8 });
  });
  it('gives no turn to a piece that shows no pixel', () => {
    expect(town(1)).toEqual({ fills: 7, waitsAtEnd: 0, lit: 7 });
    expect(town(2)).toEqual({ fills: 6, waitsAtEnd: 0, lit: 6 });
  });
});
