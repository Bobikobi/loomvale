/**
 * The CI step behind pr-rules.ts: reads `git diff --name-status` on stdin and the pull request body from the
 * PR_BODY environment variable (never interpolated into a script). The PR refs and repository names identify
 * releases, forks and the ledger bot's branch (no review line owed); PR_NUMBER is the number the `Code review:` line must carry; PR_TITLE and HEAD_REF tell speed work, which is asked for its `Ceiling:`; HEAD_SHA is the commit whose status `e2e on a GPU` is read (gh, GH_TOKEN) when the painted valley changed. Prints the verdict and exits 1 on a problem.
 *   git diff --name-status "origin/$BASE...HEAD" | PR_BODY="$BODY" tsx tools/src/pr-rules-cli.ts
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { CONTEXT } from './e2e-local';
import { decide, PAINTED_PATHS, parseNameStatus, reviewExempt } from './pr-rules';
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

/** The state of the head's status `e2e on a GPU`, 'none' without one, undefined when GitHub did not answer: a notice is not worth a red check. */
function gpuStatus(repository: string | undefined, sha: string | undefined): string | undefined {
  if (!repository || !/^[0-9a-f]{40}$/.test(sha ?? '')) return undefined;
  try {
    const read = JSON.parse(execFileSync('gh', ['api', `repos/${repository}/commits/${sha}/status?per_page=100`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 })) as { statuses: { context: string; state: string }[] };
    return read.statuses.find((s) => s.context === CONTEXT)?.state ?? 'none';
  } catch (e) {
    console.log(`::notice::The status "${CONTEXT}" could not be read, so this check does not know whether a GPU played this change: ${(e instanceof Error ? e.message : String(e)).split('\n')[0]}`);
    return undefined;
  }
}

// Drain the workflow's diff pipe even for a release, so git diff can finish under pipefail.
const diff = readFileSync(0, 'utf8');
const { BASE, HEAD_REF, HEAD_REPOSITORY, GITHUB_REPOSITORY, HEAD_SHA, PR_BODY, PR_NUMBER, PR_TITLE } = process.env;
if (isReleasePullRequest(BASE, HEAD_REF, HEAD_REPOSITORY, GITHUB_REPOSITORY)) {
  console.log('::notice::Release pull request. Each change carried its own lines when it entered develop.');
} else {
  const changes = parseNameStatus(diff);
  const prNumber = /^\d+$/.test(PR_NUMBER ?? '') ? Number(PR_NUMBER) : undefined;
  const verdict = decide(changes, PR_BODY ?? '', {
    prNumber,
    now: new Date(),
    exempt: reviewExempt(HEAD_REF, HEAD_REPOSITORY, GITHUB_REPOSITORY),
    gpuStatus: changes.some((c) => PAINTED_PATHS.test(c.path)) ? gpuStatus(GITHUB_REPOSITORY, HEAD_SHA) : undefined,
    branch: HEAD_REF,
    title: PR_TITLE,
  });
  // Without the number the own-number rule cannot be held: say so rather than let a wrong number through.
  if (verdict.code.length > 0 && GITHUB_REPOSITORY && prNumber === undefined) {
    verdict.problems.push('The workflow did not pass PR_NUMBER (.github/workflows/pr-triggers.yml, job body), so the number in "Code review:" cannot be checked. Fix the workflow.');
  }
  const kernel = BASE ? kernelFiles(BASE, changes.map((c) => c.path)) : undefined;
  const bump = kernel ? kernelBumpProblem(kernel.base, kernel.head, PR_BODY ?? '') : undefined;
  if (bump) verdict.problems.push(bump);
  console.log(`quest files changed: ${verdict.quests.length}; story files changed: ${verdict.stories.length}; pictures added under content/kit/: ${verdict.pictures.length}; player-eye pictures: ${verdict.playerEye.length}; privacy files: ${verdict.privacy.length}; code files: ${verdict.code.length}; security files: ${verdict.security.length}; painted files: ${verdict.painted.length}; tree line: ${verdict.tree}`);
  for (const p of verdict.problems) console.log(`::error::${p}`);
  for (const w of verdict.warnings) console.log(`::warning::${w}`);
  if (verdict.problems.length === 0) console.log('The body says what the tools that fire on this pull request ask.');
  process.exit(verdict.problems.length === 0 ? 0 : 1);
}
