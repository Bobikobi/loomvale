/**
 * The counter gate: does a change make the game do more work a frame than the build the baseline was taken on?
 *
 *   pnpm counter:gate [--dist game/dist] [--scenes town-noon,town-night] [--frames 90] [--runs 1] [--baseline tools/counter-baseline.json] [--update] [--json FILE]
 *
 * It loads the painted page afresh for every scene (tools/src/counter-record.ts): she is set down at the scene's place, the hour is set, and a fixed number of frames is
 * recorded under the stepped clock (tools/src/stepped-clock.ts: a frame is a step of 1000/60 ms of game time, the layers that move on their own are held, `Math.random` is seeded), so the counts
 * of a frame are those of the same moment of game time on every run and do not depend on how fast the machine draws. It compares the counters a frame did (feel-counters.ts: draw calls,
 * texture binds, framebuffers made) with the committed baseline (`tools/counter-baseline.json`, one row of counters a scene).
 * A counter that rose by more than its tolerance (10%, 12% for the noisy ones) fails, and so does a counter whose baseline is 0 and now is not (the framebuffers made after warm-up are a bar of 0). A counter that fell
 * passes and says so: `--update` writes what was measured as the new baseline, which is how a mend ratchets the bar down and how a scene is first added. A scene without a
 * baseline row fails, naming it, and prints the rows to commit.
 * The bytes allocated a frame depend on how fast the frames come (the browser's collector runs on time), so they are printed as INFO against the baseline and never fail.
 *
 * It runs nightly on this laptop's GPU, through the night queue, and never as a CI job (DECISIONS 2026-12-19: in CI's software GL the same build's counters spread 4-9% and a baseline
 * never held; on the GPU they held within 1% over about 80 loads). The baseline is taken on the GPU (`--update`, E2E_GPU=1 is set here unless it is already set) and nowhere else.
 * A scene the baseline has no row for fails (exit 3) saying the baseline is older than the scene, never a quiet pass. A breach is for the manager, not for a red check.
 * Retry as a CI job when: the one-batch step has brought the draws to 200-300 a frame, where a 10% band means something.
 *
 * Exit codes: 0 pass (or written), 1 a counter rose, 2 bad use, 3 a run failed or a baseline row is missing.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { median } from '../../game/e2e/frame-pace';
import type { FeelLog } from './clip-gate-feel';
import { countersOf, type Counters } from './feel-counters';
import { MIN_FRAMES, recordCounters } from './counter-record';
import { FeelRunError } from './feel-record';
import { SCENE_NAMES, parseScenes } from './feel-scenes';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BASELINE_FILE = join(ROOT, 'tools', 'counter-baseline.json');
/**
 * How much a counter may rise over its baseline before the gate fails, unless the counter names its own. Three runs of one build in software GL (22.12, a loaded laptop, 60 and 90 frames,
 * town-noon) differed by 4% on the medians (draw calls, binds) and 6-7% on the p90s and the uploads: the same page draws a slightly different crowd and clouds each run, and until the
 * render is deterministic (B5) a bar of 5% would fail an unchanged build. A layer or a pass that is worth a bar adds 10% to 100% (hundreds of draw calls), so 10-12% still holds it.
 */
export const TOLERANCE = 0.1;
/** The p90s and the upload counts are the noisiest (a run's few slowest frames, the pictures that stream in): a little more room. */
export const TOLERANCE_NOISY = 0.12;
/** The scenes the gate records by default: the town at noon (the route every gate has walked) and at night, the camp at night (the slowest place) and the town in rain. */
export const GATE_SCENES = ['town-noon', 'town-night', 'camp-night', 'town-rain'] as const;
/** Frames recorded a scene, after the recorder's own warm-up frames (WARM_FRAMES in feel-record.ts): enough for a p90, few enough for a runner at a frame a second. */
export const GATE_FRAMES = 90;

/**
 * The smallest rise of the framebuffers made that counts, per 1000 frames. They come a few at a time and not the same number in every run: three runs of one build read 76, 174 and 185 at town-night, and
 * camp-night reads 0 or 11 (about 15 runs a scene on the laptop's GPU, 22.12): 10% of a baseline is one framebuffer, less than chance gives. What the row is for is a framebuffer made again
 * and again: one every tenth frame is 100, one a frame 1000. The floor holds for medians of three runs (130 to 174 there), as the night (tools/nightly-speed.sh) and the baseline take
 * them: a single run can read low by more than the floor, so never `--update` with fewer than `--runs 3`.
 */
