/**
 * The half of `pnpm remote` that runs on GitHub's machine (docs/team/REMOTE_RUNS.md). The run's branch carries this file, the job as data
 * (job.json) and the workflow; the lane's commit is checked out beside them, so a lane's branch does not need to hold any of the three.
 * It imports only node, because it runs before anything is installed: `node run/runner.ts <job.json> <checkout> <result dir>`.
 *
 * Every step writes its own log, and result.json is written last, whole: a job that was stopped half way leaves no result, and `pnpm remote`
 * reads no result as "could not run", never as a pass.
 */
import { spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** A step that hangs is stopped here, before the workflow's own 60 minutes would take the finished steps' result with it. */
const STEP_MINUTES = 10;
const TEST_MINUTES = 40;

/** What a job does; `test` is the first kind. */
export const KINDS = ['test'] as const;
export type Kind = (typeof KINDS)[number];

/** The steps of the kind `test`, in the order they run. */
export const TEST_STEPS = ['typecheck', 'build', 'test'] as const;
export type TestStep = (typeof TEST_STEPS)[number];

export const STAGES = ['build', 'handover', 'all'] as const;
export type Stage = (typeof STAGES)[number];

export interface Job {
  /** the run's own name, the last part of its branch: a result is believed only when it carries the same one */
  id: string;
  kind: Kind;
  /** the branch on origin and the commit it stood at when the job was sent */
  ref: string;
  sha: string;
  steps: TestStep[];
  /** the test files asked for; empty means `pnpm test:changed --stage <stage>` */
  files: string[];
  stage: Stage;
}

export interface Command {
  name: string;
  args: string[];
  /** later steps read what this one makes, so nothing runs after it fails */
  needed?: boolean;
}

export interface StepResult {
  name: string;
  command: string;
  /** null: the step was stopped (its time, memory, a signal) or never started, and says nothing about the code */
  exit: number | null;
  /** why there is no code, when `exit` is null */
  why?: string;
  seconds: number;
}

export interface Result {
  id: string;
  kind: Kind;
  ref: string;
  sha: string;
  steps: StepResult[];
  /** the job's own answer: the first step that failed, 0 when all passed, null when a step has no code */
  exit: number | null;
  /** how many painted pictures the build holds, when it built */
  painted?: number;
}

/** The commands of a job, each a `pnpm` call in the lane's checkout. */
export function commandsFor(job: Pick<Job, 'steps' | 'files' | 'stage'>): Command[] {
  const has = (step: TestStep) => job.steps.includes(step);
  const out: Command[] = [{ name: 'bundle', args: ['bundle'], needed: true }];
  if (has('typecheck')) out.push({ name: 'typecheck', args: ['typecheck'] });
  if (has('build')) out.push({ name: 'build', args: ['--filter', 'game', 'build'] });
  if (has('test')) {
    const web = job.files.filter((f) => f.startsWith('web/')).map((f) => f.slice('web/'.length));
    const root = job.files.filter((f) => !f.startsWith('web/'));
    // the site's tests read the built site, and the site copies the built game
    if (job.files.length === 0 || web.length > 0) {
      if (!has('build')) out.push({ name: 'build', args: ['--filter', 'game', 'build'] });
      out.push({ name: 'site', args: ['site'] });
    }
    if (job.files.length === 0) out.push({ name: 'test', args: ['test:changed', '--stage', job.stage] });
    if (root.length > 0) out.push({ name: 'test', args: ['exec', 'vitest', 'run', ...root] });
    if (web.length > 0) out.push({ name: 'test-web', args: ['--filter', '@game/web', 'exec', 'vitest', 'run', ...web] });
  }
  return out;
}

/** The job's answer from its steps'. A step without a code makes the whole job "could not run", whatever the others said. */
export function exitOf(steps: readonly StepResult[]): number | null {
  if (steps.length === 0 || steps.some((s) => s.exit === null)) return null;
  return steps.find((s) => s.exit !== 0)?.exit ?? 0;
}

function pictures(dir: string): number {
  try {
    return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.(?:png|webp|avif|jpe?g)$/i.test(e.name)).length;
  } catch {
    return 0;
  }
}

function main(argv: readonly string[]): void {
  const [jobFile, checkout, outDir] = argv;
  if (!jobFile || !checkout || !outDir) throw new Error('usage: node runner.ts <job.json> <checkout> <result dir>');
  const job = JSON.parse(readFileSync(jobFile, 'utf8')) as Job;
  mkdirSync(outDir, { recursive: true });
  const steps: StepResult[] = [];
  let painted: number | undefined;
  for (const { name, args, needed } of commandsFor(job)) {
    const command = `pnpm ${args.join(' ')}`;
    console.log(`::group::${name}: ${command}`);
    const log = join(outDir, `${name}.log`);
    const fd = openSync(log, 'w');
    const t0 = Date.now();
    // no shell: a file's name is an argument, never a command
    const minutes = name.startsWith('test') ? TEST_MINUTES : STEP_MINUTES;
    const r = spawnSync('pnpm', args, { cwd: checkout, stdio: ['ignore', fd, fd], timeout: minutes * 60_000 });
    closeSync(fd);
    process.stdout.write(readFileSync(log, 'utf8'));
    console.log('::endgroup::');
    const step: StepResult = { name, command, exit: r.error ? null : r.status, seconds: Math.round((Date.now() - t0) / 1000) };
    if (step.exit === null) step.why = r.error ? ((r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? `not ended after ${minutes} minutes` : r.error.message) : `stopped by ${r.signal}`;
    if (name === 'build' && step.exit === 0) {
      painted = pictures(join(checkout, 'game/dist/painted'));
      if (painted === 0) {
        console.log('::error::the build holds no painted pictures: it would show the pixel ground');
        step.exit = 1;
      }
    }
    steps.push(step);
    console.log(`${name}: ${step.exit === null ? step.why : `exit ${step.exit}`} in ${step.seconds} s`);
    if (needed && step.exit !== 0) break;
  }
  const result: Result = { id: job.id, kind: job.kind, ref: job.ref, sha: job.sha, steps, exit: exitOf(steps), painted };
  writeFileSync(join(outDir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  process.exitCode = result.exit ?? 1;
}

if (process.argv[1]?.endsWith('runner.ts')) main(process.argv.slice(2));
