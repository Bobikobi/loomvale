/**
 * A tree one can fell opens the see-through window as a painted crown does. By the lake's oak (body at 769,1546) the painted crown behind it opened and the oak's own crown stayed whole over the
 * head, so a body without a head stood there. Here the scene's own step is run over one kit tree and no piece of the painting.
 */
import { expect, test, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { HiddenBody } from '../src/see-hidden';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

interface Mask { sort: string; k: number; img: { scaleX: number; setScale(v: number): void }; padX: number; padY: number }

/** the figure stands at (0, 100), 52 art px tall; the tree's crown, solid, lies over its head and chest */
function land() {
  const points = Array.from({ length: 60 }, (_, i) => [(i % 5) * 4 - 8, Math.floor(i / 5) * 4.5] as const);
  const frame = { w: 160, h: 200 };
  const tree = { x: 0, y: 106, depth: 106, visible: true, alpha: 1, flipX: false, originX: 0.5, originY: 1, displayWidth: 40, displayHeight: 50, width: 160, height: 200, rotation: 0, frame };
  const crown = { w: 160, h: 200, d: Uint8Array.from({ length: 160 * 200 }, (_, i) => (i < 160 * 150 ? 1 : 0)) };
  const player = { x: 0, y: 100, depth: 100, visible: true, flipX: false, texture: { key: 'no-sheet' }, frame: { cutHeight: 128 }, displayHeight: 32 };
  const masks = new Map<object, Mask>();
  const places: [number, number, number][] = [];
  const self = Object.assign(Object.create(PaintedMount.prototype) as object, {
    world: { player, nodes: new Map([['oak', tree]]), fellTrees: new Set([tree]) },
    seeThrough: true, seeAmount: 0, sprites: [], spriteObj: [], cutSides: new Map(), standSee: new Map(), seeMasks: masks, treeSways: new Map(), seeTreeSize: new WeakMap(), hidden: new HiddenBody(), figPts: points, seeFade: 1,
    hasAlpha: () => true, soleOf: () => [0, 100], figScale: () => 1, figShare: () => 1, readBody: () => undefined, readMask: () => crown,
    addSeeMask: (s: object, sort: string) => {
      const m: Mask = { sort, k: 0, img: { scaleX: 1, setScale(v) { this.scaleX = v; } }, padX: 0, padY: 0 };
      masks.set(s, m);
      return m;
    },
    dropSeeMask: (s: object) => masks.delete(s),
    seeMaskAt: (_: Mask, x: number, y: number, a: number) => places.push([x, y, a]),
  }) as unknown as { stepSeeThrough(ms: number): void; hidden: HiddenBody; seeAmount: number };
  const step = (ms: number): void => {
    self.stepSeeThrough(ms);
    self.hidden.settle(points);
  };
  return { step, self, tree, masks, places, sways: (self as unknown as { treeSways: Map<object, object> }).treeSways };
}

test('the crown of a tree one can fell opens over whoever it hides, as leaves do, and closes again', () => {
  const { step, self, tree, masks, places } = land();
  for (let i = 0; i < 200; i++) step(16);
  const m = masks.get(tree);
  expect(m?.sort).toBe('leaves');
  expect(m?.k).toBe(1);
  expect(self.seeAmount).toBe(1);
  // on the figure's middle in the tree's own frame, a third of the leaves kept where it is deepest
  const [x, , a] = places.at(-1)!;
  expect(x).toBe(80);
  expect(a).toBeGreaterThan(0.5);
  expect(a).toBeLessThan(0.8);
  tree.depth = 90;
  for (let i = 0; i < 200; i++) step(16);
  expect(masks.size).toBe(0);
});

test('a tree felled under the window drops its mask at once: the filter was made for the frame it had', () => {
  const { step, tree, masks } = land();
  for (let i = 0; i < 200; i++) step(16);
  const standing = masks.get(tree);
  expect(standing).toBeDefined();
  Object.assign(tree, { width: 64, height: 40, displayWidth: 16, displayHeight: 10 });
  step(16);
  expect(masks.get(tree)).not.toBe(standing);
});

test('the window waits for a swaying crown to rest, and lets it sway again once it is out of the way', () => {
  const { step, tree, masks, sways } = land();
  const sway = { rest: false, share: 1, mesh: { drawn: true, setSee: () => undefined } };
  sways.set(tree, sway);
  step(16);
  step(16);
  expect(sway.rest).toBe(true);
  expect(masks.size).toBe(0);
  sway.share = 0;
  step(16);
  expect(masks.size).toBe(1);
  tree.depth = 90;
  for (let i = 0; i < 200; i++) step(16);
  expect(masks.size).toBe(0);
  expect(sway.rest).toBe(false);
});
