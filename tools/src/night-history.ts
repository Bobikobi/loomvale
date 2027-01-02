/**
 * The history that compares nights: which scene rose since the last night that had a verdict, and between which two builds.
 *
 *   pnpm night:history commit [--dist game/dist] [--commit SHA]          the full commit id of the build a night reads, or exit 3
 *   pnpm night:history add --night DIR [--commit SHA] [--history FILE] [--no-counters]
 *   pnpm night:history show SCENE [--history FILE] [--all]              one scene over the nights (develop's rows; --all: every pull request's too)
 *
 * `add` is the last step of tools/nightly-speed.sh. It writes one row a scene a run (tools/src/night-rows.ts) from the night's folder into one JSON-lines file that is in no public
 * tree (NIGHT_HISTORY, else `speed-history/history.jsonl` of the private record when it is checked out, else beside the night folders), and writes `history-report.md`.
 * A rise is more than 1 ms at p90 (the median of a night's counted runs, two at least), or a counter over the gate's own tolerance. A night without a verdict (load over 3, battery) is a
 * gap, never a zero and never a base. A changed scene definition (and for the counters a changed baseline row or recorder) starts a new series, and the report says so. It changes no bar.
 * So does a change to what a held sky's page does beside a player's (feel-scenes.ts `HELD_SKY_SINCE`), for every scene that holds the sky.
 *
 * A build holds no commit id of its own: `pnpm remote` writes it as `sha` in result.json, one folder above the build. Any other build needs `--commit`, and nothing is read from the
 * checkout: that is the tool's commit, not the build's. A night with no id is kept as `unknown` and compared with nothing.
 *
 * Exit codes: 0 no rise, 1 a rise, 2 bad use, 3 no commit id, or a file that cannot be read (no verdict, never a rise).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GATE_KEYS, readBaseline, rose, TOLERANCE, type Row as CounterRow } from './counter-gate';
import { HELD_SKY_SINCE, holdsSky, SCENES, type Scene, type SceneName } from './feel-scenes';
import { numbers, timesVoid, type NightRow } from './night-rows';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** A p90 that rose by more than this, ms, is a rise (EXECUTION item: "a rise of more than 1 ms at p90 names the commit range"). */
export const RISE_MS = 1;
const SHA = /^[0-9a-f]{40}$/;

/** The full commit id of the build at `dist`: what was said, or what `pnpm remote` wrote beside it. Throws rather than guess, and when the two disagree. */
export function commitOf(dist: string, said?: string): string {
  if (said !== undefined && !SHA.test(said)) throw new Error(`not a full commit id: ${said}`);
  let built: string | undefined;
  if (existsSync(dist)) {
    const result = join(dirname(realpathSync(dist)), 'result.json');
    if (existsSync(result)) {
      const sha = (JSON.parse(readFileSync(result, 'utf8')) as { sha?: unknown }).sha;
      if (typeof sha === 'string' && SHA.test(sha)) built = sha;
    }
  }
  if (said && built && said !== built) throw new Error(`the build says ${built}, the caller says ${said}`);
  const sha = built ?? said;
  if (!sha) throw new Error(`no commit id: ${dist} has no result.json beside it, so pass --commit <full id>`);
  return sha;
}

/** The id a night kept at its start (commit.txt), or the one said for a night that kept none. Throws when there is neither, or the two disagree. */
export function keptCommit(file: string, said?: string): string {
  const kept = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
  if (said && kept && said !== kept) throw new Error(`the night kept ${kept}, the caller says ${said}`);
  const sha = said ?? kept;
  if (!SHA.test(sha)) throw new Error(`no full commit id for this night: ${file} holds none, so pass --commit <full id>`);
  return sha;
}

const RECORDER = join(ROOT, 'tools', 'src', 'counter-record.ts');

const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 12);
/** A source without its comment lines and blank lines, so a reworded comment starts no new series. */
const code = (file: string): string => readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !/^(\/\/|\/\*|\*)/.test(l)).join('\n');

export interface Definitions { ms: (scene: string) => string; count: (scene: string, frames: number) => string }

/**
 * The day a held sky last changed its work in the build a night measured, read from that build's own tree: a build from before the mark has none (null), whatever the tool's
 * checkout holds, so an older build added after the mark stays in the old series. A night with no commit id, or one this clone does not hold, takes the tool's own day.
 */
