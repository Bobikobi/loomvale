/**
 * The frame-time gate (queue frame-time-gate, step 2): does a change make the game's frames slower than develop's?
 *
 *   E2E_GPU=1|E2E_SOFT=1 pnpm frame:gate --base <dist of develop> --head <dist of the change> [--runs 3] [--scenes town-noon,town-noon-sky,town-night,town-dusk,woods-torch-night,camp-night,meadow-wind,cross-valley,town-rain] [--only-scenes]
 *
 * `--scenes` walks each named scene (tools/src/feel-scenes.ts: a place, an hour, a light, a fixed route) in turn, judged one by one: its lines, a hitch line (frames over 33 ms a minute and
 * frames over 50 ms, base against head, information only) and its verdict; the exit code is the worst of them (3 over 1 over 0). The default is `town-noon`, the route the gate has always walked.
 * The gate adds scenes required by files changed against origin/develop and lists the files for each addition.
 * With `--only-scenes`, the first report line lists any required scenes skipped by the override.
 *
 * Records N runs of the fixed valley route (tools/src/feel-record.ts) on each build, alternating base and head (base, head, base, head, ...) so a swing of
 * the laptop's load lands on both. The p90 and p99 of the frame interval are read by clip-gate-feel.ts's own `checkFeel` (imported, not copied). FAIL when the
 * median p90 of head is over the base's by more than max(1.0 ms, the spread of the base's p90 over its runs), or the same for the p99 with max(2.0 ms, spread).
 * The absolute bar of #1402 (p90 16.7, p99 33, none over 50 ms) prints as an information line and fails nothing until the manager turns it on:
 * `ABSOLUTE_BAR_FAILS`, one constant.
 *
 * Exit codes: 0 pass, 1 fail, 2 bad use, 3 the browser or the route failed, or a run's load was over 3 (its milliseconds are withheld, its counters print): never a silent pass.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { median } from '../../game/e2e/frame-pace';
import { checkFeel, hitchesOf, type FeelLog } from './clip-gate-feel';
import { b6Fails, b6Lines, b6Of, medianRows, type RowStat } from './b6-rows';
import { counterText, countersOf, msProof, MS_PROOF_LOAD, MS_PROOF_RUNS, powerSource, withheld, type Counters } from './feel-counters';
import { FeelRunError, recordFeel } from './feel-record';
import { DEFAULT_SCENE, SCENES, parseScenes, type Scene } from './feel-scenes';
import { scenePlan } from './frame-gate-scenes';
import { changedPaths } from './test-changed';

/** The manager turns this on when the absolute bar (16.7 / 33 / 50 ms) should fail a build too. */
export const ABSOLUTE_BAR_FAILS = false;
/** The absolute bar of #1402 (clip-gate-feel.ts feel-frame-time), printed as information. */
export const ABSOLUTE_BAR = { p90_ms: 16.7, p99_ms: 33, over_50ms: 0 } as const;
/** The least a median may grow before it fails, ms, and the share of the base's own spread it may grow by. */
export const P90_FLOOR_MS = 1.0;
export const P99_FLOOR_MS = 2.0;

export interface RunStat {
  p50_ms: number;
  p90_ms: number;
  p99_ms: number;
  max_ms: number;
  over_50ms: number;
  /** the share of the frames over 33 ms, per cent (steadier than the p90 on a 60 Hz clock); absent from a stat that lacks it */
  over_33ms_pct?: number;
  load_avg: number;
}
/** What a run counted and cost beside its frame time (feel-counters.ts): information until the counter gate sets bars. Absent when the log carries none. */
export type Cost = Counters;
export type Outcome = (RunStat & { cost?: Cost; b6?: RowStat[] }) | { error: string };
/** The route a run walked: its start tile and turning. Base and head must have walked the same one. */
export type Route = { start_tile: unknown; mirrored: unknown };

