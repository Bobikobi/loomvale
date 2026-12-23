/**
 * The recorder of the counter gate (tools/src/counter-gate.ts): one browser, one load of the painted page, every scene walked through inside it.
 *
 * The page is loaded once (the load is most of the minutes, and the painted page's first settle is several of them); then for each scene she is set down at its place
 * (the session's own position and the body's, the way a load puts her), the hour is set, the light she holds is lit, and a fixed number of frames is recorded under the stepped clock
 * (stepped-clock.ts): every frame is one step of 1000/60 ms of game time, so what a frame draws does not depend on how fast the machine runs, and the counters of a frame (draw calls,
 * texture binds, framebuffers made) are those of the same moment of game time on every run.
 *
 * The clock is stepped from the first scene's first frame on, so the second scene's hour and light come in by stepping (`until`), not by waiting for the page's own frames.
 */
import { cpus, loadavg } from 'node:os';
import { resolve } from 'node:path';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import type { Viewport } from '../../game/e2e/cdp';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { ART_PX } from '../../game/e2e/walk';
import type { FeelLog } from './clip-gate-feel';
import { buildLog, FeelRunError, RECORDER, type Capture } from './feel-record';
import { futureLoadSetup } from './future-load';
import { FIRE_STAND, KINDLE_BESIDE_HER, placeTile, sceneOf, SceneFault, type Scene } from './feel-scenes';
import { BUSY, FROZEN_CLOCK, MOVING_HOLDS, QUIET_ROLLS, SEEDED_RANDOM, STEP_MS } from './stepped-clock';

/** The fewest frames a fixed-frame recording may ask for: a p90 of fewer is a guess. */
export const MIN_FRAMES = 30;

/** Why a fixed-frame recording is no recording, or undefined: it holds fewer frames than asked. */
export function framesFault(log: Pick<FeelLog, 'frames'>, asked: number): string | undefined {
  return log.frames.length >= asked ? undefined : `only ${log.frames.length} of the ${asked} frames asked for came in`;
}

export interface CounterOptions {
  dist: string;
  scenes: readonly string[];
  /** frames recorded a scene, after the warm-up */
  frames: number;
  /** steps of game time a scene is stepped through before its frames are recorded: the pictures and the light come in, the grass grows its ring */
  warmSteps?: number;
  /** the page's size (default 1920 x 1080): a smaller one draws fewer pixels, which a runner without a GPU pays for by the pixel; the counts are the baseline's own for that size */
  viewport?: Viewport;
  label?: string;
}

/** Steps taken after a scene is set down, before its frames count. */
export const WARM_STEPS = 30;
/** The most steps a transition may take (the hour's light coming in, a scene's expects): a scene that does not take in this many is a fault. */
export const UNTIL_STEPS = 400;

const RENDERER = `(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`;
const READ = '(() => { window.__feel.stop = true; const f = window.__feel; return { t: f.t, x: f.x, y: f.y, pose: f.pose, view: f.view, head: f.head, figH: f.figH, stand: f.stand, inputs: f.inputs, draws: f.draws, counts: f.counts, heap: f.heap, t0: f.t0 }; })()';

const step = (page: Pick<Page, 'eval'>, n = 1): Promise<unknown> => page.eval(`(() => { for (let i = 0; i < ${n}; i++) window.__step(${STEP_MS}); return 1; })()`);

/** Steps the clock until `js` is true (at most `UNTIL_STEPS`), a beat of real time between steps so the workers and uploads get their turn. */
async function until(page: Pick<Page, 'eval'>, js: string, what: string): Promise<number> {
  for (let i = 0; i < UNTIL_STEPS; i++) {
    if (await page.eval<boolean>(js)) return i;
    await step(page);
    await sleep(20);
  }
  throw new SceneFault(`did not come in within ${UNTIL_STEPS} steps: ${what}`);
}

/** What the scene holds now: its display objects (all, shown), each queue of the painted page's busy sum and whether each standing job is out. */
export const CENSUS = `(() => { const w = window.__game.world, P = window.__painted, l = w.children.list; return JSON.stringify({ kids: l.length, shown: l.filter((c) => c.visible).length, alpha: P.alphaQueue.length, shade: P.shadeQueue.length, later: P.laterQ.length, band: P.bandJobs.size, jobs: ['alphaJob', 'standingJob', 'standingStale', 'windJob', 'coverJob', 'fogNoiseJob'].map((k) => (P[k] ? 1 : 0)).join('') }); })()`;

