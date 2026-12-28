/**
 * A tool's standard (public #1066, part 3 and 4): `<tool>.json` in the private production record, built from the verdict ledger there. The public tree
 * holds its numbers alone (`public-numbers.ts`, `tools/standards/<tool>.json`): the threshold and the measured examples, with no name and no words.
 *
 *   liked        the owner's yes pictures (liked, best, accepted rows): the bar, with the score the scorer gives each;
 *   must_fail    his no's (rejected rows) and the tool's own gate failures: the scorer has to fail every one;
 *   threshold    between the worst liked and the best rejected; never moved to make a miss go away;
 *   default_recipe  the settings of the best liked result that beats the bar.
 *
 * A scorer that cannot separate the two sets is a finding, not a failure to hide: the standard says `separates: false`, and `recompute` prints
 * `SCORER MISS <tool> <row id>` for each verdict it cannot hold and exits 3. A miss written down in `known_misses` is printed `(known)` and does not
 * change the exit code, so the next new one is not buried under the old ones.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPO_ROOT } from '../load';
import { inRecord } from '../record-home';
import { type ToolId, type VerdictRow } from './verdict';

/** The public numbers. `VERDICT_STANDARDS_DIR` points the guards at another folder; the tests use it to see the refusal of a tool with no standard. */
export const STANDARDS_DIR = process.env['VERDICT_STANDARDS_DIR'] ?? join(REPO_ROOT, 'tools/standards');
/** The whole standards and the ledger they are built from: the record's, or the folder the variable names. A call that reads them stops with one line where there is no record. */
export const recordStandardsDir = (): string => process.env['VERDICT_STANDARDS_DIR'] ?? inRecord('the verdict ledger', 'standards');
export const standardPath = (tool: ToolId, dir: string = STANDARDS_DIR): string => join(dir, `${tool}.json`);

export interface Example {
  id: string;
  /** the ledger row the example comes from; null for the tool's own gate failures */
  row: string | null;
  /** owner: his verdict; gate: a clip the tool's own gate failed */
  by: 'owner' | 'gate';
  label: string;
  score: number;
  /** the look terms' ratios to the target, when the row carries them (the grade) */
  ratios?: Record<string, number>;
}

export interface BlindSpot { id: string; label: string; score: number; why: string }

export interface Standard {
  tool: ToolId;
  version: 1;
  scorer: string;
  /** lower is better; a result passes when its score is at most the threshold */
  pass: 'score<=threshold';
  threshold: number;
  threshold_rule: string;
  default_recipe: Record<string, unknown> | null;
  default_recipe_row: string | null;
  liked: Example[];
  must_fail: Example[];
  /** results the tool's own eye (not the owner) refused that the scorer passes: what the scorer cannot see */
  blind_spots: BlindSpot[];
  /** ledger rows that are no examples because no numbers came with them */
  unscored: { row: string; why: string }[];
  /** verdicts the scorer cannot hold, written down so they print `(known)` */
  known_misses: { id: string; why: string }[];
  separation: { worst_liked: number | null; best_rejected: number | null; margin: number | null; separates: boolean };
  finding: string;
  /** SHA-256 of the local grade grids, when available. */
  fixtures_sha256?: string;
}

export class StandardMissing extends Error {}

/** What a generating command reads of a standard: the public numbers hold all of it. */
export interface LoadedStandard {
  tool: ToolId;
  scorer: string;
  threshold: number;
  default_recipe: Record<string, unknown> | null;
  liked: { score: number }[];
  must_fail: { score: number }[];
}

/** The one-line refusal of a generating command that has no standard to load. */
export function requireStandard(tool: ToolId, dir: string = STANDARDS_DIR): LoadedStandard {
  const path = standardPath(tool, dir);
  if (!existsSync(path)) throw new StandardMissing(`standard missing: tools/standards/${tool}.json - run pnpm standards:recompute --tool ${tool} before ${tool} runs`);
  let s: LoadedStandard;
  try {
    s = JSON.parse(readFileSync(path, 'utf8')) as LoadedStandard;
  } catch {
    throw new StandardMissing(`standard unreadable: tools/standards/${tool}.json is not JSON - run pnpm standards:recompute --tool ${tool}`);
  }
  if (s === null || s.tool !== tool || !Number.isFinite(s.threshold) || !Array.isArray(s.liked) || !Array.isArray(s.must_fail)) {
    throw new StandardMissing(`standard malformed: tools/standards/${tool}.json has invalid tool, threshold or example sets - run pnpm standards:recompute --tool ${tool}`);
  }
  return s;
}

/* ---- what a tool contributes to its standard ---- */

export interface Adapter<Ctx> {
  tool: ToolId;
  scorer: string;
  /** a threshold the tool's code owns (the clip gates); otherwise it is placed between the two sets */
  fixedThreshold?: number;
  fixedRule?: string;
  /** the ledger rows that judge this tool's output */
  selects: (row: VerdictRow) => boolean;
  /** the scored examples of one row; empty when no numbers came with it (the row is then `unscored`) */
  examples: (row: VerdictRow, ctx: Ctx) => Example[];
  /** examples the tool makes itself: its own gate failures */
  extraMustFail?: (ctx: Ctx) => Example[];
  blindSpots?: (ctx: Ctx) => BlindSpot[];
  findingDetail?: (result: { liked: Example[]; mustFail: Example[]; margin: number | null; blindSpots: BlindSpot[]; rows: VerdictRow[]; unscored: Standard['unscored'] }) => string;
}

const LIKE = new Set(['liked', 'best', 'accepted']);
const r2 = (v: number): number => Math.round(v * 1000) / 1000;

