// Taking a task in the developers' area (public #727, stage 2, PR4) on a fake store: one taker, seven days, three at a time.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { HubFeedItem, HubGap } from '@game/schema/hub';
import { deleteAccount, SESSION_COOKIE, type UserRecord } from '../src/dev/auth';
import { claim, claims, mywork, type ClaimDeps } from '../src/dev/claim';
import { CLAIM_KEEP_DAYS, claimKeys, getClaim, labelOf, myWork, publicName, takeTask } from '../src/dev/claim-data';
import { MAX_OPEN_CLAIMS } from '../../tools/src/hub/claims';
import { gapItem, prItem } from '../src/data/dev-items';
import type { DevStore } from '../src/dev/store';
import { FakeStore } from './dev-fake-store';

const ORIGIN = 'https://loomvale.vercel.app';
const DAY = 86_400_000;
const NOW = Date.parse('2026-11-29T10:00:00Z');
const gap = (id: string): HubGap => ({ rule: 'no_picture', id, file: `content/core/npcs/${id}.json`, url: 'https://github.com/Bobikobi/loomvale/blob/develop/x.json', line: `no picture yet: ${id}` });
const GAPS = ['a', 'b', 'c', 'd'].map(gap);
const pull = (number: number, pushed_at: string, missing: HubGap[] = []): HubFeedItem => ({
  number, title: `Pull ${number}`, url: `https://github.com/Bobikobi/loomvale/pull/${number}`, author: 'someone', maker: 'person', state: 'review', created_at: '2026-11-20T00:00:00Z', updated_at: pushed_at, pushed_at, missing,
});
const FEED = [pull(12, '2026-11-28T00:00:00Z')];
const hubOf = (feed: HubFeedItem[] = FEED, gaps: HubGap[] = GAPS) => ({ feed, gaps });
const itemsOf = (feed: HubFeedItem[], gaps: HubGap[]) => new Set([...feed.map((p) => prItem(p.number)), ...gaps.map(gapItem)]);
const sha = (t: string): string => createHash('sha256').update(t).digest('hex');

async function person(store: DevStore, name: string, over: Partial<UserRecord> = {}): Promise<{ user: UserRecord; cookie: string }> {
  const user: UserRecord = { id: `u-${name}`, provider: 'google', subject: `sub-${name}`, name, avatar: null, created: new Date(NOW).toISOString(), ...over };
  const token = `token-${name}-`.padEnd(43, 'x');
  await store.set(`dev:user:${user.id}`, JSON.stringify(user));
  await store.set(`dev:sess:${sha(token)}`, JSON.stringify({ uid: user.id, exp: Math.floor(NOW / 1000) + 3600 * 24 * 30 }));
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}
const deps = (store: DevStore | null, over: Partial<ClaimDeps> = {}): ClaimDeps => {
  const hub = over.hub ?? hubOf();
  return { store, env: {}, fetch, now: NOW, team: [], items: itemsOf(hub.feed ?? [], hub.gaps ?? []), hub, ...over };
};
const call = (path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string | null } = {}): Request => {
  const headers = new Headers();
  if (init.cookie) headers.set('cookie', init.cookie);
  if (init.origin !== null) headers.set('origin', init.origin ?? ORIGIN);
  headers.set('x-real-ip', '10.0.0.1');
  return new Request(`${ORIGIN}${path}`, { method: init.method ?? 'POST', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
};
const take = (cookie: string | undefined, item: string, extra: object = {}) => call('/api/dev/claim/', { cookie, body: { item, action: 'take', ...extra } });
const give = (cookie: string | undefined, item: string) => call('/api/dev/claim/', { cookie, body: { item, action: 'give' } });
type Body = { error?: string; ok?: boolean; who?: string; expiresAt?: string; taken?: string[]; claims?: { item: string; state: string; progress: string; label: string }[]; signedIn?: boolean };
const body = async (r: Response): Promise<Body> => (await r.json()) as Body;
const A = gapItem(GAPS[0]!);

describe('taking a task', () => {
  it('one taker per task: the second person is told it is taken, the first taking again changes nothing', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    const d = deps(store);
    const first = await claim(take(ada.cookie, A), d);
    expect(first.status).toBe(200);
    expect((await body(first)).expiresAt).toBe(new Date(NOW + 7 * DAY).toISOString());
    expect((await claim(take(bo.cookie, A), d)).status).toBe(409);
    expect((await body(await claim(take(bo.cookie, A), d))).error).toBe('taken');
    const again = await claim(take(ada.cookie, A), deps(store, { now: NOW + DAY }));
    expect(again.status).toBe(200);
    expect((await getClaim(store, A))?.at).toBe(new Date(NOW).toISOString());
  });
  it('two takers at the same moment: exactly one wins', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    const d = deps(store);
    const [x, y] = await Promise.all([claim(take(ada.cookie, A), d), claim(take(bo.cookie, A), d)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
  });
  it('three at a time per account, and a fourth is refused until one is given back', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const d = deps(store);
    for (const g of GAPS.slice(0, MAX_OPEN_CLAIMS)) expect((await claim(take(ada.cookie, gapItem(g)), d)).status).toBe(200);
    const fourth = await claim(take(ada.cookie, gapItem(GAPS[3]!)), d);
    expect(fourth.status).toBe(409);
    expect((await body(fourth)).error).toBe('limit');
    expect((await claim(give(ada.cookie, gapItem(GAPS[0]!)), d)).status).toBe(200);
    expect((await claim(take(ada.cookie, gapItem(GAPS[3]!)), d)).status).toBe(200);
  });
  it('two takes at once past the limit never leave the account with more than three', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const d = deps(store);
    for (const g of GAPS.slice(0, 2)) await claim(take(ada.cookie, gapItem(g)), d);
    const extra = ['e', 'f', 'g'].map(gap);
    const wide = deps(store, { hub: hubOf(FEED, [...GAPS, ...extra]) });
    await Promise.all(extra.map((g) => claim(take(ada.cookie, gapItem(g)), wide)));
    const held = await myWork(store, ada.user.id, hubOf(FEED, [...GAPS, ...extra]), NOW);
    expect(held.length).toBeLessThanOrEqual(MAX_OPEN_CLAIMS);
  });
  it('giving back waits out the moment a claim changes hands: busy, nothing deleted', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const d = deps(store);
    await claim(take(ada.cookie, A), d);
    await store.set(claimKeys.lock(A), '1', 10);
    const r = await claim(give(ada.cookie, A), d);
    expect(r.status).toBe(409);
    expect((await body(r)).error).toBe('busy');
    expect(await getClaim(store, A)).not.toBeNull();
  });
  it('only the taker gives a task back, and giving back twice is harmless', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    const d = deps(store);
    await claim(take(ada.cookie, A), d);
    expect((await claim(give(bo.cookie, A), d)).status).toBe(403);
    expect((await claim(give(ada.cookie, A), d)).status).toBe(200);
    expect((await claim(give(ada.cookie, A), d)).status).toBe(200);
    expect(await getClaim(store, A)).toBeNull();
    expect((await claim(take(bo.cookie, A), d)).status).toBe(200);
  });
  it('a task that is gone from the feed cannot be taken', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const d = deps(store);
    const r = await takeTask(store, (await person(store, 'cy')).user, A, false, hubOf([], []), NOW);
    expect(r).toEqual({ ok: false, why: 'gone' });
    expect((await claim(take(ada.cookie, 'pr:99'), d)).status).toBe(400);
  });
});