export function heldSkySinceOf(commit: string, show: (path: string) => string = (path) => execFileSync('git', ['show', `${commit}:${path}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })): string | null {
  if (!SHA.test(commit)) return HELD_SKY_SINCE;
  try {
    return /HELD_SKY_SINCE = '([^']+)'/.exec(show('tools/src/feel-scenes.ts'))?.[1] ?? null;
  } catch {
    return HELD_SKY_SINCE;
  }
}

export function definitions(baseline = readBaseline(), recorder = code(RECORDER), heldSince: string | null = HELD_SKY_SINCE): Definitions {
  // a scene that holds the sky also carries the day its page last changed beside a player's: a new day is a new series
  const scene = (name: string): string => {
    const s = SCENES[name as SceneName] as Scene | undefined;
    return JSON.stringify(s ?? name) + (s && heldSince && holdsSky(s) ? `\nheld sky since ${heldSince}` : '');
  };
  return {
    ms: (name) => hash(scene(name)),
    count: (name, frames) => hash([scene(name), JSON.stringify(baseline?.scenes[name] ?? null), recorder, String(frames)].join('\n')),
  };
}

interface Figures {
  scene: string;
  load: number;
  load_end?: number;
  power?: string;
  start_tile?: [number, number];
  frames: number;
  main: { p50: number; p90: number; p99: number };
  gpu?: { p50: number; p90: number; p99: number };
  interval: { over_33ms_pct: number };
  worst_ms?: number;
  over50?: number;
  counters?: { draws_p50: number; draws_p90: number; binds_p50?: number; binds_p90?: number; fbo_made?: number; uploads?: number; upload_mb?: number };
}
interface SpeedLines { runs?: Figures[]; verdicts?: { scene: string; reason?: string }[] }
interface CounterGate { frames: number; scenes: Record<string, CounterRow>; each?: Record<string, CounterRow[]> }

const json = <T>(file: string): T | undefined => (existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined);

/**
 * Why the counts of a standing scene are no counts of that place, or undefined: a recorder without `viewFault` leaves her figure, and so the view, at the waking place
 * (public #1930), so every standing scene counts one picture.
 */
export const standingFault = (recorder: string): string | undefined => (recorder.includes('viewFault') ? undefined : 'the recorder left the view at the waking place (before #1930)');

export interface NightOf { night: string; dir: string; commit: string; rigVersion?: string; pr?: string; job?: string; counters?: boolean }

/** The rows of a night's folder: every timed run of speed-lines.json, every counted run of counter-gate.json. */
export function rowsOf(o: NightOf, defs: Definitions, placeFault: string | null = standingFault(readFileSync(RECORDER, 'utf8')) ?? null): NightRow[] {
  const base = (rig: string, scene: string) => ({ night: o.night, job: o.job ?? 'nightly-speed', rig, rig_version: o.rigVersion ?? 'unknown', commit: o.commit, pr: o.pr ?? 'develop', scene, side: 'night' });
  const rows: NightRow[] = [];
  const linesFile = join(o.dir, 'speed-lines.json');
  const lines = json<SpeedLines>(linesFile);
  const seen: Record<string, number> = {};
  for (const f of lines?.runs ?? []) {
    const why = timesVoid({ load_start: f.load, ...(f.load_end === undefined ? {} : { load_end: f.load_end }), ...(f.power ? { power: f.power } : {}) });
    rows.push({
      ...base('speed:lines', f.scene),
      series: defs.ms(f.scene),
      run: (seen[f.scene] = (seen[f.scene] ?? 0) + 1),
      ...(f.start_tile ? { start_tile: f.start_tile.join(',') } : {}),
      ...numbers({ load_start: f.load, load_end: f.load_end, frames: f.frames, main_p50: f.main.p50, main_p90: f.main.p90, main_p99: f.main.p99, gpu_p50: f.gpu?.p50, gpu_p90: f.gpu?.p90, gpu_p99: f.gpu?.p99, worst_ms: f.worst_ms, over33_pct: f.interval.over_33ms_pct, over50: f.over50 }),
      ...numbers({ ...f.counters }),
      times: why ? 'void' : 'counted',
      ...(why ? { times_why: why } : {}),
      counters: f.counters ? 'counted' : 'none',
      source: linesFile,
    });
  }
  // a scene that could not be walked has no run: it is kept as void with its reason, so it never reads as a pass
  for (const v of lines?.verdicts ?? []) {
    if (seen[v.scene]) continue;
    rows.push({ ...base('speed:lines', v.scene), series: defs.ms(v.scene), run: 0, times: 'void', counters: 'void', times_why: v.reason ?? 'no run', counters_why: v.reason ?? 'no run', source: linesFile });
  }
  const gateFile = join(o.dir, 'counter-gate.json');
  const gate = o.counters === false ? undefined : json<CounterGate>(gateFile);
  for (const [scene, median] of Object.entries(gate?.scenes ?? {})) {
    (gate!.each?.[scene] ?? [median]).forEach((counted, i) => {
      rows.push({
        ...base('counter:gate', scene),
        series: defs.count(scene, gate!.frames),
        // a gate file without each run gives its median alone, marked run 0
        run: gate!.each?.[scene] ? i + 1 : 0,
        frames: gate!.frames,
        ...numbers({ ...counted }),
        times: 'none',
        counters: placeFault ? 'void' : 'counted',
        ...(placeFault ? { counters_why: placeFault } : {}),
        source: gateFile,
      });
    });
  }
  return rows;
}

/** How many counted runs a night's milliseconds need: two of the three a night takes. */
export const MIN_TIMED_RUNS = 2;

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

/** A night's figure for one measure of a scene: the median of its counted rows, with their series and build. */
export interface Point { night: string; scene: string; commit: string; series: string; value?: number; why?: string }

export function pointOf(rows: readonly NightRow[], m: Measure): Point | undefined {
  const of = rows.filter((r) => r.rig === m.rig);
  const first = of[0];
  if (!first) return undefined;
  const state = m.rig === 'speed:lines' ? 'times' : 'counters';
  const counted = of.filter((r) => r[state] === 'counted').map((r) => r[m.key]).filter((v): v is number => v !== undefined);
  const enough = counted.length >= (m.rig === 'speed:lines' ? MIN_TIMED_RUNS : 1);
  const why = of.map((r) => r[`${state}_why`]).find(Boolean) ?? (counted.length ? `${counted.length} counted run` : undefined);
  return { night: first.night, scene: first.scene, commit: first.commit, series: first.series, ...(enough ? { value: median(counted) } : why ? { why } : {}) };
}

export interface Note {
  scene: string;
  what: string;
  kind: 'rise' | 'ok' | 'gap' | 'first' | 'new series';
  text: string;
  /** the base night's build and tonight's, for a rise */
  range?: [string, string];
}

export interface Measure {
  what: string;
  rig: 'speed:lines' | 'counter:gate';
  key: 'main_p90' | 'gpu_p90' | (typeof GATE_KEYS)[number]['key'];
  unit: string;
  up: (was: number, now: number) => boolean;
}

const msUp = (was: number, now: number): boolean => now - was > RISE_MS + 1e-9;
const MEASURES: readonly Measure[] = [
  { what: 'main p90', rig: 'speed:lines', key: 'main_p90', unit: ' ms', up: msUp },
  { what: 'GPU p90', rig: 'speed:lines', key: 'gpu_p90', unit: ' ms', up: msUp },
  ...GATE_KEYS.map((k): Measure => ({ what: k.label, rig: 'counter:gate', key: k.key, unit: '', up: (was, now) => rose(was, now, k.floor, 'tol' in k ? k.tol : TOLERANCE) })),
];

const short = (sha: string): string => sha.slice(0, 9);
const num = (v: number): string => String(Number(v.toFixed(2)));

/** What `night` came to against the last earlier night that had a value of the same series, a scene and a measure at a time. Only develop's rows are compared. */
export function compare(history: readonly NightRow[], night: string): Note[] {
  const notes: Note[] = [];
  const develop = history.filter((r) => r.pr === 'develop');
  for (const scene of new Set(develop.filter((r) => r.night === night).map((r) => r.scene))) {
    const rows = develop.filter((r) => r.scene === scene);
    const nights = [...new Set(rows.map((r) => r.night))].filter((n) => n < night).sort().reverse();
    for (const m of MEASURES) {
      const now = pointOf(rows.filter((r) => r.night === night), m);
      // a measure the scene never had a number for is no gap: most scenes are outside the counter gate
      if (!now || !rows.some((r) => r.rig === m.rig && r[m.key] !== undefined)) continue;
      const before = nights.map((n) => pointOf(rows.filter((r) => r.night === n), m)).find((p) => p?.value !== undefined && SHA.test(p.commit));
      const note = (kind: Note['kind'], text: string, range?: [string, string]) => notes.push({ scene, what: m.what, kind, text: `${scene}: ${m.what} ${text}`, ...(range ? { range } : {}) });
      if (now.value === undefined) note('gap', `no verdict tonight${now.why ? ` (${now.why})` : ''}: not compared`);
      else if (!SHA.test(now.commit)) note('gap', `${num(now.value)}${m.unit}: the build has no commit id, not compared`);
      else if (!before) note('first', `${num(now.value)}${m.unit}: no earlier night to compare with`);
      else if (before.series !== now.series) note('new series', `${num(now.value)}${m.unit}: the scene definition${m.rig === 'counter:gate' ? ', baseline or recorder' : ''} changed since ${before.night}, a new series starts`);
      else {
        const change = `${num(before.value!)} -> ${num(now.value)}${m.unit} since ${before.night}`;
        if (m.up(before.value!, now.value)) note('rise', `rose ${change}, between ${short(before.commit)} and ${short(now.commit)}`, [before.commit, now.commit]);
        else note('ok', change);
      }
    }
  }
  return notes;
}

/** One scene over the nights, a line a night: develop's rows, the void ones hidden and counted. */
export function showOf(history: readonly NightRow[], scene: string, all = false): string[] {
  const rows = history.filter((r) => r.scene === scene && (all || r.pr === 'develop'));
  const lines = [`${scene}: night, build, pull request | ${MEASURES.slice(0, 2).map((m) => m.what).join(', ')} ms | draws p50, binds p50 | void rows`];
  const keys = [...new Set(rows.map((r) => `${r.night}\t${r.commit}\t${r.pr}`))].sort();
  for (const key of keys) {
    const [night, commit, pr] = key.split('\t') as [string, string, string];
    const of = rows.filter((r) => r.night === night && r.commit === commit && r.pr === pr);
    const cell = (m: Measure): string => {
      const v = pointOf(of, m)?.value;
      return v === undefined ? '-' : num(v);
    };
    const voided = of.filter((r) => r.times === 'void' || r.counters === 'void').length;
    lines.push(`${night} ${short(commit)} ${pr} | ${cell(MEASURES[0]!)}, ${cell(MEASURES[1]!)} | ${cell(MEASURES[2]!)}, ${cell(MEASURES[4]!)} | ${voided}`);
  }
  return lines;
}

export type Run = (cmd: string, args: string[]) => string;
const run: Run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** The merged pull requests of `base..head`, one a line. A landing batch is opened into its members, which its own body lists as `#n title` lines. */
export function pullsBetween(base: string, head: string, sh: Run = run): string[] {
  if (base === head) return ['the same build on both nights: nothing landed between them, so this is the spread of the measure'];
  let subjects: string[];
  try {
    sh('git', ['merge-base', '--is-ancestor', base, head]);
    subjects = sh('git', ['log', '--first-parent', '--format=%s', `${base}..${head}`]).split('\n').filter(Boolean);
  } catch {
    return [`the range ${short(base)}..${short(head)} cannot be read here (a commit is missing, or the two builds are not on one line of history)`];
  }
  return subjects.flatMap((subject) => {
    const n = /\(#(\d+)\)$/.exec(subject)?.[1];
    if (!n) return [subject];
    if (!subject.startsWith('Batch landing')) return [`#${n} ${subject.replace(/\s*\(#\d+\)$/, '')}`];
    try {
      const members = (JSON.parse(sh('gh', ['pr', 'view', n, '--json', 'body'])) as { body: string }).body.split(/\r?\n/).filter((l) => /^#\d+ /.test(l));
      if (members.length > 0) return members;
    } catch {
      // the batch is still named below
    }
    return [`#${n} ${subject.replace(/\s*\(#\d+\)$/, '')} (its members could not be read)`];
  });
}

export function reportOf(night: string, notes: readonly Note[], pulls: (base: string, head: string) => string[]): string[] {
  const lines = [`# ${night} against the nights before it`, ''];
  const of = (kind: Note['kind']) => notes.filter((n) => n.kind === kind);
  const rises = of('rise');
  lines.push(rises.length ? `RISE: ${rises.length}` : of('ok').length ? 'No rise.' : 'Nothing could be compared.', '');
  const ranges = new Map<string, [string, string]>();
  for (const n of rises) {
    lines.push(`- ${n.text}`);
    ranges.set(n.range!.join('..'), n.range!);
  }
  for (const [range, [base, head]] of ranges) lines.push('', `In ${range}:`, ...pulls(base, head).map((l) => `- ${l}`));
  for (const kind of ['new series', 'gap', 'first', 'ok'] as const) if (of(kind).length) lines.push('', `${kind}:`, ...of(kind).map((n) => `- ${n.text}`));
  return lines;
}

export const readHistory = (file: string): NightRow[] => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as NightRow) : []);

/** A job's rows take the place of any it already had that night; the file is swapped in whole. */
export function addToHistory(file: string, rows: readonly NightRow[]): NightRow[] {
  const taken = new Set(rows.map((r) => `${r.night}\t${r.job}`));
  const all = [...readHistory(file).filter((r) => !taken.has(`${r.night}\t${r.job}`)), ...rows].sort((a, b) => a.night.localeCompare(b.night));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, all.map((r) => `${JSON.stringify(r)}\n`).join(''));
  renameSync(`${file}.new`, file);
  return all;
}

/** Where the history is: what the caller or NIGHT_HISTORY says, else the private record's file, else beside the night folders. */
export function historyFile(said: string | undefined, beside: string, record = process.env.LOOMVALE_RECORD_DIR ?? join(homedir(), 'Projects', 'loomvale-record')): string {
  if (said) return resolve(said);
  return existsSync(record) ? join(record, 'speed-history', 'history.jsonl') : join(beside, 'history.jsonl');
}

export function main(argv: readonly string[]): number {
  const usage = 'usage: pnpm night:history commit [--dist DIR] [--commit SHA] | add --night DIR [--commit SHA] [--history FILE] [--no-counters] | show SCENE [--history FILE] [--all]';
  const [verb, ...rest] = argv;
  const scene = verb === 'show' ? rest.shift() : undefined;
  const opts: Record<string, string> = {};
  const flags = new Set<string>();
  for (let i = 0; i < rest.length; i++) {
    const k = rest[i]!;
    if (k === '--no-counters' || k === '--all') flags.add(k);
    else if (['--dist', '--commit', '--night', '--history'].includes(k) && rest[i + 1] !== undefined) opts[k.slice(2)] = rest[++i]!;
    else {
      console.error(`bad use: ${k}\n${usage}`);
      return 2;
    }
  }
  if (!(verb === 'commit' || (verb === 'add' && opts.night) || (verb === 'show' && scene))) {
    console.error(usage);
    return 2;
  }
  const said = opts.history ?? process.env.NIGHT_HISTORY;
  if (verb === 'show') {
    for (const l of showOf(readHistory(historyFile(said, resolve('.scratch', 'nightly-speed'))), scene!, flags.has('--all'))) console.log(l);
    return 0;
  }
  if (verb === 'commit') {
    try {
      console.log(commitOf(resolve(opts.dist ?? join('game', 'dist')), opts.commit || undefined));
      return 0;
    } catch (err) {
      console.error(`night history: ${(err as Error).message}`);
      return 3;
    }
  }
  const dir = resolve(opts.night!);
  const kept = join(dir, 'commit.txt');
  let commit = 'unknown';
  try {
    commit = keptCommit(kept, opts.commit || undefined);
    writeFileSync(kept, `${commit}\n`);
  } catch (err) {
    console.error(`night history: ${(err as Error).message}`);
  }
  const night = basename(dir);
  let rigVersion = 'unknown';
  try {
    rigVersion = run('git', ['rev-parse', 'HEAD']).trim();
  } catch {
    // a tool outside a checkout
  }
  // before the rows: the build's own tree is read for its held-sky mark, and the range of a rise for its pull requests
  try {
    run('git', ['fetch', '--quiet', 'origin', 'develop']);
  } catch {
    // both are read from what this clone already holds
  }
  const history = addToHistory(historyFile(said, dirname(dir)), rowsOf({ night, dir, commit, rigVersion, counters: !flags.has('--no-counters') }, definitions(undefined, undefined, heldSkySinceOf(commit))));
  const notes = compare(history, night);
  const report = reportOf(night, notes, (base, head) => pullsBetween(base, head));
  writeFileSync(join(dir, 'history-report.md'), `${report.join('\n')}\n`);
  for (const l of report) console.log(l);
  return notes.some((n) => n.kind === 'rise') ? 1 : commit === 'unknown' ? 3 : 0;
}

/** Exit 1 means a rise and nothing else: a half-written file is no verdict. */
export function exitCodeOf(argv: readonly string[]): number {
  try {
    return main(argv);
  } catch (err) {
    console.error(`night history: ${err instanceof Error ? err.message : String(err)}`);
    return 3;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(exitCodeOf(process.argv.slice(2)));
