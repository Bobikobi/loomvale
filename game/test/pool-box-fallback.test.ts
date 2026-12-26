/**
 * The night's light boxes are drawn on the graphics card (pool-box-gl.ts), and the processor's path takes over by itself where the card cannot: no WebGL2 context, a context that was lost,
 * an error. The proof is the pool run over a walk: what it stamps is what a pool stamps that never asked for the card.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAINTED_LIGHTS, lightNow, momentLevel, poolGroundDistance } from '../src/light';
import { momentPool } from '../src/moment-light';
import { PaintedPool, type PoolLight } from '../src/painted-pool';
import type { BoxInputs } from '../src/pool-box';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

type Img = { data: Uint8ClampedArray; width: number; height: number };

/** A pool on stub canvases that tells what it stamped last: each stamp's place, and every texel that does something (neither clear nor the white that keeps all). */
function rig(onCard: boolean, target: () => unknown = () => ({ setFilter: () => undefined, has: () => true, drawingContext: {} })) {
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
    addDynamicTexture: target,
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
  pool.boxOnCard = onCard;
  const p = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; drawn: string };
  p.map = map;
  p.images = [map];
  p.blends = { gain: 1, max: 2 };
  return {
    pool,
    /** a card of the test's own in place of the engine's */
    card(c: unknown): void {
      Object.assign(pool, { boxGl: c, boxDevice: { destroy: () => undefined } });
    },
    frame(i: number, again = false): string[] {
      if (again) p.drawn = '';
      stamps = [];
      pool.update(...(sceneAt(i) as Parameters<PaintedPool['update']>));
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
    [{ kind: 'lamp', x: 92, y: 84 }, { kind: 'lantern', x: 66 + i, y: 78, held: true, hand: { sole: [65 + i, 77], high: 20, ahead: 4 } }],
    { base: [0.1, 0.1, 0.2], night: 1, clock: i * 16, shadowBlur: 1.8, casters: [still('tree', 70, 55, true), still('stander', 84, 57, false), still('oak', 100, 52, true), { key: 'walker', maps, view: walker }, { key: 'her', maps, view: her, her: true }] },
  ];
}

/** A card that draws until it is told to fail. */
function fakeCard() {
  const state = { ready: true, renewed: false, fails: false, gone: false };
  return {
    state,
    card: () => ({}),
    renewed: () => state.renewed,
    over: () => undefined,
    sent: { bytes: 0, tiles: 0 },
    fill: () => {
      if (state.fails) throw new Error('refused');
      return state.ready;
    },
    patch: () => (state.ready ? { x: 0, y: 0, w: 1, h: 1 } : undefined),
    destroy: () => void (state.gone = true),
  };
}

describe("the lights' boxes without the card", () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined));
  afterEach(() => void vi.restoreAllMocks());

  it('are the processor\'s from the first frame where there is no WebGL2 context', () => {
    const [asks, plain] = [rig(true), rig(false)];
    for (let i = 0; i < 12; i++) expect(asks.frame(i), `frame ${i}`).toEqual(plain.frame(i));
    expect(asks.pool.boxGlOff).toContain('no WebGL2');
    expect(asks.pool.counters.boxCard).toBe(0);
    expect(asks.pool.counters.fill).toBe(plain.pool.counters.fill);
    expect(plain.pool.counters.fill).toBeGreaterThan(2);
  });

  // `on` breaks the card before frame 6; `late`: the frames after it that may still lack a box
  for (const [what, on, late] of [
    ['a context that was lost and came back', (s: ReturnType<typeof fakeCard>['state']) => Object.assign(s, { ready: true, renewed: true }), 0],
    ['an error in a fill', (s: ReturnType<typeof fakeCard>['state']) => Object.assign(s, { ready: true, fails: true }), 1],
  ] as const) {
    it(`are the processor's by themselves after ${what}`, () => {
      const [card, plain] = [rig(true), rig(false)];
      const c = fakeCard();
      card.card(c);
      for (let i = 0; i < 12; i++) {
        // the context is gone for two frames: nothing is drawn, and the pool asks again
        if (i === 4) c.state.ready = false;
        if (i === 6) on(c.state);
        const [a, b] = [card.frame(i), plain.frame(i)];
        if (i < 6) expect(card.pool.boxGlOff).toBe('');
        if (i >= 6 + late) expect(a, `frame ${i}`).toEqual(b);
      }
      expect(card.pool.counters.boxCard).toBeGreaterThan(2);
      expect(card.pool.boxGlOff).not.toBe('');
      expect(c.state.gone).toBe(true);
    });
  }

  for (const [what, refuse] of [['throws', () => { throw new Error('framebuffer status 36054'); }], ['comes back empty', () => null]] as const) {
    it(`are the processor's from the first frame where making a target ${what}`, () => {
      let asked = 0;
      const [card, plain] = [rig(true, () => { asked++; return refuse(); }), rig(false)];
      const c = fakeCard();
      card.card(c);
      for (let i = 0; i < 6; i++) expect(card.frame(i), `frame ${i}`).toEqual(plain.frame(i));
      expect(asked).toBe(1);
      expect(card.pool.boxGlOff).not.toBe('');
      expect(c.state.gone).toBe(true);
    });
  }

  it('are filled by the processor while a rig checks its fills, also when it starts to in the middle of a walk', () => {
    const [card, plain] = [rig(true), rig(false)];
    const c = fakeCard();
    card.card(c);
    for (let i = 0; i < 12; i++) {
      if (i === 6) card.pool.verifyKeep = true;
      const [a, b] = [card.frame(i), plain.frame(i)];
      if (i >= 6) expect(a, `frame ${i}`).toEqual(b);
    }
    expect(c.state.gone).toBe(true);
    expect(card.pool.counters.boxChecked).toBeGreaterThan(2);
    expect(card.pool.counters.boxWrong).toBe(0);
  });

  it('are counted as filled only when the card drew them', () => {
    const card = rig(true);
    const c = fakeCard();
    card.card(c);
    for (let i = 0; i < 4; i++) card.frame(i);
    const { fill, boxCard } = card.pool.counters;
    expect(fill).toBe(boxCard);
    c.state.ready = false;
    for (let i = 4; i < 8; i++) card.frame(i);
    expect(card.pool.counters.fill).toBe(fill);
  });
});

describe("a moment's light on the card", () => {
  it('is filled on its own curve, and no other box with it', () => {
    const r = rig(true);
    const c = fakeCard();
    const asked: BoxInputs[] = [];
    r.card({ ...c, fill: (_target: unknown, _box: unknown, p: BoxInputs) => { asked.push(p); return true; } });
    for (let i = 0; i < 4; i++) r.frame(3);
    asked.length = 0;
    const [view, lights, world] = sceneAt(3) as Parameters<PaintedPool['update']>;
    r.pool.update(view, [...lights, momentPool(100, 90) as PoolLight], world);
    expect(asked).toHaveLength(1);
    const { size, stamp } = asked[0]!;
    const R = Math.round(lightNow(PAINTED_LIGHTS.moment, 0).radius);
    const own = (x: number, y: number) => Math.round(momentLevel(poolGroundDistance(x, y, size / 2), R) * 255);
    for (const x of [size / 2, size * 0.6, size * 0.7, size * 0.8].map(Math.floor)) expect(stamp[(size / 2) * size + x], `texel ${x}`).toBe(own(x, size / 2));
    expect(own(Math.floor(size * 0.6), size / 2)).toBeLessThan(255);
    expect(r.pool.counters.boxCard).toBeGreaterThan(0);
  });
});
