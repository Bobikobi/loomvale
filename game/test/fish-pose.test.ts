import { describe, expect, test } from 'vitest';
import { fishPose, silhouettes } from '../src/fishing';

/** The way each sheet's fish faces as drawn, in radians. */
const DRAWN = { left: Math.PI, right: 0, up: -Math.PI / 2, down: Math.PI / 2 } as const;

describe('the trout under a fishing spot', () => {
  test('its sheet and its turn together face the way it swims, and the turn is never more than an eighth of a round', () => {
    for (let ms = 0; ms < 12_000; ms += 130) {
      for (const f of silhouettes(ms, { x: 0, y: 0 }, 2, 3)) {
        const { dir, turn } = fishPose(f.heading);
        expect(Math.abs(turn)).toBeLessThanOrEqual(Math.PI / 4 + 1e-9);
        expect(Math.cos(DRAWN[dir] + turn)).toBeCloseTo(Math.cos(f.heading), 9);
        expect(Math.sin(DRAWN[dir] + turn)).toBeCloseTo(Math.sin(f.heading), 9);
      }
    }
  });
  test('a hooked fish hangs head down under the float', () => {
    expect(fishPose(Math.PI / 2)).toEqual({ dir: 'down', turn: 0 });
  });
});
