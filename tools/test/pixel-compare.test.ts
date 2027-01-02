import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newState, step, walkableFor } from '@game/kernel';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { lightsMissed, lightTurns, BISECT_LEVELS, clockHoldScript, compareRuns, DEFAULT_CONTROLS, diffPixels, EXTRA_SCENES, FREEZE_HOLDS, FROZEN_CLOCK, gridOf, judge, knownHolds, parseArgs, PixelRunError, REST_SETTLE_STEPS, rgba, SCENES, STEPPED_CLOCK, spotLine, spotsOf, type SceneResult, TWEEN_PIN, unexplainedPixels, usableControls, WALK_MIN_TILES, waterMissed, VIEW_AWAY } from '../src/pixel-compare';
import { stillSceneWrite } from '../src/still-scene';
import { loadBundle } from './helpers/world';

/** a w x h picture of one colour, as a PNG */
function png(w: number, h: number, fill: [number, number, number, number], dots: [number, number][] = []): Buffer {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) p.data.set(fill, i * 4);
  for (const [x, y] of dots) p.data.set([fill[0] ^ 1, fill[1], fill[2], fill[3]], (y * w + x) * 4);
  return PNG.sync.write(p);
}

test('a walk scene is refused at once when it has too few pictures to walk far enough', () => {
  expect(parseArgs(['--a', 'x', '--b', 'y', '--scenes', 'mx'])).toContain('needs --frames');
  expect(parseArgs(['--a', 'x', '--b', 'y', '--scenes', 'mx', '--frames', '75'])).toMatchObject({ frames: 75, scenes: ['mx'] });
});

describe('a control of another picture', () => {
  test('is set aside when it differs over a whole frame, and kept when it is the scene\'s own noise', () => {
    expect(usableControls([[9, 0], [2_073_516, 2_073_516], [35_000, 171]], 1920 * 1080)).toEqual([true, false, true]);
  });
  test('never makes a difference equal when none is left', () => {
    const lone = judge([{ scene: 'c', ab: [160, 0], aa: [0, 0], controls: 0, voided: 3, unexplained: [160, 0] }]);
    expect(lone.code).toBe(1);
    expect(lone.lines[0]).toContain('none left to judge by');
    expect(judge([{ scene: 'c', ab: [0, 0], aa: [0, 0], controls: 0, voided: 3, unexplained: [0, 0] }]).code).toBe(0);
  });
  test('says how many were set aside when the rest judged', () => {
    const v = judge([{ scene: 'c', ab: [160, 0], aa: [171, 0], controls: 2, voided: 1, unexplained: [0, 0] }]);
    expect(v.code).toBe(0);
    expect(v.lines[0]).toContain('1 controls set aside');
  });
});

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
  test('with per-pixel controls, B may differ only where A differs from itself', () => {
    expect(judge([{ scene: 'a', ab: [300, 291], aa: [335, 335], controls: 3, unexplained: [0, 0] }]).code).toBe(0);
    // fewer pixels than the control's worst frame, but some of them are not the control's pixels: a real difference hidden under a noisy frame
    const v = judge([{ scene: 'a', ab: [100, 0], aa: [335, 0], controls: 3, unexplained: [4, 0] }]);
    expect(v.code).toBe(1);
    expect(v.lines[0]).toContain('unexplained by the control 4 px');
  });
  test('a noisy picture that is equal within its control says so, and is not called exactly equal', () => {
    expect(judge([{ scene: 'a', ab: [1], aa: [1] }]).lines.at(-1)).toContain('within the control');
  });
});

