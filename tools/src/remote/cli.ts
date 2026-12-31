/**
 * `pnpm remote`: a lane's heavy work on GitHub's machine, the result files back here, nothing computed on the laptop (docs/team/REMOTE_RUNS.md).
 *
 *   pnpm remote test [--ref BRANCH] [--files A B ...] [--stage build|handover|all] [--steps typecheck,build,test] [--wait] [--out DIR]
 *   pnpm remote stills --scenes FILE.json [--ref BRANCH] [--beside BRANCH | --of BRANCH] [--size 1920x1080 | --phone] [--wait] [--out DIR]
 *   pnpm remote get <run id> [--wait] [--out DIR]
 *
 * `test` sends the pushed commit of a branch (this one, or --ref): typecheck, the painted build and the tests, which are
 * `pnpm test:changed --stage handover` unless --files or --stage says otherwise. It prints the run's link. With --wait it asks every 30 s and
 * brings the result into DIR (default .scratch/remote/<job>): result.json, one log a step, and the build in DIR/game-dist.
 * Without --out only the two results of a branch that were brought last stay there; a folder named with --out is never removed.
 * `stills` builds the branch there and takes the list's scenes from it (`pnpm stills`, painted-stills.ts); with --beside the same scenes from a second
 * branch's build on the same machine, and the pixels that differ. The pictures come into DIR/stills.
 * `get` brings the result of a run that was sent without --wait.
 *
 * Exit: 0 everything passed (without --wait: the job was sent, which is no verdict), the failed step's own code when one failed, and 90 when there is
 * no answer: refused, never started, stopped, timed out or came back without its result. 90 is never a pass and never a red test.
 *
 * The repository is public and any signed-in person can download a result, so a job carries only what origin already shows: a dirty tree, a commit
 * that is not pushed and an origin that is not public are refused.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { placeBlob, putBlob, sha256, writableBlobStore } from '../blob-store';
import { filmsHome } from '../film-pictures';
import { FILM_FPS, readSize, readStills } from '../still-list';
import { KINDS, STAGES, TEST_STEPS, type Job, type Kind, type Result, type Stage, type TestStep } from './runner';

/** There is no answer. Its own number, so it reads neither as a pass nor as a red test. */
export const COULD_NOT_RUN = 90;
/** The slots of .github/workflows/remote.yml: one machine each, half of the 20 the Free plan runs side by side. */
export const SLOTS = 10;
const POLL_MS = 30_000;
/** GitHub's own bad minutes: this many asks in a row may fail before the wait gives up. */
const POLL_FAILURES = 20;
const WORKFLOW = '.github/workflows/remote.yml';
/** The job of the workflow that does the lane's work and keeps its files. */
export const WORK_JOB = 'Run the job';
const RUNNER = 'tools/src/remote/runner.ts';
const STILLS = 'tools/src/painted-stills.ts';
const USAGE = `usage: pnpm remote test [--ref BRANCH] [--files A B ...] [--stage ${STAGES.join('|')}] [--steps ${TEST_STEPS.join(',')}] [--wait] [--max-minutes N] [--out DIR]
       pnpm remote stills --scenes FILE.json [--ref BRANCH] [--beside BRANCH | --of BRANCH] [--size 1920x1080 | --phone] [--wait] [--max-minutes N] [--out DIR]
       pnpm remote get <run id> [--wait] [--max-minutes N] [--out DIR]`;

export class Refused extends Error {}

export type Ask = { wait: boolean; maxMinutes: number; out?: string } & (
  | { do: 'get'; run: string }
  | { do: 'send'; kind: Kind; ref?: string; files: string[]; stage: Stage; steps: TestStep[]; stills?: { scenes: string; beside?: string; only?: boolean; size?: string; phone?: boolean } }
);

