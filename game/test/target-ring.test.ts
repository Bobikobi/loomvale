import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ BlendModes: { ADD: 1 }, Textures: { FilterMode: { LINEAR: 0 } } }));
const { RING, STILL_LIGHT, TargetRings, coveredPart, lattice, liftAt, lightAt, lots, movingLots, plantOf, ringDepth, strengths } = await import('../src/target-ring.js');
const { crossesMark } = await import('../src/painted-blades-core.js');
const { SQUASH } = await import('../src/ring.js');

describe('the mark on the ground', () => {
  it('ties the two rings with straight lines that close on themselves', () => {
    const lines = lattice();
    expect(lines).toHaveLength(2 * RING.corners);
    const radius = ([x, y]: readonly [number, number]) => Math.hypot(x, y);
    for (const [i, [from, to]] of lines.entries()) {
      // every line runs from one ring to the other
      expect(Math.min(radius(from), radius(to))).toBeCloseTo(RING.inner);
      expect(Math.max(radius(from), radius(to))).toBeCloseTo(0.93);
      const next = lines[(i + 1) % lines.length]!;
      expect(next[0][0]).toBeCloseTo(to[0]);
      expect(next[0][1]).toBeCloseTo(to[1]);
    }
  });

  it('lies at its north edge, so what stands further south covers it', () => {
    expect(ringDepth(100, RING.wide)).toBeLessThan(100);
    expect(ringDepth(100, RING.creature)).toBeLessThan(ringDepth(100, RING.wide));
  });

  it('is as flat as every ground circle: ring.ts SQUASH, never a number of its own (the camera is 30 degrees)', () => {
    for (const wide of [RING.wide, RING.creature]) expect(ringDepth(100, wide)).toBe(100 - (wide * SQUASH) / 2);
    for (const file of ['target-ring', 'painted-blades']) expect(readFileSync(new URL(`../src/${file}.ts`, import.meta.url), 'utf8')).not.toContain('GROUND_SQUASH');
  });

  it('is drawn as picked at night and stronger by day, the line and the light in it', () => {
    expect([liftAt(1), liftAt(0.5), liftAt(0)]).toEqual([0, 0.5, 1]);
    const night = strengths(0);
    expect(night.cut).toEqual({ width: 1.2, alpha: 0.95 });
    expect(night.glow).toEqual({ width: 1.2, alpha: 0.6 });
    expect(night.cutColour).toBe('rgba(214,180,112,0.9)');
    expect(night.rest).toBe(RING.rest);
    const day = strengths(1);
    for (const part of ['groove', 'cut', 'cutFine', 'glow', 'glowFine'] as const) expect(day[part].width).toBeGreaterThan(night[part].width);
    expect(day.rest).toBeGreaterThan(night.rest);
  });

  it('moves its light unevenly, never faster than the picked ring nor brighter', () => {
    const turnsPerSecond: number[] = [];
    for (let ms = 0; ms < 60_000; ms += 50) {
      const now = lightAt(ms, 1);
      for (const part of [now.glint, now.glow, now.line]) {
        expect(part).toBeGreaterThan(0);
        expect(part).toBeLessThanOrEqual(1);
      }
      const gone = (lightAt(ms + 50, 1).turn - now.turn + 1) % 1;
      // forward only, and never more than the old even speed
      expect(gone).toBeGreaterThan(0);
      expect(gone).toBeLessThanOrEqual(50 / RING.turnMs + 1e-9);
      turnsPerSecond.push(gone * 20);
    }
    expect(Math.max(...turnsPerSecond)).toBeGreaterThan(3 * Math.min(...turnsPerSecond));
    // the same moment gives the same light, and two rings are not in step
    expect(lightAt(1234, 1)).toEqual(lightAt(1234, 1));
    expect(lightAt(1234, 2).turn).not.toBeCloseTo(lightAt(1234, 1).turn);
    expect(STILL_LIGHT).toEqual({ turn: 0.25, glint: 1, glow: 1, line: 1 });
  });

  it('is what both scenes draw, in the place of the arrow', () => {
    for (const scene of ['world', 'room']) {
      const source = readFileSync(new URL(`../src/scenes/${scene}.ts`, import.meta.url), 'utf8');
      expect(source).toContain('new TargetRings(this)');
      expect(source).not.toContain('fx-arrow');
    }
  });
});

