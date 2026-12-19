// The developers' feed of player words (public #727, item 3b-1; docs/legal/STRIP_RULE.md R2 to R9) on a fake store: no network, no secret.
// The tests are named after what R9 asks for: the stored keys equal the list, the raw text never reaches the store, a held entry is not
// shown to a developer and an approved one is, a removed one is gone, an expired one is not returned.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FEED_ENTRY_KEYS, FEED_TEXT_MAX, type FeedEntry } from '@game/schema/feed';
import { SESSION_COOKIE, type Deps, type UserRecord } from '../src/dev/auth';
import { voices, voiceMod } from '../src/dev/feed';
import { approve, approved, FEED_HELD_CAP, FEED_HOLD_S, FEED_KEEP_S, FEED_OK_CAP, feedKeys, onlyRemoves, queue, receive, remove, writeEntry } from '../src/dev/feed-data';
import { feedSink, reportSink } from '../src/dev/feed-intake';
import { handle, type FeedSink } from '../src/feedback/handler';
import { handleS1, type S1Call, type S1Store } from '../src/s1/handler';
import type { FeedInput } from '../src/feedback/strip';
import type { DevStore } from '../src/dev/store';
import { FakeStore } from './dev-fake-store';

const ORIGIN = 'https://loomvale.vercel.app';
const NOW_MS = Date.parse('2026-11-30T10:00:00Z');
const NOW = new Date(NOW_MS);
const DAY = 86400;
const sha = (t: string): string => createHash('sha256').update(t).digest('hex');

async function person(store: DevStore, name: string, over: Partial<UserRecord> = {}): Promise<{ user: UserRecord; cookie: string }> {
  const user: UserRecord = { id: `u-${name}`, provider: 'google', subject: `sub-${name}`, name, avatar: null, created: NOW.toISOString(), ...over };
  const token = `token-${name}-`.padEnd(43, 'x');
  await store.set(`dev:user:${user.id}`, JSON.stringify(user));
  await store.set(`dev:sess:${sha(token)}`, JSON.stringify({ uid: user.id, exp: Math.floor(NOW_MS / 1000) + 3600 * 24 * 30 }));
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}
const team = (store: DevStore) => person(store, 'bob', { provider: 'github', login: 'Bobikobi' });
const deps = (store: DevStore | null): Deps => ({ store, env: {}, fetch, now: NOW_MS, team: ['bobikobi'] });
const get = (path: string, cookie?: string) => new Request(`${ORIGIN}${path}`, { headers: { ...(cookie ? { cookie } : {}), 'x-real-ip': '10.0.0.1' } });
const post = (body: unknown, cookie?: string, origin: string | null = ORIGIN) => {
  const headers = new Headers({ 'x-real-ip': '10.0.0.1' });
  if (cookie) headers.set('cookie', cookie);
  if (origin) headers.set('origin', origin);
  return new Request(`${ORIGIN}/api/dev/voice-mod/`, { method: 'POST', headers, body: JSON.stringify(body) });
};
interface Listed extends FeedEntry {
  why?: string[];
}
const read = async (r: Response) => (await r.json()) as { team: boolean; voices: Listed[]; queue?: Listed[]; error?: string };

const review: FeedInput = {
  kind: 'review',
  text: 'Lovely game, write to ada.l@example.com or call 054-123 45 67, I am 11',
  rating: 4,
  liked: ['The story'],
  confused: ['The menus'],
  map: 'core/world',
  quest: 'core/first',
  build: 'content abcd1234 kernel 0.46.0',
};

/** every string a fake store holds: values, keys, set members, hash fields */
const everything = (s: FakeStore): string =>
  JSON.stringify([...s.data.entries(), ...[...s.sets].map(([k, v]) => [k, [...v]]), ...[...s.hashes].map(([k, v]) => [k, [...v]])]);

async function held(store: DevStore, input: FeedInput = review): Promise<string> {
  const before = new Set(await store.smembers(feedKeys.held));
  expect(await receive(store, input, NOW)).toBe('held');
  return (await store.smembers(feedKeys.held)).find((id) => !before.has(id))!;
}

describe('the constants', () => {
  it('keep an approved entry 90 days and end one nobody handled after 180', () => {
    expect(FEED_KEEP_S).toBe(90 * DAY);
    expect(FEED_HOLD_S).toBe(180 * DAY);
    expect(FEED_HELD_CAP).toBe(300);
  });
});

