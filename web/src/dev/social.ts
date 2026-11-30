/**
 * Likes, comments and their moderation for the developers' area (public issue 727, stage 2, PR3): the handlers behind
 * /api/dev/{social,likes,like,comments,comment-delete,report,mod}. Each is a function over a request and the `SocialDeps`, so the tests
 * run on a fake store. The rules the plan set from day one:
 *  - only a signed-in account writes; every POST comes from this site (Origin) and from a session cookie that is SameSite=Lax;
 *  - an id the feed never listed is refused, so the store cannot be filled with made-up keys;
 *  - limits per account and per address (LIMITS in social-data.ts), 429 with Retry-After past them;
 *  - a comment is text, 500 characters, shown as text only (the page never builds markup from it);
 *  - three different accounts reporting a comment hide it until the team looks; the team (a GitHub sign-in on the list) hides, shows,
 *    deletes and blocks; a developer deletes their own comments, and deleting the account takes their likes and comments with it;
 *  - when the store is missing or fails, the answer is 503 and the page shows nothing: a count is never made up as 0.
 */
import { clientIp, currentUser, fromThisSite, isTeam, json, type Deps, type UserRecord, userKey } from './auth';
import {
  addComment,
  allCounts,
  cleanComment,
  COMMENT_ID,
  getComment,
  handleReports,
  hideAllOf,
  keys,
  LIMITS,
  likesOf,
  over,
  readThread,
  REPORT_HIDE_AT,
  removeComment,
  setHidden,
  setLike,
  type CommentRecord,
  type Limit,
} from './social-data';
import { ITEM_PATTERN } from '../data/dev-items';
import type { DevStore } from './store';

export interface SocialDeps extends Deps {
  /** every item the feed of this build lists (data/dev-items.ts itemsOf) */
  items: ReadonlySet<string>;
}

const MAX_BODY = 4000;
export const tooMany = (limit: Limit): Response => json(429, { error: 'rate' }, { 'Retry-After': String(limit.windowS) });
export const closed = (): Response => json(503, { error: 'closed' });
export const validItem = (raw: unknown, deps: SocialDeps): raw is string => typeof raw === 'string' && ITEM_PATTERN.test(raw) && deps.items.has(raw);

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return null;
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** What a reader of a thread is given of a comment. The writer's account id never leaves the server. */
function view(r: CommentRecord, viewer: string | null, team: boolean): Record<string, unknown> {
  return { id: r.id, name: r.name, text: r.text, at: r.at, mine: viewer !== null && r.uid === viewer, ...(team ? { hidden: r.hidden ?? null } : {}) };
}

/** Run a write for a signed-in, not blocked account, from this site, with a JSON body; any store failure is a 503. */
export async function write(request: Request, deps: Deps, run: (user: UserRecord, body: Record<string, unknown>, store: DevStore) => Promise<Response>): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method' }, { Allow: 'POST' });
  if (!fromThisSite(request)) return json(403, { error: 'origin' });
  if (!deps.store) return closed();
  try {
    const found = await currentUser(request, deps);
    if (!found) return json(401, { error: 'signed_out' });
    if (found.user.blocked) return json(403, { error: 'blocked' });
    const body = await readBody(request);
    if (!body) return json(400, { error: 'body' });
    const res = await run(found.user, body, deps.store);
    if (found.renewed) res.headers.append('Set-Cookie', found.renewed);
    return res;
  } catch {
    return json(503, { error: 'store' });
  }
}

/** GET /api/dev/social: the numbers of the whole feed. Public and the same for everyone, so a shared cache may hold it for 30 s. */
export async function counts(request: Request, deps: SocialDeps): Promise<Response> {
  if (request.method !== 'GET') return json(405, { error: 'method' }, { Allow: 'GET' });
  if (!deps.store) return closed();
  try {
    // a cache hit never reaches here; an address that asks past the limit (by changing the query to dodge the cache) is slowed
    if (await over(deps.store, 'read', clientIp(request), LIMITS.readAddress, deps.now)) return tooMany(LIMITS.readAddress);
    const body = await allCounts(deps.store);
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
    });
  } catch {
    return json(503, { error: 'store' });
  }
}

/** GET /api/dev/likes: the items the signed-in account likes. */
export async function likes(request: Request, deps: SocialDeps): Promise<Response> {
  if (request.method !== 'GET') return json(405, { error: 'method' }, { Allow: 'GET' });
  if (!deps.store) return closed();
  try {
    const found = await currentUser(request, deps);
    const headers: Record<string, string> = found?.renewed ? { 'Set-Cookie': found.renewed } : {};
    if (!found) return json(200, { signedIn: false, items: [] }, headers);
    return json(200, { signedIn: true, items: (await likesOf(deps.store, found.user.id)).filter((i) => deps.items.has(i)) }, headers);
  } catch {
    return json(503, { error: 'store' });
  }
}

/** POST /api/dev/like `{item, on}`: set the account's like. Answers `{on, likes}`: the item's count after. */
export const like = (request: Request, deps: SocialDeps): Promise<Response> =>
  write(request, deps, async (user, body, store) => {
    const item = body['item'];
    const on = body['on'];
    if (!validItem(item, deps) || typeof on !== 'boolean') return json(400, { error: 'item' });
    if (await over(store, 'like', user.id, LIMITS.like, deps.now)) return tooMany(LIMITS.like);
    const { likes: n } = await setLike(store, user.id, item, on);
    return json(200, { on, likes: n });
  });

