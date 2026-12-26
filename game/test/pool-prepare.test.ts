/**
 * The lamps' first step at 17:00 is made ahead, a little a frame (track #1204, the hitch of 22.12): `prepare` lets the first drawing find its boxes, its shades and its contacts made, stamps
 * nothing itself, and what is drawn after it is what a pool that prepared nothing draws.
 */
import { describe, expect, it, vi } from 'vitest';
import { momentPool, momentShare } from '../src/moment-light';
import { PaintedPool, type PoolLight, type UnlitBody } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

type Img = { data: Uint8ClampedArray; width: number; height: number };

/** A pool on stub canvases that tells what it stamped last: each stamp's place, and every texel that does something (neither clear nor the white that keeps all). */
function rig() {
  const shown = new Map<string, Img>();
  let stamps: string[] = [];
  const map: Record<string, unknown> = new Proxy({}, {
    get: (_t, k) => (k === 'stamp'
      ? (key: string, _f: unknown, x: number, y: number) => {
        const img = shown.get(key);
        let h = 2166136261;
        let n = 0;
        if (img) {
          const u32 = new Uint32Array(img.data.buffer);
          for (let i = 0; i < u32.length; i++) {
            const v = u32[i]!;
            if (v === 0 || v === 0xffffffff) continue;
            n++;
            for (const part of [i % img.width, Math.floor(i / img.width), v]) h = Math.imul(h ^ part, 16777619) >>> 0;
          }
        }
        stamps.push(`${x},${y}:${n}:${h}`);
        return map;
      }
      : () => map),
  });
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: (key: string) => ({
      setFilter: () => undefined,
      has: () => true,
      refresh: () => undefined,
      getContext: () => ({
        createImageData: (w: number, h: number): Img => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData: (img: Img) => shown.set(key, { ...img, data: img.data.slice() }),
        clearRect: () => undefined,
      }),
    }),
  };
  const scene = { renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures };
  const pool = new PaintedPool(scene as never, 1);
  const p = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; drawn: string };
  p.map = map;
  p.images = [map];
  p.blends = { gain: 1, max: 2 };
  return {
    pool,
    frame(share?: number, extra?: { light: PoolLight; unlit?: UnlitBody[] }): string[] {
      stamps = [];
      const [view, lights, world] = evening(share) as Parameters<PaintedPool['update']>;
      pool.update(view, extra ? [...lights, extra.light] : lights, { ...world, night: extra ? 1 : world.night, unlit: extra?.unlit });
      return stamps;
    },
  };
}

const W = 40;
const H = 60;
const alpha = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) alpha[y * W + x] = ((x - 20) / 18) ** 2 + ((y - 22) / 22) ** 2 < 1 || (Math.abs(x - 20) < 5 && y > 30) ? 255 : 0;
const normal = new Uint8ClampedArray(W * H * 4).map((_, i) => 100 + ((i * 7) % 90));
const maps = { aw: W, ah: H, nw: W, nh: H, alpha, normal };
const viewAt = (x: number, y: number) => ({ bx: x, by: y, bw: W / 4, bh: H / 4, cutX: 0, cutY: 0, cutW: W, cutH: H, flipX: false, footY: y + H / 4 });

/** The square: three lamps at `share` (none: before their hour) over six pieces, one of them round, and a log. */
function evening(share?: number): unknown[] {
  const piece = (key: string, x: number, y: number, rest = 'standing') => ({ key, maps, view: viewAt(x, y), steady: true, rest });
  const lamps = [[92, 84], [150, 70], [40, 90]].map(([x, y]) => ({ kind: 'lamp', x, y, share, high: 14 }));
  return [
    { x: 0, y: 0, width: 240, height: 135 },
    share === undefined ? [] : lamps,
    { base: [0.6, 0.5, 0.4], night: 0, clock: 0, noon: [0.9, 0.9, 0.85], shadowBlur: 1.8, casters: [piece('a', 70, 55), piece('b', 84, 57), piece('c', 100, 52), piece('d', 140, 40), piece('e', 24, 66, 'round'), piece('f', 160, 60), piece('log', 120, 70, 'lying')] },
  ];
}
/** The same evening as `prepare` takes it: the view, the lights and the world, without its time. */
const ahead = (share?: number) => evening(share) as Parameters<PaintedPool['update']>;
const work = (p: PaintedPool) => ({ box: p.counters.fill, shade: p.counters.herCast, contact: p.counters.contactFill, size: p.counters.resize });

