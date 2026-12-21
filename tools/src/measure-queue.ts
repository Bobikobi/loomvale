/**
 * The night queue of the frame-time gate: a lane queues a base and a head build by day, the laptop measures them in the quiet hours, and the
 * verdict waits in a result file. A timing taken by day is void (the laptop runs the game at about 20 frames a second whatever the load is, 2026-12-16).
 *
 *   pnpm measure:queue add --base <dist> --head <dist> [--scenes a,b] [--runs 3] --note "<pull request or lane>"
 *   pnpm measure:queue run
 *   pnpm measure:queue list
 *
 * `add` copies both built folders into the job's own folder under the queue's root (`MEASURE_QUEUE_DIR`, default /mnt/data/measure-queue): a lane
 * rebuilds or deletes its folder by day and the job must measure what was queued. The queue's total size is capped (`MEASURE_QUEUE_CAP_MB`, default
 * 2048); a job that would pass it is refused. It prints the job's id and the file its result will be in.
 *
 * `run` takes the queued jobs oldest first, one at a time, and records base, head, base, head ... (frame-gate's order) through feel-record's own load
 * gate (the 1-minute load at or under 3, waited for up to its limit). It refuses to start while the battery discharges (/sys/class/power_supply)
 * and checks again before every recording. A recording is thrown away and made once more when
 *   - a frame took over 1000 ms (the laptop stopped the browser while the owner's other work needed the CPU: a stopped browser reads as one giant frame), or
 *   - the leg's frames span over a fifth more than the leg's length (`leg_ms` of the log), or the whole run's wall time is over a fifth more than the
 *     median of this job's runs so far (the browser was held somewhere in the setup).
 * A second bad recording of the same slot is an error and the job ends with "NO VERDICT". A job whose runs could not start at all (battery, load) stays queued.
 * Each finished job gets `result.txt` (one verdict line, then the frame-gate's lines) and `result.json` (every run's numbers), and its copied folders are deleted.
 * A summary line closes the run. Exit codes: 0 all queued jobs measured (or none queued), 1 a measured job failed its gate, 2 bad use, 3 a job stayed queued or has no verdict.
 *
 * The timer that calls `run` is outside the repo; it runs `pnpm measure:queue run` in a checkout of develop, through the machine's own job runner (E2E_GPU is set to 1 by the queue: a software renderer is no measure).
 *
 * `list` prints what waits, what ran and each job's verdict line.
 */
