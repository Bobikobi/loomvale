/**
 * The counter gate: does a change make the game do more work a frame than the build the baseline was taken on?
 *
 *   pnpm counter:gate [--dist game/dist] [--scenes town-noon,town-night] [--runs 1] [--baseline tools/counter-baseline.json] [--update]
 *
 * It records each scene on the build (tools/src/feel-record.ts, at any load) and compares the counters a frame did (feel-counters.ts: draw calls, texture binds,
 * framebuffers made, canvas uploads and their bytes, bytes allocated) with the committed baseline (`tools/counter-baseline.json`, one row of counters a scene).
 * A counter that rose by more than 5% fails, and so does a counter whose baseline is 0 and now is not (the framebuffers made after warm-up are a bar of 0). A counter that fell
 * passes and says so: `--update` writes what was measured as the new baseline, which is how a mend ratchets the bar down and how a scene is first added. A scene without a
 * baseline row fails, naming it.
 *
 * The counts do not depend on the machine's speed or its load, so this runs on a runner (the browser test group `counter-gate`, game/e2e/counter-gate.ts) and needs no quiet laptop.
 * Counts a frame are used, never totals over the leg, because a slower machine draws fewer frames in the same leg.
 *
 * Exit codes: 0 pass (or written), 1 a counter rose, 2 bad use, 3 a run failed or a baseline row is missing.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { median } from '../../game/e2e/frame-pace';
import type { FeelLog } from './clip-gate-feel';
import { countersOf, type Counters } from './feel-counters';
import { FeelRunError, recordFeel } from './feel-record';
import { SCENE_NAMES, parseScenes } from './feel-scenes';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BASELINE_FILE = join(ROOT, 'tools', 'counter-baseline.json');
/** A counter may rise by this much of its baseline before the gate fails. */
export const TOLERANCE = 0.05;
/** The scenes the gate walks by default: the town at noon (the route every gate has walked) and at night (the slowest place), each a minute of a runner's time. */
export const GATE_SCENES = ['town-noon', 'town-night'] as const;

/** The counters the gate holds, each per frame. `floor` is the smallest rise that counts (a count of whole things cannot rise by a fraction). */
export const GATE_KEYS = [
  { key: 'draws_p50', label: 'draw calls a frame, p50', floor: 1 },
  { key: 'draws_p90', label: 'draw calls a frame, p90', floor: 1 },
  { key: 'binds_p50', label: 'texture binds a frame, p50', floor: 1 },
  { key: 'binds_p90', label: 'texture binds a frame, p90', floor: 1 },
  { key: 'fbo_per_kframe', label: 'framebuffers made, per 1000 frames (bar 0 after warm-up)', floor: 0 },
  { key: 'uploads_per_kframe', label: 'canvas and texture uploads, per 1000 frames', floor: 0 },
  { key: 'upload_kb_per_frame', label: 'bytes uploaded a frame, kB (mean)', floor: 0 },
  { key: 'alloc_kb_p50', label: 'bytes allocated a frame, kB (p50)', floor: 0 },
  { key: 'alloc_kb_mean', label: 'bytes allocated a frame, kB (mean)', floor: 0 },
] as const;
export type GateKey = (typeof GATE_KEYS)[number]['key'];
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
  for (const { key } of GATE_KEYS) {
    const xs = rows.flatMap((r) => (typeof r[key] === 'number' ? [r[key]!] : []));
    if (xs.length > 0) out[key] = round(median([...xs].sort((a, b) => a - b)));
  }
  return out;
}

export interface Finding {
  scene: string;
  key: GateKey;
  label: string;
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
export function judge(baseline: Baseline | undefined, measured: Record<string, Row>, tolerance = TOLERANCE): Verdict {
  const findings: Finding[] = [];
  const lines: string[] = [];
  let missing = false;
  if (!baseline) return { code: 3, findings, lines: ['no baseline file: run `pnpm counter:gate --update` on the build you trust and commit tools/counter-baseline.json', 'FAIL (exit 3): no baseline'] };
  for (const [scene, row] of Object.entries(measured)) {
    const base = baseline.scenes[scene];
    if (!base) {
      lines.push(`${scene}: no baseline row (add it with --update)`);
      missing = true;
      continue;
    }
    for (const { key, label, floor } of GATE_KEYS) {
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
      const verdict: Finding['verdict'] = rose(was, now, floor, tolerance) ? 'rose' : now < was * (1 - tolerance) && was - now >= Math.max(floor, 1e-9) ? 'fell' : 'same';
      findings.push({ scene, key, label, base: was, now, change: was === 0 ? (now === 0 ? 0 : Infinity) : (now - was) / was, verdict });
    }
  }
  for (const f of findings) {
    const change = f.change === Infinity ? 'from 0' : `${f.change >= 0 ? '+' : ''}${(f.change * 100).toFixed(1)}%`;
    if (f.verdict === 'rose') lines.push(`FAIL ${f.scene}: ${f.label} rose ${f.base} -> ${f.now} (${change}, allowed +${tolerance * 100}%)`);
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
  runs: number;
  baseline: string;
  update: boolean;
}

export function parseArgs(argv: readonly string[]): Args | string {
  const a: Args = { dist: join(ROOT, 'game', 'dist'), scenes: [...GATE_SCENES], runs: 1, baseline: BASELINE_FILE, update: false };
  const usage = `usage: pnpm counter:gate [--dist DIR] [--scenes ${SCENE_NAMES.join(',')}] [--runs N] [--baseline FILE] [--update]`;
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const v = argv[i + 1];
    if (k === '--dist' && v) a.dist = resolve(argv[++i]!);
    else if (k === '--baseline' && v) a.baseline = resolve(argv[++i]!);
    else if (k === '--update') a.update = true;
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
  const measured: Record<string, Row> = {};
  for (const scene of a.scenes) {
    const rows: Row[] = [];
    for (let n = 1; n <= a.runs; n++) {
      try {
        const log = await recordFeel({ dist: a.dist, scene, anyLoad: true, label: `${scene} ${n}/${a.runs}` });
        const row = rowOf(log);
        console.log(`[${scene} ${n}/${a.runs}] ${JSON.stringify(row)}`);
        rows.push(row);
      } catch (err) {
        console.error(`[${scene} ${n}/${a.runs}] FAILED: ${(err as Error).message}`);
        if (!(err instanceof FeelRunError)) throw err;
        console.log('FAIL (exit 3): a run did not record, so there is no verdict');
        return 3;
      }
    }
    measured[scene] = medianRow(rows);
  }
  if (a.update) {
    const old = readBaseline(a.baseline);
    const next: Baseline = { note: `taken ${new Date().toISOString().slice(0, 10)} on build ${process.env.GIT_COMMIT ?? 'of the working tree'}, ${a.runs} run${a.runs === 1 ? '' : 's'} a scene, median`, scenes: { ...(old?.scenes ?? {}), ...measured } };
    writeFileSync(a.baseline, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`baseline written: ${a.baseline} (${Object.keys(measured).join(', ')})`);
    return 0;
  }
  const v = judge(readBaseline(a.baseline), measured);
  for (const l of v.lines) console.log(l);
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
