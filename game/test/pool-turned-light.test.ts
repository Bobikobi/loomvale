/**
 * A walk through a wood by night: two of its trees are lit again a drawing (painted-pool.ts STEADY_FILLS). The others are stamped turned as a whole to the light over them now, so a tree's turn brings no
 * jump of its light; at rest nothing is turned and every tree is as if it had been lit where the light stands.
 */
import { describe, expect, it, vi } from 'vitest';
import { heldLight, lightNow, PAINTED_LIGHTS, poolSmoothLevel, poolTexelValue } from '../src/light';
import { PaintedPool } from '../src/painted-pool';
import { lightCaster, pieceLevel, rasterCaster, readyLights } from '../src/pool-casters';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const W = 100;
const H = 110;
interface Stamp { key: string; tint?: number; blendMode?: unknown }

function rubble(bx: number, by: number, w: number, h: number, footY: number) {
  const normal = new Uint8ClampedArray(w * h * 4).fill(128);
  const alpha = new Uint8Array(w * h).fill(255);
  return {
    key: 'woods#arch-loose-head',
    view: { bx, by, bw: w / 4, bh: h / 4, cutX: 0, cutY: 0, cutW: w, cutH: h, flipX: false, footY },
    maps: { aw: w, ah: h, nw: w, nh: h, alpha, normal },
    steady: true,
    rest: 'lying',
    woodsStone: true,
  };
}

/** A wood of `n` trees, eight a row, their crowns over one another; `draw` lays one drawing with the light in the hand at (`x`, `y`) world px and gives each tree's light as it was stamped, by its texture. */
function wood(n = 32, stone?: ReturnType<typeof rubble>) {
  let stamps: Stamp[] = [];
  const map: Record<string, unknown> = new Proxy({}, { get: (_, k) => (k === 'stamp' ? (key: string, _f: unknown, _x: number, _y: number, o: { tint?: number; blendMode?: unknown }) => void stamps.push({ key, ...o }) : () => map) });
  const textures = {
    exists: () => false,
    remove: () => undefined,
    createCanvas: () => ({
      setFilter: () => undefined,
      refresh: () => undefined,
      getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), putImageData: () => undefined, clearRect: () => undefined }),
    }),
  };
  const pool = new PaintedPool({ renderer: { getMaxTextureSize: () => 16384 }, cameras: { main: { zoom: 8 } }, add: { renderTexture: () => map, image: () => map }, textures } as never, 1);
  const inside = pool as unknown as { map: unknown; images: unknown[]; blends: unknown; casterTex: ({ key: string; u32: Uint32Array } | undefined)[] };
  inside.map = map;
  inside.images = [map];
  inside.blends = { gain: 1, max: 2 };
  const normal = new Uint8ClampedArray(W * H * 4).fill(128);
  const alpha = new Uint8Array(W * H).fill(255);
  const casters = Array.from({ length: n }, (_, k) => {
    const [bx, by] = [20 + (k % 8) * 20, 10 + Math.floor(k / 8) * 20];
    return { key: `tree${k}`, maps: { aw: W, ah: H, nw: W, nh: H, alpha, normal }, view: { bx, by, bw: W / 4, bh: H / 4, cutX: 0, cutY: 0, cutW: W, cutH: H, flipX: false, footY: by + H / 4 }, steady: true, rest: 'standing' };
  });
  const draw = (x: number, y: number, kind: 'lantern' | 'torch' = 'lantern', clock = 0): Map<string, number> => {
    stamps = [];
    pool.update({ x: 0, y: 0, width: 240, height: 135 } as never, [{ kind, ...heldLight(kind === 'torch', 'right', x, y, 4) }], { base: [0.17, 0.19, 0.4], night: 1, clock, noon: [1, 1, 1], casters: stone ? [stone] : casters } as never);
    const out = new Map<string, number>();
    for (const t of inside.casterTex) {
      if (!t) continue;
      let sum = 0;
      for (const v of t.u32) sum += v & 255;
      // the second stamp of a tree goes over the first: their tints add up
      const turned = stamps.filter((s) => s.key === t.key).reduce((s, q) => s + ((q.tint ?? 0xffffff) & 255) / 255, 0);
      if (turned) out.set(t.key, (sum / (W * H)) * turned);
    }
    return out;
  };
  return { pool, inside, draw, stamps: () => stamps };
}

/** Lit until nothing waits. */
function rest(w: ReturnType<typeof wood>, x: number, y: number): void {
  for (let i = 0; i < 60; i++) w.draw(x, y);
}