/** GET /api/dev/comments?item=...: the newest comments of an item, newest first. The team also sees the hidden ones, marked. */
export async function comments(request: Request, deps: SocialDeps): Promise<Response> {
  if (request.method === 'POST') return postComment(request, deps);
  if (request.method !== 'GET') return json(405, { error: 'method' }, { Allow: 'GET, POST' });
  const item = new URL(request.url).searchParams.get('item');
  if (!validItem(item, deps)) return json(400, { error: 'item' });
  if (!deps.store) return closed();
  try {
    if (await over(deps.store, 'read', clientIp(request), LIMITS.readAddress, deps.now)) return tooMany(LIMITS.readAddress);
    const found = await currentUser(request, deps);
    const team = found ? isTeam(found.user, deps.team) : false;
    const list = await readThread(deps.store, item, team);
    const headers: Record<string, string> = found?.renewed ? { 'Set-Cookie': found.renewed } : {};
    return json(200, { item, signedIn: Boolean(found), team, comments: list.map((r) => view(r, found?.user.id ?? null, team)) }, headers);
  } catch {
    return json(503, { error: 'store' });
  }
}

/** POST /api/dev/comments `{item, text, asDeveloper?}`: write a comment. `asDeveloper` shows "a developer" in place of the account's name. */
const postComment = (request: Request, deps: SocialDeps): Promise<Response> =>
  write(request, deps, async (user, body, store) => {
    const item = body['item'];
    if (!validItem(item, deps)) return json(400, { error: 'item' });
    const clean = cleanComment(body['text']);
    if ('error' in clean) return json(400, { error: clean.error });
    if (await over(store, 'commentaddr', clientIp(request), LIMITS.commentAddress, deps.now)) return tooMany(LIMITS.commentAddress);
    if (await over(store, 'commentshort', user.id, LIMITS.commentShort, deps.now)) return tooMany(LIMITS.commentShort);
    if (await over(store, 'commentday', user.id, LIMITS.commentDay, deps.now)) return tooMany(LIMITS.commentDay);
    const made = await addComment(store, user, item, clean.text, body['asDeveloper'] === true, deps.now);
    if (made === 'full') return json(409, { error: 'full' });
    return json(201, { comment: view(made, user.id, false) });
  });

/** POST /api/dev/comment-delete `{item, id}`: the writer deletes their own comment; the team can delete any. */
export const commentDelete = (request: Request, deps: SocialDeps): Promise<Response> =>
  write(request, deps, async (user, body, store) => {
    const { item, id } = body;
    if (!validItem(item, deps) || typeof id !== 'string' || !COMMENT_ID.test(id)) return json(400, { error: 'item' });
    if (await over(store, 'remove', user.id, LIMITS.remove, deps.now)) return tooMany(LIMITS.remove);
    const record = await getComment(store, item, id);
    if (!record) return json(404, { error: 'gone' });
    if (record.uid !== user.id && !isTeam(user, deps.team)) return json(403, { error: 'not_yours' });
    await removeComment(store, item, record);
    return json(200, { ok: true });
  });

/** POST /api/dev/report `{item, id}`: report a comment. Each account counts once; the third different account hides it. */
export const report = (request: Request, deps: SocialDeps): Promise<Response> =>
  write(request, deps, async (user, body, store) => {
    const { item, id } = body;
    if (!validItem(item, deps) || typeof id !== 'string' || !COMMENT_ID.test(id)) return json(400, { error: 'item' });
    if (await over(store, 'report', user.id, LIMITS.report, deps.now)) return tooMany(LIMITS.report);
    const record = await getComment(store, item, id);
    if (!record) return json(404, { error: 'gone' });
    if (record.uid === user.id) return json(400, { error: 'own' });
    if (await store.sadd(keys.reports(id), user.id)) {
      const reporters = (await store.smembers(keys.reports(id))).length;
      if (reporters >= REPORT_HIDE_AT && !record.hidden) await setHidden(store, item, record, 'reports');
    }
    return json(200, { ok: true });
  });

/**
 * POST /api/dev/mod `{action, item, id}` for the team: `hide`, `unhide` (also empties the open reports, or the next one hides it at once; handled reports live 90 days, see `handleReports`),
 * `block` (the writer of that comment cannot like, comment or report; their comments are hidden; the block outlives an account
 * deletion) and `unblock`. The team names a comment, never an account id: no id of a developer reaches a page.
 */
export const mod = (request: Request, deps: SocialDeps): Promise<Response> =>
  write(request, deps, async (user, body, store) => {
    if (!isTeam(user, deps.team)) return json(403, { error: 'team' });
    const { action, item, id } = body;
    if (!validItem(item, deps) || typeof id !== 'string' || !COMMENT_ID.test(id)) return json(400, { error: 'item' });
    const record = await getComment(store, item, id);
    if (!record) return json(404, { error: 'gone' });
    if (action === 'hide') {
      await setHidden(store, item, record, 'team');
      await handleReports(store, id, 'approved');
    } else if (action === 'unhide') {
      await setHidden(store, item, record, null);
      await handleReports(store, id, 'dismissed');
    } else if (action === 'block' || action === 'unblock') {
      const text = await store.get(userKey(record.uid));
      const target = text ? (JSON.parse(text) as UserRecord) : null;
      if (!target) return json(404, { error: 'gone' });
      if (isTeam(target, deps.team)) return json(400, { error: 'team_member' });
      if (action === 'block') {
        await store.set(userKey(target.id), JSON.stringify({ ...target, blocked: true }));
        await store.set(keys.blockedIdent(target.provider, target.subject), '1');
        await hideAllOf(store, target.id);
        await handleReports(store, id, 'approved');
      } else {
        const { blocked: _blocked, ...rest } = target;
        await store.set(userKey(target.id), JSON.stringify(rest));
        await store.del(keys.blockedIdent(target.provider, target.subject));
      }
    } else return json(400, { error: 'action' });
    return json(200, { ok: true });
  });
