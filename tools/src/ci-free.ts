/**
 * `pnpm ci:free <pull request> [--dry]`: frees a pull request's new CI run that stands still behind the run it replaced.
 * A lane uses it on its own pull request. `pnpm ci:free --all` only lists what is held that way, in every open pull request.
 *
 * A push replaces the pull request's older CI run, and one run of a pull request goes at a time (`concurrency` in ci.yml).
 * The last job of the old run, the required check, says `if: always()`, so it stands in the queue for a machine although its
 * run is cancelled, and until it gets one the new run is "pending" and starts nothing. This stops that old run for good.
 * The workflow keeps its `always()`: without it the last job of a cancelled run would be "skipped", GitHub counts a skipped
 * required check as passed, and a head nobody proved could land.
 *
 * A run is stopped only when all four hold (`whyNot`). Stage: after a push, when the new run stays "pending". Exit 0 also when
 * there was nothing to free, 1 when GitHub did not answer or refused.
 */
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const REPO = 'Bobikobi/loomvale';
const WORKFLOW = 'ci.yml';
/** The names the last job goes by in ci.yml: on a pull request that is ready, and on a draft. */
export const LAST_JOBS = ['Check, test, build and play', 'Draft - check, test and build (not played)'];

export interface Pull {
  number: number;
  head: { ref: string; sha: string; repo: { full_name: string } | null };
}
export interface Run {
  id: number;
  status: string;
  head_branch: string | null;
  head_sha: string;
  head_repository: { full_name: string } | null;
}
export interface RunJob {
  name: string;
  status: string;
  conclusion: string | null;
}

/** The runs of one pull request, by its branch and the repository the branch is in: a fork may use the same branch name. */
export const runsOf = (pull: Pull, runs: readonly Run[]): Run[] =>
  runs.filter((r) => r.head_branch === pull.head.ref && r.head_repository !== null && r.head_repository.full_name === pull.head.repo?.full_name);

/** Why this run must be left alone, or undefined when it may be stopped. `runs` are the pull request's CI runs that have not ended. */
export function whyNot(run: Run, runs: readonly Run[], pull: Pull, jobs: readonly RunJob[]): string | undefined {
  const newer = runs.filter((r) => r.id > run.id);
  if (newer.length === 0) return 'no newer run of this pull request waits';
  if (run.head_sha === pull.head.sha) return "it runs the pull request's present head";
  if (!jobs.some((j) => j.conclusion === 'cancelled') && !newer.some((r) => r.status === 'pending')) return 'it is neither cancelled nor replaced yet';
  const left = jobs.filter((j) => j.status !== 'completed');
  if (left.length !== 1 || !LAST_JOBS.includes(left[0]!.name)) return `not only its last job is left (${left.length} left)`;
  if (left[0]!.status === 'in_progress') return 'its last job has a machine and ends in seconds';
  return undefined;
}

export function parseArgs(argv: readonly string[]): { pull: number | 'all'; dry: boolean } {
  const rest = argv.filter((a) => a !== '--dry' && a !== '--');
  const one = rest.length === 1 ? rest[0]! : '';
  if (one !== '--all' && !/^[1-9]\d*$/.test(one)) throw new Error('usage: pnpm ci:free <pull request number> [--dry] | --all (lists only)');
  // a run in another lane's pull request is that lane's to stop
  return one === '--all' ? { pull: 'all', dry: true } : { pull: Number(one), dry: argv.includes('--dry') };
}

function gh(args: readonly string[]): string {
  const r = spawnSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`gh did not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`gh api ${args.at(-1)}: ${(r.stderr || r.stdout).trim().slice(-300)}`);
  return r.stdout;
}

/** Every page of a list of 100 a page; `size` counts what a page holds. */
function pages<T>(path: string, size: (page: T) => number): T[] {
  const all: T[] = [];
  for (;;) {
    const page = JSON.parse(gh([`repos/${REPO}/${path}per_page=100&page=${all.length + 1}`])) as T;
    all.push(page);
    if (size(page) < 100) return all;
  }
}

export function main(argv: readonly string[]): number {
  try {
    const ask = parseArgs(argv);
    const pulls =
      ask.pull === 'all'
        ? pages<Pull[]>('pulls?state=open&', (p) => p.length).flat().filter((p) => p.head.repo?.full_name === REPO)
        : [JSON.parse(gh([`repos/${REPO}/pulls/${ask.pull}`])) as Pull];
    // a run that changes its status between two asks would come twice
    const live = new Map<number, Run>();
    for (const status of ['queued', 'pending', 'in_progress'])
      for (const page of pages<{ workflow_runs: Run[] }>(`actions/workflows/${WORKFLOW}/runs?event=pull_request&status=${status}&`, (p) => p.workflow_runs.length))
        for (const run of page.workflow_runs) live.set(run.id, run);
    let freed = 0;
    for (const pull of pulls) {
      const runs = runsOf(pull, [...live.values()]);
      for (const run of runs) {
        // the newest run is never a candidate, so its jobs are not asked for
        const jobs = runs.some((r) => r.id > run.id) ? pages<{ jobs: RunJob[] }>(`actions/runs/${run.id}/jobs?`, (p) => p.jobs.length).flatMap((p) => p.jobs) : [];
        const no = whyNot(run, runs, pull, jobs);
        if (no) {
          if (ask.pull !== 'all') console.log(`#${pull.number} run ${run.id} left alone: ${no}`);
          continue;
        }
        if (!ask.dry) gh(['-X', 'POST', `repos/${REPO}/actions/runs/${run.id}/force-cancel`]);
        console.log(`#${pull.number} ${ask.dry ? 'would free: stop' : 'freed: stopped'} the replaced run ${run.id} (${run.head_sha.slice(0, 9)})`);
        freed += 1;
      }
    }
    console.log(`${freed} ${ask.dry ? 'to free' : 'freed'}, ${pulls.length} pull request${pulls.length === 1 ? '' : 's'} read`);
    return 0;
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
