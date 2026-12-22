/**
 * The verdict ledger (public #1066, part 1): one row per verdict the owner gave on something a tool made - a hub card, a word in
 * chat, a note on the lands page - with what was shown, liked / best / accepted / rejected, his words, the tool that made it and,
 * when the shown picture is a draft of `tools/kit-gen/drafts.jsonl`, that draft's recipe. `tools/standards/<tool>.json` is built from
 * these rows (`standard.ts`, `public-numbers.ts`): the liked ones are the bar, the rejected ones the must-fail set.
 *
 * The ledger is `standards/verdicts.jsonl` of the private production record, append-only, like the drafts index. A later word that changes an earlier one is a new row with `supersedes`; a row is never edited. Nothing here
 * invents: a recipe is joined from a draft only when the shown picture IS that draft (same sha256), a tool is named only by the rule table of
 * `backfill.ts`, and a field the source does not hold stays null.
 *
 * A row carries no path of one person's machine: a shown picture is its basename and its sha256, never a path.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { inRecord } from '../record-home';
import { PRIVATE_RULES } from '../private-strings';
import { INDEX_PATH, foldIndex, parseIndex, type Draft } from '../art/drafts';

/** The ledger's file, in the private production record (`record-home.ts`); a machine without the record gets one line. */
export const ledgerPath = (): string => join(process.env['VERDICT_STANDARDS_DIR'] ?? inRecord('the verdict ledger', 'standards'), 'verdicts.jsonl');

export const SOURCES = ['chat', 'hub', 'lands'] as const;
export type Source = (typeof SOURCES)[number];

/** What kind of thing was judged: the standards are per kind and per tool. */
export const SUBJECTS = ['land-mend-join', 'grade-light', 'clip', 'object-kit', 'ui-hud', 'land-draw', 'other'] as const;
export type Subject = (typeof SUBJECTS)[number];

/** liked: he said yes to it as it stands; best: he picked it from several; accepted: he chose that option or a ruling; rejected: no, or "needs work". */
export const VERDICTS = ['liked', 'best', 'accepted', 'rejected'] as const;
export type Verdict = (typeof VERDICTS)[number];

/** The tools a row may name. A tool outside the list is refused, so a typo cannot open a standard of its own; `retired` ones keep their rows as history. */
export const TOOLS = {
  grade: { retired: false, what: 'the valley grade pass (Lab distance to the picked targets)' },
  'clip-gates': { retired: false, what: 'the animation gates a, b, c, e, g (tools/anim/prod)' },
  'land-seam': { retired: false, what: 'land mend and frame join (the seam bar)' },
  'gemini-land': { retired: false, what: 'Gemini land draws (prompt recipes)' },
  'kit-size': { retired: false, what: 'the kit object sizes table' },
  pixellab: { retired: false, what: 'PixelLab draws' },
  gemini: { retired: false, what: 'Gemini image draws, any subject' },
  gpt: { retired: false, what: 'ChatGPT image draws' },
  script: { retired: false, what: 'a picture made by script or engine with no drawing model' },
  qwen: { retired: true, what: 'Qwen image (retired)' },
  'stable-diffusion': { retired: true, what: 'SD and FLUX (retired)' },
  'door-3d': { retired: true, what: 'the 3D door (out of the game until the owner reopens it)' },
} as const satisfies Record<string, { retired: boolean; what: string }>;
export type ToolId = keyof typeof TOOLS;

export interface ShownRef {
  /** the file's basename, never a path */
  name: string;
  sha256?: string;
  /** the 16-hex id of the draft in `drafts.jsonl` this picture is, when it is one */
  draft?: string;
}

export interface Recipe {
  draft: string;
  route: string | null;
  recipe: string | null;
  model: string | null;
  model_version: string | null;
  seed: number | null;
  denoise: number | null;
  canvas: [number, number] | null;
  ramps: string[] | null;
  prompt: string | null;
  prompt_sha256: string | null;
}