import { cpSync, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { loadavg, uptime } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { median } from '../../game/e2e/frame-pace';
import type { FeelLog } from './clip-gate-feel';
import { MS_PROOF_LOAD } from './feel-counters';
import { FeelRunError, LOAD_WAIT_MS, LoadRefused, recordFeel } from './feel-record';
import { SCENE_NAMES } from './feel-scenes';
import { judge, statsOf, type Outcome, type Route } from './frame-gate';

export const DEFAULT_ROOT = '/mnt/data/measure-queue';
export const DEFAULT_CAP_MB = 2048;
export const DEFAULT_SCENES = ['town-noon'];
/** The scenes the recorder knows (tools/src/feel-scenes.ts). */
export const KNOWN_SCENES: readonly string[] = SCENE_NAMES;
/** A frame this long is the browser stopped, not the game slow, ms. */
export const STOPPED_FRAME_MS = 1000;
/** A recording whose leg or wall time runs over its expected length by more than this share is thrown away. */
export const OVER_SHARE = 0.2;
/** A recording of one slot is tried this many times. */
export const TRIES = 2;
/** The last-resort wall time of a run before any other run of the job set a reference, ms. */
export const FIRST_RUN_WALL_MS = 8 * 60_000;
/** A job that ends with no verdict (a stalled browser, a crash) is tried this many nights before it is closed as NO VERDICT; its builds stay until then. */
export const MAX_NIGHTS = 3;
/** The most runs a side a job may ask for (a typo of 300 would hold the night for ten hours). */
export const MAX_RUNS = 9;

export type Recorded = FeelLog & { meta: Record<string, unknown> };
export interface RecordRequest {
  dist: string;
  scene: string;
  label: string;
}
/** What the queue's own recorder is asked for a request: the scene rides along (a woods job that recorded the town would report the town under the woods' name), the load wait is the queue's own. */
export function recordOptionsOf(r: RecordRequest): Parameters<typeof recordFeel>[0] {
  return { dist: r.dist, label: r.label, scene: r.scene, loadWaitMs: 0 };
}

export interface Deps {
  record: (r: RecordRequest) => Promise<Recorded>;
  /** the 1-minute load average */
  load: () => number;
  /** the 1-minute load a run may start at: a millisecond figure counts only under it (feel-counters.ts) */
  maxLoad: number;
  onBattery: () => boolean;
  now: () => Date;
  log: (line: string) => void;
  sleep: (ms: number) => Promise<void>;
  /** how long a run waits for the load to fall before it leaves the job queued, ms */
  loadWaitMs: number;
}

export interface Job {
  id: string;
  note: string;
  scenes: string[];
  runs: number;
  status: 'queued' | 'done';
  added: string;
  base_from: string;
  head_from: string;
  finished?: string;
  /** the one verdict line of a done job */
  verdict?: string;
  /** why the last attempt left the job queued */
  last_try?: string;
  /** the nights that ended with no verdict so far */
  nights?: number;
}

/** True while a battery of `dir` (default the kernel's power supplies) reports Discharging, as the machine's job runner reads it. */
export function discharging(dir = '/sys/class/power_supply'): boolean {
  if (!existsSync(dir)) return false;
  for (const d of readdirSync(dir)) {
    if (!d.startsWith('BAT')) continue;
    try {
      if (readFileSync(join(dir, d, 'status'), 'utf8').trim() === 'Discharging') return true;
    } catch {
      /* unreadable: not a discharging battery we can see */
    }
  }
  return false;
}

export function sizeOf(path: string): number {
  const s = statSync(path);
  if (!s.isDirectory()) return s.size;
  return readdirSync(path).reduce((n, f) => n + sizeOf(join(path, f)), 0);
}

const jobsDir = (root: string): string => join(root, 'jobs');
const jobDir = (root: string, id: string): string => join(jobsDir(root), id);

export function readJobs(root: string): Job[] {
  if (!existsSync(jobsDir(root))) return [];
  return readdirSync(jobsDir(root))
    .filter((id) => existsSync(join(jobDir(root, id), 'job.json')))
    .sort()
    .map((id) => JSON.parse(readFileSync(join(jobDir(root, id), 'job.json'), 'utf8')) as Job);
}
/** Written whole or not at all: a `list` or a `run` never reads half a file. */
const writeJob = (root: string, job: Job): void => {
  const file = join(jobDir(root, job.id), 'job.json');
  writeFileSync(`${file}.tmp`, JSON.stringify(job, null, 2) + '\n');
  renameSync(`${file}.tmp`, file);
};

/** Bytes the queue holds now: every folder under `jobs/`, a half-copied one of an interrupted `add` included (a finished job keeps only its small result files). */
export function queueBytes(root: string): number {
  if (!existsSync(jobsDir(root))) return 0;
  return readdirSync(jobsDir(root)).reduce((n, id) => n + sizeOf(jobDir(root, id)), 0);
}

export interface AddArgs {
  base: string;
  head: string;
  scenes: string[];
  runs: number;
  note: string;
}

/** Queue a job: the copies, the job file. Throws a plain message when the use is bad or the cap would be passed. */
export function add(root: string, a: AddArgs, capMb: number, now: Date): Job {
  for (const [side, dir] of [['base', a.base], ['head', a.head]] as const) if (!existsSync(join(dir, 'index.html'))) throw new Error(`no index.html in the ${side} build ${dir}`);
  for (const s of a.scenes) if (!KNOWN_SCENES.includes(s)) throw new Error(`unknown scene "${s}" (known: ${KNOWN_SCENES.join(', ')})`);
  if (!a.note.trim()) throw new Error('--note is needed: the pull request or the lane the job is for');
  if ([...a.note].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) || a.note.length > 200) throw new Error('--note is one line of at most 200 characters');
  if (!Number.isInteger(a.runs) || a.runs < 1 || a.runs > MAX_RUNS) throw new Error(`--runs is 1 to ${MAX_RUNS}`);
  const need = sizeOf(a.base) + sizeOf(a.head);
  const held = queueBytes(root);
  if (held + need > capMb * 1024 * 1024) throw new Error(`the queue would hold ${((held + need) / 1048576).toFixed(0)} MB, over its cap of ${capMb} MB (it holds ${(held / 1048576).toFixed(0)} MB now): wait for the night's run or list what waits`);
  mkdirSync(jobsDir(root), { recursive: true });
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
  // the folder is the claim on the id: a second add in the same second takes the next suffix
  let id = stamp;
  for (let n = 2; ; n++) {
    try {
      mkdirSync(jobDir(root, id));
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      id = `${stamp}-${n}`;
    }
  }
  try {
    cpSync(a.base, join(jobDir(root, id), 'base'), { recursive: true });
    cpSync(a.head, join(jobDir(root, id), 'head'), { recursive: true });
  } catch (err) {
    rmSync(jobDir(root, id), { recursive: true, force: true });
    throw err;
  }
  const job: Job = { id, note: a.note, scenes: a.scenes, runs: a.runs, status: 'queued', added: now.toISOString(), base_from: resolve(a.base), head_from: resolve(a.head) };
  writeJob(root, job);
  return job;
}

