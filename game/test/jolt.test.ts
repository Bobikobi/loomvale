/** What the camera does for an event: danger jolts, a success never does (DECISIONS.md, 2026-10-18). */
import { describe, expect, test } from 'vitest';

import type { GameEvent } from '@game/kernel';
import { HURT_EDGE, SUCCESS_LIGHT_MS, edgeAlpha, joltOf, shakeIntensity } from '../src/jolt';

const ev = (e: object): GameEvent => e as GameEvent;

describe('joltOf', () => {
  test('a wound flashes red and shakes, with or without motion', () => {
    for (const motion of [true, false]) {
      const j = joltOf(ev({ e: 'hurt' }), motion);
      expect(j?.flash).toBeDefined();
      expect(j?.shake).toBeDefined();
    }
  });

  test('a wound is an edge tint of 100-150 ms: clear in the middle, at most 0.35 at the edge, never a full-screen flash', () => {
    for (const motion of [true, false]) {
      const ms = joltOf(ev({ e: 'hurt' }), motion)?.flash?.ms ?? 0;
      expect(ms).toBeGreaterThanOrEqual(100);
      expect(ms).toBeLessThanOrEqual(150);
    }
    expect(edgeAlpha(0)).toBe(0);
    expect(edgeAlpha(HURT_EDGE.clear)).toBe(0);
    for (let d = 0; d <= 1; d += 0.01) expect(edgeAlpha(d)).toBeLessThanOrEqual(0.35);
    expect(edgeAlpha(HURT_EDGE.corner)).toBeCloseTo(0.35, 9);
    // the middle of the picture does not change: alpha 0 over its whole middle
    for (let d = 0; d <= 0.25; d += 0.01) expect(edgeAlpha(d)).toBe(0);
  });

  test('a shake moves the picture by the share of the screen it names, and by one game px at the least', () => {
    // the engine throws the picture intensity * width * zoom * zoom screen px, and one game px is `zoom` screen px
    const thrown = (zoom: number, intensity: number) => shakeIntensity(intensity, zoom, 1920) * 1920 * zoom * zoom;
    for (const zoom of [1, 3]) expect(thrown(zoom, 0.005)).toBeCloseTo(0.005 * 1920, 9);
    for (const intensity of [0.002, 0.003, 0.005]) expect(thrown(12, intensity)).toBeCloseTo(12, 9);
    expect(shakeIntensity(0.005, 0, 1920)).toBe(0.005);
  });

  test('being seen jolts, and is left out under reduced motion', () => {
    expect(joltOf(ev({ e: 'seen' }), true)?.shake).toBeDefined();
    expect(joltOf(ev({ e: 'seen' }), false)).toBeUndefined();
  });

  test('no success moves the camera or flashes the screen', () => {
    const successes = [{ e: 'restore' }, { e: 'build' }, { e: 'quest', state: 'done' }, { e: 'level' }, { e: 'gain' }, { e: 'discover' }];
    for (const s of successes) for (const motion of [true, false]) expect(joltOf(ev(s), motion)).toBeUndefined();
  });

  test('the light on a made thing lasts at most a second', () => {
    expect(SUCCESS_LIGHT_MS).toBeLessThanOrEqual(1000);
  });
});