/** A row a later row supersedes is history: it joins no set. */
export function liveRows(rows: readonly VerdictRow[]): VerdictRow[] {
  const gone = new Set(rows.map((r) => r.supersedes).filter((s): s is string => s !== undefined));
  return rows.filter((r) => r.history !== true && r.retired !== true && !gone.has(r.id));
}

export interface Recomputed { standard: Standard; misses: { id: string; why: string; known: boolean }[]; changed: boolean }

export function recompute<Ctx>(adapter: Adapter<Ctx>, allRows: readonly VerdictRow[], prev: Standard | null, ctx: Ctx, fixtureHash = prev?.fixtures_sha256): Recomputed {
  const rows = liveRows(allRows).filter(adapter.selects);
  const liked: Example[] = [];
  const mustFail: Example[] = [];
  const unscored: { row: string; why: string }[] = [];
  for (const row of rows) {
    const ex = adapter.examples(row, ctx);
    if (ex.length === 0) { unscored.push({ row: row.id, why: `${row.verdict}, no scorer numbers came with it` }); continue; }
    (LIKE.has(row.verdict) ? liked : mustFail).push(...ex);
  }
  mustFail.push(...(adapter.extraMustFail?.(ctx) ?? []));
  const byId = (a: Example, b: Example): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  liked.sort(byId);
  mustFail.sort(byId);

  const worstLiked = liked.length === 0 ? null : Math.max(...liked.map((e) => e.score));
  const bestRejected = mustFail.length === 0 ? null : Math.min(...mustFail.map((e) => e.score));
  let threshold: number;
  let rule: string;
  if (adapter.fixedThreshold !== undefined) {
    threshold = adapter.fixedThreshold;
    rule = adapter.fixedRule ?? 'fixed by the tool\'s own code';
  } else if (worstLiked !== null && bestRejected !== null && worstLiked < bestRejected) {
    threshold = r2((worstLiked + bestRejected) / 2);
    rule = 'midway between the worst liked score and the best rejected score';
  } else {
    // the sets overlap: the threshold stays where it was (or at the worst liked) and is never moved to make a miss go away
    threshold = prev?.threshold ?? worstLiked ?? 0;
    rule = prev?.threshold === undefined
      ? 'the worst liked score: there is no rejected result to place it against'
      : worstLiked === null
        ? 'STALE, kept from the last standard: no live liked result exists to place it against'
        : 'kept from the last standard: the sets no longer separate';
  }
  const known = new Map((prev?.known_misses ?? []).map((m) => [m.id, m.why]));
  const misses: { id: string; why: string; known: boolean }[] = [];
  for (const e of liked) if (e.score > threshold) misses.push({ id: e.id, why: `liked at ${e.score}, over the threshold ${threshold}`, known: known.has(e.id) });
  for (const e of mustFail) if (e.score <= threshold) misses.push({ id: e.id, why: `rejected at ${e.score}, within the threshold ${threshold}`, known: known.has(e.id) });
  const separation = {
    worst_liked: worstLiked,
    best_rejected: bestRejected,
    margin: worstLiked !== null && bestRejected !== null ? r2(bestRejected - worstLiked) : null,
    separates: misses.length === 0 && worstLiked !== null && bestRejected !== null,
  };

  // the default recipe: the best liked result that has one and beats the bar; the current one stays unless a better one comes
  const withRecipe = liked
    .map((e) => ({ e, row: rows.find((r) => r.id === e.row) }))
    .filter((x): x is { e: Example; row: VerdictRow } => x.row?.recipe !== undefined && x.row.recipe !== null && x.e.score <= threshold);
  let best = withRecipe.reduce<{ e: Example; row: VerdictRow } | null>((b, x) => (b === null || x.e.score < b.e.score ? x : b), null);
  const old = withRecipe.find((x) => x.row.id === prev?.default_recipe_row);
  if (old !== undefined && (best === null || old.e.score <= best.e.score)) best = old;

  const summary = separation.separates
    ? `separates: every liked result scores at most ${worstLiked}, every rejected one at least ${bestRejected} (margin ${separation.margin})`
    : misses.length > 0
      ? `does NOT separate: ${misses.length} verdict${misses.length === 1 ? '' : 's'} the scorer cannot hold (see known_misses and the SCORER MISS lines)`
      : 'cannot be tested yet: needs at least one liked and one rejected result with numbers';
  const blindSpots = adapter.blindSpots?.(ctx) ?? [];
  const detail = adapter.findingDetail?.({ liked, mustFail, margin: separation.margin, blindSpots, rows, unscored });

  const standard: Standard = {
    tool: adapter.tool,
    version: 1,
    scorer: adapter.scorer,
    pass: 'score<=threshold',
    threshold,
    threshold_rule: rule,
    default_recipe: best === null ? null : (best.row.recipe as Record<string, unknown>),
    default_recipe_row: best === null ? null : best.row.id,
    liked,
    must_fail: mustFail,
    blind_spots: blindSpots,
    unscored,
    known_misses: prev?.known_misses ?? [],
    separation,
    finding: detail ? `${summary}. ${detail}` : summary,
    ...(fixtureHash === undefined ? {} : { fixtures_sha256: fixtureHash }),
  };
  return { standard, misses, changed: prev === null || JSON.stringify(prev) !== JSON.stringify(standard) };
}

export function writeStandard(s: Standard, dir: string = recordStandardsDir()): string {
  const path = standardPath(s.tool, dir);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(s, null, 1)}\n`);
  return path;
}

export function readStandard(tool: ToolId, dir: string = recordStandardsDir()): Standard | null {
  const path = standardPath(tool, dir);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Standard) : null;
}
