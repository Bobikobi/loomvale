/**
 * The 60 line and the 120 line: the absolute speed bars of the build, nightly, on this laptop's GPU (track public #1646; the owner, 21.12.2026: "60 is the minimum, but on a
 * strong computer I want it able to run 120").
 *
 *   [E2E_GPU=1] pnpm speed:lines [--dist game/dist] [--scenes a,b | all] [--runs 3] [--out DIR] [--any-load] [--pending] [--note TEXT]
 *
 * It records each scene of tools/src/feel-scenes.ts (feel-record.ts: the real-time recorder, the B6 clocks on, the GPU timer read) on ONE build and reads two clocks of the frame's work:
 *   main  the game step's own script, ms a frame (B6 `total`, the main thread)
 *   gpu   the GPU's own time a frame, from the timer query
 * and judges the median of the runs, a scene at a time:
 *   60 line   main p90 and GPU p90 both under 16.7 ms. RED when either is not: it fails the run (exit 1) and, with --pending, sends one line to the manager's pending channel.
 *   120 line  main p90 and GPU p90 both under 8.3 ms. A WARNING (never a failure) until it is met; the headroom (8.3 less the worse of the two, ms) is printed beside the 60 line.
 * The frame INTERVAL (what the screen got) is not a bar: on a screen that waits for its 60 Hz it sits at 16.7 whatever the work is. It is printed as the hitch check (the share of
 * frames over 33.3 ms, p99) beside the two work clocks, and the counters of the frame (draws, binds, uploads, bytes allocated) beside those.
 *
 * Milliseconds count only at a 1-minute load of 3 or less (PERFORMANCE.md section 3): the recorder waits for the load to fall and refuses after its limit (a scene is then NO VERDICT, exit 3).
 * `--any-load` records at any load: the counters are printed and the milliseconds are withheld (a verdict of WITHHELD, exit 3). A scene whose GPU timer gave nothing is NO VERDICT as well:
 * a 60 line judged on the main thread alone would pass a build that is slow on the GPU. Only a scene already RED on the main thread stays RED without a timer.
 *
 * Exit codes: 0 every scene on the 60 line (the 120 line may warn), 1 a scene RED on the 60 line, 2 bad use, 3 a scene has no verdict (load, no timer, a failed run).
 * The judging is pure (`figuresOf`, `rowOf`, `judge`, `tableOf`) and tested in tools/test/speed-lines.test.ts; the recording is feel-record's own.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FeelLog } from './clip-gate-feel';
import { counterText, countersOf, msProof, MS_PROOF_LOAD, MS_PROOF_RUNS, pct, powerSource, type Counters } from './feel-counters';
import { FeelRunError, LoadRefused, recordFeel } from './feel-record';
import { parseScenes, SCENE_NAMES, type Scene } from './feel-scenes';

/** The 60 line: a frame's work under this, ms (1000/60 as the docs write it). */
export const LINE_60_MS = 16.7;
/** The 120 line: a frame's work under this, ms (1000/120 as the docs write it). */
export const LINE_120_MS = 8.3;

/** One clock's three percentiles, ms. */
export interface Clock3 { p50: number; p90: number; p99: number }

/** What one recording came to. `gpu` is absent when the GPU timer gave no sample (no timer, or every sample was a disjoint one). */
export interface Figures {
  scene: string;
  load: number;
  frames: number;
  main: Clock3;
  gpu?: Clock3;
  /** the frame interval: p99 and the share of intervals over 33.3 ms, per cent (the hitch check, not a bar) */
  interval: { p50: number; p99: number; over_33ms_pct: number };
  counters?: Counters;
  /** what the night history keeps of a run (tools/src/night-rows.ts) */
  load_end?: number;
  power?: string;
  start_tile?: [number, number];
  worst_ms?: number;
  over50?: number;
}

const clock3 = (xs: readonly number[]): Clock3 => ({ p50: pct(xs, 0.5), p90: pct(xs, 0.9), p99: pct(xs, 0.99) });
const median = (xs: readonly number[]): number => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

