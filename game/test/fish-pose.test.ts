import { describe, expect, test } from 'vitest';
import { fishPose, fishScare, restartFishScare, silhouettes } from '../src/fishing';

/** The way each sheet's fish faces as drawn, in radians. */
const DRAWN = { left: Math.PI, right: 0, up: -Math.PI / 2, down: Math.PI / 2 } as const;

describe('the trout under a fishing spot', () => {
  test('the inner trout rejoins before the outer trout', () => {
    const spot = { x: 64, y: 64 };
    const scare = fishScare(spot, { x: 0, y: 64 }, 64, 0)!;
    const firstBack = 4100;
    const orbit = silhouettes(firstBack, spot, 2, 3);
    const returning = silhouettes(firstBack, spot, 2, 3, undefined, scare);
    expect(returning[0]).toEqual(orbit[0]);
    expect(returning[1]!.x).toBeGreaterThan(orbit[1]!.x);
    const next = restartFishScare(fishScare(spot, { x: 96, y: 64 }, 64, firstBack)!, scare, 2);
    const restarted = silhouettes(firstBack, spot, 2, 3, undefined, next);
    expect(restarted[1]!.x).toBeCloseTo(returning[1]!.x);
    expect(silhouettes(firstBack + 800, spot, 2, 3, undefined, next)[1]!.x).toBeLessThan(spot.x);
  });

  test('the nearby fish swim away and smoothly rejoin their orbit', () => {
    const spot = { x: 16, y: 16 };
    const start = 1_000;
    const scare = fishScare(spot, { x: 0, y: 16 }, 16, start);
    expect(scare).toBeDefined();
    const orbit = (ms: number) => silhouettes(ms, spot, 2, 3);
    const startled = (ms: number) => silhouettes(ms, spot, 2, 3, undefined, scare);
    expect(startled(start)).toEqual(orbit(start));
    expect(startled(start + 1_000)[0]!.x).toBeGreaterThan(orbit(start + 1_000)[0]!.x + 4);
    expect(startled(start + 5_000)).toEqual(orbit(start + 5_000));
    for (let ms = start; ms < start + 5_000; ms += 10) {
      for (const [i, fish] of startled(ms).entries()) {
        const next = startled(ms + 10)[i]!;
        expect(Math.hypot(next.x - fish.x, next.y - fish.y)).toBeLessThan(0.5);
      }
    }
  });

  test('distant fish keep circling and a hooked fish stays under the float', () => {
    const spot = { x: 16, y: 16 };
    const distant = fishScare(spot, { x: 100, y: 16 }, 16, 0);
    expect(distant).toBeUndefined();
    expect(silhouettes(0, spot, 1, 0, undefined, distant)).toEqual([{ x: 20, y: 16, heading: Math.PI / 2 }]);
    const scare = fishScare(spot, spot, 16, 0);
    const float = { x: 15, y: 15 };
    const [hooked, free] = silhouettes(1_000, spot, 2, 3, float, scare);
    expect(hooked).toEqual({ x: 15, y: 17, heading: Math.PI / 2 });
    expect(free).not.toEqual(silhouettes(1_000, spot, 2, 3)[1]);
  });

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
