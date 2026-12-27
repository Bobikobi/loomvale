/** The scene's own sort step (`sortPlayer`) through a jump: the row it answers in the air, beside a foot that would draw it up on the ground. */
import { expect, test, vi } from 'vitest';

import { FEET_TIE } from '../src/prop-depth';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});
/** her drawn soles under the sprite's ground point, world units: 44 art px under the body */
vi.mock('../src/kitart', async (real) => ({ ...(await real<object>()), feetBelow: () => 3 }));

type Point = [number, number];
const NEIGHBOUR = { x: 130, y: 210, r: 8 };

/** The rows (world units) she sorts by from `from` to `to`, one a frame: in a jump, or as if she walked the same line. */
function rows(from: Point, to: Point, jumps: boolean): number[] {
  const out: number[] = [];
  const player = { setDepth: (d: number) => { out.push(d - FEET_TIE); return player; }, get depth() { return (out.at(-1) ?? 0) + FEET_TIE; } };
  const body = { x: from[0], y: from[1] };
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, { player, body, session: {}, kitFeet: () => [NEIGHBOUR], hop: jumps ? { from, to } : null }) as unknown as { sortPlayer(): void; sortCap: number };
  for (let k = 0; k <= 24; k++) {
    body.x = from[0] + ((to[0] - from[0]) * k) / 24;
    body.y = from[1] + ((to[1] - from[1]) * k) / 24;
    scene.sortPlayer();
    // the window and the foot's cut read the row she is drawn at
    expect(Math.min(body.y / 4 + 11, scene.sortCap)).toBeCloseTo(out.at(-1)!, 0);
  }
  return out;
}

test('a jump past a foot keeps the row of its two ends, where a walk on the same line is drawn up beside it and let go', () => {
  const walk = rows([40, 200], [220, 200], false);
  expect([walk[0], Math.min(...walk), walk.at(-1)]).toEqual([61, 59.5, 61]);
  expect(new Set(rows([40, 200], [220, 200], true))).toEqual(new Set([61]));
});

test('a jump that ends against the foot takes its row from there, and one that starts there leaves it once', () => {
  const inward = rows([40, 200], [130, 200], true);
  expect([inward[0], inward.at(-1)]).toEqual([61, 59.5]);
  expect(inward.every((r, i) => i === 0 || r <= inward[i - 1]!)).toBe(true);
  const outward = rows([130, 200], [220, 200], true);
  expect([outward[0], outward.at(-1)]).toEqual([59.5, 61]);
  expect(outward.every((r, i) => i === 0 || r >= outward[i - 1]!)).toBe(true);
});
