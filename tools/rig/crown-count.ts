// crown-count.ts <base dist> <head dist> <outdir> [runs a side=3]   the speed guard's count for the cut crowns (fix/cut-crowns-light): the lake's cut tree (12,18) at 22:00, a torch carried up to it from the south and back.
// Counts only, any load. Per run: the most body fills in one frame, pool redraws a frame that moved, framebuffers made on the walk, the longest row-map slice of the frame loop, the longest single row map made whole.
// Bars: head at most 2 more body fills in any frame, no more pool redraws a moving frame, no more framebuffers, no longer slice than develop's longest; a whole row map of a cut crown over 8 ms: look again.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { resolve } from 'node:path';
import { Browser, sleep } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { SETTLED } from '../../tools/src/painted-gate';
import { BUSY, knownHolds } from '../../tools/src/pixel-compare';
import { pageQuery, readStills } from '../../tools/src/still-list';
import { stillSceneWrite } from '../../tools/src/still-scene';

const [base, head, outdir] = process.argv.slice(2) as [string, string, string];
const runs = Number(process.argv[5] ?? 3);
if (!outdir || ![base, head].every((d) => existsSync(resolve(d, 'index.html')))) { console.error('usage: crown-count.ts <base dist> <head dist> <outdir> [runs]'); process.exit(2); }
mkdirSync(outdir, { recursive: true });
/** the ways the row maps are made, timed from the first moment the land is there: whole (lightRowsOf, a map not made yet) and sliced (stepLightRows) */
const EARLY = `(() => {
  const S = window.__rowsMade = { whole: [], slices: [] };
  const hook = () => {
    const p = window.__painted;
    if (!p) return setTimeout(hook, 1);
    if (!p.lightRowsOf || !p.stepLightRows) { S.fault = 'no row maker'; return; }
    const w = p.lightRowsOf, s = p.stepLightRows;
    p.lightRowsOf = function (i) { const had = this.rowsOf.has(i), t = performance.now(), r = w.call(this, i); if (!had) S.whole.push([i, performance.now() - t, r ? 1 : 0]); return r; };
    p.stepLightRows = function () { const t = performance.now(), r = s.call(this); if (r) S.slices.push(performance.now() - t); return r; };
  };
  hook();
  return 1;
})()`;
/** one row a drawn frame: 0 her x, 1 her y, 2 body fills, 3 redraws, 4 framebuffers so far, 5 fills put off, 6 the standing pieces' fills */
const RECORD = `(() => {
  const G = window.__game.game, w = window.__game.world, gl = G.renderer.gl, S = window.__c = { rows: [], fbo: 0 };
  const f = gl.createFramebuffer; gl.createFramebuffer = function (...a) { S.fbo++; return f.apply(this, a); };
  const sum = (p) => Object.values(p.bodyWho).reduce((a, b) => a + (b[0] || 0), 0);
  const step = G.loop.callback; if (typeof step !== 'function') return 'no game step'; if (!w.pool) return 'no night pool';
  G.loop.callback = function (...a) {
    const p = w.pool, c = p.counters, n = sum(p), s = c.steadyFill || 0, r = c.redraw || 0, q = c.steadyWait || 0;
    try { return step.apply(this, a); }
    finally { S.rows.push([w.player.x, w.player.y, sum(p) - n, (c.redraw || 0) - r, S.fbo, (c.steadyWait || 0) - q, (c.steadyFill || 0) - s]); }
  };
  return '';
})()`;
type R = { fills: number; steady: number; redraw: number; fbo: number; slice: number; whole: number; crowns: string; moved: number; n: number };
const got: { base: R[]; head: R[] } = { base: [], head: [] };
const servers = [await serve(resolve(base)), await serve(resolve(head))];
const CROWNS = [392, 381, 279, 171, 270, 249, 268, 281];
const most = (xs: number[]): number => xs.reduce((a, b) => Math.max(a, b), 0);
try {
  for (let n = 0; n < runs * 2; n++) {
    const side = ((n + 1) >> 1) % 2 ? 'head' : 'base';
    const browser = await Browser.launch(), stop = setTimeout(() => void browser.close(), 240_000);
    try {
      const page = await browser.newPage(DESKTOP_1080);
      const scene = readStills([{ name: 'g', at: [12, 20], hour: '22:00', sky: 'clear', cloud: 0, moving: true, light: 'torch' }], knownHolds())[0]!;
      await wake(page, servers[side === 'base' ? 0 : 1]!.url, 'core/west-bank', pageQuery(scene));
      await page.eval(EARLY);
      await page.eval(`(() => { const g = window.__game, q = g.session, w = g.world; w.skyForce = 'clear'; q.pos = [12, 20]; q.report(q.pos, false, 'walk'); ${stillSceneWrite({ minute: 1320 })}; w.refresh(); w.placePlayer(12, 20); return 1; })()`);
      await page.eval('(window.__game.world.lightLantern(), 1)');
      let calm = 0;
      for (const end = Date.now() + 90_000; calm < 3; ) {
        if (Date.now() > end) throw new Error('did not settle');
        await sleep(500); await closeBoxes(page);
        calm = (await page.eval<boolean>(SETTLED)) && (await page.eval<number>(BUSY)) === 0 ? calm + 1 : 0;
      }
      if (!(await page.eval<boolean>('window.__game.world.lanternFor !== undefined'))) throw new Error('no light in her hand');
      await page.eval('window.__game.world.pool.why = true'); const fault = await page.eval<string>(RECORD); if (fault) throw new Error(fault);
      for (const key of ['ArrowUp', 'ArrowDown', 'ArrowUp', 'ArrowDown']) { await page.key(key, 'keyDown'); await sleep(2500); await page.key(key, 'keyUp'); await sleep(150); }
      const rows = await page.eval<number[][]>('window.__c.rows');
      const made = await page.eval<{ whole: [number, number, number][]; slices: number[]; fault?: string }>('window.__rowsMade'); if (made.fault) throw new Error(made.fault);
      const moved = rows.filter((r, k) => k > 0 && (r[0] !== rows[k - 1]![0] || r[1] !== rows[k - 1]![1])), ys = rows.map((r) => r[1]!);
      const r: R = {
        fills: most(rows.map((q) => q[2]!)), steady: most(rows.map((q) => q[6]!)), redraw: moved.reduce((a, q) => a + q[3]!, 0) / (moved.length || 1), fbo: rows.at(-1)![4]!,
        slice: most(made.slices), whole: most(made.whole.map((q) => q[1])), moved: moved.length, n: rows.length,
        crowns: made.whole.filter((q) => CROWNS.includes(q[0])).map((q) => `${q[0]}: ${q[1].toFixed(2)}`).join(', ') || 'none whole',
      };
      writeFileSync(`${outdir}/n${n + 1}-${side}.json`, JSON.stringify({ rows, made })); got[side].push(r);
      console.log(`run ${n + 1} ${side}: load ${loadavg()[0]!.toFixed(1)}, ${r.n} frames, ${r.moved} moving, y ${Math.min(...ys).toFixed(0)} to ${Math.max(...ys).toFixed(0)}; most body fills a frame ${r.fills} (standing pieces ${r.steady}); redraws a moving frame ${r.redraw.toFixed(3)}; framebuffers ${r.fbo}; longest slice ${r.slice.toFixed(2)} ms of ${made.slices.length}; longest whole map ${r.whole.toFixed(2)} ms of ${made.whole.length}; cut crowns made whole: ${r.crowns}`);
    } catch (e) { console.log(`run ${n + 1} ${side}: NOT VALID, ${String(e).slice(0, 300)}`); }
    finally { clearTimeout(stop); await browser.close().catch(() => {}); }
  }
} finally { for (const s of servers) s.server.close(); }
const top = (s: 'base' | 'head', k: 'fills' | 'redraw' | 'fbo' | 'slice' | 'whole'): number => most(got[s].map((r) => r[k]));
if (got.base.length < runs || got.head.length < runs || [...got.base, ...got.head].some((r) => r.moved < 60)) { console.log('NOT MEASURED: a run is missing or she hardly moved'); process.exit(4); }
const rows: [string, 'fills' | 'redraw' | 'fbo' | 'slice', number][] = [['most body fills in a frame', 'fills', 2], ['pool redraws a moving frame', 'redraw', 0], ['framebuffers made', 'fbo', 0], ['longest row-map slice, ms', 'slice', 0]];
let over = 0;
for (const [what, k, more] of rows) { const ok = top('head', k) <= top('base', k) + more; if (!ok) over++; console.log(`${what}: develop ${top('base', k).toFixed(3)}, head ${top('head', k).toFixed(3)}: ${ok ? 'holds' : 'OVER'}`); }
console.log(`longest whole row map: develop ${top('base', 'whole').toFixed(2)} ms, head ${top('head', 'whole').toFixed(2)} ms`);
process.exit(over ? 1 : 0);
