/**
 * A light's box is a square as large as the widest light needs; the night pool lays only the part of it the light lies in (light.ts poolLitHalf, painted-pool.ts litFrame). The rest must be clear for
 * every kind of light, at every step of a flame, whatever stands in the box and whatever casts a shadow at its edge, or the part laid is not the picture of the whole.
 */
import { describe, expect, it, vi } from 'vitest';
import { FLAME_LEVELS, PAINTED_LIGHTS, PAINTED_LIGHT_KINDS, flameLevel, lightNow, poolLitHalf } from '../src/light';
import { PaintedPool, type PoolLight } from '../src/painted-pool';
import { type Standing, WATER } from '../src/standing';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

/** The land, art px: walls, window glass and still water in stripes, so every part of a box lies over each of them. */
const [W, H] = [800, 800];
const LAND: Standing = { w: W, h: H, mask: new Uint8Array(W * H), nx: new Int8Array(W * H).fill(90), ny: new Int8Array(W * H).fill(-60), water: true };
for (let i = 0; i < LAND.mask.length; i++) LAND.mask[i] = [0, 1, 2, WATER][((i % W) >> 2) & 3]!;
/** the light, world px: the middle of the land */
const AT = [100, 100] as const;

/** Things all round the light, out past its reach: their shadows lie across the edge of its part on every side. */
const [SW, SH] = [40, 60];
const maps = { aw: SW, ah: SH, nw: SW, nh: SH, alpha: new Uint8Array(SW * SH).fill(255), normal: new Uint8ClampedArray(SW * SH * 4).fill(128) };
const RING = Array.from({ length: 24 }, (_, k) => {
  const a = (k / 24) * 2 * Math.PI;
  const [x, foot] = [AT[0] + Math.cos(a) * (k % 2 ? 26 : 20), AT[1] + Math.sin(a) * (k % 2 ? 13 : 10)];
  return { key: `thing${k}`, maps, view: { bx: x - SW / 8, by: foot - SH / 4, bw: SW / 4, bh: SH / 4, cutX: 0, cutY: 0, cutW: SW, cutH: SH, flipX: false, footY: foot }, steady: true, rest: 'standing' };
});

type Cut = { x: number; y: number; w: number; h: number };
function rig() {
  const frames = new Map<string, Cut>();
  let laid: { key: string; frame: string | undefined; o: { originX?: number; scale?: number } }[] = [];
  const map: Record<string, unknown> = new Proxy({}, { get: (_t, k) => (k === 'stamp' ? (key: string, frame: string | undefined, _x: number, _y: number, o: object) => (laid.push({ key, frame, o }), map) : () => map) });
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: (key: string) => ({
      setFilter: () => undefined,
      refresh: () => undefined,
      has: (name: string) => frames.has(`${key}/${name}`),
      add: (name: string, _s: number, x: number, y: number, w: number, h: number) => frames.set(`${key}/${name}`, { x, y, w, h }),
      getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }),
    }),
  };
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures } as never, 1);
  const p = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; size: number; boxes: { key: string; u32: Uint32Array; share?: Uint8Array }[] };
  Object.assign(p, { map, images: [map], blends: { gain: 1, max: 2 } });
  return {
    pool,
    /** the light laid alone at `clock`: its box's texels, their shadows, and the part of it that was stamped (undefined: the whole) */
    lay(light: PoolLight, clock: number) {
      laid = [];
      pool.update({ x: 0, y: 0, width: 200, height: 200 } as never, [light], { base: [0.17, 0.2, 0.4], night: 1, clock, noon: [0.9, 0.9, 0.85], shadowBlur: 1.8, standing: { data: LAND, ox: 0, oy: 0 }, casters: light.brief ? [] : RING } as never);
      const b = p.boxes[0]!;
      const stamp = laid.find((s) => s.key === b.key);
      return { size: p.size, u32: b.u32, share: b.share, stamp, cut: stamp?.frame === undefined ? undefined : frames.get(`${b.key}/${stamp.frame}`) };
    },
  };
}