describe('R2: what is stored', () => {
  it('is exactly the closed list of keys, as one JSON record under the entry key, and the id is not made of the text', async () => {
    const store = new FakeStore();
    const id = await held(store);
    const raw = JSON.parse(store.data.get(feedKeys.entry(id))!) as Record<string, unknown>;
    expect(Object.keys(raw).sort()).toEqual([...FEED_ENTRY_KEYS].sort());
    expect(raw['day']).toBe('2026-11-30');
    expect(id).toMatch(/^[0-9a-f]{32}$/);
  });

  it('holds no time, address, account, link to the public issue, tile or hour anywhere in the store', async () => {
    const store = new FakeStore();
    await held(store, { ...review, tile: [3, 4], hour: '18:30', ip: '203.0.113.9', userAgent: 'x', account: 'u-1', login: 'ada', issue: 41 } as FeedInput);
    const all = everything(store);
    for (const needle of ['203.0.113.9', 'u-1', '"ada"', '18:30', '10:00', 'userAgent', 'issue', 'github.com']) expect(all, needle).not.toContain(needle);
    expect(Object.keys(JSON.parse(store.data.get(feedKeys.entry((await queue(store))[0]!.entry.id))!) as object).sort()).toEqual([...FEED_ENTRY_KEYS].sort());
  });

  it('a report entry never stores map, quest or build, even when they are handed in', async () => {
    const store = new FakeStore();
    const id = await held(store, { kind: 'report', text: 'the sign is on the wrong tile', map: 'core/world', quest: 'core/first', build: 'content abcd1234 kernel 0.46.0' });
    expect(Object.keys(JSON.parse(store.data.get(feedKeys.entry(id))!) as object).sort()).toEqual(['day', 'id', 'kind', 'text']);
  });

  it('refuses to write what is not the closed record at its own kind\'s length (feedEntryOk before every write)', async () => {
    const store = new FakeStore();
    const ok: FeedEntry = { id: 'a'.repeat(32), kind: 'report', text: 'x'.repeat(FEED_TEXT_MAX.report), day: '2026-11-30' };
    expect(await writeEntry(store, ok, 60)).toBe(true);
    expect(await writeEntry(store, { ...ok, id: 'b'.repeat(32), text: 'x'.repeat(FEED_TEXT_MAX.report + 1) }, 60)).toBe(false);
    expect(await writeEntry(store, { ...ok, id: 'c'.repeat(32), kind: 'review', text: 'x'.repeat(FEED_TEXT_MAX.review + 1) }, 60)).toBe(false);
    expect(await writeEntry(store, { ...ok, id: 'd'.repeat(32), tile: [1, 2] } as FeedEntry, 60)).toBe(false);
    expect([...store.data.keys()]).toEqual([feedKeys.entry('a'.repeat(32))]);
  });

  it('a stored record that is not the closed record is not listed, whoever put it there', async () => {
    const store = new FakeStore();
    const id = 'e'.repeat(32);
    await store.set(feedKeys.entry(id), JSON.stringify({ id, kind: 'report', text: 'hi', day: '2026-11-30', reporter: 'ada' }));
    await store.sadd(feedKeys.ok, id);
    await store.sadd(feedKeys.held, id);
    expect(await approved(store)).toEqual([]);
    expect(await queue(store)).toEqual([]);
    expect(await store.smembers(feedKeys.ok)).toEqual([]);
  });
});

describe('R4: the raw text never reaches the store', () => {
  it('writes only the stripped text: no part of the e-mail, the number or the age line is in any key, value or member', async () => {
    const store = new FakeStore();
    const writes: string[] = [];
    for (const m of ['set', 'sadd', 'hset'] as const) {
      const original = store[m].bind(store) as (...a: string[]) => Promise<unknown>;
      (store as unknown as Record<string, unknown>)[m] = (...a: string[]) => {
        writes.push(a.join('|'));
        return original(...a);
      };
    }
    const id = await held(store);
    expect(writes.length).toBeGreaterThan(0);
    // the entry's id is random and may hold any digits ("054" showed up in one run in a few dozen): the needles are looked for in what is written around it
    for (const w of writes) for (const needle of ['ada.l', 'example.com', '054', '123 45', '4567']) expect(w.split(id).join('<id>'), needle).not.toContain(needle);
    const entryWrite = writes.find((w) => w.startsWith(`${feedKeys.entry('')}`))!;
    const stored = JSON.parse(entryWrite.slice(entryWrite.indexOf('|', feedKeys.entry('').length) + 1, entryWrite.lastIndexOf('|'))) as FeedEntry;
    expect(stored.text).toBe('Lovely game, write to [removed] or call [removed], I am 11');
  });

  it('keeps the reasons beside the entry, not in it, and they never carry the text', async () => {
    const store = new FakeStore();
    const id = await held(store);
    const [row] = await queue(store);
    expect(row!.why).toEqual(expect.arrayContaining(['removed e-mail', 'removed number', 'says "I am"']));
    expect(JSON.stringify(row!.why)).not.toMatch(/ada|example|054/);
    expect(store.data.get(feedKeys.entry(id))).not.toContain('why');
  });

  it('a message with nothing in it is not kept', async () => {
    const store = new FakeStore();
    expect(await receive(store, { kind: 'feedback', text: '  ' }, NOW)).toBe('empty');
    expect(store.data.size + store.sets.size).toBe(0);
  });
});

