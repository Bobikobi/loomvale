import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

import { checkFeel, type FeelLog } from '../src/clip-gate-feel';
import { ABSOLUTE_BAR_FAILS, costLines, costOf, judge, parseArgs, part, statsOf, type Outcome, type RunStat } from '../src/frame-gate';
import { SCENE_RULES, requiredScenes, scenePlan } from '../src/frame-gate-scenes';
import { SCENES } from '../src/feel-scenes';
import { blockedShare, buildLog, chooseRoute, LEG_MS, mirror, routeFault, ROUTE, viewOf, type Capture, type Key } from '../src/feel-record';

/** A recorder-shaped capture: frames at the given intervals, the feet walking the route at the full pace (or standing), the key events at the route's times. */
function capture(dt: (i: number) => number, walking = true): Capture {
  const t0 = 1000;
  const t: number[] = [];
  const x: number[] = [];
  const y: number[] = [];
  const held = new Set<Key>();
  let e = 0;
  let now = 0;
  let px = 5000;
  let py = 3000;
  const PULL: Record<Key, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  for (let i = 0; now <= LEG_MS + 100; i++) {
    const d = dt(i);
    while (e < ROUTE.length && ROUTE[e]!.at_ms <= now) {
      if (ROUTE[e]!.phase === 'down') held.add(ROUTE[e]!.key);
      else held.delete(ROUTE[e]!.key);
      e++;
    }
    if (walking) {
      let dx = 0;
      let dy = 0;
      for (const k of held) {
        dx += PULL[k][0];
        dy += PULL[k][1];
      }
      const pace = 175.8;
      px += Math.sign(dx) * pace * (d / 1000);
      py += Math.sign(dy) * pace * (d / 1000);
    }
    now += d;
    t.push(t0 + now);
    x.push(px);
    y.push(py);
  }
  return {
    t,
    x,
    y,
    pose: t.map((_, i) => `core/base-kit:chars/human_jog_front#${i % 8}`),
    view: t.map(() => 'down'),
    inputs: ROUTE.map((r) => [t0 + r.at_ms, r.phase] as [number, 'down' | 'up']),
    t0,
  };
}

const META = { load_avg: 3, screen_h_px: 1080 };
/** Intervals of 16.7 ms with `share` of every ten frames at `slow` ms (quantised, as a 60 Hz screen's are). */
const frames = (share: number, slow: number) => (i: number) => (i % 10 < share ? slow : 16.7);
const log = (share = 0, slow = 33.3): FeelLog => buildLog(capture(frames(share, slow)), META);
const stat = (p90: number, p99 = 20): RunStat => ({ p50_ms: 16.7, p90_ms: p90, p99_ms: p99, max_ms: 40, over_50ms: 0, load_avg: 3 });

describe('the recorder log', () => {
  test('is read by clip-gate-feel without a malformed-log error, with the frame line and the set-off/stop line resolved', () => {
    const r = checkFeel(JSON.stringify(log()));
    expect(r.feel['feel-frame-time']).toBeDefined();
    const setoff = r.checks.find((c) => c.id === 'feel-set-off-stop')!;
    expect(JSON.stringify(setoff)).not.toMatch(/malformed|not JSON|does not increase|is not a finite/);
    // the route has several presses from rest and as many last releases, and each is found in the frames (the bar itself is for a real run)
    const v = setoff.value as { set_off_presses: number; stop_presses: number; set_off_found: number; stop_found: number };
    expect(v.set_off_presses).toBeGreaterThanOrEqual(5);
    expect(v.set_off_found).toBe(v.set_off_presses);
    expect(v.stop_found).toBe(v.stop_presses);
  });
  test('has frame times from the leg start, inputs on the same clock, and her place', () => {
    const l = log();
    expect(l.realtime).toBe(true);
    expect(l.frames[0]!.t_ms).toBeGreaterThan(0);
    expect(l.frames.at(-1)!.t_ms).toBeGreaterThanOrEqual(LEG_MS);
    expect(l.inputs.length).toBe(ROUTE.length);
    expect(l.inputs[0]).toEqual({ t_ms: ROUTE[0]!.at_ms, kind: 'key', phase: 'down' });
    expect(l.pace_art_px_per_s).toBeCloseTo(175.8, 0);
    expect(l.frames[0]!.view).toBe('front');
  });
  test('a walking leg is a recording of the route, a standing one is not', () => {
    expect(routeFault(log())).toBeUndefined();
    expect(routeFault(buildLog(capture(frames(0, 16.7), false), META))).toMatch(/blocked/);
  });
  test('a leg that stops early or has few frames is no recording', () => {
    const l = log();
    expect(routeFault({ ...l, frames: l.frames.slice(0, 50) })).toMatch(/only 50 frames/);
    expect(routeFault({ ...l, frames: l.frames.filter((f) => f.t_ms < 10_000) })).toMatch(/ran/);
  });
  test('the view is the pose key\'s own, else the way she faces', () => {
    expect(viewOf('core/base-kit:chars/human_jog_back#3', 'down')).toBe('back');
    expect(viewOf('', 'right')).toBe('left');
    expect(viewOf('', 'up')).toBe('back');
  });
});

