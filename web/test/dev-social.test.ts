// Likes, comments and moderation of the developers' area (public #727, stage 2, PR3) on a fake store: no network, no secret.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deleteAccount, isTeam, SESSION_COOKIE, type Deps, type UserRecord } from '../src/dev/auth';
import { commentDelete, comments, counts, like, likes, mod, report, type SocialDeps } from '../src/dev/social';
import { cleanComment, COMMENT_MAX_CHARS, keys, LIMITS, newCommentId, REPORT_HIDE_AT, REPORT_KEEP_S, THREAD_CAP } from '../src/dev/social-data';
import { gapItem, ITEM_PATTERN, itemsOf, prItem } from '../src/data/dev-items';
import type { DevStore } from '../src/dev/store';
import { FakeStore } from './dev-fake-store';
import fixture from '../../schema/test/fixtures/hub-data.json';

const ORIGIN = 'https://loomvale.vercel.app';
const NOW = Date.parse('2026-11-29T10:00:00Z');
const GAP = gapItem({ rule: 'no_picture', id: 'reed_coat', line: 'no picture yet: reed_coat is in no kit' });
const ITEMS = new Set([prItem(12), prItem(13), GAP]);
const TEAM = ['bobikobi'];
const sha = (t: string): string => createHash('sha256').update(t).digest('hex');

