/**
 * The game-feel lines of `pnpm clip:gate <clip.mp4> --feel <feel-log.json>` (track #71). A stepped clip is one frame a thirtieth of a
 * second, so it says nothing about frame time, the input delay or the set-off; a log of a real-time recording (the browser's own
 * frames) does. The lines join the clip's record under their ids and count toward the verdict; the record also keeps the raw numbers in `feel`.
 *
 * The log (`FeelLog`; a field a line needs and does not find fails that line naming the field, bar `headings`, `head_top_px` and `fig_h_px`, whose lines print `unchecked`):
 *   realtime            true only for a recording driven by the browser's own frames (not stepped)
 *   load_avg            the 1-minute load average during the recording
 *   screen_h_px         the canvas height in device px
 *   standing_h_art_px?  her standing height H in art px, as the build under test draws her (read off its sprite; the share and her heights a second print `unchecked` without it)
 *   frames[]            one per presented frame: { t_ms (the browser's frame time), x_art, y_art (her ground position), pose (id), view
 *                       (front|back|left|right|...), head_top_px? (the head top's screen y), fig_h_px? (her displayed height, device px) }
 *   inputs[]            { t_ms, kind: key|drag, phase: down|up }: the injected inputs
 *   pace_art_px_per_s   the full walking pace the route was driven at
 *   headings[]?         { t_ms, heading_deg, facing_deg }
 * A malformed log (not JSON, frames not an array, a non-finite number, an input kind other than key/drag or phase other than down/up, a pace or height not above 0, t_ms not increasing) fails every feel line with one message.
 *
 * Speed is the frame-to-frame ground speed. A set-off (stop) counts at the first frame from which the speed stays at 90% of the pace
 * (under 10%) through the next 100 ms (a frame whose 100 ms runs past the log's end does not count), so one lucky frame does not stand for it.
 * Each is tied to its own press: a key down counts only when she stood the frame before (under 10% of the pace), a key up only when she was at
 * pace (90% or more); each search ends at the next input or after 1000 ms; fewer set-offs/stops found than counted presses fails the line with a note.
 * The log does not say which key it was, so a held count stands in (down +1, up -1, floor 0, per kind, in time order): a down counts as a set-off press only
 * when the count goes 0 -> 1, an up as a stop press only when it goes 1 -> 0, so a turn between two held keys is not a stop. Bars (a line that holds none prints INFO with its
 * proposed bar; it becomes a bar in the pull request that lands its mend): frame time, set-off/stop, the figure share (its FAIL says "OPEN manager" while the size pick is checked against the record), the ground speed in art px a second (her heights a second beside it is information), the pose hold and the side head travel hold now; the input latency, the cadence and the facing print.
 * Percentiles are nearest-rank. Print rounds ms to 0.01 and ratios to 0.001; the record's `feel` keeps the raw numbers.
 */
import { FIGURE_ART_H, phoneArtPx } from '../../game/src/contact';
import type { Check } from './clip-gate.js';

export interface FeelFrame {
  t_ms: number;
  x_art: number;
  y_art: number;
  pose: string;
  view: string;
  head_top_px?: number;
  fig_h_px?: number;
}
export interface FeelInput {
  t_ms: number;
  kind: 'key' | 'drag';
  phase: 'down' | 'up';
}
export interface FeelLog {
  /** the scene the recorder walked (feel-scenes.ts); absent from a log of the town square at noon made before scenes existed */
  scene?: string;
  realtime: boolean;
  load_avg: number;
  screen_h_px: number;
  /** her standing height in art px as the build under test draws her; absent when the recorder could not read it (the lines that need it then fail naming it) */
  standing_h_art_px?: number;
  frames: FeelFrame[];
  /** per frame, from the recorder (feel-record.ts): WebGL draw calls since the frame before, and the JS heap in bytes (0 where the browser gives none). Read by frame:gate, not a bar of the feel check. */
  draw_calls?: number[];
  heap_bytes?: number[];
  /** per frame, from the recorder: texture binds, framebuffers made, canvas and texture uploads and their bytes since the frame before (feel-counters.ts) */
  tex_binds?: number[];
  fbo_made?: number[];
  uploads?: number[];
  upload_bytes?: number[];
  /** the page's own clocks of the charter's B6 rows, ms a frame by row id (b6-rows.ts); absent from a recording made without them */
  b6_ms?: Record<string, number[]>;
  /** the power the laptop ran on while recording: written into the record, a figure on battery is not one on mains (PERFORMANCE.md section 3) */
  power?: 'mains' | 'battery' | 'unknown';
  inputs: FeelInput[];
  pace_art_px_per_s: number;
  headings?: { t_ms: number; heading_deg: number; facing_deg: number }[];
}

