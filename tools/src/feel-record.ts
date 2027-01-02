/**
 * The recorder of the frame-time gate (queue frame-time-gate, step 2): the built game in headless Chromium on a fixed valley route, written as the
 * real-time game-feel log that `pnpm clip:gate <clip.mp4> --feel <log>` reads (tools/src/clip-gate-feel.ts has the format and the bars).
 *
 *   E2E_GPU=1|E2E_SOFT=1 pnpm feel:record [--out FILE] [--dist DIR] [--runs N] [--scene town-noon|town-noon-sky|town-night|town-dusk|woods-torch-night|camp-night|meadow-wind|cross-valley|town-rain] [--clouds]
 *
 * `--scene` names the place and hour (tools/src/feel-scenes.ts has them, and what each one measures); the default `town-noon` is the route the gate has always walked, unchanged. The log names its
 * scene, and her standing height in it is read off the build's own sprite, not from the repo's constant, so a build at another size reads its own share.
 *
 * One cold browser per run (a fresh profile), 1920 x 1080 at device ratio 1 (DESKTOP_1080, one art pixel to one device pixel as the game sets it).
 * The setup is off the clock and is the frame walk's own (game/e2e/valley-walk.ts `leg`): wake on the west bank (seed 6), walk to the town square, hold the day at noon with the scene's own sky and no cloud (a clear sky, `&sky=clear&cloud=0`, or the rain scene's `&sky=rain&cloud=0`, `setMinute`; `town-noon-sky` alone names neither and takes the first day's own sky), so two builds are measured in
 * the same light. Then 8 s untimed warm-up, then the 20 s leg of `ROUTE`: standing, a straight walk, a stop, a diagonal walk, a turn between two held
 * keys, a stop, and the same again the other way. The route is fixed in code (the keys and their times); it starts where the walk to the town square ends, in whichever of its four turnings (`chooseRoute`) has the least blocked ground, so two runs walk the same ground.
 *
 * `--entry` records something else: the first seconds of a game from the page's first frame, a new one and a continued one (feel-entry.ts).
 *
 * Frames come from the page's own requestAnimationFrame time and the key events from the page's own listeners (one clock), so no round trip to the
 * browser sits inside the timed window. E2E_GPU=1 draws on this machine's real GPU and the run refuses a software renderer; with E2E_SOFT=1 (or on CI) the run is
 * SwiftShader, says so, and its frame time is no measure of a player's.
 *
 * A route that did not move (a blocked tile, a box that opened) is a failed run, never a silent log of a standing valley (`routeFault`). A millisecond figure counts only at a
 * 1-minute load under 3 (feel-counters.ts `MS_PROOF_LOAD`, PERFORMANCE.md section 3): a recording above it still counts draw calls, texture binds, framebuffers made, uploads
 * and the bytes allocated a frame (true at any load) and prints them, and withholds its milliseconds. A caller that needs a quiet run (the night queue) asks for it with
 * `maxLoad` and gets a `LoadRefused` instead.
 * Exit codes: 0 written, 2 bad use, 3 the browser or the route failed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { buildFault, closeBoxes, serve, wake } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { ART_PX, FreeWalk } from '../../game/e2e/walk';
import { T } from '../../game/src/config';
import { LIGHT_STEP_MS } from '../../game/src/route-run';
import { boxFree, type Disc } from '../../game/src/walking';
import { checkFeel, type FeelFrame, type FeelInput, type FeelLog } from './clip-gate-feel';
import { B6_CLOCKS, B6_READ, type GpuTimer } from './b6-rows';
import { counterText, countersOf, msProof, MS_PROOF_LOAD, powerSource, withheld } from './feel-counters';
import { recordEntry } from './feel-entry';
import { type Line, parseLine } from './slow-line';
import { anchorOf, CROSS_STOPS, DEFAULT_SCENE, SCENE_NAMES, SCENES, SceneFault, SKY_QUERY, SQUARE_STARTS, crossFault, logName, placeTile, sceneOf, setHourJs, settleScene, underClouds, type Scene } from './feel-scenes';

export type Key = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
export interface RouteEvent {
  /** ms from the start of the timed leg */
  at_ms: number;
  key: Key;
  phase: 'down' | 'up';
}

/** How long a recording that needs a quiet laptop waits for the load to fall under the proof load before it refuses, ms. */
export const LOAD_WAIT_MS = 10 * 60_000;

/** The leg's length, ms. */
export const LEG_MS = SCENES['town-noon'].leg_ms;
/** The warm-up before the leg, ms: untimed, the page runs its first seconds of the place. */
export const WARMUP_MS = 8_000;
/** The seed, the hour and the sky a run is held at (every scene but `town-noon-sky`, which has the day's own): two builds are measured in the same light. */
export const SEED_QUERY = SKY_QUERY;
export const MINUTE = SCENES['town-noon'].minute;
/** The most of the leg's samples that may stand on blocked ground in the chosen turning of the route. */
export const MAX_BLOCKED = SCENES['town-noon'].max_blocked;
/** The start tiles tried, as offsets from the tile the walk to the town square ends on: the band east of it is open ground. */
export const START_OFFSETS: readonly [number, number][] = SQUARE_STARTS;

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
 * The leg, in ms from its start, kept to a band of about eight tiles by two (the town square's open ground): 0 to 2000 standing; a straight walk right (1.4 s, about
 * 3.8 tiles); a stop; a short diagonal down-right (0.4 s) and its way back up-left; a walk left with a turn to the right over it (the right key joins while the left is held,
 * the left lets go); a stop; the same again the other way round (left, up-left, down-right, a turn); a stop to the end.
 */
export const ROUTE: readonly RouteEvent[] = [
  ...hold(2000, 3400, R),
  ...hold(4400, 4800, R, D),
  ...hold(5600, 6000, L, U),
  ...turn(6800, 7700, 8500, L, R),
  ...hold(9500, 10900, L),
  ...hold(11900, 12300, L, U),
  ...hold(13100, 13500, R, D),
  ...turn(14300, 15200, 16000, R, L),
].sort((a, b) => a.at_ms - b.at_ms || (a.phase === 'down' ? 0 : 1) - (b.phase === 'down' ? 0 : 1));

/** A key's pull on the body's axes: right is +x, down is +y. */
const PULL: Record<Key, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

/** A held span at least this long (ms) must have walked. */
export const LONG_SPAN_MS = 800;

/** The first ms of a held key in which she has not yet moved (the set-off). */
export const SET_OFF_MS = 150;

/** Art px per second at the full walking pace: a tile in `LIGHT_STEP_MS` (`load.light_step_ms`, pinned to the params by route-run.test.ts). */
export const PACE_ART_PX_PER_S = ART_PX / (LIGHT_STEP_MS / 1000);

