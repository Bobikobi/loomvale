/**
 * The valley's frame-time walk (charter rows G8 / B3): the first ten minutes' route walked for a fixed time with the CPU slowed, on a phone
 * viewport and a desktop one, against a local build or a deployed page, best of N. It MEASURES; it is not a gate (it is slow, and a
 * headless browser on software GL inflates ordinary frames, so only the freezes compare between builds). Not part of CI's e2e.
 *
 *   [E2E_GPU=1] pnpm perf:valley [--runs 2] [--url https://loomvale.vercel.app/play/] [--viewport phone|desktop|all] [--secs 40] [--cpu 4]
 *                    [--preset auto|low|medium|high[,..]] [--counters on|off] [--sky clear|rain|fog] [--reduced] [--query '&k=v'] [--dist game/dist] [--out dir] [--label name]
 *
 * --preset writes the player's quality setting before the page loads (a headless browser is never "mid" for Auto, so Auto is high there; `medium` is what
 * Auto gives the named phone); a comma list (`--preset low,medium,high`) walks each preset in turn and ends with one table of them (p50, p95 and max of the frame,
 * and the page's counters of the same run: lights, particles in view and full-screen layers, charter B14 to B16). --counters off leaves the counters out of the page
 * (the pair of a run for their own cost; they are on by default here). --sky holds the day's weather (?sky=, the debug door). --reduced sets the player's own reduced-motion setting.
 * E2E_GPU=1 draws on this machine's real GPU (cdp.ts) and the run refuses a software renderer; without it the run is SwiftShader and says so.
 * Every run also samples the particles alive every 250 ms (charter B15): all the world's emitters, and those whose particle lies in the camera's view.
 *
 * One cold browser per run (a fresh profile: nothing cached). The save is fixed: the west-bank wake (seed 6), the name cut, the bridge mended
 * by hand off the clock (the keystone put in the bag, the walk to the bridge, the act the Mend button makes), and the feet back on the wake
 * tile. The window then walks the opening e2e's route with the opening's own planner (`__e2e.plan`, opening.ts IN_PAGE): the bridge, the camp
 * fire, the town square (one step in, the word in town closed), the ruined house at the town's edge, the night ruins' gate, and round again
 * until the time is up. Only that window has the CPU slowed; the boot is timed at full speed.
 *
 * One JSON per run in <out> (valley-walk-<label>-<viewport>-<n>.json, with the raw frames), and one summary line per run and per viewport's
 * best on stdout. The best run is the one with the shortest freeze, then the fewest frames over 50 ms, then the fewest over 20 ms (frame-stats.ts bestOf);
 * every run's own JSON stays, so the other runs' freezes are not lost to the best-of.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg, cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, type Page, type Viewport } from './cdp';
import { boxRoute } from '../src/walking';
import { bestOf, bootBytes, countersText, presetTable, summarize, type CountersRead, type FrameLog, type FrameSummary, type PresetRow } from './frame-stats';
import { paceOf, paceText, type Pace } from './frame-pace';
import { START, closeBoxes, serve, wake } from './frame-probe';
import { SYSTEMS, systemRows, systemTable } from './frame-systems';
import { DESKTOP_1080, PHONE } from './viewports';
import { type Dir, FreeWalk, VEC } from './walk';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const VIEWPORTS: Record<string, Viewport> = { phone: PHONE, desktop: DESKTOP_1080 };

interface Options {
  runs: number;
  url: string | null;
  viewports: string[];
  secs: number;
  cpu: number;
  dist: string;
  out: string;
  label: string;
  preset: string;
  /** the presets to walk, in order: `--preset low,medium,high` walks each in its own runs and the run ends with the table of them */
  presets: string[];
  /** the page's frame counters (B14 to B16) on, the default; `--counters off` is the pair of a run for the counters' own cost */
  counters: boolean;
  sky: string;
  /** extra query for the page, e.g. `&sway=off` or `&rich=detail,light,motion` (the page's own ?rich= then wins over the preset): ablation runs */
  query: string;
  /** write the walk window's CPU profile and print its top self-time functions */
  profile: boolean;
  reduced: boolean;
  /** time each system's methods in the page and write the ms per frame at p50 / p95 (frame-systems.ts); 'types' also times each kind of drawn object */
  systems: '' | 'systems' | 'types';
  /** a script file run in the page once the world is built, before the walk: a trial of a change without a rebuild (an A/B run against the same page without it) */
  inject: string;
}