export const FEEL_IDS = ['feel-frame-time', 'feel-hitches', 'feel-input-latency', 'feel-set-off-stop', 'feel-figure-share', 'feel-ground-speed', 'feel-ground-h', 'feel-cadence', 'feel-pose-hold', 'feel-head-travel', 'feel-facing-8'] as const;
/** The walk's ground speed, art px a second, and the band it is held to (DECISIONS 2026-11-29, corrected 2026-12-05). */
export const GROUND_SPEED = 176;
export const GROUND_SPEED_TOL = 0.03;
/** The tolerance of the figure's share of the screen height: the band's own half width (0.0085 either way of the pick's 0.139 at 1080: 50 art px, 3 screen px each). */
export const FIGURE_SHARE_TOL = 0.0085;
/** The share of the screen's height the picked figure has: its art px height times the camera's screen px per art px (the game's own `phoneArtPx`: 3 on a 1080 high screen) over the screen height. */
export const figureShareTarget = (screenH: number): number => (FIGURE_ART_H * phoneArtPx(screenH)) / screenH;
const SOURCE = 'the order of 2026-12-15 (track #71)';
const WINDOW_MS = 100;
const NO_RESPONSE_MS = 1000;
const EPS = 1e-6;
const SIDE_VIEWS = ['left', 'right', 'side'];

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pct = (xs: number[], p: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil(p * s.length) - 1)]!;
};
const median = (xs: number[]): number => pct(xs, 0.5);
const round = (n: number, step: number): number => Math.round(n / step) * step;
/** Print rounding: a key ending `_ms` to 0.01, any other number to 0.001. */
const printed = (v: unknown, key = ''): unknown => {
  if (typeof v === 'number') return Number(round(v, key.endsWith('_ms') ? 0.01 : 0.001).toFixed(3));
  if (Array.isArray(v)) return v.map((x) => printed(x, key));
  if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, printed(x, k)]));
  return v;
};

/** The log as parsed, or why it is malformed. A field that is simply absent is not malformed: its line fails naming it. */
function parse(text: string): { log: Partial<FeelLog> } | { error: string } {
  let log: unknown;
  try {
    log = JSON.parse(text);
  } catch {
    return { error: 'the feel log is not JSON' };
  }
  if (log === null || typeof log !== 'object' || Array.isArray(log)) return { error: 'the feel log is not an object' };
  const l = log as Record<string, unknown>;
  for (const k of ['load_avg', 'screen_h_px', 'standing_h_art_px', 'pace_art_px_per_s']) if (l[k] !== undefined && !num(l[k])) return { error: `${k} is not a finite number` };
  for (const k of ['screen_h_px', 'standing_h_art_px', 'pace_art_px_per_s']) if (l[k] !== undefined && !((l[k] as number) > 0)) return { error: `${k} is not greater than 0` };
  if (l.realtime !== undefined && typeof l.realtime !== 'boolean') return { error: 'realtime is not a boolean' };
  if (l.scene !== undefined && (typeof l.scene !== 'string' || l.scene === '')) return { error: 'scene is not a name' };
  const list = (k: string, fields: string[]): string | undefined => {
    if (l[k] === undefined) return undefined;
    if (!Array.isArray(l[k])) return `${k} is not an array`;
    for (const [i, row] of (l[k] as unknown[]).entries()) {
      if (row === null || typeof row !== 'object') return `${k}[${i}] is not an object`;
      for (const f of fields) if (!num((row as Record<string, unknown>)[f])) return `${k}[${i}].${f} is not a finite number`;
      for (const f of ['head_top_px', 'fig_h_px']) if ((row as Record<string, unknown>)[f] !== undefined && !num((row as Record<string, unknown>)[f])) return `${k}[${i}].${f} is not a finite number`;
    }
    return undefined;
  };
  const kinds = (inputs: unknown): string | undefined => {
    for (const [i, row] of ((inputs as Record<string, unknown>[] | undefined) ?? []).entries()) {
      if (row.kind !== 'key' && row.kind !== 'drag') return `inputs[${i}].kind is not key or drag`;
      if (row.phase !== 'down' && row.phase !== 'up') return `inputs[${i}].phase is not down or up`;
    }
    return undefined;
  };
  const bad = list('frames', ['t_ms', 'x_art', 'y_art']) ?? list('inputs', ['t_ms']) ?? kinds(l.inputs) ?? list('headings', ['t_ms', 'heading_deg', 'facing_deg']);
  if (bad) return { error: bad };
  const t = ((l.frames as FeelFrame[] | undefined) ?? []).map((f) => f.t_ms);
  for (let i = 1; i < t.length; i++) if (!(t[i]! > t[i - 1]!)) return { error: `frames[${i}].t_ms does not increase (${t[i - 1]} then ${t[i]})` };
  return { log: l as Partial<FeelLog> };
}