/**
 * Where the feet would be along the route from `start` (art px), every 100 ms, with each held axis at the full pace (a diagonal at the full pace on both
 * axes: the widest it can go). The fit check, not the walk: the game moves the body itself.
 */
export function pathOf(start: readonly [number, number], route: readonly RouteEvent[] = ROUTE, stepMs = 100): [number, number][] {
  const down = new Map<Key, number>();
  const out: [number, number][] = [];
  let [x, y] = start;
  let i = 0;
  for (let t = 0; t <= LEG_MS; t += stepMs) {
    while (i < route.length && route[i]!.at_ms <= t) {
      const e = route[i++]!;
      if (e.phase === 'down') down.set(e.key, e.at_ms);
      else down.delete(e.key);
    }
    let dx = 0;
    let dy = 0;
    // a key moves her only after the set-off's first SET_OFF_MS
    for (const [k, at] of down) {
      if (t - at < SET_OFF_MS) continue;
      dx += PULL[k][0];
      dy += PULL[k][1];
    }
    x += Math.sign(dx) * PACE_ART_PX_PER_S * (stepMs / 1000);
    y += Math.sign(dy) * PACE_ART_PX_PER_S * (stepMs / 1000);
    out.push([x, y]);
  }
  return out;
}

/** The route turned about the vertical axis (`x`: left and right swap) and/or the horizontal one (`y`: up and down swap). */
export function mirror(route: readonly RouteEvent[], x: boolean, y: boolean): RouteEvent[] {
  const swap: Record<Key, Key> = { ArrowLeft: x ? 'ArrowRight' : 'ArrowLeft', ArrowRight: x ? 'ArrowLeft' : 'ArrowRight', ArrowUp: y ? 'ArrowDown' : 'ArrowUp', ArrowDown: y ? 'ArrowUp' : 'ArrowDown' };
  return route.map((e) => ({ ...e, key: swap[e.key] }));
}

/** The share of the leg's samples (every 100 ms, with a quarter tile's margin either side) at which the body's box would stand on blocked ground, from the feet at `start` (art px). */
export function blockedShare(start: readonly [number, number], route: readonly RouteEvent[], open: (tx: number, ty: number) => boolean, discs: readonly Disc[], margin = ART_PX / 4): number {
  const free = (x: number, y: number): boolean => boxFree(x, y, open, discs);
  const path = pathOf(start, route);
  let blocked = 0;
  for (const [x, y] of path) if (![[0, 0], [margin, 0], [-margin, 0], [0, margin], [0, -margin]].every(([mx, my]) => free(x + mx!, y + my!))) blocked++;
  return blocked / path.length;
}

/** The four turnings of the route in the order tried, each with the share of the leg blocked from `start`; the first with the least blocked wins. */
export function chooseRoute(start: readonly [number, number], open: (tx: number, ty: number) => boolean, discs: readonly Disc[]): { x: boolean; y: boolean; route: RouteEvent[]; blocked: number } {
  const all = ([[false, false], [true, false], [false, true], [true, true]] as const).map(([x, y]) => ({ x, y, route: mirror(ROUTE, x, y), blocked: 0 }));
  for (const c of all) c.blocked = blockedShare(start, c.route, open, discs);
  return all.reduce((best, c) => (c.blocked < best.blocked - 1e-9 ? c : best));
}

/** What the page's recorder hands back, all on the page's one clock (ms, `performance.now()`). */
export interface Capture {
  /** the requestAnimationFrame time of every frame */
  t: number[];
  /** WebGL draw calls the game made since the frame before (absent when the page's context could not be read) */
  draws?: number[];
  /** the JS heap in use at the frame, bytes (0 where the browser gives none) */
  heap?: number[];
  /** the page's clocks by B6 row, ms a frame (absent without `b6`); `missing` names a clock the build lacks */
  b6?: Record<string, number[] | string[]>;
  /** per frame since the frame before: texture binds, framebuffers made, uploads and their bytes (absent when the page's context could not be read) */
  counts?: { binds: number[]; fbos: number[]; ups: number[]; upb: number[] } | null;
  x: number[];
  y: number[];
  pose: string[];
  view: string[];
  /** the screen y of the drawn figure's highest opaque pixel and the screen height of her standing height H (device px), every frame; absent from a capture that lacks them (a null is a frame the build's figure could not be read on) */
  head?: (number | null)[];
  figH?: (number | null)[];
  /** her standing height in art px as the build under test draws her (the recorder reads it off the sprite's own rows and scale), null when it could not be read; absent from a capture that lacks it */
  stand?: number | null;
  /** the frame keys whose batch read of the head and sole rows threw (the per-pixel scan answered, or `(no rows)`: that pose has no head); absent or empty when none did */
  rowFault?: string[];
  /** [time, 'down' | 'up'] of every arrow key event */
  inputs: [number, 'down' | 'up'][];
  /** when the leg started on the page's clock */
  t0: number;
}

/**
 * The recorder's reader of a pose frame's first and last opaque row (her head, her sole), in sheet px, with the page's `R` and `g` in scope. Each frame key is read ONCE: the frame is drawn
 * onto a scratch canvas kept in memory and read with one getImageData (textures.getPixelAlpha reads a pixel a call, and on a canvas texture, which a torch copy of her sheet is, each call is
 * a readback: a scan of one frame cost 650 ms). It is called only after the leg (RECORDER's `heights`): even the one read held a walking frame 5 to 13 ms at each new pose, a stall no player pays.
 * The rows are the ones the per-pixel scan found, every second column from 0. The old per-pixel scan stays as the fallback when the batch
 * read throws, and the throw is kept in `R.rowFault`, so the heights are today's heights and a failure shows in the log, never a silent null.
 */
