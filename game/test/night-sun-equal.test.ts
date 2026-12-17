/**
 * nightSun finds the nearest light that holds the feet first and makes its sun once (speed mend, track #1204): the same answer as the loop that made a sun for every light
 * nearer than the last, checked here against that loop on many lights and many feet, edges of every pool included.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ BlendModes: { NORMAL: 0, MULTIPLY: 'MULTIPLY', ADD: 'ADD', ERASE: 'ERASE' }, Textures: { FilterMode: { NEAREST: 1, LINEAR: 0 } } }));

vi.mock('../src/light', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/light')>();
  return { ...m, poolSun: vi.fn(m.poolSun) };
});

import { LightLayer, NIGHT_THICK, type Light } from '../src/light-layer';
import { PAINTED_LIGHTS, POOL_RADIUS, paintedPoolTexel, poolAt, poolSun, type LightKind } from '../src/light';
import { SQUASH } from '../src/ring';
import type { Sun } from '../src/cast';

const TILE = 16;
const ART = 4;

/** the loop as it was before: a sun made for each light that is nearer than the one before it */
function before(lights: readonly Light[], x: number, y: number, minute: number, alpha: number): Sun | undefined {
  let best: Sun | undefined;
  let near = Infinity;
  for (const l of lights) {
    const gate = l.on ? poolAt(minute, l.kind) * l.strength : 0;
    if (gate <= 0) continue;
    const r = POOL_RADIUS[l.kind][0] * TILE;
    const d = Math.hypot(x - l.x, (y - l.y) / SQUASH);
    if (d < TILE / 4 || d > r || d >= near) continue;
    near = d;
    const sun = poolSun(x - l.x, y - l.y, r, alpha, gate, d);
    const c = Math.round(r * ART);
    const level = paintedPoolTexel(Math.round(c + (x - l.x) * ART - 0.5), Math.round(c + (y - l.y) * ART - 0.5), c, r * ART);
    const lamp = PAINTED_LIGHTS[l.kind].lamp;
    best = sun && { ...sun, thick: NIGHT_THICK, soft: true, add: [lamp[0]! * gate * level, lamp[1]! * gate * level, lamp[2]! * gate * level] };
  }
  return best;
}

/** a small deterministic random */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('nightSun answers as the loop that made a sun for each light did', () => {
  it('is equal on random lights and feet, with the pools\' edges and each light\'s own foot among them', () => {
    const kinds = Object.keys(POOL_RADIUS) as LightKind[];
    const rand = rng(7);
    let held = 0;
    let none = 0;
    for (let round = 0; round < 40; round++) {
      const lights: Light[] = [];
      for (let i = 0; i < 14; i++) {
        lights.push({ kind: kinds[Math.floor(rand() * kinds.length)]!, x: rand() * 400, y: rand() * 300, strength: 0.4 + rand() * 0.6, on: rand() > 0.15, phase: 0 });
      }
      const layer = Object.create(LightLayer.prototype) as { lights: Light[]; nightSun(x: number, y: number, minute: number, alpha: number): Sun | undefined };
      layer.lights = lights;
      const feet: [number, number][] = [];
      for (let k = 0; k < 120; k++) feet.push([rand() * 440 - 20, rand() * 340 - 20]);
      for (const l of lights) {
        const r = POOL_RADIUS[l.kind][0] * TILE;
        // on the foot, a quarter tile off it, and on the rim along and down the ground, at and just over the reach
        feet.push([l.x, l.y], [l.x + TILE / 4, l.y], [l.x + r, l.y], [l.x + r + 1e-9, l.y], [l.x, l.y + r * SQUASH], [l.x, l.y + r * SQUASH * (1 + 1e-12)], [l.x - r * 0.7, l.y + r * 0.7 * SQUASH]);
      }
      for (const [x, y] of feet) {
        for (const minute of [1350, 1100]) {
          const want = before(lights, x, y, minute, 0.3);
          const got = layer.nightSun(x, y, minute, 0.3);
          expect(got).toEqual(want);
          if (want) held++;
          else none++;
        }
      }
    }
    // the check had both kinds of answer to compare
    expect(held).toBeGreaterThan(200);
    expect(none).toBeGreaterThan(200);
  });

  it('makes one sun for the feet in the reach of three lights, the nearest one\'s', () => {
    const layer = Object.create(LightLayer.prototype) as { lights: Light[]; nightSun(x: number, y: number, minute: number, alpha: number): Sun | undefined };
    // each nearer than the last, in the order the lights are held: the loop of before made a sun for every one of them
    layer.lights = [10, 7, 5].map((dx) => ({ kind: 'lamp' as LightKind, x: 100 - dx, y: 100, strength: 1, on: true, phase: 0 }));
    const made = vi.mocked(poolSun);
    made.mockClear();
    const got = layer.nightSun(100, 100, 1350, 0.3);
    expect(got).toBeDefined();
    expect(made).toHaveBeenCalledTimes(1);
    made.mockClear();
    expect(before(layer.lights, 100, 100, 1350, 0.3)).toEqual(got);
    expect(made).toHaveBeenCalledTimes(3);
  });
});
