import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test } from 'vitest';

import { B6_CLOCKS, B6_READ, B6_ROW_FAILS, B6_ROWS, B6_UNMEASURED, b6Fails, b6Lines, b6Of, gpuTimerOf, medianRows, type GpuTimer } from '../src/b6-rows';
import type { FeelLog } from '../src/clip-gate-feel';
import { buildLog, type Capture } from '../src/feel-record';
import { judge, statsOf, type Outcome } from '../src/frame-gate';

const charter = (): string => readFileSync(new URL('../../docs/design/VALLEY_CHARTER.md', import.meta.url), 'utf8');

describe('the budgets are the charter\'s', () => {
  test('every row of the table carries the charter\'s own number, and the eight rows sum to 16.7 ms', () => {
    const text = charter();
    const all = [...B6_ROWS, ...B6_UNMEASURED];
    for (const r of all) expect(text, r.id).toMatch(new RegExp(`\\| ${r.id.replace('.', '\\.')} \\|[^|]*\\| ${r.budget_ms.toFixed(1)} ms`));
    const sum = all.reduce((a, r) => a + r.budget_ms, 0) + 4.7;
    expect(sum).toBeCloseTo(16.7, 5);
  });
});

/** The page's clocks run in a script context on a fake game whose methods burn a known time. */
function runClocks(burn: Record<string, number>, frames: number, gl?: object): { rows: Record<string, number[]>; missing: string[] } {
  let clock = 0;
  const call = (key: string) => () => { clock += burn[key] ?? 0; };
  const W: Record<string, unknown> = {
    session: { advance: call('B6.1 advance') },
    wild: { update: call('B6.1 wild') },
    walk: call('B6.1 walk'),
    placePredators: call('B6.1 pred'),
    chunks: { update: call('B6.2') },
    stream: { update: call('B6.2') },
    light: { update: call('B6.3 light') },
    cast: { update: call('B6.3 cast') },
    maskSway: { update: call('B6.4') },
    effects: { update: call('B6.5') },
    drawMist: call('B6.5'),
    placeToolStars: call('B6.5'),
    placeSmoke: call('B6.5'),
    children: { list: [] },
  };
  const P = { copyShade: call('B6.3 shade'), copyShadeUnits: () => undefined, stepCover: () => undefined, stepWind: call('B6.4'), stepGrass: () => undefined };
  const step = () => {
    (W.session as { advance: () => void }).advance();
    (W.wild as { update: () => void }).update();
    (W.chunks as { update: () => void }).update();
    (W.light as { update: () => void }).update();
    (P as { copyShade: () => void }).copyShade();
    (W.effects as { update: () => void }).update();
    (P as { stepWind: () => void }).stepWind();
    clock += burn.rest ?? 0;
  };
  const G: { loop: { callback: () => void }; renderer?: { gl: object } } = { loop: { callback: step } };
  if (gl) G.renderer = { gl };
  const ctx: Record<string, unknown> = { performance: { now: () => clock }, __game: { world: W, game: G, painted: P } };
  ctx.window = ctx;
  vm.createContext(ctx);
  const installed = JSON.parse(vm.runInContext(B6_CLOCKS(), ctx) as string) as { missing: string[] };
  for (let i = 0; i < frames; i++) (G.loop.callback as () => void)();
  const rows = vm.runInContext(B6_READ, ctx) as Record<string, number[]>;
  return { rows, missing: installed.missing };
}