export function parseArgs(argv: readonly string[]): Ask {
  const [what, ...rest] = argv;
  const bad = (why: string) => new Refused(`${why}\n${USAGE}`);
  if (what !== 'get' && !KINDS.includes(what as Kind)) throw bad(what ? `no job is called ${what}` : 'no job named');
  let ref: string | undefined;
  let out: string | undefined;
  let run: string | undefined;
  let wait = false;
  let maxMinutes = 180;
  let stage: Stage | undefined;
  const files: string[] = [];
  let steps: TestStep[] = [...TEST_STEPS];
  const stills: { scenes?: string; beside?: string; only?: boolean; size?: string; phone?: boolean } = {};
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]!;
    const value = () => {
      const v = rest[++i];
      if (v === undefined || v.startsWith('--')) throw bad(`${arg} needs a value`);
      return v;
    };
    if (arg === '--wait') wait = true;
    else if (arg === '--out') out = value();
    else if (arg === '--max-minutes') {
      maxMinutes = Number(value());
      if (!(maxMinutes > 0)) throw bad('--max-minutes is a number of minutes');
    } else if (what === 'get' && !arg.startsWith('--') && run === undefined) run = arg;
    else if (what === 'get') throw bad(`get does not take ${arg}`);
    else if (arg === '--ref') ref = value();
    else if (what === 'stills') {
      if (arg === '--scenes') stills.scenes = value();
      else if (arg === '--beside' || arg === '--of') {
        if (stills.beside) throw bad('--beside or --of, once');
        stills.beside = value();
        if (arg === '--of') stills.only = true;
      }
      else if (arg === '--phone') stills.phone = true;
      else if (arg === '--size') {
        stills.size = value();
        if (!readSize(stills.size)) throw bad('--size is WIDTHxHEIGHT');
      } else throw bad(`stills does not take ${arg}`);
    } else if (arg === '--stage') {
      const v = value();
      if (!STAGES.includes(v as Stage)) throw bad(`no stage is called ${v}`);
      stage = v as Stage;
    } else if (arg === '--steps') {
      const v = value().split(',');
      const wrong = v.find((s) => !TEST_STEPS.includes(s as TestStep));
      if (wrong !== undefined) throw bad(`no step is called ${wrong || '(empty)'}`);
      steps = TEST_STEPS.filter((s) => v.includes(s));
    } else if (arg === '--files') {
      files.push(value());
      while (rest[i + 1] !== undefined && !rest[i + 1]!.startsWith('--')) files.push(rest[++i]!);
    } else throw bad(`unknown: ${arg}`);
  }
  if (what === 'get') {
    if (!run || !/^\d+$/.test(run)) throw bad('get needs the run id (the number at the end of its link)');
    return { do: 'get', run, wait, maxMinutes, out };
  }
  if (what === 'stills') {
    if (!stills.scenes) throw bad('stills needs --scenes, the list of scenes');
    if (stills.size && stills.phone) throw bad('--size and --phone are two frames: give one');
    return { do: 'send', kind: 'stills', ref, files: [], stage: 'handover', steps: [], stills: { ...stills, scenes: stills.scenes }, wait, maxMinutes, out };
  }
  const wrongFile = files.find((f) => !/^[\w@][\w@./+-]*\.test\.[cm]?[jt]sx?$/.test(f) || f.split('/').includes('..'));
  if (wrongFile !== undefined) throw bad(`${wrongFile} is not a test file's path from the repository's root`);
  if (files.length > 0 && stage) throw bad('--files and --stage are two ways to choose the tests: give one');
  if ((files.length > 0 || stage) && !steps.includes('test')) throw bad('--files and --stage choose tests, and the step test is not among --steps');
  return { do: 'send', kind: what as Kind, ref, files, stage: stage ?? 'handover', steps, wait, maxMinutes, out };
}

/** owner/name of a GitHub remote's address. */
export function repoOf(url: string): string | undefined {
  return /github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/.exec(url.trim())?.[1];
}

/**
 * What stands between this checkout and a job, or nothing. `local` is the commit here when the job is for the branch that is checked out;
 * `published`: a branch of origin holds the commit that is checked out, whose workflow and runner are sent with every job.
 */
