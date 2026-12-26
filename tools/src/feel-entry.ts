/**
 * The entry of a game recorded from the page's first frame: `pnpm feel:record --entry` (feel-record.ts hands over here). The route's recorder starts after its set-up and 8 s of warm-up, so
 * what a player meets in the first seconds (the land and her sheets still loading) was in no log.
 *
 * One run is two entries in one cold browser, each a page of its own and a log of its own:
 *   new       the title, New game, a race, the waking, then 8 s of walking to and fro
 *   continue  the page opened again on that save and Continue pressed as soon as the title shows it: the least time a load can hide in
 *
 * The recorder is put in before the page's own scripts. It notes every frame's time and where she stands, every texture upload and canvas readback of 16 KB or more (when, how long, how
 * many bytes, from what kind of picture), every framebuffer call of a millisecond or more, the browser's own list of long frames with the scripts in them, the game's marks (`boot:title`,
 * `wake`, `wake:light`) and the clicks. Nothing in the game changes.
 *
 * With a line (`--line 150,20`, slow-line.ts) the build comes as over a network, and only the new game is recorded: Continue would find the files in the browser's cache.
 *
 * The report names each picture that stood longer than 50 ms and what was inside it. The bar counts from `wake:light`: from there she can move.
 */
import { loadavg } from 'node:os';
import { resolve } from 'node:path';
import { Browser, sleep, type Page } from '../../game/e2e/cdp';
import { closeBoxes, serve } from '../../game/e2e/frame-probe';
import { DESKTOP_1080 } from '../../game/e2e/viewports';
import { seedQuery } from '../../game/e2e/wakes';
import { msProof, pct, powerSource, withheld } from './feel-counters';
import { SKY_QUERY } from './feel-scenes';
import { type Line, lineWords, serveSlow } from './slow-line';

/** A picture on the screen longer than this is a stop, ms. */
export const STOP_MS = 50;
/** An upload or a readback under this many bytes is not noted. */
export const NOTE_BYTES = 16_384;
/** How far past the light the entry's own longest picture is looked for, ms. */
export const EARLY_MS = 5_000;
/** How long she walks once the light is on, ms. */
export const WALK_MS = 8_000;

export type EntryKind = 'new' | 'continue';
export const ENTRY_KINDS: readonly EntryKind[] = ['new', 'continue'];

/** One noted call: when it began (page ms), how long it held the main thread, what it was, its bytes, the kind of picture an upload came from; for a picture that had gone up before, a 1 and its name (its file, or its size where it has none). */
export type EntryCall = [at: number, ms: number, what: 'upload' | 'storage' | 'read' | 'framebuffer', bytes: number, from: string, again?: 1, name?: string];

/** A long frame as the browser lists it, with its scripts: who called, the function, the file, when and how long. */
export interface LongFrame {
  at: number;
  ms: number;
  scripts: { by: string; fn: string; file: string; ms: number }[];
}

export interface EntryCapture {
  /** every frame's time, ms from the page's start */
  t: number[];
  /** where she stands at the frame, world px; null before there is a body */
  x: (number | null)[];
  y: (number | null)[];
  calls: EntryCall[];
  long: LongFrame[];
  /** the figures' sheets (`chars/`) as each joined the game's textures: when, and its key */
  sheets: [at: number, key: string][];
  marks: Record<string, number>;
  clicks: number[];
}

/** What a stretch of time held. */
export interface Held {
  uploads: number;
  upload_mb: number;
  upload_ms: number;
  /** uploads of a picture that had gone up before */
  again: number;
  /** empty storages made for a picture that comes in parts: the card may clear the whole of one at its first part */
  storages: number;
  storage_mb: number;
  reads: number;
  read_mb: number;
  read_ms: number;
  framebuffer_ms: number;
}

export interface Stop extends Held {
  /** when the picture before the stop was drawn, ms from the page's start */
  at: number;
  ms: number;
  /** before the press, in the wait after it, or once she can move */
  phase: 'title' | 'waking' | 'play';
  scripts: { name: string; ms: number }[];
}

