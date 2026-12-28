/**
 * A walk through a wood by night: two of its trees are lit again a drawing (painted-pool.ts STEADY_FILLS). The others are stamped turned as a whole to the light over them now, so a tree's turn brings no
 * jump of its light; at rest nothing is turned and every tree is as if it had been lit where the light stands.
 */
import { describe, expect, it, vi } from 'vitest';
import { heldLight, PAINTED_POOL } from '../src/light';
import { PaintedPool } from '../src/painted-pool';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const W = 100;
const H = 110;
interface Stamp { key: string; tint?: number; blendMode?: unknown }

/** A wood of `n` trees, eight a row, their crowns over one another; `draw` lays one drawing with the light in the hand at (`x`, `y`) world px and gives each tree's light as it was stamped, by its texture. */
function wood(n = 32) {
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
    pool.update({ x: 0, y: 0, width: 240, height: 135 } as never, [{ kind, ...heldLight(kind === 'torch', 'right', x, y, 4) }], { base: [0.17, 0.19, 0.4], night: 1, clock, noon: [1, 1, 1], casters } as never);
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

// The held lantern's art-grid centres and the figure's offsets from (385, 240) in twelfths of a world px, frames 321–334.
const lampWalk = [[385.25, 252.25], [385.25, 251.25], [385.25, 249.5], [385.25, 248], [385.25, 246.75], [385.25, 245.5], [385.25, 244], [385.75, 242.75],
  [386.5, 242.5], [387.25, 242.75], [387.75, 242.75], [388, 243], [388, 243.25], [388, 243.5]] as const;
const figureWalk = [[8, 114], [8, 102], [8, 85], [8, 67], [8, 50], [8, 32], [8, 15], [13, 6], [22, 6], [31, 5], [38, 5], [38, 5], [38, 5], [38, 5]] as const;

it('keeps the ground by the arch heap lit through the approach and the torso lift steady at the stop', () => {
  const { pool, inside } = wood(0);
  const bare = wood(0);
  const w = 106;
  const h = 125;
  // The right edge of the heap stands on a lower row than its middle.
  const alpha = Uint8Array.from({ length: w * h }, (_, i) => {
    const x = i % w;
    const y = Math.floor(i / w);
    return (x >= 78 && y < 85) || (y >= 85 && y < 104 + Math.max(0, x - 94) * 2) ? 255 : 0;
  });
  const heap = {
    key: 'painted#arch-heap', steady: true, rest: 'standing', built: true, heap: true,
    view: { bx: 371.25, by: 211.5, bw: w / 4, bh: h / 4, cutX: 0, cutY: 0, cutW: w, cutH: h, flipX: false, footY: 242.75 },
    maps: { aw: w, ah: h, nw: w, nh: h, alpha, normal: new Uint8ClampedArray(w * h * 4).fill(128) },
  };
  // Follow the same opaque torso patch while the idle pose changes the silhouette around it.
  const torso = 12;
  const figureMaps = { aw: torso, ah: torso, nw: torso, nh: torso, alpha: new Uint8Array(torso ** 2).fill(255), normal: new Uint8ClampedArray(torso ** 2 * 4).fill(128) };
  const { boxes, size, casterSlot } = inside as unknown as { boxes: { u32: Uint32Array }[]; size: number; casterSlot: string[] };
  const addedLight = (pixel: number) => (1 + (pixel & 255) / 255) ** PAINTED_POOL.passes - 1;
  const frames = lampWalk.map(([x, y], i) => {
    const [dx, dy] = figureWalk[i]!;
    const px = 385 + dx / 12;
    const py = 240 + dy / 12;
    const view = { bx: px - 1.5, by: py - 9, bw: torso / 4, bh: torso / 4, cutX: 0, cutY: 0, cutW: torso, cutH: torso, flipX: false, footY: py };
    const figure = { key: 'figure#torso', her: true, at: [px, py] as const, view, maps: figureMaps };
    const camera = { x: 350, y: 193, width: 80, height: 90 } as never;
    const lights = [{ ...heldLight(false, 'up', x, y, 4), x, y, kind: 'lantern' as const }];
    const world = { base: [0.17, 0.19, 0.4], night: 1, clock: 0, shadowBlur: 2, noon: [1, 1, 1] };
    pool.update(camera, lights, { ...world, casters: [heap, figure] });
    const ground = Array.from({ length: 6 * 8 }, (_, k) => {
      const col = 1576 + k % 6 - x * 4 + size / 2;
      const row = 966 + Math.floor(k / 6) - y * 4 + size / 2;
      return addedLight(boxes[0]!.u32[row * size + col]!);
    });
    const fill = inside.casterTex[casterSlot.findIndex((key) => key.startsWith(`${figure.key},`))]!;
    const texels = Array.from(fill.u32).filter((value) => value >>> 24);
    expect(texels.length).toBeGreaterThanOrEqual(torso ** 2);
    if (i >= 10) {
      // At the stop, the heap must contribute zero change to the body's lift even as the hand bobs.
      bare.pool.update(camera, lights, { ...world, casters: [figure] });
      expect(texels).toEqual(Array.from(bare.inside.casterTex[0]!.u32).filter((value) => value >>> 24));
    }
    const lift = texels.reduce((sum, value) => sum + (value & 255), 0) / texels.length;
    return { ground, lift };
  });
  const stopped = frames.slice(10).map((frame) => frame.lift);
  expect(Math.max(...stopped) - Math.min(...stopped)).toBeLessThanOrEqual(3); // one percent of the red channel for the hand's idle bob
  const jump = Math.max(...frames.slice(1).flatMap((frame, i) => frame.ground.map((share, j) => Math.abs(share - frames[i]!.ground[j]!))));
  const bareBoxes = (bare.inside as unknown as { boxes: typeof boxes }).boxes;
  const core = addedLight(bareBoxes[0]!.u32[(size / 2) * size + size / 2]!);
  expect(core).toBeGreaterThan(0);
  expect(jump / core).toBeLessThanOrEqual(0.30); // includes the smooth rise of the pool's edge on the first steps
});

/** Lit until nothing waits. */
function rest(w: ReturnType<typeof wood>, x: number, y: number): void {
  for (let i = 0; i < 60; i++) w.draw(x, y);
}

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