export const ROWS_OF = `let scratch = null;
  const scanOld = (p) => {
    const f = p.frame, tx = g.world.textures;
    let top = f.realHeight, bot = -1;
    for (let y = 0; y < f.realHeight && top === f.realHeight; y++) for (let x = 0; x < f.realWidth; x += 2) if ((tx.getPixelAlpha(x, y, p.texture.key, f.name) || 0) > 0) { top = y; break; }
    for (let y = f.realHeight - 1; y >= 0 && bot < 0; y--) for (let x = 0; x < f.realWidth; x += 2) if ((tx.getPixelAlpha(x, y, p.texture.key, f.name) || 0) > 0) { bot = y; break; }
    return [top, bot];
  };
  const scanOne = (p) => {
    const f = p.frame, w = f.realWidth, h = f.realHeight, img = f.source.image;
    if (!scratch) scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    scratch.canvas.width = w; scratch.canvas.height = h;
    scratch.clearRect(0, 0, w, h);
    // the cut of the sheet goes where getPixelAlpha reads it: at the frame's trim offset
    scratch.drawImage(img, f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.x, f.y, f.cutWidth, f.cutHeight);
    const d = scratch.getImageData(0, 0, w, h).data;
    const row = (y) => { for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 0) return true; return false; };
    let top = h, bot = -1;
    for (let y = 0; y < h; y++) if (row(y)) { top = y; break; }
    for (let y = h - 1; y >= 0; y--) if (row(y)) { bot = y; break; }
    return [top, bot];
  };
  const rowsOf = (p, key) => {
    if (R.rows[key] !== undefined) return;
    let r;
    try { r = scanOne(p); } catch (e) {
      (R.rowFault = R.rowFault || []).push(key + ': ' + e);
      r = scanOld(p);
    }
    R.rows[key] = r[0]; R.bots[key] = r[1];
  };
  const rowOf = (p, key) => { rowsOf(p, key); return R.rows[key]; };
  const botOf = (p, key) => { rowsOf(p, key); return R.bots[key]; };`;

/**
 * In the page: starts the recorder; stop it with `window.__feel.stop = true`, then read it with `window.__feel`. A walking frame only notes where her sprite stands and, at a pose's first
 * sight, where its picture is; the pictures are read when `head`, `figH` or `stand` is first asked for after the stop (`heights`), so no frame of the leg pays for them.
 */
