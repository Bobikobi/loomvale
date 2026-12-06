/**
 * The pan limit of the big-tree browser test on a runner that draws in software (`game/e2e/pan-budget.ts`): the four reds of 06.12 (`pans at a median frame of
 * 166.7 ms, 83.4 ms at rest` and 166.7 against 100.0) must pass, and a pan that is a real regression must still fail on a fast and on a slow clock.
 */
import { describe, expect, it } from 'vitest';
import { TICK_MS, panBudget } from '../e2e/pan-budget';

describe('the big tree pan limit', () => {
  it('keeps the old limit on a clock that holds 20 frames a second', () => {
    expect(panBudget(TICK_MS)).toBe(50);
    expect(panBudget(30)).toBe(50);
    expect(panBudget(40)).toBe(60);
    expect(panBudget(50)).toBe(75);
  });

  it('passes the pans the CI runners made on 06.12', () => {
    for (const [pan, rest] of [[166.7, 83.4], [166.7, 100.0], [166.6, 100.1], [250.1, 316.6], [183.4, 150.1], [166.7, 150.0]] as const) {
      expect(pan, `${pan} against ${rest}`).toBeLessThanOrEqual(panBudget(rest));
    }
  });

  it('still fails a pan that is a real regression', () => {
    expect(100).toBeGreaterThan(panBudget(TICK_MS)); // a fast machine: six ticks for a pan frame
    expect(260).toBeGreaterThan(panBudget(83.4)); // a slow runner: three times its rest frame
    expect(400).toBeGreaterThan(panBudget(100));
    expect(panBudget(83.4)).toBeLessThan(83.4 * 2.5);
  });
});