describe('the page\'s clocks', () => {
  test('sum the methods of a row, count each once, and close a record at the game step', () => {
    const { rows } = runClocks({ 'B6.1 advance': 0.5, 'B6.1 wild': 0.25, 'B6.2': 1, 'B6.3 light': 0.5, 'B6.3 shade': 0.25, 'B6.4': 0.25, 'B6.5': 0.5, rest: 2 }, 3);
    expect(rows['B6.1']).toEqual([0.75, 0.75, 0.75]);
    expect(rows['B6.2']).toEqual([1, 1, 1]);
    expect(rows['B6.3']).toEqual([0.75, 0.75, 0.75]);
    expect(rows['B6.4']).toEqual([0.25, 0.25, 0.25]);
    expect(rows['B6.5']).toEqual([0.5, 0.5, 0.5]);
    expect(rows.total![0]).toBeCloseTo(0.75 + 1 + 0.75 + 0.25 + 0.5 + 2, 6);
  });

  test('the GPU time of a frame comes from a timer query when the GPU gives one, and is empty (no timer) when it does not', () => {
    // a WebGL2 context with the timer extension: a query's result is ready one frame after it ends
    let n = 0;
    const done = new Set<number>();
    let ending = 0;
    const gl = {
      QUERY_RESULT_AVAILABLE: 'avail',
      QUERY_RESULT: 'result',
      getExtension: (name: string) => (name === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 } : null),
      createQuery: () => ++n,
      beginQuery: () => undefined,
      endQuery: () => {
        ending++;
        if (ending > 1) done.add(ending - 1);
      },
      getQueryParameter: (q: number, what: string) => (what === 'avail' ? done.has(q) : q * 1e6),
      getParameter: () => false,
      deleteQuery: () => undefined,
    };
    const { rows } = runClocks({}, 4, gl);
    expect((rows as unknown as { gpu: number[] }).gpu).toEqual([1, 2, 3]);
    expect((runClocks({}, 4).rows as unknown as { gpu: number[] }).gpu).toEqual([]);
  });

  test('FEEL_GPU: render times the render calls alone as one sum a step, draw all from the pre-render to the post-render, and the rows stay as they are', () => {
    // a context whose GPU works for what the update and the render each ask of it: a query holds the work done while it was open
    let work = 0, id = 0, open: number | undefined;
    const from = new Map<number, number>(), took = new Map<number, number>();
    const gl = {
      QUERY_RESULT_AVAILABLE: 'avail', QUERY_RESULT: 'result',
      getExtension: (name: string) => (name === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 } : null),
      createQuery: () => ++id,
      beginQuery: (_: number, q: number) => { if (open !== undefined) throw new Error('timer queries do not nest'); open = q; from.set(q, work); },
      endQuery: () => { took.set(open!, work - from.get(open!)!); open = undefined; },
      getQueryParameter: (q: number, what: string) => (what === 'avail' ? took.has(q) : took.get(q)! * 1e6),
      getParameter: () => false,
      deleteQuery: () => undefined,
    };
    const run = (timer?: GpuTimer): { gpu: number[]; total: number[] } => {
      let clock = 0;
      class Target { draw(): void { /* queued */ } render(): void { work += 0.125; } }
      const target = new Target();
      const renderer = { gl, preRender: () => { work += 0.5; }, render: (ms: number) => { work += ms; clock += 1; }, postRender: () => { work += 0.25; } };
      // a step: an update that costs the timer 5 and draws one off-screen target (0.125), then the drawing: another target and 2 more before the render calls (the water's cells), two cameras of 3 and 1
      const G = { renderer, textures: { list: { map: target } }, loop: { callback: () => { work += 5; target.render(); clock += 2; renderer.preRender(); target.render(); work += 2; renderer.render(3); renderer.render(1); renderer.postRender(); } } };
      const ctx: Record<string, unknown> = { performance: { now: () => clock }, __game: { world: { children: { list: [] } }, game: G } };
      ctx.window = ctx;
      vm.createContext(ctx);
      vm.runInContext(B6_CLOCKS([], timer), ctx);
      renderer.render(100); // outside the game's step: no frame's
      G.loop.callback();
      G.loop.callback();
      return vm.runInContext(B6_READ, ctx) as { gpu: number[]; total: number[] };
    };
    expect([...run('render').gpu]).toEqual([4, 4]);
    expect([...run('draw').gpu]).toEqual([7, 7]);
    expect([...run('step').gpu]).toEqual([12, 12]);
    expect([...run().gpu]).toEqual([12, 12]);
    for (const t of ['render', 'draw'] as const) expect([...run(t).total]).toEqual([...run().total]);
  });

  test('FEEL_GPU is step, draw or render: unset is the step, any other word is refused', () => {
    expect(gpuTimerOf({})).toBe('step');
    expect(gpuTimerOf({ FEEL_GPU: '' })).toBe('step');
    expect(gpuTimerOf({ FEEL_GPU: 'render' })).toBe('render');
    expect(() => gpuTimerOf({ FEEL_GPU: 'rendr' })).toThrow('step, draw or render');
  });

  test('a method this build lacks is listed, not skipped silently', () => {
    const { missing } = runClocks({}, 1);
    expect(missing).toEqual(['B6.5 particles']);
  });

  test('the script compiles with no rows too', () => {
    expect(() => new vm.Script(B6_CLOCKS([]))).not.toThrow();
  });
});

