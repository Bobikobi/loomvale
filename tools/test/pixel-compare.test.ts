import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';
import { compareRuns, diffPixels, judge, parseArgs, PixelRunError, rgba, SCENES, STEPPED_CLOCK, type SceneResult } from '../src/pixel-compare';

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
    expect(parseArgs(['--a', 'x', '--b', 'y'])).toEqual({ a: 'x', b: 'y', frames: 30, scenes: ['a', 'b', 'c'], control: false });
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
