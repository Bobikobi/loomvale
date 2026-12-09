/**
 * The trial block's stand-in animal is a flat two-colour shape. The game plays the valley as the painted land (`base=1`), and it stood there on the
 * leftmost free tile, by the camp's reed bank: none is made in that mode. The trial pages keep it for the harness to walk.
 */
import { describe, expect, it, vi } from 'vitest';
import { PaintedMount } from '../src/painted';
import { presenceOf } from '../src/painted-presence';
import { PAINTED_DEFAULT } from '../src/trial';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

function standIn(baseMode: boolean): number {
  const sprite = vi.fn(() => ({ setScale: () => ({ setLighting: () => ({}) }) }));
  const self = { baseMode, world: { add: { sprite }, noCast: new Set() }, firstFree: () => [0, 0], showAnimal: () => {}, placeAnimal: () => {} };
  (PaintedMount.prototype as unknown as { buildStandIn(): void }).buildStandIn.call(self);
  return sprite.mock.calls.length;
}

describe('the stand-in animal of the painted trial block', () => {
  it('is not made in the valley the game plays', () => {
    expect(presenceOf(PAINTED_DEFAULT).base).toBe(true);
    expect(standIn(true)).toBe(0);
  });

  it('is still made on a trial page', () => {
    expect(standIn(false)).toBe(1);
  });
});
