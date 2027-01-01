/**
 * The night pool's map is blackened only where its passes read it (speed, public #1397). What lies outside that box is an earlier drawing's light, so the box must hold every
 * texel of the passes' crop, for any lights and any view. The real `update` runs here on a recorded map.
 */
import { describe, expect, it, vi } from 'vitest';
import { FLAME_LEVELS, PAINTED_LIGHTS, lightNow, paintedPoolTexel, type PaintedLightKind } from '../src/light';
import { boxOfBoth, boxRound, boxWithin, laidHalf, litBox } from '../src/light-box';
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
  it('takes each point at its own reach', () => {
    expect(boxRound([[50, 40], [90, 20]], [10, 2], 200, 100)).toEqual({ x: 40, y: 18, w: 52, h: 32 });
  });
});

describe('the lit part of a picture', () => {
  const stride = 9;
  const px = new Uint32Array(stride * 7).fill(0xff000000);
  it('is the box of its texels that are not black, read in its own corner only', () => {
    expect(litBox(px, stride, 8, 6)).toBeUndefined();
    px[2 * stride + 3] = 0xff000001;
    px[4 * stride + 5] = 0xff010000;
    px[6 * stride + 8] = 0xffffffff;
    expect(litBox(px, stride, 8, 6)).toEqual({ x: 3, y: 2, w: 3, h: 3 });
    expect(litBox(px, stride, 9, 7)).toEqual({ x: 3, y: 2, w: 6, h: 5 });
  });
  it('is cut to a box and joined with one', () => {
    expect(boxWithin({ x: -4, y: 2, w: 10, h: 10 }, { x: 0, y: 0, w: 20, h: 6 })).toEqual({ x: 0, y: 2, w: 6, h: 4 });
    expect(boxWithin({ x: 30, y: 2, w: 10, h: 10 }, { x: 0, y: 0, w: 20, h: 6 })).toBeUndefined();
    expect(boxOfBoth(undefined, { x: 1, y: 2, w: 3, h: 4 })).toEqual({ x: 1, y: 2, w: 3, h: 4 });
    expect(boxOfBoth({ x: 5, y: 0, w: 5, h: 3 }, { x: 1, y: 2, w: 3, h: 4 })).toEqual({ x: 1, y: 0, w: 9, h: 6 });
  });
});

const KINDS = Object.keys(PAINTED_LIGHTS) as PaintedLightKind[];
const LEVELS = Array.from({ length: 2 * FLAME_LEVELS + 1 }, (_, i) => i - FLAME_LEVELS);

describe('the part of a light\'s box that is laid', () => {
  it('holds every texel its pool lights, for every kind at every step of its flame and lean', () => {
    const size = 2 * Math.max(...KINDS.map((k) => lightNow(PAINTED_LIGHTS[k], FLAME_LEVELS).radius)) + 40;
    const c = size / 2;
    for (const kind of KINDS) {
      for (const R of new Set(LEVELS.map((q) => lightNow(PAINTED_LIGHTS[kind], q).radius))) {
        for (const lean of [-6, 0, 6]) {
          const half = laidHalf(R, lean, size);
          // the light's widest row and column: the texel past the last lit one is read by the smooth read, so one dark texel stays on each side
          for (let i = 0; i < size; i++) {
            const inside = i > c - half && i < c + half - 1;
            if (!inside) expect(paintedPoolTexel(i - lean, c, c, R) + paintedPoolTexel(c, i, c, R), `${kind} ${R} ${lean} ${i}`).toBe(0);
          }
        }
      }
    }
  });
  it('is never more than the box has', () => {
    expect(laidHalf(300, 0, 304)).toBe(152);
    expect(laidHalf(149, 3, 304)).toBe(152);
  });
});