/** The figures of a log made with the B6 clocks on. The frames whose step the clock did not close (0) are left out of `main`. */
export function figuresOf(scene: string, log: FeelLog): Figures {
  const dt: number[] = [];
  for (let i = 1; i < log.frames.length; i++) dt.push(log.frames[i]!.t_ms - log.frames[i - 1]!.t_ms);
  const main = (log.b6_ms?.total ?? []).filter((v) => v > 0);
  const gpu = (log.b6_ms?.gpu ?? []).filter((v) => Number.isFinite(v) && v >= 0);
  const counters = countersOf(log);
  return {
    scene,
    load: log.load_avg,
    frames: dt.length,
    main: clock3(main),
    ...(gpu.length > 0 ? { gpu: clock3(gpu) } : {}),
    interval: { p50: pct(dt, 0.5), p99: pct(dt, 0.99), over_33ms_pct: dt.length ? (100 * dt.filter((v) => v > 33.3).length) / dt.length : 0 },
    ...(counters ? { counters } : {}),
    ...(log.power ? { power: log.power } : {}),
    ...(dt.length ? { worst_ms: Math.max(...dt), over50: dt.filter((v) => v > 50).length } : {}),
  };
}

/** A scene's row: the median of its runs (each figure on its own), the highest load any run saw, and the counters of the run whose draws p50 is the median. */
export interface Row {
  scene: string;
  runs: number;
  load: number;
  main: Clock3;
  gpu?: Clock3;
  interval: Figures['interval'];
  counters?: Counters;
}

export function rowOf(scene: string, runs: readonly Figures[]): Row {
  const med3 = (pick: (f: Figures) => Clock3 | undefined): Clock3 | undefined => {
    const cs = runs.map(pick).filter((c): c is Clock3 => c !== undefined);
    return cs.length === runs.length && cs.length > 0 ? { p50: median(cs.map((c) => c.p50)), p90: median(cs.map((c) => c.p90)), p99: median(cs.map((c) => c.p99)) } : undefined;
  };
  const gpu = med3((f) => f.gpu);
  const withCounters = runs.filter((f) => f.counters).sort((a, b) => a.counters!.draws_p50 - b.counters!.draws_p50);
  const counters = withCounters.length ? withCounters[Math.floor((withCounters.length - 1) / 2)]!.counters : undefined;
  return {
    scene,
    runs: runs.length,
    load: Math.max(0, ...runs.map((f) => f.load)),
    main: med3((f) => f.main)!,
    ...(gpu ? { gpu } : {}),
    interval: {
      p50: median(runs.map((f) => f.interval.p50)),
      p99: median(runs.map((f) => f.interval.p99)),
      over_33ms_pct: median(runs.map((f) => f.interval.over_33ms_pct)),
    },
    ...(counters ? { counters } : {}),
  };
}

export type Line60 = 'PASS' | 'RED' | 'NO VERDICT';
export type Line120 = 'MET' | 'WARN' | 'NO VERDICT';

export interface Verdict {
  scene: string;
  line60: Line60;
  line120: Line120;
  /** 8.3 less the worse of the two p90s, ms: positive is room to spare under the 120 line, negative is the ms still to find. Undefined without a verdict. */
  headroom_ms?: number;
  /** why a verdict is missing or red, in plain words */
  reason?: string;
}

/** The judgment of one row. `anyLoad` says milliseconds recorded above the proof load are withheld, not judged. */
export function judge(row: Row): Verdict {
  const v = (line60: Line60, line120: Line120, extra: Partial<Verdict> = {}): Verdict => ({ scene: row.scene, line60, line120, ...extra });
  if (!msProof(row.load)) return v('NO VERDICT', 'NO VERDICT', { reason: `milliseconds withheld: the 1-minute load was ${row.load.toFixed(2)}, over ${MS_PROOF_LOAD}` });
  if (!Number.isFinite(row.main.p90)) return v('NO VERDICT', 'NO VERDICT', { reason: 'the main thread clock gave no frame (the game step was never closed)' });
  if (!row.gpu) {
    // a build already slow on the main thread is red without the timer; nothing else can be said without it
    if (row.main.p90 >= LINE_60_MS) return v('RED', 'WARN', { reason: `main p90 ${row.main.p90.toFixed(1)} ms is not under ${LINE_60_MS} (the GPU timer gave nothing)` });
    return v('NO VERDICT', 'NO VERDICT', { reason: 'the GPU timer gave no sample (is E2E_GPU=1 set and the GPU the real one?): a 60 line on the main thread alone would pass a build that is slow on the GPU' });
  }
  const worst = Math.max(row.main.p90, row.gpu.p90);
  const headroom_ms = LINE_120_MS - worst;
  const line120: Line120 = worst < LINE_120_MS ? 'MET' : 'WARN';
  if (worst >= LINE_60_MS) {
    const which = row.main.p90 >= LINE_60_MS ? `main p90 ${row.main.p90.toFixed(1)} ms` : `GPU p90 ${row.gpu.p90.toFixed(1)} ms`;
    return v('RED', line120, { headroom_ms, reason: `${which} is not under ${LINE_60_MS}` });
  }
  return v('PASS', line120, { headroom_ms });
}

