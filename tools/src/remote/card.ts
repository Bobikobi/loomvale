/**
 * `pnpm remote card`: the laptop half of a job on a rented machine with a graphics card (docs/team/REMOTE_RUNS.md).
 *
 *   pnpm remote card stills|test ...            the words `pnpm remote` takes for the same job
 *   pnpm remote card pixels [--beside B] [--scenes a,b] [--frames N] [--control | --controls N] [--freeze]
 *   pnpm remote card counters [--beside B] [--scenes a,b]
 *   pnpm remote card run [--beside B] -- <tracked file.ts> [args, with {dist} {beside} {out}]
 *   pnpm remote card --jobs FILE.json           many jobs on one machine: a list of such word lists
 *
 *   on every one: --ref B (the job's branch), --name N, --alone | --shared
 *   on the command line: --cap USD (the most this machine may cost), --minutes N (35), --side-by-side N (1), --out DIR, --dry
 *
 * The renting is not here. LOOMVALE_CARD_TOOL names a command outside the repository, called as
 * `<tool> <script.py> --out DIR --cap USD --minutes N [--dry]`: it rents a machine, runs the script, brings the machine's result folder into DIR
 * and destroys the machine. This half holds no account and no key, and sends only what origin already shows.
 *
 * Exit: 0 every job passed, a job's own code when one failed, 90 when any job has no answer. 90 is never a pass and never a red test.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readStills } from '../still-list';
import type { CardJob, CardStep, Plan } from './card-machine';
import { again, api, COULD_NOT_RUN, git, jobId, outDir, parseArgs, Refused, refusal, repoOf, verdict } from './cli';
import { commandsFor, type Result } from './runner';

export const CARD_KINDS = ['test', 'stills', 'pixels', 'counters', 'run'] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** What setting the machine up and bringing its files back take out of the minutes a machine is rented for. */
const RENT_SECONDS = 320;
const MAX_WIDTH = 6;
/** What counter:gate and pixel:compare leave with when a run did not record. */
const NO_VERDICT = 3;
const MACHINE = 'tools/src/remote/card-machine.ts';
const BOOT = 'tools/src/remote/card-boot.py';
const USAGE = `usage: pnpm remote card stills|test|pixels|counters|run ... --cap USD [--minutes 35] [--side-by-side N] [--out DIR] [--dry]
       pnpm remote card --jobs FILE.json --cap USD ...
       (docs/team/REMOTE_RUNS.md, "A rented card")`;

export interface JobAsk {
  kind: CardKind;
  name?: string;
  ref?: string;
  beside?: string;
  alone: boolean;
  /** what `pnpm remote test|stills` would have taken */
  remote?: Extract<ReturnType<typeof parseArgs>, { do: 'send' }>;
  /** the words of the repository's own tool, for pixels and counters */
  words: string[];
  /** run: the tracked file and what it is given */
  script?: string;
}

export interface CardAsk {
  jobs: JobAsk[] | { file: string };
  cap: number;
  minutes: number;
  width: number;
  out?: string;
  dry: boolean;
}

const bad = (why: string) => new Refused(`${why}\n${USAGE}`);

