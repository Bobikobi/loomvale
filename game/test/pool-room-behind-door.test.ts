/**
 * A lit room behind an open door has its own light, so the night pool of a street lamp outside leaves it out (painted-pool.ts PoolRoom): Pell's door stood in a lamp's pool and its
 * room burned to one flat yellow. The real `update` runs here on a recorded map.
 */
import { describe, expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const W = 40;
const H = 60;
const maps = { aw: W, ah: H, nw: W, nh: H, alpha: new Uint8Array(W * H).fill(255), normal: new Uint8ClampedArray(W * H * 4).fill(128) };
const viewAt = (x: number, y: number) => ({ bx: x, by: y, bw: W / 4, bh: H / 4, cutX: 0, cutY: 0, cutW: W, cutH: H, flipX: false, footY: y + H / 4 });

function rig() {
  let log: string[] = [];
  const any = () => map;
  const map: Record<string, unknown> = {};
  for (const k of ['resize', 'saveTexture', 'setOrigin', 'setVisible', 'setTexture', 'setScale', 'setPosition', 'setCrop', 'setDepth', 'setBlendMode', 'render']) map[k] = any;
  // the cut is the one stamp that says its own black: a fill would take the blend of the stamp before it
  map.stamp = (key: string, _f: unknown, x: number, y: number, c: { tint?: number; alpha?: number; scaleX?: number; scaleY?: number }) => (log.push(key === '__WHITE' && c.tint === 0 && 'blendMode' in c ? `cut ${c.alpha} ${x},${y},${c.scaleX! * 4},${c.scaleY! * 4}` : key), map);
  map.fill = any;
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: () => ({
      setFilter: () => undefined,
      refresh: () => undefined,
      getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }),
    }),
  };
  const scene = { renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures };
  const pool = new PaintedPool(scene as never, 1);
  const p = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; up: number };
  p.map = map;
  p.images = [map];
  p.blends = { gain: 1, max: 2 };
  const house = {};
  const body = (key: string, x: number, y: number, by: object) => ({ key, maps, view: viewAt(x, y), by });
  return {
    p,
    house,
    draw(rooms: readonly unknown[] | undefined, withHouse = true): string[] {
      log = [];
      const casters = [...(withHouse ? [body('house', 70, 55, house)] : []), body('walker', 74, 60, {})];
      pool.update({ x: 0, y: 0, width: 240, height: 135 } as never, [{ kind: 'lamp', x: 80, y: 78, share: 1 }] as never, { base: [0.1, 0.1, 0.2], night: 1, clock: 0, casters, rooms } as never);
      return log;
    },
  };
}
const room = (of: object, share = 1) => ({ x: 72, y: 60, w: 3, h: 6, share, of });

describe("the room behind an open door in a street lamp's pool", () => {
  it('is cut out of the pool after its house and before a body in front of it', () => {
    const r = rig();
    const log = r.draw([room(r.house)]);
    const u = r.p.up;
    const at = log.indexOf(`cut 1 ${72 * 4 * u},${60 * 4 * u},${12 * u},${24 * u}`);
    expect(at).toBeGreaterThan(0);
    expect(log.length - 1).toBe(at + 1);
    // with no door open nothing is cut, and the rest of the drawing is the same
    const bare = rig().draw(undefined);
    expect(bare.length).toBe(log.length - 1);
  });

  it('is cut before every body when its house is not lit by the pool', () => {
    const r = rig();
    const log = r.draw([room(r.house, 0.5)], false);
    const at = log.findIndex((l) => l.startsWith('cut 0.5 '));
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(log.length - 1);
  });

  it('has the pool drawn again when its light changes, and not while it stays', () => {
    const r = rig();
    r.draw([room(r.house)]);
    expect(r.draw([room(r.house)])).toEqual([]);
    expect(r.draw([room(r.house, 0.4)]).length).toBeGreaterThan(0);
    expect(r.draw([]).length).toBeGreaterThan(0);
  });
});