describe('the ring among plants (the owner, 08.12)', () => {
  it('shows through only where a cover lies over its picture', () => {
    const at = { x: 100, y: 100 };
    const size = { width: 80, height: 50 };
    expect(coveredPart(at, size, 4, { x: 90, y: 90, width: 10, height: 20 })).toEqual({ x: 0, y: 0, width: 40, height: 50 });
    expect(coveredPart(at, size, 4, { x: 120, y: 100, width: 10, height: 10 })).toBeUndefined();
  });

  it('draws the line once for each depth of plant over it, and for no plant under it', () => {
    const at = (depth: number) => ({ x: 0, y: 0, width: 1, height: 1, depth });
    expect(lots([at(90), at(110), at(101), at(110)], 100)).toEqual([[at(110), at(110)], [at(101)]]);
  });

  it('while the ring moves takes two boxes at the most: the nearest plants, and all the rest at the next depth', () => {
    const at = { x: 0, y: 0 };
    const size = { width: 100, height: 100 };
    const box = (x: number, depth: number) => ({ x, y: 0, width: 5, height: 5, depth });
    expect(movingLots(at, size, 1, [box(-20, 110), box(0, 120), box(10, 105), box(-40, 90)], 100)).toEqual([
      { depth: 120, box: { x: 50, y: 50, width: 5, height: 5 } },
      { depth: 110, box: { x: 30, y: 50, width: 35, height: 5 } },
    ]);
    expect(movingLots(at, size, 1, [box(0, 90)], 100)).toEqual([]);
  });

  it('lets grass lie under it: a blade that meets the ring, not one beside it or wholly above it', () => {
    const ring = { ax: 100, ay: 100, hw: 30, hh: 16.5 };
    const blade = (ax: number, ay: number) => ({ ax, ay, bw: 8, gh: 16 });
    expect(crossesMark(ring, blade(100, 110))).toBe(true);
    expect(crossesMark(ring, blade(135, 100))).toBe(true);
    expect(crossesMark(ring, blade(150, 100))).toBe(false);
    expect(crossesMark(ring, blade(100, 80))).toBe(false);
    expect(crossesMark(ring, blade(100, 140))).toBe(false);
  });
});

/** A scene that takes every call and draws nothing: enough to run the rings' own bookkeeping. `calls` counts what the textures are asked for. */
function bareScene(plants: object[], calls: Record<string, number> = {}) {
  const nothing: unknown = new Proxy(() => nothing, { get: () => nothing });
  const kept = new Map<string, object>();
  const image = () => {
    const self: object = new Proxy({ width: 200, height: 100 } as Record<string | symbol, unknown>, { get: (t, k) => t[k] ?? (() => self) });
    return self;
  };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) });
  return {
    add: { image },
    textures: {
      exists: (key: string) => kept.has(key),
      get: (key: string) => kept.get(key),
      remove: (key: string) => (kept.delete(key), void (calls.removed = (calls.removed ?? 0) + 1)),
      createCanvas: (key: string) => {
        calls.made = (calls.made ?? 0) + 1;
        const texture = { getContext: () => nothing, setFilter: () => {}, refresh: () => void (calls.uploads = (calls.uploads ?? 0) + 1) };
        kept.set(key, texture);
        return texture;
      },
    },
    children: { list: plants },
    cameras: { main: { zoom: 12 } },
    scene: { key: 'world' },
  };
}

