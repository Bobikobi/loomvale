/**
 * The two tools with a standard so far (public #1066, part 3): the grade pass and the animation gates. Each adapter says which ledger rows judge the
 * tool, and how a row becomes scored examples. CI uses the measured grade scores in the ledger and the clip gate numbers beside the standards.
 *
 *   .scratch/standards-local/grade-fixtures.json   local grids for independently rescoring the original grade verdicts
 *   clip-numbers.json     the gate numbers of each clip he saw, of each clip a gate failed, and of each clip the builder's eye refused
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { REPO_ROOT } from '../load';
import { STANDARDS_DIR, readStandard, recompute, type Adapter, type BlindSpot, type Example, type Recomputed } from './standard';
import { CLIP_SCORER, CLIP_THRESHOLD, failedGates, scoreClip, type ClipNumbers } from './clip-score';
import { GRADE_SCORER, TERM_BAND, gradeScore, gridFromBase64, readTerms, scoreGrids } from './grade-score';
import type { ToolId, VerdictRow } from './verdict';

export interface GradeFixture { result: string; target: string }
export interface GradeCtx { fixtures: Record<string, GradeFixture>; sha256?: string }

export const gradeFixturesPath = (dir: string = STANDARDS_DIR): string => join(
  resolve(dir) === join(REPO_ROOT, 'tools/standards') ? REPO_ROOT : dir,
  '.scratch/standards-local',
  'grade-fixtures.json',
);
export const clipNumbersPath = (dir: string = STANDARDS_DIR): string => join(dir, 'clip-numbers.json');

export function loadGradeCtx(dir: string = STANDARDS_DIR): GradeCtx {
  const p = gradeFixturesPath(dir);
  if (!existsSync(p)) return { fixtures: {} };
  const bytes = readFileSync(p);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const expected = readStandard('grade', dir)?.fixtures_sha256;
  if (expected !== undefined && sha256 !== expected) {
    throw new Error(`grade.json fixtures_sha256 mismatch for grade-fixtures.json: expected ${expected}, got ${sha256}`);
  }
  return { fixtures: (JSON.parse(bytes.toString('utf8')) as { fixtures: Record<string, GradeFixture> }).fixtures, sha256 };
}

/** The score of a fixture, from its two grids: what the scorer says of the picture he saw. */
export const scoreFixture = (f: GradeFixture): number => scoreGrids(gridFromBase64(f.result), gridFromBase64(f.target));

export const gradeAdapter: Adapter<GradeCtx> = {
  tool: 'grade',
  scorer: GRADE_SCORER,
  selects: (r: VerdictRow) => r.tool === 'grade' && r.subject === 'grade-light',
  examples: (row, ctx): Example[] => {
    const f = ctx.fixtures[row.id];
    const recorded = row.numbers?.['score'];
    const distance = f === undefined ? recorded : scoreFixture(f);
    if (distance === undefined) return [];
    if (recorded !== undefined && distance !== recorded) {
      throw new Error(`grade score mismatch for ${row.id}: ledger ${recorded}, scorer ${distance}`);
    }
    const reads = readTerms(row.numbers);
    return [{
      id: row.id, row: row.id, by: 'owner', label: row.what, score: gradeScore(distance, row.numbers),
      ...(reads === null ? {} : { ratios: Object.fromEntries(reads.map((r) => [r.term, r.ratio])) }),
    }];
  },
  findingDetail: ({ liked, mustFail }) => {
    const shown = (e: Example): string => `${e.id.split(':').pop()} ${e.score}`;
    const out = [`The look terms (ratio to the target on the full-resolution frame, band ${TERM_BAND * 100}%, one point per percentage point outside it) are part of the score.`];
    if (liked.length === 0) out.push('The live liked set for the grade is empty (the 29.11 liked rows were superseded by his 30.11 answers on the same pictures), so the threshold is STALE until a new liked frame exists.');
    const fresh = mustFail.filter((e) => e.id.endsWith('-1130'));
    if (fresh.length === 3) {
      const out1130 = (e: Example): string => {
        const off = Object.entries(e.ratios ?? {}).filter(([, v]) => Math.abs(v - 1) > TERM_BAND).map(([k, v]) => `${k} ${v}`);
        return `${e.id.split(':').pop()?.replace('-1130', '')} ${e.score}${off.length === 0 ? ' (every term inside the band)' : ` (outside: ${off.join(', ')})`}`;
      };
      out.push(`His 30.11 rejections (same pictures as the 29.11 yes): ${fresh.map(out1130).join('; ')}.`);
      out.push('The blurred distance alone passed day and sunset (10.64, 12.52 against 13.48); the terms catch sunset (hue spread, local contrast) and evening, not day: its frame is inside the band on every term, and his day words (shine on reflective objects, a shadow matched to the hour) are local, which global terms cannot read. Day is a known miss.');
      out.push('Next: the shadows check (#1075) and the shine work (#1076) bring numbers for the day; the grade standard takes them when they land.');
    } else out.push(`Rejected ${mustFail.map(shown).join(', ')}.`);
    return out.join(' ');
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
  findingDetail: ({ blindSpots, rows, unscored }) => {
    const unscoredIds = new Set(unscored.map((e) => e.row));
    const rejected = rows.filter((r) => r.verdict === 'rejected' && unscoredIds.has(r.id)).length;
    return `The gates separate liked clips from gate-failed clips. They cannot evaluate the owner's visual complaints: ${blindSpots.length} eye-rejected clips passed every gate. ${unscored.length} owner verdict rows are unscored, including ${rejected} rejections.`;
  },
};

/** The tools that have a standard; a third joins by an adapter here and a name in `TOOLS`. */
export const STANDARD_TOOLS: readonly ToolId[] = ['grade', 'clip-gates'];

export function recomputeTool(tool: ToolId, rows: readonly VerdictRow[], dir: string = STANDARDS_DIR): Recomputed {
  const prev = readStandard(tool, dir);
  if (tool === 'grade') {
    const ctx = loadGradeCtx(dir);
    return recompute(gradeAdapter, rows, prev, ctx, ctx.sha256);
  }
  if (tool === 'clip-gates') return recompute(clipAdapter, rows, prev, loadClipCtx(dir));
  throw new Error(`no standard is built for tool ${tool} yet (${STANDARD_TOOLS.join(', ')})`);
}
