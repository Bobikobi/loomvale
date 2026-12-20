/**
 * "I take this" on an issue of the developers' area (public issue 727, stage 2, item 1). An open issue with the label `task` is in
 * the pool. A person takes it by commenting exactly `I take this`; the hourly loop answers that comment with a note of its own.
 * Nothing is stored anywhere else: the state of a task is the loop's marked notes on the issue itself, so the loop needs no write
 * right on the site's Redis (it holds the read-only token) and the site needs none on GitHub.
 *
 *   - taken: the first `I take this` that finds the task free gets a note with a marker naming the commenter and the time of the
 *     comment (GitHub's own `created_at`). One taker per task.
 *   - the clock: `clockOf` of tools/src/hub/claims.ts, the same seven days as a claim on the site: from the comment, or from the newest
 *     commit of an open pull request of the taker that says `Closes #<issue>`, whichever is later. A comment never renews it.
 *   - busy: an `I take this` on a held task is answered once with who holds it and until when; the answer is the only trace of that comment.
 *   - full: the account already holds three tasks (MAX_OPEN_CLAIMS); answered once.
 *   - ran out: once, when the seven days end with no work; the next `I take this` takes it.
 * Only a comment written by a bot account counts as one of the loop's notes, so a person cannot write a marker. Each note carries a
 * marker keyed by the comment it answers, so a second run over the same issue posts nothing. The names in a note are GitHub logins,
 * already public in the comment they answer; no mention is written, so nobody is pinged.
 * The pool is the label: the loop creates it (`ensureLabels`); the site does not list these issues yet.
 */
import { clockOf, MAX_OPEN_CLAIMS } from '../hub/claims';
import { headCommitDate } from '../hub/feed';
import type { LoopClient } from './github';
import type { Comment, Issue, PullRequest } from './types';

export const TASK_LABEL = 'task';

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** The whole comment is the phrase, a full stop or a mark after it allowed: a quote, a question or a longer text is not a take. */
export const isTakeComment = (body: string): boolean => /^i take this[.!\s]*$/i.test(body.normalize('NFKC').trim());

export const takeMark = (t: Take): string => `<!-- loomvale-take:${t.issue}:${t.comment}:${t.login}:${t.at} -->`;
export const ranOutMark = (t: Pick<Take, 'issue' | 'comment'>): string => `<!-- loomvale-take-ran-out:${t.issue}:${t.comment} -->`;
export const answeredMark = (issue: number, comment: number): string => `<!-- loomvale-take-answered:${issue}:${comment} -->`;

export interface Take {
  issue: number;
  /** the id of the `I take this` comment */
  comment: number;
  login: string;
  /** ISO time of that comment */
  at: string;
}

export interface Note {
  issue: number;
  body: string;
}

/** How far a commit's own date may run ahead of GitHub's `updated_at` before it is taken as a made-up date (clocks differ by seconds, not hours). */
const SKEW_MS = 3_600_000;

/**
 * The time a commit counts as work on a claim. A commit's date is typed by its author, and `updated_at` moves with any comment on
 * the pull request, so cutting a made-up future date down to `updated_at` would let the taker renew the claim by commenting on their
 * own pull request. A date that runs ahead of `updated_at` by more than the skew is therefore no work at all (null); one inside the
 * skew is cut to `updated_at`.
 */
export function trustedPush(commitDate: string | null, updatedAt: string): string | null {
  if (!commitDate) return null;
  const commit = Date.parse(commitDate);
  const updated = Date.parse(updatedAt);
  if (Number.isNaN(commit) || Number.isNaN(updated) || commit > updated + SKEW_MS) return null;
  return commit > updated ? updatedAt : commitDate;
}

/** The comments of one issue, in the order GitHub gives them, and the newest commit time of the taker's linked pull request, if any. */
export interface TaskView {
  number: number;
  comments: readonly Comment[];
  /** only read for the issue's current take: the later of the taker's linked pull requests' newest commit dates */
  pushedAt: string | null;
}

const isBot = (c: Comment): boolean => c.user?.type === 'Bot';
const day = (iso: string): string => iso.slice(0, 10);
const who = (login: string): string => `**${login}**`;

