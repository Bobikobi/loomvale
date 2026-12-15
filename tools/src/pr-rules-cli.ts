/**
 * The CI step behind pr-rules.ts: reads `git diff --name-status` on stdin and the pull request body from the
 * PR_BODY environment variable (never interpolated into a script). The PR refs and repository names identify
 * releases, forks and the ledger bot's branch (no review line owed); PR_NUMBER is the number the `Code review:` line must carry. Prints the verdict and exits 1 on a problem.
 *   git diff --name-status "origin/$BASE...HEAD" | PR_BODY="$BODY" tsx tools/src/pr-rules-cli.ts
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { decide, parseNameStatus, reviewExempt } from './pr-rules';
import { kernelBumpProblem, type KernelFiles } from './kernel-bump';
import { isReleasePullRequest } from './release-pr';

const STATE = 'kernel/src/state.ts';
const STEP = 'kernel/src/step.ts';

/** The kernel's two files at the merge base and at the head, when the diff touches either (the version rule, tools/src/kernel-bump.ts). */
function kernelFiles(base: string, touched: readonly string[]): { base: KernelFiles; head: KernelFiles } | undefined {
  if (!touched.some((p) => p === STATE || p === STEP)) return undefined;
  const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const from = git('merge-base', `origin/${base}`, 'HEAD').trim();
  const at = (rev: string): KernelFiles => ({ state: git('show', `${rev}:${STATE}`), step: git('show', `${rev}:${STEP}`) });
  return { base: at(from), head: at('HEAD') };
}

// Drain the workflow's diff pipe even for a release, so git diff can finish under pipefail.
const diff = readFileSync(0, 'utf8');
const { BASE, HEAD_REF, HEAD_REPOSITORY, GITHUB_REPOSITORY, PR_BODY, PR_NUMBER } = process.env;
if (isReleasePullRequest(BASE, HEAD_REF, HEAD_REPOSITORY, GITHUB_REPOSITORY)) {
  console.log('::notice::Release pull request. Each change carried its own lines when it entered develop.');
} else {
  const changes = parseNameStatus(diff);
  const prNumber = /^\d+$/.test(PR_NUMBER ?? '') ? Number(PR_NUMBER) : undefined;
  const verdict = decide(changes, PR_BODY ?? '', {
    prNumber,
    now: new Date(),
    exempt: reviewExempt(HEAD_REF, HEAD_REPOSITORY, GITHUB_REPOSITORY),
  });
  // Without the number the own-number rule cannot be held: say so rather than let a wrong number through.
  if (verdict.code.length > 0 && GITHUB_REPOSITORY && prNumber === undefined) {
    verdict.problems.push('The workflow did not pass PR_NUMBER (.github/workflows/pr-triggers.yml, job body), so the number in "Code review:" cannot be checked. Fix the workflow.');
  }
  const kernel = BASE ? kernelFiles(BASE, changes.map((c) => c.path)) : undefined;
  const bump = kernel ? kernelBumpProblem(kernel.base, kernel.head, PR_BODY ?? '') : undefined;
  if (bump) verdict.problems.push(bump);
  console.log(`quest files changed: ${verdict.quests.length}; story files changed: ${verdict.stories.length}; pictures added under content/kit/: ${verdict.pictures.length}; player-eye pictures: ${verdict.playerEye.length}; privacy files: ${verdict.privacy.length}; code files: ${verdict.code.length}; security files: ${verdict.security.length}; tree line: ${verdict.tree}`);
  for (const p of verdict.problems) console.log(`::error::${p}`);
  for (const w of verdict.warnings) console.log(`::warning::${w}`);
  if (verdict.problems.length === 0) console.log('The body says what the tools that fire on this pull request ask.');
  process.exit(verdict.problems.length === 0 ? 0 : 1);
}