export const FBO_FLOOR = 60;

/** The counters the gate holds, each per frame. `floor` is the smallest rise that counts (a count of whole things cannot rise by a fraction). */
export const GATE_KEYS = [
  { key: 'draws_p50', label: 'draw calls a frame, p50', floor: 1 },
  { key: 'draws_p90', label: 'draw calls a frame, p90', floor: 1, tol: TOLERANCE_NOISY },
  { key: 'binds_p50', label: 'texture binds a frame, p50', floor: 1 },
  { key: 'binds_p90', label: 'texture binds a frame, p90', floor: 1, tol: TOLERANCE_NOISY },
  { key: 'fbo_per_kframe', label: 'framebuffers made, per 1000 frames', floor: FBO_FLOOR },
] as const;
/**
 * Counters printed against the baseline and never gated: they move with the frame rate. The allocations because the collector runs on time, not on frames; the uploads because the page
 * uploads what changed since the last frame, so a frame a second carries a second's change (town-noon, same build, 22.12: 33 000 uploads and 6.7 MB per 1000 frames in software GL at
 * about a frame a second, 9 600 and 2.3 MB on the laptop's GPU at 60). Draw calls and binds held within 7% between the two.
 */
export const INFO_KEYS = [
  { key: 'uploads_per_kframe', label: 'canvas and texture uploads, per 1000 frames' },
  { key: 'upload_kb_per_frame', label: 'bytes uploaded a frame, kB (mean)' },
  { key: 'alloc_kb_p50', label: 'bytes allocated a frame, kB (p50)' },
  { key: 'alloc_kb_mean', label: 'bytes allocated a frame, kB (mean)' },
] as const;
export type GateKey = (typeof GATE_KEYS)[number]['key'] | (typeof INFO_KEYS)[number]['key'];
/** One scene's row: a number for each counter the recording carried. */
export type Row = Partial<Record<GateKey, number>>;

export interface Baseline {
  /** a note: the build and the day the numbers were taken */
  note: string;
  scenes: Record<string, Row>;
}

const round = (v: number): number => Number(v.toFixed(2));

/** The gate's row of one recording: the counters a frame did. A counter the log does not carry is left out. */
export function rowOf(log: FeelLog): Row {
  const c: Counters | undefined = countersOf(log);
  const frames = log.frames.length;
  if (!c || frames === 0) return {};
  const row: Row = { draws_p50: c.draws_p50, draws_p90: c.draws_p90 };
  if (c.binds_p50 !== undefined) row.binds_p50 = c.binds_p50;
  if (c.binds_p90 !== undefined) row.binds_p90 = c.binds_p90;
  if (c.fbo_made !== undefined) row.fbo_per_kframe = round((c.fbo_made * 1000) / frames);
  if (c.uploads !== undefined) row.uploads_per_kframe = round((c.uploads * 1000) / frames);
  if (c.upload_mb !== undefined) row.upload_kb_per_frame = round((c.upload_mb * 1024) / frames);
  if (c.alloc_kb_p50 !== undefined) row.alloc_kb_p50 = round(c.alloc_kb_p50);
  if (c.alloc_mb !== undefined) row.alloc_kb_mean = round((c.alloc_mb * 1024) / frames);
  return row;
}

/** The median of each counter over several recordings of one scene (one run is its own median). */
export function medianRow(rows: readonly Row[]): Row {
  const out: Row = {};
  for (const { key } of [...GATE_KEYS, ...INFO_KEYS]) {
    const xs = rows.flatMap((r) => (typeof r[key] === 'number' ? [r[key]!] : []));
    if (xs.length > 0) out[key] = round(median([...xs].sort((a, b) => a - b)));
  }
  return out;
}

/** What `--json` writes: each scene's median, and under `each` every run it was taken from (the night's history keeps one row a run). */
export function gateFile(frames: number, runs: number, each: Readonly<Record<string, readonly Row[]>>) {
  return { frames, runs, scenes: Object.fromEntries(Object.entries(each).map(([scene, rows]) => [scene, medianRow(rows)])), each };
}

export interface Finding {
  scene: string;
  key: GateKey;
  label: string;
  /** the rise this counter is allowed */
  tol: number;
  base: number;
  now: number;
  /** relative change, 0.07 is +7%; Infinity for a rise from 0 */
  change: number;
  verdict: 'rose' | 'fell' | 'same' | 'new';
}