/** The takes the loop has noted on an issue, in the order it wrote them. The marker must open the body of a bot's comment. */
export function takesOf(issue: number, comments: readonly Comment[]): Take[] {
  const out: Take[] = [];
  for (const c of comments) {
    if (!isBot(c)) continue;
    const m = /^<!-- loomvale-take:(\d+):(\d+):([A-Za-z0-9-]+):([^ ]+) -->/.exec(c.body);
    if (!m || Number(m[1]) !== issue || !LOGIN.test(m[3]!) || !ISO.test(m[4]!)) continue;
    out.push({ issue, comment: Number(m[2]), login: m[3]!, at: m[4]! });
  }
  return out;
}

/** The newest take the loop noted: the one whose clock decides whether the task is held. */
export const currentTake = (issue: number, comments: readonly Comment[]): Take | null => takesOf(issue, comments).at(-1) ?? null;

const botSaid = (comments: readonly Comment[], mark: string): boolean => comments.some((c) => isBot(c) && c.body.startsWith(mark));

/** The words that link a pull request to an issue it completes, then the `#`: a mention ("See #12", "Related to #12") is not a link. */
const CLOSING = '\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\\s*:?\\s+#';

/** Does a pull request body close this issue? `#12` is not `#123`. */
export const closesIssue = (body: string | null, issue: number): boolean => new RegExp(`${CLOSING}${issue}(?!\\d)`, 'i').test(body ?? '');

/** Every issue number a pull request body closes, once each. */
export const closedNumbers = (body: string | null): number[] => [...new Set([...(body ?? '').matchAll(new RegExp(`${CLOSING}(\\d{1,9})(?!\\d)`, 'gi'))].map((m) => Number(m[1])))];

/**
 * The newest commit time of the open pull requests of the taker that close this issue, or null when there is none. A mention, or
 * somebody else's pull request, is not work on it; a made-up date is no work (`trustedPush`).
 */
export async function linkedPush(client: LoopClient, repository: string, pulls: readonly PullRequest[], take: Take): Promise<string | null> {
  let newest: string | null = null;
  for (const pr of pulls) {
    if (pr.state !== 'open' || pr.user?.login.toLowerCase() !== take.login.toLowerCase() || !closesIssue(pr.body, take.issue)) continue;
    const when = trustedPush(await headCommitDate(client, repository, pr.head?.sha), pr.updated_at ?? pr.created_at);
    if (when && (newest === null || Date.parse(when) > Date.parse(newest))) newest = when;
  }
  return newest;
}

export function takenNote(t: Take, expiresAt: string): string {
  return `${takeMark(t)}\n${who(t.login)} takes this task (since ${day(t.at)}). The claim runs until ${day(expiresAt)}. A pull request of theirs that says "Closes #${t.issue}" starts the seven days again with each commit; a comment does not. Anyone else who writes "I take this" now is told it is taken.`;
}
export const ranOutNote = (t: Take): string =>
  `${ranOutMark(t)}\nThe claim of ${who(t.login)} on this task ran out. It is back in the pool: write "I take this" to take it.`;
const busyNote = (c: number, issue: number, holder: Take, expiresAt: string): string =>
  `${answeredMark(issue, c)}\nThis task is taken by ${who(holder.login)} until ${day(expiresAt)}. When the claim runs out, write "I take this" again.`;
const ownNote = (c: number, issue: number, login: string, expiresAt: string): string =>
  `${answeredMark(issue, c)}\n${who(login)}, you already hold this task, until ${day(expiresAt)}.`;
const fullNote = (c: number, issue: number, login: string): string =>
  `${answeredMark(issue, c)}\n${who(login)} already holds ${MAX_OPEN_CLAIMS} tasks, the most one account holds at a time. Finish one or let it run out, then write "I take this" again.`;
const lateNote = (c: number, issue: number, login: string): string =>
  `${answeredMark(issue, c)}\n${who(login)}, that comment is more than seven days old, so it takes nothing. Write "I take this" again.`;

/**
 * The notes to post: pure, given the tasks (with their comments), the time, and nothing else. Run twice over the same comments
 * after the notes were posted it gives nothing. Tasks are handled in number order and comments in the order GitHub lists them.
 */