/** The page's queues (workers, uploads, the lazy pictures) drained: a beat of real time and one step at a time, up to `DRAIN_STEPS`, returning the steps taken. A queue that does not empty does not fail the run: its work goes on in the frames. */
export const DRAIN_STEPS = 60;
/** a queue that has not gone down for this many steps in a row is a standing one (a job the page keeps for its life), not a backlog: waiting longer only costs minutes */
export const DRAIN_STALL = 6;
async function drain(page: Pick<Page, 'eval'>): Promise<number> {
  let best = Infinity;
  let still = 0;
  for (let i = 0; i < DRAIN_STEPS; i++) {
    const n = await page.eval<number>(BUSY);
    if (n === 0) return i;
    if (n < best) {
      best = n;
      still = 0;
    } else if (++still >= DRAIN_STALL) return i;
    await sleep(250);
    await step(page);
  }
  return DRAIN_STEPS;
}

/** Every scene of the list recorded in one page. A scene that did not take, or a recording short of frames, throws a FeelRunError naming it. */
const PROBE = `(() => {
  const real = performance.now.bind(performance), w = window.__game.world, pr = window.__pr = { gathers: 0, readAll: 0, firstMs: [], longestMs: 0, hotMax: 0 };
  w.measureCovers = true; w.verifyCovers = true;
  if (typeof w.openGather === 'function') {
    const proto = w.openGather;
    let seen;
    w.openGather = function () {
      const was = seen;
      const f0 = this.coverField, r0 = f0 ? f0.counts.round : 0, told = f0 ? f0.redrawn.size : 0, came = f0 ? f0.fresh.size : 0, ra0 = pr.readAll;
      const t = real(); try { proto.call(this); } catch (e) { pr.err = String(e && e.stack).slice(0, 600); throw e; } const ms = real() - t;
      const f = this.coverField;
      if (f && f !== was) { seen = f; pr.readAll++; const ra = f.readAll; f.readAll = function (l) { pr.readAll++; return ra.call(this, l); }; pr.firstMs.push(+ms.toFixed(2)); }
      else pr.longestMs = Math.max(pr.longestMs, +ms.toFixed(2));
      if (f) {
        (pr.top = pr.top || []).push({ ms: +ms.toFixed(2), gather: pr.gathers, frame: pr.upd, compared: f.counts.round - r0, told, came, first: f !== was, readAll: pr.readAll - ra0, all: f.all.length, hot: f.hot.length, at: [Math.round(w.player.x), Math.round(w.player.y)] });
        pr.top.sort((a, b) => b.ms - a.ms); pr.top.length = Math.min(pr.top.length, 8);
      }
      pr.gathers++; pr.last = ms; if (f) pr.hotMax = Math.max(pr.hotMax, f.hot.length);
    };
  }
  pr.jumps = []; let lx, ly; w.sys.events.on('postupdate', () => { const p = w.player; if (lx !== undefined && (Math.abs(p.x - lx) > 12 || Math.abs(p.y - ly) > 12)) pr.jumps.push([pr.gathers, lx, ly, p.x, p.y]); lx = p.x; ly = p.y; });
  pr.bad = []; pr.upd = 0; const pcs = w.poolCastersIn || w.poolCasters; const pcn = w.poolCastersIn ? 'poolCastersIn' : 'poolCasters'; w[pcn] = function (l) { const o = pcs.call(this, l); pr.casters = o.length; pr.lights = l.length; return o; }; const up = w.sys.sceneUpdate; w.sys.sceneUpdate = function (...x) { pr.upd++; try { return up.apply(this, x); } catch (e) { pr.updErr = String(e && e.stack).slice(0, 700); throw e; } };
  if (typeof w.openGather === 'function') {
    const co = w.coversOf;
    w.coversOf = function (p, pb, from) {
      const was = this.coverCounts.wrong, f0 = pr.gathers;
      const out = co.apply(this, from === undefined ? [p, pb] : [p, pb, from]);
      if (this.coverCounts.wrong > was && pr.bad.length < 5) {
        const lo = from === undefined ? p.depth : from, long = [], near = this.scanNear(p);
        this.coversLong(p, pb, near, lo, Math.min(1e9, lo + 8 * 16 * 1), this.frameAlpha, long, true);
        const a = new Set(out.map((c) => c.key)), b = new Set(long.map((c) => c.key));
        const tell = (k) => { const n = k.split('#')[0]; return near.filter((o) => o.texture.key === n).map((o) => { const q = this.coverField.recs.get(o); const bw = Math.abs(o.displayWidth), bx = o.x - o.originX * bw; return { now: [o.x, o.y, o.depth, bx, bw, o.visible, o.alpha, o.rotation, String(o.frame.name)], rec: q ? [q.x, q.y, q.d, q.bx, q.bw, q.visible, q.alpha, q.rotation, String(q.frame && q.frame.name)] : null, no: q && q.no, at: q && q.at, age: q ? this.coverField.epoch - q.epoch : null, ok: q && q.ok, sprite: o.type }; }).slice(0, 4); };
        const miss = [...b].filter((k) => !a.has(k)), extra = [...a].filter((k) => !b.has(k)).slice(0, 6);
        pr.bad.push({ g: pr.gathers, body: p.texture.key, at: [p.x, p.y], lo, n: [out.length, long.length], miss: miss.slice(0, 3).map((k) => k.slice(0, 90)), extra: extra.slice(0, 2).map((k) => k.slice(0, 40)), tell: miss.slice(0, 1).map(tell).map((l) => l.slice(0, 1)), order: miss.length + extra.length === 0 });
      }
      return out;
    };
  }
  window.__snap = () => { (pr.marks = pr.marks || []).push(pr.upd); const o = {}; for (const [k, v] of Object.entries(w.coverCounts)) o['c_' + k] = v; o.c_readAll = pr.readAll; o.c_gathers = pr.gathers; const f = w.coverField; o.hot = f ? f.hot.length : 0; o.all = f ? f.all.length : 0; o.kids = w.children.list.length; o.x = w.body.x; o.y = w.body.y; return o; };
  window.__gapGathers = (n) => { const out = []; if (!w.openGather) return out; for (let i = 0; i < n; i++) { w.gatherAt = -1e9; const og = w.openGather; let first; w.openGather = function () { og.call(this); if (first === undefined) first = pr.last; }; window.__step(1000 / 60); w.openGather = og; out.push(first === undefined ? -1 : +first.toFixed(2)); } return out; };
  return 1; })()`;

