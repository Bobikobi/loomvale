import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';
import { BISECT_LEVELS, compareRuns, diffPixels, FREEZE_HOLDS, FROZEN_CLOCK, gridOf, judge, parseArgs, PixelRunError, rgba, SCENES, STEPPED_CLOCK, type SceneResult } from '../src/pixel-compare';

/** a w x h picture of one colour, as a PNG */
function png(w: number, h: number, fill: [number, number, number, number], dots: [number, number][] = []): Buffer {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) p.data.set(fill, i * 4);
  for (const [x, y] of dots) p.data.set([fill[0] ^ 1, fill[1], fill[2], fill[3]], (y * w + x) * 4);
  return PNG.sync.write(p);
}

describe('counting the differing pixels', () => {
  test('equal pictures differ in 0 pixels', () => {
    expect(diffPixels(rgba(png(8, 8, [10, 20, 30, 255])).data, rgba(png(8, 8, [10, 20, 30, 255])).data)).toBe(0);
  });
  test('one channel off by one in 3 pixels is 3 pixels', () => {
    const a = rgba(png(8, 8, [10, 20, 30, 255])).data;
    const b = rgba(png(8, 8, [10, 20, 30, 255], [[0, 0], [3, 4], [7, 7]])).data;
    expect(diffPixels(a, b)).toBe(3);
  });
  test('alpha counts too', () => {
    expect(diffPixels(rgba(png(2, 2, [1, 2, 3, 255])).data, rgba(png(2, 2, [1, 2, 3, 254])).data)).toBe(4);
  });
  test('pictures of two sizes are refused, not compared', () => {
    expect(() => diffPixels(rgba(png(2, 2, [0, 0, 0, 255])).data, rgba(png(3, 2, [0, 0, 0, 255])).data)).toThrow(PixelRunError);
  });
  test('the frames of two recordings are compared one to one', () => {
    const a = [png(4, 4, [5, 5, 5, 255]), png(4, 4, [5, 5, 5, 255])];
    const b = [png(4, 4, [5, 5, 5, 255]), png(4, 4, [5, 5, 5, 255], [[1, 1], [2, 2]])];
    expect(compareRuns(a, b)).toEqual([0, 2]);
    expect(() => compareRuns(a, [b[0]!])).toThrow(PixelRunError);
  });
});

describe('the verdict', () => {
  const eq: SceneResult = { scene: 'a', ab: [0, 0, 0] };
  test('0 on every frame is equal', () => {
    const v = judge([eq, { scene: 'b', ab: [0, 0] }]);
    expect(v.code).toBe(0);
    expect(v.lines.at(-1)).toBe('EQUAL: 0 wrong pixels');
  });
  test('one wrong pixel on one frame of one scene is different, without a control', () => {
    const v = judge([eq, { scene: 'b', ab: [0, 1, 0] }]);
    expect(v.code).toBe(1);
    expect(v.lines.at(-1)).toBe('DIFFERENT');
  });
  test('with a control, B may differ as much as A does from itself, frame by frame, and no more', () => {
    expect(judge([{ scene: 'a', ab: [4, 0, 2], aa: [5, 1, 2] }]).code).toBe(0);
    expect(judge([{ scene: 'a', ab: [4, 3, 2], aa: [5, 1, 2] }]).code).toBe(1);
  });
  test('a noisy picture that is equal within its control says so, and is not called exactly equal', () => {
    expect(judge([{ scene: 'a', ab: [1], aa: [1] }]).lines.at(-1)).toContain('within the control');
  });
});