export const resultPath = (root: string, id: string): string => join(jobDir(root, id), 'result.txt');

/** Why a recording is thrown away, or undefined when it stands. `refWallMs` is the median wall time of the job's earlier recordings (none yet: a last-resort cap). */
export function voidReason(log: Recorded, wallMs: number, refWallMs: number | undefined): string | undefined {
  const dt = log.frames.slice(1).map((f, i) => f.t_ms - log.frames[i]!.t_ms);
  const worst = dt.length ? Math.max(...dt) : 0;
  if (worst > STOPPED_FRAME_MS) return `a frame took ${worst.toFixed(0)} ms: the browser was stopped`;
  const legMs = Number(log.meta.leg_ms);
  const span = log.frames.length > 1 ? log.frames.at(-1)!.t_ms - log.frames[0]!.t_ms : 0;
  if (Number.isFinite(legMs) && legMs > 0 && span > legMs * (1 + OVER_SHARE)) return `the leg's frames span ${(span / 1000).toFixed(1)} s for a ${(legMs / 1000).toFixed(0)} s leg`;
  const ref = refWallMs ?? FIRST_RUN_WALL_MS;
  if (wallMs > ref * (1 + OVER_SHARE)) return `the run took ${(wallMs / 1000).toFixed(0)} s, over a fifth more than the expected ${(ref / 1000).toFixed(0)} s`;
  return undefined;
}

/** A problem that leaves the job queued instead of measuring it. */
class Deferred extends Error {}

interface SceneRuns {
  base: Outcome[];
  head: Outcome[];
  routes: { base: Route[]; head: Route[] };
  /** one line per thrown-away recording */
  thrown: string[];
}

async function gate(deps: Deps, what: string): Promise<void> {
  if (deps.onBattery()) throw new Deferred('the battery is discharging');
  const end = deps.now().getTime() + deps.loadWaitMs;
  let l = deps.load();
  while (l > deps.maxLoad && deps.now().getTime() < end) {
    deps.log(`[${what}] load ${l.toFixed(2)} is over ${deps.maxLoad}: waiting`);
    await deps.sleep(15_000);
    l = deps.load();
  }
  if (l > deps.maxLoad) throw new Deferred(`the 1-minute load ${l.toFixed(2)} stayed over ${deps.maxLoad}`);
}

