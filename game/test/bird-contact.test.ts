import { describe, expect, it } from 'vitest';
import { creatureCapH, hasFaceLimit, hideShareOf, isSmallBird } from '../src/painted-blades-core';

describe('the sparrow and the crow in the grass rule (owner 16.12)', () => {
  it('is for a sparrow and a crow, whatever the view, and for no other creature or prop', () => {
    for (const view of ['front', 'back', 'left', 'right']) {
      expect(isSmallBird(`core/base-kit:creatures/sparrow_idle_${view}`)).toBe(true);
      expect(isSmallBird(`core/base-kit:creatures/crow_idle_${view}`)).toBe(true);
    }
    for (const key of ['core/base-kit:creatures/hare_alert_left', 'core/base-kit:creatures/wolf_idle_front', 'core/base-kit:creatures/crowned_idle_left', 'core/base-kit:props/rock_small', 'figure']) expect(isSmallBird(key)).toBe(false);
  });
  it('caps a bird by its share alone, where a wolf is held under its muzzle', () => {
    const bird = 'core/base-kit:creatures/sparrow_idle_front';
    const wolf = 'core/base-kit:creatures/wolf_idle_front';
    expect(hasFaceLimit(bird)).toBe(false);
    expect(creatureCapH(bird, 9, 1.1)).toBeCloseTo(9 * hideShareOf(bird), 5);
    expect(creatureCapH(wolf, 40, 5)).toBeLessThanOrEqual(5);
    expect(creatureCapH(wolf, 40, undefined)).toBeCloseTo(40 * hideShareOf(wolf), 5);
  });
});