function parseArgs(argv: readonly string[]): Options {
  const get = (name: string): string | undefined => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const viewport = get('viewport') ?? 'all';
  const url = get('url') ?? null;
  const o: Options = {
    runs: Number(get('runs') ?? 2),
    url: url ? (url.endsWith('/') ? url : `${url}/`) : null,
    viewports: viewport === 'all' ? ['phone', 'desktop'] : [viewport],
    secs: Number(get('secs') ?? 40),
    cpu: Number(get('cpu') ?? 4),
    dist: resolve(get('dist') ?? join(GAME_DIR, 'dist')),
    out: resolve(get('out') ?? join(GAME_DIR, '..', '.scratch', 'valley-walk')),
    label: get('label') ?? (url ? new URL(url).hostname.split('.')[0]! : 'local'),
    preset: get('preset') ?? 'auto',
    presets: (get('preset') ?? 'auto').split(','),
    counters: get('counters') ? get('counters') === 'on' : !url, // a deployed page may predate the counters: off there unless asked
    sky: get('sky') ?? '',
    query: get('query') ?? '',
    profile: argv.includes('--profile'),
    reduced: argv.includes('--reduced'),
    inject: get('inject') ?? '',
    systems: argv.includes('--systems') ? (argv[argv.indexOf('--systems') + 1] === 'types' ? 'types' : 'systems') : '',
  };
  if (!(o.runs >= 1) || !(o.secs > 0) || !(o.cpu >= 1) || o.viewports.some((v) => !VIEWPORTS[v]) || !o.presets.every((p) => ['auto', 'low', 'medium', 'high'].includes(p)) || !['', 'clear', 'rain', 'fog'].includes(o.sky) || new Set(o.presets).size !== o.presets.length || !['on', 'off', undefined].includes(get('counters')) || (!o.counters && /[?&](stats|counters)=1/.test(o.query))) {
    throw new Error('usage: pnpm perf:valley [--runs N>=1] [--url URL] [--viewport phone|desktop|all] [--secs S>0] [--cpu K>=1] [--preset auto|low|medium|high[,..]] [--counters on|off] [--sky clear|rain|fog] [--reduced] [--query &k=v] [--profile] [--systems [types]] [--inject file.js] [--dist DIR] [--out DIR] [--label NAME]');
  }
  return o;
}

interface CpuProfile {
  nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] }[];
  samples: number[];
  timeDeltas: number[];
}