export const RECORDER = `(() => {
  const g = window.__game;
  const R = window.__feel = { t: [], x: [], y: [], pose: [], view: [], rows: {}, bots: {}, inputs: [], draws: null, counts: null, heap: [], t0: performance.now(), stop: false };
  // what a frame counts, read on the game's own GL context (nothing in the game changes), as the count since the frame before: draw calls, texture binds, framebuffers made,
  // uploads and their bytes (an upload's bytes from its width, its height and four a pixel)
  // the totals live on the page, not in this run: the GL wrappers are put on once, and a second recording in the same page goes on from them
  const TOT = window.__feelTotals = window.__feelTotals || { calls: 0, binds: 0, fbos: 0, ups: 0, upb: 0 };
  const n = TOT;
  const lastN = { binds: TOT.binds, fbos: TOT.fbos, ups: TOT.ups, upb: TOT.upb };
  const gl = g.game && g.game.renderer && g.game.renderer.gl;
  if (gl) {
    R.draws = [];
    R.counts = { binds: [], fbos: [], ups: [], upb: [] };
  }
  if (gl && !gl.__feelCounted) {
    gl.__feelCounted = true;
    const wrap = (name, fn) => { const orig = gl[name]; if (typeof orig === 'function') gl[name] = function () { fn(arguments); return orig.apply(this, arguments); }; };
    const area = (s) => (s && (s.width || s.videoWidth) ? (s.width || s.videoWidth) * (s.height || s.videoHeight) * 4 : 0);
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) wrap(name, () => { TOT.calls++; });
    wrap('bindTexture', () => { n.binds++; });
    wrap('createFramebuffer', () => { n.fbos++; });
    wrap('texImage2D', (a) => { n.ups++; n.upb += a.length >= 9 ? a[3] * a[4] * 4 : area(a[a.length - 1]); });
    wrap('texSubImage2D', (a) => { n.ups++; n.upb += a.length >= 9 ? a[4] * a[5] * 4 : area(a[a.length - 1]); });
  }
  let last = TOT.calls;
  ${ROWS_OF}
  // what a frame notes of her sprite, and each pose at its first sight: its texture's name, the picture and the cut of it (the picture itself is held, so a sheet the game drops meanwhile can still be read)
  const at = { key: [], foot: [], sy: [], scroll: [], zoom: [] }, seen = {};
  const sight = (p) => {
    const f = p.frame;
    return { texture: { key: p.texture.key }, frame: { name: f.name, realWidth: f.realWidth, realHeight: f.realHeight, x: f.x, y: f.y, cutX: f.cutX, cutY: f.cutY, cutWidth: f.cutWidth, cutHeight: f.cutHeight, source: { image: f.source && f.source.image } } };
  };
  let made;
  const heights = () => {
    if (made && made.head.length === at.key.length) return made;
    const head = [], figH = [], none = {};
    let stand;
    for (let i = 0; i < at.key.length; i++) {
      const key = at.key[i], p = seen[key], sy = at.sy[i], z = at.zoom[i], bot = botOf(p, key), read = bot >= 0, top = rowOf(p, key);
      // a sheet the game dropped before the leg ended reads empty (getPixelAlpha answers null for a key that is gone): that pose has no head, the others keep theirs
      if (!read && !none[key]) { none[key] = true; (R.rowFault = R.rowFault || []).push(key + ' (no rows)'); }
      // her standing height as THIS build draws her, in art px: the opaque rows of her side-view idle frame (the view the walk is in, and the same one in every scene: the front and the back sheets stand 2 px apart) at the sprite's own scale, read once; null until she has stood in the side view in a picture that could be read, and for good when she never does
      if (stand === undefined && read && sy > 0 && /_idle_(left|right)$/.test(p.texture.key)) stand = (bot - top + 1) * sy * ${ART_PX} / ${T};
      head.push(!read ? null : (at.foot[i] + top * sy - at.scroll[i]) * z);
      figH.push(typeof stand === 'number' ? stand * ${T} / ${ART_PX} * z : null);
    }
    return made = { head, figH, stand };
  };
  for (const k of ['head', 'figH', 'stand']) Object.defineProperty(R, k, { enumerable: true, get: () => heights()[k] });
  const frame = (now) => {
    if (R.stop) return;
    const b = g.world.body, p = g.world.player;
    R.t.push(now); R.x.push(b.x); R.y.push(b.y);
    R.pose.push(p && p.texture ? p.texture.key + '#' + (p.frame ? p.frame.name : '') : '');
    R.view.push(g.session.facing);
    if (R.draws) { R.draws.push(TOT.calls - last); last = TOT.calls; }
    if (R.counts) for (const k of ['binds', 'fbos', 'ups', 'upb']) { R.counts[k].push(n[k] - lastN[k]); lastN[k] = n[k]; }
    R.heap.push(performance.memory ? performance.memory.usedJSHeapSize : 0);
    const cam = g.world.cameras.main, key = p.texture.key + '#' + p.frame.name;
    if (!seen[key]) seen[key] = sight(p);
    at.key.push(key); at.foot.push(p.y - p.originY * p.displayHeight); at.sy.push(Math.abs(p.scaleY)); at.scroll.push(cam.scrollY); at.zoom.push(cam.zoom);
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

/** Why a capture has no standing height, or undefined when it has one: the recorder reads it off her side-view idle frame, and a leg that never stood in the side view read none. */
export function standFault(c: Pick<Capture, 'stand'>): string | undefined {
  return typeof c.stand === 'number' && c.stand > 0 ? undefined : "her standing height could not be read: she never stood in the side view during the leg, so the figure-share bar would have printed 'unchecked'";
}

/** The feel log of one capture: times from the start of the leg, her place in art px, the load, the pace and her height. */
export function buildLog(c: Capture, meta: { load_avg: number; screen_h_px: number; pace_art_px_per_s?: number; standing_h_art_px?: number; scene?: string; power?: 'mains' | 'battery' | 'unknown' }): FeelLog & { meta?: Record<string, unknown> } {
  const frames: FeelFrame[] = [];
  const draw_calls: number[] = [];
  const heap_bytes: number[] = [];
  const counts = { binds: [] as number[], fbos: [] as number[], ups: [] as number[], upb: [] as number[] };
  for (let i = 0; i < c.t.length; i++) {
    const t = c.t[i]! - c.t0;
    if (t < 0) continue;
    if (c.draws) draw_calls.push(c.draws[i] ?? 0);
    if (c.heap) heap_bytes.push(c.heap[i] ?? 0);
    if (c.counts) for (const k of ['binds', 'fbos', 'ups', 'upb'] as const) counts[k].push(c.counts[k][i] ?? 0);
    frames.push({ t_ms: t, x_art: c.x[i]!, y_art: c.y[i]!, pose: c.pose[i] ?? '', view: viewOf(c.pose[i] ?? '', c.view[i] ?? ''), ...(typeof c.head?.[i] === 'number' ? { head_top_px: c.head[i]! } : {}), ...(typeof c.figH?.[i] === 'number' ? { fig_h_px: c.figH[i]! as number } : {}) });
  }
  const inputs: FeelInput[] = c.inputs.filter(([t]) => t >= c.t0).map(([t, phase]) => ({ t_ms: t - c.t0, kind: 'key', phase }));
  // her height is what the build under test draws (the capture's own read), never the repo's constant: a build at another size reads its own share, and a build that could not be read says nothing ("no standing_h_art_px", the lines that need it fail naming it)
  const standing = meta.standing_h_art_px ?? (typeof c.stand === 'number' ? c.stand : undefined);
  return {
    ...(meta.scene === undefined ? {} : { scene: meta.scene }),
    realtime: true,
    load_avg: meta.load_avg,
    screen_h_px: meta.screen_h_px,
    ...(standing === undefined ? {} : { standing_h_art_px: standing }),
    frames,
    ...(c.draws ? { draw_calls } : {}),
    ...(c.heap ? { heap_bytes } : {}),
    ...(c.counts ? { tex_binds: counts.binds, fbo_made: counts.fbos, uploads: counts.ups, upload_bytes: counts.upb } : {}),
    ...(meta.power === undefined ? {} : { power: meta.power }),
    ...(c.b6 ? { b6_ms: Object.fromEntries(Object.entries(c.b6).filter(([k]) => k !== 'missing')) as Record<string, number[]> } : {}),
    inputs,
    pace_art_px_per_s: meta.pace_art_px_per_s ?? PACE_ART_PX_PER_S,
  };
}

/**
 * Why a log is no recording of the route, or undefined when it is: too few frames, or a walk that did not walk. Each long held span of the route (`LONG_SPAN_MS`) must have walked
 * her at least 40% of the way the full pace would (a trunk or a box may slow it; a standing valley measures nothing and must not pass).
 */
export function routeFault(log: FeelLog, route: readonly RouteEvent[] = ROUTE, legMs = LEG_MS): string | undefined {
  const f = log.frames;
  if (f.length < 100) return `only ${f.length} frames in the leg`;
  if (f.at(-1)!.t_ms < legMs * 0.9) return `the leg ran ${Math.round(f.at(-1)!.t_ms)} ms of ${legMs}`;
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
        // the way she walked, not where she ended: a turn between two held keys ends near where it began
        const span = f.filter((x) => x.t_ms >= from! && x.t_ms <= e.at_ms);
        let moved = 0;
        for (let i = 1; i < span.length; i++) moved += Math.hypot(span[i]!.x_art - span[i - 1]!.x_art, span[i]!.y_art - span[i - 1]!.y_art);
        const full = (PACE_ART_PX_PER_S * Math.max(0, e.at_ms - from - SET_OFF_MS)) / 1000;
        // a short diagonal may be shut by a trunk's disc at a corner and walk nothing (the same on every build); the long walks and the turns must walk
        if (e.at_ms - from! >= LONG_SPAN_MS && moved < 0.4 * full) return `the walk from ${from} to ${e.at_ms} ms moved her ${moved.toFixed(0)} art px of ${full.toFixed(0)}: the route is blocked`;
        from = undefined;
      }
    }
  }
  return undefined;
}

/** A picture of the ground round her feet for a refusal: `.` the box fits at the tile's middle, `#` it does not, `@` her tile. */
export function groundAround(feet: readonly [number, number], open: (tx: number, ty: number) => boolean, discs: readonly Disc[], radius = 9): string {
  const tx = Math.floor(feet[0] / ART_PX);
  const ty = Math.floor(feet[1] / ART_PX);
  const rows: string[] = [];
  for (let y = ty - radius; y <= ty + radius; y++) {
    let r = '';
    for (let x = tx - radius; x <= tx + radius; x++) r += x === tx && y === ty ? '@' : boxFree((x + 0.5) * ART_PX, (y + 0.5) * ART_PX, open, discs) ? '.' : '#';
    rows.push(r);
  }
  return `ground round tile ${tx},${ty} (x ${tx - radius}..${tx + radius}, y ${ty - radius}..${ty + radius}):\n${rows.join('\n')}`;
}

/** Every box tapped away and any panel closed (Escape), until the walk holds nothing: the leg's keys must reach the game, not a window. */
async function clearWindows(page: Page, walk: FreeWalk): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await walk.closeBox();
    await closeBoxes(page);
    const now = await page.eval<{ stop: boolean }>('window.__walk.now()');
    if (!now.stop) return;
    // with no window open the key would open the menu
    if (await page.eval<boolean>(`!!document.querySelector('#ui > .layer')`)) await page.press('Escape');
    await sleep(300);
  }
  const now = await page.eval<{ stop: boolean; why: unknown }>('window.__walk.now()');
  if (now.stop) throw new FeelRunError(`a window stays open and holds the walk: ${JSON.stringify(now.why)}`);
}

