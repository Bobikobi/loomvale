/**
 * The half of `pnpm remote card` that runs on the rented machine (docs/team/REMOTE_RUNS.md): it builds each commit of the plan once, then runs the
 * jobs on it. It travels inside the script the rental tool uploads, with runner.ts beside it, and runs before anything of the repository is
 * installed: only node, and types that are erased.
 *
 *   node card-machine.ts <plan.json> <work dir> <result dir>     (<work dir>/repo is the clone)
 *
 * The result folder holds card.json and one folder a job, each with its logs and a result.json in the shape `pnpm remote` reads. That file is
 * written again after every step, with every step not yet run carrying no code: a run that is cut off reads "could not run" and keeps what was done.
 */
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import type { StepResult } from './runner';

export interface CardStep {
  name: string;
  /** pnpm's words; `{out}` is the job's result folder, `{dist:<sha>}` the painted build of a commit */
  args: string[];
  minutes: number;
  /** codes the tool leaves with when it reached no verdict: read as no answer */
  blank?: number[];
  /** codes that inform and do not fail the job */
  told?: number[];
}

export interface CardJob {
  id: string;
  /** the job's folder in the result */
  dir: string;
  kind: string;
  ref: string;
  /** the commit whose checkout the steps run in */
  sha: string;
  /** the commits whose build the steps read */
  needs: string[];
  /** runs with nothing beside it: it walks in real time, or takes every core */
  alone: boolean;
  steps: CardStep[];
  /** the scene list of a job of stills, written to `{out}/scenes.json` */
  scenes?: unknown[];
}

export interface Plan {
  builds: string[];
  jobs: CardJob[];
  /** how many jobs run side by side */
  width: number;
}

export interface Ran {
  /** null: stopped or never started */
  exit: number | null;
  why?: string;
}

export type Run = (bin: string, args: string[], cwd: string, log: string, minutes: number) => Promise<Ran>;

const BUILD_MINUTES = 8;
/** Less than this left and a step is not started: it would only be cut off. */
const LEAST_SECONDS = 30;

export const checkout = (work: string, sha: string): string => join(work, 'co', sha.slice(0, 12));

/** A step's words with its two placeholders filled in. */
export function fill(args: readonly string[], work: string, out: string): string[] {
  return args.map((a) => a.replaceAll('{out}', out).replace(/\{dist:([0-9a-f]+)\}/g, (_, sha: string) => join(checkout(work, sha), 'game/dist')));
}

function pictures(dir: string): number {
  try {
    return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.(?:png|webp|avif|jpe?g)$/i.test(e.name)).length;
  } catch {
    return 0;
  }
}

/** The same answer as runner.ts gives: a step without a code makes the job "could not run", whatever the others said. */
function exitOf(steps: readonly StepResult[]): number | null {
  if (steps.length === 0 || steps.some((s) => s.exit === null)) return null;
  return steps.find((s) => s.exit !== 0)?.exit ?? 0;
}

const notRun = (name: string, command: string, why: string): StepResult => ({ name, command, exit: null, why, seconds: 0 });