/** A signed-in person: the records the sign-in makes (a user and a session), without the provider round trip. */
async function person(store: DevStore, name: string, over: Partial<UserRecord> = {}): Promise<{ user: UserRecord; cookie: string }> {
  const user: UserRecord = { id: `u-${name}`, provider: 'google', subject: `sub-${name}`, name, avatar: null, created: new Date(NOW).toISOString(), ...over };
  const token = `token-${name}-`.padEnd(43, 'x');
  await store.set(`dev:user:${user.id}`, JSON.stringify(user));
  await store.set(`dev:sess:${sha(token)}`, JSON.stringify({ uid: user.id, exp: Math.floor(NOW / 1000) + 3600 * 24 * 30 }));
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}
const deps = (store: DevStore | null, over: Partial<SocialDeps> = {}): SocialDeps => ({ store, env: {}, fetch, now: NOW, team: TEAM, items: ITEMS, ...over });
const call = (path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string | null; ip?: string } = {}): Request => {
  const headers = new Headers();
  if (init.cookie) headers.set('cookie', init.cookie);
  if (init.origin !== null) headers.set('origin', init.origin ?? ORIGIN);
  headers.set('x-real-ip', init.ip ?? '10.0.0.1');
  return new Request(`${ORIGIN}${path}`, { method: init.method ?? 'POST', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
};
interface Row {
  name: string;
  mine: boolean;
  hidden?: string;
  text: string;
}
type Body = { comments: Row[]; comment: Row & { id: string }; [key: string]: unknown };
const body = async (r: Response): Promise<Body> => (await r.json()) as Body;
const likeReq = (cookie: string | undefined, item: string, on: boolean, o: { origin?: string | null } = {}) => call('/api/dev/like/', { cookie, body: { item, on }, ...o });
const say = (cookie: string, item: string, text: unknown, extra: object = {}) => call('/api/dev/comments/', { cookie, body: { item, text, ...extra } });

describe('item ids', () => {
  it('are made alike by the page and the server, and a gap row has its own id even when its record lacks two things', () => {
    const a = gapItem({ rule: 'no_picture', id: 'x', line: 'one' });
    const b = gapItem({ rule: 'no_picture', id: 'x', line: 'two' });
    expect(a).not.toBe(b);
    expect(ITEM_PATTERN.test(a)).toBe(true);
    expect(ITEM_PATTERN.test(prItem(7))).toBe(true);
    // the ids real records have: a slash in them (core/elder) was refused once, and the feed's gap rows could not be liked
    expect(ITEM_PATTERN.test(gapItem({ rule: 'no_picture', id: 'core/elder', line: 'only the old 16 px picture' }))).toBe(true);
    for (const bad of ['pr:0', 'pr:-1', 'pr:1/../x', 'gap:x', '', 'pr:12 ', '__proto__']) expect(ITEM_PATTERN.test(bad), bad).toBe(false);
    const set = itemsOf({ feed: [{ number: 5 } as never], gaps: [{ rule: 'no_picture', id: 'x', line: 'one' } as never] });
    expect([...set]).toEqual(['pr:5', a]);
  });
});

describe('the ids of the feed the site is built from', () => {
  it('all match the pattern the server holds them to, the fixture and the data of this build alike', () => {
    const built = join(import.meta.dirname, '../public/api/hub-data.json');
    // the fixture always holds ids; the data of a build may hold none (built without GitHub, and with no 16 px picture left to list as a gap)
    expect([...itemsOf(fixture as never)].length).toBeGreaterThan(0);
    for (const hub of [fixture, ...(existsSync(built) ? [JSON.parse(readFileSync(built, 'utf8'))] : [])]) {
      for (const id of itemsOf(hub as never)) expect(ITEM_PATTERN.test(id), id).toBe(true);
    }
  });
});

describe('likes', () => {
  it('count once per account however often the tap is repeated, and come off with the second press', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    const d = deps(store);
    expect(await body(await like(likeReq(ada.cookie, 'pr:12', true), d))).toEqual({ on: true, likes: 1 });
    expect(await body(await like(likeReq(ada.cookie, 'pr:12', true), d))).toEqual({ on: true, likes: 1 });
    expect(await body(await like(likeReq(bo.cookie, 'pr:12', true), d))).toEqual({ on: true, likes: 2 });
    expect(await body(await like(likeReq(ada.cookie, 'pr:12', false), d))).toEqual({ on: false, likes: 1 });
    expect(await body(await like(likeReq(ada.cookie, 'pr:12', false), d))).toEqual({ on: false, likes: 1 });
    expect((await body(await counts(call('/api/dev/social/', { method: 'GET' }), d)))['likes']).toEqual({ 'pr:12': 1 });
    expect((await body(await likes(call('/api/dev/likes/', { method: 'GET', cookie: bo.cookie }), d)))['items']).toEqual(['pr:12']);
  });
  it('need a signed-in account, this site as the origin, and an item the feed listed', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const d = deps(store);
    expect((await like(likeReq(undefined, 'pr:12', true), d)).status).toBe(401);
    expect((await like(likeReq(ada.cookie, 'pr:12', true, { origin: 'https://evil.example' }), d)).status).toBe(403);
    expect((await like(likeReq(ada.cookie, 'pr:12', true, { origin: null }), d)).status).toBe(403);
    expect((await like(likeReq(ada.cookie, 'pr:99', true), d)).status).toBe(400);
    expect((await like(likeReq(ada.cookie, '__proto__', true), d)).status).toBe(400);
    expect((await like(call('/api/dev/like/', { cookie: ada.cookie, body: { item: 'pr:12', on: 'yes' } }), d)).status).toBe(400);
    expect((await like(call('/api/dev/like/', { cookie: ada.cookie, method: 'GET' }), d)).status).toBe(405);
    expect(store.hashes.size).toBe(0);
  });
  it('are limited to 60 an hour per account, and the answer says when to come back', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const d = deps(store);
    for (let i = 0; i < LIMITS.like.limit; i++) expect((await like(likeReq(ada.cookie, 'pr:12', i % 2 === 0), d)).status).toBe(200);
    const res = await like(likeReq(ada.cookie, 'pr:12', true), d);
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('3600');
  });
  it('are never shown as 0 when the store is missing or fails: the answer is 503', async () => {
    const down = deps(null);
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    for (const res of [await counts(call('/api/dev/social/', { method: 'GET' }), down), await likes(call('/api/dev/likes/', { method: 'GET' }), down), await like(likeReq(ada.cookie, 'pr:12', true), down)]) {
      expect(res.status).toBe(503);
    }
    const broken = new FakeStore();
    broken.hgetall = async () => {
      throw new Error('upstash down');
    };
    const res = await counts(call('/api/dev/social/', { method: 'GET' }), deps(broken));
    expect(res.status).toBe(503);
    expect(await body(res)).toEqual({ error: 'store' });
  });
  it('are served to everyone alike: the numbers carry no cookie and no account data, and may be cached 30 s', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    await like(likeReq(ada.cookie, 'pr:12', true), deps(store));
    const res = await counts(call('/api/dev/social/', { method: 'GET', cookie: ada.cookie }), deps(store));
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('public, s-maxage=30, stale-while-revalidate=60');
    const text = await res.text();
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(['comments', 'likes']);
    expect(text).not.toMatch(/u-ada|ada|sub-/);
    // and a past-the-limit answer is never cached
    for (let i = 0; i < LIMITS.readAddress.limit; i++) await counts(call('/api/dev/social/', { method: 'GET' }), deps(store));
    const slow = await counts(call('/api/dev/social/', { method: 'GET' }), deps(store));
    expect(slow.status).toBe(429);
    expect(slow.headers.get('cache-control')).toBe('private, no-store');
  });
  it('cost 2 store commands for the numbers, 3 for the account\'s own likes', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    store.commands = 0;
    await counts(call('/api/dev/social/', { method: 'GET' }), deps(store));
    expect(store.commands).toBe(2);
    store.commands = 0;
    await likes(call('/api/dev/likes/', { method: 'GET', cookie: ada.cookie }), deps(store));
    expect(store.commands).toBe(3);
  });
});

