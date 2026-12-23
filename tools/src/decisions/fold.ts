/**
 * pnpm decisions:fold - moves every entry of decisions/ to the end of DECISIONS.md and removes its file.
 *
 * It runs only in a release's prep pull request, beside `pnpm credits` and `pnpm board` (docs/team/WORKFLOW.md,
 * "Releasing"). The order is the entries' dates, then their first commit, then the name. The heading and the body
 * go in byte for byte. One file with a problem (files.ts) stops the fold before anything is written; a second run
 * finds no file and changes nothing. An entry develop does not hold word for word (the prep's own, or one it edited)
 * stops it too: folded, it would read as an entry written straight into the log (decisions-place), so it is added
 * after the fold and waits for the next release.
 */
import { existsSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from '../load';
import { type GitRun, gitFolderTexts, resolveBase, runGit } from './base';
import { DECISIONS_DIR, DECISIONS_FILE } from './entry-cap';
import { type DecisionFile, checkDecisionFiles, decisionFiles } from './files';

/** The names in decisions/ in the order their files were first committed; null when the history cannot be read whole. */
export function commitOrder(repo: string, git: GitRun = runGit): string[] | null {
  if (git(['rev-parse', '--is-shallow-repository'], repo)?.toString('utf8').trim() !== 'false') return null;
  const log = git(['log', '--reverse', '--date-order', '--no-renames', '--diff-filter=A', '--format=', '--name-only', '--', `${DECISIONS_DIR}/`], repo);
  if (log === null) return null;
  const names = log.toString('utf8').split('\n').filter((l) => l !== '').map((p) => p.slice(DECISIONS_DIR.length + 1));
  // a name used again after an earlier fold counts from its newest first commit
  return names.filter((n, i) => names.lastIndexOf(n) === i);
}

/** By date, then first commit, then name. */
export function foldOrder(files: readonly DecisionFile[], commits: readonly string[]): DecisionFile[] {
  const text = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  return [...files].sort((a, b) => text(a.name.slice(0, 10), b.name.slice(0, 10)) || commits.indexOf(a.name) - commits.indexOf(b.name) || text(a.name, b.name));
}

/** The log with the entries at its end, a blank line before each. An entry it already holds (a fold cut short) is not added twice. */
export function foldText(log: string, files: readonly DecisionFile[]): string {
  let out = log;
  for (const { text } of files) {
    if (`\n${out}\n`.includes(`\n${text.trimEnd()}\n`)) continue;
    if (out !== '' && !out.endsWith('\n')) out += '\n';
    if (out !== '' && !out.endsWith('\n\n')) out += '\n';
    out += text.endsWith('\n') ? text : `${text}\n`;
  }
  return out;
}

/** Folds the repository at `repo`, whose branch started from `base` on develop; returns the names folded, in order, or throws with the lines to print. */
export function fold(repo: string, base: string, git: GitRun = runGit): string[] {
  const files = decisionFiles(repo);
  if (files.length === 0) return [];
  const issues = checkDecisionFiles(files).filter((i) => i.level === 'error');
  if (issues.length > 0) throw new Error(issues.map((i) => `${i.file}: ${i.message}`).join('\n'));
  const landed = new Set(gitFolderTexts(base, DECISIONS_DIR, repo, git));
  const own = files.filter((f) => !landed.has(f.text));
  if (own.length > 0) {
    throw new Error(own.map((f) => `${DECISIONS_DIR}/${f.name}: develop does not hold this text: take the file out (or its edit back), fold, then add it again for the next release`).join('\n'));
  }
  const commits = commitOrder(repo, git);
  if (commits === null) throw new Error('the order needs the whole history of a git checkout: run "git fetch --unshallow" first');
  const ordered = foldOrder(files, commits);
  const log = join(repo, DECISIONS_FILE);
  writeFileSync(log, foldText(readFileSync(log, 'utf8'), ordered));
  const dir = join(repo, DECISIONS_DIR);
  for (const f of ordered) rmSync(join(dir, f.name));
  if (existsSync(dir) && readdirSync(dir).length === 0) rmdirSync(dir);
  return ordered.map((f) => f.name);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const base = resolveBase(process.env, REPO_ROOT);
    if (base.ref === null) throw new Error(base.issues[0]?.message ?? 'DECISIONS_BASE=skip leaves no base to compare with');
    const names = fold(REPO_ROOT, base.ref);
    for (const name of names) console.log(name);
    console.log(names.length === 0 ? `nothing to fold: ${DECISIONS_DIR}/ holds no entry` : `folded ${names.length} into ${DECISIONS_FILE}`);
  } catch (error) {
    console.error(`Not folded.\n${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
