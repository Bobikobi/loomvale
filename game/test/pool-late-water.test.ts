/**
 * The land's still water may be read after its standing field is made and after a lamp beside it was lit. The field then takes the water in one step (painted.ts standingSlices), and each box
 * that lies over it is filled once more, one a frame (painted-pool.ts soak): a steady lamp by the lake kept the ground's colours on the water else.
 */
import { describe, expect, it, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { PaintedPool } from '../src/painted-pool';
import { type Standing, WATER } from '../src/standing';
import { reachOf } from '../src/water-rects';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

/** The land, art px: a lake over its left half, a stone standing in it, dry ground on the right. */
const [W, H] = [1600, 640];
const land = (water: boolean): Standing => {
  const st: Standing = { w: W, h: H, mask: new Uint8Array(W * H), nx: new Int8Array(W * H), ny: new Int8Array(W * H), water };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const stone = x >= 200 && x < 230 && y >= 300 && y < 340;
    st.mask[y * W + x] = stone ? 1 : water && x < 700 ? WATER : 0;
  }
  return st;
};
/** Two lamps by the lake and one far from it, world px (4 art px each). */
const LAMPS = [{ kind: 'lamp', x: 60, y: 75 }, { kind: 'lamp', x: 150, y: 90 }, { kind: 'lamp', x: 340, y: 80 }];

/** A pool on a stand-in engine, its boxes filled by the processor. */
function rig() {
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
  const inside = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; boxes: { u32: Uint32Array }[] };
  inside.map = map;
  inside.images = [map];
  inside.blends = { gain: 1, max: 2 };
  /** one frame over `st`: how many boxes it filled */
  const draw = (st: Standing): number => {
    const was = pool.counters.fill;
    pool.update({ x: 0, y: 0, width: 400, height: 160 } as never, LAMPS as never, { base: [0.17, 0.2, 0.4], night: 1, clock: 0, noon: [0.9, 0.9, 0.85], standing: { data: st, ox: 0, oy: 0 } } as never);
    return pool.counters.fill - was;
  };
  return { draw, texels: () => LAMPS.map((_, k) => inside.boxes[k]!.u32.slice()) };
}
const same = (a: Uint32Array, b: Uint32Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

describe('still water read after the lamps beside it were lit', () => {
  it('fills each box over the water once more, one a frame, and no other; then it is the box of a lamp lit after it', () => {
    const late = rig();
    const [dry, wet] = [land(false), land(true)];
    expect([late.draw(dry), late.draw(dry)]).toEqual([3, 0]);
    const before = late.texels();
    expect([1, 2, 3, 4].map(() => late.draw(wet))).toEqual([1, 1, 0, 0]);
    const after = late.texels();
    const fresh = rig();
    expect(fresh.draw(wet)).toBe(3);
    fresh.texels().forEach((t, k) => expect(same(after[k]!, t), `lamp ${k}`).toBe(true));
    // the water did change the two by the lake, and not the third
    expect(before.map((t, k) => same(t, after[k]!))).toEqual([false, false, true]);
    // the next field of the land, made with its water, asks for nothing
    expect(late.draw(land(true))).toBe(0);
  });

  it('is written into the field that serves in one step, as a new field; a piece keeps its place', () => {
    const data = land(false);
    const [gw, gh] = [W / 4, H / 4];
    const alpha = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) alpha.fill(255, y * gw, y * gw + 175);
    const had = { data, ox: 0, oy: 0 };
    const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
      scene: { width: W, height: H, objects: [] }, standingFull: false, fallBoxes: [], standingDirty: [], standingMask: new Uint8Array(W * H), standingField: had,
      waterReach: { ...reachOf({ width: W, height: H }, alpha, gw, gh, 4), offset: [0, 0] },
    }) as unknown as { standingField: typeof had; standingSlices(): Generator<void, void, void> };
    expect(mount.standingSlices().next().done).toBe(true);
    expect(mount.standingField).not.toBe(had);
    expect(mount.standingField.data).not.toBe(data);
    expect(mount.standingField.data.water).toBe(true);
    const mask = mount.standingField.data.mask;
    expect([mask[320 * W + 210], mask[320 * W + 100], mask[320 * W + 900]]).toEqual([1, WATER, 0]);
    // and once only: the next pass with nothing new leaves the field as it is
    const now = mount.standingField;
    expect(mount.standingSlices().next().done).toBe(true);
    expect(mount.standingField).toBe(now);
  });
});