export interface VerdictRow {
  /** stable and unique: `hub:<card>:<pick>`, `lands:<time>:<n>`, `chat:<hash>`; a backfill derives it from the source, so a rerun adds nothing */
  id: string;
  /** local time of the verdict, `YYYY-MM-DDTHH:MM:SS` */
  at: string;
  source: Source;
  subject: Subject;
  verdict: Verdict;
  /** what was judged, in a few words (a card title, a pick) */
  what: string;
  /** his own words about it, as written or as the manager quoted them; empty when he gave none */
  words: string;
  /** an English rendering of `words` when he wrote Hebrew; set by the backfill from its curated tables, never machine-made */
  words_en?: string;
  shown: ShownRef[];
  /** the tool that made it (`TOOLS`), or null when no rule names one */
  tool: ToolId | null;
  /** true when the tool is retired: the row is history and calibrates nothing; its `tool` is then null and `was` names the retired tool */
  retired?: true;
  was?: ToolId;
  /** the scorer's grouping: the hour of a grade, the motion and view of a clip; free text, set by the standard's own kind */
  context?: string;
  /** the full recipe of the drawn picture, joined from a draft by sha256; for a non-draft tool, the settings the row's tool holds (the grade row) */
  recipe?: Recipe | Record<string, unknown> | null;
  /** measured numbers that came with the verdict */
  numbers?: Record<string, number>;
  /** the id of an earlier row this one replaces (a later word changes it) */
  supersedes?: string;
  /** history only: the answer was voided or replaced; kept so the story is whole, never put in a standard's sets */
  history?: true;
}

const ID = /^[a-z]+:[A-Za-z0-9._:-]+$/;
const AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const SHA = /^[0-9a-f]{64}$/;
const DRAFT = /^[0-9a-f]{16}$/;

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/** The problems of one row; an empty list is a good row. `known` is the ids already in the ledger. */
export function rowProblems(row: VerdictRow, known: ReadonlySet<string> = new Set()): string[] {
  const p: string[] = [];
  if (typeof row.id !== 'string' || !ID.test(row.id)) p.push(`id "${String(row.id)}" is not <kind>:<key>`);
  else if (known.has(row.id)) p.push(`id ${row.id} is already in the ledger`);
  if (typeof row.at !== 'string' || !AT.test(row.at)) p.push(`at "${String(row.at)}" is not YYYY-MM-DDTHH:MM:SS`);
  if (!isOneOf(SOURCES, row.source)) p.push(`source "${String(row.source)}" is not one of ${SOURCES.join(', ')}`);
  if (!isOneOf(SUBJECTS, row.subject)) p.push(`subject "${String(row.subject)}" is not one of ${SUBJECTS.join(', ')}`);
  if (!isOneOf(VERDICTS, row.verdict)) p.push(`verdict "${String(row.verdict)}" is not one of ${VERDICTS.join(', ')}`);
  if (typeof row.what !== 'string' || row.what.trim() === '') p.push('what is empty');
  if (typeof row.words !== 'string') p.push('words is not a string');
  if (!Array.isArray(row.shown)) p.push('shown is not a list');
  else {
    for (const s of row.shown) {
      if (typeof s.name !== 'string' || s.name === '' || s.name.includes('/')) p.push(`shown name "${String(s.name)}" must be a basename`);
      if (s.sha256 !== undefined && !SHA.test(s.sha256)) p.push(`shown sha256 of ${s.name} is not 64 hex`);
      if (s.draft !== undefined && !DRAFT.test(s.draft)) p.push(`shown draft of ${s.name} is not 16 hex`);
    }
  }
  if (row.tool !== null && !(row.tool in TOOLS)) p.push(`tool "${String(row.tool)}" is not one of ${Object.keys(TOOLS).join(', ')} (or null)`);
  if (row.tool !== null && row.tool in TOOLS && TOOLS[row.tool].retired) p.push(`tool ${row.tool} is retired: the row keeps tool null, retired true and names it in "was"`);
  if (row.retired === true) {
    if (row.tool !== null) p.push('a retired row has tool null');
    if (row.was === undefined || !(row.was in TOOLS) || !TOOLS[row.was].retired) p.push('a retired row names its retired tool in "was"');
  } else if (row.was !== undefined) p.push('"was" belongs to a retired row only');
  if (row.supersedes !== undefined && !known.has(row.supersedes)) p.push(`supersedes ${row.supersedes}, which is not in the ledger`);
  for (const [k, v] of Object.entries(row.numbers ?? {})) if (typeof v !== 'number' || !Number.isFinite(v)) p.push(`numbers.${k} is not a finite number`);
  const text = JSON.stringify(row);
  for (const rule of PRIVATE_RULES) if (rule.pattern.test(text)) p.push(`the row holds ${rule.what}; the ledger may not (the rules of pnpm private)`);
  return p;
}

export function parseLedger(text: string): VerdictRow[] {
  return text.split('\n').filter((l) => l.trim() !== '').map((l, i) => {
    try {
      return JSON.parse(l) as VerdictRow;
    } catch {
      throw new Error(`verdicts ledger line ${i + 1} is not JSON`);
    }
  });
}

export function readLedger(path: string = ledgerPath()): VerdictRow[] {
  return existsSync(path) ? parseLedger(readFileSync(path, 'utf8')) : [];
}

