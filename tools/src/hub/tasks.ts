/**
 * The developers' task pool, read from GitHub issues (public issue 727, the 6.12 spec: "GitHub Issues is the source of truth for the
 * Tasks pool"). Pure rules over what GitHub says, so the hub can show the same pool the loop acts on:
 *   - a task is an open issue with the pool's label (`TASK_LABEL`, one constant, also what "I take this" reads); a pull request is
 *     never a task, and no other label (a `good first issue`, say) puts an issue in the pool;
 *   - it keys on the issue number, so reading it twice makes no second row;
 *   - it leaves the pool when its issue closes, loses the label, or a pull request MERGED INTO `develop` closes it by a closing word
 *     ("Closes #12"), even when GitHub leaves the issue open (GitHub closes issues only for the default branch). A mention from
 *     another pull request, or a pull request closed without merging, does not count;
 *   - it is `taken` while the loop's note on it holds (tools/src/loop/take.ts: the same seven days, the same clock), else `free`.
 * Not wired to the hub document yet: this is the reading and the rules, tested alone.
 */
import { closedNumbers, currentTake, linkedPush, TASK_LABEL } from '../loop/take';
import type { LoopClient } from '../loop/github';
import type { Comment, Issue, PullRequest } from '../loop/types';
import { clockOf } from './claims';

export interface PoolTask {
  /** the issue's number: the task's key */
  number: number;
  title: string;
  url: string;
  state: 'free' | 'taken';
  /** the GitHub login that holds it (public in the comment it wrote), only while `taken` */
  holder?: string;
  /** ISO time the hold runs out, only while `taken` */
  until?: string;
}

/** An open issue as the pool reads it: its comments, and the newest commit of the holder's linked pull request (null: none). */
export interface PoolInput {
  issue: Issue;
  comments: readonly Comment[];
  pushedAt: string | null;
}

const cut = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * The issue numbers that merged pull requests into `base` close. Only a merge counts, only into that branch, and only by a closing
 * word: the pull request's own mention of another issue ("See #12") is not a completion.
 */
export function completedBy(pulls: readonly PullRequest[], base = 'develop'): Set<number> {
  const done = new Set<number>();
  for (const pr of pulls) {
    if (!pr.merged_at || pr.base?.ref !== base) continue;
    for (const n of closedNumbers(pr.body)) done.add(n);
  }
  return done;
}

/** The pool: one row per eligible issue, in issue order, with who holds it. */
export function poolOf(inputs: readonly PoolInput[], completed: ReadonlySet<number>, nowMs: number, label: string = TASK_LABEL): PoolTask[] {
  const rows = new Map<number, PoolTask>();
  for (const { issue, comments, pushedAt } of inputs) {
    if (issue.pull_request || (issue.state !== undefined && issue.state !== 'open')) continue;
    if (!issue.labels.some((l) => l.name === label) || completed.has(issue.number)) continue;
    const row: PoolTask = { number: issue.number, title: cut(issue.title, 200), url: issue.html_url, state: 'free' };
    const take = currentTake(issue.number, comments);
    if (take) {
      const clock = clockOf(take, { activity: pushedAt }, nowMs);
      if (clock.state !== 'expired') Object.assign(row, { state: 'taken', holder: take.login, until: clock.expiresAt });
    }
    rows.set(issue.number, row);
  }
  return [...rows.values()].sort((a, b) => a.number - b.number);
}

/** How many pages of closed pull requests into `base` are read (100 each): the newest 300 merges are looked at. */
const MERGED_PAGES = 3;

/** Read the open pool issues, their comments, the holders' pull requests and the newest merged pull requests, and build the pool. */
export async function readPool(client: LoopClient, repository: string, now: Date, label: string = TASK_LABEL, base = 'develop'): Promise<PoolTask[]> {
  const repo = `/repos/${repository}`;
  const issues = (await client.list<Issue>(`${repo}/issues?state=open&labels=${encodeURIComponent(label)}&per_page=100`)).filter((i) => !i.pull_request).slice(0, 200);
  if (issues.length === 0) return [];
  const merged: PullRequest[] = [];
  for (let page = 1; page <= MERGED_PAGES; page++) {
    const got = await client.get<PullRequest[]>(`${repo}/pulls?state=closed&base=${encodeURIComponent(base)}&sort=updated&direction=desc&per_page=100&page=${page}`);
    merged.push(...got);
    if (got.length < 100) break;
  }
  const completed = completedBy(merged, base);
  const inputs: PoolInput[] = [];
  let open: PullRequest[] | null = null;
  for (const issue of issues) {
    if (completed.has(issue.number)) continue;
    const comments = await client.list<Comment>(`${repo}/issues/${issue.number}/comments?per_page=100`);
    const take = currentTake(issue.number, comments);
    if (take) open ??= await client.list<PullRequest>(`${repo}/pulls?state=open&per_page=100`);
    inputs.push({ issue, comments, pushedAt: take ? await linkedPush(client, repository, open ?? [], take) : null });
  }
  return poolOf(inputs, completed, now.getTime(), label);
}