export interface EntryReport {
  /** ms from the page's start: the world built, the press that began the game, the waking, its light, and her first step */
  built: number | null;
  pressed: number;
  wake: number;
  light: number;
  stepped: number | null;
  /** the stops, in order */
  stops: Stop[];
  /** from the light on: how many stops, the longest picture, the frames' median and 99th percentile, ms */
  play: { over_50: number; longest: number; p50: number; p99: number };
  /** the figures' sheets that came in from the press on, and when the last did */
  sheets: { n: number; last: number | null };
  /** the longest picture from the press until 5 s after the light, ms */
  longest_early: number;
  /** everything from the press to the end */
  after_press: Held;
}

/** The calls begun from `from` up to `to`, summed. */
export function heldIn(calls: readonly EntryCall[], from: number, to: number): Held {
  const h: Held = { uploads: 0, upload_mb: 0, upload_ms: 0, again: 0, storages: 0, storage_mb: 0, reads: 0, read_mb: 0, read_ms: 0, framebuffer_ms: 0 };
  for (const [at, ms, what, bytes, , again] of calls) {
    if (at < from || at >= to) continue;
    if (what === 'upload') {
      h.uploads++;
      h.upload_mb += bytes / 1e6;
      h.upload_ms += ms;
      h.again += again ?? 0;
    } else if (what === 'storage') {
      h.storages++;
      h.storage_mb += bytes / 1e6;
    } else if (what === 'read') {
      h.reads++;
      h.read_mb += bytes / 1e6;
      h.read_ms += ms;
    } else h.framebuffer_ms += ms;
  }
  return h;
}

/** The scripts of the long frames that overlap a stretch, the longest first. */
function scriptsIn(long: readonly LongFrame[], from: number, to: number): Stop['scripts'] {
  return long
    .filter((f) => f.at < to && f.at + f.ms > from)
    .flatMap((f) => f.scripts)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 3)
    .map((s) => ({ name: `${s.by || '?'}${s.fn ? ` ${s.fn}` : ''}${s.file ? ` (${s.file})` : ''}`, ms: s.ms }));
}

/** The report of a capture, or why it is none. */
export function entryReport(c: EntryCapture): EntryReport | string {
  const wake = c.marks.wake;
  const light = c.marks['wake:light'];
  if (wake === undefined || light === undefined) return `the page has no mark "${wake === undefined ? 'wake' : 'wake:light'}": the game did not begin`;
  // the click that began the game is the last one before the waking, whether the world was built by then or not
  const pressed = c.clicks.filter((at) => at <= wake).pop();
  if (pressed === undefined) return 'no click came before the waking';
  const stops: Stop[] = [];
  const play: number[] = [];
  let early = 0;
  for (let i = 1; i < c.t.length; i++) {
    const from = c.t[i - 1]!;
    const to = c.t[i]!;
    const ms = to - from;
    if (from >= light) play.push(ms);
    if (to > pressed && from < light + EARLY_MS) early = Math.max(early, ms);
    // a stop the light came on in is the player's too: its end is a picture she waited for
    if (ms > STOP_MS) stops.push({ at: from, ms, phase: to > light ? 'play' : to > pressed ? 'waking' : 'title', ...heldIn(c.calls, from, to), scripts: scriptsIn(c.long, from, to) });
  }
  if (play.length === 0) return 'no frame was drawn after the light came on';
  const lit = c.t.findIndex((t) => t >= light);
  const home = [c.x[lit], c.y[lit]] as const;
  const step = home[0] == null || home[1] == null ? -1 : c.t.findIndex((_, i) => i > lit && c.x[i] != null && c.y[i] != null && Math.hypot(c.x[i]! - home[0]!, c.y[i]! - home[1]!) > 1);
  const sheets = c.sheets.filter(([at]) => at >= pressed);
  const inPlay = stops.filter((s) => s.phase === 'play');
  return {
    built: c.marks['boot:title'] ?? null,
    pressed,
    wake,
    light,
    stepped: step < 0 ? null : c.t[step]!,
    stops,
    play: { over_50: inPlay.length, longest: Math.max(...play, ...inPlay.map((s) => s.ms)), p50: pct(play, 0.5), p99: pct(play, 0.99) },
    sheets: { n: sheets.length, last: sheets.at(-1)?.[0] ?? null },
    longest_early: early,
    after_press: heldIn(c.calls, pressed, Infinity),
  };
}

