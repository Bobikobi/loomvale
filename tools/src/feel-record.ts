/**
 * The recorder of the frame-time gate (queue frame-time-gate, step 2): the built game in headless Chromium on a fixed valley route, written as the
 * real-time game-feel log that `pnpm clip:gate <clip.mp4> --feel <log>` reads (tools/src/clip-gate-feel.ts has the format and the bars).
 *
 *   [E2E_GPU=1] pnpm feel:record [--out FILE] [--dist DIR] [--runs N]
 *
 * One cold browser per run (a fresh profile), 1920 x 1080 at device ratio 1 (DESKTOP_1080, one art pixel to one device pixel as the game sets it).
 * The setup is off the clock and is the frame walk's own (game/e2e/valley-walk.ts `mendBridge` and `leg`): wake on the west bank (seed 6), mend the
 * bridge, walk to the town square, hold the day at noon with a clear sky and no cloud (`&sky=clear&cloud=0`, `setMinute`), so two builds are measured in
 * the same light. Then 8 s untimed warm-up, then the 20 s leg of `ROUTE`: standing, a straight walk, a stop, a diagonal walk, a turn between two held
 * keys, a stop, and the same again the other way. The route is fixed in code (the keys and their times); its start tile is the first open one, nearest
 * the town square, over which the whole leg stays on free ground (`findStart`), so two runs walk the same ground.
 *
 * Frames come from the page's own requestAnimationFrame time and the key events from the page's own listeners (one clock), so no round trip to the
 * browser sits inside the timed window. E2E_GPU=1 draws on this machine's real GPU and the run refuses a software renderer; without it the run is
 * SwiftShader, says so, and its frame time is no measure of a player's.
 *
 * A route that did not move (a blocked tile, a box that opened) is a failed run, never a silent log of a standing valley (`routeFault`). A laptop whose
 * 1-minute load is over its core count is refused: a measure on a loaded laptop lies.
 * Exit codes: 0 written, 2 bad use, 3 the browser, the load or the route failed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { ART_PX, FreeWalk } from '../../game/e2e/walk';
import { FIGURE_ART_H } from '../../game/src/contact';
import { LIGHT_STEP_MS } from '../../game/src/route-run';
import { boxFree, type Disc } from '../../game/src/walking';
import { checkFeel, type FeelFrame, type FeelInput, type FeelLog } from './clip-gate-feel';

export type Key = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
export interface RouteEvent {
  /** ms from the start of the timed leg */
  at_ms: number;
  key: Key;
  phase: 'down' | 'up';
}

/** The leg's length, ms. */
export const LEG_MS = 20_000;
/** The warm-up before the leg, ms: untimed, the page runs its first seconds of the place. */
export const WARMUP_MS = 8_000;
/** The seed, the hour and the sky every run is held at: two builds are measured in the same light. */
export const SEED_QUERY = '&sky=clear&cloud=0';
export const MINUTE = 780;

const R = 'ArrowRight';
const L = 'ArrowLeft';
const U = 'ArrowUp';
const D = 'ArrowDown';
/** Keys held from `from` to `to` ms, all at once. */
const hold = (from: number, to: number, ...keys: Key[]): RouteEvent[] => [
  ...keys.map((key): RouteEvent => ({ at_ms: from, key, phase: 'down' })),
  ...keys.map((key): RouteEvent => ({ at_ms: to, key, phase: 'up' })),
];
/** A turn between two held keys: `a` from `from`, then `b` joins at `turn` (both held 150 ms), `a` lets go, `b` runs to `to`. */
const turn = (from: number, turn: number, to: number, a: Key, b: Key): RouteEvent[] => [
  { at_ms: from, key: a, phase: 'down' },
  { at_ms: turn, key: b, phase: 'down' },
  { at_ms: turn + 150, key: a, phase: 'up' },
  { at_ms: to, key: b, phase: 'up' },
];

/**
 * The leg, in ms from its start. 0 to 2000 standing; a straight walk right (1.5 s); a stop; a diagonal walk down-right (1.5 s); a stop; a walk up with a
 * turn to the left held over it; a stop; then the same the other way round: a diagonal up-left, a stop, a walk down with a turn to the right, a stop to the end.
 */
