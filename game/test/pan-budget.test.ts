/**
 * The pan limit of the big-tree browser test on a runner that draws in software (`game/e2e/pan-budget.ts`): the four reds of 06.12 (`pans at a median frame of
 * 166.7 ms, 83.4 ms at rest` and 166.7 against 100.0) must pass, and a pan that is a real regression must still fail on a fast and on a slow clock.
 */
import { describe, expect, it } from 'vitest';
import { PAN_DRAW_HOLD_MS, TICK_MS, panBudget, panFailure } from '../e2e/pan-budget';

describe('the big tree pan limit', () => {
  it.each([[49.9, 100.0], [50.0, 166.7]])('passes the 12.12 software sample with %s ms at rest and %s ms panning', (rest, pan) => {
    expect(panFailure(rest, pan, 5, false)).toBeUndefined();
  });

  it('still fails on software when the draw takes twice its hold and the pacing is steady', () => {
    expect(panFailure(50, 50, PAN_DRAW_HOLD_MS * 2, false)).toBe('a pan draw of the big tree took 60 ms');
  });

  it('fails when the pan records no draw time', () => {
    expect(panFailure(50, 50, NaN, false)).toBe('the big tree pan did not record a draw time');
  });

  it('still holds frame pacing when explicitly running with a GPU', () => {
    expect(panFailure(TICK_MS, 100, 5, true)).toContain('limit 50.0 ms');
    expect(panFailure(TICK_MS, 50, PAN_DRAW_HOLD_MS, true)).toBeUndefined();
  });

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

  it('stays bounded on the slowest runners and steps once, at 50 ms', () => {
    expect(panBudget(316.6)).toBeCloseTo(316.6 + TICK_MS * 8, 5); // 450 ms, under the 475 of the old rule
    expect(panBudget(83.4)).toBeCloseTo(83.4 * 2 + TICK_MS * 2, 5);
    expect(panBudget(50)).toBe(75);
    expect(panBudget(50.1)).toBeGreaterThan(125);
    expect(600).toBeGreaterThan(panBudget(316.6));
    for (let rest = 51; rest < 400; rest += 7) expect(panBudget(rest)).toBeLessThanOrEqual(rest + TICK_MS * 8 + 1e-9);
  });

  it('still fails a pan that is a real regression', () => {
    expect(100).toBeGreaterThan(panBudget(TICK_MS)); // a fast machine: six ticks for a pan frame
    expect(260).toBeGreaterThan(panBudget(83.4)); // a slow runner: three times its rest frame
    expect(400).toBeGreaterThan(panBudget(100));
    expect(panBudget(83.4)).toBeLessThan(83.4 * 2.5);
  });
});