describe('R5 and R9: held, shown only after a person approves', () => {
  it('a developer who is not on the team is given the approved entries only; the team also sees the waiting ones with their reasons', async () => {
    const store = new FakeStore();
    const dev = await person(store, 'ada');
    const mod = await team(store);
    const a = await held(store, { kind: 'feedback', text: 'The bridge is hard to find' });
    await held(store, { kind: 'feedback', text: 'second, still waiting' });
    expect((await read(await voices(get('/api/dev/voices/?queue=1', dev.cookie), deps(store)))).voices).toEqual([]);
    expect(await approve(store, a)).toBe('approved');
    const asDev = await read(await voices(get('/api/dev/voices/?queue=1', dev.cookie), deps(store)));
    expect(asDev.voices.map((v) => v.id)).toEqual([a]);
    expect(asDev.queue).toBeUndefined();
    expect(JSON.stringify(asDev)).not.toContain('still waiting');
    const asTeam = await read(await voices(get('/api/dev/voices/?queue=1', mod.cookie), deps(store)));
    expect(asTeam.team).toBe(true);
    expect(asTeam.queue!.map((q) => q.text)).toEqual(['second, still waiting']);
    expect(asTeam.queue![0]!.why).toEqual([]);
  });

  it('is for signed-in accounts only, never cached, and a blocked account is refused', async () => {
    const store = new FakeStore();
    expect((await voices(get('/api/dev/voices/'), deps(store))).status).toBe(401);
    const blocked = await person(store, 'bad', { blocked: true });
    expect((await voices(get('/api/dev/voices/', blocked.cookie), deps(store))).status).toBe(403);
    const dev = await person(store, 'ada');
    const ok = await voices(get('/api/dev/voices/', dev.cookie), deps(store));
    expect(ok.headers.get('cache-control')).toContain('no-store');
    expect((await voices(new Request(`${ORIGIN}/api/dev/voices/`, { method: 'POST' }), deps(store))).status).toBe(405);
    expect((await voices(get('/api/dev/voices/'), deps(null))).status).toBe(503);
  });

  it('the filters narrow the list: by kind and by rating, and a bad value is refused', async () => {
    const store = new FakeStore();
    const dev = await person(store, 'ada');
    for (const input of [{ kind: 'feedback', text: 'one' }, { kind: 'report', text: 'two' }, { kind: 'review', text: 'three', rating: 5 }, { kind: 'review', text: 'four', rating: 2 }] as FeedInput[]) {
      await approve(store, await held(store, input));
    }
    const ask = async (q: string) => (await read(await voices(get(`/api/dev/voices/?${q}`, dev.cookie), deps(store)))).voices.map((v) => v.text).sort();
    expect(await ask('')).toEqual(['four', 'one', 'three', 'two']);
    expect(await ask('kind=report')).toEqual(['two']);
    expect(await ask('kind=review')).toEqual(['four', 'three']);
    expect(await ask('rating=5')).toEqual(['three']);
    expect((await voices(get('/api/dev/voices/?kind=nope', dev.cookie), deps(store))).status).toBe(400);
    expect((await voices(get('/api/dev/voices/?rating=9', dev.cookie), deps(store))).status).toBe(400);
  });

  it('lists the newest day first', async () => {
    const store = new FakeStore();
    for (const [day, text] of [[0, 'old'], [2, 'newest'], [1, 'middle']] as const) {
      const made = await receive(store, { kind: 'feedback', text }, new Date(NOW_MS + day * DAY * 1000));
      expect(made).toBe('held');
    }
    for (const q of await queue(store)) await approve(store, q.entry.id);
    expect((await approved(store)).map((e) => e.text)).toEqual(['newest', 'middle', 'old']);
  });
});