const heldText = (h: Held, ms: boolean): string => {
  const cost = (v: number): string => (ms ? ` ${v.toFixed(0)} ms` : '');
  return `${h.uploads} uploads ${h.upload_mb.toFixed(1)} MB${cost(h.upload_ms)}${h.again ? ` (${h.again} of a picture that had gone up before)` : ''}${h.storages ? `, ${h.storages} storages made ${h.storage_mb.toFixed(1)} MB` : ''}, ${h.reads} readbacks ${h.read_mb.toFixed(1)} MB${cost(h.read_ms)}${ms && h.framebuffer_ms >= 1 ? `, framebuffers ${h.framebuffer_ms.toFixed(0)} ms` : ''}`;
};

/** The report in lines. Above the proof load its milliseconds are withheld and the counts stay. */
export function entryLines(r: EntryReport, loadAvg: number): string[] {
  const all = `from the press to the end: ${heldText(r.after_press, msProof(loadAvg))}; ${r.sheets.n} of the figures' sheets came in`;
  const proof = msProof(loadAvg);
  const stops = r.stops.filter((x) => x.phase !== 'title').map((x) => {
    const scripts = x.scripts.map((y) => (proof ? `${y.name} ${y.ms.toFixed(0)} ms` : y.name));
    return `  ${x.phase}${proof ? ` ${(x.at / 1000).toFixed(2)} s stood ${x.ms.toFixed(0)} ms` : ' stop'}: ${heldText(x, proof)}${scripts.length ? `; ${scripts.join('; ')}` : ''}`;
  });
  if (!proof) return [withheld(loadAvg), all, ...stops];
  const s = (v: number | null): string => (v === null ? '-' : `${(v / 1000).toFixed(2)} s`);
  return [
    `world built ${s(r.built)}, pressed ${s(r.pressed)}, waking ${s(r.wake)}, light ${s(r.light)}, first step ${s(r.stepped)}, last sheet in ${s(r.sheets.last)}`,
    `from the press to ${EARLY_MS / 1000} s after the light the longest picture stood ${r.longest_early.toFixed(0)} ms`,
    `once she can move: ${r.play.over_50} pictures over ${STOP_MS} ms, longest ${r.play.longest.toFixed(0)} ms, p50 ${r.play.p50.toFixed(1)}, p99 ${r.play.p99.toFixed(1)}`,
    all,
    ...stops,
  ];
}