describe('comment text', () => {
  it('is plain text of 1 to 500 characters: controls and invisible marks go, new lines stay, nothing is turned into markup', () => {
    expect(cleanComment('  hello ‮ world\u0000 ')).toEqual({ text: 'hello world' });
    expect(cleanComment('a\r\n\r\n\r\n\r\nb')).toEqual({ text: 'a\n\nb' });
    expect(cleanComment('<img src=x onerror=alert(1)> https://x.test')).toEqual({ text: '<img src=x onerror=alert(1)> https://x.test' });
    expect(cleanComment('   \n ')).toEqual({ error: 'empty' });
    expect(cleanComment(5)).toEqual({ error: 'type' });
    expect(cleanComment('x'.repeat(COMMENT_MAX_CHARS))).toEqual({ text: 'x'.repeat(COMMENT_MAX_CHARS) });
    expect(cleanComment('x'.repeat(COMMENT_MAX_CHARS + 1))).toEqual({ error: 'too_long' });
    // 500 characters of astral plane are 500, not 1000
    expect(cleanComment('\u{1F600}'.repeat(500))).toHaveProperty('text');
  });
});

describe('comments', () => {
  it('are written by a signed-in account, listed newest first, counted, and never carry the writer\'s account id', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    const d = deps(store, { now: NOW });
    const first = await comments(say(ada.cookie, 'pr:12', 'looks good'), d);
    expect(first.status).toBe(201);
    expect((await body(first))['comment']).toMatchObject({ name: 'ada', text: 'looks good', mine: true });
    await comments(say(bo.cookie, 'pr:12', 'agreed'), deps(store, { now: NOW + 1000 }));
    const list = await body(await comments(call('/api/dev/comments/?item=pr:12', { method: 'GET', cookie: bo.cookie }), d));
    expect(list['comments'].map((c) => [c.name, c.mine])).toEqual([['bo', true], ['ada', false]]);
    expect(JSON.stringify(list)).not.toMatch(/u-ada|u-bo|"uid"/);
    expect(list['team']).toBe(false);
    expect((await body(await counts(call('/api/dev/social/', { method: 'GET' }), d)))['comments']).toEqual({ 'pr:12': 2 });
    // anyone may read; only a signed-in account writes
    expect((await comments(call('/api/dev/comments/?item=pr:12', { method: 'GET' }), d)).status).toBe(200);
    expect((await comments(call('/api/dev/comments/', { body: { item: 'pr:12', text: 'hi' } }), d)).status).toBe(401);
  });
  it('can be written as "a developer", which keeps the account\'s name off the public page', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'Ada Lovelace');
    const res = await comments(say(ada.cookie, 'pr:12', 'hello', { asDeveloper: true }), deps(store));
    expect((await body(res))['comment'].name).toBe('a developer');
    const kept = JSON.parse([...store.hashes.get(keys.thread('pr:12'))!.values()][0]!) as { name: string; text: string };
    expect(kept.name).toBe('a developer');
    const list = JSON.stringify(await body(await comments(call('/api/dev/comments/?item=pr:12', { method: 'GET' }), deps(store))));
    expect(list).not.toContain('Ada');
  });
  it('refuse an empty text, a text over 500 characters, an unlisted item and a wrong origin', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const d = deps(store);
    expect(await body(await comments(say(ada.cookie, 'pr:12', '  '), d))).toEqual({ error: 'empty' });
    expect(await body(await comments(say(ada.cookie, 'pr:12', 'x'.repeat(501)), d))).toEqual({ error: 'too_long' });
    expect((await comments(say(ada.cookie, 'pr:77', 'hi'), d)).status).toBe(400);
    expect((await comments(call('/api/dev/comments/', { cookie: ada.cookie, body: { item: 'pr:12', text: 'hi' }, origin: 'https://evil.example' }), d)).status).toBe(403);
    expect((await comments(call('/api/dev/comments/', { cookie: ada.cookie, body: { item: 'pr:12', text: 'x'.repeat(9000) } }), d)).status).toBe(400);
    expect(store.hashes.size).toBe(0);
  });
  it('are limited to 5 in 10 minutes and 30 a day per account, and 20 in 10 minutes per address', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    for (let i = 0; i < LIMITS.commentShort.limit; i++) expect((await comments(say(ada.cookie, 'pr:12', `c${i}`), deps(store, { now: NOW + i }))).status).toBe(201);
    const sixth = await comments(say(ada.cookie, 'pr:12', 'c6'), deps(store, { now: NOW + 10 }));
    expect(sixth.status).toBe(429);
    expect(sixth.headers.get('retry-after')).toBe('600');
    // eleven minutes on, the short window is fresh; the day's 30 run out
    const day = new FakeStore();
    const bo = await person(day, 'bo');
    let n = 0;
    for (; n < LIMITS.commentDay.limit; n++) {
      const res = await comments(say(bo.cookie, n % 2 ? 'pr:12' : 'pr:13', `c${n}`), deps(day, { now: NOW + n * 11 * 60_000 }));
      expect(res.status, `comment ${n}`).toBe(201);
    }
    expect((await comments(say(bo.cookie, 'pr:12', 'one more'), deps(day, { now: NOW + n * 11 * 60_000 }))).status).toBe(429);
    // an address
    const shared = new FakeStore();
    const many = await Promise.all(Array.from({ length: 5 }, (_, i) => person(shared, `p${i}`)));
    let sent = 0;
    for (let round = 0; round < 5; round++) for (const p of many) {
      if (sent >= LIMITS.commentAddress.limit) break;
      expect((await comments(say(p.cookie, 'pr:12', `r${round}`), deps(shared))).status).toBe(201);
      sent++;
    }
    expect((await comments(say(many[0]!.cookie, 'pr:13', 'late'), deps(shared))).status).toBe(429);
  });
  it('stop at 200 in a thread: the next one is refused, nothing is dropped', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const thread = store.hashes.get(keys.thread('pr:12')) ?? new Map();
    store.hashes.set(keys.thread('pr:12'), thread);
    for (let i = 0; i < THREAD_CAP; i++) {
      const id = newCommentId(NOW - (THREAD_CAP - i) * 1000);
      thread.set(id, JSON.stringify({ id, uid: 'u-other', name: 'x', text: `t${i}`, at: new Date(NOW).toISOString() }));
    }
    const res = await comments(say(ada.cookie, 'pr:12', 'one too many'), deps(store));
    expect(res.status).toBe(409);
    expect(thread.size).toBe(THREAD_CAP);
    // a read gives the newest 50 only
    const list = await body(await comments(call('/api/dev/comments/?item=pr:12', { method: 'GET' }), deps(store)));
    expect(list['comments']).toHaveLength(50);
    expect(list['comments'][0]!.text).toBe(`t${THREAD_CAP - 1}`);
  });
  it('are deleted by their writer, not by another account', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    const d = deps(store);
    const id = (await body(await comments(say(ada.cookie, 'pr:12', 'mine'), d)))['comment'].id as string;
    expect((await commentDelete(call('/api/dev/comment-delete/', { cookie: bo.cookie, body: { item: 'pr:12', id } }), d)).status).toBe(403);
    expect((await commentDelete(call('/api/dev/comment-delete/', { cookie: ada.cookie, body: { item: 'pr:12', id } }), d)).status).toBe(200);
    expect((await commentDelete(call('/api/dev/comment-delete/', { cookie: ada.cookie, body: { item: 'pr:12', id } }), d)).status).toBe(404);
    expect((await commentDelete(call('/api/dev/comment-delete/', { cookie: ada.cookie, body: { item: 'pr:12', id: '../x' } }), d)).status).toBe(400);
    expect((await body(await counts(call('/api/dev/social/', { method: 'GET' }), d)))['comments']).toEqual({});
    expect(store.sets.get(keys.ucom('u-ada'))?.size ?? 0).toBe(0);
  });
});