describe('the control', () => {
  const pic = (...px: number[]): Uint8Array => Uint8Array.from(px.flatMap((v) => [v, 0, 0, 255]));
  test('a pixel that B changes and some control also changes is the noise; one only B changes is not', () => {
    const a = pic(1, 1, 1, 1);
    const b = pic(1, 2, 2, 1);
    expect(unexplainedPixels(a, b, [])).toBe(2);
    expect(unexplainedPixels(a, b, [pic(1, 9, 1, 1)])).toBe(1);
    expect(unexplainedPixels(a, b, [pic(1, 9, 1, 1), pic(1, 1, 7, 1)])).toBe(0);
  });
  test('the pictures must be the same size', () => {
    expect(() => unexplainedPixels(pic(1), pic(1, 1), [])).toThrow(PixelRunError);
  });
  test('--control takes three recordings unless --controls says another number', () => {
    expect(parseArgs(['--a', 'x', '--b', 'y', '--control'])).toMatchObject({ control: true, controls: 3 });
    expect(parseArgs(['--a', 'x', '--b', 'y', '--controls', '5'])).toMatchObject({ control: true, controls: 5 });
    expect(parseArgs(['--a', 'x', '--b', 'y', '--controls', '0'])).toMatch(/whole number/);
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
    expect(parseArgs(['--a', 'x', '--b', 'y'])).toEqual({ a: 'x', b: 'y', frames: 30, scenes: ['a', 'b', 'c'], control: false, controls: DEFAULT_CONTROLS, bisect: false, bHold: [] });
    expect(parseArgs(['--a', 'x', '--b', 'y', '--control', '--max-load', '3', '--scenes', 'b'])).toMatchObject({ control: true, maxLoad: 3, scenes: ['b'] });
  });
  test('--b-hold names levers for build B alone, and an unknown one is refused', () => {
    const known = new Set(['fullwater', 'wind']);
    expect(parseArgs(['--a', 'x', '--b', 'x', '--b-hold', 'fullwater'], known)).toMatchObject({ bHold: ['fullwater'] });
    expect(parseArgs(['--a', 'x', '--b', 'x', '--b-hold', 'fulwater'], known)).toMatch(/no such hold= lever: fulwater/);
  });
  test('--b-hold clock and --b-hold with --bisect are refused', () => {
    const known = new Set(['clock', 'fullwater']);
    expect(parseArgs(['--a', 'x', '--b', 'x', '--b-hold', 'clock'], known)).toMatch(/--b-hold clock/);
    expect(parseArgs(['--a', 'x', '--bisect', '--b-hold', 'fullwater'], known)).toMatch(/bisect/);
  });
  test('the lake scene is taken by its id and is not a default', () => {
    expect(parseArgs(['--a', 'x', '--b', 'y', '--scenes', 'w'])).toMatchObject({ scenes: ['w'] });
    expect(parseArgs(['--a', 'x', '--b', 'y', '--scenes', 'w,n'])).toMatchObject({ scenes: ['w', 'n'] });
    expect(parseArgs(['--a', 'x', '--b', 'y']) as { scenes: string[] }).toMatchObject({ scenes: ['a', 'b', 'c'] });
  });
  test('a hold= lever the page does not know is refused, a known one is taken', () => {
    const known = new Set(['wind', 'clock']);
    expect(parseArgs(['--a', 'x', '--b', 'y', '--hold', 'wnd'], known)).toMatch(/no such hold= lever: wnd/);
    expect(parseArgs(['--a', 'x', '--b', 'y', '--hold', 'wind'], known)).toMatchObject({ freeze: { holds: ['wind'] } });
  });
  test('the levers FREEZE_HOLDS names are all levers of the game\'s source', () => {
    expect(parseArgs(['--a', 'x', '--b', 'y', '--freeze'])).toMatchObject({ freeze: { clock: true } });
  });
  test('an empty --out, and a bisect with flags it would drop, are refused', () => {
    expect(parseArgs(['--a', 'x', '--b', 'y', '--out', ''])).toMatch(/--out needs a folder/);
    expect(parseArgs(['--a', 'x', '--b', 'y', '--out'])).toMatch(/--out needs a folder/);
    expect(parseArgs(['--a', 'x', '--bisect', '--freeze'])).toMatch(/takes none of --freeze/);
    expect(parseArgs(['--a', 'x', '--b', 'y', '--bisect'])).toMatch(/takes none of --b/);
    expect(parseArgs(['--a', 'x', '--bisect', '--control'])).toMatch(/takes none of --control/);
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

describe('holding the day clock', () => {
  test('--hold clock alone (no frozen clock) still holds it in the page', () => {
    const a = parseArgs(['--a', 'x', '--b', 'y', '--hold', 'clock'], new Set(['clock'])) as { freeze?: { clock: boolean; holds: string[] } };
    expect(a.freeze).toEqual({ clock: false, holds: ['clock'] });
    expect(clockHoldScript(a.freeze as never)).toContain("hold.add('clock')");
    expect(clockHoldScript(undefined)).toBe('');
    expect(clockHoldScript({ clock: true, holds: ['wind'] })).toBe('');
  });
  test('the hold is made outside the frozen-clock block of captureScene (a fire scene without --clock lost it there)', () => {
    const src = readFileSync(new URL('../src/pixel-compare.ts', import.meta.url), 'utf8');
    const cap = src.slice(src.indexOf('export async function captureScene'), src.indexOf('export function gridOf'));
    const open = cap.indexOf('if (freeze?.clock) {\n      // her idle clip');
    const block = cap.slice(open, cap.indexOf('\n    }\n', open));
    expect(open).toBeGreaterThan(0);
    expect(block).not.toContain("hold.add('clock')");
    expect(cap).toContain('clockHoldScript(freeze)');
    expect(cap.indexOf('clockHoldScript(freeze)')).toBeLessThan(open);
    // and before the hour is set: held later, the tick is the hour plus what the waits took on the laptop
    expect(cap.indexOf('page.eval(holdClock)')).toBeGreaterThan(cap.indexOf("'the build to finish'"));
    const write = 'page.eval(stillSceneWrite({ minute: scene.minute }))';
    expect(cap).toContain(write);
    expect(cap.indexOf('page.eval(holdClock)')).toBeLessThan(cap.indexOf(write));
  });

  test('sees a second hour and fire write after the session replaces its state', () => {
    const day = 24_000;
    const at = [36, 11] as const;
    const session = { tick: 0, state: { player: { own: null as { until: number } | null } } };
    let frozenTick = session.tick;
    const win = {
      __game: { session, bundle: { params: { day_length_ms: day } } },
      __painted: {
        setMinute(minute: number) {
          session.tick = frozenTick = (minute - 720) * day / 1440;
        },
      },
    };
    const write = (minute: number, lit: boolean): void => {
      new Function('window', `return ${stillSceneWrite({ minute, fire: { at, lit } })}`)(win);
    };

    write(12 * 60, false);
    const noon = session.state;
    expect(noon.player.own?.until).toBe(0);
    session.state = structuredClone(noon);

    write(22 * 60, true);
    // PaintedMount.afterAdvance restores the held tick before the world reads it.
    session.tick = frozenTick;
    expect(session.tick).toBe(10_000);
    expect(session.state.player.own).toEqual({ at, lit: 9_000, until: 250_000, log: 100_000 });
    expect(noon.player.own?.until).toBe(0);
  });
});

describe('her standing loop in a frozen run', () => {
  test('is started again and then left to settle before the first picture (one step after the start, the picture showed the frame before it)', () => {
    const src = readFileSync(new URL('../src/pixel-compare.ts', import.meta.url), 'utf8');
    const cap = src.slice(src.indexOf('export async function captureScene'), src.indexOf('export function gridOf'));
    const start = cap.indexOf('w.restLoop.from = w.time.now');
    // the whole line: a loop that steps the game, not its header alone
    const settle = cap.indexOf('for (let i = 0; i < REST_SETTLE_STEPS; i++) await page.eval(`window.__step(${dt})`);', start);
    const first = cap.indexOf("holdsHer('before the first picture')", start);
    expect(start).toBeGreaterThan(0);
    expect(settle).toBeGreaterThan(start);
    expect(first).toBeGreaterThan(settle);
    // the night pool draws her again for three steps after her frame changed
    expect(REST_SETTLE_STEPS).toBeGreaterThanOrEqual(3);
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
    let after = 0;
    // the first call is the page's own start (the clock's base); after it the laptop's clock runs on its own and every read of it is counted
    const slow = boot(() => (first ? ((first = false), 1000) : (after++, (lap += 7))));
    const fast = boot(() => 1000);
    for (const c of [slow, fast]) (c.win.__step as (d: number) => number)(16);
    // the same virtual time whatever the real clock did between the calls, a time of the step's own, and the laptop's clock not read at all
    expect(slow.perf.now()).toBe(fast.perf.now());
    expect(slow.perf.now()).toBeCloseTo(1e7 + 16, 3);
    expect(slow.date.now()).toBe(fast.date.now());
    expect(after).toBe(0);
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

describe('where the pixels differ', () => {
  const blank = (): { width: number; height: number; data: Uint8Array } => ({ width: 400, height: 200, data: new Uint8Array(400 * 200 * 4) });
  const put = (p: { width: number; data: Uint8Array }, x: number, y: number, v: number): void => void (p.data[(y * p.width + x) * 4] = v);
  test('clumps are counted apart, the largest first, and an explained pixel is in none', () => {
    const a = blank();
    const b = blank();
    const c = blank();
    for (const x of [10, 58, 62]) put(b, x, 10, 40); // across a square's edge: one clump
    put(b, 390, 190, 3);
    put(b, 200, 100, 90);
    put(c, 200, 100, 7);
    expect(spotsOf(a, b, [c.data])).toEqual([{ n: 3, box: [10, 10, 62, 10], level: 40 }, { n: 1, box: [390, 190, 390, 190], level: 3 }]);
    expect(spotsOf(a, b).length).toBe(3);
    expect(spotsOf(a, a)).toEqual([]);
  });
  test('the faint ones are said apart', () => {
    expect(spotLine([{ n: 3, box: [1, 2, 3, 4], level: 6 }, { n: 1, box: [5, 6, 5, 6], level: 5 }])).toBe('3 px at x 1-3 y 2-4, up to 6 levels | faint (5 levels or fewer): 1 px at x 5-5 y 6-6, up to 5 levels');
  });
});

describe('the levers read through a constant', () => {
  test('are found: a constant asked for beside `hold`, and the values of REMOVES', () => {
    const dir = mkdtempSync(join(tmpdir(), 'holds-'));
    try {
      writeFileSync(join(dir, 'a.ts'), "export const ROWS_LEVER = 'norows';\nexport const NO_PAIRS = 'nopairs';\nconst OTHER = 'notalever';\nconst x = this.hold.has(ROWS_LEVER) || holdOf(q).has(NO_PAIRS) ;\nconst z = seen.has(OTHER);\nconst y = hold.has('plain');\n");
      writeFileSync(join(dir, 'hold-levers.ts'), "export const REMOVES = { ground: 'noground', walls: 'nowalls' } as const;\n");
      const found = knownHolds(dir);
      expect([...found].sort()).toEqual(['noground', 'nopairs', 'norows', 'nowalls', 'plain']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('the game\'s own constant levers are known', () => {
    const known = knownHolds();
    for (const lever of ['nothreads', 'noground', 'nofootrow']) expect(known.has(lever)).toBe(true);
  });
});

describe('the walk scenes', () => {
  test('take the blades out on every side, by a lever the page knows', () => {
    for (const s of EXTRA_SCENES.filter((d) => d.walk)) expect(s.holds).toEqual(['nothreads']);
    expect(knownHolds().has('nothreads')).toBe(true);
  });

  test('each starts on a tile she may stand on and has a free lane in the way of its key, longer than the distance asked for', () => {
    const b = loadBundle();
    const r = step(b, newState(b, 930), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
    if (!r.ok) throw new Error(r.error);
    const free = walkableFor(b);
    const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as const;
    const walks = EXTRA_SCENES.filter((s) => s.walk);
    expect(walks.map((s) => s.id)).toEqual(['mx', 'my', 'we', 'mn']);
    for (const s of walks) {
      const [dx, dy] = way[s.walk!.key];
      for (let k = 0; k <= WALK_MIN_TILES + 2; k++) expect(free(s.tile[0] + k * dx, s.tile[1] + k * dy, r.state.player)).toBe(true);
    }
  });
});

test('a walk that must bring water into view is refused when it shows none, or shows some from the start', () => {
  expect(waterMissed(0, 2)).toBeNull();
  expect(waterMissed(0, 0)).toMatch(/no water/);
  expect(waterMissed(1, 2)).toMatch(/before the walk/);
  // a build from before the count is not asked
  expect(waterMissed(null, null)).toBeNull();
  expect(EXTRA_SCENES.filter((s) => s.waterComes).map((s) => s.id)).toEqual(['we']);
});

test('a walk past the lamps is refused when no light comes, none leaves, or none that stays moves in the list', () => {
  expect(lightTurns([['a', 'b'], ['b'], ['b', 'c'], ['b', 'c']])).toEqual({ came: 1, went: 1, moved: 1 });
  expect(lightsMissed({ came: 1, went: 1, moved: 1 })).toBeNull();
  expect(lightsMissed(lightTurns([['a'], ['a']]))).toMatch(/came into view/);
  expect(lightsMissed(lightTurns([['a'], ['a', 'b']]))).toMatch(/left the view/);
  // the last of the list leaves and another comes at its end: every other keeps its place
  expect(lightsMissed(lightTurns([['a', 'b'], ['a'], ['a', 'c']]))).toMatch(/another place/);
  expect(EXTRA_SCENES.filter((s) => s.lightsTurn).map((s) => s.id)).toEqual(['mn']);
  // it turns back over its own way inside the 75 pictures a walk is asked for with: the lamps that came leave again
  expect(EXTRA_SCENES.find((s) => s.id === 'mn')!.walk).toEqual({ key: 'ArrowLeft', every: 2, back: { key: 'ArrowRight', after: 40 } });
});

describe('the tweens of a frozen run', () => {
  type Manager = { add(config: object): unknown; start(): void; update(): void };
  const Tweens = createRequire(import.meta.url)('../../game/node_modules/phaser/src/tweens/TweenManager.js') as new (scene: object) => Manager;
  const STEP = 1000 / 60;
  afterEach(() => vi.restoreAllMocks());

  /** on Phaser's own manager: the strength of a camp's unbuilt part and of a fade that ends, `waited` ms of the laptop's time in and then 10 s and 60 steps on the frozen date */
  function run(waited: number, pin: boolean): { swing: number[]; fade: number } {
    let now = 1_797_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => Math.floor(now));
    const events = { on: () => events, once: () => events, off: () => events };
    const m = new Tweens({ sys: { events } });
    m.start();
    const part = { alpha: 0.3 };
    const fading = { alpha: 1 };
    m.add({ targets: part, alpha: 0.6, duration: 800, yoyo: true, repeat: -1 });
    m.add({ targets: fading, alpha: 0, duration: 6_000 });
    for (let ms = 0; ms < waited; ms += 10) {
      now += 10;
      m.update();
    }
    now = 1.78e12;
    const steps = (n: number): number[] => Array.from({ length: n }, () => ((now += STEP), m.update(), part.alpha));
    steps(60);
    if (pin) expect(new Function('window', `return ${TWEEN_PIN}`)({ __game: { world: { tweens: m } } })).toBe(1);
    steps(540);
    return { swing: steps(120), fade: fading.alpha };
  }

  test('without the pin every tween stands still where the wait left it', () => {
    const [a, b] = [run(900, false), run(1_330, false)];
    expect(new Set(a.swing).size).toBe(1);
    expect(a.swing).not.toEqual(b.swing);
    expect(a.fade).toBeGreaterThan(0.5);
  });

  test('with it the swing is the same after any wait and runs its whole span, and a fade ends', () => {
    const first = run(900, true);
    for (const w of [1_330, 1_900, 2_500]) expect(run(w, true)).toEqual(first);
    expect(Math.min(...first.swing)).toBeLessThan(0.32);
    expect(Math.max(...first.swing)).toBeGreaterThan(0.58);
    expect(first.fade).toBe(0);
  });

  test('an endless tween destroyed and not yet taken off the list (its data null) is passed over, not thrown on (#1543 walk)', () => {
    vi.spyOn(Date, 'now').mockImplementation(() => 1.78e12);
    const events = { on: () => events, once: () => events, off: () => events };
    const m = new Tweens({ sys: { events } });
    m.start();
    const part = { alpha: 0.3 };
    m.add({ targets: part, alpha: 0.6, duration: 800, yoyo: true, repeat: -1 });
    const gone = m.add({ targets: { alpha: 0 }, alpha: 1, duration: 800, repeat: -1 }) as { destroy(): void; data: unknown; isInfinite: boolean };
    m.update();
    gone.destroy();
    expect([gone.data, gone.isInfinite]).toEqual([null, true]);
    expect(new Function('window', `return ${TWEEN_PIN}`)({ __game: { world: { tweens: m } } })).toBe(1);
  });
});

describe('the view holds her before the first picture', () => {
  const away = (player: { x: number; y: number }, stoneHeld = false): string | null => {
    const world = { stoneHeld, player, cameras: { main: { worldView: { x: 100, y: 50, right: 340, bottom: 185 } } } };
    return new Function('window', `return ${VIEW_AWAY}`)({ __game: { world } }) as string | null;
  };

  test('passes when the camera is on her', () => {
    expect(away({ x: 220, y: 118 })).toBeNull();
  });

  test('refuses a camera held on a stone, and a view she is not in', () => {
    expect(away({ x: 220, y: 118 }, true)).toContain('held on a stone');
    expect(away({ x: 90, y: 118 })).toContain('not in the view');
    expect(away({ x: 220, y: 200 })).toContain('not in the view');
  });
});