/** The feet to the middle of the tile they stand on (one run along x, one along y), so every run's leg starts on the same point to a step. */
async function settleOn(walk: FreeWalk, feet: readonly [number, number]): Promise<void> {
  const tx = (Math.floor(feet[0] / ART_PX) + 0.5) * ART_PX;
  const ty = (Math.floor(feet[1] / ART_PX) + 0.5) * ART_PX;
  if (Math.abs(tx - feet[0]) > 2) await walk.holdRun([Math.sign(tx - feet[0]), 0], [tx, feet[1]], 4_000);
  const now = await walk.feet();
  if (Math.abs(ty - now[1]) > 2) await walk.holdRun([0, Math.sign(ty - now[1])], [now[0], ty], 4_000);
  await sleep(600);
}

/** What a build's unit budget did on the walk (window.__budget, window.__unitlog of painted.ts); absent in a build from before them. */
export interface UnitRead {
  budget: { frames: number; cut: number; cutWalk: number } | null;
  log: [number, string, string][] | null;
  /** window.__cost: the time each part of the per-frame work took (n, max and sum in ms) */
  cost?: Record<string, { n: number; max: number; sum: number }> | null;
}

/** One line: frames the budget cut short, and how long each unit's wind took from its start to its end (ms, median and slowest) and how many shades landed. */
export function unitLine(u: UnitRead): string {
  if (!u.budget || !u.log) return 'unit budget: not in this build';
  const start = new Map<string, number>();
  const took: number[] = [];
  let shades = 0;
  for (const [t, what, unit] of u.log) {
    if (what === 'wind-start') start.set(unit, t);
    else if (what === 'wind-done' && start.has(unit)) took.push(t - start.get(unit)!);
    else if (what === 'shade-done') shades++;
  }
  took.sort((a, b) => a - b);
  const med = took.length ? took[Math.floor(took.length / 2)]!.toFixed(0) : '-';
  const max = took.length ? took[took.length - 1]!.toFixed(0) : '-';
  const parts = ['stream', 'later', 'alpha', 'standing', 'shade', 'wind', 'budgeted']
    .filter((k) => u.cost?.[k])
    .map((k) => `${k} ${u.cost![k]!.n}x mean ${(u.cost![k]!.sum / u.cost![k]!.n).toFixed(2)} max ${u.cost![k]!.max.toFixed(1)}`);
  return `unit budget: frames ${u.budget.frames}, cut ${u.budget.cut} (walking ${u.budget.cutWalk}); wind ${took.length} units, start to end median ${med} ms, slowest ${max} ms; shades landed ${shades}${parts.length ? `; cost ms: ${parts.join(', ')}` : ''}`;
}

/** Thrown for everything that makes a run void (exit 3). */
export class FeelRunError extends Error {}

/** The laptop's load stayed over its cores (before the run, or rose during the setup): nothing was measured and the build is not at fault, so a queue keeps its job for another night. */
export class LoadRefused extends FeelRunError {}

export interface RecordOptions {
  dist: string;
  /** refuse (`LoadRefused`) when the 1-minute load average stays over this (default `MS_PROOF_LOAD`, 3: a millisecond figure counts only below it) */
  maxLoad?: number;
  /** record at any load: no waiting and no refusing; the log carries the load, its counters hold, and its milliseconds are withheld above `MS_PROOF_LOAD` by whoever prints them */
  anyLoad?: boolean;
  /** wrap the page's systems with clocks for the charter's B6 rows (b6-rows.ts): a few `performance.now()` calls a frame; the log then carries `b6_ms` */
  b6?: boolean;
  /** where the B6 clocks' GPU timer sits (b6-rows.ts `gpuTimerOf`), default the whole step. Only `feel:split` sets it: the tools that judge a frame's GPU time rest on the step's. */
  gpuTimer?: GpuTimer;
  /** how long to wait for the load to fall under the limit before refusing, ms (default `LOAD_WAIT_MS`) */
  loadWaitMs?: number;
  /** a label for the output lines */
  label?: string;
  /** the scene walked (feel-scenes.ts), default `town-noon`: today's route in the town square at noon */
  scene?: string;
  /** the scene under drifting clouds in place of the bare sky (default off) */
  clouds?: boolean;
  /** more page query, appended to the scene's own (a measuring lever such as `&hold=grade`: tools/src/feel-split.ts) */
  query?: string;
  /** the canvas's device pixels per CSS pixel (default 1; 0.5 draws the same 1920 x 1080 frame onto a 960 x 540 canvas: the fill cost falls to a quarter, the submit cost does not) */
  scale?: number;
  /** the game's stored settings (settings.ts, key `openfold.settings.1`), written before the page loads: a quality and a cap other than the headless rig's Auto */
  settings?: Record<string, unknown>;
}

const RENDERER = `(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl'); if (!gl) return 'no webgl'; const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`;

interface MapRead {
  rows: string[];
  discs: Disc[];
  size: [number, number];
}

/** In the page: which tiles the body may enter, the trunk and prop discs it meets. */
const MAP_READ = `(() => {
  const g = window.__game, m = g.bundle.map, rows = [];
  for (let y = 0; y < m.height; y++) { let r = ''; for (let x = 0; x < m.width; x++) r += __e2e.open(x, y, [x, y]) ? '1' : '0'; rows.push(r); }
  const trunks = (g.painted && g.painted.trunkDiscs) || [];
  const all = g.world.kitFeet ? g.world.kitFeet(g.session, trunks) : trunks;
  return { rows, discs: all.map((d) => ({ x: d.x, y: d.y, r: d.r })), size: [m.width, m.height] };
})()`;

/** Whether a recording may start (or go on) at this 1-minute load: `anyLoad` always, else only at or under the limit (default `MS_PROOF_LOAD`). */
export const mayRecord = (load1: number, o: Pick<RecordOptions, 'maxLoad' | 'anyLoad'>): boolean => o.anyLoad === true || load1 <= (o.maxLoad ?? MS_PROOF_LOAD);

