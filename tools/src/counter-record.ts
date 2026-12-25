/**
 * The recorder of the counter gate (tools/src/counter-gate.ts): every scene on a fresh load of the painted page.
 *
 * A scene has a page of its own because a page keeps what the scenes before it loaded and lit: town-noon counted after two night scenes read 456 draws and 853 binds, alone 448 and 835
 * (24.12), so a count would hang on the order of the list. Once the page has settled she is set down at its place
 * (`placeScript`: the session, the body and the drawn figure, which the view follows), the hour is set, the light she holds is lit, and a fixed number of frames is recorded under the stepped clock
 * (stepped-clock.ts): every frame is one step of 1000/60 ms of game time, so what a frame draws does not depend on how fast the machine runs, and the counters of a frame (draw calls,
 * texture binds, framebuffers made) are those of the same moment of game time on every run.
 *
 * A scene is refused when the middle of the view is not at its place (`viewFault`), before its frames and after them: the counts are of what the view holds, so a view left at the waking
 * place counts that place under every scene's name. It is refused too when the land in the view is not all loaded (`landIn`, `GROUND_IN`): bare land draws less.
 *
 * The clock is stepped from the scene's first frame on, so its land, hour and light come in by stepping (`until`), not by waiting for the page's own frames.
 */
import { resolve } from 'node:path';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { T } from '../../game/src/config';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import type { Viewport } from '../../game/e2e/cdp';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { ART_PX } from '../../game/e2e/walk';
import type { FeelLog } from './clip-gate-feel';
import { buildLog, FeelRunError, RECORDER, type Capture } from './feel-record';
import { futureLoadSetup } from './future-load';
import { placeTile, sceneOf, SceneFault, type Scene } from './feel-scenes';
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
/** scratch: a step's uploads by size and code line, kept for the steps with more than 60 */
const NAMES = `(() => {
  const w = window.__game.world, gl = window.__game.game.renderer.gl; Error.stackTraceLimit = 30;
  let now = [], n = 0; window.__big = [];
  for (const fn of ['texImage2D', 'texSubImage2D']) { const was = gl[fn]; gl[fn] = function (...a) {
    const s = a[a.length - 1], o = fn === 'texImage2D' ? 3 : 4, long = a.length >= 9;
    now.push([fn, long ? a[o] : s && s.width, long ? a[o + 1] : s && s.height, s && s.constructor ? s.constructor.name : 'none', new Error().stack.split('\\n').slice(2).map((l) => l.trim().replace(/^at /, '').replace(/https?:[^)]*\\/assets\\//, '')).join(' < ')]);
    return was.apply(this, a); }; }
  const was = window.__step;
  window.__step = function (...a) { now = []; const m0 = window.__painted.minuteNow(); const r = was.apply(this, a); n++;
    if (now.length > 60) { const by = {}; for (const [fn, x, y, k, at] of now) { const key = fn + ' ' + x + 'x' + y + ' ' + k + ' | ' + at.slice(0, 900); by[key] = (by[key] || 0) + 1; }
      window.__big.push({ step: n, minute: [m0, window.__painted.minuteNow()], uploads: now.length, top: Object.entries(by).sort((p, q) => q[1] - p[1]).slice(0, 8) }); }
    return r; };
  return 1; })()`;
const READ = '(() => { window.__feel.stop = true; const f = window.__feel; return { t: f.t, x: f.x, y: f.y, pose: f.pose, view: f.view, head: f.head, figH: f.figH, stand: f.stand, inputs: f.inputs, draws: f.draws, counts: f.counts, heap: f.heap, t0: f.t0 }; })()';

const step = (page: Pick<Page, 'eval'>, n = 1): Promise<unknown> => page.eval(`(() => { for (let i = 0; i < ${n}; i++) window.__step(${STEP_MS}); return 1; })()`);

