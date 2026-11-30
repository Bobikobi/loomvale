/**
 * The two tools with a standard so far (public #1066, part 3): the grade pass and the animation gates. Each adapter says which ledger rows judge the
 * tool, and how a row becomes scored examples. The inputs that cannot come from the ledger itself (a picture's grid, a clip's gate numbers) live in two
 * files beside the standards, written by the backfill and by `pnpm verdict add`, so CI and another machine need no picture:
 *
 *   grade-fixtures.json   row id -> { result, target }  the 64 x 36 grids of the picture he saw and the look it was held to
 *   clip-numbers.json     the gate numbers of each clip he saw, of each clip a gate failed, and of each clip the builder's eye refused
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STANDARDS_DIR, readStandard, recompute, type Adapter, type BlindSpot, type Example, type Recomputed } from './standard';
import { CLIP_SCORER, CLIP_THRESHOLD, failedGates, scoreClip, type ClipNumbers } from './clip-score';
import { GRADE_SCORER, gridFromBase64, scoreGrids } from './grade-score';
import type { ToolId, VerdictRow } from './verdict';

export interface GradeFixture { result: string; target: string }
export interface GradeCtx { fixtures: Record<string, GradeFixture> }

export const gradeFixturesPath = (dir: string = STANDARDS_DIR): string => join(dir, 'grade-fixtures.json');
export const clipNumbersPath = (dir: string = STANDARDS_DIR): string => join(dir, 'clip-numbers.json');

export function loadGradeCtx(dir: string = STANDARDS_DIR): GradeCtx {
  const p = gradeFixturesPath(dir);
  return { fixtures: existsSync(p) ? ((JSON.parse(readFileSync(p, 'utf8')) as { fixtures: Record<string, GradeFixture> }).fixtures ?? {}) : {} };
}

/** The score of a fixture, from its two grids: what the scorer says of the picture he saw. */
export const scoreFixture = (f: GradeFixture): number => scoreGrids(gridFromBase64(f.result), gridFromBase64(f.target));

export const gradeAdapter: Adapter<GradeCtx> = {
  tool: 'grade',
  scorer: GRADE_SCORER,
  selects: (r: VerdictRow) => r.tool === 'grade' && r.subject === 'grade-light',
  examples: (row, ctx): Example[] => {
    // the score is computed from the stored grids, never read back from a number somebody typed
    const f = ctx.fixtures[row.id];
    if (f === undefined) return [];
    return [{ id: row.id, row: row.id, by: 'owner', label: row.what, score: scoreFixture(f) }];
  },
};

export interface ClipEntry extends ClipNumbers { /** where the numbers were read from, by kind of source */ from: string }
export interface ClipTable {
  /** a clip he saw, by the picture's basename without its extension */
  clips: Record<string, ClipEntry>;
  /** a clip one of the gates failed (the tool's own refusal) */
  gate_fails: Record<string, ClipEntry>;
  /** a clip the builder's eye refused that every gate passed */
  eye_fails: Record<string, ClipEntry & { why: string }>;
}
export interface ClipCtx { table: ClipTable }

export function loadClipCtx(dir: string = STANDARDS_DIR): ClipCtx {
  const p = clipNumbersPath(dir);
  const empty: ClipTable = { clips: {}, gate_fails: {}, eye_fails: {} };
  return { table: existsSync(p) ? { ...empty, ...(JSON.parse(readFileSync(p, 'utf8')) as Partial<ClipTable>) } : empty };
}

const stem = (name: string): string => name.replace(/\.[A-Za-z0-9]+$/, '');

export const clipAdapter: Adapter<ClipCtx> = {
  tool: 'clip-gates',
  scorer: CLIP_SCORER,
  fixedThreshold: CLIP_THRESHOLD,
  fixedRule: 'one: every gate within its limit; the limits are gates.py and footspeed.py, pinned by tools/test/standards.test.ts',
  // a clip is judged at the gates whichever route drew it
  selects: (r: VerdictRow) => r.subject === 'clip' && r.retired !== true,
  examples: (row, ctx): Example[] => {
    const out: Example[] = [];
    for (const s of row.shown) {
      const n = ctx.table.clips[stem(s.name)];
      if (n !== undefined) out.push({ id: `${row.id}#${stem(s.name)}`, row: row.id, by: 'owner', label: stem(s.name), score: scoreClip(n) });
    }
    return out;
  },
  extraMustFail: (ctx): Example[] =>
    Object.entries(ctx.table.gate_fails).map(([id, n]) => ({ id: `gate:${id}`, row: null, by: 'gate' as const, label: `${id} fails ${failedGates(n).map((g) => `gate ${g}`).join(' and ')}`, score: scoreClip(n) })),
  blindSpots: (ctx): BlindSpot[] =>
    Object.entries(ctx.table.eye_fails).map(([id, n]) => ({ id: `eye:${id}`, label: id, score: scoreClip(n), why: n.why })),
};

/** The tools that have a standard; a third joins by an adapter here and a name in `TOOLS`. */
export const STANDARD_TOOLS: readonly ToolId[] = ['grade', 'clip-gates'];

export function recomputeTool(tool: ToolId, rows: readonly VerdictRow[], dir: string = STANDARDS_DIR): Recomputed {
  const prev = readStandard(tool, dir);
  if (tool === 'grade') return recompute(gradeAdapter, rows, prev, loadGradeCtx(dir));
  if (tool === 'clip-gates') return recompute(clipAdapter, rows, prev, loadClipCtx(dir));
  throw new Error(`no standard is built for tool ${tool} yet (${STANDARD_TOOLS.join(', ')})`);
}