export const ROUTE: readonly RouteEvent[] = [
  ...hold(2000, 3500, R),
  ...hold(4800, 6300, R, D),
  ...turn(7600, 8900, 10400, U, L),
  ...hold(11700, 13200, L, U),
  ...turn(14500, 15800, 17300, D, R),
].sort((a, b) => a.at_ms - b.at_ms || (a.phase === 'down' ? 0 : 1) - (b.phase === 'down' ? 0 : 1));

/** A key's pull on the body's axes: right is +x, down is +y. */
const PULL: Record<Key, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

/** Art px per second at the full walking pace: a tile in `LIGHT_STEP_MS` (`load.light_step_ms`, pinned to the params by route-run.test.ts). */
export const PACE_ART_PX_PER_S = ART_PX / (LIGHT_STEP_MS / 1000);

/**
 * Where the feet would be along the route from `start` (art px), every 100 ms, with each held axis at the full pace (a diagonal at the full pace on both
 * axes: the widest it can go). The fit check, not the walk: the game moves the body itself.
 */
export function pathOf(start: readonly [number, number], route: readonly RouteEvent[] = ROUTE, stepMs = 100): [number, number][] {
  const held = new Set<Key>();
  const out: [number, number][] = [];
  let [x, y] = start;
  let i = 0;
  for (let t = 0; t <= LEG_MS; t += stepMs) {
    while (i < route.length && route[i]!.at_ms <= t) {
      const e = route[i++]!;
      if (e.phase === 'down') held.add(e.key);
      else held.delete(e.key);
    }
    let dx = 0;
    let dy = 0;
    for (const k of held) {
      dx += PULL[k][0];
      dy += PULL[k][1];
    }
    x += Math.sign(dx) * PACE_ART_PX_PER_S * (stepMs / 1000);
    y += Math.sign(dy) * PACE_ART_PX_PER_S * (stepMs / 1000);
    out.push([x, y]);
  }
  return out;
}

/** Whether the whole leg from the middle of `tile` stays on free ground: the body's box clear of every disc and on open tiles, with a tile's margin either side. */
export function fits(tile: readonly [number, number], open: (tx: number, ty: number) => boolean, discs: readonly Disc[], margin = ART_PX / 4): boolean {
  const start: [number, number] = [(tile[0] + 0.5) * ART_PX, (tile[1] + 0.5) * ART_PX];
  const free = (x: number, y: number): boolean => boxFree(x, y, open, discs);
  for (const [x, y] of pathOf(start)) {
    for (const [mx, my] of [[0, 0], [margin, 0], [-margin, 0], [0, margin], [0, -margin]] as const) if (!free(x + mx, y + my)) return false;
  }
  return true;
}

/** The first tile, nearest to `near` (then in raster order), from which the whole leg fits; null when none does. */
export function findStart(near: readonly [number, number], size: readonly [number, number], open: (tx: number, ty: number) => boolean, discs: readonly Disc[], limit = 600): [number, number] | null {
  const tiles: [number, number][] = [];
  for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) if (open(x, y)) tiles.push([x, y]);
  tiles.sort((a, b) => Math.hypot(a[0] - near[0], a[1] - near[1]) - Math.hypot(b[0] - near[0], b[1] - near[1]) || a[1] - b[1] || a[0] - b[0]);
  for (const t of tiles.slice(0, limit)) if (fits(t, open, discs)) return t;
  return null;
}

/** What the page's recorder hands back, all on the page's one clock (ms, `performance.now()`). */
export interface Capture {
  /** the requestAnimationFrame time of every frame */
  t: number[];
  x: number[];
  y: number[];
  pose: string[];
  view: string[];
  /** [time, 'down' | 'up'] of every arrow key event */
  inputs: [number, 'down' | 'up'][];
  /** when the leg started on the page's clock */
  t0: number;
}