describe('reports and the team', () => {
  async function thread() {
    const store = new FakeStore();
    const writer = await person(store, 'writer');
    const team = await person(store, 'maker', { provider: 'github', subject: '1', login: 'Bobikobi' });
    const d = deps(store);
    const id = (await body(await comments(say(writer.cookie, 'pr:12', 'spam spam'), d)))['comment'].id as string;
    return { store, writer, team, d, id };
  }
  const reportReq = (cookie: string, id: string) => call('/api/dev/report/', { cookie, body: { item: 'pr:12', id } });
  const shown = async (d: SocialDeps) => ((await body(await comments(call('/api/dev/comments/?item=pr:12', { method: 'GET' }), d)))['comments'] as unknown[]).length;

  it('hide a comment when the third different account reports it; one account counts once; the writer cannot report their own', async () => {
    const { store, writer, d, id } = await thread();
    const [a, b, c] = await Promise.all(['ra', 'rb', 'rc'].map((n) => person(store, n)));
    expect((await report(reportReq(writer.cookie, id), d)).status).toBe(400);
    for (let i = 0; i < 3; i++) expect((await report(reportReq(a!.cookie, id), d)).status).toBe(200);
    await report(reportReq(b!.cookie, id), d);
    expect(await shown(d)).toBe(1);
    expect(REPORT_HIDE_AT).toBe(3);
    await report(reportReq(c!.cookie, id), d);
    expect(await shown(d)).toBe(0);
    expect((await body(await counts(call('/api/dev/social/', { method: 'GET' }), d)))['comments']).toEqual({});
    // the record is kept, hidden, for the team's audit
    expect(JSON.parse([...store.hashes.get(keys.thread('pr:12'))!.values()][0]!).hidden).toBe('reports');
  });
  it('are shown to the team marked hidden, and the team shows a comment again, which also clears its reports', async () => {
    const { store, team, d, id } = await thread();
    const rs = await Promise.all(['ra', 'rb', 'rc'].map((n) => person(store, n)));
    for (const r of rs) await report(reportReq(r.cookie, id), d);
    const view = await body(await comments(call('/api/dev/comments/?item=pr:12', { method: 'GET', cookie: team.cookie }), d));
    expect(view['team']).toBe(true);
    expect(view['comments'].map((c) => c.hidden)).toEqual(['reports']);
    expect((await mod(call('/api/dev/mod/', { cookie: team.cookie, body: { action: 'unhide', item: 'pr:12', id } }), d)).status).toBe(200);
    expect(await shown(d)).toBe(1);
    // one new report does not hide it at once
    await report(reportReq(rs[0]!.cookie, id), d);
    expect(await shown(d)).toBe(1);
  });
  it('lets only the team hide, unhide, delete any comment and block: a display name or a Google account does not make a moderator', async () => {
    const { store, writer, team, d, id } = await thread();
    const impostorGithub = await person(store, 'bobikobi', { provider: 'github', subject: '2', login: 'octo' });
    const impostorGoogle = await person(store, 'bobikobi2', { provider: 'google', subject: '3', login: 'bobikobi' });
    const noLogin = await person(store, 'bobikobi3', { provider: 'github', subject: '4' });
    for (const who of [writer, impostorGithub, impostorGoogle, noLogin]) {
      for (const action of ['hide', 'block']) expect((await mod(call('/api/dev/mod/', { cookie: who.cookie, body: { action, item: 'pr:12', id } }), d)).status, `${who.user.name} ${action}`).toBe(403);
    }
    expect(isTeam(team.user, TEAM)).toBe(true);
    expect(isTeam(impostorGithub.user, TEAM)).toBe(false);
    expect(isTeam(impostorGoogle.user, TEAM)).toBe(false);
    expect(isTeam(noLogin.user, TEAM)).toBe(false);
    expect(isTeam({ ...team.user, blocked: true }, TEAM)).toBe(false);
    expect(isTeam(team.user, undefined)).toBe(false);
    expect((await mod(call('/api/dev/mod/', { cookie: team.cookie, body: { action: 'hide', item: 'pr:12', id } }), d)).status).toBe(200);
    expect(await shown(d)).toBe(0);
    expect((await mod(call('/api/dev/mod/', { cookie: team.cookie, body: { action: 'sing', item: 'pr:12', id } }), d)).status).toBe(400);
    expect((await commentDelete(call('/api/dev/comment-delete/', { cookie: team.cookie, body: { item: 'pr:12', id } }), d)).status).toBe(200);
    expect(store.hashes.get(keys.thread('pr:12'))!.size).toBe(0);
  });
  it('blocks the writer: they cannot like, comment or report, their comments are hidden, and deleting the account does not lift it', async () => {
    const { store, writer, team, d, id } = await thread();
    await comments(say(writer.cookie, 'pr:13', 'second'), d);
    await like(likeReq(writer.cookie, 'pr:12', true), d);
    expect((await mod(call('/api/dev/mod/', { cookie: team.cookie, body: { action: 'block', item: 'pr:12', id } }), d)).status).toBe(200);
    expect(await shown(d)).toBe(0);
    expect((await body(await counts(call('/api/dev/social/', { method: 'GET' }), d)))['comments']).toEqual({});
    for (const res of [await like(likeReq(writer.cookie, 'pr:12', false), d), await comments(say(writer.cookie, 'pr:12', 'again'), d), await report(reportReq(writer.cookie, id), d)]) {
      expect(res.status).toBe(403);
      expect(await body(res)).toEqual({ error: 'blocked' });
    }
    // the block is on the identity too, so it survives a deleted account
    const del = await deleteAccount(call('/api/dev/account/', { cookie: writer.cookie, body: { delete: true } }), d as Deps);
    expect(del.status).toBe(204);
    expect(store.data.get(keys.blockedIdent('google', 'sub-writer'))).toBe('1');
  });
  it('does not let the team block a team member, and unblocks by the same route', async () => {
    const { store, team, d } = await thread();
    const other = await person(store, 'maker2', { provider: 'github', subject: '9', login: 'bobikobi' });
    const id2 = (await body(await comments(say(other.cookie, 'pr:13', 'from the team'), d)))['comment'].id as string;
    expect((await mod(call('/api/dev/mod/', { cookie: team.cookie, body: { action: 'block', item: 'pr:13', id: id2 } }), d)).status).toBe(400);
    const victim = await person(store, 'victim');
    const id3 = (await body(await comments(say(victim.cookie, 'pr:13', 'hello'), d)))['comment'].id as string;
    await mod(call('/api/dev/mod/', { cookie: team.cookie, body: { action: 'block', item: 'pr:13', id: id3 } }), d);
    expect(JSON.parse(store.data.get('dev:user:u-victim')!).blocked).toBe(true);
    await mod(call('/api/dev/mod/', { cookie: team.cookie, body: { action: 'unblock', item: 'pr:13', id: id3 } }), d);
    expect(JSON.parse(store.data.get('dev:user:u-victim')!).blocked).toBeUndefined();
    expect(store.data.has(keys.blockedIdent('google', 'sub-victim'))).toBe(false);
  });
});

