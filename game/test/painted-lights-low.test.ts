/**
 * On a tier with no cast layer (Low, `?rich=none`) the figure and the kit's pieces still go into the lights pipeline (painted.ts afterCasters, 21.12): before, the
 * mount returned before them, so a body kept its drawn colours by day and was not darkened by the night's light as the ground is (the elder at 22:00 x2.3 the ground).
 */
import { describe, expect, it, vi } from 'vitest';

import { PaintedMount } from '../src/painted';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

function mount(cast: unknown, baseMode: boolean): { player: { lighting: boolean }; lightKit: ReturnType<typeof vi.fn>; applyLight: ReturnType<typeof vi.fn>; self: unknown } {
  const player = { lighting: false, setLighting(on: boolean) { this.lighting = on; return this; } };
  const lightKit = vi.fn();
  const applyLight = vi.fn();
  const self = { world: { cast, player }, baseMode, lightKit, applyLight, hold: new Set<string>(), leaners: [], sprites: [], spriteObj: [], trees: new Map(), woods: undefined, animal: undefined };
  return { player, lightKit, applyLight, self };
}

describe('the bodies take the hour\'s light on every tier (afterCasters)', () => {
  it('lights the figure and the kit, and applies the hour, with no cast layer', () => {
    const m = mount(undefined, true);
    (PaintedMount.prototype as unknown as { afterCasters(this: unknown): void }).afterCasters.call(m.self);
    expect(m.player.lighting).toBe(true);
    expect(m.lightKit).toHaveBeenCalledTimes(1);
    expect(m.applyLight).toHaveBeenCalledWith(true);
  });
  it('lights them with a cast layer as before, and lights no kit off the base', () => {
    const m = mount({ add: vi.fn() }, false);
    (PaintedMount.prototype as unknown as { afterCasters(this: unknown): void }).afterCasters.call(m.self);
    expect(m.player.lighting).toBe(true);
    expect(m.lightKit).not.toHaveBeenCalled();
    expect(m.applyLight).toHaveBeenCalledWith(true);
  });
});