describe('the team\'s decisions', () => {
  it('only the team approves or deletes, from this site, with a valid id', async () => {
    const store = new FakeStore();
    const dev = await person(store, 'ada');
    const mod = await team(store);
    const id = await held(store, { kind: 'feedback', text: 'hello' });
    expect((await voiceMod(post({ action: 'approve', id }, dev.cookie), deps(store))).status).toBe(403);
    expect((await voiceMod(post({ action: 'approve', id }), deps(store))).status).toBe(401);
    expect((await voiceMod(post({ action: 'approve', id }, mod.cookie, 'https://evil.test'), deps(store))).status).toBe(403);
    expect((await voiceMod(post({ action: 'approve', id }, mod.cookie, null), deps(store))).status).toBe(403);
    expect((await voiceMod(post({ action: 'approve', id: 'nope' }, mod.cookie), deps(store))).status).toBe(400);
    expect((await voiceMod(post({ action: 'boil', id }, mod.cookie), deps(store))).status).toBe(400);
    expect(await approved(store)).toEqual([]);
    expect((await voiceMod(post({ action: 'approve', id }, mod.cookie), deps(store))).status).toBe(200);
    expect((await approved(store)).map((e) => e.id)).toEqual([id]);
    expect((await voiceMod(post({ action: 'approve', id }, mod.cookie), deps(store))).status).toBe(404);
  });

  it('a Google account named like a team member is not the team', async () => {
    const store = new FakeStore();
    const fake = await person(store, 'imposter', { provider: 'google', name: 'bobikobi', login: 'bobikobi' });
    const id = await held(store, { kind: 'feedback', text: 'hello' });
    expect((await voiceMod(post({ action: 'delete', id }, fake.cookie), deps(store))).status).toBe(403);
    expect((await read(await voices(get('/api/dev/voices/?queue=1', fake.cookie), deps(store)))).queue).toBeUndefined();
  });

  it('approving with words taken out keeps only what is left; putting words in is refused', async () => {
    const store = new FakeStore();
    const mod = await team(store);
    const id = await held(store, { kind: 'feedback', text: 'My name is Dana and the bridge is hard to find' });
    const put = await voiceMod(post({ action: 'approve', id, text: 'My name is Dana and the bridge is very hard to find' }, mod.cookie), deps(store));
    expect(put.status).toBe(409);
    expect(await approved(store)).toEqual([]);
    const cut = await voiceMod(post({ action: 'approve', id, text: 'the bridge is hard to find' }, mod.cookie), deps(store));
    expect(cut.status).toBe(200);
    expect((await approved(store)).map((e) => e.text)).toEqual(['the bridge is hard to find']);
    expect(everything(store)).not.toContain('Dana');
  });

  it('onlyRemoves is a subsequence test, by letters', () => {
    expect(onlyRemoves('abcd', 'acd')).toBe(true);
    expect(onlyRemoves('abcd', '')).toBe(true);
    expect(onlyRemoves('abcd', 'abcd')).toBe(true);
    expect(onlyRemoves('abcd', 'abdc')).toBe(false);
    expect(onlyRemoves('abcd', 'abcde')).toBe(false);
    expect(onlyRemoves('a\u{1F600}b', '\u{1F600}b')).toBe(true);
  });

  it('an edit is stripped again: taking a character out cannot make a number or an address', async () => {
    const store = new FakeStore();
    const id = await held(store, { kind: 'feedback', text: 'code 12 34 AB 56 please' });
    expect(await approve(store, id, 'code 12 34 56 please')).toBe('approved');
    expect((await approved(store))[0]!.text).toBe('code [removed] please');
  });

  it('an edit that leaves no words, and no rating or chip, is refused; a review with a rating may be emptied', async () => {
    const store = new FakeStore();
    const a = await held(store, { kind: 'feedback', text: 'hello' });
    expect(await approve(store, a, '')).toBe('empty');
    expect((await queue(store)).map((q) => q.entry.id)).toEqual([a]);
    const b = await held(store, { kind: 'review', text: 'hello', rating: 3 });
    expect(await approve(store, b, '')).toBe('approved');
  });

  it('deleting removes the entry, its reasons and its place everywhere, waiting or approved, and the second delete finds nothing', async () => {
    const store = new FakeStore();
    const mod = await team(store);
    const a = await held(store);
    const b = await held(store, { kind: 'feedback', text: 'second' });
    await approve(store, b);
    for (const id of [a, b]) {
      expect((await voiceMod(post({ action: 'delete', id }, mod.cookie), deps(store))).status).toBe(200);
      expect((await voiceMod(post({ action: 'delete', id }, mod.cookie), deps(store))).status).toBe(404);
    }
    expect(await queue(store)).toEqual([]);
    expect(await approved(store)).toEqual([]);
    expect(everything(store)).not.toContain('Lovely');
    expect(store.data.size).toBe(1 /* the team member's own user record */ + 1 /* and session */ + 1 /* and the rate counter */);
    expect(await remove(store, 'x')).toBe(false);
  });
});

