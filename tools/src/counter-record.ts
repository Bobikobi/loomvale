/**
 * The recorder of the counter gate (tools/src/counter-gate.ts): one browser, one load of the painted page, every scene walked through inside it.
 *
 * The page is loaded once (the load is most of the minutes, and the painted page's first settle is several of them); then for each scene she is set down at its place
 * (`placeScript`: the session, the body and the drawn figure, which the view follows), the hour is set, the light she holds is lit, and a fixed number of frames is recorded under the stepped clock
 * (stepped-clock.ts): every frame is one step of 1000/60 ms of game time, so what a frame draws does not depend on how fast the machine runs, and the counters of a frame (draw calls,
 * texture binds, framebuffers made) are those of the same moment of game time on every run.
 *
 * A scene is refused when the middle of the view is not at its place (`viewFault`), before its frames and after them: the counts are of what the view holds, so a view left at the waking
 * place counts that place under every scene's name.
 *
 * The clock is stepped from the first scene's first frame on, so the second scene's hour and light come in by stepping (`until`), not by waiting for the page's own frames.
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

/** Every scene of the list recorded in one page. A scene that did not take, or a recording short of frames, throws a FeelRunError naming it. */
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
      // the camera follows her in a frame's own step
      await step(page);
      lap('place', await until(page, `(() => { const b = window.__game.world.body; return Math.floor(b.x / ${ART_PX}) === ${at[0]} && Math.floor(b.y / ${ART_PX}) === ${at[1]}; })()`, `the body at the place of ${scene.name}`));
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
      await page.eval(RECORDER);
      await step(page, o.frames + 2);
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
