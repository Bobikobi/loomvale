/**
 * What the public tree holds of a standard: `tools/standards/<tool>.json`, numbers alone. The threshold, and each example as the numbers its scorer
 * reads and the score it gives. No name, no id, no word of who said what: those are in the private production record, where the whole standard is built.
 *
 * `pnpm standards:recompute` writes these files from the record; `--check` (part of `pnpm verify`) needs no record: it scores every example again and
 * holds each set to its side of the threshold.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { CLIP_SCORER, CLIP_THRESHOLD, scoreClip, type ClipNumbers } from './clip-score';
import type { ClipTable, GradeCtx } from './adapters';
import { scoreFixture } from './adapters';
import { GRADE_SCORER, TERMS, gradeScore } from './grade-score';
import { STANDARDS_DIR, standardPath, type Standard } from './standard';
import type { ToolId, VerdictRow } from './verdict';

export type Numbers = Record<string, number>;
/** `miss`: the scorer puts it on the wrong side, and the standard says so */
export interface PublicExample { score: number; numbers: Numbers; miss?: true }
export interface PublicStandard {
  tool: ToolId;
  version: 2;
  scorer: string;
  pass: 'score<=threshold';
  threshold: number;
  separates: boolean;
  /** the settings a generating command starts from; numbers only */
  default_recipe: Numbers | null;
  liked: PublicExample[];
  must_fail: PublicExample[];
  /** results the scorer passes that an eye refused: what it cannot see */
  blind_spots: PublicExample[];
}

const SCORERS: Partial<Record<ToolId, { name: string; keys: readonly string[]; score: (n: Numbers) => number }>> = {
  grade: {
    name: GRADE_SCORER,
    keys: ['score', ...TERMS, ...TERMS.map((t) => `target_${t}`)],
    score: (n) => gradeScore(n['score'] as number, n),
  },
  'clip-gates': {
    name: CLIP_SCORER,
    keys: ['a_spread_after', 'a_bob_px', 'b_identity_max', 'c_upright_dev_max', 'e_close', 'e_step_max', 'g_art', 'g_need'],
    score: (n) => scoreClip(n as unknown as ClipNumbers),
  },
};

const scorerOf = (tool: ToolId): NonNullable<(typeof SCORERS)[ToolId]> => {
  const s = SCORERS[tool];
  if (s === undefined) throw new Error(`no scorer for ${tool}`);
  return s;
};

const TOP = ['tool', 'version', 'scorer', 'pass', 'threshold', 'separates', 'default_recipe', 'liked', 'must_fail', 'blind_spots'];

/** The numbers a scorer reads, in its own key order; anything else of the source is left behind. */
const only = (keys: readonly string[], from: object): Numbers =>
  Object.fromEntries(keys.flatMap((k) => { const v = (from as Record<string, unknown>)[k]; return typeof v === 'number' ? [[k, v]] : []; }));

export interface NumberSources { rows: readonly VerdictRow[]; grade: GradeCtx; clips: ClipTable }