/** The frame statistics of a log, read by clip-gate-feel's own frame-time line; an error when the log cannot be read as a real-time recording. */
export function statsOf(log: FeelLog | string): Outcome {
  const { feel } = checkFeel(typeof log === 'string' ? log : JSON.stringify(log));
  const raw = feel['feel-frame-time'] as RunStat | undefined;
  if (!raw) return { error: 'the log has no readable frame time (not a real-time recording, or too few frames)' };
  const parsed = typeof log === 'string' ? (JSON.parse(log) as FeelLog) : log;
  const cost = costOf(parsed);
  const b6 = b6Of(parsed);
  return { p50_ms: raw.p50_ms, p90_ms: raw.p90_ms, p99_ms: raw.p99_ms, max_ms: raw.max_ms, over_50ms: raw.over_50ms, ...(typeof raw.over_33ms_pct === 'number' ? { over_33ms_pct: raw.over_33ms_pct } : {}), load_avg: raw.load_avg, ...(cost ? { cost } : {}), ...(b6 ? { b6 } : {}) };
}

/** The cost of a log: its counters (feel-counters.ts), or undefined when it has none. */
export const costOf = (log: FeelLog): Cost | undefined => countersOf(log);

const med = (xs: readonly number[]): number => median([...xs].sort((a, b) => a - b));
const spread = (xs: readonly number[]): number => Math.max(...xs) - Math.min(...xs);

export interface Part {
  name: 'p90' | 'p99';
  base: number;
  head: number;
  delta: number;
  /** what the head's median may grow by: the floor, or the spread of the base's runs when that is larger */
  allowed: number;
  fail: boolean;
}

/** One percentile's verdict: head's median over base's by more than max(floor, base's own spread) fails. */
export function part(name: 'p90' | 'p99', base: readonly number[], head: readonly number[], floor: number): Part {
  const allowed = Math.max(floor, spread(base));
  const delta = med(head) - med(base);
  return { name, base: med(base), head: med(head), delta, allowed, fail: delta > allowed + 1e-9 };
}

export interface Verdict {
  /** 0 pass, 1 fail, 3 a run failed */
  code: 0 | 1 | 3;
  parts: Part[];
  lines: string[];
}

