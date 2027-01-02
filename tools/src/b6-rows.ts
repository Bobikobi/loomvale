/**
 * The frame budget table of docs/design/VALLEY_CHARTER.md (rows B6.1 to B6.8, summing to 16.7 ms) as a check: the page's own clocks per system, summed into the rows,
 * and each row's p90 a frame against its budget, printed PASS or FAIL per scene by `frame:gate` (PERFORMANCE.md section 2).
 *
 * The clocks are the main thread's script time, taken with a wrapper on the methods that stand for one system each (the same ones `pnpm perf:valley --systems` wraps,
 * game/e2e/frame-systems.ts): two `performance.now()` calls a wrapped call, nothing else. A method is counted in one row only, and only leaf methods are wrapped, so
 * a row is a sum with no double count. What the page's clocks cannot see is printed as NOT MEASURED, never as PASS: the GPU's own time (the ground drawn, the light
 * pass), the uploads (their counts and bytes are in the counters beside, feel-counters.ts), the page's overlay, and the browser's compositing and collection.
 *
 * A row's FAIL fails nothing until it is switched on in `B6_ROW_FAILS` (the absolute bar is switched on row by row as each row goes green, EXECUTION_1217 perf-guard 3).
 */
import { median } from '../../game/e2e/frame-pace';
import type { FeelLog } from './clip-gate-feel';
import { msProof, pct } from './feel-counters';

export type RowId = 'B6.1' | 'B6.2' | 'B6.3' | 'B6.4' | 'B6.5';

/** A method of the page that stands for one system: `obj` is a path from the world `W` or the painted land `P`, `fn` the method on it. */
export interface Clock {
  obj: string;
  fn: string;
}

export interface Row {
  id: RowId;
  name: string;
  budget_ms: number;
  clocks: readonly Clock[];
}

/** The rows the page's clocks can measure, with the charter's budgets. */
export const B6_ROWS: readonly Row[] = [
  { id: 'B6.1', name: 'Simulation', budget_ms: 2.0, clocks: [{ obj: 'W.session', fn: 'advance' }, { obj: 'W.wild', fn: 'update' }, { obj: 'W', fn: 'walk' }, { obj: 'W.wolves', fn: 'placePredators' }] },
  { id: 'B6.2', name: 'Ground (its script: the pages and the stream)', budget_ms: 3.0, clocks: [{ obj: 'W.chunks', fn: 'update' }, { obj: 'W.stream', fn: 'update' }] },
  { id: 'B6.3', name: 'Light (its script: the hour\'s shade, the pools, the cast shadows)', budget_ms: 2.0, clocks: [{ obj: 'W.light', fn: 'update' }, { obj: 'W.cast', fn: 'update' }, { obj: 'P', fn: 'copyShade' }, { obj: 'P', fn: 'copyShadeUnits' }, { obj: 'P', fn: 'stepCover' }] },
  { id: 'B6.4', name: 'Wind', budget_ms: 1.0, clocks: [{ obj: 'P', fn: 'stepWind' }, { obj: 'P', fn: 'stepGrass' }] },
  { id: 'B6.5', name: 'Effects', budget_ms: 1.5, clocks: [{ obj: 'W.effects', fn: 'update' }, { obj: 'W.worldAir', fn: 'drawMist' }, { obj: 'W', fn: 'placeHalos' }, { obj: 'W', fn: 'placeSmoke' }] },
];

/** The rows the page's clocks do not see, each with the reason it prints NOT MEASURED. */
export const B6_UNMEASURED: readonly { id: string; name: string; budget_ms: number; why: string }[] = [
  { id: 'B6.6', name: 'Upload', budget_ms: 1.5, why: 'the time inside texture uploads is not clocked: their counts and bytes are in the counters (uploads, uploaded MB)' },
  { id: 'B6.7', name: 'UI', budget_ms: 1.0, why: 'the overlay and the in-canvas text have no clock yet' },
];

/** The reserve row: the whole game step's script may use the 16.7 ms less the reserve. */
export const B6_FRAME_MS = 16.7;
export const B6_RESERVE_MS = 4.7;