/** In the page, before its own scripts: the recorder. Read it with `ENTRY_READ`. */
export const ENTRY_RECORDER = `(() => {
  if (window.__entry) return;
  const R = window.__entry = { t: [], x: [], y: [], calls: [], long: [], clicks: [], sheets: [], stop: false };
  const seen = new WeakSet();
  // a decoded picture never changes, so one that goes up again went up for nothing; a canvas is painted between its uploads
  const again = (s) => { if (!(s instanceof HTMLImageElement || s instanceof ImageBitmap)) return 0; if (seen.has(s)) return 1; seen.add(s); return 0; };
  const last = (a) => a[a.length - 1];
  // a picture from the loader has a blob's address, which says nothing
  const nameOf = (s) => (/^(blob|data):/.test(s.src || 'blob:') ? s.width + 'x' + s.height : s.src.split('?')[0].split('/').slice(-3).join('/'));
  const area = (s) => (s ? (s.width || s.videoWidth || 0) * (s.height || s.videoHeight || 0) * 4 : 0);
  const note = (at, what, bytes, from, twice) => {
    const ms = performance.now() - at;
    if (!R.stop && (what === 'framebuffer' ? ms >= 1 : bytes >= ${NOTE_BYTES})) R.calls.push(twice ? [at, ms, what, bytes, from, 1, twice] : [at, ms, what, bytes, from]);
  };
  const wrap = (type, name, what, size) => {
    const proto = window[type] && window[type].prototype;
    const orig = proto && proto[name];
    if (typeof orig !== 'function') return;
    proto[name] = function () {
      const at = performance.now();
      const r = orig.apply(this, arguments);
      const [bytes, from] = size(arguments);
      const is = typeof what === 'function' ? what(arguments) : what;
      note(at, is, bytes, from, is === 'upload' && again(last(arguments)) ? nameOf(last(arguments)) : 0);
      return r;
    };
  };
  const kind = (s) => (s && s.constructor ? s.constructor.name : 'empty');
  for (const type of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
    // no pixels given: an empty storage, no upload
    wrap(type, 'texImage2D', (a) => (a.length >= 9 && !last(a) ? 'storage' : 'upload'), (a) => (a.length >= 9 ? [a[3] * a[4] * 4, kind(last(a))] : [area(last(a)), kind(last(a))]));
    wrap(type, 'texSubImage2D', 'upload', (a) => (a.length >= 9 ? [last(a) ? a[4] * a[5] * 4 : 0, kind(last(a))] : [area(last(a)), kind(last(a))]));
    wrap(type, 'createFramebuffer', 'framebuffer', () => [0, '']);
    wrap(type, 'checkFramebufferStatus', 'framebuffer', () => [0, '']);
  }
  wrap('CanvasRenderingContext2D', 'getImageData', 'read', (a) => [Math.abs(a[2] * a[3]) * 4, '']);
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) R.long.push({ at: e.startTime, ms: e.duration, scripts: (e.scripts || []).map((s) => ({ by: s.invoker || s.invokerType || '', fn: s.sourceFunctionName || '', file: String(s.sourceURL || '').split('/').pop().split('?')[0], ms: s.duration })) });
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch (e) {}
  window.addEventListener('click', () => R.clicks.push(performance.now()), true);
  let hears = false;
  const frame = (now) => {
    if (R.stop) return;
    const g = window.__game && window.__game.game;
    if (!hears && g && g.textures) {
      hears = true;
      g.textures.on('addtexture', (key) => { if (/^[^:]*:chars\\//.test(key)) R.sheets.push([performance.now(), key]); });
    }
    const w = window.__game && window.__game.world, b = w && w.body;
    R.t.push(now); R.x.push(b ? b.x : null); R.y.push(b ? b.y : null);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})()`;

const ENTRY_READ = `(() => { const R = window.__entry; R.stop = true; const marks = {}; for (const m of performance.getEntriesByType('mark')) if (!(m.name in marks)) marks[m.name] = m.startTime; return { t: R.t, x: R.x, y: R.y, calls: R.calls, long: R.long, clicks: R.clicks, sheets: R.sheets, marks }; })()`;

/** Thrown for a run that measured nothing. */
export class EntryFault extends Error {}

/** Opened without `Page.goto`, which waits for the built world: a player may press before that. */
async function open(page: Page, url: string): Promise<void> {
  await page.send('Page.navigate', { url });
  await page.waitFor(`!!window.__entry && !!document.querySelector('.title-screen button')`, 'the title screen', 60_000, false);
}

/** She walks to and fro, each way in turn, from the light on. */
async function toAndFro(page: Page): Promise<void> {
  await page.waitFor(`performance.getEntriesByName('wake:light').length > 0`, 'the light after the waking', 60_000, false);
  const end = Date.now() + WALK_MS;
  const ways = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'] as const;
  for (let i = 0; Date.now() < end; i++) {
    const key = ways[i % ways.length]!;
    await page.key(key, 'keyDown');
    await sleep(Math.max(0, Math.min(1_000, end - Date.now())));
    await page.key(key, 'keyUp');
  }
}