describe('deleting an account', () => {
  it('takes its likes off the counts and deletes its comments, and leaves everyone else\'s alone', async () => {
    const store = new FakeStore();
    const ada = await person(store, 'ada');
    const bo = await person(store, 'bo');
    const d = deps(store);
    for (const item of ['pr:12', 'pr:13', GAP]) {
      await like(likeReq(ada.cookie, item, true), d);
      await like(likeReq(bo.cookie, item, true), d);
    }
    await comments(say(ada.cookie, 'pr:12', 'ada one'), d);
    await comments(say(ada.cookie, 'pr:13', 'ada two'), deps(store, { now: NOW + 1 }));
    await comments(say(bo.cookie, 'pr:12', 'bo one'), deps(store, { now: NOW + 2 }));
    const res = await deleteAccount(call('/api/dev/account/', { cookie: ada.cookie, body: { delete: true } }), d as Deps);
    expect(res.status).toBe(204);
    const c = await body(await counts(call('/api/dev/social/', { method: 'GET' }), d));
    expect(c['likes']).toEqual({ 'pr:12': 1, 'pr:13': 1, [GAP]: 1 });
    expect(c['comments']).toEqual({ 'pr:12': 1 });
    const t12 = await body(await comments(call('/api/dev/comments/?item=pr:12', { method: 'GET' }), d));
    expect(t12['comments'].map((x) => x.text)).toEqual(['bo one']);
    const t13 = await body(await comments(call('/api/dev/comments/?item=pr:13', { method: 'GET' }), d));
    expect(t13['comments']).toEqual([]);
    expect(store.sets.get(keys.mylikes('u-ada'))).toBeUndefined();
    expect([...store.data.keys(), ...store.sets.keys()].filter((k) => k.includes('u-ada'))).toEqual([]);
  });
});