describe('the route', () => {
  test('open ground blocks nothing, and a wall on one side turns the route away from it', () => {
    const open = (x: number, y: number) => x >= 0 && y >= 0 && x < 40 && y < 40;
    expect(blockedShare([20.5 * 64, 20.5 * 64], ROUTE, open, [])).toBe(0);
    // a wall at x = 24 and beyond: the straight run to the right hits it, the mirrored one does not
    const wall = (x: number, y: number) => open(x, y) && x < 23;
    const pick = chooseRoute([20.5 * 64, 20.5 * 64], wall, []);
    expect(pick.x).toBe(true);
    expect(pick.blocked).toBe(0);
    expect(blockedShare([20.5 * 64, 20.5 * 64], ROUTE, wall, [])).toBeGreaterThan(0.1);
  });
  test('a pocket too small is blocked whatever the turning, and the pick is the same twice', () => {
    const small = (x: number, y: number) => x >= 0 && y >= 0 && x < 3 && y < 3;
    expect(chooseRoute([1.5 * 64, 1.5 * 64], small, []).blocked).toBeGreaterThan(0.3);
    expect(chooseRoute([20 * 64, 20 * 64], () => true, [])).toEqual(chooseRoute([20 * 64, 20 * 64], () => true, []));
  });
  test('a mirrored route keeps its times and swaps its keys', () => {
    const m = mirror(ROUTE, true, true);
    expect(m.map((e) => e.at_ms)).toEqual(ROUTE.map((e) => e.at_ms));
    expect(m[0]!.key).toBe('ArrowLeft');
    expect(mirror(ROUTE, false, false)).toEqual(ROUTE);
    expect(mirror(mirror(ROUTE, true, true), true, true)).toEqual(ROUTE);
  });
  test('the keys and their times are fixed: down before up at one time, inside the leg, no key left held', () => {
    expect(ROUTE.every((e) => e.at_ms >= 2000 && e.at_ms < LEG_MS)).toBe(true);
    const held = new Set<string>();
    for (const e of ROUTE) {
      if (e.phase === 'down') held.add(e.key);
      else held.delete(e.key);
    }
    expect(held.size).toBe(0);
  });
});