const f1 = (n: number): string => (Number.isFinite(n) ? n.toFixed(1) : 'n/a');
const signed = (n: number): string => `${n >= 0 ? '+' : ''}${n.toFixed(1)}`;

/** The nightly table: one row a scene, with the 60 line, the 120 headroom and the counters beneath. */
export function tableOf(rows: readonly Row[], verdicts: readonly Verdict[]): string[] {
  const out = [
    `| scene | runs | load | main p50/p90/p99 ms | GPU p50/p90/p99 ms | 60 line (<${LINE_60_MS}) | 120 line (<${LINE_120_MS}), headroom ms | interval p99 ms, over 33.3 ms % |`,
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    const v = verdicts.find((x) => x.scene === r.scene)!;
    const ms = msProof(r.load);
    const c3 = (c: Clock3 | undefined): string => (!ms ? 'withheld' : c ? `${f1(c.p50)} / ${f1(c.p90)} / ${f1(c.p99)}` : 'no timer');
    out.push(`| ${r.scene} | ${r.runs} | ${r.load.toFixed(2)} | ${c3(r.main)} | ${c3(r.gpu)} | ${v.line60} | ${v.line120}${v.headroom_ms === undefined ? '' : `, ${signed(v.headroom_ms)}`} | ${ms ? `${f1(r.interval.p99)}, ${f1(r.interval.over_33ms_pct)}` : 'withheld'} |`);
  }
  out.push('');
  for (const r of rows) out.push(`- ${r.scene}: ${r.counters ? counterText(r.counters) : 'no counters in the log'}`);
  for (const v of verdicts) if (v.reason) out.push(`- ${v.scene}: ${v.line60 === 'RED' ? 'RED' : 'no verdict'}: ${v.reason}`);
  return out;
}

/** The run's exit code. */
export function exitOf(verdicts: readonly Verdict[]): 0 | 1 | 3 {
  if (verdicts.some((v) => v.line60 === 'RED')) return 1;
  return verdicts.some((v) => v.line60 === 'NO VERDICT') ? 3 : 0;
}

/** The one line for the manager when a scene is red, or undefined. Names the scene, the number and the build. */
export function pendingLine(verdicts: readonly Verdict[], rows: readonly Row[], note: string, when: string): string | undefined {
  const red = verdicts.filter((v) => v.line60 === 'RED');
  if (red.length === 0) return undefined;
  const parts = red.map((v) => {
    const r = rows.find((x) => x.scene === v.scene)!;
    return `${v.scene} (main p90 ${f1(r.main.p90)}, GPU p90 ${r.gpu ? f1(r.gpu.p90) : 'n/a'} ms)`;
  });
  return `${when} speed-lines: the 60 line is RED on ${parts.join('; ')}${note ? ` [${note}]` : ''}`;
}

/** The pending channel: a command that takes one line, named by `SPEED_PENDING_CMD` (the night job sets it; nothing here knows where it lives). Unset: undefined. */
export const pendingCommand = (): string | undefined => process.env.SPEED_PENDING_CMD || undefined;

/** Sends one line to the pending channel; a channel that is not there is said, never fatal (the run's own exit code still tells). */
export function sendPending(line: string, cmd = pendingCommand()): boolean {
  if (!cmd) {
    console.error('SPEED_PENDING_CMD is not set: the RED line is printed above and not sent');
    return false;
  }
  try {
    execFileSync(cmd, [line], { stdio: 'ignore' });
    return true;
  } catch (err) {
    console.error(`the pending channel ${cmd} did not take the line: ${(err as Error).message}`);
    return false;
  }
}

export interface Args {
  dist: string;
  scenes: readonly Scene[];
  runs: number;
  out?: string;
  anyLoad: boolean;
  /** send a RED line to the manager's pending channel (`pendingCommand`) */
  pending: boolean;
  note: string;
}

const USAGE = 'usage: pnpm speed:lines [--dist game/dist] [--scenes a,b | all] [--runs 3] [--out DIR] [--any-load] [--pending] [--note TEXT]';

