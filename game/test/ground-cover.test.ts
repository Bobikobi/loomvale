/**
 * What stands over a thing on the ground (painted.ts coverOf), for its halo. A piece drawn row by row keeps its own sprite under her, so its rectangles in front are asked
 * on their own: a wall of that kind gives no halo through it.
 */
import { expect, test, vi } from 'vitest';
import { letsHaloThrough } from '../src/ground-halo';
import { PaintedMount } from '../src/painted';
import bundle from '../src/generated/bundle.json';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const points = Array.from({ length: 15 }, (_, k): [number, number] => [k, 0]);

/** the mount as `coverOf` reads it, with one piece of `kind` drawn row by row over the first `n` points */
const cover = (kind: string, n: number) => {
  const piece = { o: { i: 1 }, spr: { visible: true, alpha: 1, depth: 0, getData: () => kind } };
  const self = {
    origin: [0, 0],
    sprites: [],
    spriteObj: [],
    stand: {
      shown: () => [piece],
      depthOf: () => 40,
      covered: (_i: number, land: unknown[], _depth: number, hidden: { mark(k: number): void }) => land.slice(0, n).forEach((_p, k) => hidden.mark(k)),
    },
  };
  return PaintedMount.prototype.coverOf.call(self as unknown as PaintedMount, points, 3, []);
};

test('a wall drawn row by row hides a thing whole, a crown lets the halo through, and a little of either hides nothing', () => {
  expect([cover('ruin', 8), cover('oak', 8), cover('bush', 8), cover('ruin', 4)]).toEqual([{ depth: 40, leaves: false }, { depth: 40, leaves: true }, { depth: 40, leaves: true }, undefined]);
});

test('a body that stands in front (a rock, a person) hides a thing as a wall does', () => {
  const mask = { d: new Uint8Array(15).fill(1), w: 15, h: 1 };
  const rock = { frame: {}, depth: 40, visible: true, alpha: 1, x: 0, y: 0, displayWidth: 15, displayHeight: 1, originX: 0, originY: 0, flipX: false };
  const self = { origin: [0, 0], sprites: [], spriteObj: [], maskSoon: () => mask };
  expect(PaintedMount.prototype.coverOf.call(self as unknown as PaintedMount, points, 3, [], [rock as never])).toEqual({ depth: 40, leaves: false });
});

test('a bush, a herb or a reed one gathers lets the halo through as a painted bush does, and a stone hides it', () => {
  const nodes = Object.entries(bundle.resources as unknown as Record<string, { tool?: string; sprite: string }>);
  const through = nodes.filter(([, node]) => letsHaloThrough(node)).map(([id]) => id);
  expect(through).toEqual(expect.arrayContaining(['core/berry-bushes', 'core/bell-bushes', 'core/wild-herbs', 'core/sun-herbs', 'core/bank-herbs', 'core/moon-reeds', 'core/reed-bank', 'core/oak-trees']));
  expect(through).not.toContain('core/river-stones');
  expect(letsHaloThrough(undefined)).toBe(false);
  // asked as the scene asks: a node that lets it through goes into the first list, any other into the second
  const mask = { d: new Uint8Array(15).fill(1), w: 15, h: 1 };
  const spr = { frame: {}, depth: 40, visible: true, alpha: 1, x: 0, y: 0, displayWidth: 15, displayHeight: 1, originX: 0, originY: 0, flipX: false } as never;
  const self = { origin: [0, 0], sprites: [], spriteObj: [], maskSoon: () => mask } as unknown as PaintedMount;
  const behind = (id: string) => (through.includes(id) ? PaintedMount.prototype.coverOf.call(self, points, 3, [spr]) : PaintedMount.prototype.coverOf.call(self, points, 3, [], [spr]));
  expect(behind('core/berry-bushes')).toEqual(cover('bush', 15));
  expect([behind('core/berry-bushes'), behind('core/river-stones')]).toEqual([{ depth: 40, leaves: true }, { depth: 40, leaves: false }]);
});

test('a body whose picture is being read leaves the question open, and one behind the thing or out of reach does not', () => {
  const wolf = { frame: {}, depth: 40, visible: true, alpha: 1, x: 0, y: 0, displayWidth: 15, displayHeight: 1, originX: 0, originY: 0, flipX: false };
  const self = { origin: [0, 0], sprites: [], spriteObj: [], unread: false, maskSoon: () => void (self.unread = true) };
  const ask = (body: object) => PaintedMount.prototype.coverOf.call(self as unknown as PaintedMount, points, 3, [], [body as never]);
  expect([ask(wolf), ask({ ...wolf, depth: 2 }), ask({ ...wolf, x: 100 })]).toEqual(['unread', undefined, undefined]);
});