describe('the rings on a scene', () => {
  const spot = [{ x: 0, y: 100, wide: RING.wide }];

  it('draws no ring while no fight runs: the mark is the fight buff’s (the owner, 12.12)', () => {
    const scene = bareScene([]);
    const image = vi.fn(scene.add.image);
    const rings = new TargetRings({ ...scene, add: { image } } as never);
    rings.show(spot, 0, false);
    expect(rings.lying).toEqual([]);
    expect(image).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('draws them while a fight runs, and takes them away when it ends', () => {
    const rings = new TargetRings(bareScene([]) as never);
    rings.fight = true;
    rings.show(spot, 0, false);
    expect(rings.lying).toHaveLength(1);
    rings.fight = false;
    rings.show(spot, 100, false);
    expect(rings.lying).toEqual([]);
    vi.unstubAllGlobals();
  });

  const frame = { name: '0', source: { image: {} }, cutX: 0, cutY: 0, cutWidth: 8, cutHeight: 8 };
  const reedAt = (x: number) => ({ texture: { key: 'props/reeds' }, frame, flipX: false, visible: true, alpha: 1, x, y: 106, originX: 0.5, originY: 1, displayWidth: 8, displayHeight: 16, depth: 120, getBounds: vi.fn(() => ({ x: x - 4, y: 90, width: 8, height: 16 })) });

  it('draws nothing anew while it moves past a tall plant: the whole line cropped, and the exact cut once it has stood', () => {
    const calls: Record<string, number> = {};
    const reed = reedAt(0);
    const rings = new TargetRings(bareScene([reed], calls) as never);
    rings.fight = true;
    rings.show([{ x: 0, y: 100, wide: RING.wide }], 0, false);
    const made = { made: calls.made, uploads: calls.uploads };
    for (let now = 16; now < 16 * 20; now += 16) rings.show([{ x: now / 200, y: 100, wide: RING.wide }], now, false);
    expect({ made: calls.made, uploads: calls.uploads }).toEqual(made);
    expect(reed.getBounds).toHaveBeenCalledTimes(1);
    rings.show([{ x: 1.52, y: 100, wide: RING.wide }], 1000, false);
    expect(calls.uploads).toBe(made.uploads! + 1);
    vi.unstubAllGlobals();
  });

  it('reads the plants anew only when the ring has gone far, and leaves out the far ones before their bounds', () => {
    const near = reedAt(0);
    const far = reedAt(1000);
    const rings = new TargetRings(bareScene([near, far]) as never);
    rings.fight = true;
    rings.show([{ x: 0, y: 100, wide: RING.wide }], 0, false);
    rings.show([{ x: RING.scanAway - 1, y: 100, wide: RING.wide }], 5000, false);
    expect(near.getBounds).toHaveBeenCalledTimes(1);
    rings.show([{ x: RING.scanAway, y: 100, wide: RING.wide }], 5016, false);
    expect(near.getBounds).toHaveBeenCalledTimes(2);
    expect(far.getBounds).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('keeps no picture of a size or a lift it no longer draws, and makes its first pictures ahead', () => {
    const calls: Record<string, number> = {};
    const rings = new TargetRings(bareScene([], calls) as never);
    // the first frame at a zoom makes nothing: the zoom may be gliding
    rings.prepare(RING.creature, 0);
    expect(calls.made).toBeUndefined();
    rings.prepare(RING.creature, 0);
    const made = calls.made;
    rings.fight = true;
    rings.show([{ x: 0, y: 100, wide: RING.creature }], 0, false, 0);
    expect(calls.made).toBe(made);
    rings.show([{ x: 0, y: 100, wide: RING.creature }], 16, false, 1);
    expect(calls.removed).toBe(3);
    vi.unstubAllGlobals();
  });

  it('reads again a plant that changed its picture: a felled tree covers no more', () => {
    const tree = reedAt(0);
    const rings = new TargetRings(bareScene([tree]) as never);
    rings.fight = true;
    rings.show([{ x: 0, y: 100, wide: RING.wide }], 0, false);
    tree.texture = { key: 'props/stump' };
    rings.show([{ x: 1, y: 100, wide: RING.wide }], 16, false);
    rings.show([{ x: 2, y: 100, wide: RING.wide }], 32, false);
    expect(tree.getBounds).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('asks no size of a hidden picture, which may hold a texture that was taken away', () => {
    const gone = {
      visible: false,
      alpha: 1,
      frame: { source: null },
      get displayWidth(): number {
        throw new TypeError("Cannot read properties of null (reading 'sourceSize')");
      },
    };
    const unseen = Object.create(gone) as { visible: boolean };
    unseen.visible = true;
    const rings = new TargetRings(bareScene([gone, unseen]) as never);
    rings.fight = true;
    expect(() => rings.show([{ x: 0, y: 100, wide: RING.wide }], 0, false)).not.toThrow();
    vi.unstubAllGlobals();
  });

  it('keeps its pictures while the zoom glides, and makes them once it rests', () => {
    const calls: Record<string, number> = {};
    const scene = bareScene([], calls);
    const rings = new TargetRings(scene as never);
    rings.fight = true;
    const at = [{ x: 0, y: 100, wide: RING.creature }];
    rings.show(at, 0, false);
    const made = calls.made!;
    for (const [frame, zoom] of [13, 14, 15].entries()) {
      scene.cameras.main.zoom = zoom;
      rings.show(at, 16 * (frame + 1), false);
    }
    expect(calls.made).toBe(made);
    rings.show(at, 64, false);
    expect(calls.made).toBeGreaterThan(made);
    vi.unstubAllGlobals();
  });

  it('takes away a ring with a faint line over a tall plant', () => {
    const reed = reedAt(0);
    const rings = new TargetRings(bareScene([reed]) as never);
    rings.fight = true;
    rings.show([{ x: 0, y: 100, wide: RING.wide }], 0, false);
    expect(() => rings.show([], 600, false)).not.toThrow();
    expect(() => rings.hide()).not.toThrow();
    vi.unstubAllGlobals();
  });
});

describe('a painted piece drawn row by row', () => {
  const object = (depth: number, data: Record<string, unknown>) => ({
    texture: { key: 'painted:objects@0,0' },
    visible: true,
    alpha: 1,
    displayHeight: 30,
    depth,
    data: { get: (k: string) => data[k] },
    getBounds: () => ({ x: 0, y: 0, width: 40, height: 30 }),
  }) as unknown as Parameters<typeof plantOf>[0];

  it('covers the ring once, by its own sprite at its foot: its rows are no covers', () => {
    expect(plantOf(object(280, { rectOf: {} }))).toBeUndefined();
    expect(plantOf(object(3.6, { footDepth: 285 }))?.depth).toBe(285);
    expect(plantOf(object(285, {}))?.depth).toBe(285);
  });
});