/** The rows that fail the gate when over their budget: none yet, a row is switched on when it goes green on the night's quiet run. */
export const B6_ROW_FAILS: Record<RowId | 'B6.8', boolean> = { 'B6.1': false, 'B6.2': false, 'B6.3': false, 'B6.4': false, 'B6.5': false, 'B6.8': false };

/** Where the GPU's timer sits in a frame (`gpuTimerOf`). */
export type GpuTimer = 'step' | 'draw' | 'render';

/**
 * The timer the environment asks for with `FEEL_GPU`; any other word is refused, so a slip never measures the wrong thing quietly.
 * `step` (the default, the bars rest on it): the whole game step. It also counts main-thread time once the update has uploaded something.
 * `draw`: the engine's drawing half, from its pre-render to its post-render, and with it every off-screen target the update draws (the light layer's, the night pool's map: a dynamic texture's
 * `render`). Left out: the rest of the update, so also the canvas uploads made there.
 * `render`: the engine's render calls alone, as the night of 21.12 timed them (camp standing 17.6 ms around the step and 12.1 around the render). It MISSES what is drawn before them: the
 * still water's cells (waterstill-layers.ts, at the scene's pre-render or the camera's follow) and the update's off-screen targets, so a verdict on the water, the light or the pools needs `draw`.
 */
export function gpuTimerOf(env: Readonly<Record<string, string | undefined>>): GpuTimer {
  const v = env.FEEL_GPU || 'step';
  if (v === 'step' || v === 'draw' || v === 'render') return v;
  throw new Error(`FEEL_GPU is step, draw or render, not ${v}`);
}

