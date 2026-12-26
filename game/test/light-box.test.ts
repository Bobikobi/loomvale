/**
 * The night pool's map is blackened only where its passes read it (speed, public #1397). What lies outside that box is an earlier drawing's light, so the box must hold every
 * texel of the passes' crop, for any lights and any view. The real `update` runs here on a recorded map.
 */
import { describe, expect, it, vi } from 'vitest';
import { boxRound } from '../src/light-box';
import { PaintedPool } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

describe('boxRound', () => {
  it('holds every point and its reach, cut to the picture', () => {
    expect(boxRound([[50, 40], [90, 20]], 10, 200, 100)).toEqual({ x: 40, y: 10, w: 60, h: 40 });
    expect(boxRound([[5, 95]], 10, 200, 100)).toEqual({ x: 0, y: 85, w: 15, h: 15 });
  });
  it('is undefined when nothing of it lies in the picture', () => {
    expect(boxRound([], 10, 200, 100)).toBeUndefined();
    expect(boxRound([[-10, 50]], 10, 200, 100)).toBeUndefined();
    expect(boxRound([[50, 111]], 10, 200, 100)).toBeUndefined();
  });
});

type Rect = [number, number, number, number];
function pool(whole: boolean) {
  const fills: (Rect | undefined)[] = [];
  const crops: Rect[] = [];
  const map = { resize: () => map, saveTexture: () => map, stamp: () => map, render: () => map, fill: (_c: number, _a: number, ...r: number[]) => { fills.push(r.length ? (r as Rect) : undefined); return map; } };
  const img = { setVisible: () => img, setTexture: () => img, setScale: () => img, setPosition: () => img, setCrop: (...r: number[]) => { crops.push(r as Rect); return img; } };
  const scene = { renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => img }, textures: { exists: () => false } };
  Object.assign(map, { setOrigin: () => map, setVisible: () => map });
  Object.assign(img, { setOrigin: () => img, setDepth: () => img, setBlendMode: () => img });
  const p = new PaintedPool(scene as never, 1) as unknown as { map: unknown; images: unknown[]; blends: unknown; wholeMap: boolean; boxFor(k: number): unknown; fill(): void; update(v: unknown, l: unknown, w: unknown): void; w: number; h: number; up: number };
  p.map = map;
  p.blends = { gain: 1, max: 2 };
  p.images = [img];
  p.wholeMap = whole;
  p.boxFor = () => ({ key: 'b', tex: { has: () => true } });
  p.fill = () => undefined;
  (p as unknown as { boxes: unknown[] }).boxes = Array.from({ length: 12 }, () => ({ key: 'b', tex: { has: () => true } }));
  return { p, fills, crops };
}
const world = { base: [0.1, 0.1, 0.2], night: 1, clock: 0 };
const view = (x: number, y: number) => ({ x, y, width: 240, height: 135 });

describe('the black under the night pool', () => {
  it('holds every texel its passes read, over many views and lights, and is whole again under the lever', () => {
    const n = pool(false);
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    let cut = 0;
    for (let i = 0; i < 400; i++) {
      const x = rnd() * 500;
      const y = rnd() * 500;
      const lights = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => ({ kind: 'lamp', x: x - 60 + rnd() * 360, y: y - 60 + rnd() * 255 }));
      n.p.update(view(x, y), lights, world);
      const [cx, cy, cw, ch] = n.crops.at(-1)!;
      const W = n.p.w * n.p.up;
      const H = n.p.h * n.p.up;
      const [fx, fy, fw, fh] = n.fills.at(-1) ?? [0, 0, W, H];
      if (n.fills.at(-1)) cut++;
      // the crop as the engine clamps it to the picture (Frame.setCropUVs)
      const x1 = Math.min(W, cx + cw);
      const y1 = Math.min(H, cy + ch);
      expect([fx, fy, fw, fh, n.p.up].every(Number.isInteger)).toBe(true);
      if (x1 > cx && y1 > cy) {
        expect(fx).toBeLessThanOrEqual(cx);
        expect(fy).toBeLessThanOrEqual(cy);
        expect(fx + fw).toBeGreaterThanOrEqual(x1);
        expect(fy + fh).toBeGreaterThanOrEqual(y1);
      }
    }
    expect(n.fills).toHaveLength(400);
    expect(cut).toBeGreaterThan(300);
    const w = pool(true);
    w.p.update(view(0, 0), [{ kind: 'lamp', x: 100, y: 60 }], world);
    expect(w.fills).toEqual([undefined]);
  });
});