describe('R7: the life of an entry', () => {
  it('an approved entry is returned until 90 days after the approval and not after, however long it waited', async () => {
    const store = new FakeStore();
    const id = await held(store, { kind: 'feedback', text: 'hello' });
    store.advance(100 * DAY); // waited 100 days, less than the 180
    expect(await approve(store, id)).toBe('approved');
    store.advance(90 * DAY - 1);
    expect((await approved(store)).map((e) => e.id)).toEqual([id]);
    store.advance(2);
    expect(await approved(store)).toEqual([]);
    expect(store.data.has(feedKeys.entry(id))).toBe(false);
    expect(await store.smembers(feedKeys.ok)).toEqual([]);
  });

  it('an entry nobody handled ends 180 days after it arrived: there at 179 days, gone at 181, with its reasons', async () => {
    const store = new FakeStore();
    const id = await held(store);
    expect(store.data.has(feedKeys.why(id))).toBe(true);
    store.advance(179 * DAY);
    expect((await queue(store)).map((q) => q.entry.id)).toEqual([id]);
    store.advance(2 * DAY);
    expect(await queue(store)).toEqual([]);
    expect(store.data.has(feedKeys.entry(id))).toBe(false);
    expect(store.data.has(feedKeys.why(id))).toBe(false);
    expect(await store.smembers(feedKeys.held)).toEqual([]);
    expect(await approve(store, id)).toBe('gone');
  });

  it('approving ends the reasons and moves the end of the entry to 90 days from then', async () => {
    const store = new FakeStore();
    const id = await held(store);
    expect(store.deadline.get(feedKeys.entry(id))! - store.now).toBe(180 * DAY);
    expect(await approve(store, id)).toBe('approved');
    expect(store.deadline.get(feedKeys.entry(id))! - store.now).toBe(90 * DAY);
    expect(store.data.has(feedKeys.why(id))).toBe(false);
  });
});

describe('the caps', () => {
  /** a set holding `n` live entries */
  async function fill(store: FakeStore, set: string, n: number): Promise<void> {
    for (let i = 0; i < n; i++) {
      const id = i.toString(16).padStart(32, '0');
      await writeEntry(store, { id, kind: 'report', text: 'x', day: '2026-11-30' }, 1000 * DAY);
      await store.sadd(set, id);
    }
  }

  it('a message that finds the queue full is not kept, and nothing of it is written', async () => {
    const store = new FakeStore();
    await fill(store, feedKeys.held, FEED_HELD_CAP);
    const before = everything(store);
    expect(await receive(store, { kind: 'feedback', text: 'one too many' }, NOW)).toBe('full');
    expect(everything(store)).toBe(before);
  });

  it('ids whose entry has ended do not count against the cap, however long nobody opened the queue', async () => {
    const store = new FakeStore();
    for (let i = 0; i < FEED_HELD_CAP; i++) await store.sadd(feedKeys.held, i.toString(16).padStart(32, '0'));
    expect(await receive(store, { kind: 'feedback', text: 'dead ids only' }, NOW)).toBe('held');
    expect(await store.smembers(feedKeys.held)).toHaveLength(1);
  });

  it('the team cannot approve past the cap of approved entries', async () => {
    const store = new FakeStore();
    await fill(store, feedKeys.ok, FEED_OK_CAP);
    const id = await held(store, { kind: 'feedback', text: 'hello' });
    expect(await approve(store, id)).toBe('full');
    expect((await queue(store)).map((q) => q.entry.id)).toEqual([id]);
  });
});

