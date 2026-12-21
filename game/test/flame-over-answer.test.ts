import { describe, expect, it, vi } from 'vitest';
import { FlameOver } from '../src/flame-over';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});

// The night copy of the camp fire's loop is cut by the covers once and kept (flame-over.ts). A fire's answer (a flare, a lean, a breath) is a scale and a
// turn about the foot: it must reach the drawn copy and cost no new cut and no new upload.
const ART = 4;
if (typeof ImageData === 'undefined') (globalThis as { ImageData?: unknown }).ImageData = class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} };

function rig() {
  const put = vi.fn();
  const drawn = vi.fn();
  const ctx = { imageSmoothingEnabled: false, clearRect: vi.fn(), drawImage: drawn, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }), putImageData: put };
  const canvas = { width: 0, height: 0, getContext: () => ctx, setFilter: vi.fn(), refresh: vi.fn() };
  const textures = {
    exists: () => false,
    remove: vi.fn(),
    createCanvas: (_key: string, w: number, h: number) => Object.assign(canvas, { width: w, height: h }),
  };
  const img = {
    originX: 0, originY: 0, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, visible: false,
    setOrigin(x: number, y: number) { this.originX = x; this.originY = y; return this; },
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setScale(x: number, y: number) { this.scaleX = x; this.scaleY = y; return this; },
    setRotation(r: number) { this.rotation = r; return this; },
    setDepth() { return this; },
    setVisible(v: boolean) { this.visible = v; return this; },
    setTexture() { return this; },
  };
  const scene = { textures, add: { image: () => img } };
  return { over: new FlameOver(scene as never, 'flame-over-test', 1), put, img };
}

/** A loop sprite 10 x 14 world px at its frame, origin on the foot (0.5, 0.9), answered by scale (sx, sy) and a turn. */
function loop(sx: number, sy: number, rotation = 0) {
  return { x: 100, y: 50, originX: 0.5, originY: 0.9, displayWidth: 10 * sx, displayHeight: 14 * sy, rotation, frame: { name: '3', source: { image: {} }, cutX: 0, cutY: 0, cutWidth: 40, cutHeight: 56 } };
}

describe('the night copy of a fire answers by transform, not by a new cut', () => {
  it('draws the unanswered frame as before when there is no answer', () => {
    const { over, put, img } = rig();
    over.show(loop(1, 1) as never, [], ART);
    expect(put).toHaveBeenCalledTimes(1);
    expect([img.scaleX, img.scaleY, img.rotation]).toEqual([1 / ART, 1 / ART, 0]);
    // the foot (origin) stands where the sprite's does
    expect([img.originX, img.originY]).toEqual([0.5, 0.9]);
    // the cut sits on the art grid as it always did: the foot is within one art px of the sprite's
    expect(Math.abs(img.x - 100)).toBeLessThanOrEqual(1 / ART);
    expect(Math.abs(img.y - 50)).toBeLessThanOrEqual(1 / ART);
  });

  it('a flare, a lean and a breath change the drawn scale and turn and cut and upload nothing again', () => {
    const { over, put, img } = rig();
    over.show(loop(1, 1) as never, [], ART);
    over.show(loop(1.25, 1.6, 0.3) as never, [], ART, 1.25, 1.6);
    over.show(loop(0.88, 0.62, -0.3) as never, [], ART, 0.88, 0.62);
    expect(put).toHaveBeenCalledTimes(1);
    expect(img.scaleX).toBeCloseTo(0.88 / ART, 10);
    expect(img.scaleY).toBeCloseTo(0.62 / ART, 10);
    expect(img.rotation).toBe(-0.3);
    expect(img.visible).toBe(true);
  });

  it('a changed cover list still cuts again', () => {
    const { over, put } = rig();
    over.show(loop(1, 1) as never, [], ART);
    over.show(loop(1.2, 1.2) as never, [{ key: 'a-bush#1', view: { bx: 0, by: 0, bw: 1, bh: 1, cutX: 0, cutY: 0, cutW: 1, cutH: 1, flipX: false }, alpha: new Uint8Array(1), aw: 1, ah: 1 }] as never, ART, 1.2, 1.2);
    expect(put).toHaveBeenCalledTimes(2);
  });
});
