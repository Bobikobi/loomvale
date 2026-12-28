/**
 * The task pool read from GitHub issues (public #727, the 6.12 spec): who is in it, who leaves it, who holds what.
 */
import { describe, expect, it } from 'vitest';
import { completedBy, poolOf, readPool, type PoolInput } from '../../src/hub/tasks';
import type { LoopClient } from '../../src/loop/github';
import { closedNumbers, takeMark, TASK_LABEL } from '../../src/loop/take';
import type { Comment, Issue, PullRequest } from '../../src/loop/types';

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-01T12:00:00Z');
const at = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

const issue = (number: number, labels: string[] = [TASK_LABEL], extra: Partial<Issue> = {}): Issue => ({
  number,
  title: `Task ${number}`,
  body: null,
  html_url: `https://github.test/issues/${number}`,
  created_at: '2026-11-01T00:00:00Z',
  state: 'open',
  labels: labels.map((name) => ({ name })),
  user: { login: 'x' },
  ...extra,
});
const noteOf = (n: number, login: string, when = T0): Comment => ({
  id: 1000 + n,
  body: `${takeMark({ issue: n, comment: 500 + n, login, at: at(when) })}\nnote`,
  user: { login: 'github-actions[bot]', type: 'Bot' },
  created_at: at(when),
});
const input = (i: Issue, comments: Comment[] = [], pushedAt: string | null = null): PoolInput => ({ issue: i, comments, pushedAt });
const merged = (number: number, body: string, base = 'develop', mergedAt: string | null = '2026-12-02T00:00:00Z'): PullRequest =>
  ({ ...issue(number, []), body, base: { ref: base }, merged_at: mergedAt, draft: false, head: { ref: 'b', sha: 'abcdef1', repo: null } }) as unknown as PullRequest;

describe('who is in the pool', () => {
  it('an open issue with the label is a free task, keyed by its number, once however often it is read', () => {
    const rows = poolOf([input(issue(7)), input(issue(7)), input(issue(3))], new Set(), T0);
    expect(rows.map((r) => [r.number, r.state])).toEqual([[3, 'free'], [7, 'free']]);
    expect(rows[1]).toEqual({ number: 7, title: 'Task 7', url: 'https://github.test/issues/7', state: 'free' });
  });
  it('no label, another label (good first issue), a closed issue and a pull request are not tasks', () => {
    const rows = poolOf(
      [input(issue(1, [])), input(issue(2, ['good first issue'])), input(issue(3, [TASK_LABEL], { state: 'closed' })), input(issue(4, [TASK_LABEL], { pull_request: {} })), input(issue(5))],
      new Set(),
      T0,
    );
    expect(rows.map((r) => r.number)).toEqual([5]);
  });
  it('the label is a parameter', () => {
    expect(poolOf([input(issue(1, ['chore']))], new Set(), T0, 'chore').map((r) => r.number)).toEqual([1]);
    expect(poolOf([input(issue(1, ['chore']))], new Set(), T0)).toEqual([]);
  });
  it('the label matches without regard to case, as GitHub\'s own filter does', () => {
    expect(poolOf([input(issue(1, ['Task']))], new Set(), T0).map((r) => r.number)).toEqual([1]);
  });
  it('a long title is cut to 200 characters', () => {
    expect(poolOf([input(issue(1, [TASK_LABEL], { title: 'x'.repeat(500) }))], new Set(), T0)[0]!.title).toHaveLength(200);
  });
});

describe('who leaves the pool', () => {
  it('an issue a pull request merged into develop closes leaves it, though the issue is still open', () => {
    const done = completedBy([merged(40, 'Adds the thing.\n\nCloses #7')]);
    expect(poolOf([input(issue(7)), input(issue(8))], done, T0).map((r) => r.number)).toEqual([8]);
  });
  it('a mention, a pull request not merged, one merged into another branch and a longer number do not count', () => {
    const done = completedBy([
      merged(41, 'See #7 and related to #8'),
      merged(42, 'Closes #9', 'develop', null),
      merged(43, 'Closes #10', 'main'),
      merged(44, 'Closes #110'),
    ]);
    expect([...done]).toEqual([110]);
    expect(poolOf([7, 8, 9, 10].map((n) => input(issue(n))), done, T0).map((r) => r.number)).toEqual([7, 8, 9, 10]);
  });
  it('closing words, several issues in one body, and each number once', () => {
    expect(closedNumbers('Fixes #3, resolves: #5.\nCloses #3 and closed #12')).toEqual([3, 5, 12]);
    expect(closedNumbers(null)).toEqual([]);
  });
});

describe('who holds a task', () => {
  it('the loop\'s note makes it taken, with the holder and the end of the seven days', () => {
    const [row] = poolOf([input(issue(7), [noteOf(7, 'ada-l')])], new Set(), T0 + DAY);
    expect(row).toMatchObject({ state: 'taken', holder: 'ada-l', until: at(T0 + 7 * DAY).replace('Z', '.000Z') });
  });
  it('after seven days it is free again, and a commit of the holder\'s pull request moves the end', () => {
    expect(poolOf([input(issue(7), [noteOf(7, 'ada-l')])], new Set(), T0 + 8 * DAY)[0]!.state).toBe('free');
    const renewed = poolOf([input(issue(7), [noteOf(7, 'ada-l')], at(T0 + 6 * DAY))], new Set(), T0 + 8 * DAY)[0]!;
    expect(renewed).toMatchObject({ state: 'taken', holder: 'ada-l', until: at(T0 + 13 * DAY).replace('Z', '.000Z') });
  });
  it('a person\'s comment that looks like the note is no hold: only a bot\'s counts', () => {
    const forged: Comment = { ...noteOf(7, 'mallory'), user: { login: 'mallory', type: 'User' } };
    expect(poolOf([input(issue(7), [forged])], new Set(), T0)[0]!.state).toBe('free');
  });
});

