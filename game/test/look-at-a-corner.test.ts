/** What the figure turns to when work begins on a thing: its side by the four-way facing, and a thing at the tile's corner along the diagonal. The scene's own method. */
import { expect, test, vi } from 'vitest';

import { WorldScene } from '../src/scenes/world';
import type { Facing8 } from '../src/walking';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => {
      if (key === 'prototype') return target.prototype;
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === 'then' || key === Symbol.iterator) return undefined;
      return stub;
    },
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : target[key] ?? stub,
    has: () => true,
  });
});

interface Turned { look: Facing8; faceTile: (s: object, at: { x: number; y: number }) => void; lookOf: (s: object) => Facing8 }

/** The four-way facing and the drawn look after work began on a thing `dx`, `dy` tiles off, the figure drawn `before` until then. */
function turnedTo(dx: number, dy: number, before: Facing8): [string, Facing8] {
  const scene = Object.create(WorldScene.prototype) as unknown as Turned;
  scene.look = before;
  const s = { pos: [5, 5], facing: 'down' };
  scene.faceTile(s, { x: 5 + dx, y: 5 + dy });
  return [s.facing, scene.lookOf(s)];
}

test.each([
  [-1, 1, 'left', 'down_left'], [-1, -1, 'left', 'up_left'], [1, 1, 'right', 'down_right'], [1, -1, 'right', 'up_right'],
] as const)('a thing at the corner %i,%i is looked at along the diagonal, whatever the look was', (dx, dy, facing, look) => {
  for (const before of ['down', 'up', 'left', 'right', 'up_left', 'down_right'] as const) expect(turnedTo(dx, dy, before)).toEqual([facing, look]);
});

test.each([[-1, 0, 'left'], [1, 0, 'right'], [0, -1, 'up'], [0, 1, 'down']] as const)('a thing straight at the side %i,%i is faced as before', (dx, dy, facing) => {
  for (const before of ['down', 'up', 'left', 'right'] as const) expect(turnedTo(dx, dy, before)).toEqual([facing, facing]);
});

test('a thing under the feet turns nobody', () => {
  expect(turnedTo(0, 0, 'down_left')).toEqual(['down', 'down_left']);
});
