/**
 * What the developers' feed keeps of a player's words (public issue 727, item 3b; docs/legal/STRIP_RULE.md R2 to R9, inventory row
 * DV-10), as functions over the `DevStore`: no HTTP here, so the routes, the intake and the tests use the same rules.
 *
 * Keys (all under `dev:feed:`):
 *   <id>       the entry, JSON of exactly the closed record of `schema/src/feed.ts` and nothing beside it. A held entry's key ends
 *              FEED_HOLD_S after it arrived; approving moves the end to FEED_KEEP_S after the approval.
 *   held       set of the ids waiting for a person (R5). Capped at FEED_HELD_CAP: a message that finds it full is not kept.
 *   ok         set of the ids a team member approved: the only ones a developer is shown.
 *   why:<id>   the reasons the entry needs reading (JSON list of short codes, never the text); ends with the entry.
 * Nothing here is written with a time, an address, an account or a link to the public issue (R2, R3), and the index sets carry no
 * counter: a list is ordered by the entry's `day` only.
 */
import { type FeedEntry, feedEntryOk } from '@game/schema/feed';
import { makeEntry, stripText, type FeedInput } from '../feedback/strip';
import type { DevStore } from './store';

/** an entry a team member approved is kept this long after the approval, then goes (R7; the owner's 90 days, 29.11) */
export const FEED_KEEP_S = 90 * 86400;
/** an entry nobody has handled ends this long after it arrived (the manager's ruling 30.11), so the queue cannot hold text for ever */
export const FEED_HOLD_S = 180 * 86400;
/** how many entries wait for a person at once; past it a new message is not kept (the public issue still has it) */
export const FEED_HELD_CAP = 300;
/** how many approved entries are kept at once; the team removes some before approving more */
export const FEED_OK_CAP = 500;

export const FEED_ID = /^[0-9a-f]{32}$/;

export const feedKeys = {
  entry: (id: string) => `dev:feed:${id}`,
  held: 'dev:feed:held',
  ok: 'dev:feed:ok',
  why: (id: string) => `dev:feed:why:${id}`,
};

function parseEntry(text: string | null): FeedEntry | null {
  if (!text) return null;
  try {
    const v: unknown = JSON.parse(text);
    return feedEntryOk(v) ? v : null;
  } catch {
    return null;
  }
}

function parseWhy(text: string | null): string[] {
  try {
    const v: unknown = text ? JSON.parse(text) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 20) : [];
  } catch {
    return [];
  }
}

/** The one write of an entry: refused unless it is the closed record at its own kind's length. */
export async function writeEntry(store: DevStore, entry: FeedEntry, ttlS: number): Promise<boolean> {
  if (!feedEntryOk(entry)) return false;
  await store.set(feedKeys.entry(entry.id), JSON.stringify(entry), ttlS);
  return true;
}

/**
 * How many entries a set holds that are still alive. The sets have no end of their own, so an id whose entry has ended is only
 * known by its missing key: they are dropped here, which keeps a queue nobody opened from filling with dead ids and refusing for good.
 */
async function liveCount(store: DevStore, set: string): Promise<number> {
  const ids = await store.smembers(set);
  if (!ids.length) return 0;
  const values = await store.mget(ids.map((id) => feedKeys.entry(id)));
  let live = 0;
  for (const [i, id] of ids.entries()) {
    if (values[i] !== null && values[i] !== undefined) live++;
    else await store.srem(set, id);
  }
  return live;
}

/** Whether a set is at its cap; the dead ids are cleared before the answer is given, and only when the raw count says it might be full. */
async function atCap(store: DevStore, set: string, cap: number): Promise<boolean> {
  if ((await store.smembers(set)).length < cap) return false;
  return (await liveCount(store, set)) >= cap;
}

/**
 * A player's message arrives (R1: the in-game feedback and review, and the placed-record report). It is stripped before anything is
 * written (R4), then it waits for a person (R5): `held`, with the reasons beside it when something stood out. The entry key gets its
 * end before the id joins the queue, so a half-finished write cannot leave text that never ends.
 */