describe('the verdict', () => {
  const run = (share: number, slow: number): Outcome => statsOf(log(share, slow));
  test('a clean pair passes', () => {
    const v = judge([run(0, 16.7), run(0, 16.7), run(0, 16.7)], [run(0, 16.7), run(0, 16.7), run(0, 16.7)]);
    expect(v.code).toBe(0);
    expect(v.lines.at(-1)).toBe('PASS');
  });
  test('the share of frames over 33 ms is printed beside the p90, as information that fails nothing', () => {
    const share = (stats: Outcome[]) => (stats as { over_33ms_pct?: number }[]).map((r) => r.over_33ms_pct);
    const clean = [run(0, 16.7), run(0, 16.7), run(0, 16.7)];
    expect(share(clean)).toEqual([0, 0, 0]);
    const slow = [run(2, 40), run(2, 40), run(2, 40)];
    expect(share(slow).every((n) => typeof n === 'number' && n > 0)).toBe(true);
    const v = judge(clean, slow);
    expect(v.lines.find((l) => l.startsWith('INFO share of frames over 33 ms'))).toMatch(/base 0\.0 %, head \d+\.\d %/);
    // a stat without the share (a log from an older recorder) leaves the line out and judges as before
    const old = clean.map((r) => { const { over_33ms_pct: _drop, ...rest } = r as RunStat & { over_33ms_pct?: number }; return rest; });
    expect(judge(old, old).lines.some((l) => l.includes('share of frames over 33 ms'))).toBe(false);
  });
  test('a head with its p90 3 ms slower fails', () => {
    const v = judge([run(0, 16.7), run(0, 16.7), run(0, 16.7)], [run(2, 20), run(2, 20), run(2, 20)]);
    expect(v.code).toBe(1);
    expect(v.parts[0]!.fail).toBe(true);
    expect(v.parts[0]!.delta).toBeCloseTo(3.3, 1);
  });
  test('a noisy base lets 1.5 ms pass, and 1.5 ms past its spread fail', () => {
    const base = [stat(15.8), stat(17.3), stat(16.7)];
    expect(judge(base, [stat(18.2), stat(18.2), stat(18.2)]).code).toBe(0);
    expect(judge(base, [stat(19.3), stat(19.3), stat(19.3)]).code).toBe(1);
  });
  test('the floor is 1.0 ms for p90 and 2.0 ms for p99 on a steady base', () => {
    const base = [stat(16.7, 30), stat(16.7, 30), stat(16.7, 30)];
    expect(part('p90', [16.7, 16.7, 16.7], [17.6, 17.6, 17.6], 1.0).fail).toBe(false);
    expect(part('p90', [16.7, 16.7, 16.7], [17.8, 17.8, 17.8], 1.0).fail).toBe(true);
    expect(judge(base, [stat(16.7, 31.9), stat(16.7, 31.9), stat(16.7, 31.9)]).code).toBe(0);
    expect(judge(base, [stat(16.7, 32.2), stat(16.7, 32.2), stat(16.7, 32.2)]).code).toBe(1);
  });
  test('the absolute bar is information only until it is turned on', () => {
    expect(ABSOLUTE_BAR_FAILS).toBe(false);
    const v = judge([stat(50, 100), stat(50, 100)], [stat(50, 100), stat(50, 100)]);
    expect(v.code).toBe(0);
    expect(v.lines.some((l) => l.startsWith('INFO absolute bar') && l.includes('does not hold'))).toBe(true);
  });
  test('a stepped log is no recording: exit 3, not a pass', () => {
    const stepped = { ...log(), realtime: false };
    const s = statsOf(stepped);
    expect(s).toHaveProperty('error');
    expect(judge([stat(16.7), stat(16.7)], [s, stat(16.7)]).code).toBe(3);
  });
  test('a run that failed is exit 3 whatever the others say', () => {
    const v = judge([stat(16.7), { error: 'the route is blocked' }, stat(16.7)], [stat(16.7), stat(16.7), stat(16.7)]);
    expect(v.code).toBe(3);
    expect(v.lines[0]).toContain('base run 2 failed: the route is blocked');
  });
  test('two builds that walked different ground are exit 3, not a verdict', () => {
    const same = { start_tile: [20, 3], mirrored: { x: false, y: true } };
    const other = { start_tile: [21, 3], mirrored: { x: false, y: true } };
    const runs = [stat(16.7), stat(16.7), stat(16.7)];
    expect(judge(runs, runs, { base: [same, same, same], head: [same, same, same] }).code).toBe(0);
    const v = judge(runs, runs, { base: [same, same, same], head: [other, other, other] });
    expect(v.code).toBe(3);
    expect(v.lines[0]).toContain('did not walk the same route');
  });
  test('no runs on a side is exit 3', () => {
    expect(judge([], [stat(16.7)]).code).toBe(3);
  });
});

describe('the command line', () => {
  test('needs both builds, and refuses a build without an index', () => {
    expect(parseArgs([])).toMatch(/bad use/);
    expect(parseArgs(['--base', '/nonexistent-a', '--head', '/nonexistent-b'])).toMatch(/no index.html in the base build/);
    expect(parseArgs(['--base', '.', '--runs', '0'])).toMatch(/bad use/);
    expect(parseArgs(['--base', '.', '--head', '.', '--head-first'])).toMatch(/no index.html/);
  });

  test('accepts the explicit scene override', () => {
    const game = fileURLToPath(new URL('../../game', import.meta.url));
    expect(parseArgs(['--base', game, '--head', game, '--scenes', 'town-noon', '--only-scenes']))
      .toMatchObject({ scenes: [SCENES['town-noon']], onlyScenes: true });
  });
});