export function refusal(s: { visibility: string; dirty: string; ref: string; remoteSha?: string; local?: string; published: boolean }): string | undefined {
  if (s.visibility !== 'public') return `origin is ${s.visibility}: only a public repository's work goes to the free machines`;
  if (s.dirty) return `the tree is dirty, and the machine would test something else than what is here. Commit or remove:\n${s.dirty}`;
  if (!s.ref) return 'no branch is checked out: name one with --ref';
  if (s.ref.startsWith('run/')) return `${s.ref} is a run's own branch, not a lane's`;
  if (!s.remoteSha) return `origin has no branch ${s.ref}: push it first`;
  if (s.local && s.local !== s.remoteSha) return `${s.ref} is at ${s.local.slice(0, 8)} here and at ${s.remoteSha.slice(0, 8)} on origin: push (or pull) first`;
  if (!s.published) return 'the commit checked out here is on no branch of origin, and its workflow and runner go with the job: push it first';
  return undefined;
}

/** One of the slots with the fewest jobs that have not ended; by chance among equals, because two jobs sent in the same seconds do not see each other. */
export function freeSlot(runs: readonly { head_branch: string | null; status: string }[], chance = Math.random()): number {
  const busy = Array.from({ length: SLOTS }, () => 0);
  for (const r of runs) {
    const slot = Number(/^run\/(\d+)\//.exec(r.head_branch ?? '')?.[1]);
    if (r.status !== 'completed' && slot >= 1 && slot <= SLOTS) busy[slot - 1]! += 1;
  }
  const least = Math.min(...busy);
  const free = busy.flatMap((n, i) => (n === least ? [i + 1] : []));
  return free[Math.floor(chance * free.length)]!;
}

/** The job's name: the lane, the time and four digits, as the workflow's clean-up reads it. */
export function jobId(ref: string, now: Date, salt: string): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15);
  return `${ref.replace(/[^A-Za-z0-9._]+/g, '-').replace(/^[-.]+/, '').slice(0, 60)}-${stamp}-${salt}`;
}

/** What an ended run says: the code to leave with, and the line to print. Every doubt is "could not run". */
export function verdict(run: { conclusion: string | null; head_branch: string | null }, result: Result | undefined): { code: number; line: string } {
  const none = (why: string) => ({ code: COULD_NOT_RUN, line: `COULD NOT RUN (this is not a pass): ${why}` });
  if (!result) return none(`the run ended as "${run.conclusion}" without a result`);
  if (!run.head_branch || result.id !== run.head_branch.split('/').pop()) return none(`the result belongs to another job (${result.id})`);
  // a code outside 1 to 255 would leave the shell with another number, 0 among them
  if (result.exit !== null && !(Number.isInteger(result.exit) && result.exit >= 0 && result.exit <= 255)) return none(`the result's code is ${String(result.exit)}`);
  if (result.exit === null) {
    const cut = result.steps.find((s) => s.exit === null);
    return none(cut ? `the step ${cut.name}: ${cut.why ?? 'stopped'}` : 'no step ran');
  }
  if (result.exit === 0) return run.conclusion === 'success' ? { code: 0, line: 'PASS' } : none(`every step passed, but the run ended as "${run.conclusion}"`);
  const failed = result.steps.filter((s) => s.exit !== 0).map((s) => s.name);
  return { code: result.exit === COULD_NOT_RUN ? 1 : result.exit, line: `FAIL: ${failed.join(', ')}` };
}

/** Whether a run is a remote job of this repository: a pushed run branch, never a pull request's run, whose files anybody could have made. */
export const isRemoteRun = (run: { event: string; path: string; head_branch: string | null }): boolean =>
  run.event === 'push' && run.path.split('@')[0] === WORKFLOW && /^run\/\d+\/./.test(run.head_branch ?? '');

interface RunJob {
  name: string;
  status: string;
  conclusion: string | null;
  completed_at: string | null;
}