export function planTakes(tasks: readonly TaskView[], nowMs: number): Note[] {
  const out: Note[] = [];
  const ordered = [...tasks].sort((a, b) => a.number - b.number);
  const holding = new Map<number, { take: Take; activity: string | null }>();
  const held = new Map<string, number>();
  const key = (login: string): string => login.toLowerCase();
  // first the holders, so the cap counts every task an account holds before any new comment is looked at
  for (const t of ordered) {
    const cur = currentTake(t.number, t.comments);
    if (cur && clockOf(cur, { activity: t.pushedAt }, nowMs).state !== 'expired') {
      holding.set(t.number, { take: cur, activity: t.pushedAt });
      held.set(key(cur.login), (held.get(key(cur.login)) ?? 0) + 1);
    }
  }
  for (const t of ordered) {
    const cur = currentTake(t.number, t.comments);
    if (cur && !holding.has(t.number) && !botSaid(t.comments, ranOutMark(cur))) out.push({ issue: t.number, body: ranOutNote(cur) });
    const answered = new Set<number>();
    for (const c of t.comments) {
      if (!isBot(c)) continue;
      const m = /^<!-- loomvale-take-answered:(\d+):(\d+) -->/.exec(c.body);
      if (m && Number(m[1]) === t.number) answered.add(Number(m[2]));
    }
    for (const x of takesOf(t.number, t.comments)) answered.add(x.comment);
    for (const c of t.comments) {
      const login = c.user?.login;
      if (isBot(c) || !login || !LOGIN.test(login) || !c.created_at || !ISO.test(c.created_at) || answered.has(c.id) || !isTakeComment(c.body)) continue;
      const holder = holding.get(t.number);
      if (holder) {
        const end = clockOf(holder.take, { activity: holder.activity }, nowMs).expiresAt;
        out.push({ issue: t.number, body: key(holder.take.login) === key(login) ? ownNote(c.id, t.number, login, end) : busyNote(c.id, t.number, holder.take, end) });
      } else if ((held.get(key(login)) ?? 0) >= MAX_OPEN_CLAIMS) {
        out.push({ issue: t.number, body: fullNote(c.id, t.number, login) });
      } else {
        const take: Take = { issue: t.number, comment: c.id, login, at: c.created_at };
        const clock = clockOf(take, { activity: null }, nowMs);
        if (clock.state === 'expired') {
          out.push({ issue: t.number, body: lateNote(c.id, t.number, login) });
        } else {
          out.push({ issue: t.number, body: takenNote(take, clock.expiresAt) });
          holding.set(t.number, { take, activity: null });
          held.set(key(login), (held.get(key(login)) ?? 0) + 1);
        }
      }
    }
  }
  return out;
}

export interface TakeRun {
  client: LoopClient;
  repository: string;
  now: Date;
  log?: (line: string) => void;
}

/** Read the open `task` issues and their comments, the taker's linked pull requests, and post the notes that are due. Returns how many it posted. */
export async function runTakes(run: TakeRun): Promise<number> {
  const log = run.log ?? console.log;
  const repo = `/repos/${run.repository}`;
  const issues = (await run.client.list<Issue>(`${repo}/issues?state=open&labels=${TASK_LABEL}&per_page=100`)).filter((i) => !i.pull_request).slice(0, 200);
  const views: TaskView[] = [];
  let pulls: PullRequest[] | null = null;
  for (const issue of issues) {
    const comments = await run.client.list<Comment>(`${repo}/issues/${issue.number}/comments?per_page=100`);
    const cur = currentTake(issue.number, comments);
    if (cur) pulls ??= await run.client.list<PullRequest>(`${repo}/pulls?state=open&per_page=100`);
    const pushedAt = cur ? await linkedPush(run.client, run.repository, pulls ?? [], cur) : null;
    views.push({ number: issue.number, comments, pushedAt });
  }
  const notes = planTakes(views, run.now.getTime());
  for (const note of notes) await run.client.write('POST', `${repo}/issues/${note.issue}/comments`, { body: note.body });
  log(`task takes: ${issues.length} task${issues.length === 1 ? '' : 's'} read, ${notes.length} note${notes.length === 1 ? '' : 's'} posted`);
  return notes.length;
}