describe('a handled report is kept 90 days, an open one until it is handled (the owner\'s yes, 29 November 2026)', () => {
  const DAY = 86400;
  async function reported() {
    const store = new FakeStore();
    const writer = await person(store, 'writer');
    const team = await person(store, 'maker', { provider: 'github', subject: '1', login: 'Bobikobi' });
    const d = deps(store);
    const id = (await body(await comments(say(writer.cookie, 'pr:12', 'spam'), d)))['comment'].id as string;
    const rs = await Promise.all(['ra', 'rb', 'rc'].map((n) => person(store, n)));
    for (const r of rs) await report(call('/api/dev/report/', { cookie: r.cookie, body: { item: 'pr:12', id } }), d);
    const act = (action: string) => mod(call('/api/dev/mod/', { cookie: team.cookie, body: { action, item: 'pr:12', id } }), d);
    return { store, d, id, act, writer, team };
  }
  const open = (store: FakeStore, id: string) => store.sets.get(keys.reports(id))?.size ?? 0;
  const done = (store: FakeStore, id: string) => store.sets.get(keys.reportsDone(id))?.size ?? 0;

  it('is 90 days of the store\'s own clock', () => {
    expect(REPORT_KEEP_S).toBe(90 * DAY);
  });
  it('an open report stays however long nobody looks', async () => {
    const { store, id } = await reported();
    store.advance(400 * DAY);
    expect(open(store, id)).toBe(3);
    expect(store.deadline.has(keys.reports(id))).toBe(false);
  });
  it('approved (the team hides it): the reporters are there at 90 days minus a second and gone at 90 days plus a second', async () => {
    const { store, id, act } = await reported();
    expect((await act('hide')).status).toBe(200);
    store.advance(90 * DAY - 1);
    expect(open(store, id)).toBe(3);
    store.advance(2);
    expect(open(store, id)).toBe(0);
    expect(store.sets.has(keys.reports(id))).toBe(false);
  });
  it('dismissed (the team shows it again): the open key is cleared at once, the reporters are kept 90 days under their own key, then gone', async () => {
    const { store, id, act } = await reported();
    expect((await act('unhide')).status).toBe(200);
    expect(open(store, id)).toBe(0);
    expect(done(store, id)).toBe(3);
    store.advance(90 * DAY - 1);
    expect(done(store, id)).toBe(3);
    store.advance(2);
    expect(done(store, id)).toBe(0);
    expect(store.sets.has(keys.reportsDone(id))).toBe(false);
  });
  it('a block counts as handled for the named comment', async () => {
    const { store, id, act } = await reported();
    expect((await act('block')).status).toBe(200);
    store.advance(90 * DAY + 1);
    expect(open(store, id)).toBe(0);
  });
  it('deleting the comment ends its reports at once, open or kept', async () => {
    const a = await reported();
    await a.act('unhide');
    const del = await commentDelete(call('/api/dev/comment-delete/', { cookie: a.team.cookie, body: { item: 'pr:12', id: a.id } }), a.d);
    expect(del.status).toBe(200);
    expect(done(a.store, a.id)).toBe(0);
    expect(open(a.store, a.id)).toBe(0);
  });
});