/** In the page, installed before the leg: wraps each clock, sums the frame's rows, closes a record when the game's step ends. Read back with `window.__b6`. */
export const B6_CLOCKS = (rows: readonly Row[] = B6_ROWS, timer: GpuTimer = 'step'): string => `(() => {
  const app = window.__game, W = app.world, G = app.game, P = app.painted;
  const S = window.__b6 = { frames: [], missing: [], stop: false };
  let cur = {};
  const wrap = (o, name, row) => {
    if (!o || typeof o[name] !== 'function') { S.missing.push(row + ' ' + name); return; }
    const orig = o[name];
    o[name] = function (...a) { const t = performance.now(); try { return orig.apply(this, a); } finally { cur[row] = (cur[row] || 0) + performance.now() - t; } };
  };
  const resolve = (path) => { const [root, ...rest] = path.split('.'); let o = root === 'W' ? W : root === 'P' ? P : undefined; for (const k of rest) o = o ? o[k] : undefined; return o; };
  // Earlier builds kept placePredators directly on the scene.
  for (const r of ${JSON.stringify(rows.map((r) => ({ id: r.id, clocks: r.clocks })))}) for (const c of r.clocks) wrap(c.obj === 'W.wolves' ? W.wolves || W : resolve(c.obj), c.fn, r.id);
  // the particles' own update, on the first emitter's prototype (every emitter shares it)
  const emitter = W.children.list.find((o) => o && Array.isArray(o.alive));
  if (emitter) wrap(Object.getPrototypeOf(emitter), 'preUpdate', 'B6.5'); else S.missing.push('B6.5 particles');
  // the game step closes the record (Phaser's loop holds the step it was started with, so the loop's own reference is the one to replace)
  // the GPU's time for the frame from a timer query, when the GPU gives one (no timer: the list stays empty and the column reads "no timer"); a result comes a frame or two late, so the
  // list is a distribution of the frames' GPU times, not aligned to the frames; a disjoint frame (the GPU's clock reset) is dropped
  const gl = G.renderer && G.renderer.gl;
  const e2 = gl && gl.getExtension ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  const e1 = gl && !e2 && gl.getExtension ? gl.getExtension('EXT_disjoint_timer_query') : null;
  S.gpu = [];
  // one entry a frame: the step's one query, or every render call's of that step (a camera each), read as their sum once all are ready
  const pend = [];
  const timer = ${JSON.stringify(timer)};
  let calls = null, open = null;
  const gBegin = () => { if (!S.stop && e2) { const q = gl.createQuery(); gl.beginQuery(e2.TIME_ELAPSED_EXT, q); return q; } if (!S.stop && e1) { const q = e1.createQueryEXT(); e1.beginQueryEXT(e1.TIME_ELAPSED_EXT, q); return q; } return null; };
  const gEnd = (q) => { if (!q) return; if (e2) gl.endQuery(e2.TIME_ELAPSED_EXT); else e1.endQueryEXT(e1.TIME_ELAPSED_EXT); };
  const gPoll = () => {
    while (pend.length > 0) {
      const qs = pend[0];
      const ready = qs.every((q) => e2 ? gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) : e1.getQueryObjectEXT(q, e1.QUERY_RESULT_AVAILABLE_EXT));
      if (!ready) break;
      pend.shift();
      const disjoint = gl.getParameter((e2 || e1).GPU_DISJOINT_EXT);
      let ns = 0;
      for (const q of qs) ns += e2 ? gl.getQueryParameter(q, gl.QUERY_RESULT) : e1.getQueryObjectEXT(q, e1.QUERY_RESULT_EXT);
      if (!disjoint && !S.stop) S.gpu.push(ns / 1e6);
      for (const q of qs) if (e2) gl.deleteQuery(q); else e1.deleteQueryEXT(q);
    }
  };
  // FEEL_GPU=draw or render: the timer sits on the renderer's own calls and the step opens none (timer queries do not nest); a call outside the game's step is not a frame's and is not timed
  // by: who opened it: a target drawn inside the drawing half lies in that half's query and must not close it
  const start = (by) => { if (calls && !open) try { const q = gBegin(); open = q && { q, by }; } catch (e) { open = null; } };
  const finish = (by) => { if (!open || (by && open.by !== by)) return; const { q } = open; open = null; try { gEnd(q); if (calls) calls.push(q); } catch (e) { /* a timer that throws is no timer */ } };
  const around = (o, first, last) => {
    const from = o[first];
    o[first] = function (...a) { start(first); return from.apply(this, a); };
    const to = o[last];
    o[last] = function (...a) { try { return to.apply(this, a); } finally { finish(first); } };
  };
  if (timer !== 'step') {
    const R = G.renderer;
    const [first, last] = timer === 'draw' ? ['preRender', 'postRender'] : ['render', 'render'];
    // a dynamic texture's own render, on the prototype every one shares, found on one that is there
    const target = timer === 'draw' && Object.values((G.textures && G.textures.list) || {}).find((t) => t && typeof t.render === 'function' && typeof t.draw === 'function');
    if (R && typeof R[first] === 'function' && typeof R[last] === 'function' && (timer === 'render' || target)) {
      around(R, first, last);
      if (target) around(Object.getPrototypeOf(target), 'render', 'render');
    } else S.missing.push('GPU ' + timer + ' timer');
  }
  const closing = (step) => function (...a) {
    const t = performance.now();
    let q = null;
    if (timer !== 'step') calls = [];
    else try { q = gBegin(); } catch (e) { q = null; }
    try { return step.apply(this, a); } finally {
      cur.total = performance.now() - t;
      try { finish(); gEnd(q); const qs = calls || (q ? [q] : []); calls = null; if (qs.length > 0) pend.push(qs); gPoll(); } catch (e) { /* a timer that throws is no timer */ }
      if (!S.stop) S.frames.push(cur);
      cur = {};
    }
  };
  if (G.loop && typeof G.loop.callback === 'function') G.loop.callback = closing(G.loop.callback);
  else if (typeof G.step === 'function') G.step = closing(G.step);
  else S.missing.push('B6 game step');
  return JSON.stringify({ missing: S.missing });
})()`;

/** In the page, after the leg: each row's ms a frame, and the whole step's. */
export const B6_READ = `(() => { const S = window.__b6; S.stop = true; const out = { missing: S.missing }; for (const k of ['B6.1', 'B6.2', 'B6.3', 'B6.4', 'B6.5', 'total']) out[k] = S.frames.map((f) => f[k] || 0); out.gpu = S.gpu || []; return out; })()`;

export interface RowStat {
  id: string;
  name: string;
  budget_ms: number;
  p50_ms: number;
  p90_ms: number;
  over: boolean;
}

