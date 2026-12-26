import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type * as Phaser from 'phaser';
import { afterEach, expect, test, vi } from 'vitest';
import { frameTime, watchFrameTime } from '../src/frame-time';

const require = createRequire(import.meta.url);
// Phaser exports its bundle. Load these modules from the same installed package.
const phaserSrc = join(dirname(require.resolve('phaser')), '../src');
const TimeStep = require(join(phaserSrc, 'core/TimeStep.js')) as typeof Phaser.Core.TimeStep;
const EventEmitter = require(join(phaserSrc, 'events/EventEmitter.js')) as typeof Phaser.Events.EventEmitter;

afterEach(() => {
  vi.unstubAllGlobals();
});

function madeLoop(cap: number, onStep: (loop: Phaser.Core.TimeStep) => void) {
  const clock = { now: 0 };
  vi.stubGlobal('window', {
    performance: { now: () => clock.now },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });
  const loop = new TimeStep({} as Phaser.Game, { limit: cap, smoothStep: false });
  const events = new EventEmitter();
  watchFrameTime({ loop, events });
  const start = () => loop.start(() => {
    events.emit('prestep');
    onStep(loop);
  });
  const tick = (now: number) => {
    clock.now = now;
    loop.raf.callback(now);
  };
  start();
  return { clock, loop, events, start, tick };
}

test.each([
  { hz: 120, cap: 60 },
  { hz: 240, cap: 120 },
  { hz: 60, cap: 30 },
  { hz: 120, cap: 0 },
])('$hz Hz, cap $cap: two seconds of wall time advance the world by two seconds', ({ hz, cap }) => {
  let advanced = 0;
  let steps = 0;
  const { tick } = madeLoop(cap, (loop) => {
    const elapsed = frameTime(loop);
    if (!cap) expect(elapsed).toBe(loop.rawDelta);
    advanced += elapsed;
    steps++;
  });
  // Keep the made clock just above the cap boundary to avoid floating-point ties there.
  const interval = 1000 / hz + 1e-9;
  for (let i = 1; i <= hz * 2; i++) tick(i * interval);
  expect(steps).toBe((cap || hz) * 2);
  expect(advanced).toBeCloseTo(2000, 5);
});

test('focus, resume and loop restarts discard gaps in a capped clock', () => {
  const samples: number[] = [];
  const { clock, loop, events, start, tick } = madeLoop(60, (loop) => samples.push(frameTime(loop)));
  tick(20);

  clock.now = 1900;
  loop.focus();
  events.emit('focus');
  tick(1910);
  tick(1920);

  loop.pause();
  clock.now = 3100;
  loop.resume();
  events.emit('resume');
  tick(3110);
  tick(3120);

  loop.stop();
  clock.now = 4400;
  start();
  tick(4410);
  tick(4420);

  loop.sleep();
  clock.now = 6000;
  loop.wake();
  tick(6020);

  expect(samples).toEqual([20, 20, 20, 20, 0, 20]);
});
