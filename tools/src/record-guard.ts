/**
 * The production records are kept in a private repo, and this holds new ones out of the public tree: against the base, a branch may add no data row
 * (`.json`, `.jsonl`) that carries somebody's words, a verdict with the pictures it was given on, or the prompt a picture was made with. Rows the base already holds do not fail,
 * nor does a row that moved inside its file.
 *
 * A picks manifest takes new lines without their prompt, seed and note: those are written to the job files (`art/picks-home.ts`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PICKS_MANIFESTS, heldOf } from './art/picks-home';
import type { Issue } from './load';
import { gitReader, runGit, type GitRun } from './decisions/base';

const WORDS = ['words', 'words_en'] as const;
/** Files that moved to the private repo whole: a branch that brings one back (an old merge, a tool that still writes it) is refused by its path. */
export const MOVED: readonly RegExp[] = [/^tools\/standards\/(?!(?:grade|clip-gates)\.json$)/, /^tools\/src\/standards\/pick-verdicts\.json$/,
  /^tools\/kit-gen\/(?:pixellab|prune|pickers)\//, /^tools\/kit-gen\/pixellab-ledger\.jsonl$/,
  /^docs\/art\/(?:wrong-draws|race-stills|triage-2026-10-30|wave3|frames|loose-stones)\//, /^docs\/team\/HANDOFF_TEMPLATE\.md$/];
/** Read as they stand, and closed: their rows are written in the private repo from now on. */
export const CLOSED: ReadonlyMap<string, string> = new Map([
  ['tools/kit-gen/drafts.jsonl', 'run `pnpm art:drafts move`: it takes them to the private index and gives this file back as develop has it']]);
const MAY_HOLD = /"(?:words|words_en|prompt|shown|en)"\s*:/;
const MAY_HOLD_PICK = /"(?:words|words_en|prompt|shown|en|seed|note)"\s*:/;

type Obj = Record<string, unknown>;
const said = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';

/** Every object of a JSON value, the value itself first. */
function* objects(v: unknown): Generator<Obj> {
  if (typeof v !== 'object' || v === null) return;
  if (!Array.isArray(v)) yield v as Obj;
  for (const x of Object.values(v)) yield* objects(x);
}

/** The records of a file: what each one holds that is private, keyed by its id and what is private in it: a row that moved or gained a number reads the same. */
export function privateRows(file: string, text: string): Map<string, { where: string; field: string }> {
  const out = new Map<string, { where: string; field: string }>();
  const picks = PICKS_MANIFESTS.test(file);
  const mayHold = picks ? MAY_HOLD_PICK : MAY_HOLD;
  if (!mayHold.test(text)) return out;
  const lines = file.endsWith('.jsonl');
  const prompts = lines; // a .json with a prompt is a spec a tool reads, not a record
  (lines ? text.split('\n') : [text]).forEach((line, i) => {
    if (!mayHold.test(line)) return;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch { // what cannot be read cannot be cleared
      out.set(line, { where: lines ? `line ${i + 1}` : '', field: 'a private field that is not JSON' });
      return;
    }
    if (picks) {
      const held = heldOf(value as Obj);
      const line = value as Obj;
      const name = line['name'];
      if (Object.keys(held).length > 0) out.set(JSON.stringify([...['name', 'sprite', 'spec', 'draft', 'round', 'candidate'].map((k) => line[k]), held]), { where: typeof name === 'string' ? name : `line ${i + 1}`, field: `${Object.keys(held).join(', ')} (run \`pnpm art:picks move\`)` });
    }
    for (const o of objects(value)) {
      const field = WORDS.find((k) => said(o[k])) ?? (prompts && !picks && said(o['prompt']) ? 'prompt' : said(o['verdict']) && (Array.isArray(o['shown']) || said(o['en'])) ? 'a verdict' : undefined);
      if (field === undefined) continue;
      out.set(JSON.stringify([o['id'], o['words'], o['words_en'], o['prompt'], o['verdict'], o['en'], o['shown']]), { where: typeof o['id'] === 'string' ? o['id'] : lines ? `line ${i + 1}` : '', field });
    }
  });
  return out;
}

/** The files that differ from the base, uncommitted and untracked ones too; null when git could not say. */
function changedFiles(base: string, root: string, git: GitRun): string[] | null {
  const diff = git(['diff', '--name-only', '-z', '--no-renames', '--diff-filter=d', base], root);
  const others = git(['ls-files', '--others', '--exclude-standard', '-z'], root);
  if (diff === null || others === null) return null;
  return [...new Set(`${diff.toString('utf8')}\0${others.toString('utf8')}`.split('\0').filter((f) => f !== ''))].sort();
}

export function recordIssues(base: string | null, root: string, git: GitRun = runGit): Issue[] {
  if (base === null) return [];
  const changed = changedFiles(base, root, git);
  if (changed === null) return [{ file: 'tools/src/record-guard.ts', where: '', level: 'error', message: 'git could not list the files this branch changes, so new rows were not checked [record-guard]' }];
  const issues: Issue[] = changed.filter((f) => MOVED.some((r) => r.test(f))).map((file) => (
    { file, where: '', level: 'error', message: 'this file is kept in the private record repo: take it off the branch (git rm), its rows are written there (AGENTS.md, "Where a record is written") [record-guard]' }));
  const files = changed.filter((f) => /\.jsonl?$/.test(f) && !MOVED.some((r) => r.test(f)));
  const before = gitReader(base, files, root, git);
  for (const file of files) {
    const closed = CLOSED.get(file);
    if (closed !== undefined) {
      const had = new Set((before.get(file) ?? '').split('\n'));
      const added = readFileSync(join(root, file), 'utf8').split('\n').filter((l) => l.trim() !== '' && !had.has(l)).length;
      if (added > 0) issues.push({ file, where: '', level: 'error', message: `${added} new row${added === 1 ? '' : 's'}: this file takes none any more, ${closed} [record-guard]` });
      continue;
    }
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