describe('the table: PASS or FAIL per row, NOT MEASURED where the clocks do not reach', () => {
  const cap = (rows: Record<string, number>): Capture => {
    const t = Array.from({ length: 200 }, (_, i) => 1000 + i * 16.7);
    return { t, x: t.map(() => 5000), y: t.map(() => 3000), pose: t.map(() => 'a#0'), view: t.map(() => 'down'), inputs: [], t0: 1000, b6: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, t.map(() => v)])) as Record<string, number[]> };
  };
  const log = (rows: Record<string, number>, load = 1): FeelLog => buildLog(cap(rows), { load_avg: load, screen_h_px: 1080 });
  const ok = { 'B6.1': 1.5, 'B6.2': 2.5, 'B6.3': 1.5, 'B6.4': 0.5, 'B6.5': 1, total: 11 };

  test('rows within their budgets pass; a row over fails and says by how much', () => {
    const lines = b6Lines(b6Of(log(ok))!, 'camp-night', 1);
    expect(lines.filter((l) => l.startsWith('PASS')).map((l) => l.split(' ')[1])).toEqual(['B6.1', 'B6.2', 'B6.3', 'B6.4', 'B6.5', 'B6.8']);
    const bad = b6Lines(b6Of(log({ ...ok, 'B6.3': 4.25 }))!, 'camp-night', 1);
    expect(bad.find((l) => l.startsWith('FAIL B6.3'))).toBe('FAIL B6.3 Light (its script: the hour\'s shade, the pools, the cast shadows): p90 4.25 ms of 2.0 (p50 4.25) (not switched on)');
  });

  test('the reserve row: the whole step may use 12.0 ms, and a step of 13 fails it', () => {
    expect(b6Lines(b6Of(log({ ...ok, total: 13 }))!, 's', 1).some((l) => l.startsWith('FAIL B6.8'))).toBe(true);
    expect(b6Lines(b6Of(log({ ...ok, total: 12 }))!, 's', 1).some((l) => l.startsWith('PASS B6.8'))).toBe(true);
  });

  test('the rows no clock reaches print NOT MEASURED with the reason, never PASS', () => {
    const lines = b6Lines(b6Of(log(ok))!, 's', 1);
    expect(lines.filter((l) => l.startsWith('NOT MEASURED')).map((l) => l.split(' ')[2])).toEqual(['B6.6', 'B6.7']);
    expect(lines.find((l) => l.includes('B6.6'))).toContain('counts and bytes are in the counters');
    // a row whose clock never reached the page is not a PASS either
    expect(b6Lines(b6Of(log({ 'B6.1': 1, total: 5 }))!, 's', 1).find((l) => l.includes('B6.2'))).toMatch(/^NOT MEASURED B6\.2/);
  });

  test('a clock that never fired reads 0 on every frame: that row is NOT MEASURED, never a PASS at 0.00 ms', () => {
    const dead = b6Lines(b6Of(log({ ...ok, 'B6.2': 0 }))!, 's', 1);
    expect(dead.find((l) => l.includes('B6.2'))).toMatch(/^NOT MEASURED B6\.2/);
    expect(dead.some((l) => l.startsWith('PASS B6.2'))).toBe(false);
    // the live rows beside it still read
    expect(dead.some((l) => l.startsWith('PASS B6.1'))).toBe(true);
  });

  test('above the proof load the table prints no milliseconds, and a log with no clocks says so', () => {
    expect(b6Lines(b6Of(log(ok, 5))!, 's', 5)).toHaveLength(1);
    expect(b6Lines(b6Of(log(ok, 5))!, 's', 5)[0]).toContain('withheld');
    expect(b6Of({})).toBeUndefined();
    expect(b6Lines([], 's', 1)[0]).toContain('no per-system clocks');
  });

  test('the median of three runs, by row', () => {
    const rows = medianRows([b6Of(log({ ...ok, 'B6.1': 1 })), b6Of(log({ ...ok, 'B6.1': 9 })), b6Of(log({ ...ok, 'B6.1': 1.5 }))]);
    expect(rows.find((r) => r.id === 'B6.1')!.p90_ms).toBe(1.5);
    expect(medianRows([undefined])).toEqual([]);
  });

  test('a row fails the gate only once switched on: shown failing on a broken input, and passing again when it is not switched', () => {
    const over = { ...ok, 'B6.1': 5 };
    const runs = (): Outcome[] => [statsOf(log(over)), statsOf(log(over)), statsOf(log(over))];
    expect(judge(runs(), runs()).code).toBe(0);
    expect(b6Fails(medianRows([b6Of(log(over))]))).toBe(false);
    B6_ROW_FAILS['B6.1'] = true;
    try {
      const v = judge(runs(), runs());
      expect(v.code).toBe(1);
      expect(v.lines.find((l) => l.startsWith('FAIL B6.1'))).toBeDefined();
      // a clean run still passes with the row on
      const clean: Outcome[] = [statsOf(log(ok)), statsOf(log(ok)), statsOf(log(ok))];
      expect(judge(clean, clean).code).toBe(0);
    } finally {
      B6_ROW_FAILS['B6.1'] = false;
    }
  });
});