/** One recording: a cold browser, the setup off the clock, the warm-up, the leg. Closes what it opened. */
export async function recordFeel(o: RecordOptions): Promise<FeelLog & { meta: Record<string, unknown> }> {
  const cores = cpus().length;
  const limit = o.maxLoad ?? MS_PROOF_LOAD;
  const label = o.label ?? 'feel';
  const timer = o.gpuTimer ?? 'step';
  let scene: Scene;
  try {
    scene = sceneOf(o.scene ?? DEFAULT_SCENE);
    if (o.clouds) scene = underClouds(scene);
  } catch (err) {
    throw new FeelRunError((err as Error).message);
  }
  // a laptop busy with other jobs is waited out (up to LOAD_WAIT_MS) and then refused: a measure on a loaded laptop lies; `anyLoad` records anyway (counters hold at any load)
  const waitEnd = Date.now() + (o.anyLoad ? 0 : (o.loadWaitMs ?? LOAD_WAIT_MS));
  let load1 = loadavg()[0]!;
  while (!mayRecord(load1, o) && Date.now() < waitEnd) {
    console.log(`[${label}] load ${load1.toFixed(2)} is over ${limit}: waiting`);
    await sleep(15_000);
    load1 = loadavg()[0]!;
  }
  console.log(`[${label}] load ${loadavg().map((v) => v.toFixed(2)).join(' ')} on ${cores} cores, power ${powerSource()}`);
  if (!mayRecord(load1, o)) throw new LoadRefused(`the 1-minute load ${load1.toFixed(2)} stayed over ${limit}: a millisecond figure taken there is not proof`);
  // the opening e2e's page-side planner and the frame walk's setup: imported, with their own main() held back
  process.env.E2E_NO_MAIN = '1';
  const openingInPage = (await import('../../game/e2e/opening')).IN_PAGE;
  const { leg } = await import('../../game/e2e/valley-walk');
  const local = await serve(resolve(o.dist));
  let browser: Browser | undefined;
  let page: Page | undefined;
  try {
    browser = await Browser.launch();
    page = await browser.newPage(o.scale === undefined ? DESKTOP_1080 : { ...DESKTOP_1080, scale: o.scale });
    if (o.settings) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('openfold.settings.1', ${JSON.stringify(JSON.stringify(o.settings))}); } catch (e) {}` });
    await wake(page, local.url, 'core/west-bank', scene.query + (o.query ?? ''));
    const renderer = await page.eval<string>(RENDERER);
    const software = /swiftshader|llvmpipe|no webgl/i.test(renderer);
    if (process.env.E2E_GPU === '1' && software) throw new FeelRunError(`E2E_GPU=1 asked for a real GPU and the renderer is ${renderer}`);
    if (software) console.log(`[${label}] software renderer (${renderer}): the frame time is no measure of a player's`);
    await page.eval(openingInPage);
    const walk = new FreeWalk(page, false);
    const square = await page.eval<object>(`__e2e.slot('core/town-square')`);
    let state = await leg(page, walk, square, Date.now() + 60_000, false);
    // a box that opened under the walk, or a trunk that slid her: planned again from where she stands, as the frame walk's own legs do (twice more)
    for (let again = 0; again < 2 && state !== 'ok'; again++) {
      await walk.closeBox();
      state = await leg(page, walk, square, Date.now() + 60_000, false);
    }
    if (state !== 'ok') throw new FeelRunError(`setup: the walk to the town square ended ${state}`);
    // a scene that is not the town square: she walks to its place by the opening's own planner (off the clock), so the units on the way are drawn as a player's would be
    const tile = await placeTile(page, scene.place);
    if (tile) {
      let there = await leg(page, walk, { x: tile[0], y: tile[1], w: 1, h: 1 }, Date.now() + 150_000, false);
      for (let again = 0; again < 2 && there !== 'ok'; again++) {
        await walk.closeBox();
        there = await leg(page, walk, { x: tile[0], y: tile[1], w: 1, h: 1 }, Date.now() + 150_000, false);
      }
      if (there !== 'ok') throw new FeelRunError(`setup: the walk to the ${scene.name} place (tile ${tile.join(',')}) ended ${there}`);
    }
    await page.eval(setHourJs(scene));
    await page.waitFor(`Math.abs(window.__painted.litMinute - ${scene.minute}) <= 6`, `the light at minute ${scene.minute}`, 60_000);
    await settleScene(page, scene);
    await closeBoxes(page);
    // the route's start and turning
    let pick: ReturnType<typeof chooseRoute> | undefined;
    let start: [number, number] = [0, 0];
    {
      const map = await page.eval<MapRead>(MAP_READ);
      const open = (tx: number, ty: number): boolean => map.rows[ty]?.[tx] === '1';
      // the leg starts on the first of a few tiles from where the town square's walk ended (the walk's own tile first, then eastward along the open band) whose middle leaves
      // the leg on free ground, in the turning of the route with the least blocked ground. It is read from the map alone (the tile middles), so every build and every run picks
      // the same start and the same turning; she then walks there and settles on the tile's middle.
      const standing = (await page.eval<[number, number]>('__e2e.state().pos')).slice() as [number, number];
      const first = anchorOf(scene, standing, open);
      // the cross-valley scene has no band: the planner walks its stops for the whole leg, from where she stands (a fixed start and no turning, so two builds compare)
      pick = scene.route === 'cross' ? { x: false, y: false, route: [], blocked: 0 } : undefined;
      start = first;
      let tried = '';
      for (const [dx, dy] of scene.route === 'cross' ? [] : scene.starts) {
        const tile: [number, number] = [first[0] + dx, first[1] + dy];
        if (!open(tile[0], tile[1])) continue;
        const c = chooseRoute([(tile[0] + 0.5) * ART_PX, (tile[1] + 0.5) * ART_PX], open, map.discs);
        tried += ` ${tile.join(',')}:${(c.blocked * 100).toFixed(0)}%`;
        if (!pick || c.blocked < pick.blocked - 1e-9) {
          pick = c;
          start = tile;
        }
        if (c.blocked <= scene.max_blocked) break;
      }
      console.log(`[${label}] ground: she stands on tile ${standing.join(',')}, start tiles counted from ${first.join(',')}; ${map.discs.length} discs; blocked share by start tile:${tried || ' none open'}`);
      if (!pick || pick.blocked > scene.max_blocked) throw new FeelRunError(`no free ground for the route near the ${scene.name} place (blocked share of the leg, by start tile:${tried})\n${groundAround(await walk.feet(), open, map.discs)}`);
      // a box or a panel that opened under the walk (the word in town) ends it where it stands: closed, and the walk goes on
      for (let attempt = 0; scene.route === 'band'; attempt++) {
        await clearWindows(page, walk);
        await walk.holdTo(start, 'the route start', 8_000);
        await walk.release();
        const at = await page.eval<[number, number]>('__e2e.state().pos');
        if (at[0] === start[0] && at[1] === start[1]) break;
        if (attempt >= 3) throw new FeelRunError(`the walk to the route start ${start.join(',')} ended on ${at.join(',')}`);
      }
      await clearWindows(page, walk);
      if (scene.route === 'band') await settleOn(walk, await walk.feet());
      await clearWindows(page, walk);
    }
    if (!pick) throw new FeelRunError('no route was picked');
    console.log(`[${label}] scene ${scene.name}: ${scene.route === 'cross' ? `a walk across the valley from tile ${start.join(',')}` : `route from tile ${start.join(',')}${pick.x ? ' mirrored in x' : ''}${pick.y ? ' mirrored in y' : ''} (${(pick.blocked * 100).toFixed(0)}% blocked)`}, ${renderer}, warm-up ${WARMUP_MS / 1000} s`);
    await sleep(WARMUP_MS);
    await clearWindows(page, walk);
    // the setup and the warm-up can have raised the load: measured on a loaded laptop it lies
    const loadAtStart = loadavg()[0]!;
    if (!mayRecord(loadAtStart, o)) throw new LoadRefused(`the 1-minute load rose to ${loadAtStart.toFixed(2)}, over ${limit}, during the setup: not measured`);
    // the leg: the recorder in the page, the keys from here at their fixed times
    const minuteAtStart = await page.eval<number>('window.__painted.litMinute');
    // the clocks are an INFO table: a page that will not take them (a build with other names) loses the table, never the run
    let clocked = false;
    if (o.b6) {
      try {
        const installed = await page.eval<string>(B6_CLOCKS(undefined, timer));
        console.log(`[${label}] B6 clocks: ${installed}${timer === 'step' ? '' : `, the GPU timer at ${timer}`}`);
        clocked = !installed.includes(`GPU ${timer} timer`);
      } catch (err) {
        console.log(`[${label}] B6 clocks not installed (the table is left out): ${(err as Error).message}`);
      }
    }
    if (timer !== 'step' && !clocked) throw new FeelRunError(`the GPU timer at ${timer} could not be put on this build: no run`);
    await page.eval(RECORDER);
    // the clocks hold the steps since they were put on: the recorder's frames start here, so the clocks' do too
    if (clocked) await page.eval('(window.__b6 && (window.__b6.frames.length = 0, window.__b6.gpu && (window.__b6.gpu.length = 0)), 1)');
    const [t0, pageNow] = await page.eval<[number, number]>('[window.__feel.t0, performance.now()]');
    const begin = Date.now();
    const crossLegs: string[] = [];
    if (scene.route === 'cross') {
      // the planner walks the valley's own stops until the leg's time is up (the opening e2e's and perf:valley's route), the keys it presses logged by the page like any other
      const stops = await page.eval<{ to: string; rect: object; enter: boolean }[]>(`(() => ${JSON.stringify(CROSS_STOPS)}.map((id) => { const s = __e2e.slot(id); return { to: id, rect: id === 'core/camp' ? { x: s.x + 2, y: s.y + 2, w: 1, h: 1 } : s, enter: id === 'core/town-square' }; }))()`);
      const deadline = begin + scene.leg_ms;
      let bad = 0;
      for (let guard = 0; Date.now() < deadline - 1_000 && guard < 40; guard++) {
        const stop = stops[guard % stops.length]!;
        let state: string;
        try {
          state = await leg(page, walk, stop.rect, deadline, stop.enter);
        } catch {
          state = 'stuck';
          await walk.release();
          await walk.closeBox();
        }
        crossLegs.push(`${stop.to}:${state}`);
        bad = state === 'no-route' || state === 'stuck' ? bad + 1 : 0;
        // two legs in a row that cannot be walked end the window: the save is not what the walk needs
        if (bad >= 2) break;
      }
      await walk.release();
    } else {
      for (const e of pick.route) {
        const wait = begin + e.at_ms - Date.now();
        if (wait > 0) await sleep(wait);
        await page.key(e.key, e.phase === 'down' ? 'keyDown' : 'keyUp');
      }
    }
    const rest = begin + scene.leg_ms - Date.now();
    if (rest > 0) await sleep(rest);
    const cap = await page.eval<Capture>('(() => { window.__feel.stop = true; const f = window.__feel; return { t: f.t, x: f.x, y: f.y, pose: f.pose, view: f.view, head: f.head, figH: f.figH, stand: f.stand, rowFault: f.rowFault, inputs: f.inputs, draws: f.draws, counts: f.counts, heap: f.heap, t0: f.t0 }; })()');
    cap.t0 = t0;
    if (clocked) {
      try {
        cap.b6 = await page.eval<Record<string, number[] | string[]>>(B6_READ);
        const gone = cap.b6.missing as string[] | undefined;
        if (gone && gone.length > 0) console.log(`[${label}] B6 clocks this build lacks: ${gone.join(', ')}`);
      } catch (err) {
        console.log(`[${label}] B6 clocks could not be read (the table is left out): ${(err as Error).message}`);
      }
    }
    // the batch read of her rows threw and the slow per-pixel scan answered: it ran after the leg, so the frames' times stand; a pose marked '(no rows)' has no head in the log
    if (cap.rowFault?.length) console.log(`[${label}] WARNING the rows read fell back to the per-pixel scan, or found no rows: ${cap.rowFault.slice(0, 2).join('; ')}`);
    const unit = await page.eval<UnitRead>('({ budget: window.__budget || null, log: window.__unitlog || null, cost: window.__cost || null })');
    console.log(`[${label}] ${unitLine(unit)}`);
    // her height is the share bar's measure: a run that never read it would leave that bar printing `unchecked` (a pass), so it is no run
    const noStand = standFault(cap);
    if (noStand) throw new FeelRunError(noStand);
    const minuteAtEnd = await page.eval<number>('window.__painted.litMinute');
    // what the page resolved: the quality and cap in force, the screen's rate, the canvas's size and Phaser's own frame limit (a stored setting that the page overrode shows here)
    const effective = await page.eval<Record<string, unknown>>(`(() => { const a = window.__game, p = a.perf, c = document.querySelector('canvas'); return { effective: p && p.effective, refresh_hz: p && p.device && p.device.refreshHz, tier: p && p.device && p.device.tier, device_ratio: window.devicePixelRatio, canvas: c ? [c.width, c.height] : null, loop_fps_limit: a.game && a.game.loop && a.game.loop.fpsLimit }; })()`);
    // the load that counts is the one the leg started in: the 1-minute average at the leg's end holds the run's own browser, which a quiet laptop would also show
    const load = Math.max(load1, loadAtStart);
    const log = buildLog(cap, { load_avg: Number(load.toFixed(2)), screen_h_px: DESKTOP_1080.height, scene: logName(scene), power: powerSource() });
    const fault = scene.route === 'cross' ? crossFault(log, scene.leg_ms, log.pace_art_px_per_s, crossLegs) : routeFault(log, pick.route, scene.leg_ms);
    if (fault) throw new FeelRunError(`${fault} (the page: ${JSON.stringify(await page.eval('window.__walk.now()'))}; start tile ${start.join(',')}${crossLegs.length ? `; legs ${crossLegs.join(' ')}` : ''})`);
    // the figure's size is the build's own, read off its sprite: said beside the repo's pick so a base build at another size shows it
    console.log(`[${label}] her standing height as this build draws her: ${typeof cap.stand === 'number' ? `${cap.stand.toFixed(1)} art px` : 'unread (the share and the lines that need it will say so)'}`);
    return { ...log, meta: { effective, renderer, software, dist: resolve(o.dist), scene: logName(scene), seed_query: scene.query, start_tile: start, mirrored: { x: pick.x, y: pick.y }, blocked_share: pick.blocked, minute_at_start: minuteAtStart, minute_at_end: minuteAtEnd, leg_ms: scene.leg_ms, leg_start_epoch_ms: Math.round(begin - (pageNow - t0)), ...(timer !== 'step' ? { gpu_timer: timer } : {}), warmup_ms: WARMUP_MS, ...(crossLegs.length ? { legs: crossLegs } : {}), recorded: new Date().toISOString(), unit: unitLine(unit) } };
  } catch (err) {
    if (err instanceof FeelRunError) throw err;
    if (err instanceof SceneFault) throw new FeelRunError(err.message);
    throw new FeelRunError(`the browser run failed: ${(err as Error).message}`);
  } finally {
    if (page) await page.eval(`(window.__feel && (window.__feel.stop = true), 1)`).catch(() => undefined);
    if (browser) await browser.close();
    await new Promise<void>((ok) => local.server.close(() => ok()));
  }
}