describe('approving that fails halfway', () => {
  it('puts the id back in the queue, so the copy can still be seen and deleted', async () => {
    const store = new FakeStore();
    const id = await held(store, { kind: 'feedback', text: 'hello' });
    const original = store.sadd.bind(store);
    store.sadd = async (key: string, member: string) => {
      if (key === feedKeys.ok) throw new Error('store down');
      return original(key, member);
    };
    await expect(approve(store, id)).rejects.toThrow('store down');
    expect((await queue(store)).map((q) => q.entry.id)).toEqual([id]);
  });
});

describe('the intake at the two sources (R1), off unless the host turns it on', () => {
  const github = (status = 201) => async () => new Response('{}', { status });
  const post1 = (body: unknown) => new Request(`${ORIGIN}/api/feedback`, { method: 'POST', body: JSON.stringify(body), headers: { origin: ORIGIN } });
  const good = { kind: 'review', text: 'hello', rating: 5, liked: ['The look'], confused: [], context: { map: 'core/world', tile: [12, 7], quest: null, hour: '18:30', build: 'content abcd1234 kernel 0.46.0' } };

  it('feedback: the sink is given the words and the three context values after the issue exists, never the tile or the hour', async () => {
    const seen: Parameters<FeedSink>[0][] = [];
    const res = await handle(post1(good), { FEEDBACK_GITHUB_TOKEN: 't' }, github() as unknown as typeof fetch, NOW_MS, async (i) => void seen.push(i));
    expect(res.status).toBe(200);
    expect(seen).toHaveLength(1);
    expect(Object.keys(seen[0]!).sort()).toEqual(['build', 'confused', 'kind', 'liked', 'map', 'quest', 'rating', 'text']);
    expect(JSON.stringify(seen[0])).not.toMatch(/18:30|12, 7|\[12,7\]/);
  });

  it('feedback: no sink call when the issue was not made, and a sink that fails changes nothing for the player', async () => {
    let calls = 0;
    const sink: FeedSink = async () => {
      calls++;
      throw new Error('store down');
    };
    expect((await handle(post1(good), { FEEDBACK_GITHUB_TOKEN: 't' }, github(500) as unknown as typeof fetch, NOW_MS + 1_000_000, sink)).status).toBe(502);
    expect(calls).toBe(0);
    const ok = await handle(post1(good), { FEEDBACK_GITHUB_TOKEN: 't' }, github() as unknown as typeof fetch, NOW_MS + 2_000_000, sink);
    expect(ok.status).toBe(200);
    expect(calls).toBe(1);
  });

  it('a placed-record report: the sink gets the words alone, not the record number, and only for a report', async () => {
    class S1 implements S1Store {
      async incr() {
        return 1;
      }
      async incrbyMany() {}
      async sadd() {}
      async pushReport() {}
    }
    const mk = (endpoint: string, body: unknown): S1Call => ({ endpoint, method: 'POST', body: JSON.stringify(body), ip: '203.0.113.7', origin: null, self: 'https://x.test', now: NOW });
    const seen: string[] = [];
    const sink = async (t: string) => void seen.push(t);
    expect((await handleS1(new S1(), mk('report', { id: 'core/elder', text: 'the sign is wrong' }), sink)).status).toBe(204);
    expect(await handleS1(new S1(), mk('visit', { id: 'core/elder' }), sink)).toHaveProperty('status', 204);
    expect(seen).toEqual(['the sign is wrong']);
    const bad = async () => {
      throw new Error('down');
    };
    expect((await handleS1(new S1(), mk('report', { id: 'core/elder', text: 'again' }), bad)).status).toBe(204);
  });

  it('the host switch: off without the flag or without the store names, and a function only with both', () => {
    expect(feedSink({})).toBeUndefined();
    expect(reportSink({})).toBeUndefined();
    expect(feedSink({ DEV_VOICES_INGEST: '1' })).toBeUndefined();
    expect(feedSink({ DEV_VOICES_INGEST: '0', UPSTASH_REDIS_REST_URL: 'https://x.test', UPSTASH_REDIS_REST_TOKEN: 't' })).toBeUndefined();
    expect(typeof feedSink({ DEV_VOICES_INGEST: '1', UPSTASH_REDIS_REST_URL: 'https://x.test', UPSTASH_REDIS_REST_TOKEN: 't' })).toBe('function');
    expect(typeof reportSink({ DEV_VOICES_INGEST: '1', UPSTASH_REDIS_REST_URL: 'https://x.test', UPSTASH_REDIS_REST_TOKEN: 't' })).toBe('function');
  });
});