describe('scenes required by the change', () => {
  test('the #1383 game/src paths require both night scenes', () => {
    const paths = [
      'game/src/held-torch.data.json',
      'game/src/held-torch.ts',
      'game/src/her-shadow.ts',
      'game/src/kit-smooth.ts',
      'game/src/kitart.ts',
      'game/src/light-layer.ts',
      'game/src/light.ts',
      'game/src/normal-maps.ts',
      'game/src/painted-pool.ts',
      'game/src/painted.ts',
      'game/src/pool-casters.ts',
      'game/src/scenes/world.ts',
    ];
    expect([...requiredScenes(paths).keys()]).toEqual(['woods-torch-night', 'camp-night']);
  });

  test('docs-only and unrelated game changes add no scenes to the default', () => {
    const game = fileURLToPath(new URL('../../game', import.meta.url));
    expect(parseArgs(['--base', game, '--head', game])).toMatchObject({ scenes: [SCENES['town-noon']] });
    for (const path of ['docs/team/PERFORMANCE.md', 'game/src/input.ts']) {
      expect(scenePlan([SCENES['town-noon']], [path], false)).toEqual({
        scenes: [SCENES['town-noon']], lines: [],
      });
    }
  });

  test('every path in the table exists', () => {
    for (const rule of SCENE_RULES) {
      for (const path of rule.paths) {
        expect(existsSync(new URL(`../../${path}`, import.meta.url)), path).toBe(true);
      }
    }
  });

  test('rain, air, wind, grass and plants select their scenes', () => {
    const rain = ['game/src/rain.ts', 'game/src/air-core.ts'];
    const wind = ['game/src/wind.ts', 'game/src/grass-shader.ts', 'game/src/plantlook.ts'];
    expect(requiredScenes([...rain, ...wind])).toEqual(new Map([
      ['town-rain', rain],
      ['meadow-wind', wind],
    ]));
  });

  test('appends missing scenes to the caller’s list and names the changed files', () => {
    const requested = [SCENES['woods-torch-night'], SCENES['town-noon']];
    const paths = ['game/src/held-torch.ts', 'game/src/light.ts', 'game/src/rain-core.ts'];
    expect(scenePlan(requested, paths, false)).toEqual({
      scenes: [...requested, SCENES['camp-night'], SCENES['town-rain']],
      lines: [
        'added scene camp-night for game/src/held-torch.ts, game/src/light.ts',
        'added scene town-rain for game/src/rain-core.ts',
      ],
    });
  });

  test('the override reports the omitted required scenes on its first line', () => {
    const requested = [SCENES['town-noon'], SCENES['camp-night']];
    const plan = scenePlan(requested, ['game/src/held-torch.ts', 'game/src/rain-core.ts'], true);
    expect(plan.scenes).toEqual(requested);
    expect(plan.lines[0]).toBe('WARNING: --only-scenes skipped required scenes: woods-torch-night, town-rain');
  });
});

describe('the cost beside the frame time (draw calls and JS heap), information only', () => {
  const MB = 1024 * 1024;
  const log = (draws: number[], heap: number[]): FeelLog => ({ ...capLog(), draw_calls: draws, heap_bytes: heap });
  function capLog(): FeelLog {
    return buildLog(capture(() => 16.7), { load_avg: 0.5, screen_h_px: 1080 });
  }

  test('costOf reads the draw calls a frame and the heap start, peak and end', () => {
    const draws = Array.from({ length: 100 }, (_, i) => (i < 90 ? 40 : 90));
    const heap = Array.from({ length: 100 }, (_, i) => (60 + (i === 50 ? 20 : 0) + i * 0.1) * MB);
    const c = costOf(log(draws, heap))!;
    expect(c.draws_p50).toBe(40);
    expect(c.draws_p90).toBe(90);
    expect(c.draws_max).toBe(90);
    expect(c.heap_max_mb).toBeCloseTo(85, 0);
    expect(c.heap_start_mb).toBeCloseTo(61.4, 0);
    expect(c.heap_end_mb).toBeCloseTo(68.6, 0);
  });

  test('a log without them has no cost, and the line says so; a heap of 0 (no reading) is left out', () => {
    expect(costOf(capLog())).toBeUndefined();
    expect(costLines([{}], [{}])[0]).toContain('no draw calls or heap');
    expect(costOf(log([30, 30], [0, 0]))!.heap_max_mb).toBe(0);
  });

  test('buildLog carries the recorder\'s draws and heap on the frames that count, and none when the recorder gave none', () => {
    const c = capture(() => 16.7);
    const n = c.t.length;
    const built = buildLog({ ...c, draws: Array.from({ length: n }, () => 7), heap: Array.from({ length: n }, () => 5 * MB) }, { load_avg: 0.5, screen_h_px: 1080 });
    expect(built.draw_calls).toHaveLength(built.frames.length);
    expect(built.heap_bytes).toHaveLength(built.frames.length);
    expect(buildLog(c, { load_avg: 0.5, screen_h_px: 1080 }).draw_calls).toBeUndefined();
  });

  test('judge prints the cost as INFO lines per scene and a worse cost never fails the gate', () => {
    const withCost = (draws: number, heap: number): Outcome => ({ ...statsOf(log([draws, draws, draws], [heap * MB, heap * MB, heap * MB])) as RunStat });
    const base = [withCost(40, 60), withCost(40, 60), withCost(40, 60)];
    const head = [withCost(400, 600), withCost(400, 600), withCost(400, 600)];
    const v = judge(base, head);
    expect(v.code).toBe(0);
    expect(v.lines.some((l) => /^INFO.*scene valley route/.test(l))).toBe(true);
    expect(v.lines.find((l) => l.includes('draw calls a frame p50'))).toContain('base 40');
    expect(v.lines.find((l) => l.includes('draw calls a frame p50'))).toContain('head 400');
    expect(v.lines.find((l) => l.includes('JS heap peak'))).toContain('head 600.0 MB');
    // a named scene heads its own cost lines
    expect(judge(base, head, undefined, 'woods-torch-night').lines.some((l) => /^INFO cost, scene woods-torch-night/.test(l))).toBe(true);
  });
});