async function measureScene(deps: Deps, job: Job, root: string, scene: string, walls: number[]): Promise<SceneRuns> {
  const out: SceneRuns = { base: [], head: [], routes: { base: [], head: [] }, thrown: [] };
  for (let n = 1; n <= job.runs; n++) {
    for (const side of ['base', 'head'] as const) {
      const label = `${job.id} ${scene} ${side} ${n}/${job.runs}`;
      let outcome: Outcome | undefined;
      for (let attempt = 1; attempt <= TRIES; attempt++) {
        await gate(deps, label);
        const t0 = deps.now().getTime();
        try {
          const log = await deps.record({ dist: join(jobDir(root, job.id), side), scene, label });
          const wall = deps.now().getTime() - t0;
          const bad = voidReason(log, wall, walls.length ? median([...walls].sort((a, b) => a - b)) : undefined);
          if (bad) {
            out.thrown.push(`${label} try ${attempt}: ${bad}`);
            deps.log(`[${label}] thrown away: ${bad}`);
            outcome = { error: `thrown away twice, last: ${bad}` };
            continue;
          }
          walls.push(wall);
          outcome = statsOf(log);
          if (!('error' in outcome)) out.routes[side].push({ start_tile: log.meta.start_tile, mirrored: log.meta.mirrored });
          break;
        } catch (err) {
          if (!(err instanceof FeelRunError)) throw err;
          // a refused load is not a failed build: the job stays queued
          if (err instanceof LoadRefused) throw new Deferred(err.message);
          outcome = { error: err.message };
          deps.log(`[${label}] FAILED: ${err.message}`);
          break;
        }
      }
      out[side].push(outcome!);
      if ('error' in outcome!) return out;
    }
  }
  return out;
}

/** One job: every scene in turn; the verdict line and the lines under it. A Deferred throw leaves the job as it is. */
export async function runJob(deps: Deps, root: string, job: Job): Promise<{ line: string; lines: string[]; code: 0 | 1 | 3; json: unknown }> {
  const lines: string[] = [];
  const json: Record<string, unknown> = { id: job.id, note: job.note, runs: job.runs, scenes: {} };
  // the wall time of a scene is the reference for that scene's runs alone: a 60 s scene is no late 20 s one
  const walls: Record<string, number[]> = {};
  let worst: 0 | 1 | 3 = 0;
  const parts: string[] = [];
  for (const scene of job.scenes) {
    const r = await measureScene(deps, job, root, scene, (walls[scene] ??= []));
    const v = judge(r.base, r.head, r.routes);
    lines.push(`scene ${scene}:`, ...v.lines.map((l) => `  ${l}`), ...r.thrown.map((t) => `  thrown away: ${t}`));
    (json.scenes as Record<string, unknown>)[scene] = { code: v.code, base: r.base, head: r.head, lines: v.lines, thrown: r.thrown };
    const p90 = v.parts.find((p) => p.name === 'p90');
    const p99 = v.parts.find((p) => p.name === 'p99');
    const word = v.code === 0 ? 'PASS' : v.code === 1 ? 'FAIL' : 'NO VERDICT';
    parts.push(`${scene} ${word}${p90 && p99 ? ` (p90 ${p90.delta >= 0 ? '+' : ''}${p90.delta.toFixed(2)} ms, p99 ${p99.delta >= 0 ? '+' : ''}${p99.delta.toFixed(2)} ms)` : ''}`);
    if (v.code === 3) worst = 3;
    else if (v.code === 1 && worst === 0) worst = 1;
  }
  const line = `${job.id} [${job.note}] ${worst === 0 ? 'PASS' : worst === 1 ? 'FAIL' : 'NO VERDICT'}: ${parts.join('; ')}`;
  return { line, lines, code: worst, json };
}

