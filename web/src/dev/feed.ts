/**
 * The developers' feed of player words and the team's queue (public issue 727, item 3b; docs/legal/STRIP_RULE.md R5, R7): the
 * handlers behind /api/dev/{voices,voice-mod}. Each is a function over a request and the area's `Deps`, so the tests run on a fake
 * store. The rules:
 *  - only a signed-in account reads; the answer is for that account and is never kept by a shared cache;
 *  - a developer is given the approved entries only; the waiting ones, with the reasons they need reading, go to the team alone;
 *  - the team approves (with words taken out, never put in) or deletes; a POST comes from this site (Origin) and a team session;
 *  - the answer carries the closed record of the entry and nothing else: no account, address, time or link to the public issue.
 */
import { clientIp, currentUser, isTeam, json, type Deps } from './auth';
import { approve, approved, FEED_ID, queue, remove } from './feed-data';
import { LIMITS, over } from './social-data';
import { closed, tooMany, write } from './social';
import { FEED_KINDS, type FeedEntry } from '@game/schema/feed';

/** `kind` and `rating` are the filters of a read; each narrows the list, none widens it. */
function filtered(list: FeedEntry[], url: URL): FeedEntry[] {
  const kind = url.searchParams.get('kind');
  const rating = Number(url.searchParams.get('rating'));
  return list
    .filter((e) => !kind || e.kind === kind)
    .filter((e) => !rating || e.rating === rating)
    .slice(0, 100);
}

/** GET /api/dev/voices[?kind=feedback|review|report][&rating=1..5][&queue=1]: the approved entries; with `queue=1` and a team session, also the waiting ones. */
export async function voices(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'GET') return json(405, { error: 'method' }, { Allow: 'GET' });
  if (!deps.store) return closed();
  const url = new URL(request.url);
  const kind = url.searchParams.get('kind');
  if (kind && !(FEED_KINDS as readonly string[]).includes(kind)) return json(400, { error: 'kind' });
  const rating = url.searchParams.get('rating');
  if (rating && !/^[1-5]$/.test(rating)) return json(400, { error: 'rating' });
  try {
    if (await over(deps.store, 'read', clientIp(request), LIMITS.readAddress, deps.now)) return tooMany(LIMITS.readAddress);
    const found = await currentUser(request, deps);
    const headers: Record<string, string> = found?.renewed ? { 'Set-Cookie': found.renewed } : {};
    if (!found) return json(401, { error: 'signed_out' }, headers);
    if (found.user.blocked) return json(403, { error: 'blocked' }, headers);
    const team = isTeam(found.user, deps.team);
    const body: Record<string, unknown> = { team, voices: filtered(await approved(deps.store), url) };
    if (team && url.searchParams.get('queue') === '1') {
      body['queue'] = (await queue(deps.store)).filter((q) => filtered([q.entry], url).length).map((q) => ({ ...q.entry, why: q.why }));
    }
    return json(200, body, headers);
  } catch {
    return json(503, { error: 'store' });
  }
}

/** POST /api/dev/voice-mod `{action: "approve", id, text?}` or `{action: "delete", id}`: the team only. */
export const voiceMod = (request: Request, deps: Deps): Promise<Response> =>
  write(request, deps, async (user, body, store) => {
    if (!isTeam(user, deps.team)) return json(403, { error: 'team' });
    const { action, id, text } = body;
    if (typeof id !== 'string' || !FEED_ID.test(id)) return json(400, { error: 'id' });
    if (action !== 'approve' && action !== 'delete') return json(400, { error: 'action' });
    if (text !== undefined && (typeof text !== 'string' || text.length > 1200)) return json(400, { error: 'text' });
    if (await over(store, 'voice', user.id, LIMITS.voice, deps.now)) return tooMany(LIMITS.voice);
    if (action === 'delete') return (await remove(store, id)) ? json(200, { ok: true }) : json(404, { error: 'gone' });
    const done = await approve(store, id, text);
    if (done === 'gone') return json(404, { error: 'gone' });
    if (done !== 'approved') return json(409, { error: done });
    return json(200, { ok: true });
  });
