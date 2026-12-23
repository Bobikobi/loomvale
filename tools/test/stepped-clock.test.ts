import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

import { FROZEN_CLOCK, MOVING_HOLDS, SEEDED_RANDOM, STEP_MS } from '../src/stepped-clock';

/** A page stand-in: the globals the clock replaces, and `window` as the context itself. */
/* eslint-disable @typescript-eslint/no-explicit-any -- the page's globals have no types here */
type Ctx = Record<string, any>;
function page(): Ctx {
  const ctx: Ctx = { performance: { now: () => 12345 }, Date: { now: () => 99 }, Math: Object.create(Math) };
  ctx.window = ctx;
  ctx.requestAnimationFrame = () => 0;
  return ctx;
}

describe('the stepped clock: a frame is a step of game time and nothing else', () => {
  test('callbacks run once per step with the virtual time, and never between steps', () => {
    const ctx = page();
    runInNewContext(FROZEN_CLOCK, ctx);
    const seen: number[] = [];
    const frame = (now: number): void => {
      seen.push(now);
      ctx.requestAnimationFrame(frame);
    };
    ctx.requestAnimationFrame(frame);
    expect(seen).toEqual([]);
    ctx.__step(STEP_MS);
    ctx.__step(STEP_MS);
    ctx.__step(STEP_MS);
    expect(seen.length).toBe(3);
    expect(seen[1]! - seen[0]!).toBeCloseTo(STEP_MS, 6);
    expect(seen[2]! - seen[1]!).toBeCloseTo(STEP_MS, 6);
  });

  test('performance.now and Date.now do not depend on the real time: two pages give the same readings', () => {
    const read = (realNow: number): number[] => {
      const ctx = page();
      ctx.performance.now = () => realNow;
      ctx.Date.now = () => realNow * 1000;
      runInNewContext(FROZEN_CLOCK, ctx);
      const out: number[] = [];
      for (let i = 0; i < 3; i++) {
        ctx.__step(STEP_MS);
        out.push(ctx.performance.now(), ctx.performance.now(), ctx.Date.now());
      }
      return out;
    };
    expect(read(5)).toEqual(read(987654));
  });

  test('a loop that waits for a budget in milliseconds still ends, after the same count of calls', () => {
    const ctx = page();
    runInNewContext(FROZEN_CLOCK, ctx);
    const spin = (): number => {
      const end = ctx.performance.now() + 0.5;
      let n = 0;
      while (ctx.performance.now() < end) n++;
      return n;
    };
    ctx.__step(STEP_MS);
    const a = spin();
    ctx.__step(STEP_MS);
    expect(spin()).toBe(a);
    expect(a).toBeGreaterThan(0);
  });

  test('the seeded random repeats from a step number', () => {
    const ctx = page();
    runInNewContext(SEEDED_RANDOM, ctx);
    const a = [ctx.Math.random(), ctx.Math.random()];
    ctx.__reseed(0);
    ctx.__reseed(7);
    const b = [ctx.Math.random(), ctx.Math.random()];
    ctx.__reseed(7);
    const c = [ctx.Math.random(), ctx.Math.random()];
    expect(c).toEqual(b);
    expect(b).not.toEqual(a);
  });

  test('the layers held while counting are named, and the air (the rain, the fireflies) is not one of them', () => {
    expect(MOVING_HOLDS).toEqual(['wind', 'water', 'fog', 'cloud']);
  });
});