/** Is the lock's pid a live run of a lock written since the machine booted (a pid a reboot handed to another process is no run)? */
function holderAlive(pid: number, lockMtimeMs: number): boolean {
  if (!(pid > 0) || lockMtimeMs < Date.now() - uptime() * 1000) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Take the run lock: true when it is ours, else the pid that holds it. The pid is written to a file of our own first and linked into place, so the lock never exists empty
 * (a second run reading it between its creation and its pid would call it stale); a lock whose holder is gone is stale and replaced.
 */
export function takeLock(lock: string): true | number {
  const mine = `${lock}.${process.pid}`;
  writeFileSync(mine, String(process.pid));
  try {
    for (let again = 0; again < 2; again++) {
      try {
        linkSync(mine, lock);
        return true;
      } catch {
        let pid = 0;
        let at = 0;
        try {
          pid = Number(readFileSync(lock, 'utf8'));
          at = statSync(lock).mtimeMs;
        } catch {
          /* gone meanwhile: take it on the next turn */
        }
        if (holderAlive(pid, at)) return pid;
        try {
          unlinkSync(lock);
        } catch {
          /* taken by another run meanwhile */
        }
      }
    }
    return Number(readFileSync(lock, 'utf8')) || 0;
  } finally {
    unlinkSync(mine);
  }
}

/** Run every queued job, oldest first. Returns the exit code. */
export async function runQueue(deps: Deps, root: string): Promise<number> {
  if (deps.onBattery()) {
    deps.log('REFUSED: the battery is discharging; the queue measures on the charger only');
    return 3;
  }
  const lock = join(root, 'run.lock');
  mkdirSync(root, { recursive: true });
  const held = takeLock(lock);
  if (held !== true) {
    deps.log(`REFUSED: another run (pid ${held}) holds ${lock}`);
    return 3;
  }
  const tally = { pass: 0, fail: 0, none: 0, queued: 0 };
  const t0 = deps.now().getTime();
  let stopped = false;
  try {
    for (const job of readJobs(root).filter((j) => j.status === 'queued')) {
      if (stopped) {
        tally.queued++;
        continue;
      }
      deps.log(`job ${job.id} [${job.note}]: ${job.scenes.join(', ')} x ${job.runs} runs a side`);
      let res: Awaited<ReturnType<typeof runJob>>;
      try {
        res = await runJob(deps, root, job);
      } catch (err) {
        if (!(err instanceof Deferred)) throw err;
        job.last_try = `${deps.now().toISOString()}: ${err.message}`;
        writeJob(root, job);
        deps.log(`job ${job.id} stays queued: ${err.message}`);
        tally.queued++;
        // the same cause stops every later job too
        stopped = true;
        continue;
      }
      const dir = jobDir(root, job.id);
      writeFileSync(resultPath(root, job.id), [res.line, ...res.lines].join('\n') + '\n');
      writeFileSync(join(dir, 'result.json'), JSON.stringify(res.json, null, 2) + '\n');
      deps.log(res.line);
      // no verdict may be a night's bad luck (a stalled browser, a crash): the job and its builds wait for the next night, up to MAX_NIGHTS
      if (res.code === 3 && (job.nights ?? 0) + 1 < MAX_NIGHTS) {
        job.nights = (job.nights ?? 0) + 1;
        job.last_try = `${deps.now().toISOString()}: night ${job.nights} of ${MAX_NIGHTS} ended with no verdict`;
        writeJob(root, job);
        deps.log(`job ${job.id} stays queued for another night (${job.nights} of ${MAX_NIGHTS} had no verdict)`);
        tally.none++;
        continue;
      }
      job.status = 'done';
      job.finished = deps.now().toISOString();
      job.verdict = res.line;
      delete job.last_try;
      writeJob(root, job);
      for (const side of ['base', 'head']) rmSync(join(dir, side), { recursive: true, force: true });
      if (res.code === 0) tally.pass++;
      else if (res.code === 1) tally.fail++;
      else tally.none++;
    }
  } finally {
    try {
      unlinkSync(lock);
    } catch {
      /* already gone */
    }
  }
  const minutes = ((deps.now().getTime() - t0) / 60_000).toFixed(1);
  deps.log(`queue run: ${tally.pass} PASS, ${tally.fail} FAIL, ${tally.none} NO VERDICT, ${tally.queued} still queued, ${minutes} min`);
  return tally.none > 0 || tally.queued > 0 ? 3 : tally.fail > 0 ? 1 : 0;
}

/** What waits, what ran, each with its verdict line. */
export function listLines(root: string): string[] {
  const jobs = readJobs(root);
  if (jobs.length === 0) return ['the queue is empty'];
  return jobs.map((j) => (j.status === 'done' ? `${j.id}  done    ${j.verdict ?? ''}` : `${j.id}  queued  [${j.note}] ${j.scenes.join(',')} x ${j.runs}${j.last_try ? `  (last try: ${j.last_try})` : ''}`));
}

interface Parsed {
  cmd: 'add' | 'run' | 'list';
  add?: AddArgs;
}

export function parseArgs(argv: readonly string[]): Parsed | string {
  const usage = 'usage: pnpm measure:queue add --base <dist> --head <dist> [--scenes a,b] [--runs 3] --note "<pull request or lane>" | run | list';
  const cmd = argv[0];
  if (cmd === 'run' || cmd === 'list') return argv.length === 1 ? { cmd } : `bad use: ${argv[1]}\n${usage}`;
  if (cmd !== 'add') return `bad use: ${cmd ?? 'no command'}\n${usage}`;
  const a: Partial<AddArgs> = { scenes: [...DEFAULT_SCENES], runs: 3 };
  for (let i = 1; i < argv.length; i++) {
    const k = argv[i]!;
    const v = argv[i + 1];
    if (k === '--base' && v) a.base = resolve(argv[++i]!);
    else if (k === '--head' && v) a.head = resolve(argv[++i]!);
    else if (k === '--scenes' && v && /^[a-z0-9-]+(,[a-z0-9-]+)*$/.test(v)) a.scenes = argv[++i]!.split(',');
    else if (k === '--runs' && v && Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= MAX_RUNS) a.runs = Number(argv[++i]);
    else if (k === '--note' && v) a.note = argv[++i]!;
    else return `bad use: ${k}${v ? ` ${v}` : ''}\n${usage}`;
  }
  if (!a.base || !a.head || !a.note) return `bad use: --base, --head and --note are all needed\n${usage}`;
  return { cmd, add: a as AddArgs };
}

export async function main(argv: readonly string[]): Promise<number> {
  const p = parseArgs(argv);
  if (typeof p === 'string') {
    console.error(p);
    return 2;
  }
  const root = resolve(process.env.MEASURE_QUEUE_DIR ?? DEFAULT_ROOT);
  if (p.cmd === 'list') {
    for (const l of listLines(root)) console.log(l);
    return 0;
  }
  if (p.cmd === 'add') {
    try {
      const job = add(root, p.add!, Number(process.env.MEASURE_QUEUE_CAP_MB ?? DEFAULT_CAP_MB), new Date());
      console.log(`queued job ${job.id}: ${job.scenes.join(',')} x ${job.runs} runs a side`);
      console.log(`result: ${resultPath(root, job.id)}`);
      return 0;
    } catch (err) {
      console.error(`bad use: ${(err as Error).message}`);
      return 2;
    }
  }
  // a software renderer is no measure of a player's frames
  process.env.E2E_GPU ??= '1';
  const deps: Deps = {
    record: (r) => recordFeel(recordOptionsOf(r)),
    load: () => loadavg()[0]!,
    maxLoad: MS_PROOF_LOAD,
    onBattery: () => discharging(),
    now: () => new Date(),
    log: (l) => console.log(l),
    sleep: (ms) => new Promise<void>((ok) => setTimeout(ok, ms)),
    loadWaitMs: LOAD_WAIT_MS,
  };
  return runQueue(deps, root);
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