/** The gate's verdict from the runs' outcomes, in the order they were taken. A failed run on either side is exit 3, whatever the others say. */
export function judge(base: readonly Outcome[], head: readonly Outcome[], routes?: { base: readonly Route[]; head: readonly Route[] }, scene = 'valley route'): Verdict {
  const bad = [...base.map((o, i) => ['base', i, o] as const), ...head.map((o, i) => ['head', i, o] as const)].filter(([, , o]) => 'error' in o);
  if (bad.length > 0 || base.length === 0 || head.length === 0) {
    const lines = bad.map(([side, i, o]) => `${side} run ${i + 1} failed: ${(o as { error: string }).error}`);
    if (base.length === 0 || head.length === 0) lines.push('no runs on one side');
    return { code: 3, parts: [], lines: [...lines, 'FAIL (exit 3): a run did not record, so there is no verdict'] };
  }
  if (routes) {
    const all = [...routes.base, ...routes.head].map((r) => JSON.stringify([r.start_tile, r.mirrored]));
    if (new Set(all).size > 1) return { code: 3, parts: [], lines: [`the runs did not walk the same route (start tile and turning: ${[...new Set(all)].join(' vs ')}): a change that moves ground under the route cannot be compared on it`, 'FAIL (exit 3): no verdict'] };
  }
  const b = base as (RunStat & { cost?: Cost; b6?: RowStat[] })[];
  const h = head as (RunStat & { cost?: Cost; b6?: RowStat[] })[];
  // above the proof load the milliseconds are not reported (PERFORMANCE.md section 3): the counters are, and the verdict is "no verdict"
  const loaded = [...b.map((r, i) => ['base', i, r.load_avg] as const), ...h.map((r, i) => ['head', i, r.load_avg] as const)].filter(([, , l]) => !msProof(l));
  if (loaded.length > 0) {
    return {
      code: 3,
      parts: [],
      lines: [
        withheld(Math.max(...loaded.map(([, , l]) => l))),
        `runs over the load: ${loaded.map(([side, i, l]) => `${side} ${i + 1} (load ${l.toFixed(2)})`).join(', ')}`,
        ...costLines(b, h, scene),
        `FAIL (exit 3): no millisecond verdict above load ${MS_PROOF_LOAD}; run again on a quiet laptop (the night slot), the counters above stand`,
      ],
    };
  }
  const parts = [part('p90', b.map((r) => r.p90_ms), h.map((r) => r.p90_ms), P90_FLOOR_MS), part('p99', b.map((r) => r.p99_ms), h.map((r) => r.p99_ms), P99_FLOOR_MS)];
  const lines = parts.map((p) => `${p.name}: base median ${p.base.toFixed(2)} ms, head median ${p.head.toFixed(2)} ms, delta ${p.delta >= 0 ? '+' : ''}${p.delta.toFixed(2)} ms, allowed +${p.allowed.toFixed(2)} ms (runs: base ${b.map((r) => r[`${p.name}_ms`].toFixed(1)).join('/')}, head ${h.map((r) => r[`${p.name}_ms`].toFixed(1)).join('/')}) ${p.fail ? 'FAIL' : 'ok'}`);
  const hp90 = med(h.map((r) => r.p90_ms));
  const hp99 = med(h.map((r) => r.p99_ms));
  const hover = Math.max(...h.map((r) => r.over_50ms));
  const abs = hp90 <= ABSOLUTE_BAR.p90_ms && hp99 <= ABSOLUTE_BAR.p99_ms && hover <= ABSOLUTE_BAR.over_50ms;
  lines.push(`INFO absolute bar (p90 <= ${ABSOLUTE_BAR.p90_ms}, p99 <= ${ABSOLUTE_BAR.p99_ms}, none over 50 ms) on head: p90 ${hp90.toFixed(2)}, p99 ${hp99.toFixed(2)}, most frames over 50 ms in a run ${hover}: ${abs ? 'holds' : 'does not hold'}${ABSOLUTE_BAR_FAILS ? '' : ' (information only)'}`);
  // the share of frames over 33 ms beside the p90: on a 60 Hz clock the p90 is a step that flips when a tenth of the frames pass one vsync; the share does not
  if ([...b, ...h].every((r) => typeof r.over_33ms_pct === 'number')) lines.push(`INFO share of frames over 33 ms (beside the p90, medians over the runs, information only): base ${med(b.map((r) => r.over_33ms_pct!)).toFixed(1)} %, head ${med(h.map((r) => r.over_33ms_pct!)).toFixed(1)} %`);
  if (b.length < MS_PROOF_RUNS || h.length < MS_PROOF_RUNS) lines.push(`INFO fewer than ${MS_PROOF_RUNS} runs a side: these milliseconds are an indication, not proof (PERFORMANCE.md section 3)`);
  lines.push(...costLines(b, h, scene));
  const rows = medianRows(h.map((r) => r.b6));
  lines.push(...b6Lines(rows, scene, Math.max(...h.map((r) => r.load_avg))));
  const fail = parts.some((p) => p.fail) || (ABSOLUTE_BAR_FAILS && !abs) || b6Fails(rows);
  lines.push(fail ? 'FAIL: the change makes frames slower than the base' : 'PASS');
  return { code: fail ? 1 : 0, parts, lines };
}

/** What a run's hitches are (clip-gate-feel.ts `hitchesOf`). */
export type Hitch = NonNullable<ReturnType<typeof hitchesOf>>;

/** The INFO line of the hitches, base against head: the median over the runs of the frames over 33 ms a minute and of the frames over 50 ms. It fails nothing. */
export function hitchLine(base: readonly Hitch[], head: readonly Hitch[]): string {
  const side = (hs: readonly Hitch[]): string => (hs.length === 0 ? '-' : `${med(hs.map((h) => h.over_33_per_min)).toFixed(1)} a minute / ${med(hs.map((h) => h.over_50ms)).toFixed(0)} over 50 ms`);
  return `INFO hitches (frames over 33 ms, frames over 50 ms; medians over the runs, information only): base ${side(base)}, head ${side(head)}`;
}