/** In the page: starts the recorder; read it with `window.__feel`, stop it with `window.__feel.stop = true`. */
export const RECORDER = `(() => {
  const g = window.__game;
  const R = window.__feel = { t: [], x: [], y: [], pose: [], view: [], inputs: [], t0: performance.now(), stop: false };
  const frame = (now) => {
    if (R.stop) return;
    const b = g.world.body, p = g.world.player;
    R.t.push(now); R.x.push(b.x); R.y.push(b.y);
    R.pose.push(p && p.texture ? p.texture.key + '#' + (p.frame ? p.frame.name : '') : '');
    R.view.push(g.session.facing);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  for (const type of ['keydown', 'keyup']) window.addEventListener(type, (e) => {
    if (e.repeat || !String(e.code).startsWith('Arrow')) return;
    R.inputs.push([e.timeStamp, type === 'keydown' ? 'down' : 'up']);
  }, true);
  return 1;
})()`;

/** The view a pose key names (`..._front`, `..._back`, `..._left`), else the way the session faces (down is front, up is back, right is the left sheet mirrored). */
export function viewOf(pose: string, facing: string): string {
  const m = /_(front|back|left)(?:#|$)/.exec(pose);
  if (m) return m[1]!;
  return ({ down: 'front', up: 'back', left: 'left', right: 'left' } as Record<string, string>)[facing] ?? facing;
}

/** The feel log of one capture: times from the start of the leg, her place in art px, the load, the pace and her height. */
export function buildLog(c: Capture, meta: { load_avg: number; screen_h_px: number; pace_art_px_per_s?: number; standing_h_art_px?: number }): FeelLog & { meta?: Record<string, unknown> } {
  const frames: FeelFrame[] = [];
  for (let i = 0; i < c.t.length; i++) {
    const t = c.t[i]! - c.t0;
    if (t < 0) continue;
    frames.push({ t_ms: t, x_art: c.x[i]!, y_art: c.y[i]!, pose: c.pose[i] ?? '', view: viewOf(c.pose[i] ?? '', c.view[i] ?? '') });
  }
  const inputs: FeelInput[] = c.inputs.filter(([t]) => t >= c.t0).map(([t, phase]) => ({ t_ms: t - c.t0, kind: 'key', phase }));
  return {
    realtime: true,
    load_avg: meta.load_avg,
    screen_h_px: meta.screen_h_px,
    standing_h_art_px: meta.standing_h_art_px ?? FIGURE_ART_H,
    frames,
    inputs,
    pace_art_px_per_s: meta.pace_art_px_per_s ?? PACE_ART_PX_PER_S,
  };
}

/**
 * Why a log is no recording of the route, or undefined when it is: too few frames, or a walk that did not walk. Each held span of the route must have moved
 * her at least 40% of the way the full pace would (a trunk or a box may slow it; a standing valley measures nothing and must not pass).
 */
export function routeFault(log: FeelLog, route: readonly RouteEvent[] = ROUTE): string | undefined {
  const f = log.frames;
  if (f.length < 100) return `only ${f.length} frames in the leg`;
  if (f.at(-1)!.t_ms < LEG_MS * 0.9) return `the leg ran ${Math.round(f.at(-1)!.t_ms)} ms of ${LEG_MS}`;
  const at = (t: number): FeelFrame => f.reduce((best, x) => (Math.abs(x.t_ms - t) < Math.abs(best.t_ms - t) ? x : best), f[0]!);
  // each span in which some key is held, from its first down to the moment none is held
  const held = new Set<Key>();
  let from: number | undefined;
  for (const e of route) {
    if (e.phase === 'down') {
      if (held.size === 0) from = e.at_ms;
      held.add(e.key);
    } else {
      held.delete(e.key);
      if (held.size === 0 && from !== undefined) {
        const a = at(from);
        const b = at(e.at_ms);
        const moved = Math.hypot(b.x_art - a.x_art, b.y_art - a.y_art);
        const full = (PACE_ART_PX_PER_S * (e.at_ms - from)) / 1000;
        if (moved < 0.4 * full) return `the walk from ${from} to ${e.at_ms} ms moved her ${moved.toFixed(0)} art px of ${full.toFixed(0)}: the route is blocked`;
        from = undefined;
      }
    }
  }
  return undefined;
}

/** Thrown for everything that makes a run void (exit 3). */
export class FeelRunError extends Error {}

export interface RecordOptions {
  dist: string;
  /** refuse when the 1-minute load average is over this (default: the core count) */
  maxLoad?: number;
  /** a label for the output lines */
  label?: string;
}

const RENDERER = `(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl'); if (!gl) return 'no webgl'; const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`;

interface MapRead {
  rows: string[];
  discs: Disc[];
  size: [number, number];
  near: [number, number];
}

/** In the page: which tiles the body may enter, the trunk and prop discs it meets, and the town square's middle. */
const MAP_READ = `(() => {
  const g = window.__game, m = g.bundle.map, rows = [];
  for (let y = 0; y < m.height; y++) { let r = ''; for (let x = 0; x < m.width; x++) r += __e2e.open(x, y, [x, y]) ? '1' : '0'; rows.push(r); }
  const trunks = (g.painted && g.painted.trunkDiscs) || [];
  const all = g.world.kitFeet ? g.world.kitFeet(g.session, trunks) : trunks;
  const sq = __e2e.slot('core/town-square');
  return { rows, discs: all.map((d) => ({ x: d.x, y: d.y, r: d.r })), size: [m.width, m.height], near: [sq.x + sq.w / 2, sq.y + sq.h / 2] };
})()`;

/** One recording: a cold browser, the setup off the clock, the warm-up, the leg. Closes what it opened. */
export async function recordFeel(o: RecordOptions): Promise<FeelLog & { meta: Record<string, unknown> }> {
  const load1 = loadavg()[0]!;
  const cores = cpus().length;
  const label = o.label ?? 'feel';
  console.log(`[${label}] load ${loadavg().map((v) => v.toFixed(2)).join(' ')} on ${cores} cores`);
  if (load1 > (o.maxLoad ?? cores)) throw new FeelRunError(`the 1-minute load ${load1.toFixed(2)} is over the ${o.maxLoad ?? cores} cores: a measure on a loaded laptop lies`);
  // the opening e2e's page-side planner and the frame walk's setup: imported, with their own main() held back
  process.env.E2E_NO_MAIN = '1';
  const openingInPage = (await import('../../game/e2e/opening')).IN_PAGE;
  const { leg, mendBridge } = await import('../../game/e2e/valley-walk');
  const local = await serve(resolve(o.dist));
  const browser = await Browser.launch();
  let page: Page | undefined;
  try {
    page = await browser.newPage(DESKTOP_1080);
    await wake(page, local.url, 'core/west-bank', SEED_QUERY);
    const renderer = await page.eval<string>(RENDERER);
    const software = /swiftshader|llvmpipe|no webgl/i.test(renderer);
    if (process.env.E2E_GPU === '1' && software) throw new FeelRunError(`E2E_GPU=1 asked for a real GPU and the renderer is ${renderer}`);
    if (software) console.log(`[${label}] software renderer (${renderer}): the frame time is no measure of a player's`);
    await page.eval(openingInPage);
    const walk = new FreeWalk(page, false);
    const wakeTile = await page.eval<[number, number]>('__e2e.state().pos');
    await mendBridge(page, walk, wakeTile);
    const square = await page.eval<object>(`__e2e.slot('core/town-square')`);
    const state = await leg(page, walk, square, Date.now() + 60_000, false);
    if (state !== 'ok') throw new FeelRunError(`setup: the walk to the town square ended ${state}`);
    await page.eval(`(window.__painted.setMinute(${MINUTE}), 1)`);
    await page.waitFor(`Math.abs(window.__painted.litMinute - ${MINUTE}) <= 6`, `the light at minute ${MINUTE}`, 60_000);
    await closeBoxes(page);
    const map = await page.eval<MapRead>(MAP_READ);
    const open = (tx: number, ty: number): boolean => map.rows[ty]?.[tx] === '1';
    const start = findStart(map.near, map.size, open, map.discs);
    if (!start) throw new FeelRunError('no open ground near the town square fits the 20 s route');
    await walk.holdTo(start, 'the route start', 20_000);
    await walk.release();
    await closeBoxes(page);
    console.log(`[${label}] route from tile ${start.join(',')}, ${renderer}, warm-up ${WARMUP_MS / 1000} s`);
    await sleep(WARMUP_MS);
    // the leg: the recorder in the page, the keys from here at their fixed times
    const minuteAtStart = await page.eval<number>('window.__painted.litMinute');
    await page.eval(RECORDER);
    const t0 = await page.eval<number>('window.__feel.t0');
    const begin = Date.now();
    for (const e of ROUTE) {
      const wait = begin + e.at_ms - Date.now();
      if (wait > 0) await sleep(wait);
      await page.key(e.key, e.phase === 'down' ? 'keyDown' : 'keyUp');
    }
    const rest = begin + LEG_MS - Date.now();
    if (rest > 0) await sleep(rest);
    const cap = await page.eval<Capture>('(() => { window.__feel.stop = true; const f = window.__feel; return { t: f.t, x: f.x, y: f.y, pose: f.pose, view: f.view, inputs: f.inputs, t0: f.t0 }; })()');
    cap.t0 = t0;
    const minuteAtEnd = await page.eval<number>('window.__painted.litMinute');
    const load = Math.max(load1, loadavg()[0]!);
    const log = buildLog(cap, { load_avg: Number(load.toFixed(2)), screen_h_px: DESKTOP_1080.height });
    const fault = routeFault(log);
    if (fault) throw new FeelRunError(fault);
    return { ...log, meta: { renderer, software, dist: resolve(o.dist), seed_query: SEED_QUERY, start_tile: start, minute_at_start: minuteAtStart, minute_at_end: minuteAtEnd, leg_ms: LEG_MS, warmup_ms: WARMUP_MS, recorded: new Date().toISOString() } };
  } catch (err) {
    if (err instanceof FeelRunError) throw err;
    throw new FeelRunError(`the browser run failed: ${(err as Error).message}`);
  } finally {
    if (page) await page.eval(`(window.__feel && (window.__feel.stop = true), 1)`).catch(() => undefined);
    await browser.close();
    await new Promise<void>((ok) => local.server.close(() => ok()));
  }
}

/** One line for a log: the frame time as clip-gate-feel reads it. */
export function frameLine(log: FeelLog): string {
  const raw = checkFeel(JSON.stringify(log)).feel['feel-frame-time'] as Record<string, number> | undefined;
  if (!raw) return 'frame time: unreadable log';
  return `frames=${log.frames.length} p50=${raw.p50_ms!.toFixed(1)} p90=${raw.p90_ms!.toFixed(1)} p99=${raw.p99_ms!.toFixed(1)} max=${raw.max_ms!.toFixed(1)} over50=${raw.over_50ms} load=${log.load_avg}`;
}

interface Args {
  out: string;
  dist: string;
  runs: number;
}

function parseArgs(argv: readonly string[]): Args | string {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const a: Args = { out: join(root, '.scratch', 'feel', 'feel-log.json'), dist: join(root, 'game', 'dist'), runs: 1 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const v = argv[i + 1];
    if (k === '--out' && v) a.out = resolve(argv[++i]!);
    else if (k === '--dist' && v) a.dist = resolve(argv[++i]!);
    else if (k === '--runs' && v && Number.isInteger(Number(v)) && Number(v) >= 1) a.runs = Number(argv[++i]);
    else return `bad use: ${k}${v ? ` ${v}` : ''} (usage: pnpm feel:record [--out FILE] [--dist DIR] [--runs N])`;
  }
  return a;
}

export async function main(argv: readonly string[]): Promise<number> {
  const a = parseArgs(argv);
  if (typeof a === 'string') {
    console.error(a);
    return 2;
  }
  mkdirSync(dirname(a.out), { recursive: true });
  for (let n = 1; n <= a.runs; n++) {
    try {
      const log = await recordFeel({ dist: a.dist, label: `feel #${n}` });
      const file = a.runs === 1 ? a.out : a.out.replace(/(\.json)?$/, `-${n}.json`);
      writeFileSync(file, JSON.stringify(log));
      console.log(`[feel #${n}] ${frameLine(log)} -> ${file}`);
    } catch (err) {
      console.error(`[feel #${n}] FAILED: ${(err as Error).message}`);
      return 3;
    }
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main(process.argv.slice(2)).then((code) => process.exit(code));
}