/** Frame-to-frame ground speed, art px per second; the first frame has none (0). */
const speeds = (frames: FeelFrame[]): number[] => frames.map((f, i) => (i === 0 ? 0 : Math.hypot(f.x_art - frames[i - 1]!.x_art, f.y_art - frames[i - 1]!.y_art) / ((f.t_ms - frames[i - 1]!.t_ms) / 1000)));

/**
 * The ms from `at` to the first frame (at or after it, before `until`) from which every speed in the next 100 ms satisfies `holds`; undefined
 * when none. A frame whose 100 ms runs past the log's last frame is skipped: the log did not see the window out.
 */
function settle(frames: FeelFrame[], v: number[], at: number, until: number, holds: (s: number) => boolean): number | undefined {
  const last = frames.at(-1)?.t_ms ?? 0;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i]!.t_ms < at) continue;
    if (frames[i]!.t_ms >= until || last < frames[i]!.t_ms + WINDOW_MS) break;
    let ok = true;
    for (let k = i; k < frames.length && frames[k]!.t_ms <= frames[i]!.t_ms + WINDOW_MS; k++) if (!holds(v[k]!)) ok = false;
    if (ok) return frames[i]!.t_ms - at;
  }
  return undefined;
}

/** Runs of frames at full pace in one view, cut into full pose cycles: each starts where the run's first pose comes back. */
function cycles(frames: FeelFrame[], v: number[], pace: number): { view: string; a: number; b: number }[] {
  const out: { view: string; a: number; b: number }[] = [];
  let i = 0;
  while (i < frames.length) {
    if (v[i]! < 0.9 * pace - EPS) { i++; continue; }
    let j = i;
    while (j + 1 < frames.length && v[j + 1]! >= 0.9 * pace - EPS && frames[j + 1]!.view === frames[i]!.view) j++;
    const start = frames[i]!.pose;
    const marks: number[] = [];
    for (let k = i; k <= j; k++) if (frames[k]!.pose === start && (k === i || frames[k - 1]!.pose !== start)) marks.push(k);
    for (let m = 0; m + 1 < marks.length; m++) out.push({ view: frames[i]!.view, a: marks[m]!, b: marks[m + 1]! });
    i = j + 1;
  }
  return out;
}

/** The hitches of a run: frames over 33 ms (two missed 60 Hz frames, a stutter a player sees) a minute of the log's own span, and frames over 50 ms. Undefined under 2 frames. */
export function hitchesOf(frames: readonly { t_ms: number }[]): { span_s: number; over_33ms: number; over_33_per_min: number; over_50ms: number } | undefined {
  if (frames.length < 2) return undefined;
  const dt = frames.slice(1).map((f, i) => f.t_ms - frames[i]!.t_ms);
  const span_s = (frames.at(-1)!.t_ms - frames[0]!.t_ms) / 1000;
  const over_33ms = dt.filter((d) => d > 33 + EPS).length;
  return { span_s, over_33ms, over_33_per_min: span_s > 0 ? (over_33ms * 60) / span_s : 0, over_50ms: dt.filter((d) => d > 50 + EPS).length };
}

