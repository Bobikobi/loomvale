/**
 * A lit room behind an open door has its own light, so the night pool of a street lamp outside leaves it out (painted-pool.ts PoolRoom): Pell's door stood in a lamp's pool and its
 * room burned to one flat yellow. The real `update` runs here on a recorded map.
 */
import { describe, expect, it, vi } from 'vitest';
import { PAINTED_POOL } from '../src/light';
import { PaintedPool, ROOM_SPILL, roomCeil } from '../src/painted-pool';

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
  // the ceiling's stamps: `cut <colour> <x>,<y>,<w>,<h>`
  map.stamp = (key: string, _f: unknown, x: number, y: number, c: { tint?: number; blendMode?: number; scaleX?: number; scaleY?: number }) => (log.push(key === '__WHITE' && c.blendMode === 3 ? `cut ${c.tint} ${x},${y},${c.scaleX! * 4},${c.scaleY! * 4}` : key), map);
  map.fill = any;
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
  const scene = { renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures };
  const pool = new PaintedPool(scene as never, 1);
  const p = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; up: number };
  p.map = map;
  p.images = [map];
  p.blends = { gain: 1, max: 2, min: 3 };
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

const cuts = (log: string[]) => log.map((l, i) => (l.startsWith('cut ') ? i : -1)).filter((i) => i >= 0);

describe("the room behind an open door in a street lamp's pool", () => {
  it('is held down after its house and before a body in front of it, the whole opening once', () => {
    const r = rig();
    const log = r.draw([room(r.house)]);
    const u = r.p.up;
    const at = cuts(log);
    expect(at.length).toBe(ROOM_SPILL.rows + 1);
    expect(at.at(-1)! - at[0]!).toBe(ROOM_SPILL.rows);
    expect(log.length - 1).toBe(at.at(-1)! + 1);
    const boxes = at.map((i) => log[i]!.split(' ')[2]!.split(',').map(Number));
    for (const b of boxes) expect([b[0], b[2]]).toEqual([72 * 4 * u, 12 * u]);
    const rows = boxes.flatMap((b) => Array.from({ length: Math.round(b[3]! / u) }, (_, k) => Math.round(b[1]! / u) + k)).sort((a, b) => a - b);
    expect(rows).toEqual(Array.from({ length: 24 }, (_, k) => 60 * 4 + k));
    // the wall above the spill takes nothing of the pool
    expect(log[at[0]!]!.startsWith('cut 0 ')).toBe(true);
    // with no door open nothing is held down, and the rest of the drawing is the same
    expect(rig().draw(undefined).length).toBe(log.length - at.length);
  });

  it('is held down before every body when its house is not lit by the pool', () => {
    const r = rig();
    const log = r.draw([room(r.house, 0.5)], false);
    const at = cuts(log);
    expect(at.length).toBeGreaterThan(0);
    expect(at.at(-1)!).toBeLessThan(log.length - 1);
  });

  it('has the pool drawn again when its light changes, and not while it stays', () => {
    const r = rig();
    r.draw([room(r.house)]);
    expect(r.draw([room(r.house)])).toEqual([]);
    expect(r.draw([room(r.house, 0.4)]).length).toBeGreaterThan(0);
    expect(r.draw([]).length).toBeGreaterThan(0);
  });

  it("leaves the light Maru's floor had by the sill, and holds a lamp's back; a dark room holds nothing", () => {
    const lift = (r: number, share = 1) => roomCeil(r, share).map((t) => (1 + t) ** PAINTED_POOL.passes);
    // measured on the built game at 22:00, art rows over the sill, per channel
    for (const [r, had] of [[0, [1.72, 1.49, 1.25]], [4, [1.42, 1.29, 1.08]], [8, [1.24, 1.16, 1.04]]] as const) for (let c = 0; c < 3; c++) expect(lift(r)[c]).toBeGreaterThanOrEqual(had[c]! - 0.01);
    // the lamp's own lift there is over 4
    expect(lift(0)[0]).toBeLessThan(2.8);
    expect(roomCeil(ROOM_SPILL.rows, 1)).toEqual([0, 0, 0]);
    expect(roomCeil(5, 0)).toEqual([1, 1, 1]);
  });
});