/** What the log's b6 clocks say, row by row: p50 and p90 a frame against the budget. Undefined when the log carries none. */
export function b6Of(log: Pick<FeelLog, 'b6_ms'>): RowStat[] | undefined {
  const c = log.b6_ms;
  if (!c) return undefined;
  const out: RowStat[] = [];
  for (const r of B6_ROWS) {
    const xs = c[r.id];
    if (!xs || xs.length === 0) continue;
    // a clock that wrapped a method which never ran reads 0 on every frame: that is a dead clock, not a row under its budget
    if (xs.every((x) => x === 0)) continue;
    const p90 = pct(xs, 0.9);
    out.push({ id: r.id, name: r.name, budget_ms: r.budget_ms, p50_ms: pct(xs, 0.5), p90_ms: p90, over: p90 > r.budget_ms });
  }
  const t = c.total;
  if (t && t.length > 0) {
    const budget = B6_FRAME_MS - B6_RESERVE_MS;
    const p90 = pct(t, 0.9);
    out.push({ id: 'B6.8', name: `Reserve (the whole step's script leaves ${B6_RESERVE_MS} ms)`, budget_ms: Number(budget.toFixed(1)), p50_ms: pct(t, 0.5), p90_ms: p90, over: p90 > budget });
  }
  return out;
}

/** The rows over a set of runs: the median of each row's p90 over the runs (a row a run lacks is left out of that median). */
export function medianRows(runs: readonly (RowStat[] | undefined)[]): RowStat[] {
  const have = runs.filter((r): r is RowStat[] => !!r);
  if (have.length === 0) return [];
  const ids = [...new Set(have.flatMap((r) => r.map((x) => x.id)))];
  const out: RowStat[] = [];
  for (const id of ids) {
    const rs = have.flatMap((r) => r.filter((x) => x.id === id));
    const first = rs[0]!;
    const p90 = median(rs.map((x) => x.p90_ms).sort((a, b) => a - b));
    out.push({ ...first, p50_ms: median(rs.map((x) => x.p50_ms).sort((a, b) => a - b)), p90_ms: p90, over: p90 > first.budget_ms });
  }
  return out;
}

/** The lines of the B6 table for one scene: PASS or FAIL per row, NOT MEASURED where the clocks do not reach. Milliseconds count only at a quiet load, so a loaded run prints none. */
export function b6Lines(rows: readonly RowStat[], scene: string, loadAvg: number): string[] {
  if (rows.length === 0) return [`INFO B6 rows, scene ${scene}: the logs carry no per-system clocks (a recorder from before them)`];
  if (!msProof(loadAvg)) return [`INFO B6 rows, scene ${scene}: withheld, the load ${loadAvg.toFixed(2)} is over the proof load (milliseconds are not proof there)`];
  const lines = [`INFO B6 rows (VALLEY_CHARTER section 3), scene ${scene}: the p90 of the page's script a frame against each budget; a FAIL fails the gate only once its row is switched on (B6_ROW_FAILS)`];
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const r of B6_ROWS) {
    const s = byId.get(r.id);
    lines.push(s ? `${s.over ? 'FAIL' : 'PASS'} ${s.id} ${r.name}: p90 ${s.p90_ms.toFixed(2)} ms of ${s.budget_ms.toFixed(1)} (p50 ${s.p50_ms.toFixed(2)})${B6_ROW_FAILS[s.id as RowId] ? '' : ' (not switched on)'}` : `NOT MEASURED ${r.id} ${r.name}: no clock reached the page, or every clock of it read 0 ms on every frame (the methods never ran)`);
  }
  for (const u of B6_UNMEASURED) lines.push(`NOT MEASURED ${u.id} ${u.name} (${u.budget_ms.toFixed(1)} ms): ${u.why}`);
  const t = byId.get('B6.8');
  lines.push(t ? `${t.over ? 'FAIL' : 'PASS'} B6.8 ${t.name}: the whole step p90 ${t.p90_ms.toFixed(2)} ms of ${t.budget_ms.toFixed(1)}${B6_ROW_FAILS['B6.8'] ? '' : ' (not switched on)'}` : 'NOT MEASURED B6.8 Reserve: no step clock reached the page');
  return lines;
}

/** Whether a row that is switched on is over its budget in these rows: the gate then fails. */
export const b6Fails = (rows: readonly RowStat[]): boolean => rows.some((r) => r.over && B6_ROW_FAILS[r.id as RowId | 'B6.8']);