type Rect = [number, number, number, number];
function pool(whole: boolean) {
  const fills: (Rect | undefined)[] = [];
  const crops: Rect[] = [];
  const frames = new Map<string, Rect>();
  const stamped: (Rect | undefined)[] = [];
  const map = { resize: () => map, saveTexture: () => map, stamp: (_key: string, frame: string) => { stamped.push(frames.get(frame)); return map; }, render: () => map, fill: (_c: number, _a: number, ...r: number[]) => { fills.push(r.length ? (r as Rect) : undefined); return map; } };
  const img = { setVisible: () => img, setTexture: () => img, setScale: () => img, setPosition: () => img, setCrop: (...r: number[]) => { crops.push(r as Rect); return img; } };
  const scene = { renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => img }, textures: { exists: () => false } };
  Object.assign(map, { setOrigin: () => map, setVisible: () => map });
  Object.assign(img, { setOrigin: () => img, setDepth: () => img, setBlendMode: () => img });
  const p = new PaintedPool(scene as never, 1) as unknown as { map: unknown; images: unknown[]; blends: unknown; wholeMap: boolean; boxFor(k: number): unknown; fill(): void; update(v: unknown, l: unknown, w: unknown): void; w: number; h: number; up: number };
  p.map = map;
  p.blends = { gain: 1, max: 2 };
  p.images = [img];
  p.wholeMap = whole;
  const box = { key: 'b', tex: { has: (f: string) => frames.has(f), add: (f: string, _s: number, ...r: number[]) => void frames.set(f, r as Rect) } };
  p.boxFor = () => box;
  p.fill = () => undefined;
  (p as unknown as { boxes: unknown[] }).boxes = Array.from({ length: 12 }, () => box);
  return { p, fills, crops, stamped: () => stamped.splice(0) };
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

describe('a light\'s box on the map', () => {
  // the boxes share one side, the farthest light's: a torch that reaches farther makes it larger, and must not make the others' laid boxes larger with it
  it('is laid by its own radius for a lamp, a window and the elf, however far the torch reaches', () => {
    for (const kind of ['lamp', 'window', 'elf'] as const) {
      const R = lightNow(PAINTED_LIGHTS[kind], 0).radius;
      for (const wider of [0, 200]) {
        const n = pool(false);
        const size = (n.p as unknown as { size: number }).size + wider;
        Object.assign(n.p, { size });
        n.p.update(view(0, 0), [{ kind, x: 120, y: 68 }], world);
        expect(n.stamped(), `${kind} at ${size}`).toEqual([[size / 2 - R - 2, size / 2 - R - 2, 2 * R + 4, 2 * R + 4]]);
        const [, , cw, ch] = n.crops.at(-1)!;
        expect([cw, ch], `${kind}'s crop at ${size}`).toEqual([(2 * R + 4) * n.p.up, (2 * R + 4) * n.p.up]);
      }
    }
  });
  it('is laid whole under the lever', () => {
    const w = pool(true);
    w.p.update(view(0, 0), [{ kind: 'window', x: 120, y: 68 }], world);
    expect(w.stamped()).toEqual([undefined]);
    expect(w.crops.at(-1)![2]).toBe(((w.p as unknown as { size: number }).size + 2) * w.p.up);
  });
  it('leaves the crop wide enough for the light a tall body holds past it, and no wider than the largest box', () => {
    const n = pool(false);
    n.p.update(view(0, 0), [{ kind: 'lamp', x: 120, y: 68 }], world);
    const { size } = n.p as unknown as { size: number };
    const R = lightNow(PAINTED_LIGHTS.lamp, 0).radius;
    const [w, h] = [40, 400];
    const body = (from: number) => {
      const u32 = new Uint32Array(w * h).fill(0xff000000);
      for (let y = from; y < h; y++) u32[y * w + 7] = 0xff102030;
      return { u32, w, h, raster: { x: 300, y: 600, w, h } };
    };
    const crop = (...bodies: unknown[]) => (n.p as unknown as { cropOf(...a: unknown[]): { x: number; y: number; w: number; h: number } }).cropOf([[310, 900]], [R + 2], bodies, 0, 0);
    Object.assign(n.p, { w: 2000, h: 2000 });
    const own = { x: 310 - R - 2, y: 900 - R - 2, w: 2 * R + 4, h: 2 * R + 4 };
    expect(crop()).toEqual(own);
    // black where it sticks out: it asks nothing
    expect(crop(body(200))).toEqual(own);
    // lit from 20 art px over the lamp's own box: the crop begins an art px over that
    const top = own.y - 20;
    expect(crop(body(top - 600))).toEqual({ ...own, y: top - 1, h: own.y + own.h - top + 1 });
    // lit to its top: as far as the crop ever went
    expect(crop(body(0)).y).toBe(900 - size / 2 - 1);
  });
});