/** The INFO lines of the cost beside the frame time, per scene (the default scene is the valley route): medians over the runs, base against head. They fail nothing, and they print at any load. */
export function costLines(base: readonly { cost?: Cost }[], head: readonly { cost?: Cost }[], scene = 'valley route'): string[] {
  const side = (rs: readonly { cost?: Cost }[]): Cost[] => rs.flatMap((r) => (r.cost ? [r.cost] : []));
  const b = side(base);
  const h = side(head);
  if (b.length === 0 && h.length === 0) return ['INFO cost: the logs carry no draw calls or heap (a recorder from before the cost was read)'];
  const m = (cs: readonly Cost[], k: keyof Cost, digits: number): string => {
    const xs = cs.flatMap((c) => (typeof c[k] === 'number' ? [c[k] as number] : []));
    return xs.length ? med(xs).toFixed(digits) : '-';
  };
  const rows: [string, keyof Cost, string, number][] = [
    ['draw calls a frame p50', 'draws_p50', '', 0],
    ['draw calls a frame p90', 'draws_p90', '', 0],
    ['draw calls a frame max', 'draws_max', '', 0],
    ['texture binds a frame p50', 'binds_p50', '', 0],
    ['texture binds a frame p90', 'binds_p90', '', 0],
    ['framebuffers made in the leg', 'fbo_made', '', 0],
    ['uploads in the leg', 'uploads', '', 0],
    ['uploaded in the leg', 'upload_mb', 'MB', 1],
    ['allocated a frame p50', 'alloc_kb_p50', 'kB', 0],
    ['allocated a frame p90', 'alloc_kb_p90', 'kB', 0],
    ['allocated in the leg', 'alloc_mb', 'MB', 1],
    ['JS heap at the start', 'heap_start_mb', 'MB', 1],
    ['JS heap peak', 'heap_max_mb', 'MB', 1],
    ['JS heap at the end', 'heap_end_mb', 'MB', 1],
  ];
  return [
    `INFO cost, scene ${scene} (information only, no bar until the counter gate sets one; true at any load):`,
    ...rows.filter(([, k]) => m(b, k, 0) !== '-' || m(h, k, 0) !== '-').map(([label, k, unit, d]) => `INFO   ${label}: base ${m(b, k, d)}${unit ? ` ${unit}` : ''}, head ${m(h, k, d)}${unit ? ` ${unit}` : ''}`),
  ];
}

interface Args {
  base: string;
  head: string;
  runs: number;
  /** the first side of each pair: `--head-first` swaps it, to test an order effect */
  headFirst: boolean;
  /** the requested scenes, in order (default: the town square at noon) */
  scenes: Scene[];
  /** whether `--scenes` was given: the scenes' lines then carry their names */
  named: boolean;
  onlyScenes: boolean;
}

export function parseArgs(argv: readonly string[]): Args | string {
  const a: Omit<Args, 'base' | 'head'> & Partial<Pick<Args, 'base' | 'head'>> = {
    runs: 3, headFirst: false, scenes: [SCENES[DEFAULT_SCENE]], named: false, onlyScenes: false,
  };
  const usage = 'usage: pnpm frame:gate --base <dist of develop> --head <dist of the change> [--runs 3] [--head-first] [--scenes a,b] [--only-scenes]';
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]!;
    const v = argv[i + 1];
    if (k === '--base' && v) a.base = resolve(argv[++i]!);
    else if (k === '--head' && v) a.head = resolve(argv[++i]!);
    else if (k === '--head-first') a.headFirst = true;
    else if (k === '--only-scenes') a.onlyScenes = true;
    else if (k === '--scenes' && v) {
      const scenes = parseScenes(argv[++i]!);
      if (typeof scenes === 'string') return `bad use: --scenes: ${scenes}\n${usage}`;
      a.scenes = scenes;
      a.named = true;
    }
    else if (k === '--runs' && v && Number.isInteger(Number(v)) && Number(v) >= 1) a.runs = Number(argv[++i]);
    else return `bad use: ${k}${v ? ` ${v}` : ''}\n${usage}`;
  }
  if (!a.base || !a.head) return `bad use: --base and --head are both needed\n${usage}`;
  for (const [side, dir] of [['base', a.base], ['head', a.head]] as const) if (!existsSync(join(dir, 'index.html'))) return `bad use: no index.html in the ${side} build ${dir}`;
  return a as Args;
}

