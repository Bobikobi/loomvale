/**
 * decisions-file: a new entry of the decisions log is a file of its own, decisions/YYYY-MM-DD-<slug>.md, whose text
 * is exactly the entry as DECISIONS.md holds it, heading line included. Two pull requests that each add a file never
 * conflict; `pnpm decisions:fold` moves the files into DECISIONS.md in a release's prep pull request.
 *
 * Each file fails with one line, its first problem.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Issue } from '../load';
import { DECISIONS_DIR, overCap, readEntries } from './entry-cap';

const CHECK = '[decisions-file]';
const NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
/** The date, the status sign (an emoji variation mark after it is fine) and a title. */
const HEADING = /^## (\d{4}-\d{2}-\d{2}) (?:✅|❌|⏸|🔁)\uFE0F? \S/u;

export interface DecisionFile {
  /** the name inside decisions/ */
  name: string;
  text: string;
}

/** Everything in decisions/ by name, so by date; empty when the folder is not there (a fold leaves none). */
export function decisionFiles(repo: string): DecisionFile[] {
  const dir = join(repo, DECISIONS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .map((e) => ({ name: e.isDirectory() ? `${e.name}/` : e.name, text: e.isDirectory() ? '' : readFileSync(join(dir, e.name), 'utf8') }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** The first thing wrong with the file, or null. */
export function decisionFileProblem({ name, text }: DecisionFile): string | null {
  const named = NAME.exec(name)?.[1];
  if (named === undefined || Number.isNaN(Date.parse(named)) || new Date(named).toISOString().slice(0, 10) !== named) {
    return `the name is not YYYY-MM-DD-<slug>.md with a real date and a slug of lowercase words joined by hyphens ${CHECK}`;
  }
  const first = text.split(/\r?\n/, 1)[0]!;
  const dated = HEADING.exec(first)?.[1];
  if (dated === undefined) return `the first line is not "## YYYY-MM-DD <sign> <the choice, in one line>" with a sign of ✅ ❌ ⏸ 🔁 ${CHECK}`;
  if (dated !== named) return `the heading says ${dated} and the name says ${named}: give both the same date ${CHECK}`;
  const entries = readEntries(text);
  if (entries.length !== 1) return `the file holds ${entries.length} "## " headings: one file is one entry ${CHECK}`;
  // an open fence would swallow the headings after it once the entry is in the log
  if (readEntries(`${text}\n## next`).length !== 2) return `a code fence is not closed ${CHECK}`;
  return overCap(entries[0]!);
}

export function checkDecisionFiles(files: readonly DecisionFile[]): Issue[] {
  return files.flatMap((f) => {
    const message = decisionFileProblem(f);
    return message === null ? [] : [{ file: `${DECISIONS_DIR}/${f.name}`, where: '', message, level: 'error' as const }];
  });
}