describe('the ground under her gait', () => {
  it('a new ground row alone draws the pool again, the same one does not', () => {
    const { pool } = rig();
    const draw = (below: number | undefined): number => {
      const [view, lights, world] = ahead(1) as unknown as [never, never, { casters: unknown[] }];
      const she = { key: 'her', maps, view: viewAt(100, 70), her: true, at: [105, 80], rest: 'standing', below };
      pool.update(view, lights, { ...world, casters: [she] } as never);
      return pool.counters.redraw;
    };
    const first = draw(2);
    expect(draw(2)).toBe(first);
    expect(draw(5)).toBe(first + 1);
    expect(draw(undefined)).toBe(first + 2);
  });
});

describe('the lamps\' first step, made ahead', () => {
  it('leaves the first drawing no box, shade or contact to make, and the picture is the unprepared one', () => {
    const r = rig();
    const plain = rig();
    let frames = 0;
    // no time at all: one thing a frame
    while (!r.pool.prepare(...ahead(0.5), 0)) {
      expect(r.frame()).toEqual([]);
      if (++frames > 200) throw new Error('never done');
    }
    expect(frames).toBeGreaterThan(10);
    expect(r.pool.lastLights).toHaveLength(0);
    const made = work(r.pool);
    // the same art under the same sun throws one shape, so fewer are cast than there are pieces
    expect(made.shade).toBeGreaterThan(2);
    expect(made.contact).toBeGreaterThan(2);
    r.frame(0.5);
    expect(work(r.pool)).toEqual(made);
    for (let i = 0; i < 6; i++) plain.frame(0.5);
    for (let i = 0; i < 6; i++) r.frame(0.5);
    const last = (g: ReturnType<typeof rig>) => { (g.pool as unknown as { drawn: string }).drawn = ''; return g.frame(0.5); };
    expect(last(r)).toEqual(last(plain));
    expect(work(plain.pool).shade).toBe(made.shade);
  });

  it('is nothing to do while a light is laid, or with no lamp in reach', () => {
    const r = rig();
    r.frame(0.5);
    const was = work(r.pool);
    expect(r.pool.prepare(...ahead(1), 0)).toBe(true);
    expect(work(r.pool)).toEqual(was);
    expect(rig().pool.prepare(...ahead(), 0)).toBe(true);
  });
});

describe("a moment's light in the pool", () => {
  const settled = () => {
    const r = rig();
    for (let i = 0; i < 12; i++) r.frame(0.5);
    return r;
  };

  it('fills its own box a few times and no body, no shadow and no contact, and leaves nothing behind', () => {
    const r = settled();
    const redrawn = () => { (r.pool as unknown as { drawn: string }).drawn = ''; return r.frame(0.5); };
    const plain = redrawn();
    const { fill, steadyFill, contactFill, herCast } = r.pool.counters;
    let lit = 0;
    for (let t = 0; momentShare(t) !== undefined; t += 16) {
      const stamps = r.frame(0.5, { light: momentPool(100, 90, momentShare(t)) });
      // every stamp of a frame without it, and its own box
      if (stamps.length) { lit++; expect(stamps).toHaveLength(plain.length + 1); }
      expect(r.pool.lastLights.map((l) => l.kind)).toEqual(['lamp', 'lamp', 'lamp']);
    }
    expect(lit).toBe(5);
    expect(r.pool.counters.fill - fill).toBe(5);
    expect(r.pool.counters).toMatchObject({ steadyFill, contactFill, herCast });
    expect(r.frame(0.5)).toEqual(plain);
    expect(r.frame(0.5)).toEqual([]);
    expect(r.pool.counters.fill - fill).toBe(5);
  });

  it('finds its box made by a frame that had nothing to draw', () => {
    const r = settled();
    const boxes = () => (r.pool as unknown as { boxes: unknown[] }).boxes.filter(Boolean).length;
    expect(boxes()).toBe(4);
    r.frame(0.5, { light: momentPool(100, 90, 0.5) });
    expect(boxes()).toBe(4);
  });

  it('takes a body no other light reaches out of the map, with no light of its own and among the lamps', () => {
    const body: UnlitBody = { key: 'her', frame: '0', x: 100, y: 90, originX: 0.5, originY: 1, scaleX: 0.25, scaleY: 0.25, rotation: 0 };
    for (const share of [undefined, 0.5]) {
      const without = rig();
      const r = rig();
      const light = momentPool(100, 90);
      for (let i = 0; i < 12; i++) { without.frame(share, { light }); r.frame(share, { light, unlit: [body] }); }
      const again = (g: ReturnType<typeof rig>, unlit?: UnlitBody[]) => { (g.pool as unknown as { drawn: string }).drawn = ''; return g.frame(share, { light, unlit }); };
      expect(again(r, [body])).toHaveLength(again(without).length + 1);
    }
  });
});