export async function receive(store: DevStore, input: FeedInput, now: Date): Promise<'held' | 'empty' | 'full'> {
  const made = makeEntry(input, now);
  if (!made) return 'empty';
  if (await atCap(store, feedKeys.held, FEED_HELD_CAP)) return 'full';
  if (!(await writeEntry(store, made.entry, FEED_HOLD_S))) return 'empty';
  if (made.check.length) await store.set(feedKeys.why(made.entry.id), JSON.stringify(made.check), FEED_HOLD_S);
  await store.sadd(feedKeys.held, made.entry.id);
  return 'held';
}

/** The entries of an index set, newest day first; an id whose entry has ended is dropped from the set. */
async function readSet(store: DevStore, set: string): Promise<FeedEntry[]> {
  const ids = (await store.smembers(set)).filter((id) => FEED_ID.test(id));
  if (!ids.length) return [];
  const values = await store.mget(ids.map(feedKeys.entry));
  const out: FeedEntry[] = [];
  for (const [i, id] of ids.entries()) {
    const entry = parseEntry(values[i] ?? null);
    if (entry && entry.id === id) out.push(entry);
    else await store.srem(set, id);
  }
  return out.sort((a, b) => (a.day === b.day ? (a.id < b.id ? 1 : -1) : a.day < b.day ? 1 : -1));
}

/** What a developer is shown: the approved entries only. */
export const approved = (store: DevStore): Promise<FeedEntry[]> => readSet(store, feedKeys.ok);

/** What the team sees to decide: the waiting entries, each with why it needs reading. */
export async function queue(store: DevStore): Promise<{ entry: FeedEntry; why: string[] }[]> {
  const entries = await readSet(store, feedKeys.held);
  const whys = entries.length ? await store.mget(entries.map((e) => feedKeys.why(e.id))) : [];
  return entries.map((entry, i) => ({ entry, why: parseWhy(whys[i] ?? null) }));
}

/** `edited` keeps the characters of `original` in their order and may leave any out; nothing is added. */
export function onlyRemoves(original: string, edited: string): boolean {
  const from = Array.from(original);
  let at = 0;
  for (const ch of Array.from(edited)) {
    while (at < from.length && from[at] !== ch) at++;
    if (at === from.length) return false;
    at++;
  }
  return true;
}

export type Decision = 'approved' | 'gone' | 'not_removal' | 'empty' | 'full';

/**
 * A team member approves a waiting entry, with the words they took out if they took any out (R5: out, never in). The text is
 * stripped again after the edit, because taking a character out can make a pattern. The entry then lives FEED_KEEP_S from now (R7).
 * An id that is not waiting (already handled, removed, ended) is `gone`, so a double press does nothing. The caps are soft: checked before the write, not atomic with it.
 */
export async function approve(store: DevStore, id: string, edited?: string): Promise<Decision> {
  if (!FEED_ID.test(id)) return 'gone';
  const entry = parseEntry(await store.get(feedKeys.entry(id)));
  if (!entry) {
    await store.srem(feedKeys.held, id);
    return 'gone';
  }
  let next = entry;
  if (edited !== undefined && edited !== entry.text) {
    if (!onlyRemoves(entry.text, edited)) return 'not_removal';
    next = { ...entry, text: stripText(edited, entry.text.length).text };
    if (next.text === '' && entry.rating === undefined && !entry.liked && !entry.confused) return 'empty';
  }
  if (await atCap(store, feedKeys.ok, FEED_OK_CAP)) return 'full';
  // only the press that takes the id off the queue goes on
  if (!(await store.srem(feedKeys.held, id))) return 'gone';
  try {
    if (!(await writeEntry(store, next, FEED_KEEP_S))) throw new Error('refused');
    await store.sadd(feedKeys.ok, id);
  } catch (e) {
    // the id left the queue; if a later step failed it goes back, so its text is never left where nobody can see or delete it
    await store.sadd(feedKeys.held, id).catch(() => undefined);
    if (e instanceof Error && e.message === 'refused') return 'empty';
    throw e;
  }
  await store.del(feedKeys.why(id));
  return 'approved';
}

/** Delete an entry for good, waiting or approved: its record, its reasons and its place in both sets (R7). False when none was there. */
export async function remove(store: DevStore, id: string): Promise<boolean> {
  if (!FEED_ID.test(id)) return false;
  const existed = (await store.get(feedKeys.entry(id))) !== null;
  await store.del(feedKeys.entry(id), feedKeys.why(id));
  const a = await store.srem(feedKeys.held, id);
  const b = await store.srem(feedKeys.ok, id);
  return existed || a || b;
}
