/**
 * Taking a task, for the developers' area (public issue 727, stage 2, PR4): the handlers behind /api/dev/{claim,claims,mywork}. Each is
 * a function over a request and the `ClaimDeps`, so the tests run on a fake store.
 *  - POST /api/dev/claim `{item, action: "take" | "give", asDeveloper?}`: a signed-in account takes a task or gives it back. One
 *    taker per task, three tasks per account, a claim lasts seven days and activity on the answering pull request renews it
 *    (tools/src/hub/claims.ts). The public GitHub issue shows the taker's GitHub login, or a Google display name, or "a developer".
 *  - GET /api/dev/claims: which tasks are taken, never by whom. Public and the same for everyone, so a shared cache holds it 30 s.
 *  - GET /api/dev/mywork: the signed-in account's own claims, with the clock and where each stands.
 */
import { clientIp, currentUser, json } from './auth';
import { claimKeys, getClaim, giveBack, myWork, publicName, retain, takeTask } from './claim-data';
import { clockOf, holds, linkOf } from '../../../tools/src/hub/claims';
import { LIMITS, over } from './social-data';
import { tooMany, validItem, write, type SocialDeps } from './social';
import type { HubView } from './claim-data';

export interface ClaimDeps extends SocialDeps {
  /** the feed and the gaps of this build: what the clock and the progress are read from */
  hub: HubView;
}

const closed = (): Response => json(503, { error: 'closed' });

/** POST /api/dev/claim */
export const claim = (request: Request, deps: ClaimDeps): Promise<Response> =>
  write(request, deps, async (user, body, store) => {
    const { item, action } = body;
    if (!validItem(item, deps) || (action !== 'take' && action !== 'give')) return json(400, { error: 'item' });
    if (await over(store, 'claim', user.id, LIMITS.claim, deps.now)) return tooMany(LIMITS.claim);
    if (action === 'give') {
      const gave = await giveBack(store, user, item);
      if (gave === 'ok') await retain(store, user.id, deps.hub, deps.now);
      return gave === 'ok' ? json(200, { ok: true }) : gave === 'busy' ? json(409, { error: 'busy' }) : json(403, { error: 'not_yours' });
    }
    const r = await takeTask(store, user, item, body['asDeveloper'] === true, deps.hub, deps.now);
    if (!r.ok) return json(r.why === 'gone' ? 410 : 409, { error: r.why });
    return json(200, { ok: true, expiresAt: clockOf(r.claim, linkOf(item, deps.hub), deps.now).expiresAt, who: r.claim.who });
  });

/** GET /api/dev/claims: the tasks that are taken and still held. Never who took them. */
export async function claims(request: Request, deps: ClaimDeps): Promise<Response> {
  if (request.method !== 'GET') return json(405, { error: 'method' }, { Allow: 'GET' });
  if (!deps.store) return closed();
  try {
    if (await over(deps.store, 'read', clientIp(request), LIMITS.readAddress, deps.now)) return tooMany(LIMITS.readAddress);
    const taken: string[] = [];
    const renewed = new Set<string>();
    for (const item of (await deps.store.smembers(claimKeys.all)).slice(0, 300)) {
      const c = await getClaim(deps.store, item);
      if (c && deps.items.has(item) && holds(c, deps.hub, deps.now)) {
        taken.push(item);
        // a commit on the pull request moved the claim's end: its record's expiry moves with it (privacy mend 1)
        const seen = linkOf(item, deps.hub).activity;
        if (seen && Date.parse(seen) > Date.parse(c.at)) renewed.add(c.uid);
      }
    }
    for (const uid of [...renewed].slice(0, 20)) await retain(deps.store, uid, deps.hub, deps.now);
    return new Response(JSON.stringify({ taken }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
    });
  } catch {
    return json(503, { error: 'store' });
  }
}

/** GET /api/dev/mywork */
export async function mywork(request: Request, deps: ClaimDeps): Promise<Response> {
  if (request.method !== 'GET') return json(405, { error: 'method' }, { Allow: 'GET' });
  if (!deps.store) return closed();
  try {
    const found = await currentUser(request, deps);
    const headers: Record<string, string> = found?.renewed ? { 'Set-Cookie': found.renewed } : {};
    if (!found) return json(200, { signedIn: false, claims: [] }, headers);
    await retain(deps.store, found.user.id, deps.hub, deps.now);
    return json(200, { signedIn: true, provider: found.user.provider, who: publicName(found.user, false), claims: await myWork(deps.store, found.user.id, deps.hub, deps.now) }, headers);
  } catch {
    return json(503, { error: 'store' });
  }
}
