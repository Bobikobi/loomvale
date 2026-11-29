/**
 * What the developers' area keeps of a taken task (public issue 727, stage 2, PR4), as functions over the `DevStore`.
 *
 * Keys (all under `dev:`):
 *   claim:<item>     the claim (JSON, see `Claim` in tools/src/hub/claims.ts). One taker per task: it is written with SET NX.
 *   claims           set of the items that have a claim, so the community loop (a read-only token) can list them all.
 *   myclaims:<uid>   set of the items an account has taken.
 *   claimlock:<item> a lock of ten seconds, held while a claim that ran out is replaced, so two takers cannot both replace it.
 *
 * Retention (the privacy lane's mend 1): a claim record holds the account id, the time and the shown name, so it ends by itself. Its
 * key and the account's `myclaims` key get a store expiry of the claim's end plus CLAIM_KEEP_DAYS, moved when the end moves (a commit on
 * the pull request renews the claim: `retain`).
 *
 * Whether a claim still holds is never stored: it is `holds()` of tools/src/hub/claims.ts over the hub data, the same for the
 * site and the loop. A claim that ran out is as good as free; the next person to take the task replaces it.
 */
import { CLAIM_DAYS, clockOf, holds, linkOf, MAX_OPEN_CLAIMS, progressOf, type Claim, type Clock, type Progress } from '../../../tools/src/hub/claims';
import type { HubData } from '@game/schema/hub';
import type { UserRecord } from './auth';
import type { DevStore } from './store';

export { CLAIM_DAYS, MAX_OPEN_CLAIMS };
export type HubView = Pick<HubData, 'feed' | 'gaps'>;

export const claimKeys = {
  claim: (item: string) => `dev:claim:${item}`,
  all: 'dev:claims',
  mine: (uid: string) => `dev:myclaims:${uid}`,
  lock: (item: string) => `dev:claimlock:${item}`,
};

export const DEVELOPER = 'a developer';
/** a claim record is removed from the store this many days after the claim's own end (privacy mend 1; the lane's number) */
export const CLAIM_KEEP_DAYS = 30;
const DAY_S = 86400;

/** Seconds a claim record may live: until its end plus CLAIM_KEEP_DAYS, at least one second. */
export function keepSeconds(claim: Claim, hub: HubView, nowMs: number): number {
  const end = Date.parse(clockOf(claim, linkOf(claim.item, hub), nowMs).expiresAt);
  return Math.max(1, Math.ceil((end + CLAIM_KEEP_DAYS * DAY_S * 1000 - nowMs) / 1000));
}

/**
 * Bring the store's expiry of an account's claims in line with the hub data now: each record lives until its end plus 30 days, the
 * account's list until the last of them. A record that is gone is taken off the lists on the way.
 */
export async function retain(store: DevStore, uid: string, hub: HubView, nowMs: number): Promise<void> {
  let latest = 0;
  for (const item of await store.smembers(claimKeys.mine(uid))) {
    const c = await getClaim(store, item);
    if (!c || c.uid !== uid) {
      await store.srem(claimKeys.mine(uid), item);
      if (!c) await store.srem(claimKeys.all, item);
      continue;
    }
    const ttl = keepSeconds(c, hub, nowMs);
    await store.expire(claimKeys.claim(item), ttl);
    latest = Math.max(latest, ttl);
  }
  if (latest > 0) await store.expire(claimKeys.mine(uid), latest);
}
const LABEL_MAX = 200;

const parse = (text: string | null): Claim | null => {
  if (!text) return null;
  try {
    const c = JSON.parse(text) as Claim;
    return c && typeof c.item === 'string' && typeof c.uid === 'string' && typeof c.at === 'string' ? c : null;
  } catch {
    return null;
  }
};

export const getClaim = async (store: DevStore, item: string): Promise<Claim | null> => parse(await store.get(claimKeys.claim(item)));

/** The name the public GitHub issue will show: the GitHub login, or the Google display name, or "a developer" when they chose that. */
export const publicName = (user: Pick<UserRecord, 'provider' | 'login' | 'name'>, asDeveloper: boolean): string =>
  asDeveloper ? DEVELOPER : user.provider === 'github' && user.login ? user.login : user.name;

/** The line a task has now: a pull request's title or a gap's line, kept short. */
export function labelOf(item: string, hub: HubView): string {
  const pr = item.startsWith('pr:') ? (hub.feed ?? []).find((i) => `pr:${i.number}` === item) : undefined;
  if (pr) return pr.title.slice(0, LABEL_MAX);
  const gap = (hub.gaps ?? []).find((g) => item.startsWith(`gap:${g.rule}:${g.id}:`));
  return gap ? `${gap.id}: ${gap.line}`.slice(0, LABEL_MAX) : item;
}