export async function recordCounters(o: CounterOptions): Promise<Record<string, FeelLog>> {
  const label = o.label ?? 'counters';
  if (!Number.isInteger(o.frames) || o.frames < MIN_FRAMES) throw new FeelRunError(`frames must be a whole number of at least ${MIN_FRAMES}`);
  let scenes: Scene[];
  try {
    scenes = o.scenes.map((s) => sceneOf(s));
  } catch (err) {
    throw new FeelRunError((err as Error).message);
  }
  // a page has one query (its weather and cloud), so scenes whose queries differ (the clear ones and the rain one) are recorded one page a query, in the order given
  const queries = new Set(scenes.map((s) => s.query));
  if (queries.size > 1) {
    const merged: Record<string, FeelLog> = {};
    for (const q of queries) Object.assign(merged, await recordCounters({ ...o, scenes: scenes.filter((s) => s.query === q).map((s) => s.name) }));
    return merged;
  }
  const query = scenes[0]!.query;
  process.env.E2E_NO_MAIN = '1';
  const openingInPage = (await import('../../game/e2e/opening')).IN_PAGE;
  const local = await serve(resolve(o.dist));
  let browser: Browser | undefined;
  const out: Record<string, FeelLog> = {};
  try {
    browser = await Browser.launch();
    const page = await browser.newPage(o.viewport ?? DESKTOP_1080);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SEEDED_RANDOM });
    const loaded = Date.now();
    await wake(page, local.url, 'core/west-bank', `${query}&hold=${MOVING_HOLDS.join(',')}`);
    const renderer = await page.eval<string>(RENDERER);
    if (process.env.E2E_GPU === '1' && /swiftshader|llvmpipe|no webgl/i.test(renderer)) throw new FeelRunError(`E2E_GPU=1 asked for a real GPU and the renderer is ${renderer}`);
    console.log(`[${label}] page loaded in ${((Date.now() - loaded) / 1000).toFixed(0)} s, ${renderer}`);
    await page.eval(openingInPage);
    await closeBoxes(page);
    await page.eval(QUIET_ROLLS);
    // the queues drain in real time (workers and uploads), then the clock is ours
    for (let k = 0; k < 120; k++) {
      await sleep(500);
      if ((await page.eval<number>(BUSY)) === 0 && k > 6) break;
    }
    await page.eval(PROBE);
    await page.eval(FROZEN_CLOCK);
    for (const scene of scenes) {
      const began = Date.now();
      const phases: string[] = [];
      let mark = Date.now();
      const lap = (what: string, steps: number): void => {
        phases.push(`${what} ${steps} steps ${((Date.now() - mark) / 1000).toFixed(0)} s`);
        mark = Date.now();
      };
      const tile = await placeTile(page, scene.place);
      const at = tile ?? (await page.eval<[number, number]>(`(() => { const s = __e2e.slot('core/town-square'); return [s.x + Math.floor(s.w / 2), s.y + Math.floor(s.h / 2)]; })()`));
      await page.eval(`(() => { const g = window.__game, t = ${JSON.stringify(at)}; g.session.pos = [t[0], t[1]]; g.session.state.player.at = [t[0], t[1]]; g.world.body.place(t); return 1; })()`);
      lap('place', await until(page, `(() => { const b = window.__game.world.body; return Math.floor(b.x / ${ART_PX}) === ${at[0]} && Math.floor(b.y / ${ART_PX}) === ${at[1]}; })()`, `the body at the place of ${scene.name}`));
      await page.eval(`(window.__painted.setMinute(${scene.minute}), 1)`);
      lap('light', await until(page, `Math.abs(window.__painted.litMinute - ${scene.minute}) <= 6`, `the light at minute ${scene.minute}`));
      if (scene.lantern) await page.eval(`(window.__game.world.lightLantern(), 1)`);
      if (scene.crowd) await page.eval(`(${futureLoadSetup()}, 1)`);
      if (scene.fire) {
        const put = `(() => { const g = window.__game, t = ${JSON.stringify(FIRE_STAND)}; g.session.pos = [t[0], t[1]]; g.session.state.player.at = [t[0], t[1]]; g.world.body.place(t); return 1; })()`;
        await page.eval(put);
        await step(page, 5);
        console.log('KINDLE ' + JSON.stringify(await page.eval(KINDLE_BESIDE_HER)));
        // the clock of the day is held, so the kindle's own busy time never runs out: it is taken off, and she goes back to the scene's place
        await step(page, 10);
        await page.eval(`(() => { const g = window.__game; g.session.state.player.busyUntil = 0; const t = ${JSON.stringify(at)}; g.session.pos = [t[0], t[1]]; g.session.state.player.at = [t[0], t[1]]; g.world.body.place(t); return 1; })()`);
        await step(page, 10);
      }
      let expects = 0;
      for (const e of scene.expects) expects += await until(page, e.js, `${scene.name}: ${e.what}`);
      lap('expects', expects);
      if (scene.crowd) console.log(`[${label}] ${scene.name} crowd: ${await page.eval<string>('JSON.stringify(window.__futureLoad)')}`);
      await closeBoxes(page);
      lap('drain', await drain(page));
      await step(page, o.warmSteps ?? WARM_STEPS);
      lap('warm', o.warmSteps ?? WARM_STEPS);
      // what stands in the page after the warm-up, printed so two runs whose counts differ can be told apart by what they hold
      phases.push(`census ${await page.eval<string>(CENSUS)}`);
      const res: Record<string, unknown> = { scene: scene.name };
      const snap = (): Promise<Record<string, number>> => page.eval(`window.__snap()`);
      const leg = async (name: string, keys: string[], n: number): Promise<void> => {
        const a = await snap(); let went = 0;
        for (const k of keys) {
          const p = await snap();
          if (k) await page.key(k, 'keyDown');
          await step(page, n);
          if (k) await page.key(k, 'keyUp');
          const q = await snap(); went += Math.hypot(q.x! - p.x!, q.y! - p.y!) / ART_PX;
        }
        const b = await snap(); const f = keys.length * n; const o: Record<string, number> = { frames: f, wentTiles: +went.toFixed(1) };
        for (const k of Object.keys(b)) if (k.startsWith('c_')) o[k.slice(2)] = ['wrong', 'checkedNear', 'readAll'].includes(k.slice(2)) ? b[k]! - a[k]! : +((b[k]! - a[k]!) / f).toFixed(1);
        o.hot = b.hot!; o.all = b.all!; o.kids = b.kids!; res[name] = o;
      };
      await page.eval(`(() => { const gl = window.__game.world.game.renderer.gl; for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) if (gl[k]) gl[k] = () => undefined; return 1; })()`);
      for (let i = 0; i < 4; i++) { await closeBoxes(page); await step(page, 5); }
      const state = async (at: string): Promise<void> => console.log('STATE ' + at + ' ' + await page.eval<string>(`(() => { const g = window.__game, w = g.world, s = g.session, p = window.__pr; return JSON.stringify({ upd: p.upd, updErr: p.updErr, night: w.night, falling: !!w.falling, held: w.stoneHeld, started: s.started, paused: s.paused, busy: s.busy, vis: w.player.visible, spr: [w.player.x, w.player.y], lit: w.night, waiting: s.waiting, room: !!w.room, blocking: g.ui && g.ui.blocking, lantern: w.lanternFor, pool: !!w.pool, tick: s.tick, hp: s.state.player.hp, pos: s.pos, body: [w.body.x, w.body.y], own: !!s.state.player.own, fires: [...w.fires.keys()].length, now: w.time.now, gathers: p.gathers, inPool: p.casters, lights: p.lights, ui: [...document.body.children].map((e) => e.className || e.id).slice(0, 12), layer: [...document.querySelectorAll('[class*=layer],[class*=card],[class*=dialog],[class*=overlay]')].map((e) => e.className).slice(0, 12) }); })()`));
      await state('before');
      await leg('standing', [''], 120);
      await state('stood');
      await leg('walking', ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'], 60);
      await state('walked');
      // an animal set down before her from far away, and taken away again, six times
      const herd = await page.eval<string>(`(() => { const w = window.__game.world, wl = w.wild; if (!wl) return 'none'; const pr = window.__pr; pr.wrong0 = w.coverCounts.wrong; const a = wl.world.animals.find((x) => wl.drawn.has(x.spot)) || wl.world.animals[0]; if (!a) return 'no animal'; pr.animal = a; pr.home = [...a.c.at]; const d = wl.drawn.get(a.spot); return a.kind + ' at ' + a.c.at + ' drawn ' + !!d; })()`);
      const seen: unknown[] = [];
      for (let i = 0; i < 6; i++) {
        seen.push(await page.eval(`(() => { const w = window.__game.world, pr = window.__pr, a = pr.animal, wl = w.wild; if (!a) return 0; const s = window.__game.session; const wild = wl.update; const put = ${i % 2 === 0} ? [s.pos[0], s.pos[1] + 0.5] : pr.home; let d = wl.drawn.get(a.spot); wl.update = function (...x) { wild.apply(this, x); d = wl.drawn.get(a.spot); if (d) { const pl = w.player; if (${i % 2 === 0}) d.spr.setPosition(pl.x, pl.y + 2).setDepth(pl.depth + 5).setVisible(true); else d.spr.setPosition((put[0] + 0.5) * 16, (put[1] + 1) * 16).setDepth((put[1] + 1) * 16).setVisible(true); } }; let hit = 0; for (let k = 0; k < 40; k++) { window.__step(1000 / 60); if (d && [...w.coverMade ? [1] : []].length) { const pb = w.player.getBounds(), b = d.spr.getBounds(); if (b.right > pb.x && b.x < pb.right && b.bottom > pb.y && b.y < pb.bottom && d.spr.depth > w.player.depth) hit++; } } wl.update = wild; return [hit, w.coverCounts.wrong - pr.wrong0, w.coverField ? w.coverField.hot.length : -1]; })()`));
      }
      console.log('ANIMAL ' + herd + ' ' + JSON.stringify(seen));
      res.gapGatherMs = await page.eval<number[]>('window.__gapGathers(6)');
      res.probe = await page.eval('window.__pr');
      console.log('RESULT ' + JSON.stringify(res));
      console.log('LONGEST ' + JSON.stringify({ load: loadavg().map((l) => +l.toFixed(1)), cores: cpus().length, ...(await page.eval<Record<string, unknown>>('({ marks: window.__pr.marks, top: window.__pr.top })')) }));
      void RECORDER; void READ; void buildLog; void framesFault;
    }
    return out;
  } catch (err) {
    if (err instanceof FeelRunError) throw err;
    if (err instanceof SceneFault) throw new FeelRunError(err.message);
    throw new FeelRunError(`the browser run failed: ${(err as Error).message}`);
  } finally {
    if (browser) await browser.close();
    await new Promise<void>((ok) => local.server.close(() => ok()));
  }
}

const [dist, ...sc] = process.argv.slice(2);
await recordCounters({ dist: dist!, scenes: sc, frames: 30, label: 'list' });
