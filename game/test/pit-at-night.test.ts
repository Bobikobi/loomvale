/** What the dark hides of a hazard on the ground (G30): the pit is drawn at every hour, the trap is lost after dark. */
import { expect, test, vi } from 'vitest';

import { hourOf, isNight } from '../../kernel/src/index';
import { WorldScene } from '../src/scenes/world';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

const b = loadBundle();
const day = b.params.day_length_ms;

/** The strength a hazard of this kind is drawn at, at an hour of the kernel's clock. */
function drawnAt(kind: 'pit' | 'trap', hour: number): number {
  const tick = Array.from({ length: 96 }, (_, i) => Math.floor((i * day) / 96)).find((t) => Math.floor(hourOf(b, t)) === hour)!;
  expect(isNight(b, tick), `${hour}:00`).toBe(hour >= 20 || hour < 5);
  let alpha = NaN;
  const scene = Object.assign(Object.create(WorldScene.prototype) as object, { b, hazards: [{ kind, spr: { setAlpha: (a: number) => { alpha = a; } } }] });
  (scene as unknown as { wolves: { showHazards(s: { tick: number }): void } }).wolves.showHazards({ tick });
  return alpha;
}

test.each([12, 20, 23, 4])('the pit is drawn at full strength at %i:00', (hour) => {
  expect(drawnAt('pit', hour)).toBe(1);
});

test('the trap shows by day and is lost in the dark', () => {
  expect(drawnAt('trap', 12)).toBe(1);
  for (const hour of [20, 23, 4]) expect(drawnAt('trap', hour)).toBe(0.12);
});
