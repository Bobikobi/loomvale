import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { PLANTED_STEP, STRIDE_POSES_PER_S, type Stride, strideOn } from '../src/clips.js';
import { walkCap } from '../src/wild-motion.js';

const file = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url));
const { params } = JSON.parse(file('content/core/params.json').toString()) as {
  params: { walk_step_ms: { value: number }; wild: { think_ms: { value: number } }; hazard: { predator: { pace_ms: { value: number } } } };
};

/** Art px a second the paws push back over `ms` of a body drawn at `pace` art px a second, 60 frames a second. */
function pawSpeed(step: number, pace: number, ms = 3000): number {
  let s: Stride | undefined;
  for (let now = 0; now <= ms; now += 1000 / 60) s = strideOn(s, [(pace * now) / 1000 / 4, 0], now, step, 0.25);
  return (s!.poses * step) / (ms / 1000);
}

const { map } = JSON.parse(file('content/core/map.json').toString()) as { map: { creatures: { kinds: Record<string, { fight?: { pace_ms: number }; behaviour?: unknown }> } } };

// art px a second on the ground: a tile is 64 art px
const think = params.wild.think_ms.value;
const PACES: readonly [string, string, number][] = [
  ["the hunting wolf's walk", 'core/wolf', 64000 / params.hazard.predator.pace_ms.value],
  ["the fighting wolf's walk", 'core/wolf', 64000 / map.creatures.kinds['core/wolf']!.fight!.pace_ms],
  ['a deer, one tile a think', 'core/roe', 64000 / think],
  ['a deer, two tiles a think', 'core/roe', 128000 / think],
];

describe("a walking animal's paws hold the ground", () => {
  test.each(PACES)('%s: paw speed within a tenth of ground speed', (_name, kind, pace) => {
    expect(Math.abs(pawSpeed(PLANTED_STEP[kind]!, pace) / pace - 1)).toBeLessThanOrEqual(0.1);
  });

  test('a body that stands keeps its pose, and one placed far off does not run its legs through', () => {
    let s = strideOn(undefined, [0, 0], 0, 6, 0.25);
    s = strideOn(s, [3, 0], 200, 6, 0.25);
    const walked = s.poses;
    expect(walked).toBeCloseTo(2);
    expect(strideOn(s, [3, 0], 400, 6, 0.25).poses).toBe(walked);
    expect(strideOn(s, [900, 0], 400, 6, 0.25).poses).toBe(walked);
  });

  test('the steps were measured on these drawings: a redrawn walk is measured again', () => {
    const sha = (n: string) => createHash('sha256').update(file(`content/kit/core/creatures/${n}_walk_left.png`)).digest('hex').slice(0, 16);
    expect({ wolf: sha('wolf'), roe: sha('roe') }).toMatchInlineSnapshot(`
      {
        "roe": "36e2900d751cb8a8",
        "wolf": "a7175b04b7d71309",
      }
    `);
  });
});

// the rule behind the drawn-speed cap: no sheet may bring the slide back
const NO_PLANTED_FOOT: Readonly<Record<string, string>> = {
  'core/hare': 'a bounding gait: its walk sheet gives 9 foot links, too few for a stance (DECISIONS 2026-12-15)',
  'core/sparrow': 'it hops on both feet together: one ground cluster a pose',
  'core/crow': 'it hops on both feet together: one ground cluster a pose',
  'core/trout': 'it swims: no planted foot',
};

describe("a wild kind's drawn walk is capped to what its paws hold", () => {
  test.each(Object.keys(PLANTED_STEP))('%s: the walk cap is set and is no more than paw step x the pose cap', (kind) => {
    const cap = walkCap(kind);
    expect(cap).toBeDefined();
    expect(cap! * 64).toBeLessThanOrEqual(PLANTED_STEP[kind]! * STRIDE_POSES_PER_S + 1e-9);
  });

  test('every wild kind with a behaviour has a planted step (so a cap), or is listed above with its reason', () => {
    const wild = Object.entries(map.creatures.kinds).filter(([, k]) => k.behaviour).map(([id]) => id);
    expect(wild.filter((id) => !(id in PLANTED_STEP) && !(id in NO_PLANTED_FOOT))).toEqual([]);
  });

  test('the scene passes the cap to the chaser on a walk, and a hit or an aim reads the kernel place, never the drawn body', () => {
    const scene = file('game/src/scenes/wildlife.ts').toString();
    expect(scene).toMatch(/chase\([^)]*walking \? walkCap\(a\.kind\) : undefined\)/);
    const shown = scene.slice(scene.indexOf('  shown(near'), scene.indexOf('\n  }\n', scene.indexOf('  shown(near')));
    expect(shown.length).toBeGreaterThan(100);
    expect(shown).not.toMatch(/\.body|\.aim|bodyAt/);
    expect(shown).toMatch(/wildDrawnAt/);
  });
});