/** The ledger's rows as a file: one line a row, a key order that does not move, so a rerun is a zero diff. */
export function rowLine(row: VerdictRow): string {
  const order: (keyof VerdictRow)[] = ['id', 'at', 'source', 'subject', 'verdict', 'what', 'words', 'words_en', 'shown', 'tool', 'retired', 'was', 'context', 'recipe', 'numbers', 'supersedes', 'history'];
  const o: Record<string, unknown> = {};
  for (const k of order) if (row[k] !== undefined) o[k] = row[k];
  return JSON.stringify(o);
}

export interface AppendResult { added: VerdictRow[]; same: string[]; changed: string[]; refused: { id: string; problems: string[] }[] }

/** Append the rows the ledger does not hold. A row whose id is there already is `same` (identical) or `changed` (not rewritten: say so with a `supersedes` row). */
export function appendRows(rows: readonly VerdictRow[], path: string = ledgerPath(), opts: { dryRun?: boolean } = {}): AppendResult {
  const have = new Map(readLedger(path).map((r) => [r.id, r]));
  const out: AppendResult = { added: [], same: [], changed: [], refused: [] };
  const lines: string[] = [];
  for (const row of rows) {
    const old = have.get(row.id);
    if (old) {
      (rowLine(old) === rowLine(row) ? out.same : out.changed).push(row.id);
      continue;
    }
    const problems = rowProblems(row, new Set(have.keys()));
    if (problems.length > 0) {
      out.refused.push({ id: row.id, problems });
      continue;
    }
    have.set(row.id, row);
    out.added.push(row);
    lines.push(rowLine(row));
  }
  if (lines.length > 0 && opts.dryRun !== true) {
    const lead = existsSync(path) && !readFileSync(path, 'utf8').endsWith('\n') && readFileSync(path, 'utf8') !== '' ? '\n' : '';
    appendFileSync(path, `${lead}${lines.join('\n')}\n`);
  }
  return out;
}

/* ---- joining a shown picture to what made it ---- */

export const sha256File = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

export interface DraftLookup {
  byId: ReadonlyMap<string, Draft>;
  /** sha256 of any of a draft's three files (raw, full, imported) to the draft's id */
  bySha: ReadonlyMap<string, string>;
}

export function loadDrafts(indexPath: string = INDEX_PATH): DraftLookup {
  const byId = foldIndex(parseIndex(readFileSync(indexPath, 'utf8')));
  const bySha = new Map<string, string>();
  for (const d of byId.values()) for (const f of Object.values(d.files ?? {})) if (f) bySha.set(f.sha256, d.id);
  return { byId, bySha };
}

export function recipeOf(d: Draft): Recipe {
  const prompt = typeof d.prompt === 'string' ? d.prompt : null;
  return {
    draft: d.id,
    route: d.route ?? null,
    recipe: d.recipe ?? null,
    model: d.model ?? null,
    model_version: d.model_version ?? null,
    seed: d.seed ?? null,
    denoise: d.denoise ?? null,
    canvas: (d.canvas as [number, number] | null | undefined) ?? null,
    ramps: d.ramps ?? null,
    prompt,
    prompt_sha256: prompt === null ? null : createHash('sha256').update(prompt).digest('hex'),
  };
}

/** A shown picture from a path (its sha256 is read when the file is there) or from a 16-hex draft id. */
export function shownRef(pathOrDraft: string, drafts?: DraftLookup): ShownRef {
  if (DRAFT.test(pathOrDraft)) return { name: `${pathOrDraft}.png`, draft: pathOrDraft };
  const ref: ShownRef = { name: basename(pathOrDraft) };
  if (existsSync(pathOrDraft)) {
    ref.sha256 = sha256File(pathOrDraft);
    const id = drafts?.bySha.get(ref.sha256);
    if (id !== undefined) ref.draft = id;
  }
  return ref;
}

/** The recipe of the first shown picture that is a draft, or null (never inferred from a name or a card's words). */
export function recipeFor(shown: readonly ShownRef[], drafts?: DraftLookup): Recipe | null {
  for (const s of shown) {
    const d = s.draft !== undefined ? drafts?.byId.get(s.draft) : undefined;
    if (d) return recipeOf(d);
  }
  return null;
}

/** The tool fields of a row: a live tool as `tool`, a retired one as `tool: null, retired: true, was`. */
export function retiredOr(tool: ToolId | null): { tool: ToolId | null; retired?: true; was?: ToolId } {
  if (tool !== null && tool in TOOLS && TOOLS[tool].retired) return { tool: null, retired: true, was: tool };
  return { tool };
}

/* ---- the command line ---- */

