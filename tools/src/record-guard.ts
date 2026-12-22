/**
 * The production records are kept in a private repo, and this holds new ones out of the public tree: against the base, a branch may add no data row
 * (`.json`, `.jsonl`) that carries somebody's words, a verdict with the pictures it was given on, or the prompt a picture was made with. Rows the base already holds do not fail,
 * nor does a row that moved inside its file.
 *
 * `PROMPT_FILES` still take prompts: their tools write them there today. The list only shrinks, one kind of record at a time.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Issue } from './load';
import { gitReader, runGit, type GitRun } from './decisions/base';

const WORDS = ['words', 'words_en'] as const;
export const PROMPT_FILES: readonly RegExp[] = [/^tools\/kit-gen\/drafts\.jsonl$/, /^tools\/kit-gen\/[a-z0-9-]+\.manifest\.jsonl$/, /^docs\/art\/wrong-draws\/library\.jsonl$/];
const MAY_HOLD = /"(?:words|words_en|prompt|shown)"\s*:/;

type Obj = Record<string, unknown>;
const said = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';

/** Every object of a JSON value, the value itself first. */
function* objects(v: unknown): Generator<Obj> {
  if (typeof v !== 'object' || v === null) return;
  if (!Array.isArray(v)) yield v as Obj;
  for (const x of Object.values(v)) yield* objects(x);
}

function parse(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; } // a broken file is another check's to name
}

/** The records of a file: what each one holds that is private, keyed by its whole text so that a moved row reads the same. */
export function privateRows(file: string, text: string): Map<string, { where: string; field: string }> {
  const out = new Map<string, { where: string; field: string }>();
  if (!MAY_HOLD.test(text)) return out;
  const lines = file.endsWith('.jsonl');
  const prompts = lines && !PROMPT_FILES.some((r) => r.test(file)); // a .json with a prompt is a spec a tool reads, not a record
  (lines ? text.split('\n') : [text]).forEach((line, i) => {
    if (!MAY_HOLD.test(line)) return;
    for (const o of objects(parse(line))) {
      const field = WORDS.find((k) => said(o[k])) ?? (prompts && said(o['prompt']) ? 'prompt' : said(o['verdict']) && Array.isArray(o['shown']) ? 'a verdict' : undefined);
      if (field === undefined) continue;
      out.set(JSON.stringify(o), { where: typeof o['id'] === 'string' ? o['id'] : lines ? `line ${i + 1}` : '', field });
    }
  });
  return out;
}

/** The data files that differ from the base, uncommitted and untracked ones too. */
function changedData(base: string, root: string, git: GitRun): string[] {
  const read = (args: string[]): string[] => (git(args, root)?.toString('utf8') ?? '').split('\0').filter((f) => /\.jsonl?$/.test(f));
  return [...new Set([...read(['diff', '--name-only', '-z', '--no-renames', '--diff-filter=d', base]), ...read(['ls-files', '--others', '--exclude-standard', '-z'])])].sort();
}

export function recordIssues(base: string | null, root: string, git: GitRun = runGit): Issue[] {
  if (base === null) return [];
  const files = changedData(base, root, git);
  const before = gitReader(base, files, root, git);
  const issues: Issue[] = [];
  for (const file of files) {
    const rows = privateRows(file, readFileSync(join(root, file), 'utf8'));
    if (rows.size === 0) continue;
    const old = privateRows(file, before.get(file) ?? '');
    const fresh = [...rows].filter(([text]) => !old.has(text)).map(([, r]) => r);
    for (const r of fresh.slice(0, 5)) {
      issues.push({ file, where: r.where, level: 'error', message: `a new row with ${r.field}: production records are kept in the private record repo, not here (AGENTS.md, "Where a record is written") [record-guard]` });
    }
    if (fresh.length > 5) issues.push({ file, where: '', level: 'error', message: `and ${fresh.length - 5} more new rows of that kind [record-guard]` });
  }
  return issues;
}