/** Every light of the table as the scene lists it, and the two she holds. */
const LIGHTS: readonly PoolLight[] = [
  ...PAINTED_LIGHT_KINDS.map((kind): PoolLight => ({ kind, x: AT[0], y: AT[1], seed: 7, ...(kind === 'moment' ? { brief: true } : {}) })),
  { kind: 'torch', x: AT[0], y: AT[1], seed: 7, held: true },
  { kind: 'lantern', x: AT[0], y: AT[1], seed: 7, held: true },
];
/** A clock for each step the flame of a light stands at: a steady light has one. */
function clocksOf(l: PoolLight): number[] {
  const row = PAINTED_LIGHTS[l.kind];
  const at = new Map<number, number>();
  for (let t = 0; t < 4000; t++) {
    const clock = t * Math.max(1, row.flicker.every);
    const level = flameLevel(row, clock, l.seed!);
    if (!at.has(level)) at.set(level, clock);
  }
  return [...at.values()];
}
const flickers = (l: PoolLight): boolean => PAINTED_LIGHTS[l.kind].flicker.every > 0;

describe('the part of its box a light is laid from', () => {
  for (const l of LIGHTS) {
    it(`holds all of ${l.held ? 'the held ' : 'a '}${l.kind}'s light at every step, with a dark edge round it`, () => {
      const r = rig();
      const clocks = clocksOf(l);
      expect(clocks).toHaveLength(flickers(l) ? 2 * FLAME_LEVELS + 1 : 1);
      for (const clock of clocks) {
        const { size, u32, stamp, cut } = r.lay(l, clock);
        expect(cut, `at ${clock}`).toBeDefined();
        const { x, y, w, h } = cut!;
        // about the middle of the box, so the stamp at the light's place needs no other place
        expect([x * 2 + w, y * 2 + h]).toEqual([size, size]);
        expect(stamp!.o.originX).toBeUndefined();
        let lit = 0;
        let out = 0;
        for (let i = 0; i < u32.length; i++) {
          if (!u32[i]) continue;
          const [px, py] = [i % size, Math.floor(i / size)];
          if (px > x && px < x + w - 1 && py > y && py < y + h - 1) lit++;
          else out++;
        }
        expect(out, `lit texels on the edge of the part or past it, at ${clock}`).toBe(0);
        expect(lit).toBeGreaterThan(500);
        // and it is not a wide guess: an ellipse fills 78% of its square
        expect(lit / (w * h)).toBeGreaterThan(0.6);
      }
    });
  }

  it('was asked over shadows that lie across its edge', () => {
    const { size, share, cut } = rig().lay(LIGHTS.find((l) => l.kind === 'fire')!, 0);
    const { x, y, w, h } = cut!;
    let [inside, past] = [0, 0];
    for (let i = 0; i < share!.length; i++) {
      if (!share![i]) continue;
      const [px, py] = [i % size, Math.floor(i / size)];
      if (px >= x && px < x + w && py >= y && py < y + h) inside++;
      else past++;
    }
    expect(inside).toBeGreaterThan(100);
    expect(past).toBeGreaterThan(100);
  });

  it('is the whole box under the lever that lays the night\'s lights whole', () => {
    const r = rig();
    // after a drawing in parts: a stamp with no frame named takes the first one ever cut, not the whole
    r.lay(LIGHTS.find((l) => l.kind === 'window')!, 0);
    r.pool.wholeMap = true;
    expect(r.lay(LIGHTS.find((l) => l.kind === 'lamp')!, 0).stamp).toMatchObject({ frame: '__BASE' });
  });

  it('is under half of the square for a lamp and a seventh for a window', () => {
    const size = rig().lay(LIGHTS[0]!, 0).size;
    const part = (kind: 'lamp' | 'window'): number => {
      const [w, h] = poolLitHalf(lightNow(PAINTED_LIGHTS[kind], 0).radius);
      return (4 * w * h) / (size * size);
    };
    expect(part('lamp')).toBeLessThan(0.45);
    expect(part('window')).toBeLessThan(0.15);
  });
});
