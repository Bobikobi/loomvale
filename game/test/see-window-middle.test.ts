/**
 * The see-through window lies on the figure as DRAWN. Beside a trunk the row the figure sorts by is lifted to the trunk's foot (world.ts sortCap), up to 15 art px over the drawn sole, and a window
 * hung from that row opened over the head and ended above the waist. Here the scene's own `windowMiddle` is asked with the row lifted and not.
 */
import { expect, test, vi } from 'vitest';
import { PaintedMount } from '../src/painted';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const ART = 4;
const SOLE = 100;

test('a trunk that lifts the row the figure sorts by does not lift the window', () => {
  const p = { y: SOLE, texture: { key: 'no-sheet' }, frame: { cutHeight: 128 }, displayHeight: 32 };
  const middle = (sortCap: number | undefined): number => {
    const self = Object.assign(Object.create(PaintedMount.prototype) as object, { figScale: () => 1, world: { sortCap } }) as unknown as { windowMiddle(q: unknown): number };
    return self.windowMiddle(p);
  };
  const open = middle(undefined);
  expect(open).toBeCloseTo(SOLE - 52 / 2 / ART);
  expect(middle(SOLE - 15 / ART)).toBe(open);
});
