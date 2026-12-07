/**
 * The pace of the valley walk (`game/e2e/frame-pace.ts`): the hitch count and the p95 share are read from the run's own median, so
 * a runner that draws in software (a median frame of 80 to 300 ms) is not read as a fault, while a walk whose p95 runs away from its
 * median, or that holds a frame over twice its median, still fails. The absolute ceiling (no frame over 50 ms) is the owner's bar for
 * a real phone, not a CI gate.
 */
import { describe, expect, it } from 'vitest';
import { HITCH_MULTIPLE, P95_SHARE, median, paceOf, paceText } from '../e2e/frame-pace';

/** `n` frames of `ms` each, with the frame times `at` growing by the interval (the recorder's own layout). */
function frames(n: number, ms: number): { times: number[]; at: number[] } {
  const times = Array.from({ length: n }, () => ms);
  const at: number[] = [];
  let t = 0;
  for (const v of times) at.push((t += v));
  return { times, at };
}

describe('the valley walk pace', () => {
  it('reads a steady walk at 60 Hz as ok, with no hitch and the p95 at the median', () => {
    const p = paceOf(frames(120, 1000 / 60).times);
    expect(p.median).toBeCloseTo(16.7, 1);
    expect(p.p95).toBeCloseTo(16.7, 1);
    expect(p.p99).toBeCloseTo(16.7, 1);
    expect(p.hitches).toBe(0);
    expect(p.p95Share).toBeCloseTo(1, 2);
    expect(p.ok).toBe(true);
  });

  it('does not read a slow runner as a fault: a steady software runner at 80 ms a frame is ok', () => {
    const p = paceOf(frames(120, 80).times);
    expect(p.median).toBe(80);
    expect(p.hitches).toBe(0);
    expect(p.p95Share).toBeCloseTo(1, 2);
    expect(p.ok).toBe(true);
  });

  it('counts a frame over twice the median as a hitch and fails the walk', () => {
    const { times } = frames(120, 16);
    times[60] = 16 * HITCH_MULTIPLE + 1; // one frame over twice the median
    const p = paceOf(times);
    expect(p.hitches).toBe(1);
    expect(p.ok).toBe(false);
  });

  it('fails a walk whose p95 runs past 1.5x the median even with no single hitch', () => {
    // eighty frames at 10 ms and twenty at 17 ms: median 10, p95 17 (1.7x), and no frame over twice the median (20)
    const p = paceOf([...Array.from({ length: 80 }, () => 10), ...Array.from({ length: 20 }, () => 17)]);
    expect(p.median).toBe(10);
    expect(p.p95).toBe(17);
    expect(p.hitches).toBe(0);
    expect(p.p95Share).toBeCloseTo(P95_SHARE + 0.2, 2);
    expect(p.ok).toBe(false);
  });

  it('drops the warm-up second before it reads the pace', () => {
    const { times, at } = frames(120, 16);
    at[0] = 0;
    at[1] = 500;
    times[0] = 2000; // a 2 s hitch on the first recorded frame, inside the warm-up
    times[1] = 2000;
    const cold = paceOf(times, at);
    expect(cold.hitches).toBe(0);
    expect(cold.ok).toBe(true);
    // the same two frames outside the warm-up are hitches
    const warm = paceOf(times, at, 0);
    expect(warm.hitches).toBe(2);
    expect(warm.ok).toBe(false);
  });

  it('is empty-safe: no frames read as a median of 0 and no hitch', () => {
    expect(paceOf([])).toEqual({ median: 0, p95: 0, p99: 0, hitches: 0, p95Share: 1, ok: true });
  });
});

describe('the median and the pace line', () => {
  it('is the middle value for an odd count and the mean of the two middle ones for an even count', () => {
    expect(median([])).toBe(0);
    expect(median([5])).toBe(5);
    expect(median([1, 2, 9])).toBe(2);
    expect(median([10, 12, 30, 32])).toBe(21);
  });

  it('names the hitches and the p95 share on one line', () => {
    expect(paceText({ median: 16.7, p95: 17, p99: 20, hitches: 0, p95Share: 1.02, ok: true })).toBe('pace p99=20 hitches=0 p95=1.02x median ok');
    expect(paceText({ median: 16.7, p95: 30, p99: 60, hitches: 3, p95Share: 1.8, ok: false })).toBe('pace p99=60 hitches=3 p95=1.8x median over');
  });
});