describe('the command line', () => {
  test('two builds are needed', () => {
    expect(parseArgs(['--a', 'x'])).toMatch(/bad use/);
  });
  test('the scenes are the sweep\'s three, and an unknown one is refused', () => {
    expect(SCENES.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(parseArgs(['--a', 'x', '--b', 'y', '--scenes', 'a,z'])).toMatch(/scenes are/);
  });
  test('frames must be a whole number', () => {
    expect(parseArgs(['--a', 'x', '--b', 'y', '--frames', '2.5'])).toMatch(/whole number/);
  });
  test('the defaults', () => {
    expect(parseArgs(['--a', 'x', '--b', 'y'])).toEqual({ a: 'x', b: 'y', frames: 30, scenes: ['a', 'b', 'c'], control: false, bisect: false });
    expect(parseArgs(['--a', 'x', '--b', 'y', '--control', '--max-load', '3', '--scenes', 'b'])).toMatchObject({ control: true, maxLoad: 3, scenes: ['b'] });
  });
  test('an unknown flag is bad use', () => {
    expect(parseArgs(['--a', 'x', '--b', 'y', '--what'])).toMatch(/unknown --what/);
  });
});

describe('the stepped clock', () => {
  test('runs the queued callbacks once a step, with the time growing by exactly the step', () => {
    const seen: number[] = [];
    const win: Record<string, unknown> = {};
    // the clock's own source, run against a window of our own
    new Function('window', 'performance', `return ${STEPPED_CLOCK.replace(/window\./g, 'window.')}`)(win, { now: () => 1000 });
    const raf = win.requestAnimationFrame as (cb: (t: number) => void) => number;
    const step = win.__step as (d: number) => number;
    raf((t) => seen.push(t));
    expect(step(16)).toBe(1);
    raf((t) => seen.push(t));
    expect(step(16)).toBe(1);
    expect(step(16)).toBe(0);
    expect(seen).toEqual([1016, 1032]);
  });
});

describe('the frozen clock', () => {
  /** the clock run against a window and a performance of our own; `real` is what the laptop's own clock says */
  function boot(real: () => number): { win: Record<string, unknown>; perf: { now: () => number }; date: { now: () => number } } {
    const win: Record<string, unknown> = { __reseed: (n: number) => ((win.seeds as number[]) ??= []).push(n) };
    const perf = { now: real };
    const date = { now: () => 5_000_000 };
    new Function('window', 'performance', 'Date', `return ${FROZEN_CLOCK}`)(win, perf, date);
    return { win, perf, date };
  }

  test('performance.now and Date.now follow the step, not the laptop', () => {
    let lap = 1000;
    let first = true;
    // the first call is the page's own start (the clock's base); after it the laptop's clock runs on its own
    const slow = boot(() => (first ? ((first = false), 1000) : (lap += 7)));
    const fast = boot(() => 1000);
    for (const c of [slow, fast]) (c.win.__step as (d: number) => number)(16);
    // the same virtual time whatever the real clock did between the calls
    expect(slow.perf.now()).toBeCloseTo(fast.perf.now() - 0, 6);
    expect(slow.date.now()).toBe(fast.date.now());
  });

  test('a loop that waits for a budget in milliseconds ends, after the same number of calls on every run', () => {
    const run = (): number => {
      const c = boot(() => 1000);
      (c.win.__step as (d: number) => number)(16);
      const until = c.perf.now() + 1;
      let n = 0;
      do n++;
      while (c.perf.now() < until);
      return n;
    };
    expect(run()).toBe(run());
    expect(run()).toBeGreaterThan(1000);
  });

  test('the random seed is set again at every step from the step number', () => {
    const c = boot(() => 1000);
    const step = c.win.__step as (d: number) => number;
    step(16);
    step(16);
    expect(c.win.seeds).toEqual([0, 1]);
  });

  test('the callbacks get the virtual time of the step', () => {
    const c = boot(() => 2000);
    const seen: number[] = [];
    (c.win.requestAnimationFrame as (cb: (t: number) => void) => number)((t) => seen.push(t));
    (c.win.__step as (d: number) => number)(16);
    expect(seen).toEqual([1e7 + 16]);
  });
});

describe('freeze flags and the bisect', () => {
  test('--freeze takes the clock and every lever of FREEZE_HOLDS', () => {
    const a = parseArgs(['--a', 'x', '--b', 'y', '--freeze']);
    expect(typeof a).toBe('object');
    expect((a as { freeze?: { clock: boolean; holds: string[] } }).freeze).toEqual({ clock: true, holds: [...FREEZE_HOLDS] });
  });

  test('--hold alone holds the levers and leaves the clock', () => {
    const a = parseArgs(['--a', 'x', '--b', 'y', '--hold', 'air,wind']) as { freeze?: { clock: boolean; holds: string[] } };
    expect(a.freeze).toEqual({ clock: false, holds: ['air', 'wind'] });
  });

  test('--bisect needs one build only, and no flag leaves the old way', () => {
    expect((parseArgs(['--a', 'x', '--bisect']) as { b: string; bisect: boolean }).bisect).toBe(true);
    expect((parseArgs(['--a', 'x', '--b', 'y']) as { freeze?: unknown }).freeze).toBeUndefined();
  });

  test('the bisect goes from nothing held up to everything, one lever a level', () => {
    expect(BISECT_LEVELS[0]!.freeze).toBeUndefined();
    expect(BISECT_LEVELS.at(-1)!.freeze).toEqual({ clock: true, holds: [...FREEZE_HOLDS] });
    expect(BISECT_LEVELS.length).toBe(FREEZE_HOLDS.length + 2);
  });

  test('gridOf counts the differing pixels by region of the frame', () => {
    const a = rgba(png(8, 8, [10, 10, 10, 255]));
    const b = rgba(png(8, 8, [10, 10, 10, 255], [[0, 0], [1, 0], [7, 7]]));
    const g = gridOf(a, b);
    expect(g[0]).toBe(2);
    expect(g[15]).toBe(1);
    expect(g.reduce((x, y) => x + y, 0)).toBe(3);
  });
});