/** The feel lines for a log's text, and the raw numbers behind them. */
export function checkFeel(text: string): { checks: Check[]; feel: Record<string, unknown> } {
  const parsed = parse(text);
  const done = (id: string, pass: boolean, value: unknown, bar: unknown, note?: string, info = false): Check => ({ id, pass, ...(info ? { info: true } : {}), value, bar, source: SOURCE, ...(note ? { note } : {}) });
  if ('error' in parsed) return { checks: FEEL_IDS.map((id) => done(id, false, parsed.error, 'a well-formed feel log')), feel: { error: parsed.error } };
  const log = parsed.log;
  const feel: Record<string, unknown> = {};
  const missing = (id: string, bar: unknown, ...fields: (keyof FeelLog)[]): Check | undefined => {
    const f = fields.find((k) => log[k] === undefined);
    return f ? done(id, false, `the feel log has no ${f}`, bar) : undefined;
  };
  const info = (id: string, raw: unknown, bar: string, note?: string): Check => {
    feel[id] = raw;
    return done(id, true, printed(raw), bar, note, true);
  };
  const unchecked = (id: string, bar: string, why: string): Check => done(id, true, 'unchecked', bar, why, true);
  const frames = log.frames ?? [];
  const pace = log.pace_art_px_per_s ?? 0;
  const v = speeds(frames);
  const H = log.standing_h_art_px ?? 0;
  const checks: Check[] = [];

  // 1. frame time
  {
    const bar = 'p90 <= 16.7 ms, p99 <= 33 ms, none over 50 ms';
    const gone = missing('feel-frame-time', bar, 'realtime', 'frames', 'load_avg');
    if (gone) checks.push(gone);
    else if (log.realtime !== true) checks.push(done('feel-frame-time', false, 'a stepped recording says nothing about frame time: record in real time', bar));
    else if (frames.length < 2) checks.push(done('feel-frame-time', false, 'the feel log has fewer than 2 frames', bar));
    else {
      const dt = frames.slice(1).map((f, i) => f.t_ms - frames[i]!.t_ms);
      const worst = dt.indexOf(Math.max(...dt));
      // the share of frames over 33 ms sits beside the p90: on a 60 Hz clock the p90 is a step (16.7 or 33.3 ms) that flips when a tenth of the frames pass one vsync, the share is the steady number
      const raw = { p50_ms: median(dt), p90_ms: pct(dt, 0.9), over_33ms_pct: (dt.filter((d) => d > 33 + EPS).length * 100) / dt.length, p99_ms: pct(dt, 0.99), max_ms: dt[worst]!, over_50ms: dt.filter((d) => d > 50 + EPS).length, load_avg: log.load_avg, worst_at_ms: frames[worst + 1]!.t_ms };
      feel['feel-frame-time'] = raw;
      const pass = raw.p90_ms <= 16.7 + EPS && raw.p99_ms <= 33 + EPS && raw.over_50ms === 0;
      checks.push(done('feel-frame-time', pass, printed(raw), bar, pass ? undefined : `the slowest frame took ${printed(raw.max_ms, '_ms')} ms, at t=${printed(raw.worst_at_ms, '_ms')} ms`));
    }
  }

  // 1b. hitches: frames over 33 ms a minute and frames over 50 ms, by the scene the log names (information; no bar of its own)
  {
    const bar = 'INFO: frames over 33 ms a minute and frames over 50 ms in the scene\'s walk (no bar of its own: the absolute bar of the line above stays off until the manager turns it on)';
    const h = log.realtime === true ? hitchesOf(frames) : undefined;
    checks.push(h ? info('feel-hitches', { scene: log.scene ?? 'town-noon', ...h }, bar) : unchecked('feel-hitches', bar, 'no real-time frames to read the hitches of'));
  }

  // 2. input latency
  {
    const bar = 'INFO: proposed < 100 ms for a key';
    const gone = missing('feel-input-latency', bar, 'inputs', 'frames');
    if (gone) checks.push(gone);
    else {
      const lat: Record<string, number[]> = { key: [], drag: [] };
      const none: Record<string, number> = { key: 0, drag: 0 };
      for (const d of log.inputs!.filter((i) => i.phase === 'down')) {
        const before = Math.max(0, frames.findLastIndex((f) => f.t_ms <= d.t_ms));
        const b = frames[before];
        const hit = b && frames.find((f) => f.t_ms >= d.t_ms && (Math.hypot(f.x_art - b.x_art, f.y_art - b.y_art) > EPS || f.pose !== b.pose));
        if (hit && hit.t_ms - d.t_ms <= NO_RESPONSE_MS) lat[d.kind]!.push(hit.t_ms - d.t_ms);
        else none[d.kind]!++;
      }
      const of = (k: string) => ({ n: lat[k]!.length, p50_ms: lat[k]!.length ? median(lat[k]!) : null, p90_ms: lat[k]!.length ? pct(lat[k]!, 0.9) : null });
      checks.push(info('feel-input-latency', { key: of('key'), drag: of('drag'), no_response: none }, bar, none.key! + none.drag! > 0 ? `no response: ${none.key! + none.drag!} down input(s) with no moving frame within 1000 ms` : undefined));
    }
  }

  // 3. set-off and stop
  {
    const bar = 'set-off 50-150 ms and stop 50-120 ms, on the median of each';
    const gone = missing('feel-set-off-stop', bar, 'inputs', 'frames', 'pace_art_px_per_s');
    if (gone) checks.push(gone);
    else {
      const inputs = log.inputs!;
      const before = (t: number) => Math.max(0, frames.findLastIndex((f) => f.t_ms <= t));
      const endOf = (t: number) => Math.min(t + NO_RESPONSE_MS, ...inputs.filter((i) => i.t_ms > t).map((i) => i.t_ms));
      const first = (presses: FeelInput[], holds: (s: number) => boolean) => presses.map((i) => settle(frames, v, i.t_ms, endOf(i.t_ms), holds)).filter((x): x is number => x !== undefined);
      const downs = inputs.filter((i) => i.phase === 'down');
      const ups = inputs.filter((i) => i.phase === 'up');
      // the log has no key ids: a held count per kind (down +1, up -1, floor 0, in time order) says which inputs are a first press (0 -> 1) or a last release (1 -> 0)
      const held: Record<string, number> = { key: 0, drag: 0 };
      const firstDown = new Set<FeelInput>();
      const lastUp = new Set<FeelInput>();
      for (const i of [...inputs].sort((a, b) => a.t_ms - b.t_ms)) {
        const n = held[i.kind]!;
        if (i.phase === 'down') {
          held[i.kind] = n + 1;
          if (n === 0) firstDown.add(i);
        } else {
          held[i.kind] = Math.max(0, n - 1);
          if (n === 1) lastUp.add(i);
        }
      }
      const fromRest = downs.filter((i) => firstDown.has(i) && v[before(i.t_ms)]! < 0.1 * pace);
      const atPace = ups.filter((i) => lastUp.has(i) && v[before(i.t_ms)]! >= 0.9 * pace - EPS);
      const on = first(fromRest, (s) => s >= 0.9 * pace - EPS);
      const off = first(atPace, (s) => s < 0.1 * pace);
      if (downs.length === 0 || ups.length === 0) checks.push(done('feel-set-off-stop', false, 'no key down and up pair in the feel log', bar));
      else {
        const raw = { set_off_ms: on.length ? median(on) : null, stop_ms: off.length ? median(off) : null, downs: downs.length, ups: ups.length, set_off_presses: fromRest.length, stop_presses: atPace.length, set_off_found: on.length, stop_found: off.length };
        feel['feel-set-off-stop'] = raw;
        const all = fromRest.length > 0 && atPace.length > 0 && on.length === fromRest.length && off.length === atPace.length;
        const pass = all && raw.set_off_ms !== null && raw.stop_ms !== null && raw.set_off_ms >= 50 - EPS && raw.set_off_ms <= 150 + EPS && raw.stop_ms >= 50 - EPS && raw.stop_ms <= 120 + EPS;
        const note = all ? undefined : `fewer found than pressed: set-off for ${on.length} of ${fromRest.length} key down(s) from standing, stop for ${off.length} of ${atPace.length} key up(s) at pace (a search ends at the next input or after ${NO_RESPONSE_MS} ms)`;
        checks.push(done('feel-set-off-stop', pass, printed(raw), bar, note));
      }
    }
  }

  // 4. figure share: a bar since the owner's pick of 50 art px (DECISIONS 2026-12-16): her drawn height over the screen's, held to the pick's share
  {
    const bar = `the share of the screen height the ${FIGURE_ART_H} art px pick gives (${FIGURE_ART_H} x the camera's screen px per art px over the screen height; 0.139 on a 1080 high screen), within ${FIGURE_SHARE_TOL}`;
    const gone = missing('feel-figure-share', bar, 'screen_h_px');
    const figs = frames.flatMap((f) => (f.fig_h_px === undefined ? [] : [f.fig_h_px]));
    if (gone) checks.push(gone);
    else if (figs.length === 0) checks.push(unchecked('feel-figure-share', bar, 'no fig_h_px in the frames'));
    else {
      const target = figureShareTarget(log.screen_h_px!);
      const raw = { share: median(figs) / log.screen_h_px!, target };
      feel['feel-figure-share'] = raw;
      const pass = Math.abs(raw.share - target) <= FIGURE_SHARE_TOL + EPS;
      checks.push(done('feel-figure-share', pass, printed(raw), bar, pass ? undefined : `OPEN manager: her share ${printed(raw.share)} is ${raw.share < target ? 'under' : 'over'} the pick's ${printed(target)} by more than ${FIGURE_SHARE_TOL}; the figure-size pick against the size the build draws waits for the manager's check against the record (DECISIONS 2026-12-16)`));
    }
  }

  // 5. ground speed: a bar in art px a second, the recorded fact (DECISIONS 2026-11-29, corrected 2026-12-05: 176 art px/s, +-3%); her heights a second, derived from it, is information
  {
    const bar = `${GROUND_SPEED} art px/s, +-${GROUND_SPEED_TOL * 100}% (DECISIONS 2026-11-29, corrected 2026-12-05)`;
    const gone = missing('feel-ground-speed', bar, 'frames', 'pace_art_px_per_s');
    const moving = v.filter((s) => s >= 0.9 * pace - EPS);
    if (gone) checks.push(gone);
    else if (moving.length === 0) checks.push(done('feel-ground-speed', false, 'no frame moves at 90% of the pace', bar));
    else {
      const raw = { art_px_per_s: median(moving) };
      feel['feel-ground-speed'] = raw;
      checks.push(done('feel-ground-speed', Math.abs(raw.art_px_per_s - GROUND_SPEED) <= GROUND_SPEED * GROUND_SPEED_TOL + EPS, printed(raw), bar));
    }
  }

  // 5b. the same ground in her height: information (the 3.5-4.0 H/s of the walk study of 2026-12-15 was set against a 50 art px figure; the build's own height reads here)
  {
    const bar = 'INFO: her heights a second at the height the build draws her (the walk study of 2026-12-15 asked 3.5-4.0 at 50 art px)';
    const moving = v.filter((s) => s >= 0.9 * pace - EPS);
    if (log.standing_h_art_px === undefined) checks.push(unchecked('feel-ground-h', bar, 'no standing_h_art_px: the build\'s figure could not be read'));
    else if (log.pace_art_px_per_s === undefined || moving.length === 0) checks.push(unchecked('feel-ground-h', bar, 'no frame moves at 90% of the pace'));
    else checks.push(info('feel-ground-h', { h_per_s: median(moving) / H }, bar));
  }

  // 6. cadence: the log does not tell the sheet's contact poses, so a step is half a full pose cycle
  {
    const bar = 'INFO: the study\'s 4.0-4.3 steps/s, stride 0.6-1.0 H; not met on today\'s sheets (the planted foot would slide 32%, over the 10% bar: DECISIONS 2026-12-16)';
    const gone = missing('feel-cadence', bar, 'frames', 'pace_art_px_per_s', 'standing_h_art_px');
    const cs = gone ? [] : cycles(frames, v, pace);
    if (gone) checks.push(gone);
    else if (cs.length === 0) checks.push(info('feel-cadence', { cycles: 0 }, bar, 'no full pose cycle at full pace'));
    else {
      const secs = cs.reduce((s, c) => s + (frames[c.b]!.t_ms - frames[c.a]!.t_ms), 0) / 1000;
      const ground = cs.reduce((s, c) => s + Math.hypot(frames[c.b]!.x_art - frames[c.a]!.x_art, frames[c.b]!.y_art - frames[c.a]!.y_art), 0);
      checks.push(info('feel-cadence', { cycles: cs.length, steps_per_s: (cs.length * 2) / secs, stride_h: ground / (cs.length * 2) / H }, bar, 'steps counted as pose cycles x 2: the log does not tell the contact poses'));
    }
  }

  // 6b. pose hold: how long each pose stays on screen at full pace (a pose is held from its first frame to the frame the next one shows), in one view; the first and last pose of a run are partial and left out
  {
    const bar = 'no pose held under 33 ms';
    const gone = missing('feel-pose-hold', bar, 'frames', 'pace_art_px_per_s');
    const holds: number[] = [];
    if (!gone) {
      let i = 0;
      while (i < frames.length) {
        if (v[i]! < 0.9 * pace - EPS) { i++; continue; }
        let j = i;
        while (j + 1 < frames.length && v[j + 1]! >= 0.9 * pace - EPS && frames[j + 1]!.view === frames[i]!.view) j++;
        const at = [i, ...Array.from({ length: j - i }, (_, k) => i + 1 + k).filter((k) => frames[k]!.pose !== frames[k - 1]!.pose)];
        for (let k = 1; k + 1 < at.length; k++) holds.push(frames[at[k + 1]!]!.t_ms - frames[at[k]!]!.t_ms);
        i = j + 1;
      }
    }
    if (gone) checks.push(gone);
    else if (holds.length === 0) checks.push(unchecked('feel-pose-hold', bar, 'no pose held through a full change at full pace'));
    else {
      const raw = { shortest_ms: Math.min(...holds), median_ms: median(holds), holds: holds.length };
      feel['feel-pose-hold'] = raw;
      checks.push(done('feel-pose-hold', raw.shortest_ms >= 33 - 0.5, printed(raw), bar));
    }
  }

  // 7. head travel: a bar on the side views since walk-feel-mends: 0.06-0.10 of her height over a pose cycle
  {
    const bar = '0.06-0.10 H for the side views (the walk study of 2026-12-15)';
    const gone = missing('feel-head-travel', bar, 'frames', 'pace_art_px_per_s');
    const per: Record<string, number[]> = {};
    if (!gone) {
      for (const c of cycles(frames, v, pace)) {
        const fr = frames.slice(c.a, c.b).filter((f) => f.head_top_px !== undefined && f.fig_h_px !== undefined);
        if (fr.length === 0) continue;
        const heads = fr.map((f) => f.head_top_px!);
        (per[c.view] ??= []).push((Math.max(...heads) - Math.min(...heads)) / median(fr.map((f) => f.fig_h_px!)));
      }
    }
    const views = Object.keys(per);
    const raw = Object.fromEntries(views.map((k) => [k, { h: median(per[k]!), cycles: per[k]!.length, side: SIDE_VIEWS.includes(k) }]));
    const sides = Object.values(raw).filter((r) => r.side);
    if (gone) checks.push(gone);
    else if (views.length === 0) checks.push(unchecked('feel-head-travel', bar, 'no head_top_px and fig_h_px over a full pose cycle'));
    else if (sides.length === 0) checks.push(unchecked('feel-head-travel', bar, 'no side view over a full pose cycle (the front and back views are printed, not held to the band)'));
    else {
      feel['feel-head-travel'] = raw;
      checks.push(done('feel-head-travel', sides.every((r) => r.h >= 0.06 - 0.0005 && r.h <= 0.1 + 0.0005), printed(raw), bar));
    }
  }

  // 8. facing against heading
  {
    const bar = 'INFO until the 8-facing sheets land: proposed <= 22.5 degrees';
    const hs = log.headings ?? [];
    const wrap = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
    checks.push(hs.length === 0 ? unchecked('feel-facing-8', bar, 'no headings in the feel log') : info('feel-facing-8', { worst_deg: Math.max(...hs.map((h) => wrap(h.heading_deg, h.facing_deg))), samples: hs.length }, bar));
  }
  return { checks, feel };
}