/** The profile's functions by self time (ms), the top rows as text. */
function topSelf(p: CpuProfile): string {
  const byId = new Map(p.nodes.map((nd) => [nd.id, nd]));
  const self = new Map<string, number>();
  p.samples.forEach((id, i) => {
    const f = byId.get(id)!.callFrame;
    const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop() ?? ''}:${f.lineNumber}`;
    self.set(key, (self.get(key) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000);
  });
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, ms]) => `  ${Math.round(ms).toString().padStart(6)} ms  ${k}`).join('\n');
}

/** In the page, before it loads: when the title, the built valley and the woken character first show, with the bytes fetched by then. */
const BOOT_MARKS = `(() => {
  const M = (window.__boot = {});
  // the default buffer holds 250 entries and the boot fetches more: the bytes at a moment would stop counting at the 250th
  performance.setResourceTimingBufferSize(5000);
  const snap = () => {
    const all = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
    return { ms: performance.now(), entries: all.map((e) => [e.transferSize || 0, e.decodedBodySize || 0]) };
  };
  const mark = (k) => { if (!M[k]) M[k] = snap(); };
  const look = () => {
    try {
      if (document.querySelector('.title-screen button')) mark('title');
      const g = window.__game;
      if (g && g.world) mark('built');
      if (g && g.session && g.session.started) { mark('play'); return true; }
    } catch (e) {}
    return false;
  };
  new MutationObserver(() => { look(); }).observe(document, { childList: true, subtree: true });
  const id = setInterval(() => { if (look()) clearInterval(id); }, 5);
})()`;

/** In the page: this browser's WebGL renderer, as the game's own canvas would name it. */
const RENDERER = `(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'no webgl'; })()`;

/**
 * In the page: every 250 ms, the particles alive in the world scene's emitters (charter B15) and, of those, the ones inside the camera's view.
 * Read through `emitter.alive`, so it counts what the game keeps, not what a frame draws. Stop with `window.__particlesStop = 1`.
 */
const PARTICLES = `(() => {
  const P = window.__particles = { total: [], view: [], emitters: 0, by: {} };
  const id = setInterval(() => {
    if (window.__particlesStop) { clearInterval(id); return; }
    const w = window.__game.world, v = w.cameras.main.worldView;
    let total = 0, view = 0, n = 0;
    for (const o of w.children.list) {
      if (!o || !Array.isArray(o.alive)) continue;
      n += 1;
      total += o.alive.length;
      const row = P.by[(o.texture && o.texture.key) || '?'] ??= [0, 0];
      row[0] += o.alive.length;
      for (const q of o.alive) if (q.x >= v.x && q.x <= v.right && q.y >= v.y && q.y <= v.bottom) { view += 1; row[1] += 1; }
    }
    P.total.push(total); P.view.push(view); P.emitters = n;
  }, 250);
  return 1;
})()`;

/** The ground pages of 16 x 16 tiles (groundchunks.ts CHUNK) a walk's feet crossed between, and how many distinct pages and tiles it stood on: the walk must cross a page border (charter B4). */
function bordersOf(tiles: readonly [number, number][]): { page_borders_crossed: number; pages: number } {
  // the log holds the feet's tile (START: the body's units are 64 to a tile); a page is 16 tiles
  const page = (t: readonly [number, number]) => `${Math.floor(t[0] / 16)},${Math.floor(t[1] / 16)}`;
  let crossed = 0;
  for (let i = 1; i < tiles.length; i++) if (page(tiles[i]!) !== page(tiles[i - 1]!)) crossed += 1;
  return { page_borders_crossed: crossed, pages: new Set(tiles.map(page)).size };
}

interface Particles {
  total: number[];
  view: number[];
  emitters: number;
  /** by the emitter's texture: the alive and the in-view particles summed over the samples */
  by: Record<string, [number, number]>;
}

/** The mean and the most of a series, 1 place. */
const meanMax = (a: readonly number[]): { mean: number; max: number } => ({ mean: Number((a.reduce((x, y) => x + y, 0) / Math.max(a.length, 1)).toFixed(1)), max: Math.max(0, ...a) });

interface Marks {
  [k: string]: { ms: number; entries: [number, number][] } | undefined;
}

interface Plan {
  path: Dir[];
  face: Dir;
  goal: [number, number];
}

interface Leg {
  to: string;
  state: 'ok' | 'no-route' | 'stuck' | 'time';
  from_s: number;
  to_s: number;
}

const mb = (bytes: number): number => Number((bytes / 1048576).toFixed(1));

async function heap(page: Page): Promise<{ used_mb: number; retained_mb: number; nodes: number }> {
  const read = async (): Promise<Record<string, number>> => {
    const r = await page.send<{ metrics: { name: string; value: number }[] }>('Performance.getMetrics');
    return Object.fromEntries(r.metrics.map((m) => [m.name, m.value]));
  };
  const before = await read();
  await page.send('HeapProfiler.collectGarbage');
  const after = await read();
  return { used_mb: mb(before.JSHeapUsedSize ?? 0), retained_mb: mb(after.JSHeapUsedSize ?? 0), nodes: after.Nodes ?? 0 };
}

/** Follow the opening planner's goal by a swept route over tile edges and trunks, replanning after a slide. */
export async function leg(page: Page, walk: FreeWalk, rect: object, deadline: number, enter: boolean): Promise<Leg['state']> {
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  for (let attempt = 0; attempt < 3; attempt++) {
    const plan = await page.eval<Plan | null>(`__e2e.plan(${JSON.stringify(rect)})`);
    if (!plan) return 'no-route';
    const world = await page.eval<{ rows: string[]; edges: string[]; discs: [number, number, number][] }>(`(() => {
      const m = window.__game.bundle.map, rows = [], edges = [], dirs = ${JSON.stringify(dirs)};
      for (let y = 0; y < m.height; y++) {
        let row = '', edge = '';
        for (let x = 0; x < m.width; x++) {
          const from = [x, y];
          row += __e2e.open(x, y, from) ? '1' : '0';
          let mask = 0;
          dirs.forEach(([dx, dy], i) => { if (x + dx >= 0 && y + dy >= 0 && x + dx < m.width && y + dy < m.height && __e2e.open(x + dx, y + dy, from)) mask |= 1 << i; });
          edge += mask.toString(16);
        }
        rows.push(row);
        edges.push(edge);
      }
      const g = window.__game, trunks = (g.painted && g.painted.trunkDiscs) || [];
      // what the body meets as the world hands it: the trunks, the kit props' feet and the nodes standing (world.ts: kitFeet over the painted trunks)
      const all = g.world.kitFeet ? g.world.kitFeet(g.session, trunks) : trunks;
      return { rows, edges, discs: all.map((d) => [d.x, d.y, d.r]) };
    })()`);
    const discs = world.discs.map(([x, y, r]) => ({ x, y, r }));
    const open = (tx: number, ty: number, [fx, fy]: readonly [number, number]): boolean => {
      if (tx === fx && ty === fy) return world.rows[ty]?.[tx] === '1';
      const edge = dirs.findIndex(([dx, dy]) => fx + dx === tx && fy + dy === ty);
      const mask = world.edges[fy]?.[fx];
      return edge >= 0 && mask !== undefined && (Number.parseInt(mask, 16) & (1 << edge)) !== 0;
    };
    const from = await walk.feet();
    const route = boxRoute(from, { tile: plan.goal }, open, discs, 8);
    if (!route) return 'no-route';
    for (const run of route) {
      if (Date.now() >= deadline) return 'time';
      await walk.holdRun(run.dir, [run.x, run.y]);
    }
    const at = await page.eval<[number, number]>('__e2e.state().pos');
    if (at[0] !== plan.goal[0] || at[1] !== plan.goal[1]) {
      if (!(await walk.closeBox())) await sleep(200);
      continue;
    }
    if (enter && Date.now() < deadline) {
      // one step on into what was walked to: the word in town opens a box, which a player taps away
      const into: [number, number] = [plan.goal[0] + VEC[plan.face][0], plan.goal[1] + VEC[plan.face][1]];
      if (await page.eval<boolean>(`__e2e.open(${into[0]}, ${into[1]}, [${plan.goal[0]}, ${plan.goal[1]}])`)) {
        await walk.holdTo(into, 'one step in', 10_000);
        await sleep(300);
        if (!(await walk.closeBox())) await closeBoxes(page);
      }
    }
    return 'ok';
  }
  return 'stuck';
}

/** The setup that is off the clock: the keystone, the walk to the bridge and the mend the button makes, the box after it closed, the feet back on the wake tile. */
export async function mendBridge(page: Page, walk: FreeWalk, wakeTile: [number, number]): Promise<void> {
  await page.eval(`(() => { const p = window.__game.session.state.player; p.bag['core/keystone'] = (p.bag['core/keystone'] ?? 0) + 1; return 1; })()`);
  const bridge = await page.eval<object>(`__e2e.slot('core/old-bridge')`);
  const state = await leg(page, walk, bridge, Date.now() + 60_000, false);
  if (state !== 'ok') throw new Error(`setup: the walk to the bridge ended ${state}`);
  const standing = await page.eval<[number, number]>('__e2e.state().pos');
  const done = await page.eval<boolean>(`(() => { const r = window.__game.session.act({ t: 'restore', restore: 'core/old-bridge', at: ${JSON.stringify(standing)} }); return !!r && r.ok !== false; })()`);
  if (!done) throw new Error('setup: the game refused the mend');
  await page.waitFor(`!window.__game.session.busy`, 'the mend to finish', 30_000);
  await sleep(500);
  await closeBoxes(page);
  const back = await page.eval<boolean>(`__e2e.plan({ x: ${wakeTile[0]}, y: ${wakeTile[1]}, w: 1, h: 1 }) !== null`);
  if (!back) throw new Error('setup: no way back to the wake tile');
  const home = await leg(page, walk, { x: wakeTile[0], y: wakeTile[1], w: 1, h: 1 }, Date.now() + 60_000, false);
  if (home !== 'ok') throw new Error(`setup: the walk back to the wake tile ended ${home}`);
}

interface RunResult {
  summary: FrameSummary;
  /** the walk's pace against its own median (frame-pace.ts): the hitches and the p95 share */
  pace: Pace;
  /** the page's counters over the window (null with `--counters off`) */
  counters: CountersRead | null;
  /** the machine's 1-minute load average at the start and at the end of the run */
  load: [number, number];
  json: Record<string, unknown>;
}

async function playOne(openingInPage: string, browser: Browser, url: string, name: string, viewport: Viewport, o: Options, n: number): Promise<RunResult> {
  const page = await browser.newPage(viewport);
  const net = { requests: 0, transfer: 0, decoded: 0 };
  await page.send('Network.enable');
  page.on('Network.requestWillBeSent', () => void (net.requests += 1));
  page.on('Network.loadingFinished', (p) => void (net.transfer += Number(p.encodedDataLength ?? 0)));
  page.on('Network.dataReceived', (p) => void (net.decoded += Number(p.dataLength ?? 0)));
  await page.send('Performance.enable');
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: BOOT_MARKS });
  // the player's settings, written before the game reads them: a preset by name, and the reduced-motion choice
  if (o.preset !== 'auto' || o.reduced) {
    const settings = { quality: o.preset, frameCap: 'auto', reducedMotion: o.reduced, textSize: 16, stickSide: 'left', buttonSize: 'medium' };
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('openfold.settings.1', ${JSON.stringify(JSON.stringify(settings))}); } catch (e) {}` });
  }
  const load1 = loadavg()[0]!;
  const started = new Date().toISOString();

  await wake(page, url, 'core/west-bank', (o.sky ? `&sky=${o.sky}` : '') + (o.counters ? '&counters=1' : '') + o.query);
  const renderer = await page.eval<string>(RENDERER);
  const software = /swiftshader|llvmpipe|no webgl/i.test(renderer);
  if (process.env.E2E_GPU === '1' && software) throw new Error(`E2E_GPU=1 asked for a real GPU and the renderer is ${renderer}`);
  // the groups this page really draws (RICH, exposed by the debug door): the run says which, so a preset that did not take shows in its own json
  const rich = await page.eval<{ detail: boolean; motion: boolean; light: boolean; motionFull?: boolean }>('({ ...window.__game.rich })');
  const marks = await page.eval<Marks>('window.__boot');
  const atPlay = { ...net };
  const bootHeap = await heap(page);

  if (o.inject) console.log(`[${name} #${n}] inject ${o.inject}: ${JSON.stringify(await page.eval(readFileSync(resolve(o.inject), 'utf8')))}`);
  await page.eval(openingInPage);
  const walk = new FreeWalk(page, viewport.mobile);
  const wakeTile = await page.eval<[number, number]>('__e2e.state().pos');
  await mendBridge(page, walk, wakeTile);
  const dayMs = await page.eval<number>('window.__game.bundle.params.day_length_ms');
  // the route, from the opening's own order: the bridge, the camp fire, the town square, the ruined house, the night ruins' gate
  const rects = await page.eval<{ to: string; rect: object; enter: boolean }[]>(`(() => {
    const slot = (id) => __e2e.slot(id), camp = slot('core/camp');
    return [
      { to: 'core/old-bridge', rect: slot('core/old-bridge'), enter: false },
      { to: 'core/camp (the fire)', rect: { x: camp.x + 2, y: camp.y + 2, w: 1, h: 1 }, enter: false },
      { to: 'core/town-square', rect: slot('core/town-square'), enter: true },
      { to: 'core/town-edge (the ruined house)', rect: slot('core/town-edge'), enter: false },
      { to: 'core/ruins-gate', rect: slot('core/ruins-gate'), enter: false },
    ];
  })()`);

  await sleep(1500);
  const start = await heap(page);
  if (o.cpu > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: o.cpu });
  await page.eval(START);
  await page.eval(PARTICLES);
  if (o.counters) await page.eval(`window.__game.countsReset()`);
  if (o.systems) console.log(`[${name} #${n}] systems: ${await page.eval<string>(SYSTEMS(o.systems === 'types'))}`);
  if (o.profile) {
    await page.send('Profiler.enable');
    await page.send('Profiler.setSamplingInterval', { interval: 500 });
    await page.send('Profiler.start');
  }
  const t0 = Date.now();
  const deadline = t0 + o.secs * 1000;
  const legs: Leg[] = [];
  let guard = 0;
  while (Date.now() < deadline && guard < 40) {
    const target = rects[guard % rects.length]!;
    guard += 1;
    const from_s = (Date.now() - t0) / 1000;
    let state: Leg['state'];
    try {
      state = await leg(page, walk, target.rect, deadline, target.enter);
    } catch (e) {
      console.error(`[${name} #${n}] leg to ${target.to}: ${String(e).slice(0, 100)}`);
      state = 'stuck';
      await walk.release();
      await walk.closeBox();
    }
    legs.push({ to: target.to, state, from_s: Number(from_s.toFixed(1)), to_s: Number(((Date.now() - t0) / 1000).toFixed(1)) });
    if (state === 'no-route' || state === 'stuck') {
      // two legs in a row that cannot be walked end the window: the save is not what the route needs
      if (legs.length >= 2 && ['no-route', 'stuck'].includes(legs[legs.length - 2]!.state)) break;
    }
  }
  await walk.release();
  if (o.profile) {
    const { profile } = await page.send<{ profile: CpuProfile }>('Profiler.stop');
    writeFileSync(join(o.out, `valley-walk-${o.label}-${name}-${n}.cpuprofile`), JSON.stringify(profile));
    console.log(`[${name} #${n}] profile top self time:\n${topSelf(profile)}`);
  }
  const sys = o.systems ? await page.eval<{ frames: Record<string, number>[]; inventory: unknown }>(`(() => { window.__sysStop = 1; return { frames: window.__sys.frames, inventory: window.__sys.inventory }; })()`) : null;
  const sysRows = sys ? systemRows(sys.frames) : null;
  if (sys) writeFileSync(join(o.out, `valley-walk-${o.label}-${name}-${n}.frames.json`), JSON.stringify(sys.frames));
  if (sys) writeFileSync(join(o.out, `valley-walk-${o.label}-${name}-${n}.cost.json`), JSON.stringify(await page.eval('window.__cost')));
  if (sysRows) console.log(`[${name} #${n}] ms per frame by system (${sys!.frames.length} frames; # rows are calls per frame):\n${systemTable(sysRows)}`);
  const counters = o.counters ? await page.eval<{ summary: CountersRead; detail: unknown; frames: number }>(`({ summary: window.__game.countsSummary(), detail: window.__game.countsDetail(), frames: window.__game.counts.frames })`) : null;
  const injected = o.inject ? await page.eval<unknown>('window.__injectRead ? window.__injectRead() : null') : null;
  if (injected) console.log(`[${name} #${n}] inject read: ${JSON.stringify(injected)}`);
  const particles = await page.eval<Particles>(`(() => { window.__particlesStop = 1; return window.__particles; })()`);
  const raw = await page.eval<FrameLog & { bake: [string, number, number][] }>(`(() => { window.__stutterStop = 1; const S = window.__stutter; return { t: S.t, at: S.at, tile: S.tile, game: S.game, long: S.long, bake: S.bake }; })()`);
  if (o.cpu > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const end = await heap(page);
  const summary = summarize(raw, dayMs);
  const pace = paceOf(raw.t.slice(1), raw.at.slice(1));
  const strips = raw.bake.filter((b) => b[0] === 'bakeUnit').map((b) => b[2]);
  const uploads = raw.bake.filter((b) => b[0] === 'upload').map((b) => b[2]);
  const boot = (key: string) => {
    const m = marks[key];
    return m ? { ms: Math.round(m.ms), ...bootBytes(m.entries.map(([transfer, decoded]) => ({ transfer, decoded }))) } : null;
  };
  const visited = new Set(raw.tile.map((t) => t.join(','))).size;
  const json = {
    tool: 'valley-walk',
    url,
    label: o.label,
    viewport: { name, width: viewport.width, height: viewport.height, mobile: viewport.mobile },
    run: n,
    started,
    machine: { cpu: cpus()[0]?.model ?? '', load1_at_start: Number(load1.toFixed(2)), load1_at_end: Number(loadavg()[0]!.toFixed(2)) },
    probe: { cpu_throttle: o.cpu, window_secs_asked: o.secs, wake: 'core/west-bank (seed 6)', input: viewport.mobile ? 'touch stick' : 'keyboard', gl: software ? 'swiftshader (software)' : `gpu: ${renderer}`, preset: o.preset, rich, sky: o.sky || 'the day\'s own', query: o.query, reduced_motion: o.reduced, start_tile: wakeTile },
    boot: {
      title_ms: boot('title')?.ms ?? null,
      built_ms: boot('built')?.ms ?? null,
      play_ms: boot('play')?.ms ?? null,
      at_title: boot('title'),
      at_built: boot('built'),
      at_play: boot('play'),
      wire_at_play: { requests: atPlay.requests, transfer_bytes: atPlay.transfer, decoded_bytes: atPlay.decoded },
      wire_at_end: { requests: net.requests, transfer_bytes: net.transfer, decoded_bytes: net.decoded },
    },
    memory: { boot_js_heap_mb: bootHeap.retained_mb, start_js_heap_mb: start.retained_mb, end_js_heap_mb: end.retained_mb, start_used_mb: start.used_mb, end_used_mb: end.used_mb, dom_nodes_end: end.nodes },
    frames: summary,
    pace,
    systems: sysRows ? { rows: sysRows, inventory: sys!.inventory } : undefined,
    inject_read: injected ?? undefined,
    counters: counters ? { ...counters.summary, frames: counters.frames, last_frame: counters.detail } : null,
    particles_by_texture: Object.fromEntries(Object.entries(particles.by).map(([k, [alive, view]]) => [k, { alive_mean: Number((alive / Math.max(particles.total.length, 1)).toFixed(2)), in_view_mean: Number((view / Math.max(particles.total.length, 1)).toFixed(2)) }])),
    particles: { emitters: particles.emitters, samples: particles.total.length, alive: meanMax(particles.total), in_view: meanMax(particles.view) },
    route_borders: bordersOf(raw.tile),
    route: { legs, tiles_visited: visited },
    strips: { n: strips.length, sum_ms: Math.round(strips.reduce((a, b) => a + b, 0)), over20: strips.filter((v) => v > 20).length, max: Math.max(0, ...strips) },
    uploads: { n: uploads.length, sum_ms: Math.round(uploads.reduce((a, b) => a + b, 0)), over20: uploads.filter((v) => v > 20).length, max: Math.max(0, ...uploads) },
    errors: page.errors.filter((e) => !/favicon/.test(e)).slice(0, 3),
  };
  return { summary, pace, counters: counters?.summary ?? null, load: [Number(load1.toFixed(2)), Number(loadavg()[0]!.toFixed(2))], json: { ...json, raw: { t: raw.t.map((v) => Number(v.toFixed(1))), at: raw.at.map(Math.round), tile: raw.tile, game: raw.game, long: raw.long, bake: raw.bake } } };
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.url && !existsSync(join(opts.dist, 'index.html'))) throw new Error(`no ${opts.dist}/index.html: run "pnpm bundle && pnpm --filter game build" first, or pass --url`);
  mkdirSync(opts.out, { recursive: true });
  // the opening e2e's page-side planner (its IN_PAGE): imported, not copied, with its own main() held back
  process.env.E2E_NO_MAIN = '1';
  const openingInPage = (await import('./opening')).IN_PAGE;
  const local = opts.url ? null : await serve(opts.dist);
  const url = opts.url ?? local?.url ?? '';
  const sha = opts.url ? '' : (() => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: GAME_DIR }).toString().trim(); } catch { return ''; } })();
  const table: Record<string, unknown>[] = [];
  const rows: PresetRow[] = [];
  try {
    for (const preset of opts.presets) for (const name of opts.viewports) {
      // one preset at a time, each with its own label when several are walked (the files and the lines then name the preset)
      const o: Options = { ...opts, preset, label: opts.presets.length > 1 ? `${opts.label}-${preset}` : opts.label };
      const runs: RunResult[] = [];
      for (let n = 1; n <= o.runs; n++) {
        // a cold browser every run, closed before the next starts
        const browser = await Browser.launch();
        try {
          const r = await playOne(openingInPage, browser, url, name, VIEWPORTS[name]!, o, n);
          runs.push(r);
          writeFileSync(join(o.out, `valley-walk-${o.label}-${name}-${n}.json`), JSON.stringify({ ...r.json, build: sha || undefined }));
          const f = r.summary;
          console.log(`[${o.label} ${name} #${n}] preset=${o.preset} n=${f.n} mean=${f.mean} p50=${f.p50} p95=${f.p95} p99=${f.p99} over20=${f.over20} over50=${f.over50} max=${f.max} ${paceText(r.pace)} longtasks=${f.longtasks.n} freeze=${f.freeze ? `${f.freeze.ms}ms@${f.freeze.at_s}s tile ${f.freeze.tile.join(',')} ${f.freeze.game}` : '-'} particles(mean/max alive ${(r.json.particles as { alive: { mean: number; max: number } }).alive.mean}/${(r.json.particles as { alive: { mean: number; max: number } }).alive.max}, in view ${(r.json.particles as { in_view: { mean: number; max: number } }).in_view.mean}/${(r.json.particles as { in_view: { mean: number; max: number } }).in_view.max}) borders=${(r.json.route_borders as { page_borders_crossed: number }).page_borders_crossed} load1=${r.load[0]}->${r.load[1]}${r.counters ? `\n  counters: ${countersText(r.counters)}` : ''}\n  by texture (mean alive, in view): ${Object.entries(r.json.particles_by_texture as Record<string, { alive_mean: number; in_view_mean: number }>).map(([k, v]) => `${k} ${v.alive_mean} (${v.in_view_mean})`).join(', ')}`);
        } catch (e) {
          console.error(`[${o.label} ${name} #${n}] FAILED: ${e instanceof Error ? e.message : String(e)}`);
        } finally {
          await browser.close();
        }
      }
      const best = bestOf(runs.map((r) => r.summary));
      if (best >= 0) {
        const r = runs[best]!;
        const j = r.json as { boot: { title_ms: number; play_ms: number; at_play: { transfer: number } | null; wire_at_play: { transfer_bytes: number } }; memory: { start_js_heap_mb: number; end_js_heap_mb: number } };
        rows.push({ preset: o.preset, viewport: name, frames: r.summary, counters: r.counters, load: r.load[0] });
        table.push({ label: o.label, preset: o.preset, viewport: name, best_of: runs.length, ...r.summary, title_ms: j.boot.title_ms, play_ms: j.boot.play_ms, boot_transfer_bytes: j.boot.wire_at_play.transfer_bytes, heap_start_mb: j.memory.start_js_heap_mb, heap_end_mb: j.memory.end_js_heap_mb });
      }
    }
  } finally {
    local?.server.close();
  }
  writeFileSync(join(opts.out, `valley-walk-${opts.label}-best.json`), JSON.stringify({ url, build: sha || undefined, options: opts, best: table }, null, 1));
  console.log(`BEST ${JSON.stringify(table.map((t) => ({ ...t, worst: undefined })))}`);
  if (rows.length > 0) console.log(`PER PRESET (best run of each, ${opts.cpu > 1 ? `CPU x${opts.cpu}` : 'no throttle'}, ${opts.secs} s window)\n${presetTable(rows)}`);
  if (table.length < opts.viewports.length * opts.presets.length) process.exitCode = 1;
}

// held back when another tool imports `leg` and `mendBridge` (tools/src/feel-record.ts sets E2E_NO_MAIN before the import)
if (process.env.E2E_NO_MAIN !== '1') void main().then(
  () => process.exit(),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