export function parseArgs(argv: readonly string[]): Args | string {
  const a: Args = { dist: resolve('game/dist'), scenes: [], runs: MS_PROOF_RUNS, anyLoad: false, pending: false, note: '' };
  let scenesArg = 'all';
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const v = argv[i + 1];
    if (k === '--any-load') a.anyLoad = true;
    else if (k === '--dist' && v) a.dist = resolve(argv[++i]!);
    else if (k === '--scenes' && v) scenesArg = argv[++i]!;
    else if (k === '--runs' && v && Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 9) a.runs = Number(argv[++i]);
    else if (k === '--out' && v) a.out = resolve(argv[++i]!);
    else if (k === '--pending') a.pending = true;
    else if (k === '--note' && v) a.note = argv[++i]!;
    else return `bad use: ${k}${v ? ` ${v}` : ''}\n${USAGE}`;
  }
  const scenes = parseScenes(scenesArg === 'all' ? SCENE_NAMES.join(',') : scenesArg);
  if (typeof scenes === 'string') return `bad use: --scenes: ${scenes}\n${USAGE}`;
  a.scenes = scenes;
  if (!existsSync(join(a.dist, 'index.html'))) return `bad use: no index.html in the build ${a.dist}`;
  return a;
}

export async function main(argv: readonly string[]): Promise<number> {
  const a = parseArgs(argv);
  if (typeof a === 'string') {
    console.error(a);
    return 2;
  }
  // a software renderer is no measure (the night queue sets this too)
  process.env.E2E_GPU ??= '1';
  if (a.runs < MS_PROOF_RUNS) console.log('WARNING: fewer than 3 runs a scene: a millisecond figure counts on three');
  console.log(`power: ${powerSource()}; scenes: ${a.scenes.map((s) => s.name).join(', ')}; ${a.anyLoad ? 'any load (milliseconds withheld above load 3)' : 'waits for a 1-minute load of 3 or less'}`);
  const rows: Row[] = [];
  const verdicts: Verdict[] = [];
  const each: Figures[] = [];
  for (const scene of a.scenes) {
    const runs: Figures[] = [];
    let failed: string | undefined;
    for (let n = 1; n <= a.runs && !failed; n++) {
      try {
        const log = await recordFeel({ dist: a.dist, scene: scene.name, b6: true, ...(a.anyLoad ? { anyLoad: true } : {}), label: `${scene.name} ${n}/${a.runs}` });
        const start = (log as { meta?: { start_tile?: [number, number] } }).meta?.start_tile;
        const figures: Figures = { ...figuresOf(scene.name, log), load_end: Number(loadavg()[0]!.toFixed(2)), ...(start ? { start_tile: start } : {}) };
        runs.push(figures);
        each.push(figures);
      } catch (err) {
        if (!(err instanceof FeelRunError)) throw err;
        failed = err instanceof LoadRefused ? `the laptop was not quiet: ${err.message}` : err.message;
        console.error(`[${scene.name} ${n}/${a.runs}] FAILED: ${failed}`);
      }
    }
    if (failed || runs.length === 0) {
      verdicts.push({ scene: scene.name, line60: 'NO VERDICT', line120: 'NO VERDICT', reason: failed ?? 'no run' });
      continue;
    }
    const row = rowOf(scene.name, runs);
    rows.push(row);
    verdicts.push(judge(row));
  }
  const lines = tableOf(rows, verdicts);
  for (const l of lines) console.log(l);
  const code = exitOf(verdicts);
  console.log(code === 0 ? 'PASS: every scene is on the 60 line' : code === 1 ? 'FAIL: a scene is RED on the 60 line' : 'NO VERDICT: a scene could not be judged (see above)');
  const stamp = new Date().toISOString();
  if (a.out) {
    mkdirSync(a.out, { recursive: true });
    writeFileSync(join(a.out, 'speed-lines.md'), `${lines.join('\n')}\n`);
    writeFileSync(join(a.out, 'speed-lines.json'), `${JSON.stringify({ stamp, note: a.note, dist: a.dist, rows, runs: each, verdicts, code }, null, 2)}\n`);
  }
  const pending = a.pending ? pendingLine(verdicts, rows, a.note, stamp) : undefined;
  if (pending) sendPending(pending);
  return code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(`FAIL (exit 3): ${err instanceof Error ? err.message : String(err)}`);
      process.exit(3);
    },
  );
}