export interface Verdict {
  code: 0 | 1 | 3;
  findings: Finding[];
  lines: string[];
}

/** Whether `now` rose over `base` by more than the tolerance (and by at least the counter's floor). A baseline of 0 allows nothing. */
export function rose(base: number, now: number, floor: number, tolerance = TOLERANCE): boolean {
  return now > base * (1 + tolerance) + 1e-9 && now - base >= floor && now > base;
}

/** The gate's verdict: each measured scene against its baseline row. A scene or a counter with no baseline fails (exit 3) naming it, so a new counter is never skipped silently. */
export function judge(baseline: Baseline | undefined, measured: Record<string, Row>, tolerance?: number): Verdict {
  const findings: Finding[] = [];
  const lines: string[] = [];
  let missing = false;
  if (!baseline) return { code: 3, findings, lines: ['no baseline file: run `pnpm counter:gate --update` on the build you trust and commit tools/counter-baseline.json', 'FAIL (exit 3): no baseline'] };
  for (const [scene, row] of Object.entries(measured)) {
    const base = baseline.scenes[scene];
    if (!base) {
      lines.push(`${scene}: no baseline row: the baseline is older than this scene (add it with --update on the GPU)`);
      missing = true;
      continue;
    }
    for (const k of GATE_KEYS) {
      const { key, label, floor } = k;
      const tol = tolerance ?? ('tol' in k ? k.tol : TOLERANCE);
      const now = row[key];
      const was = base[key];
      if (now === undefined && was === undefined) continue;
      if (now === undefined) {
        lines.push(`${scene}: ${label} is in the baseline (${was}) and the recording did not carry it`);
        missing = true;
        continue;
      }
      if (was === undefined) {
        lines.push(`${scene}: ${label} measured ${now} but the baseline has no value for it (add it with --update)`);
        missing = true;
        continue;
      }
      const verdict: Finding['verdict'] = rose(was, now, floor, tol) ? 'rose' : now < was * (1 - tol) && was - now >= Math.max(floor, 1e-9) ? 'fell' : 'same';
      findings.push({ scene, key, label, tol, base: was, now, change: was === 0 ? (now === 0 ? 0 : Infinity) : (now - was) / was, verdict });
    }
  }
  for (const [scene, row] of Object.entries(measured)) {
    const base = baseline.scenes[scene];
    if (!base) continue;
    for (const { key, label } of INFO_KEYS) {
      if (typeof row[key] !== 'number') continue;
      const was = base[key];
      lines.push(was === undefined || was === 0 ? `INFO ${scene}: ${label} ${row[key]} (not gated)` : `INFO ${scene}: ${label} ${was} -> ${row[key]} (${row[key]! >= was ? '+' : ''}${(((row[key]! - was) / was) * 100).toFixed(1)}%, not gated)`);
    }
  }
  for (const f of findings) {
    const change = f.change === Infinity ? 'from 0' : `${f.change >= 0 ? '+' : ''}${(f.change * 100).toFixed(1)}%`;
    if (f.verdict === 'rose') lines.push(`FAIL ${f.scene}: ${f.label} rose ${f.base} -> ${f.now} (${change}, allowed +${Math.round(f.tol * 100)}%)`);
    else if (f.verdict === 'fell') lines.push(`INFO ${f.scene}: ${f.label} fell ${f.base} -> ${f.now} (${change}): lower the baseline with --update to hold the gain`);
    else lines.push(`ok   ${f.scene}: ${f.label} ${f.base} -> ${f.now}`);
  }
  const failed = findings.some((f) => f.verdict === 'rose');
  lines.push(failed ? 'FAIL: the change makes the game do more work a frame than the baseline' : missing ? 'FAIL (exit 3): the baseline and the recording do not cover the same counters' : 'PASS');
  return { code: failed ? 1 : missing ? 3 : 0, findings, lines };
}

export function readBaseline(file = BASELINE_FILE): Baseline | undefined {
  if (!existsSync(file)) return undefined;
  return JSON.parse(readFileSync(file, 'utf8')) as Baseline;
}

interface Args {
  dist: string;
  scenes: string[];
  frames: number;
  /** warm-up steps a scene, after it is set up (default WARM_STEPS): to see how long a count takes to settle */
  warm?: number;
  viewport?: { width: number; height: number; mobile: boolean };
  runs: number;
  baseline: string;
  update: boolean;
  /** where to write the measured rows */
  json?: string;
}

