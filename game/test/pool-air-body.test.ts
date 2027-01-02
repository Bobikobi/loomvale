/** A thing that flies to her hand at night is lit as one thing: its whole shape takes the light of the ground under it, laid before her body when it goes behind her and after it when it passes before. */
import { describe, expect, it, vi } from 'vitest';
import { poolGroundTexel } from '../src/light';
import { PaintedPool, type AirBody } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const W = 40;
const H = 60;
const maps = { aw: W, ah: H, nw: W, nh: H, alpha: new Uint8Array(W * H).fill(255), normal: new Uint8ClampedArray(W * H * 4).fill(128) };
const she = { key: 'her', maps, view: { bx: 100, by: 60, bw: W / 4, bh: H / 4, cutX: 0, cutY: 0, cutW: W, cutH: H, flipX: false, footY: 75 }, her: true, at: [105, 75], rest: 'standing' };
const torch = { kind: 'torch', x: 105, y: 75, level: 0 };

/** What the map was given in the last frame, in order: a drawn shape with its tint, or the key of a stamp. */
function rig() {
  let laid: string[] = [];
  const map: Record<string, unknown> = new Proxy({}, {
    get: (_t, k) => (k === 'stamp' ? (key: string) => { laid.push(key.replace(/-?\d+$/, '')); return map; }
      : k === 'draw' ? (o: { tint: number; x: number; y: number }) => { laid.push(`air ${o.tint.toString(16).padStart(6, '0')}`); return map; }
        : () => map),
  });
  const shape = () => {
    const o: Record<string, unknown> = {};
    for (const m of ['setTintMode', 'setTexture', 'setOrigin', 'setFlip', 'setPosition', 'setScale', 'setRotation', 'setAlpha']) o[m] = () => o;
    o.setTint = (t: number) => { o.tint = t; return o; };
    return o;
  };
  const textures = {
    exists: () => false, remove: () => undefined,
    createCanvas: () => ({ setFilter: () => undefined, refresh: () => undefined, getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }) }),
  };
  const make = vi.fn(shape);
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, make: { image: make }, textures } as never, 1);
  Object.assign(pool, { map, images: [map], blends: { gain: 1, max: 2 } });
  return {
    pool, make,
    frame(air?: AirBody[], casters: unknown[] = [she]): string[] {
      laid = [];
      pool.update({ x: 0, y: 0, width: 240, height: 135 } as never, [torch] as never, { base: [0.3, 0.3, 0.4], night: 1, clock: 0, casters, ...(air && { air }) } as never);
      return laid;
    },
  };
}
const thing = (x: number, ground: number, before: boolean): AirBody => {
  const y = ground - 6;
  const image = {
    texture: { key: 'stone' }, frame: { name: '0' }, x, y, originX: 0.5, originY: 0.5,
    scaleX: 0.25, scaleY: 0.25, rotation: 0, alpha: 1, flipX: false, flipY: false, active: true, visible: true,
    getBounds: () => ({ x: x - 2, y: y - 2, width: 4, height: 4 }),
  };
  return { image: image as unknown as AirBody['image'], ground, before };
};
const body = (laid: string[]): number => laid.findIndex((k) => k.startsWith('fx-pool-caster'));
const air = (laid: string[]): number => laid.findIndex((k) => k.startsWith('air'));

describe('a thing on its way to her hand, by night', () => {
  it('is laid before her body when it goes behind her and after it when it passes before her', () => {
    const r = rig();
    const behind = r.frame([thing(112, 74, false)]);
    expect(body(behind)).toBeGreaterThan(-1);
    expect(air(behind)).toBeGreaterThan(-1);
    expect(air(behind)).toBeLessThan(body(behind));
    const before = r.frame([thing(112, 84, true)]);
    expect(air(before)).toBeGreaterThan(body(before));
    // with no body lit by the pool it still has its light
    expect(air(r.frame([thing(111, 74, false)], []))).toBeGreaterThan(-1);
  });

  it('takes one light, the ground\'s under it: full by her, less further off, none out of the torch\'s reach', () => {
    const r = rig();
    const tint = (x: number): number[] => { const hex = r.frame([thing(x, 75, false)]).find((k) => k.startsWith('air'))!.slice(4); return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)); };
    const [near, off, far] = [tint(106), tint(125), tint(230)];
    expect(near[0]).toBeGreaterThan(off[0]!);
    expect(off[0]).toBeGreaterThan(0);
    expect(far).toEqual([0, 0, 0]);
    // the torch's own colour: most in red
    expect(near[0]).toBeGreaterThan(near[2]!);
    expect(poolGroundTexel(0, 0, 100, [0.5, 0.2, 0.1])).toEqual([128, 51, 26]);
    expect(poolGroundTexel(100, 0, 100, [0.5, 0.2, 0.1])).toEqual([0, 0, 0]);
  });

  it('draws nothing and makes nothing while nothing flies, and uses its shape again', () => {
    const r = rig();
    expect(air(r.frame())).toBe(-1);
    expect(r.make).not.toHaveBeenCalled();
    expect(r.frame()).toEqual([]);
    for (const x of [112, 111, 110]) r.frame([thing(x, 74, false)]);
    expect(r.make).toHaveBeenCalledTimes(1);
    // it is there: the map is laid once more without it
    expect(air(r.frame())).toBe(-1);
    expect(r.frame()).toEqual([]);
  });
});
