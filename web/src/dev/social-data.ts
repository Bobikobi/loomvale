/**
 * What the developers' area keeps of likes and comments (public issue 727, stage 2, PR3), as functions over the `DevStore`: no HTTP
 * here, so the handlers, the account deletion and the tests all use the same rules.
 *
 * Keys (all under `dev:`):
 *   counts            hash: `l:<item>` likes, `c:<item>` visible comments. One read gives the whole feed's numbers.
 *   mylikes:<uid>     set of the items this account likes. Its SADD/SREM answer drives the counts, so a double tap changes nothing.
 *   c:<item>          hash: comment id -> the comment (JSON). Ids sort by time. 200 at most; past that a new one is refused.
 *   ucom:<uid>        set of `<item>|<comment id>`: every comment of an account, for deleting the account and for blocking.
 *   reports:<id>      set of the accounts that reported a comment.
 *   blockedident:...  an identity (provider and subject) the team blocked; it outlives the account, so deleting it does not undo a block.
 *   rate:...          counters with an expiry.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { DevStore } from './store';

export const COMMENT_MAX_CHARS = 500;
/** a thread holds this many comments; a new one past it is refused (the team deletes, or the thread is simply full) */
export const THREAD_CAP = 200;
/** a thread read gives the newest this many */
export const THREAD_SHOWN = 50;
/** this many different accounts reporting a comment hides it until the team looks */
export const REPORT_HIDE_AT = 3;

/**
 * A report the team has handled (approved or dismissed) is kept this long and then the store removes it by its own expiry: no sweep
 * job, no cron (the owner's yes, 29 November 2026). A report nobody has handled stays until someone does.
 */
export const REPORT_KEEP_S = 90 * 86400;

/** The limits, per account unless the name says address. Past one, the route answers 429 with `Retry-After`. */
export const LIMITS = {
  like: { limit: 60, windowS: 3600 },
  commentShort: { limit: 5, windowS: 600 },
  commentDay: { limit: 30, windowS: 86400 },
  commentAddress: { limit: 20, windowS: 600 },
  report: { limit: 10, windowS: 3600 },
  remove: { limit: 30, windowS: 3600 },
  claim: { limit: 30, windowS: 3600 },
  voice: { limit: 120, windowS: 3600 },
  readAddress: { limit: 120, windowS: 600 },
} as const;
export type Limit = (typeof LIMITS)[keyof typeof LIMITS];

export interface CommentRecord {
  id: string;
  uid: string;
  /** the display name as it was when the comment was written, or "a developer" when the writer chose that */
  name: string;
  text: string;
  at: string;
  /** set while the comment is not shown: `reports` (enough accounts reported it) or `team` (a moderator hid it) */
  hidden?: 'reports' | 'team';
}

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
export const keys = {
  counts: 'dev:counts',
  mylikes: (uid: string) => `dev:mylikes:${uid}`,
  thread: (item: string) => `dev:c:${item}`,
  ucom: (uid: string) => `dev:ucom:${uid}`,
  reports: (id: string) => `dev:reports:${id}`,
  /** the reporters of a report that was dismissed, kept REPORT_KEEP_S; the open key is emptied so the next report counts from one */
  reportsDone: (id: string) => `dev:reportsdone:${id}`,
  blockedIdent: (provider: string, subject: string) => `dev:blockedident:${provider}:${subject}`,
  rate: (scope: string, who: string, window: number) => `dev:rate:${scope}:${sha(who).slice(0, 24)}:${window}`,
};

/** Count one use against a limit; true when this use is over it. */
export async function over(store: DevStore, scope: string, who: string, limit: Limit, nowMs: number): Promise<boolean> {
  const n = await store.incr(keys.rate(scope, who, Math.floor(nowMs / 1000 / limit.windowS)), limit.windowS);
  return n > limit.limit;
}

/**
 * A comment's text as it will be kept: a string with no control or invisible formatting characters (new lines stay, three in a
 * row become two), trimmed, 1 to 500 characters. Returns why it is refused when it is. It is only ever shown as text.
 */
export function cleanComment(raw: unknown): { text: string } | { error: 'empty' | 'too_long' | 'type' } {
  if (typeof raw !== 'string') return { error: 'type' };
  if (raw.length > COMMENT_MAX_CHARS * 4) return { error: 'too_long' };
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (c) => (c === '\n' ? c : ' '))
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text) return { error: 'empty' };
  if (Array.from(text).length > COMMENT_MAX_CHARS) return { error: 'too_long' };
  return { text };
}

const parse = (text: string | null): CommentRecord | null => {
  if (!text) return null;
  try {
    const r = JSON.parse(text) as CommentRecord;
    return r && typeof r.id === 'string' && typeof r.uid === 'string' && typeof r.text === 'string' ? r : null;
  } catch {
    return null;
  }
};

/** Comment ids sort by time: nine base-36 digits of the millisecond clock, then four random bytes. */
export const newCommentId = (nowMs: number): string => `${nowMs.toString(36).padStart(9, '0')}-${randomBytes(4).toString('hex')}`;
export const COMMENT_ID = /^[0-9a-z]{9}-[0-9a-f]{8}$/;

// ---------------------------------------------------------------- likes

/** Set an account's like on an item; `changed` is false when it already was so, and then no count moves. Returns the item's count. */
export async function setLike(store: DevStore, uid: string, item: string, on: boolean): Promise<{ changed: boolean; likes: number }> {
  const changed = on ? await store.sadd(keys.mylikes(uid), item) : await store.srem(keys.mylikes(uid), item);
  const field = `l:${item}`;
  const raw = changed ? await store.hincrby(keys.counts, field, on ? 1 : -1) : Number((await store.hget(keys.counts, field)) ?? 0);
  return { changed, likes: Math.max(0, raw) };
}