describe('a claim runs out on its own', () => {
  it('after seven days the task is free for the next person, who replaces the old claim', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    await claim(take(ada.cookie, A), deps(store));
    expect((await claim(take(bo.cookie, A), deps(store, { now: NOW + 7 * DAY - 1 }))).status).toBe(409);
    expect((await claim(take(bo.cookie, A), deps(store, { now: NOW + 7 * DAY }))).status).toBe(200);
    expect((await getClaim(store, A))?.uid).toBe(bo.user.id);
    expect(await store.smembers(claimKeys.mine(ada.user.id))).toEqual([]);
  });
  it('activity on the answering pull request renews it: the same moment, now held', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    await claim(take(ada.cookie, A), deps(store));
    const renewed = hubOf([pull(30, new Date(NOW + 6 * DAY).toISOString(), [GAPS[0]!])]);
    expect((await claim(take(bo.cookie, A), deps(store, { now: NOW + 8 * DAY, hub: renewed }))).status).toBe(409);
    const mine = await body(await mywork(call('/api/dev/mywork/', { method: 'GET', cookie: ada.cookie }), deps(store, { now: NOW + 8 * DAY, hub: renewed })));
    expect(mine.claims?.[0]).toMatchObject({ item: A, state: 'active', progress: 'pr' });
  });
  it('a claim that ran out does not count against the three', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    for (const g of GAPS.slice(0, 3)) await claim(take(ada.cookie, gapItem(g)), deps(store));
    expect((await claim(take(ada.cookie, gapItem(GAPS[3]!)), deps(store, { now: NOW + 8 * DAY }))).status).toBe(200);
  });
});