class FakeGitHub implements LoopClient {
  readonly dryRun = false;
  readonly asked: string[] = [];
  readonly pages: number[] = [];
  constructor(
    private readonly issues: Issue[],
    private readonly comments: Record<number, Comment[]>,
    private readonly closed: PullRequest[] = [],
    private readonly open: PullRequest[] = [],
  ) {}
  async get<T>(path: string): Promise<T> {
    this.asked.push(path);
    if (path.includes('/pulls?state=closed&base=develop')) {
      const page = Number(/[?&]page=(\d+)/.exec(path)![1]);
      this.pages.push(page);
      return this.closed.slice((page - 1) * 100, page * 100) as T;
    }
    if (/\/commits\/abcdef1$/.test(path)) return { commit: { committer: { date: at(T0 + 6 * DAY) } } } as T;
    throw new Error(`Unexpected GET ${path}`);
  }
  async list<T>(path: string): Promise<T[]> {
    this.asked.push(path);
    if (path.includes('/issues?state=open&labels=task')) return this.issues as T[];
    if (path.includes('/pulls?state=open')) return this.open as T[];
    const m = /issues\/(\d+)\/comments/.exec(path);
    if (m) return (this.comments[Number(m[1])] ?? []) as T[];
    throw new Error(`Unexpected LIST ${path}`);
  }
  async write<T>(): Promise<T | undefined> {
    throw new Error('the pool only reads');
  }
}

describe('the read', () => {
  it('reads the open task issues, drops what a merged pull request closes, and shows the holder', async () => {
    const gh = new FakeGitHub([issue(7), issue(8), issue(9, [TASK_LABEL], { pull_request: {} })], { 8: [noteOf(8, 'ada-l')] }, [merged(40, 'Closes #7')]);
    const rows = await readPool(gh, 'o/r', new Date(T0 + DAY));
    expect(rows.map((r) => [r.number, r.state, r.holder])).toEqual([[8, 'taken', 'ada-l']]);
    expect(gh.asked.some((p) => /issues\/7\/comments/.test(p))).toBe(false);
  });
  it('the holder\'s open pull request that closes the issue renews the hold, one that only mentions it does not', async () => {
    const pr = (body: string): PullRequest =>
      ({ ...issue(60, []), body, state: 'open', user: { login: 'Ada-L' }, updated_at: at(T0 + 6 * DAY), draft: false, base: { ref: 'develop' }, head: { ref: 'b', sha: 'abcdef1', repo: null } }) as unknown as PullRequest;
    const now = new Date(T0 + 8 * DAY);
    const kept = await readPool(new FakeGitHub([issue(8)], { 8: [noteOf(8, 'ada-l')] }, [], [pr('Closes #8')]), 'o/r', now);
    expect(kept[0]).toMatchObject({ state: 'taken', holder: 'ada-l' });
    const lapsed = await readPool(new FakeGitHub([issue(8)], { 8: [noteOf(8, 'ada-l')] }, [], [pr('Part of #8')]), 'o/r', now);
    expect(lapsed[0]!.state).toBe('free');
  });
  it('reads closed pull requests back past the oldest task issue, and stops once a page ends before it', async () => {
    const stamped = (n: number, updated: string): PullRequest => ({ ...merged(n, 'x'), updated_at: updated }) as PullRequest;
    // 100 recent pull requests, then 100 from before the task was made (2026-11-01), then one that must not be asked for
    const recent = Array.from({ length: 100 }, (_, i) => stamped(1000 + i, '2026-12-10T00:00:00Z'));
    const old = Array.from({ length: 100 }, (_, i) => stamped(2000 + i, '2026-10-01T00:00:00Z'));
    const later = [stamped(3000, '2026-09-01T00:00:00Z')];
    const gh = new FakeGitHub([issue(7)], {}, [...recent, ...old, ...later]);
    await readPool(gh, 'o/r', new Date(T0));
    expect(gh.pages).toEqual([1, 2]);
  });
  it('a closing pull request beyond the first 300 closed ones is still seen when the task is that old', async () => {
    const filler = Array.from({ length: 300 }, (_, i) => ({ ...merged(1000 + i, 'x'), updated_at: '2026-12-10T00:00:00Z' }) as PullRequest);
    const closer = { ...merged(40, 'Closes #7'), updated_at: '2026-11-15T00:00:00Z' } as PullRequest;
    expect(await readPool(new FakeGitHub([issue(7)], {}, [...filler, closer]), 'o/r', new Date(T0))).toEqual([]);
  });
  it('with no task issue it reads nothing else', async () => {
    const gh = new FakeGitHub([], {});
    expect(await readPool(gh, 'o/r', new Date(T0))).toEqual([]);
    expect(gh.asked).toHaveLength(1);
  });
  it('the pool only reads: a write would throw', async () => {
    await expect(readPool(new FakeGitHub([issue(8)], {}), 'o/r', new Date(T0))).resolves.toHaveLength(1);
  });
});