export interface EntryLog {
  kind: EntryKind;
  load_avg: number;
  power: string;
  report: EntryReport;
  capture: EntryCapture;
  meta: Record<string, unknown>;
}

/** One run: a cold browser, a new game, then Continue on its save. Each log is handed to `keep` as its entry ends, so a fault in the second leaves the first. */
export async function recordEntry(o: { dist: string; label: string; hold?: string; profile?: boolean; line?: Line }, keep: (log: EntryLog, profile?: unknown) => void): Promise<void> {
  const power = powerSource();
  const slow = o.line ? await serveSlow(resolve(o.dist), o.line) : undefined;
  const local = slow ? undefined : await serve(resolve(o.dist));
  const root = slow?.url ?? local!.url;
  let browser: Browser | undefined;
  try {
    browser = await Browser.launch(slow?.flags);
    const page = await browser.newPage(DESKTOP_1080);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: ENTRY_RECORDER });
    const url = `${root}?debug${seedQuery('core/west-bank')}${SKY_QUERY}${o.hold ? `&hold=${o.hold}` : ''}`;
    for (const kind of slow ? (['new'] as const) : ENTRY_KINDS) {
      const before = loadavg()[0]!;
      await open(page, url);
      if (o.profile) {
        await page.send('Profiler.enable');
        await page.send('Profiler.setSamplingInterval', { interval: 500 });
        await page.send('Profiler.start');
      }
      if (kind === 'new') {
        await page.tap('.title-screen button', 'New game');
        await page.tap('.card.race', 'Human');
        await page.tap('.title-screen button', 'Wake up');
      } else await page.tap('.title-screen button', 'Continue');
      await page.waitFor('!!window.__game && !!window.__game.session && window.__game.session.started', 'the character to wake', 120_000, false);
      await closeBoxes(page);
      await toAndFro(page);
      const profile = o.profile ? (await page.send<{ profile: unknown }>('Profiler.stop')).profile : undefined;
      const renderer = await page.eval<string>(`(() => { const gl = window.__game.game.renderer.gl; const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`);
      const software = /swiftshader|llvmpipe|no webgl/i.test(renderer);
      if (process.env.E2E_GPU === '1' && software) throw new EntryFault(`E2E_GPU=1 asked for a real GPU and the renderer is ${renderer}`);
      const capture = await page.eval<EntryCapture>(ENTRY_READ);
      const report = entryReport(capture);
      if (typeof report === 'string') throw new EntryFault(`${kind}: ${report}`);
      if (report.stepped === null) throw new EntryFault(`${kind}: she never moved, so the log is of a standing valley`);
      // a machine that got busy during the entry proves no milliseconds either
      const load = Number(Math.max(before, loadavg()[0]!).toFixed(2));
      keep({ kind, load_avg: load, power, report, capture, meta: { renderer, dist: resolve(o.dist), url: url.slice(root.length), recorded_at: new Date().toISOString(), ...(o.line ? { line: { ...o.line, how: lineWords(o.line) } } : {}), ...(o.profile ? { profiled: true } : {}) } }, profile);
      console.log([`[${o.label}] ${kind}${o.hold ? `, hold=${o.hold}` : ''} (${renderer}, power ${power})`, ...(o.line ? [`the line: ${lineWords(o.line)}`] : []), ...(o.profile ? ['under the profiler: the milliseconds are longer than a plain run\'s'] : []), ...(software ? ["software renderer: the milliseconds are no measure of a player's"] : []), ...entryLines(report, load)].join('\n  '));
    }
  } finally {
    if (browser) await browser.close();
    await slow?.close();
    if (local) await new Promise<void>((ok) => local.server.close(() => ok()));
  }
}