/** The run as its own job tells it. The job that deletes the branch waits for a machine of its own (50 minutes on 22.12.2026) and holds no answer: once the work is done, the run is. */
export function asWorked<T extends { status: string; conclusion: string | null; updated_at: string }>(run: T, jobs: readonly RunJob[]): T {
  const work = jobs.find((j) => j.name === WORK_JOB);
  if (run.status === 'completed' || work?.status !== 'completed') return run;
  return { ...run, status: 'completed', conclusion: work.conclusion, updated_at: work.completed_at ?? run.updated_at };
}

interface Run {
  id: number;
  event: string;
  path: string;
  html_url: string;
  status: string;
  conclusion: string | null;
  head_branch: string | null;
  head_sha: string;
  created_at: string;
  updated_at: string;
}

const git = (args: readonly string[], input?: string): string =>
  execFileSync('git', [...args], { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function gh(args: readonly string[]): string {
  const r = spawnSync('gh', [...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`gh did not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')}: ${(r.stderr || r.stdout).trim().slice(-400)}`);
  return r.stdout;
}

/** An ask to GitHub that a dropped connection may break: tried again before it counts. */
async function again<T>(times: number, waitMs: number, ask: () => T): Promise<T> {
  for (let i = 1; ; i += 1) {
    try {
      return ask();
    } catch (e) {
      if (i >= times) throw e;
      await sleep(waitMs);
    }
  }
}

const api = <T>(path: string): T => JSON.parse(gh(['api', path])) as T;

/** Pushes a commit without history that holds the workflow, the runner and the job. The index and the working tree are not touched. */
function pushRun(job: Job, branch: string): string {
  const blob = (path: string) => git(['rev-parse', `HEAD:${path}`]);
  const tree = (entries: string) => git(['mktree'], entries);
  const workflows = tree(`100644 blob ${blob(WORKFLOW)}\tremote.yml\n`);
  const github = tree(`040000 tree ${workflows}\tworkflows\n`);
  const data = git(['hash-object', '-w', '--stdin'], `${JSON.stringify(job, null, 2)}\n`);
  const root = tree(`040000 tree ${github}\t.github\n100644 blob ${data}\tjob.json\n100644 blob ${blob(RUNNER)}\trunner.ts\n`);
  const commit = git(['commit-tree', root, '-m', `remote ${job.kind}: ${job.ref} at ${job.sha.slice(0, 8)}`]);
  git(['push', '--quiet', 'origin', `${commit}:refs/heads/${branch}`]);
  return commit;
}

/** What the kind `stills` sends: the list read and checked here, and the second branch's commit. The list travels as data and becomes public with the job. */
function stillsOf(ask: NonNullable<Extract<Ask, { do: 'send' }>['stills']>, list: unknown[], sha: string): Job['stills'] {
  git(['fetch', '--quiet', 'origin', sha]);
  if (!git(['ls-tree', '--name-only', sha, '--', STILLS])) throw new Refused(`the branch does not hold ${STILLS}: merge develop into it first`);
  let beside: { ref: string; sha: string } | undefined;
  if (ask.beside) {
    const at = git(['ls-remote', 'origin', `refs/heads/${ask.beside}`]).split(/\s+/)[0];
    if (!at) throw new Refused(`origin has no branch ${ask.beside}: push it first`);
    beside = { ref: ask.beside, sha: at };
  }
  return { scenes: list, size: ask.size, phone: ask.phone, beside, only: ask.only };
}

function sceneList(file: string): unknown[] {
  try {
    return readStills(JSON.parse(readFileSync(file, 'utf8')));
  } catch (e) {
    throw new Refused(`${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** How full GitHub is now, so a lane can choose between waiting there and a smaller job. The number informs: without it the job goes all the same. */
export function queueLine(count: (status: 'queued' | 'in_progress') => number): string {
  try {
    return `GitHub now: ${count('queued')} runs wait for a machine, ${count('in_progress')} are under way`;
  } catch {
    return 'GitHub now: the queue could not be read';
  }
}

async function send(ask: Extract<Ask, { do: 'send' }>, repo: string, list: unknown[]): Promise<Run> {
  const current = git(['branch', '--show-current']);
  const ref = ask.ref ?? current;
  const remoteSha = ref ? git(['ls-remote', 'origin', `refs/heads/${ref}`]).split(/\s+/)[0] || undefined : undefined;
  const visibility = (await again(3, 5000, () => api<{ visibility: string }>(`repos/${repo}`))).visibility;
  const why = refusal({ visibility, dirty: git(['status', '--porcelain']), ref, remoteSha, local: ref === current ? git(['rev-parse', 'HEAD']) : undefined, published: git(['for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/remotes/origin']) !== '' });
  if (why) throw new Refused(why);
  const sha = remoteSha!;
  if (ask.files.length > 0) {
    git(['fetch', '--quiet', 'origin', sha]);
    const there = new Set(git(['ls-tree', '-r', '--name-only', sha, '--', ...ask.files]).split('\n'));
    const missing = ask.files.filter((f) => !there.has(f));
    if (missing.length > 0) throw new Refused(`not in ${ref} at ${sha.slice(0, 8)}: ${missing.join(', ')}`);
  }

  const stills = ask.stills ? stillsOf(ask.stills, list, sha) : undefined;

  console.log(queueLine((status) => api<{ total_count: number }>(`repos/${repo}/actions/runs?status=${status}&per_page=1`).total_count));
  const runs = await again(3, 5000, () => api<{ workflow_runs: Run[] }>(`repos/${repo}/actions/runs?event=push&per_page=100`));
  const id = jobId(ref, new Date(), randomBytes(2).toString('hex'));
  const branch = `run/${freeSlot(runs.workflow_runs)}/${id}`;
  const commit = pushRun({ id, kind: ask.kind, ref, sha, steps: ask.steps, files: ask.files, stage: ask.stage, stills }, branch);
  console.log(`remote ${ask.kind}: ${ref} at ${sha.slice(0, 8)}, job ${branch}`);
  for (let i = 0; i < 36; i += 1) {
    await sleep(5000);
    try {
      const run = api<{ workflow_runs: Run[] }>(`repos/${repo}/actions/runs?head_sha=${commit}`).workflow_runs[0];
      if (run) return run;
    } catch {
      // asked again in five seconds
    }
  }
  throw new Error(`GitHub started no run for ${branch} in three minutes. If one shows up later at https://github.com/${repo}/actions, bring it with \`pnpm remote get <run id>\``);
}

/** Asks GitHub for the run, and for its jobs while it has not ended. */
function look(repo: string, id: number | string): Run {
  const run = api<Run>(`repos/${repo}/actions/runs/${id}`);
  return run.status === 'completed' || !isRemoteRun(run) ? run : asWorked(run, api<{ jobs: RunJob[] }>(`repos/${repo}/actions/runs/${id}/jobs`).jobs);
}

async function waitFor(repo: string, id: number, maxMinutes: number): Promise<Run> {
  const until = Date.now() + maxMinutes * 60_000;
  let failures = 0;
  let last = '';
  for (;;) {
    try {
      const run = look(repo, id);
      failures = 0;
      if (run.status !== last) console.log(`${new Date().toTimeString().slice(0, 8)} ${run.status}`);
      last = run.status;
      if (run.status === 'completed') return run;
    } catch (e) {
      if (++failures >= POLL_FAILURES) throw e;
    }
    if (Date.now() > until) throw new Error(`not ended after ${maxMinutes} minutes. It goes on there: pnpm remote get ${id} --wait`);
    await sleep(POLL_MS);
  }
}

/** Code and pages differ from branch to branch, and a trial patches them in place in its own copy of a build: they stay plain files. */
const OWN_FILES = /\.(js|css|html|map)$/;
/** Joins a downloaded build's files over 4 KB to the machine's store. A file that cannot be linked stays the plain file it is, and is counted. */
export function shareGameDist(root: string, store: string): { linked: number; plain: number } {
  const report = { linked: 0, plain: 0 };
  const blobs = writableBlobStore(store, root);
  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && !OWN_FILES.test(entry.name)) {
        try {
          if (lstatSync(path).size <= 4096) continue;
          if (!blobs) throw new Error('no store');
          const bytes = readFileSync(path);
          placeBlob(putBlob(blobs, sha256(bytes), bytes), path);
          report.linked++;
        } catch {
          report.plain++;
        }
      }
    }
  };
  visit(root);
  return report;
}

/** Brings the files and prints the answer; its code is the command's. */
async function bring(repo: string, run: Run, outArg: string | undefined): Promise<number> {
  const out = outDir(outArg, run.head_branch?.split('/').pop() ?? String(run.id));
  // the files take their place only when all of them are here, so a download that broke can be asked for again
  const part = `${out}.part`;
  rmSync(part, { recursive: true, force: true });
  mkdirSync(part, { recursive: true });
  const names = (await again(5, 10_000, () => api<{ artifacts: { name: string; expired: boolean; size_in_bytes: number }[] }>(`repos/${repo}/actions/runs/${run.id}/artifacts`))).artifacts;
  const download = (name: string, dir: string) => again(3, 10_000, () => gh(['run', 'download', String(run.id), '-R', repo, '-n', name, '-D', dir]));
  const has = (name: string) => names.some((a) => a.name === name && !a.expired);
  const megabytes = (name: string) => Math.round((names.find((a) => a.name === name)?.size_in_bytes ?? 0) / 1e6);
  if (names.some((a) => a.expired)) console.log('GitHub has already deleted files of this run (it keeps them for 3 days)');
  let result: Result | undefined;
  if (has('remote-result')) {
    await download('remote-result', part);
    const file = join(part, 'result.json');
    if (existsSync(file)) result = JSON.parse(readFileSync(file, 'utf8')) as Result;
  }
  for (const s of result?.steps ?? []) console.log(`  ${s.name.padEnd(10)} ${s.exit === 0 ? 'pass' : s.exit === null ? 'stopped' : `exit ${s.exit}`}  ${s.seconds} s  ${s.command}`);
  // a job of stills built only for its pictures
  const built = result?.kind === 'test' && result.steps.some((s) => s.name === 'build' && s.exit === 0) && has('game-dist');
  if (built) {
    console.log(`bringing the painted build (${megabytes('game-dist')} MB)`);
    const dist = join(part, 'game-dist');
    await download('game-dist', dist);
    const store = process.env.LOOMVALE_BLOB_DIR;
    if (store) {
      const { linked, plain } = shareGameDist(dist, store);
      console.log(`one store for the machine: ${linked} files linked${plain ? `, ${plain} could not be and stay plain` : ''}`);
    }
  }
  // an empty folder the caller made gives way
  if (existsSync(out)) rmdirSync(out);
  if (outArg === undefined) writeFileSync(join(part, OWN), String(Date.now()));
  renameSync(part, out);
  if (outArg === undefined && result) {
    try {
      for (const old of dropOld(dirname(out), result.ref)) console.log(`removed an older result of ${result.ref}: ${old}`);
    } catch (e) {
      // the tidying never changes the run's answer
      console.log(`older results stay: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (built) console.log(`the painted build (${result?.painted} pictures): ${join(out, 'game-dist')}`);
  if (existsSync(join(out, 'stills'))) {
    console.log(`the stills: ${join(out, 'stills')}`);
    // the machine there has no ffmpeg, so a film comes home as its pictures; a pair's lie in `a` and `b`
    const scenes = existsSync(join(out, 'scenes.json')) ? (JSON.parse(readFileSync(join(out, 'scenes.json'), 'utf8')) as { name: string; film?: { fps?: number } }[]) : [];
    const filmRate = (name: string) => {
      const film = scenes.find((s) => s.name === name)?.film;
      return film && (film.fps ?? FILM_FPS);
    };
    for (const side of ['', 'a', 'b']) for (const line of filmsHome(join(out, 'stills', side), filmRate)) console.log(line);
  }
  const v = verdict(run, result);
  const bad = result?.steps.find((s) => s.exit !== 0);
  if (bad) {
    const log = join(out, `${bad.name}.log`);
    if (existsSync(log)) console.log(`the end of ${log}:\n${readFileSync(log, 'utf8').trimEnd().split('\n').slice(-30).join('\n')}`);
  }
  const minutes = ((Date.parse(run.updated_at) - Date.parse(run.created_at)) / 60_000).toFixed(1);
  console.log(`${v.line}${result ? ` (${result.ref} at ${result.sha.slice(0, 8)})` : ''}, ${minutes} minutes from start to end\nfiles: ${out}\n${run.html_url}`);
  return v.code;
}

/** In a folder this command named itself, with the time its files came; a folder named with --out has none. */
export const OWN = '.by-remote';
/** Removes a branch's results in `root` but the two brought last (an old run asked for again is the newest: it was wanted now), and says which went. Only folders with the mark: one named with --out may lie beside them and is somebody's to keep. */
export function dropOld(root: string, ref: string): string[] {
  const own = readdirSync(root).flatMap((name) => {
    const dir = join(root, name);
    // a folder still being filled is somebody's download
    if (name.endsWith('.part') || !existsSync(join(dir, OWN)) || !existsSync(join(dir, 'result.json'))) return [];
    try {
      const of = (JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')) as Result).ref;
      return of === ref ? [{ dir, at: Number(readFileSync(join(dir, OWN), 'utf8')) }] : [];
    } catch {
      return []; // a file cut short says nothing of its branch: it stays, and stops nothing
    }
  });
  const old = own.sort((a, b) => b.at - a.at).slice(2).map((r) => r.dir);
  for (const dir of old) rmSync(dir, { recursive: true, force: true });
  return old;
}

/** Where the files go. A folder that holds something is refused: an old result must never answer for a new run. */
function outDir(asked: string | undefined, id: string): string {
  const dir = resolve(process.env.INIT_CWD ?? '.', asked ?? join(git(['rev-parse', '--show-toplevel']), '.scratch/remote', id));
  if (existsSync(dir) && readdirSync(dir).length > 0) throw new Refused(`${dir} is not empty: name a new folder with --out`);
  return dir;
}

export async function main(argv: readonly string[]): Promise<number> {
  try {
    const ask = parseArgs(argv);
    // the folder is judged before a machine works for it
    if (ask.out) outDir(ask.out, '');
    const list = ask.do === 'send' && ask.stills ? sceneList(resolve(process.env.INIT_CWD ?? '.', ask.stills.scenes)) : [];
    process.chdir(git(['rev-parse', '--show-toplevel']));
    const repo = repoOf(git(['remote', 'get-url', 'origin']));
    if (!repo) throw new Refused('origin is not a repository on GitHub');
    let run = ask.do === 'send' ? await send(ask, repo, list) : await again(3, 5000, () => look(repo, ask.run));
    if (!isRemoteRun(run)) throw new Refused(`${run.html_url} is not a run of pnpm remote`);
    console.log(run.html_url);
    if (ask.do === 'send' && !ask.wait) {
      console.log(`sent, no answer yet. Bring it with: pnpm remote get ${run.id} --wait`);
      return 0;
    }
    if (run.status !== 'completed') {
      if (!ask.wait) throw new Refused(`the run is ${run.status}: ask again later, or add --wait`);
      run = await waitFor(repo, run.id, ask.maxMinutes);
    }
    return await bring(repo, run, ask.out);
  } catch (e) {
    console.error(`${e instanceof Refused ? 'refused' : 'COULD NOT RUN (this is not a pass)'}: ${e instanceof Error ? e.message : String(e)}`);
    return COULD_NOT_RUN;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