/** One job, from the words typed after `pnpm remote card`. */
export function parseJob(words: readonly string[]): JobAsk {
  const [kind, ...all] = words;
  if (!CARD_KINDS.includes(kind as CardKind)) throw bad(kind ? `no job is called ${kind}` : 'no job named');
  const dash = all.indexOf('--');
  const rest = dash < 0 ? [...all] : all.slice(0, dash);
  const tail = dash < 0 ? [] : all.slice(dash + 1);
  const take = (flag: string): string | undefined => {
    const i = rest.indexOf(flag);
    if (i < 0) return undefined;
    const v = rest[i + 1];
    if (v === undefined || v.startsWith('--')) throw bad(`${flag} needs a value`);
    rest.splice(i, 2);
    return v;
  };
  const has = (flag: string): boolean => {
    const i = rest.indexOf(flag);
    if (i >= 0) rest.splice(i, 1);
    return i >= 0;
  };
  const name = take('--name');
  if (name !== undefined && !/^[a-z0-9][a-z0-9-]{0,40}$/.test(name)) throw bad('--name is a short word of small letters, digits and hyphens');
  const alone = has('--alone');
  const shared = has('--shared');
  if (alone && shared) throw bad('--alone or --shared');
  // a test run takes every core, and a lane's own rig may walk in real time
  const solo = alone || (!shared && (kind === 'test' || kind === 'run'));
  if (tail.length > 0 && kind !== 'run') throw bad('-- is for run alone');

  if (kind === 'test' || kind === 'stills') {
    const no = rest.find((w) => ['--wait', '--out', '--max-minutes'].includes(w));
    if (no) throw bad(`${no} is not a word of a card job: the command waits, and --out goes to the whole run`);
    const remote = parseArgs([kind, ...rest]) as NonNullable<JobAsk['remote']>;
    return { kind, name, ref: remote.ref, beside: remote.stills?.beside, alone: solo, remote, words: [] };
  }
  const ref = take('--ref');
  const beside = take('--beside');
  const out: string[] = [];
  if (kind === 'run') {
    if (rest.length > 0) throw bad(`run does not take ${rest[0]}; the file and its words come after --`);
    const [script, ...args] = tail;
    if (!script || !/^[\w.@-][\w./@-]*\.[cm]?[jt]s$/.test(script) || script.split('/').includes('..')) throw bad('run needs a file of the repository after --, a .ts or .js');
    return { kind, name, ref, beside, alone: solo, words: args, script };
  }
  const scenes = take('--scenes');
  if (scenes !== undefined) {
    if (!/^[a-z0-9-]+(,[a-z0-9-]+)*$/.test(scenes)) throw bad('--scenes is a list of names, like a,b,c');
    out.push('--scenes', scenes);
  }
  if (kind === 'pixels') {
    for (const flag of ['--frames', '--controls']) {
      const v = take(flag);
      if (v === undefined) continue;
      if (!/^[1-9]\d{0,2}$/.test(v)) throw bad(`${flag} is a whole number`);
      out.push(flag, v);
    }
    for (const flag of ['--control', '--freeze']) if (has(flag)) out.push(flag);
  }
  if (rest.length > 0) throw bad(`${kind} does not take ${rest[0]}`);
  return { kind: kind as CardKind, name, ref, beside: beside ?? (kind === 'pixels' ? 'develop' : undefined), alone: solo, words: out };
}

export function parseCard(argv: readonly string[]): CardAsk {
  const dash = argv.indexOf('--');
  const rest = dash < 0 ? [...argv] : argv.slice(0, dash);
  const tail = dash < 0 ? [] : argv.slice(dash);
  const take = (flag: string): string | undefined => {
    const i = rest.indexOf(flag);
    if (i < 0) return undefined;
    const v = rest[i + 1];
    if (v === undefined || v.startsWith('--')) throw bad(`${flag} needs a value`);
    rest.splice(i, 2);
    return v;
  };
  const number = (flag: string, fallback: number, least: number, most: number): number => {
    const v = take(flag);
    const n = v === undefined ? fallback : Number(v);
    if (!(n >= least && n <= most)) throw bad(`${flag} is a number from ${least} to ${most}`);
    return n;
  };
  const cap = take('--cap');
  if (cap === undefined || !(Number(cap) > 0)) throw bad('--cap, the most this machine may cost in USD, is needed');
  const minutes = number('--minutes', 35, 10, 120);
  const width = number('--side-by-side', 1, 1, MAX_WIDTH);
  const out = take('--out');
  const file = take('--jobs');
  const i = rest.indexOf('--dry');
  if (i >= 0) rest.splice(i, 1);
  const common = { cap: Number(cap), minutes, width: Math.floor(width), out, dry: i >= 0 };
  if (file !== undefined) {
    if (rest.length > 0 || tail.length > 0) throw bad(`with --jobs the jobs are in the file, not on the line: ${[...rest, ...tail].join(' ')}`);
    return { ...common, jobs: { file } };
  }
  return { ...common, jobs: [parseJob([...rest, ...tail])] };
}

export function readJobs(text: string): JobAsk[] {
  const list: unknown = JSON.parse(text);
  if (!Array.isArray(list) || list.length === 0 || !list.every((j) => Array.isArray(j) && j.every((w) => typeof w === 'string'))) throw bad('the jobs file is a list of word lists, like [["counters","--ref","feat/x"]]');
  return (list as string[][]).map(parseJob);
}

export interface Placed {
  ask: JobAsk;
  ref: string;
  sha: string;
  beside?: string;
  scenes?: unknown[];
}