describe('the held lamp on woods rubble', () => {
  const point = rubble(0, 0, 1, 1, 0);
  const raster = rasterCaster(point.view, point.maps, 4, 0, 0);
  const centre = { x0: 0.5, x1: 0.5, y0: 0.5, y1: 0.5, foot: raster.foot };
  const levels = new Float32Array(1);
  const direct = (kind: 'lantern' | 'lamp', distance: number) => {
    const light = { kind, held: kind === 'lantern', x: 0.5, y: (raster.foot + 0.5) / 2 + distance * 4, R: lightNow(PAINTED_LIGHTS[kind], 0).radius };
    lightCaster(raster, 0, readyLights(raster, [light], false, undefined, point.woodsStone), levels);
    return { share: levels[0]!, light };
  };

  it('spreads the 10% to 90% rise over at least 12 world px along the centre line', () => {
    const step = 1 / 32; // one quarter art px of radial distance at the camera slant
    const shares = Array.from({ length: 501 }, (_, i) => direct('lantern', i * step).share);
    const at90 = shares.findLastIndex((share) => share >= 0.9) * step;
    const at10 = shares.findIndex((share) => share <= 0.1) * step;
    expect(at10 - at90).toBeGreaterThanOrEqual(12);
    expect(shares[0]).toBe(1);
    expect(shares[500]).toBe(0);
  });

  it('reads the same direct share for the fill and the steady level', () => {
    for (const distance of [0, 3, 7.8125, 12, 15, 15.625]) {
      const { share, light } = direct('lantern', distance);
      expect(pieceLevel(centre, false, [light], [1], point.woodsStone).peak).toBe(Math.fround(poolTexelValue(share)));
    }
  });

  it('stamps the same light on the approach, the mid-step hold and the return', () => {
    // The recorded pool centres for frames 322–332, translated with the stone into the fixture view.
    const centres = [[385.25, 251.25], [385.25, 249.5], [385.25, 248], [385.25, 246.75], [385.25, 245.5], [385.25, 244],
      [385.75, 242.75], [386.5, 242.5], [387.25, 242.75], [387.75, 242.75], [388, 243]] as const;
    const w = wood(0, rubble(379 - 256, 234 - 144, 23, 21, 238.25 - 144));
    const draw = ([x, y]: readonly [number, number]) => [...w.draw(x - 256, y - 144).values()][0];
    const approach = centres.map((at, i) => {
      const stamped = draw(at);
      expect(stamped).toBeDefined();
      if (i === 4) {
        const redraw = w.pool.counters.redraw;
        draw(at);
        expect(w.pool.counters.redraw).toBe(redraw);
      }
      return stamped;
    });
    expect(approach.at(-1)!).toBeGreaterThan(approach[0]!);
    expect(centres.slice(0, -1).reverse().map(draw)).toEqual(approach.slice(0, -1).reverse());
  });

  it('keeps the standing lamp curve bit for bit', () => {
    for (let i = 0; i <= 500; i++) {
      const { share, light } = direct('lamp', i / 32);
      const today = Math.fround(poolSmoothLevel(i / 4, light.R));
      expect(share).toBe(today);
      expect(pieceLevel(centre, false, [light], [1], point.woodsStone).peak).toBe(Math.fround(poolTexelValue(today)));
    }
  });
});

describe('the light on the trees of a walk', () => {
  it('has no jump at a tree\'s turn', () => {
    const w = wood();
    rest(w, 30, 70);
    let was = w.draw(30, 70);
    let most = 0;
    for (let i = 1; i < 160; i++) {
      const now = w.draw(30 + i * 0.73, 70);
      if (now.size) for (const [k, v] of now) most = Math.max(most, Math.abs(v - (was.get(k) ?? v)));
      if (now.size) was = now;
    }
    expect(w.pool.counters.steadyWait).toBeGreaterThan(200);
    expect(most).toBeLessThan(6);
  });

  it('is after the walk what it would be had the light always stood there', () => {
    const [a, b] = [wood(), wood()];
    rest(a, 30, 70);
    for (let i = 1; i < 60; i++) a.draw(30 + i, 70);
    rest(a, 89, 70);
    rest(b, 89, 70);
    const turned = a.pool.counters.steadyTurned;
    const fills = a.pool.counters.steadyFill;
    const drawn = a.pool.counters.redraw;
    for (let i = 0; i < 10; i++) a.draw(89, 70);
    expect([a.pool.counters.steadyTurned, a.pool.counters.steadyFill, a.pool.counters.redraw]).toEqual([turned, fills, drawn]);
    expect(turned).toBeGreaterThan(0);
    const texels = (w: ReturnType<typeof wood>) => w.inside.casterTex.map((t) => Array.from(t!.u32));
    expect(texels(a)).toEqual(texels(b));
  });

  it('is not turned by a torch that only flickers', () => {
    const w = wood();
    for (let i = 0; i < 60; i++) w.draw(80, 70, 'torch');
    const { steadyTurned, steadyFill, redraw } = w.pool.counters;
    for (let i = 1; i <= 60; i++) w.draw(80, 70, 'torch', i * 60);
    expect(w.pool.counters.redraw).toBeGreaterThan(redraw);
    expect([w.pool.counters.steadyTurned, w.pool.counters.steadyFill]).toEqual([steadyTurned, steadyFill]);
    expect(w.stamps().some((s) => /caster/.test(s.key) && s.tint !== undefined)).toBe(false);
  });

  it('lays the brighter share straight after its own tree', () => {
    const w = wood();
    rest(w, 30, 70);
    let seen = 0;
    for (let i = 1; i < 120; i++) {
      w.draw(30 + i * 0.73, 70);
      const s = w.stamps().filter((q) => /caster/.test(q.key));
      s.forEach((q, k) => {
        if (s.findIndex((o) => o.key === q.key) === k) return;
        seen++;
        expect(s[k - 1]!.key).toBe(q.key);
      });
    }
    expect(seen).toBeGreaterThan(0);
  });
});