export const likesOf = (store: DevStore, uid: string): Promise<string[]> => store.smembers(keys.mylikes(uid));

/** The numbers of the whole feed, from the one hash. A number below zero (a half-finished write) reads as zero. */
export async function allCounts(store: DevStore): Promise<{ likes: Record<string, number>; comments: Record<string, number> }> {
  const out = { likes: {} as Record<string, number>, comments: {} as Record<string, number> };
  for (const [field, value] of Object.entries(await store.hgetall(keys.counts))) {
    const n = Math.max(0, Math.trunc(Number(value)) || 0);
    if (n > 0 && field.startsWith('l:')) out.likes[field.slice(2)] = n;
    else if (n > 0 && field.startsWith('c:')) out.comments[field.slice(2)] = n;
  }
  return out;
}

// ---------------------------------------------------------------- comments

/** Add a comment to an item's thread. Refuses when the thread is full. */
export async function addComment(
  store: DevStore,
  who: { id: string; name: string },
  item: string,
  text: string,
  asDeveloper: boolean,
  nowMs: number,
): Promise<CommentRecord | 'full'> {
  if ((await store.hlen(keys.thread(item))) >= THREAD_CAP) return 'full';
  const record: CommentRecord = { id: newCommentId(nowMs), uid: who.id, name: asDeveloper ? 'a developer' : who.name, text, at: new Date(nowMs).toISOString() };
  await store.hset(keys.thread(item), record.id, JSON.stringify(record));
  await store.sadd(keys.ucom(who.id), `${item}|${record.id}`);
  await store.hincrby(keys.counts, `c:${item}`, 1);
  return record;
}

export async function getComment(store: DevStore, item: string, id: string): Promise<CommentRecord | null> {
  return parse(await store.hget(keys.thread(item), id));
}

/** The newest comments of a thread, newest first. Hidden ones only when `withHidden` (the team's view). */
export async function readThread(store: DevStore, item: string, withHidden: boolean): Promise<CommentRecord[]> {
  const all = Object.values(await store.hgetall(keys.thread(item)))
    .map(parse)
    .filter((r): r is CommentRecord => r !== null && (withHidden || !r.hidden));
  return all.sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, THREAD_SHOWN);
}

/** Delete a comment for good: its record, its place in its writer's list, its reports, and its count if it was shown. */
export async function removeComment(store: DevStore, item: string, record: CommentRecord): Promise<void> {
  await store.hdel(keys.thread(item), record.id);
  await store.srem(keys.ucom(record.uid), `${item}|${record.id}`);
  await store.del(keys.reports(record.id), keys.reportsDone(record.id));
  if (!record.hidden) await store.hincrby(keys.counts, `c:${item}`, -1);
}

/** Hide (`reports` or `team`) or show (`null`) a comment, keeping the count of shown comments right. The record stays, for the team's audit. */
export async function setHidden(store: DevStore, item: string, record: CommentRecord, hidden: 'reports' | 'team' | null): Promise<void> {
  if ((record.hidden ?? null) === hidden) return;
  const wasShown = !record.hidden;
  const next: CommentRecord = { ...record };
  if (hidden) next.hidden = hidden;
  else delete next.hidden;
  await store.hset(keys.thread(item), record.id, JSON.stringify(next));
  if (wasShown && hidden) await store.hincrby(keys.counts, `c:${item}`, -1);
  if (!wasShown && !hidden) await store.hincrby(keys.counts, `c:${item}`, 1);
}

/**
 * The team has looked at the reports on a comment. Approved (the comment is hidden by the team): the reporters stay under the same
 * key, now with REPORT_KEEP_S to live. Dismissed (shown again): the reporters move to their own key with REPORT_KEEP_S to live and
 * the open key is cleared, or the next single report would hide the comment again at once. Either way the reports end by the
 * store's expiry; deleting the comment ends them sooner.
 */
export async function handleReports(store: DevStore, id: string, outcome: 'approved' | 'dismissed'): Promise<void> {
  if (outcome === 'approved') return store.expire(keys.reports(id), REPORT_KEEP_S);
  const reporters = await store.smembers(keys.reports(id));
  for (const who of reporters) await store.sadd(keys.reportsDone(id), who);
  if (reporters.length) await store.expire(keys.reportsDone(id), REPORT_KEEP_S);
  await store.del(keys.reports(id));
}

/** Every comment of an account, as `[item, record]`. */
async function commentsOf(store: DevStore, uid: string): Promise<[string, CommentRecord][]> {
  const out: [string, CommentRecord][] = [];
  for (const ref of await store.smembers(keys.ucom(uid))) {
    const at = ref.indexOf('|');
    if (at < 1) continue;
    const item = ref.slice(0, at);
    const record = await getComment(store, item, ref.slice(at + 1));
    if (record) out.push([item, record]);
  }
  return out;
}

/** Hide every shown comment of an account (a block). */
export async function hideAllOf(store: DevStore, uid: string): Promise<void> {
  for (const [item, record] of await commentsOf(store, uid)) await setHidden(store, item, record, 'team');
}

/** What deleting an account removes of its likes and comments: the likes are taken off the counts, the comments are deleted. */
export async function purgeSocial(store: DevStore, uid: string): Promise<void> {
  for (const [item, record] of await commentsOf(store, uid)) await removeComment(store, item, record);
  for (const item of await store.smembers(keys.mylikes(uid))) await store.hincrby(keys.counts, `l:${item}`, -1);
  await store.del(keys.mylikes(uid), keys.ucom(uid));
}