/** The plan the machine runs: each commit built once, and each job's steps as words for pnpm there. */
export function planFor(placed: readonly Placed[], width: number, now: Date, salt: () => string): Plan {
  const jobs: CardJob[] = placed.map(({ ask, ref, sha, beside, scenes }, n) => {
    const own = `{dist:${sha}}`;
    const other = beside ? `{dist:${beside}}` : undefined;
    const steps: CardStep[] = [];
    if (ask.kind === 'test') {
      const { steps: asked, files, stage } = ask.remote!;
      // the build is the plan's own, once a commit
      for (const c of commandsFor({ kind: 'test', steps: asked, files, stage })) if (c.name !== 'bundle' && c.name !== 'build') steps.push({ name: c.name, args: c.args, minutes: c.minutes ?? 10 });
    } else if (ask.kind === 'stills') {
      const s = ask.remote!.stills!;
      const frame = s.phone ? ['--phone'] : s.size ? ['--size', s.size] : [];
      steps.push({ name: 'stills', args: ['stills', '--dist', s.only ? other! : own, ...(other && !s.only ? ['--beside', other] : []), '--scenes', '{out}/scenes.json', '--out', '{out}/stills', ...frame], minutes: 30 });
    } else if (ask.kind === 'pixels') {
      // a is the base and b the change, as the tool names them
      steps.push({ name: 'pixels', args: ['pixel:compare', '--a', other!, '--b', own, '--out', '{out}/pixels', '--max-load', '999', ...ask.words], minutes: 40, blank: [NO_VERDICT] });
    } else if (ask.kind === 'counters') {
      steps.push({ name: 'counters', args: ['counter:gate', '--dist', own, '--json', '{out}/counters.json', ...ask.words], minutes: 15, blank: [NO_VERDICT] });
      // the reference is counted, not judged: the baseline is the branch's own
      if (other) steps.push({ name: 'counters-beside', args: ['counter:gate', '--dist', other, '--json', '{out}/counters-beside.json', ...ask.words], minutes: 15, blank: [NO_VERDICT], told: [1] });
    } else {
      const given = ask.words.map((w) => {
        if (w.includes('{beside}') && !other) throw bad('{beside} needs --beside');
        return w.replaceAll('{dist}', own).replaceAll('{beside}', other ?? '');
      });
      steps.push({ name: 'run', args: ['exec', 'tsx', ask.script!, ...given], minutes: 30 });
    }
    return {
      id: jobId(ref, now, salt()),
      dir: `${n + 1}-${ask.name ?? ask.kind}`,
      kind: ask.kind,
      ref,
      sha,
      needs: [...new Set([sha, ...(beside ? [beside] : [])])],
      alone: ask.alone,
      steps,
      scenes,
    };
  });
  return { builds: [...new Set(jobs.flatMap((j) => j.needs))], jobs, width };
}

/**
 * What the machine asks origin for: the plan's commits and no history, a fraction of a whole clone. A test job alone gets the history (still
 * without old files), since `test:changed` reads it back to where the branch left develop.
 */
export function fetchFor(plan: Plan): string[] {
  return plan.jobs.some((j) => j.kind === 'test')
    ? ['--no-tags', '--filter=blob:none', 'origin', ...plan.builds, '+refs/heads/develop:refs/remotes/origin/develop']
    : ['--no-tags', '--depth', '1', 'origin', ...plan.builds];
}

/** The one script the rental tool uploads: the plan, the machine's half and the set-up, all data in front of the code that reads it. */
export function scriptFor(plan: Plan, setup: { repo: string; node: string; pnpm: string; seconds: number }, machine: string, boot: string): string {
  const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
  return [
    '#!/usr/bin/env python3',
    'import base64 as _b, json as _j',
    `SETUP = _j.loads(_b.b64decode("${b64(JSON.stringify({ ...setup, fetch: fetchFor(plan).join(' ') }))}"))`,
    `FILES = {"card-machine.ts": "${b64(machine)}", "plan.json": "${b64(JSON.stringify(plan))}"}`,
    boot,
  ].join('\n');
}

/** What the jobs' results say together: the line of each, and the code to leave with. */
export function summary(plan: Plan, results: readonly (Result | undefined)[]): { code: number; lines: string[] } {
  const lines: string[] = [];
  let failed = 0;
  let unknown = false;
  plan.jobs.forEach((job, i) => {
    const result = results[i];
    const v = verdict({ conclusion: result?.exit === 0 ? 'success' : 'failure', head_branch: `card/${job.id}` }, result);
    lines.push(`${job.dir} (${job.ref} at ${job.sha.slice(0, 8)}): ${v.line}`);
    for (const s of result?.steps ?? []) lines.push(`  ${s.name.padEnd(18)} ${s.exit === 0 ? (s.why ?? 'pass') : s.exit === null ? (s.why ?? 'stopped') : `exit ${s.exit}`}  ${s.seconds} s`);
    if (v.code === COULD_NOT_RUN) unknown = true;
    else failed ||= v.code;
  });
  return { code: unknown ? COULD_NOT_RUN : failed, lines };
}