export async function main(argv: readonly string[]): Promise<number> {
  const a = parseArgs(argv);
  if (typeof a === 'string') {
    console.error(a);
    return 2;
  }
  const { scenes, lines } = scenePlan(a.scenes, changedPaths(fileURLToPath(new URL('../..', import.meta.url))), a.onlyScenes);
  for (const line of lines) console.log(line);
  const named = a.named || scenes.length > 1;
  if (a.runs < MS_PROOF_RUNS) console.log('WARNING: fewer than 3 runs a side: the spread of the base is not a measure of the noise');
  console.log(`power: ${powerSource()} (a run above load ${MS_PROOF_LOAD} prints its counters and withholds its milliseconds)`);
  if (a.base === a.head) console.log('WARNING: --base and --head are the same directory (a develop-vs-develop proving run)');
  const codes: number[] = [];
  for (const scene of scenes) {
    if (named) console.log(`== scene ${scene.name}: ${scene.about} ==`);
    const base: Outcome[] = [];
    const head: Outcome[] = [];
    const routes = { base: [] as Route[], head: [] as Route[] };
    const hitches = { base: [] as Hitch[], head: [] as Hitch[] };
    for (let n = 1; n <= a.runs; n++) {
      const pair = [['base', a.base, base], ['head', a.head, head]] as const;
      for (const [side, dist, into] of a.headFirst ? [pair[1], pair[0]] : pair) {
        try {
          const log = await recordFeel({ dist, scene: scene.name, anyLoad: true, b6: true, label: `${named ? `${scene.name} ` : ''}${side} ${n}/${a.runs}` });
          const s = statsOf(log);
          into.push(s);
          routes[side].push({ start_tile: log.meta.start_tile, mirrored: log.meta.mirrored });
          const h = hitchesOf(log.frames);
          if (h) hitches[side].push(h);
          console.log(`[${side} ${n}/${a.runs}] ${'error' in s ? s.error : `${msProof(s.load_avg) ? `p50 ${s.p50_ms.toFixed(1)} p90 ${s.p90_ms.toFixed(1)} p99 ${s.p99_ms.toFixed(1)} over33 ${s.over_33ms_pct === undefined ? '-' : s.over_33ms_pct.toFixed(1) + '%'} max ${s.max_ms.toFixed(1)} over50 ${s.over_50ms}` : `ms withheld (over load ${MS_PROOF_LOAD})`} load ${s.load_avg}${s.cost ? `: ${counterText(s.cost)}` : ''}`}`);
        } catch (err) {
          into.push({ error: (err as Error).message });
          console.error(`[${side} ${n}/${a.runs}] FAILED: ${(err as Error).message}`);
          if (!(err instanceof FeelRunError)) throw err;
          // a failed run ends the gate: every later run would only repeat it on a laptop that cannot measure
          finish(base, head, routes, hitches, named ? scene.name : undefined);
          const rest = scenes.slice(scenes.indexOf(scene) + 1);
          if (rest.length > 0) console.log(`not walked: ${rest.map((r) => r.name).join(', ')} (the gate ended at the failed run above)`);
          return 3;
        }
      }
    }
    codes.push(finish(base, head, routes, hitches, named ? scene.name : undefined));
  }
  return codes.includes(3) ? 3 : codes.includes(1) ? 1 : 0;
}

function finish(base: readonly Outcome[], head: readonly Outcome[], routes: { base: readonly Route[]; head: readonly Route[] }, hitches: { base: readonly Hitch[]; head: readonly Hitch[] }, scene?: string): number {
  const v = judge(base, head, routes, scene);
  // the hitch line goes before the verdict's last line (PASS or FAIL), and only when the runs were read
  const lines = [...v.lines];
  if (v.code !== 3 && hitches.head.length > 0) lines.splice(lines.length - 1, 0, hitchLine(hitches.base, hitches.head));
  for (const l of lines) console.log(l);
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