/** One line for a log: the frame time as clip-gate-feel reads it, and its counters. Above the proof load the milliseconds are withheld and the counters stay. */
export function frameLine(log: FeelLog): string {
  const raw = checkFeel(JSON.stringify(log)).feel['feel-frame-time'] as Record<string, number> | undefined;
  const counters = countersOf(log);
  const cost = counters ? ` counters: ${counterText(counters)}` : '';
  if (!raw) return 'frame time: unreadable log';
  const power = log.power ? ` power=${log.power}` : '';
  if (!msProof(log.load_avg)) return `frames=${log.frames.length} ${withheld(log.load_avg)} load=${log.load_avg}${power}${cost}`;
  return `frames=${log.frames.length} p50=${raw.p50_ms!.toFixed(1)} p90=${raw.p90_ms!.toFixed(1)} p99=${raw.p99_ms!.toFixed(1)} max=${raw.max_ms!.toFixed(1)} over50=${raw.over_50ms} load=${log.load_avg}${power}${cost}`;
}

interface Args {
  out: string;
  dist: string;
  runs: number;
  scene: string;
  clouds: boolean;
  /** the entry of a game from the page's first frame in place of the route (feel-entry.ts) */
  entry: boolean;
  /** the game's own `?hold=` levers for an entry, so one build records its two ways */
  hold?: string;
  /** an entry's CPU profile beside its log (`.cpuprofile`, Chrome's own format), from the title's first press on: which function a stop is made of */
  profile?: boolean;
  /** an entry over a network's wait and rate (slow-line.ts) */
  line?: Line;
}