/** Steps the clock until `js` is true (at most `most` steps), a beat of real time between steps so the workers and uploads get their turn. */
async function until(page: Pick<Page, 'eval'>, js: string, what: string, most = UNTIL_STEPS): Promise<number> {
  for (let i = 0; i < most; i++) {
    if (await page.eval<boolean>(js)) return i;
    await step(page);
    await sleep(20);
  }
  throw new SceneFault(`did not come in within ${most} steps: ${what}`);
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

/**
 * She is set down on a tile: the session, the saved place, then the world's own `placePlayer`, which moves the body AND draws the figure there. The body alone (`body.place`) leaves the figure
 * and the view where they were, because a frame in which she does not walk draws neither. Not `teleport` (game/e2e/teleport.ts): it waits for the page's own frames, and here the clock is stepped.
 */
export const placeScript = (at: readonly [number, number]): string =>
  `(() => { const g = window.__game; g.session.pos = [${at[0]}, ${at[1]}]; g.session.state.player.at = [${at[0]}, ${at[1]}]; g.world.placePlayer(${at[0]}, ${at[1]}); return 1; })()`;

/** Where the view is, in world px (`T` a tile): its middle, its size and the bounds the camera is held in. */
export interface ViewAt {
  middle: [number, number];
  size: [number, number];
  /** x, y, width, height */
  bounds: [number, number, number, number];
}
export const VIEW_AT = `(() => { const c = window.__game.world.cameras.main, v = c.worldView, b = c.getBounds(); return { middle: [v.centerX, v.centerY], size: [v.width, v.height], bounds: [b.x, b.y, b.width, b.height] }; })()`;

/** How far, in world px, the view's middle may stand from where it belongs: half a tile, so the next tile's view is refused. */
export const VIEW_SLACK = T / 2;

/** Why the view is not at the scene's tile, or undefined when it is: its middle belongs on the figure's foot there, or as near as the map's edge lets the camera come. */
export function viewFault(v: ViewAt, at: readonly [number, number]): string | undefined {
  // her foot: the tile's middle and half a tile down (world.ts drawBody)
  const foot = [(at[0] + 0.5) * T, (at[1] + 0.5) * T + T / 2];
  const want = foot.map((f, i) => {
    const low = v.bounds[i]! + v.size[i]! / 2;
    const high = v.bounds[i]! + v.bounds[i + 2]! - v.size[i]! / 2;
    return Math.max(low, Math.min(high, f));
  });
  // written so a number that did not come (NaN) is a fault too
  if (want.every((w, i) => Math.abs(v.middle[i]! - w) <= VIEW_SLACK)) return undefined;
  return `the middle of the view is at ${v.middle.map(Math.round).join(',')}, not at ${want.map(Math.round).join(',')} (tile ${at.join(',')}): the frames would be counted at another place`;
}

/**
 * The land under the view is all here: a streamed land's units in view are lit and every layer of the units it holds for the view is laid, the relief too (it comes after the first layers).
 * A scene's place can lie in a unit the page has not loaded yet, and `BUSY` does not count what is still on its way.
 */
export const GROUND_IN = `(() => { const st = window.__painted.stream; if (!st) return true; const near = new Set(st.pinnedKeys()); return st.standingLit() && st.units.every((u) => !near.has(u.ux + ',' + u.uy) || u.layers.every((l) => st.state('painted:' + l.name + '@' + u.ux + ',' + u.uy) === 'resident')); })()`;
/** The land is here and what is made of it once (its shade, its cover, its water and fog) is made too. */
export const GROUND_DONE = `(${GROUND_IN} && window.__painted.deferredDone())`;
/** The layers of the view's land that are not laid, for the refusal's own words. */
export const GROUND_OUT = `(() => { const st = window.__painted.stream; if (!st) return ''; const near = new Set(st.pinnedKeys()); return st.units.filter((u) => near.has(u.ux + ',' + u.uy)).flatMap((u) => u.layers.map((l) => 'painted:' + l.name + '@' + u.ux + ',' + u.uy)).filter((k) => st.state(k) !== 'resident').map((k) => k + ' ' + st.state(k)).join(', ') || 'the units in view are not lit'; })()`;
/** The most steps the land of a new place may take: a unit's pictures are laid a band a step. */
export const GROUND_STEPS = 1500;

/**
 * Waits until the view stands at the scene's place and then until the land there is all in; the steps both took. In this order: the camera follows her at the end of a step and the land's
 * stream reads the camera's place in the next one, and the first steps after the clock is taken may run no frame at all, so the land asked about too early is the old place's.
 */
export async function landIn(page: Pick<Page, 'eval'>, at: readonly [number, number], scene: string, most = GROUND_STEPS): Promise<number> {
  let steps = 0;
  while (viewFault(await page.eval<ViewAt>(VIEW_AT), at)) {
    if (steps++ >= UNTIL_STEPS) throw new SceneFault(`did not come in within ${UNTIL_STEPS} steps: the view at the place of ${scene}`);
    await step(page);
    await sleep(20);
  }
  await step(page, 2);
  try {
    return steps + 2 + (await until(page, GROUND_DONE, `the land at the place of ${scene}`, most));
  } catch (err) {
    if (!(err instanceof SceneFault)) throw err;
    throw new SceneFault(`${err.message} (${(await page.eval<boolean>(GROUND_IN)) ? 'its layers are all in, what is made of them is not' : await page.eval<string>(GROUND_OUT)})`);
  }
}

/** Every scene of the list recorded, each in a page of its own. A scene that did not take, or a recording short of frames, throws a FeelRunError naming it. */
export async function recordCounters(o: CounterOptions): Promise<Record<string, FeelLog>> {
  const label = o.label ?? 'counters';
  if (!Number.isInteger(o.frames) || o.frames < MIN_FRAMES) throw new FeelRunError(`frames must be a whole number of at least ${MIN_FRAMES}`);
  let scenes: Scene[];
  try {
    scenes = o.scenes.map((s) => sceneOf(s));
  } catch (err) {
    throw new FeelRunError((err as Error).message);
  }
  // a page keeps what the scenes before it loaded and lit, so each scene is counted on a fresh one, in the order given
  if (scenes.length > 1) {
    const merged: Record<string, FeelLog> = {};
    for (const s of scenes) Object.assign(merged, await recordCounters({ ...o, scenes: [s.name] }));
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
    await wake(page, local.url, 'core/west-bank', query);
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
      const holdsPlace = async (when: string): Promise<void> => {
        const away = viewFault(await page.eval<ViewAt>(VIEW_AT), at);
        if (away) throw new SceneFault(`the scene ${scene.name} did not take, ${when}: ${away}`);
      };
      await page.eval(placeScript(at));
      lap('place', await until(page, `(() => { const b = window.__game.world.body; return Math.floor(b.x / ${ART_PX}) === ${at[0]} && Math.floor(b.y / ${ART_PX}) === ${at[1]}; })()`, `the body at the place of ${scene.name}`));
      lap('land', await landIn(page, at, scene.name));
      await page.eval(`(window.__painted.setMinute(${scene.minute}), 1)`);
      lap('light', await until(page, `Math.abs(window.__painted.litMinute - ${scene.minute}) <= 6`, `the light at minute ${scene.minute}`));
      if (scene.lantern) await page.eval(`(window.__game.world.lightLantern(), 1)`);
      if (scene.crowd) await page.eval(`(${futureLoadSetup()}, 1)`);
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
      await holdsPlace('before its frames');
      if (!(await page.eval<boolean>(GROUND_IN))) throw new SceneFault(`the scene ${scene.name} did not take: the land in its view is not all loaded (${await page.eval<string>(GROUND_OUT)})`);
      // scratch: develop's recorder (it reads in the frame) and this branch's, side by side in one page over the same frames
      const { RECORDER: OLD } = await import('./feel-record-old');
      await page.eval(OLD.replaceAll('window.__feel ', 'window.__feelOld '));
      await page.eval(RECORDER);
      for (const [key, n] of [['ArrowRight', 60], ['ArrowLeft', 60], ['ArrowUp', 30], ['ArrowDown', 30]] as const) {
        await page.key(key, 'keyDown');
        for (let i = 0; i < n; i += 5) { await step(page, 5); await sleep(20); }
        await page.key(key, 'keyUp');
        await step(page, 20);
      }
      console.log('SAME ' + (await page.eval<string>(`(() => { const o = window.__feelOld, f = window.__feel; o.stop = f.stop = true; const n = Math.min(o.t.length, f.t.length), off = []; let worst = 0, nulls = 0, figs = 0;
        for (let i = 0; i < n; i++) { const a = o.head[i], b = f.head[i]; if (b === null) nulls++; const d = Math.abs(a - b); if (!(d <= 1e-9)) off.push([i, o.pose[i], a, b]); else worst = Math.max(worst, d); if (o.figH[i] !== f.figH[i]) figs++; }
        return JSON.stringify({ frames: [o.t.length, f.t.length], poses: new Set(f.pose).size, sheets: [...new Set(f.pose.map((p) => p.split('#')[0]))], headsOff: off.length, first: off.slice(0, 3), worst, nulls, figHOff: figs, stand: [o.stand, f.stand], fault: f.rowFault || null, oldFault: o.rowFault || null }); })()`)));
      const cap = await page.eval<Capture>(READ);
      await holdsPlace('after its frames');
      const log = buildLog(cap, { load_avg: 0, screen_h_px: (o.viewport ?? DESKTOP_1080).height, scene: scene.name });
      const fault = framesFault(log, o.frames);
      if (fault) throw new FeelRunError(`${scene.name}: ${fault}`);
      lap('record', o.frames + 2);
      console.log(`[${label}] ${scene.name}: ${log.frames.length} frames in ${((Date.now() - began) / 1000).toFixed(0)} s (${phases.join(', ')})`);
      out[scene.name] = log;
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
