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
import { join, resolve } from 'node:path';

/** A step that hangs is stopped here, before the workflow's own 60 minutes would take the finished steps' result with it. */
const STEP_MINUTES = 10;
const TEST_MINUTES = 40;
const STILLS_MINUTES = 48;
/** What all steps together may take: the job itself is stopped at 60 minutes, with nothing brought back, and it installs before and uploads after. */
const ALL_MINUTES = 52;

/** What a job does. */
export const KINDS = ['test', 'stills'] as const;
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
  /** the kind `stills`: the scenes (still-list.ts), the frame, and the commit of a second build taken beside this one; `only`: that one alone, the lane's checkout just holds the tool */
  stills?: { scenes: unknown[]; size?: string; phone?: boolean; beside?: { ref: string; sha: string }; only?: boolean };
}

export interface Command {
  name: string;
  args: string[];
  /** what is called, pnpm when left out */
  bin?: 'git';
  /** in the second build's checkout, not the lane's */
  beside?: boolean;
  /** when a step that hangs is stopped */
  minutes?: number;
  /** later steps read what this one makes, so nothing runs after it fails */
  needed?: boolean;
  bundleReady?: boolean;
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

/** How long a step may take when `spent` minutes are gone, so that what was made by then still comes back. */
export function minutesLeft(most: number, spent: number): number {
  return Math.max(1, Math.min(most, Math.round(ALL_MINUTES - spent)));
}

/** Where the second build's commit is checked out, from the lane's checkout. */
const BESIDE = '../beside';

/** The commands of a job, in the lane's checkout unless one says otherwise. `out` is the result's folder. */
export function commandsFor(job: Pick<Job, 'kind' | 'steps' | 'files' | 'stage' | 'stills'>, out = ''): Command[] {
  return job.kind === 'stills' ? stillsCommands(job.stills!, out) : testCommands(job);
}

function stillsCommands(ask: NonNullable<Job['stills']>, out: string): Command[] {
  const build = ['--filter', 'game', 'build'];
  const second: Command[] = ask.beside
    ? [
        { name: 'beside', bin: 'git', args: ['worktree', 'add', '--detach', BESIDE, ask.beside.sha], needed: true },
        { name: 'beside-install', args: ['install', '--frozen-lockfile'], beside: true, needed: true },
        { name: 'beside-bundle', args: ['bundle'], beside: true, needed: true },
        { name: 'beside-build', args: build, beside: true, needed: true },
      ]
    : [];
  const frame = ask.phone ? ['--phone'] : ask.size ? ['--size', ask.size] : [];
  return [
    { name: 'bundle', args: ['bundle'], needed: true },
    ...(ask.only ? [] : [{ name: 'build', args: build, needed: true }]),
    ...second,
    {
      name: 'stills',
      args: ['stills', '--dist', ask.only ? `${BESIDE}/game/dist` : 'game/dist', ...(ask.beside && !ask.only ? ['--beside', `${BESIDE}/game/dist`] : []), '--scenes', join(out, 'scenes.json'), '--out', join(out, 'stills'), ...frame],
      minutes: STILLS_MINUTES,
    },
  ];
}

function testCommands(job: Pick<Job, 'steps' | 'files' | 'stage'>): Command[] {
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
    if (job.files.length === 0) out.push({ name: 'test', args: ['test:changed', '--stage', job.stage], bundleReady: true, minutes: TEST_MINUTES });
    if (root.length > 0) out.push({ name: 'test', args: ['exec', 'vitest', 'run', ...root], minutes: TEST_MINUTES });
    if (web.length > 0) out.push({ name: 'test-web', args: ['--filter', '@game/web', 'exec', 'vitest', 'run', ...web], minutes: TEST_MINUTES });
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
  const [jobFile, checkout, resultDir] = argv;
  if (!jobFile || !checkout || !resultDir) throw new Error('usage: node runner.ts <job.json> <checkout> <result dir>');
  const job = JSON.parse(readFileSync(jobFile, 'utf8')) as Job;
  // a step runs inside the checkout, so the folder it writes to is named whole
  const outDir = resolve(resultDir);
  mkdirSync(outDir, { recursive: true });
  if (job.stills) writeFileSync(join(outDir, 'scenes.json'), `${JSON.stringify(job.stills.scenes, null, 1)}\n`);
  const steps: StepResult[] = [];
  let painted: number | undefined;
  const began = Date.now();
  for (const { name, args, needed, bundleReady, bin = 'pnpm', beside, minutes: most = STEP_MINUTES } of commandsFor(job, outDir)) {
    const minutes = minutesLeft(most, (Date.now() - began) / 60_000);
    const command = `${bin} ${args.join(' ')}`;
    const cwd = beside ? join(checkout, BESIDE) : checkout;
    console.log(`::group::${name}: ${command}`);
    const log = join(outDir, `${name}.log`);
    const fd = openSync(log, 'w');
    const t0 = Date.now();
    // no shell: a file's name is an argument, never a command
    const env = bundleReady ? { ...process.env, TEST_BUNDLE_READY: '1' } : process.env;
    const r = spawnSync(bin, args, { cwd, env, stdio: ['ignore', fd, fd], timeout: minutes * 60_000 });
    closeSync(fd);
    process.stdout.write(readFileSync(log, 'utf8'));
    console.log('::endgroup::');
    const step: StepResult = { name, command, exit: r.error ? null : r.status, seconds: Math.round((Date.now() - t0) / 1000) };
    if (step.exit === null) step.why = r.error ? ((r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? `not ended after ${minutes} minutes` : r.error.message) : `stopped by ${r.signal}`;
    if ((name === 'build' || name === 'beside-build') && step.exit === 0) {
      const held = pictures(join(cwd, 'game/dist/painted'));
      if (name === 'build' || job.stills?.only) painted = held;
      if (held === 0) {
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