export function formatRow(r: VerdictRow): string {
  const tool = r.tool === null ? '-' : r.retired ? `${r.tool}(retired)` : r.tool;
  return `${r.at}  ${r.verdict.padEnd(8)} ${r.subject.padEnd(14)} ${tool.padEnd(12)} ${r.id}  ${r.what}${r.words === '' ? '' : `  | ${r.words.replace(/\s+/g, ' ').slice(0, 90)}`}`;
}

export function listRows(rows: readonly VerdictRow[], opts: { tool?: string; subject?: string; verdict?: string } = {}): VerdictRow[] {
  return rows.filter((r) => (opts.tool === undefined || r.tool === opts.tool) && (opts.subject === undefined || r.subject === opts.subject) && (opts.verdict === undefined || r.verdict === opts.verdict));
}

/** `pnpm verdict add --source chat|hub|lands --subject ... --verdict ... --words "..." --shown a,b [--tool id] [--what text] [--at time] [--context c] [--id id] [--numbers k=v,k=v] [--recipe JSON] [--supersedes id]` and `list [--tool id] [--subject s] [--verdict v]`. */
export function runCli(argv: readonly string[], ledger: string = ledgerPath(), drafts?: DraftLookup, now: () => string = () => new Date().toISOString().slice(0, 19)): { code: number; out: string } {
  const [cmd, ...rest] = argv;
  const flags = new Map<string, string>();
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i] as string;
    if (!a.startsWith('--')) return { code: 2, out: `unexpected "${a}"` };
    const next = rest[i + 1];
    if (next === undefined || next.startsWith('--')) flags.set(a.slice(2), '');
    else { flags.set(a.slice(2), next); i++; }
  }
  if (cmd === 'list') {
    const rows = listRows(readLedger(ledger), { tool: flags.get('tool'), subject: flags.get('subject'), verdict: flags.get('verdict') });
    return { code: 0, out: [...rows.map(formatRow), `${rows.length} rows`].join('\n') };
  }
  if (cmd !== 'add') return { code: 2, out: 'usage: pnpm verdict add --source chat|hub|lands --subject <kind> --verdict liked|best|accepted|rejected --words "..." --shown <paths or draft ids> [--tool <id>]\n       pnpm verdict list [--tool <id>] [--subject <kind>] [--verdict <v>]' };
  const need = (k: string): string | undefined => flags.get(k);
  const shown = (need('shown') ?? '').split(',').map((s) => s.trim()).filter((s) => s !== '').map((s) => shownRef(s, drafts));
  const at = need('at') ?? now();
  const words = need('words') ?? '';
  const tool = (need('tool') ?? null) as ToolId | null;
  const source = need('source') as Source;
  const row: VerdictRow = {
    id: need('id') ?? `${source}:${at.slice(0, 10)}:${createHash('sha256').update(`${at}|${need('subject')}|${need('verdict')}|${words}|${shown.map((s) => s.name).join(',')}`).digest('hex').slice(0, 10)}`,
    at,
    source,
    subject: need('subject') as Subject,
    verdict: need('verdict') as Verdict,
    what: need('what') ?? words.slice(0, 60),
    words,
    shown,
    ...retiredOr(tool),
    ...(need('context') !== undefined ? { context: need('context') as string } : {}),
    ...(need('numbers') !== undefined ? { numbers: Object.fromEntries((need('numbers') as string).split(',').map((kv) => { const [k, v] = kv.split('='); return [k as string, Number(v)]; })) } : {}),
    ...(need('supersedes') !== undefined ? { supersedes: need('supersedes') as string } : {}),
  };
  const recipe = recipeFor(shown, drafts);
  const suppliedRecipe = need('recipe');
  if (recipe !== null) {
    if (suppliedRecipe !== undefined) return { code: 2, out: '--recipe cannot replace a shown draft\'s recorded recipe' };
    row.recipe = recipe;
  } else if (suppliedRecipe !== undefined) {
    try {
      const fit: unknown = JSON.parse(suppliedRecipe);
      if (typeof fit !== 'object' || fit === null || Array.isArray(fit)) throw new Error();
      row.recipe = fit as Record<string, unknown>;
    } catch {
      return { code: 2, out: '--recipe expects a JSON object of recorded settings' };
    }
  }
  const res = appendRows([row], ledger);
  if (res.refused.length > 0) return { code: 1, out: `refused ${row.id}:\n- ${res.refused[0]?.problems.join('\n- ')}` };
  if (res.same.length > 0 || res.changed.length > 0) return { code: 1, out: `${row.id} is already in the ledger (a changed word is a new row with --supersedes)` };
  return { code: 0, out: `added ${row.id}${recipe === null ? '' : ` (recipe from draft ${recipe.draft})`}` };
}