export async function runPlan(
  plan: Plan,
  dirs: { work: string; out: string },
  deadline: number,
  run: Run,
  held: (sha: string) => number = (sha) => pictures(join(checkout(dirs.work, sha), 'game/dist/painted')),
): Promise<void> {
  const left = () => (deadline - Date.now()) / 1000;

  const step = async (name: string, bin: string, args: string[], cwd: string, logDir: string, minutes: number, codes: Pick<CardStep, 'blank' | 'told'> = {}): Promise<StepResult> => {
    const command = `${bin} ${args.join(' ')}`;
    if (left() < LEAST_SECONDS) return notRun(name, command, 'no time left on the machine');
    const t0 = Date.now();
    console.log(`${name}: ${command}`);
    const r = await run(bin, args, cwd, join(logDir, `${name}.log`), Math.min(minutes, left() / 60));
    const out: StepResult = { name, command, exit: r.exit, seconds: Math.round((Date.now() - t0) / 1000) };
    if (r.exit === null) out.why = r.why ?? 'stopped';
    else if (codes.blank?.includes(r.exit)) Object.assign(out, { exit: null, why: `exit ${r.exit}: the tool gave no verdict` });
    else if (codes.told?.includes(r.exit)) Object.assign(out, { exit: 0, why: `exit ${r.exit}, for information` });
    console.log(`${name}: ${out.exit === null ? out.why : `exit ${out.exit}`} in ${out.seconds} s`);
    return out;
  };

  // one build a commit, whatever number of jobs read it
  const built = new Map<string, StepResult[]>();
  const short = (sha: string) => sha.slice(0, 8);
  const buildStep = async (sha: string, name: string, bin: string, args: string[], cwd: string): Promise<void> => {
    const done = built.get(sha)!;
    if (done.some((s) => s.exit !== 0)) return;
    const logs = join(dirs.out, 'builds', short(sha));
    mkdirSync(logs, { recursive: true });
    const r = await step(name, bin, args, cwd, logs, BUILD_MINUTES);
    if (name === 'build' && r.exit === 0 && held(sha) === 0) {
      console.log(`the build of ${short(sha)} holds no painted pictures: it would show the pixel ground`);
      r.exit = 1;
    }
    // the machine's own trouble says nothing about the branch
    if (r.exit !== 0 && r.exit !== null && (name === 'checkout' || name === 'install')) Object.assign(r, { exit: null, why: `${name} failed on the machine (exit ${r.exit})` });
    done.push({ ...r, name: `${name}-${short(sha)}` });
  };
  const write = (job: CardJob, steps: StepResult[], painted: number | undefined): void => {
    const result = { id: job.id, kind: job.kind, ref: job.ref, sha: job.sha, steps, exit: exitOf(steps), painted };
    writeFileSync(join(dirs.out, job.dir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  };
  // every job answers from the start: cut off at any moment, the result says what was not done
  const pending = (job: CardJob, from: number) => job.steps.slice(from).map((s) => notRun(s.name, `pnpm ${s.args.join(' ')}`, 'not run yet'));
  for (const job of plan.jobs) {
    const out = join(dirs.out, job.dir);
    mkdirSync(out, { recursive: true });
    if (job.scenes) writeFileSync(join(out, 'scenes.json'), `${JSON.stringify(job.scenes, null, 1)}\n`);
    write(job, pending(job, 0), undefined);
  }

  // one after another: they all write into the one clone
  for (const sha of plan.builds) {
    built.set(sha, []);
    await buildStep(sha, 'checkout', 'git', ['worktree', 'add', '-q', '--detach', checkout(dirs.work, sha), sha], join(dirs.work, 'repo'));
  }
  const build = async (sha: string): Promise<void> => {
    const at = checkout(dirs.work, sha);
    await buildStep(sha, 'install', 'pnpm', ['install', '--frozen-lockfile', '--reporter=silent'], at);
    await buildStep(sha, 'bundle', 'pnpm', ['bundle'], at);
    await buildStep(sha, 'build', 'pnpm', ['--filter', 'game', 'build'], at);
  };

  // the first build alone: it fills the package store the others read
  const [first, ...rest] = plan.builds;
  if (first) await build(first);
  for (let i = 0; i < rest.length; i += 3) await Promise.all(rest.slice(i, i + 3).map(build));

  const runJob = async (job: CardJob): Promise<void> => {
    const out = join(dirs.out, job.dir);
    const painted = built.has(job.sha) ? held(job.sha) : undefined;
    const steps: StepResult[] = job.needs.flatMap((sha) =>
      // a reference that does not build leaves the comparison without an answer, and the job's own commit unjudged
      (built.get(sha) ?? []).map((s) => (sha === job.sha || s.exit === 0 || s.exit === null ? s : { ...s, exit: null, why: `the build beside it failed (exit ${s.exit})` })),
    );
    if (steps.some((s) => s.exit !== 0)) return write(job, steps, painted);
    for (const [i, s] of job.steps.entries()) {
      write(job, [...steps, ...pending(job, i)], painted);
      steps.push(await step(s.name, 'pnpm', fill(s.args, dirs.work, out), checkout(dirs.work, job.sha), out, s.minutes, s));
    }
    write(job, steps, painted);
  };

  const shared = plan.jobs.filter((j) => !j.alone);
  const queue = [...shared];
  await Promise.all(
    Array.from({ length: Math.max(1, plan.width) }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await runJob(job);
    }),
  );
  for (const job of plan.jobs.filter((j) => j.alone)) await runJob(job);
}

/** A step in its own process group, so that the browsers it leaves behind die with it. */
const spawned: Run = (bin, args, cwd, log, minutes) =>
  new Promise((done) => {
    const fd = openSync(log, 'w');
    let cut = false;
    // no shell: a file's name is an argument, never a command
    const child = spawn(bin, args, { cwd, stdio: ['ignore', fd, fd], detached: true });
    const kill = () => {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        // the group is gone already
      }
    };
    const timer = setTimeout(() => {
      cut = true;
      kill();
    }, minutes * 60_000);
    const end = (r: Ran) => {
      clearTimeout(timer);
      kill();
      closeSync(fd);
      done(r);
    };
    child.once('error', (e) => end({ exit: null, why: e.message }));
    child.once('exit', (code, signal) => end(code === null || cut ? { exit: null, why: cut ? `not ended after ${minutes.toFixed(1)} minutes` : `stopped by ${signal}` } : { exit: code }));
  });

async function main(argv: readonly string[]): Promise<void> {
  const [planFile, work, out] = argv;
  if (!planFile || !work || !out) throw new Error('usage: node card-machine.ts <plan.json> <work dir> <result dir>');
  const plan = JSON.parse(readFileSync(planFile, 'utf8')) as Plan;
  const deadline = Number(process.env.CARD_DEADLINE_S) * 1000;
  if (!(deadline > 0)) throw new Error('CARD_DEADLINE_S, the second the work must end by, is not set');
  mkdirSync(resolve(out), { recursive: true });
  const t0 = Date.now();
  await runPlan(plan, { work: resolve(work), out: resolve(out) }, deadline, spawned);
  writeFileSync(join(resolve(out), 'card.json'), `${JSON.stringify({ card: process.env.CARD_NAME, cores: cpus().length, width: plan.width, seconds: Math.round((Date.now() - t0) / 1000) }, null, 2)}\n`);
}

if (process.argv[1]?.endsWith('card-machine.ts')) await main(process.argv.slice(2));
