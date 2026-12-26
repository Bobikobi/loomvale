import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type * as Phaser from 'phaser';
import { afterEach, expect, test, vi } from 'vitest';
import { frameTime } from '../src/frame-time';

const require = createRequire(import.meta.url);
// Phaser exports its bundle. Load these modules from the same installed package.
const phaserSrc = join(dirname(require.resolve('phaser')), '../src');
const TimeStep = require(join(phaserSrc, 'core/TimeStep.js')) as typeof Phaser.Core.TimeStep;

afterEach(() => {
  vi.unstubAllGlobals();
});

test.each([
  { hz: 120, cap: 60 },
  { hz: 240, cap: 120 },
  { hz: 60, cap: 30 },
  { hz: 120, cap: 0 },
])('$hz Hz, cap $cap: two seconds of wall time advance the world by two seconds', ({ hz, cap }) => {
  vi.stubGlobal('window', { performance: { now: () => 0 }, requestAnimationFrame: () => 1 });
  const loop = new TimeStep({} as Phaser.Game, { limit: cap, smoothStep: false });
  let advanced = 0;
  let steps = 0;
  loop.start(() => {
    const elapsed = frameTime(loop);
    if (!cap) expect(elapsed).toBe(loop.rawDelta);
    advanced += elapsed;
    steps++;
  });
  // Keep the made clock just above the cap boundary to avoid floating-point ties there.
  const interval = 1000 / hz + 1e-9;
  for (let i = 1; i <= hz * 2; i++) {
    if (cap) loop.stepLimitFPS(i * interval);
    else loop.step(i * interval);
  }
  expect(steps).toBe((cap || hz) * 2);
  expect(advanced).toBeCloseTo(2000, 5);
});