/** The items an account holds right now. The ones that ran out or finished are taken off its list on the way. */
async function heldBy(store: DevStore, uid: string, hub: HubView, nowMs: number): Promise<string[]> {
  const held: string[] = [];
  for (const item of await store.smembers(claimKeys.mine(uid))) {
    const c = await getClaim(store, item);
    if (c && c.uid === uid && holds(c, hub, nowMs)) held.push(item);
    else await store.srem(claimKeys.mine(uid), item);
  }
  return held;
}

export type TakeResult = { ok: true; claim: Claim; renewedOwn: boolean } | { ok: false; why: 'taken' | 'limit' | 'gone' };

/** Take a task for an account. Taking one's own task again changes nothing and is not an error. */
export async function takeTask(store: DevStore, user: UserRecord, item: string, asDeveloper: boolean, hub: HubView, nowMs: number): Promise<TakeResult> {
  const link = linkOf(item, hub);
  if (progressOf(item, link) === 'done') return { ok: false, why: 'gone' };
  const claim: Claim = { item, uid: user.id, at: new Date(nowMs).toISOString(), label: labelOf(item, hub), who: publicName(user, asDeveloper) };
  const existing = await getClaim(store, item);
  if (existing && existing.uid === user.id && holds(existing, hub, nowMs)) return { ok: true, claim: existing, renewedOwn: true };
  if ((await heldBy(store, user.id, hub, nowMs)).length >= MAX_OPEN_CLAIMS) return { ok: false, why: 'limit' };
  const ttl = keepSeconds(claim, hub, nowMs);
  let written = await store.setnx(claimKeys.claim(item), JSON.stringify(claim), ttl);
  if (!written) {
    const current = await getClaim(store, item);
    if (current && holds(current, hub, nowMs)) return { ok: false, why: 'taken' };
    // the claim there ran out (or cannot be read): replace it, one taker at a time
    if (!(await store.setnx(claimKeys.lock(item), '1', 10))) return { ok: false, why: 'taken' };
    try {
      const again = await getClaim(store, item);
      if (again && holds(again, hub, nowMs)) return { ok: false, why: 'taken' };
      if (again) await store.srem(claimKeys.mine(again.uid), item);
      await store.set(claimKeys.claim(item), JSON.stringify(claim), ttl);
      written = true;
    } finally {
      await store.del(claimKeys.lock(item));
    }
  }
  await store.sadd(claimKeys.all, item);
  await store.sadd(claimKeys.mine(user.id), item);
  await retain(store, user.id, hub, nowMs);
  // two takes at once can both pass the count above: count again now that this one is written, and undo it if the account is over
  if ((await heldBy(store, user.id, hub, nowMs)).length > MAX_OPEN_CLAIMS) {
    await giveBack(store, user, item);
    return { ok: false, why: 'limit' };
  }
  return { ok: true, claim, renewedOwn: false };
}

/** Give a task back. Only the taker can; giving back what is not one's own is refused, giving back twice is harmless. */
export async function giveBack(store: DevStore, user: Pick<UserRecord, 'id'>, item: string): Promise<'ok' | 'not_yours' | 'busy'> {
  // the lock the replacing of a claim that ran out holds: between the read and the delete the claim must not change hands
  if (!(await store.setnx(claimKeys.lock(item), '1', 10))) return 'busy';
  try {
    const c = await getClaim(store, item);
    if (c && c.uid !== user.id) return 'not_yours';
    if (c) await store.del(claimKeys.claim(item));
    await store.srem(claimKeys.all, item);
    await store.srem(claimKeys.mine(user.id), item);
    return 'ok';
  } finally {
    await store.del(claimKeys.lock(item));
  }
}

export interface MyClaim {
  item: string;
  label: string;
  who: string;
  taken: string;
  progress: Progress;
  pr: number | null;
  expiresAt: string;
  state: Clock['state'];
  leftMs: number;
}

/** What "My work" shows: the account's claims with where each stands, read from the hub data, soonest to run out first. */
export async function myWork(store: DevStore, uid: string, hub: HubView, nowMs: number): Promise<MyClaim[]> {
  const out: MyClaim[] = [];
  for (const item of (await store.smembers(claimKeys.mine(uid))).slice(0, 50)) {
    const c = await getClaim(store, item);
    if (!c || c.uid !== uid) continue;
    const link = linkOf(item, hub);
    const clock = clockOf(c, link, nowMs);
    out.push({ item, label: c.label, who: c.who, taken: c.at, progress: progressOf(item, link), pr: link.pr, expiresAt: clock.expiresAt, state: clock.state, leftMs: clock.leftMs });
  }
  return out.sort((a, b) => a.leftMs - b.leftMs);
}

/** Deleting an account frees what it took. */
export async function purgeClaims(store: DevStore, uid: string): Promise<void> {
  for (const item of await store.smembers(claimKeys.mine(uid))) {
    const c = await getClaim(store, item);
    if (c && c.uid === uid) {
      await store.del(claimKeys.claim(item));
      await store.srem(claimKeys.all, item);
    }
  }
  await store.del(claimKeys.mine(uid));
}