export function parseArgs(argv: readonly string[]): Args | string {
  const a: Args = { dist: join(ROOT, 'game', 'dist'), scenes: [...GATE_SCENES], frames: GATE_FRAMES, runs: 1, baseline: BASELINE_FILE, update: false };
  const usage = `usage: pnpm counter:gate [--dist DIR] [--scenes ${SCENE_NAMES.join(',')}] [--frames N] [--warm N] [--viewport WxH] [--runs N] [--baseline FILE] [--update] [--json FILE]`;
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const v = argv[i + 1];
    if (k === '--dist' && v) a.dist = resolve(argv[++i]!);
    else if (k === '--baseline' && v) a.baseline = resolve(argv[++i]!);
    else if (k === '--update') a.update = true;
    else if (k === '--warm' && v && Number.isInteger(Number(v)) && Number(v) >= 0) a.warm = Number(argv[++i]);
    else if (k === '--viewport' && v && /^\d{3,4}x\d{3,4}$/.test(v)) {
      const [width, height] = argv[++i]!.split('x').map(Number) as [number, number];
      a.viewport = { width, height, mobile: false };
    } else if (k === '--json' && v) a.json = resolve(argv[++i]!);
    else if (k === '--frames' && v && Number.isInteger(Number(v)) && Number(v) >= MIN_FRAMES) a.frames = Number(argv[++i]);
    else if (k === '--runs' && v && Number.isInteger(Number(v)) && Number(v) >= 1) a.runs = Number(argv[++i]);
    else if (k === '--scenes' && v) {
      const scenes = parseScenes(argv[++i]!);
      if (typeof scenes === 'string') return `bad use: --scenes: ${scenes}\n${usage}`;
      a.scenes = scenes.map((s) => s.name);
    } else return `bad use: ${k}${v ? ` ${v}` : ''}\n${usage}`;
  }
  if (!existsSync(join(a.dist, 'index.html'))) return `bad use: no index.html in the build ${a.dist}`;
  return a;
}

export async function main(argv: readonly string[]): Promise<number> {
  const a = parseArgs(argv);
  if (typeof a === 'string') {
    console.error(a);
    return 2;
  }
  // the nightly run is on the laptop's real GPU; a run that wants the software renderer sets E2E_GPU=0
  process.env.E2E_GPU ??= '1';
  const runs: Record<string, Row[]> = Object.fromEntries(a.scenes.map((sc) => [sc, [] as Row[]]));
  for (let n = 1; n <= a.runs; n++) {
    // a fresh page a scene (counter-record.ts)
    try {
      const logs = await recordCounters({ dist: a.dist, scenes: a.scenes, frames: a.frames, ...(a.warm !== undefined ? { warmSteps: a.warm } : {}), ...(a.viewport ? { viewport: a.viewport } : {}), label: `run ${n}/${a.runs}` });
      for (const scene of a.scenes) {
        const row = rowOf(logs[scene]!);
        console.log(`[${scene} ${n}/${a.runs}] ${JSON.stringify(row)}`);
        runs[scene]!.push(row);
      }
    } catch (err) {
      console.error(`[run ${n}/${a.runs}] FAILED: ${(err as Error).message}`);
      if (!(err instanceof FeelRunError)) throw err;
      console.log('FAIL (exit 3): a run did not record, so there is no verdict');
      return 3;
    }
  }
  const measured: Record<string, Row> = Object.fromEntries(a.scenes.map((sc) => [sc, medianRow(runs[sc]!)]));
  if (a.json) writeFileSync(a.json, `${JSON.stringify(gateFile(a.frames, a.runs, runs), null, 2)}\n`);
  if (a.update) {
    const old = readBaseline(a.baseline);
    const next: Baseline = { note: `taken ${new Date().toISOString().slice(0, 10)} on build ${process.env.GIT_COMMIT ?? 'of the working tree'}, ${a.runs} run${a.runs === 1 ? '' : 's'} a scene, median`, scenes: { ...(old?.scenes ?? {}), ...measured } };
    writeFileSync(a.baseline, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`baseline written: ${a.baseline} (${Object.keys(measured).join(', ')})`);
    return 0;
  }
  const v = judge(readBaseline(a.baseline), measured);
  for (const l of v.lines) console.log(l);
  if (v.code === 3) console.log(`\nthe rows measured, to commit into tools/counter-baseline.json (take them from a run on the laptop's GPU: E2E_GPU=1 pnpm counter:gate --update):\n${JSON.stringify(measured, null, 2)}`);
  return v.code;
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
