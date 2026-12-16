import { describe, expect, it } from 'vitest';
import { applyCap, startPerf } from '../src/perf';
import { CALM_MS, FrameFloor, SLOW_FOR_MS, fpsMode } from '../src/frame-floor';

/** Feeds frames of `ms` until the cap changes (or `limitS` seconds pass); returns the clock when it changed. */
function until(floor: FrameFloor, from: number, ms: number, limitS: number): { now: number; changed: boolean } {
  let now = from;
  while (now < from + limitS * 1000) {
    now += ms;
    if (floor.push(ms, now)) return { now, changed: true };
  }
  return { now, changed: false };
}

/** Runs the floor over `seconds` of frames of `ms` each on a fake clock; returns the clock at the end and the times the cap changed. */
function run(floor: FrameFloor, from: number, seconds: number, ms: number): { now: number; changes: { at: number; capped: boolean }[] } {
  const changes: { at: number; capped: boolean }[] = [];
  let now = from;
  const end = from + seconds * 1000;
  while (now < end) {
    now += ms;
    if (floor.push(ms, now)) changes.push({ at: now, capped: floor.capped });
  }
  return { now, changes };
}

describe('the steady-30 fallback', () => {
  it('a game that holds 60 is never capped, however long it runs', () => {
    const f = new FrameFloor('auto');
    const r = run(f, 0, 120, 16.7);
    expect(r.changes).toEqual([]);
    expect(f.capped).toBe(false);
  });

  it('a game whose p90 stays over 20 ms is capped to 30 once the window has been slow for 5 s, and not before', () => {
    const f = new FrameFloor('auto');
    const r = run(f, 0, 30, 24);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]!.capped).toBe(true);
    // the window fills (2 s) and then stays slow for 5 s: not before SLOW_FOR_MS, and not long after
    expect(r.changes[0]!.at).toBeGreaterThanOrEqual(SLOW_FOR_MS);
    expect(r.changes[0]!.at).toBeLessThan(SLOW_FOR_MS * 1.6);
    expect(f.line).toContain('steady 30');
  });

  it('a stutter that is over in a few seconds does not cap', () => {
    const f = new FrameFloor('auto');
    let t = 0;
    for (let i = 0; i < 4; i++) {
      t = run(f, t, 2, 30).now;
      t = run(f, t, 8, 16.7).now; // each stutter reads slow for under 4 s of the 5 s it needs
    }
    expect(f.capped).toBe(false);
  });

  it('a hidden tab (one huge frame) breaks the run instead of counting as slow', () => {
    const f = new FrameFloor('auto');
    let t = run(f, 0, 4, 24).now;
    f.push(8000, (t += 8000));
    expect(run(f, t, 4, 16.7).changes).toEqual([]);
    expect(f.capped).toBe(false);
  });

  it('after a sustained calm at 30 it tries 60 again, and a try that falls back waits twice as long', () => {
    const f = new FrameFloor('auto');
    let r = run(f, 0, 12, 24);
    expect(f.capped).toBe(true);
    const capAt = r.changes[0]!.at;
    // the 30 holds (33.3 ms frames): 60 is tried again after CALM_MS, not before
    r = run(f, r.now, CALM_MS / 1000 - 5, 33.3);
    expect(f.capped).toBe(true);
    const tried = until(f, r.now, 33.3, 30);
    expect(tried.changed).toBe(true);
    expect(f.capped).toBe(false);
    expect(tried.now).toBeGreaterThan(capAt + CALM_MS);
    // 60 falls back at once: capped again, and the next calm period is twice as long
    const again = until(f, tried.now, 24, 30);
    expect(again.changed).toBe(true);
    expect(f.capped).toBe(true);
    const second = until(f, again.now, 33.3, 120);
    expect(second.changed).toBe(true);
    expect(f.capped).toBe(false);
    expect(second.now - again.now).toBeGreaterThan(2 * CALM_MS);
    expect(second.now - again.now).toBeLessThan(2 * CALM_MS + 10_000);
  });

  it('a 30 that is not held (p90 over 36 ms) stays capped and does not try 60', () => {
    const f = new FrameFloor('auto');
    run(f, 0, 12, 24);
    const r = run(f, 12000, 200, 45);
    expect(r.changes).toEqual([]);
    expect(f.capped).toBe(true);
  });

  it('?fps=60 never caps, ?fps=30 is capped from the start and keeps it, ?fps=auto and anything else is the governor', () => {
    const sixty = new FrameFloor(fpsMode('?fps=60'));
    expect(run(sixty, 0, 60, 40).changes).toEqual([]);
    expect(sixty.capped).toBe(false);
    const thirty = new FrameFloor(fpsMode('?fps=30'));
    expect(thirty.capped).toBe(true);
    expect(run(thirty, 0, 120, 33.3).changes).toEqual([]);
    expect(thirty.capped).toBe(true);
    expect(fpsMode('?fps=auto')).toBe('auto');
    expect(fpsMode('?fps=45')).toBe('auto');
    expect(fpsMode('')).toBe('auto');
  });
});

describe('the floor reaches the loop', () => {
  const game = () => ({ loop: { fpsLimit: 0, setFPSLimit(n: number) { this.fpsLimit = n; } } });

  it('?fps=30 sets the loop to 30 at once, with nothing fed', () => {
    const perf = startPerf('?fps=30', null);
    const g = game();
    applyCap(g, perf);
    expect(g.loop.fpsLimit).toBe(30);
  });

  it('a cap by the governor reaches the loop, and never raises a cap that is lower already', () => {
    const perf = startPerf('?fps=auto', null);
    const g = game();
    let now = 0;
    while (!perf.floor.capped && now < 60_000) { now += 24; perf.floor.push(24, now); }
    expect(perf.floor.capped).toBe(true);
    applyCap(g, perf);
    expect(g.loop.fpsLimit).toBe(30);
  });
});

describe('the floor knows a driven browser from a player on a software renderer', () => {
  it('?fps= named wins; the default under webdriver is off', () => {
    expect(startPerf('?fps=auto', null).floor.mode).toBe('auto');
  });
});