describe('what is shown', () => {
  it('the taken list says which tasks, never who, and is the same for everyone', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    await claim(take(ada.cookie, A), deps(store));
    const r = await claims(call('/api/dev/claims/', { method: 'GET' }), deps(store));
    expect(r.headers.get('cache-control')).toContain('s-maxage');
    expect(r.headers.get('set-cookie')).toBeNull();
    const text = await r.text();
    expect(JSON.parse(text)).toEqual({ taken: [A] });
    expect(text).not.toContain('ada');
    expect(text).not.toContain(ada.user.id);
  });
  it('My work lists the account\'s own claims with their clock, soonest to run out first, and is empty when signed out', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    await claim(take(ada.cookie, A), deps(store, { now: NOW - 3 * DAY }));
    await claim(take(ada.cookie, gapItem(GAPS[1]!)), deps(store));
    const list = await myWork(store, ada.user.id, hubOf(), NOW);
    expect(list.map((c) => c.item)).toEqual([A, gapItem(GAPS[1]!)]);
    expect(list[0]!.state).toBe('active');
    const out = await body(await mywork(call('/api/dev/mywork/', { method: 'GET' }), deps(store)));
    expect(out).toEqual({ signedIn: false, claims: [] });
  });
  it('the public name is the GitHub login, the Google display name, or "a developer" when the person chose that', () => {
    expect(publicName({ provider: 'github', login: 'ada-l', name: 'Ada Lovelace' }, false)).toBe('ada-l');
    expect(publicName({ provider: 'google', name: 'Ada Lovelace' }, false)).toBe('Ada Lovelace');
    expect(publicName({ provider: 'google', name: 'Ada Lovelace' }, true)).toBe('a developer');
    expect(publicName({ provider: 'github', login: 'ada-l', name: 'Ada' }, true)).toBe('a developer');
  });
  it('a task is named by its title or its line, kept short', () => {
    expect(labelOf(prItem(12), hubOf())).toBe('Pull 12');
    expect(labelOf(A, hubOf())).toBe('a: no picture yet: a');
  });
});

describe('the rules every write follows', () => {
  it('a signed-out person, another site, a wrong method and a missing store are refused', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    expect((await claim(take(undefined, A), deps(store))).status).toBe(401);
    expect((await claim(call('/api/dev/claim/', { cookie: ada.cookie, body: { item: A, action: 'take' }, origin: 'https://evil.example' }), deps(store))).status).toBe(403);
    expect((await claim(call('/api/dev/claim/', { cookie: ada.cookie, body: { item: A, action: 'take' }, origin: null }), deps(store))).status).toBe(403);
    expect((await claim(call('/api/dev/claim/', { method: 'GET', cookie: ada.cookie }), deps(store))).status).toBe(405);
    expect((await claim(take(ada.cookie, A), deps(null))).status).toBe(503);
    expect((await claim(call('/api/dev/claim/', { cookie: ada.cookie, body: { item: A, action: 'steal' } }), deps(store))).status).toBe(400);
  });
  it('a blocked account cannot take a task', async () => {
    const store = new FakeStore();
    const bad = await person(store, 'bad', { blocked: true });
    expect((await claim(take(bad.cookie, A), deps(store))).status).toBe(403);
  });
  it('deleting the account frees what it took', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    await claim(take(ada.cookie, A), deps(store));
    const res = await deleteAccount(call('/api/dev/account/', { cookie: ada.cookie, body: { delete: true } }), deps(store));
    expect(res.status).toBe(204);
    expect(await getClaim(store, A)).toBeNull();
    expect(await store.smembers(claimKeys.all)).toEqual([]);
    expect([...store.data.keys()].filter((k) => k.includes('myclaims'))).toEqual([]);
  });
});

describe('a claim record ends by itself: its end plus 30 days (the privacy lane\'s mend 1)', () => {
  const S = 86_400;
  const left = (store: FakeStore, key: string) => (store.deadline.get(key) ?? Number.NaN) - store.now;
  it('is 30 days', () => {
    expect(CLAIM_KEEP_DAYS).toBe(30);
  });
  it('taking sets the expiry of the record and of the account\'s list to seven days plus 30', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    await claim(take(ada.cookie, A), deps(store));
    expect(left(store, claimKeys.claim(A))).toBe(37 * S);
    expect(left(store, claimKeys.mine(ada.user.id))).toBe(37 * S);
  });
  it('the record is there at 37 days minus a second and gone at 37 days plus a second, with the account\'s list', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    await claim(take(ada.cookie, A), deps(store));
    store.advance(37 * S - 1);
    expect(await getClaim(store, A)).not.toBeNull();
    store.advance(2);
    expect(await getClaim(store, A)).toBeNull();
    expect(await store.smembers(claimKeys.mine(ada.user.id))).toEqual([]);
  });
  it('a commit on the pull request moves the end and the expiry with it, when the taken list is read', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    await claim(take(ada.cookie, A), deps(store));
    const renewed = hubOf([pull(30, new Date(NOW + 6 * DAY).toISOString(), [GAPS[0]!])]);
    const later = deps(store, { now: NOW + 8 * DAY, hub: renewed });
    await claims(call('/api/dev/claims/', { method: 'GET' }), later);
    // the end is the commit plus seven days, now + 5 days; the record lives 30 days past it
    expect(left(store, claimKeys.claim(A))).toBe(35 * S);
    expect(left(store, claimKeys.mine(ada.user.id))).toBe(35 * S);
  });
  it('giving the task back leaves no record of it, and the account\'s list is emptied', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    await claim(take(ada.cookie, A), deps(store));
    expect((await claim(give(ada.cookie, A), deps(store))).status).toBe(200);
    expect(await getClaim(store, A)).toBeNull();
    expect(await store.smembers(claimKeys.mine(ada.user.id))).toEqual([]);
  });
});