/** The public numbers of a whole standard. An example whose numbers cannot be found stops it: a score with nothing behind it could not be checked. */
export function publicNumbers(s: Standard, src: NumberSources): PublicStandard {
  const { keys, name } = scorerOf(s.tool);
  const byId = new Map(src.rows.map((r) => [r.id, r]));
  const known = new Set(s.known_misses.map((m) => m.id));
  const find = (id: string): object | undefined => {
    if (s.tool === 'grade') {
      const numbers = byId.get(id)?.numbers;
      const f = src.grade.fixtures[id];
      return f === undefined ? numbers : { ...numbers, score: scoreFixture(f) };
    }
    if (id.startsWith('gate:')) return src.clips.gate_fails[id.slice(5)];
    if (id.startsWith('eye:')) return src.clips.eye_fails[id.slice(4)];
    return src.clips.clips[id.split('#')[1] ?? ''];
  };
  // a known miss the scorer reads right by now is a miss no more
  const examples = (list: readonly { id: string; score: number }[], right: (n: number) => boolean): PublicExample[] => list.map((e) => {
    const from = find(e.id);
    if (from === undefined) throw new Error(`${s.tool}: no numbers for ${e.id}`);
    return { score: e.score, numbers: only(keys, from), ...(known.has(e.id) && !right(e.score) ? { miss: true as const } : {}) };
  // by the numbers, so the order says nothing of what each one was
  }).sort((a, b) => a.score - b.score || (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  const passes = (n: number): boolean => n <= s.threshold;
  const recipe = s.default_recipe === null ? null : only(['blur'], s.default_recipe);
  return {
    tool: s.tool, version: 2, scorer: name, pass: 'score<=threshold', threshold: s.threshold, separates: s.separation.separates, default_recipe: recipe,
    liked: examples(s.liked, passes), must_fail: examples(s.must_fail, (n) => !passes(n)), blind_spots: examples(s.blind_spots, passes),
  };
}

/** What is wrong with a public standard, read with nothing but its scorer; an empty list is a good one. */
export function publicProblems(tool: ToolId, value: unknown): string[] {
  const { keys, name, score } = scorerOf(tool);
  const s = value as PublicStandard;
  const extra = Object.keys(s).filter((k) => !TOP.includes(k));
  if (extra.length > 0) return [`holds ${extra.join(', ')}: a public standard is numbers alone`];
  const p: string[] = [];
  if (s.tool !== tool || s.version !== 2) p.push(`is not version 2 of ${tool}`);
  if (s.scorer !== name) p.push(`scorer is not ${name}`);
  if (tool === 'clip-gates' && s.threshold !== CLIP_THRESHOLD) p.push(`threshold ${s.threshold} is not the gates' own ${CLIP_THRESHOLD}`);
  if (s.default_recipe !== null && Object.entries(s.default_recipe).some(([k, v]) => k !== 'blur' || typeof v !== 'number')) p.push('default_recipe holds more than the blur');
  if (s.liked.length === 0 && s.must_fail.length === 0) p.push('holds nothing: no liked and no must-fail example');
  const side = (set: 'liked' | 'must_fail' | 'blind_spots', right: (n: number) => boolean): void => s[set].forEach((e, i) => {
    const at = `${set}[${i}]`;
    const odd = [...Object.keys(e).filter((k) => !['score', 'numbers', 'miss'].includes(k)), ...Object.entries(e.numbers).filter(([k, v]) => !keys.includes(k) || typeof v !== 'number').map(([k]) => k)];
    if (odd.length > 0) { p.push(`${at} holds ${odd.join(', ')}: an example is its scorer's numbers alone`); return; }
    const now = score(e.numbers);
    // the same rounding as the standard's own file (three places)
    if (!(Math.abs(now - e.score) < 0.006)) p.push(`${at} is written ${e.score}, the scorer says ${now}`);
    if (right(e.score) === (e.miss === true)) p.push(`${at} scores ${e.score} against ${s.threshold}${e.miss === true ? ', which is no miss' : ' and is not marked a miss'}`);
  });
  side('liked', (n) => n <= s.threshold);
  side('must_fail', (n) => n > s.threshold);
  side('blind_spots', (n) => n <= s.threshold);
  const clean = s.liked.length > 0 && s.must_fail.length > 0 && ![...s.liked, ...s.must_fail].some((e) => e.miss === true);
  if (s.separates !== clean) p.push(`separates is ${s.separates}, the examples say ${clean}`);
  return p;
}

const text = (s: PublicStandard): string => {
  const list = (l: readonly PublicExample[]): string => (l.length === 0 ? '[]' : `[\n${l.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n ]`);
  const { liked, must_fail, blind_spots, ...head } = s;
  return `${JSON.stringify(head, null, 1).slice(0, -2)},\n "liked": ${list(liked)},\n "must_fail": ${list(must_fail)},\n "blind_spots": ${list(blind_spots)}\n}\n`;
};

export function readPublic(tool: ToolId, dir: string = STANDARDS_DIR): unknown {
  const path = standardPath(tool, dir);
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as unknown) : null;
}

/** Writes the file when its text changes; says whether it did. */
export function writePublic(s: PublicStandard, dir: string = STANDARDS_DIR): boolean {
  const path = standardPath(s.tool, dir);
  if (existsSync(path) && readFileSync(path, 'utf8') === text(s)) return false;
  writeFileSync(path, text(s));
  return true;
}