export function parseArgs(argv: readonly string[]): Args | string {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const a: Args = { out: join(root, '.scratch', 'feel', 'feel-log.json'), dist: join(root, 'game', 'dist'), runs: 1, scene: DEFAULT_SCENE, clouds: false, entry: false };
  let named = false;
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const v = argv[i + 1];
    if (k === '--out' && v) a.out = resolve(argv[++i]!);
    else if (k === '--dist' && v) a.dist = resolve(argv[++i]!);
    else if (k === '--runs' && v && Number.isInteger(Number(v)) && Number(v) >= 1) a.runs = Number(argv[++i]);
    else if (k === '--scene' && v && (SCENE_NAMES as readonly string[]).includes(v)) {
      a.scene = argv[++i]!;
      named = true;
    }
    else if (k === '--clouds') a.clouds = true;
    else if (k === '--entry') a.entry = true;
    else if (k === '--profile') a.profile = true;
    else if (k === '--line' && v && parseLine(v)) {
      a.line = parseLine(v)!;
      i++;
    } else if (k === '--hold' && v && /^[\w,]+$/.test(v)) a.hold = argv[++i]!;
    else return `bad use: ${k}${v ? ` ${v}` : ''} (usage: pnpm feel:record [--out FILE] [--dist DIR] [--runs N] ([--scene ${SCENE_NAMES.join('|')}] [--clouds] | --entry [--hold LEVER,...] [--profile] [--line MS,MBIT]))`;
  }
  if (a.entry && (a.clouds || named)) return 'bad use: --entry records the first seconds of a game, which have no --scene and no --clouds';
  if (a.profile && !a.entry) return 'bad use: --profile goes with --entry';
  if (a.line && !a.entry) return 'bad use: --line goes with --entry';
  if (a.hold && !a.entry) return 'bad use: --hold goes with --entry (pnpm feel:split holds the levers of the route)';
  return a;
}

/** Records the runs; a build folder with no page is refused before anything is opened or written. */
export async function main(argv: readonly string[]): Promise<number> {
  const a = parseArgs(argv);
  if (typeof a === 'string') {
    console.error(a);
    return 2;
  }
  const fault = buildFault(a.dist);
  if (fault) {
    console.error(`bad use: ${fault}`);
    return 2;
  }
  mkdirSync(dirname(a.out), { recursive: true });
  for (let n = 1; n <= a.runs; n++) {
    try {
      if (a.entry) {
        await recordEntry({ dist: a.dist, label: `entry #${n}`, hold: a.hold, profile: a.profile, line: a.line }, (log, profile) => {
          const file = a.out.replace(/(\.json)?$/, `-${log.kind}${a.runs === 1 ? '' : `-${n}`}.json`);
          writeFileSync(file, JSON.stringify(log));
          if (profile) writeFileSync(file.replace(/\.json$/, '.cpuprofile'), JSON.stringify(profile));
          console.log(`[entry #${n}] -> ${file}`);
        });
        continue;
      }
      const log = await recordFeel({ dist: a.dist, label: `feel #${n}`, scene: a.scene, anyLoad: true, clouds: a.clouds });
      const file = a.runs === 1 ? a.out : a.out.replace(/(\.json)?$/, `-${n}.json`);
      writeFileSync(file, JSON.stringify(log));
      console.log(`[feel #${n}] ${frameLine(log)} -> ${file}`);
    } catch (err) {
      console.error(`[${a.entry ? 'entry' : 'feel'} #${n}] FAILED: ${(err as Error).message}`);
      return 3;
    }
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(`FAILED: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(3);
    },
  );
}