/** Each job's commit on origin, checked as `pnpm remote` checks it: only what anyone can already read goes to the machine. */
async function place(asks: readonly JobAsk[], repo: string, from: string): Promise<Placed[]> {
  const current = git(['branch', '--show-current']);
  const visibility = (await again(3, 5000, () => api<{ visibility: string }>(`repos/${repo}`))).visibility;
  const dirty = git(['status', '--porcelain']);
  const published = git(['for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/remotes/origin']) !== '';
  const head = (ref: string) => git(['ls-remote', 'origin', `refs/heads/${ref}`]).split(/\s+/)[0] || undefined;
  const there = (sha: string, path: string): boolean => {
    git(['fetch', '--quiet', 'origin', sha]);
    return git(['ls-tree', '--name-only', sha, '--', path]) !== '';
  };
  return asks.map((ask) => {
    const ref = ask.ref ?? current;
    const sha = ref ? head(ref) : undefined;
    const why = refusal({ visibility, dirty, ref, remoteSha: sha, local: ref === current ? git(['rev-parse', 'HEAD']) : undefined, published });
    if (why) throw new Refused(why);
    let beside: string | undefined;
    if (ask.beside) {
      beside = head(ask.beside);
      if (!beside) throw new Refused(`origin has no branch ${ask.beside}: push it first`);
    }
    const need = { test: undefined, stills: 'tools/src/painted-stills.ts', pixels: 'tools/src/pixel-compare.ts', counters: 'tools/src/counter-gate.ts', run: ask.script }[ask.kind];
    if (need && !there(sha!, need)) throw new Refused(`${ref} at ${sha!.slice(0, 8)} does not hold ${need}: commit and push it (the machine gets only what origin shows)`);
    if (ask.remote?.files.length) for (const file of ask.remote.files) if (!there(sha!, file)) throw new Refused(`not in ${ref} at ${sha!.slice(0, 8)}: ${file}`);
    let scenes: unknown[] | undefined;
    const list = ask.remote?.stills?.scenes;
    if (list) {
      try {
        scenes = readStills(JSON.parse(readFileSync(resolve(from, list), 'utf8')));
      } catch (e) {
        throw new Refused(`${list}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return { ask, ref, sha: sha!, beside, scenes };
  });
}

export async function cardMain(argv: readonly string[]): Promise<number> {
  let script: string | undefined;
  try {
    const ask = parseCard(argv);
    const from = process.env.INIT_CWD ?? '.';
    const asks = Array.isArray(ask.jobs) ? ask.jobs : readJobs(readFileSync(resolve(from, ask.jobs.file), 'utf8'));
    const tool = process.env.LOOMVALE_CARD_TOOL;
    if (!tool) throw new Refused('no rental tool: LOOMVALE_CARD_TOOL names the command that rents a machine (docs/team/REMOTE_RUNS.md)');
    process.chdir(git(['rev-parse', '--show-toplevel']));
    const repo = repoOf(git(['remote', 'get-url', 'origin']));
    if (!repo) throw new Refused('origin is not a repository on GitHub');
    const placed = await place(asks, repo, from);
    const plan = planFor(placed, ask.width, new Date(), () => randomBytes(2).toString('hex'));
    const node = readFileSync('.nvmrc', 'utf8').trim().replace(/^v/, '').split('.')[0]!;
    const pnpm = (JSON.parse(readFileSync('package.json', 'utf8')) as { packageManager: string }).packageManager.split('+')[0]!;
    const out = outDir(ask.out, `card-${plan.jobs[0]!.id}`);
    script = join(mkdtempSync(join(tmpdir(), 'loomvale-card-')), 'card.py');
    writeFileSync(script, scriptFor(plan, { repo, node, pnpm, seconds: ask.minutes * 60 - RENT_SECONDS }, readFileSync(MACHINE, 'utf8'), readFileSync(BOOT, 'utf8')));
    for (const j of plan.jobs) console.log(`card ${j.dir}: ${j.ref} at ${j.sha.slice(0, 8)}`);
    mkdirSync(out, { recursive: true });
    const r = spawnSync(tool, [script, '--out', out, '--cap', String(ask.cap), '--minutes', String(ask.minutes), ...(ask.dry ? ['--dry'] : [])], { stdio: 'inherit' });
    if (r.error) throw new Error(`the rental tool did not start: ${r.error.message}`);
    if (ask.dry) return r.status === 0 ? 0 : COULD_NOT_RUN;
    const results = plan.jobs.map((j) => {
      const file = join(out, j.dir, 'result.json');
      try {
        return JSON.parse(readFileSync(file, 'utf8')) as Result;
      } catch {
        return undefined; // missing, or cut off while it was written: this job alone has no answer
      }
    });
    const s = summary(plan, results);
    console.log(`${s.lines.join('\n')}\nfiles: ${out}`);
    if (r.status !== 0) {
      console.error(`the rental tool ended with ${r.status ?? r.signal}: read its last lines, a machine may still run and cost money`);
      return s.code || COULD_NOT_RUN;
    }
    return s.code;
  } catch (e) {
    console.error(`${e instanceof Refused ? 'refused' : 'COULD NOT RUN (this is not a pass)'}: ${e instanceof Error ? e.message : String(e)}`);
    return COULD_NOT_RUN;
  } finally {
    if (script) rmSync(resolve(script, '..'), { recursive: true, force: true });
  }
}
