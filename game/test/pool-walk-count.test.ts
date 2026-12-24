import { expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

function rig() {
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
  const inside = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; boxes: { u32: Uint32Array }[] };
  inside.map = map;
  inside.images = [map];
  inside.blends = { gain: 1, max: 2 };
  return pool;
}
it('TRIAL COUNTS, never to land: fills of a torch walk by the lake beside two lamps, then at rest', () => {
  const pool = rig();
  const [w, h] = [1600, 640];
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) mask.fill(3, y * w, y * w + 700);
  const data = { w, h, mask, nx: new Int8Array(w * h), ny: new Int8Array(w * h), water: true };
  const run = (n: number, walk: boolean, at0: number): string => {
    const was = { ...pool.counters } as Record<string, number>;
    for (let f = 0; f < n; f++) {
      const y = walk ? 40 + f / 6 : 40 + 100;
      pool.update({ x: 0, y: 0, width: 400, height: 160 } as never, [{ kind: 'torch', x: 178, y, held: true }, { kind: 'lamp', x: 60, y: 75 }, { kind: 'lamp', x: 340, y: 80 }] as never, { base: [0.17, 0.2, 0.4], night: 1, clock: (at0 + f) * 16.7, noon: [0.9, 0.9, 0.85], standing: { data, ox: 0, oy: 0 } } as never);
    }
    return Object.entries(pool.counters).filter(([k]) => !k.endsWith('Ms')).map(([k, v]) => [k, (v as number) - was[k]!] as const).filter(([, v]) => v).map((e) => e.join(' ')).join(', ');
  };
  console.log(`COUNTS walk 600: ${run(600, true, 0)}`);
  console.log(`COUNTS rest 300: ${run(300, false, 600)}`);
  expect(pool.counters.fill).toBeGreaterThan(0);
});
