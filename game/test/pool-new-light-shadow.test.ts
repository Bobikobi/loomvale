/**
 * A light's first drawing holds its shadows. The shadows are made for the lights that have a box (herShadesOf), so a box made after them leaves its light's first drawing without a shadow,
 * and a scene where nothing moves keeps that drawing. The proof: a drawing asked for again with nothing changed is the drawing that was there.
 */
import { describe, expect, it, vi } from 'vitest';
import { PaintedPool } from '../src/painted-pool';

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
    remove: (key: string) => void shown.delete(key),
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
    frame(i: number, lights: number, again = false, first: object = {}): string[] {
      if (again) p.drawn = '';
      stamps = [];
      const at = sceneAt(i) as Parameters<PaintedPool['update']>;
      at[1] = at[1].slice(0, lights).map((l, k) => (k === 0 ? { ...l, ...first } : l));
      pool.update(...at);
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

/** Frame `i` of the walk: she passes in front of a tree and a stander with her lantern, and a walker crosses a second tree; a post's lamp stands by. */
function sceneAt(i: number): unknown[] {
  const her = viewAt(60 + i, 62);
  const walker = viewAt(118 - i, 58);
  const cover = (key: string, v: ReturnType<typeof viewAt>) => ({ key: `${key}@${v.bx},${v.by}`, view: v, alpha, aw: W, ah: H });
  const over = (v: ReturnType<typeof viewAt>) => [cover('her', her), cover('walker', walker)].filter((c) => Math.abs(c.view.bx - v.bx) < W / 4);
  const still = (key: string, x: number, y: number, steady: boolean) => {
    const v = viewAt(x, y);
    const covers = over(v);
    return { key, maps, view: v, ...(steady ? { steady: true, rest: 'standing' } : {}), ...(covers.length ? { covers } : {}) };
  };
  return [
    { x: 0, y: 0, width: 240, height: 135 },
    [{ kind: 'lamp', x: 92, y: 84 }, { kind: 'torch', x: 66 + i, y: 78, held: true, hand: { sole: [65 + i, 77], high: 20, ahead: 4 } }],
    { base: [0.1, 0.1, 0.2], night: 1, clock: i * 16, shadowBlur: 1.8, casters: [still('tree', 70, 55, true), still('stander', 84, 57, false), still('oak', 100, 52, true), { key: 'walker', maps, view: walker }, { key: 'her', maps, view: her, her: true }] },
  ];
}

describe("a light's first drawing", () => {
  it('has the shadows of the bodies it reaches when the pools come on', () => {
    const r = rig();
    const first = r.frame(0, 2);
    expect(first.length).toBeGreaterThan(2);
    expect(r.pool.counters.herCast).toBeGreaterThan(0);
    expect(r.frame(0, 2, true)).toEqual(first);
  });

  it('has them when a second light joins the first', () => {
    const r = rig();
    r.frame(0, 1);
    r.frame(1, 1);
    const cast = r.pool.counters.herCast;
    const joined = r.frame(1, 2);
    expect(r.pool.counters.herCast).toBeGreaterThan(cast);
    expect(r.frame(1, 2, true)).toEqual(joined);
  });
});

describe('a fire that burns down', () => {
  // among the bodies, so its shadows on them are strong
  const fire = { kind: 'fire', x: 92, y: 72 };
  const steps = [0.95, 0.8, 0.75, 0.6, 0.5, 0.45, 0.3, 0.2, 0.05];

  it('casts no shadow again: each is cast once, whole, and laid thinner by the wood left', () => {
    const r = rig();
    const full = r.frame(0, 1, false, fire);
    const cast = r.pool.counters.herCast;
    let last = full;
    for (const wood of steps) {
      const now = r.frame(0, 1, false, { ...fire, share: wood, wood });
      expect(now, `at ${wood}`).not.toEqual(last);
      last = now;
    }
    expect(r.pool.counters.herCast).toBe(cast);
  });

  it('is the picture it was at its full strength, and cast again on the way down when its wood is not told apart', () => {
    const r = rig();
    const full = r.frame(0, 1, false, fire);
    expect(r.frame(0, 1, true, { ...fire, share: 1, wood: 1 })).toEqual(full);
    const cast = r.pool.counters.herCast;
    for (const share of steps) r.frame(0, 1, false, { ...fire, share });
    expect(r.pool.counters.herCast).toBeGreaterThan(cast);
  });
});
