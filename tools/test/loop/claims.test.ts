/**
 * The loop's notes on taken tasks (public #727, stage 2, PR4): what is read, what is posted, and that a second run posts nothing.
 */
import { describe, expect, it } from 'vitest';
import type { Claim } from '../../src/hub/claims';
import { claimKey, claimReader, CLAIMS_SET, expiredMark, expiredNote, planNotes, runClaims, safeWho, takenMark, takenNote, type ClaimReader } from '../../src/loop/claims';
import type { LoopClient } from '../../src/loop/github';

const DAY = 86_400_000;
const T0 = Date.parse('2026-11-10T12:00:00Z');
const claim = (n: number, who = 'ada-l', at = '2026-11-10T12:00:00Z'): Claim => ({ item: `pr:${n}`, uid: 'secret-uid', at, label: 'x', who });
const open = (n: number, pushedAt: string | null, comments: string[] = []) => new Map([[n, { pushedAt, comments }]]);

describe('the notes that are due', () => {
  it('a new claim on an open pull request gets one "taking part" note, with the name the taker chose and the end date', () => {
    const notes = planNotes([claim(12)], open(12, null), T0 + DAY);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.pr).toBe(12);
    expect(notes[0]!.body).toContain('**ada-l** is taking part in this pull request (since 2026-11-10)');
    expect(notes[0]!.body).toContain('runs until 2026-11-17');
    expect(notes[0]!.body.startsWith(takenMark(claim(12)))).toBe(true);
  });
  it('a second run posts nothing: the marker is there', () => {
    const c = claim(12);
    expect(planNotes([c], open(12, null, [takenNote(c, '2026-11-17T12:00:00.000Z')]), T0 + 2 * DAY)).toEqual([]);
  });
  it('after seven days, a claim we had noted gets "back in the pool" once, and only once', () => {
    const c = claim(12);
    const said = [takenNote(c, '2026-11-17T12:00:00.000Z')];
    const due = planNotes([c], open(12, null, said), T0 + 7 * DAY);
    expect(due).toEqual([{ pr: 12, body: expiredNote(c) }]);
    expect(planNotes([c], open(12, null, [...said, expiredNote(c)]), T0 + 8 * DAY)).toEqual([]);
  });
  it('the notes themselves do not renew the claim: a commit does, a comment does not', () => {
    const c = claim(12);
    const said = [takenNote(c, '2026-11-17T12:00:00.000Z')];
    // the newest commit is old: the claim runs out whatever the comments say
    expect(planNotes([c], open(12, '2026-11-01T00:00:00Z', said), T0 + 8 * DAY)).toHaveLength(1);
    // a commit on day 6 starts the seven days again: no note
    expect(planNotes([c], open(12, new Date(T0 + 6 * DAY).toISOString(), said), T0 + 8 * DAY)).toEqual([]);
  });
  it('a claim that ran out before anyone was told gets no note at all', () => {
    expect(planNotes([claim(12)], open(12, null), T0 + 9 * DAY)).toEqual([]);
  });
  it('a pull request that is not open, a gap and a malformed id get nothing', () => {
    expect(planNotes([claim(12)], open(13, null), T0)).toEqual([]);
    expect(planNotes([{ ...claim(1), item: 'gap:no_picture:core/elder:abcd1234' }], open(1, null), T0)).toEqual([]);
    expect(planNotes([{ ...claim(1), item: 'pr:01' }], open(1, null), T0)).toEqual([]);
  });
  it('a task taken again later has new markers, so it is noted again', () => {
    const old = claim(12, 'ada-l', '2026-11-01T00:00:00Z');
    const again = claim(12, 'bo', '2026-11-10T12:00:00Z');
    const comments = [takenNote(old, '2026-11-08T00:00:00.000Z'), expiredNote(old)];
    const notes = planNotes([again], open(12, null, comments), T0);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain('**bo**');
    expect(expiredMark(old)).not.toBe(expiredMark(again));
  });
});

describe('what a public note may say', () => {
  it('keeps letters, digits and a few marks, so a display name cannot ping anyone or write markup', () => {
    expect(safeWho('@everyone <b>hi</b>\n[x](http://evil)')).toBe('everyone bhibxhttpevil');
    expect(safeWho('Ada Lovelace')).toBe('Ada Lovelace');
    expect(safeWho('www.free-skins.example')).toBe('wwwfree-skinsexample');
    expect(safeWho('   ')).toBe('a developer');
    expect(safeWho('<>@@')).toBe('a developer');
    expect(safeWho('x'.repeat(100))).toHaveLength(40);
  });
  it('"a developer" is said as a developer, with no name; and the note never carries the account id or the task line', () => {
    const body = takenNote(claim(12, 'a developer'), '2026-11-17T12:00:00.000Z');
    expect(body).toContain('A developer is taking part');
    expect(body).not.toContain('**');
    expect(body).not.toContain('secret-uid');
    expect(body).not.toContain('x\n');
  });
});

class FakeGitHub implements LoopClient {
  readonly dryRun = false;
  readonly posted: { path: string; body: string }[] = [];
  constructor(private readonly comments: Record<number, string[]> = {}, private readonly sha = 'abcdef1234', private readonly updated = '2026-11-12T00:00:00Z', private readonly commit = '2026-11-01T00:00:00Z') {}
  async get<T>(path: string): Promise<T> {
    if (path.endsWith(`/commits/${this.sha}`)) return { commit: { committer: { date: this.commit } } } as T;
    throw new Error(`Unexpected GET ${path}`);
  }
  async list<T>(path: string): Promise<T[]> {
    if (path.includes('/pulls?')) return [{ number: 12, state: 'open', created_at: '2026-11-01T00:00:00Z', updated_at: this.updated, head: { sha: this.sha } }] as T[];
    const m = /issues\/(\d+)\/comments/.exec(path);
    if (m) return (this.comments[Number(m[1])] ?? []).map((body) => ({ id: 1, body })) as T[];
    throw new Error(`Unexpected LIST ${path}`);
  }
  async write<T>(method: string, path: string, body: unknown): Promise<T | undefined> {
    if (method !== 'POST') throw new Error(`Unexpected ${method}`);
    this.posted.push({ path, body: (body as { body: string }).body });
    return undefined;
  }
}
const readerOf = (claims: Claim[], extra: string[] = []): ClaimReader => ({
  smembers: async (key) => (key === CLAIMS_SET ? [...claims.map((c) => c.item), ...extra] : []),
  mget: async (keys) => keys.map((k) => { const c = claims.find((x) => claimKey(x.item) === k); return c ? JSON.stringify(c) : null; }),
});

describe('the run', () => {
  it('reads the claims, posts the due note on the pull request with the loop\'s own client, and the second run posts nothing', async () => {
    const c = claim(12);
    const first = new FakeGitHub();
    const lines: string[] = [];
    expect(await runClaims({ client: first, repository: 'o/r', reader: readerOf([c]), now: new Date(T0 + DAY), log: (l) => lines.push(l) })).toBe(1);
    expect(first.posted[0]!.path).toBe('/repos/o/r/issues/12/comments');
    expect(lines[0]).toBe('task claims: 1 read, 1 note posted');
    const second = new FakeGitHub({ 12: [first.posted[0]!.body] });
    expect(await runClaims({ client: second, repository: 'o/r', reader: readerOf([c]), now: new Date(T0 + 2 * DAY), log: () => {} })).toBe(0);
    expect(second.posted).toEqual([]);
  });
  it('a commit dated in the future does not keep a claim alive: it is cut to the pull request\'s updated_at', async () => {
    const c = claim(12);
    const said = takenNote(c, '2026-11-17T12:00:00.000Z');
    const gh = new FakeGitHub({ 12: [said] }, 'abcdef1234', '2026-11-12T00:00:00Z', '2099-01-01T00:00:00Z');
    // eight days on: the real last push (day 2) + 7 days is day 9, so it has run out and the note is due
    expect(await runClaims({ client: gh, repository: 'o/r', reader: readerOf([c]), now: new Date(T0 + 10 * DAY), log: () => {} })).toBe(1);
    expect(gh.posted[0]!.body).toContain(expiredMark(c));
  });
  it('without a reader it says so and touches nothing', async () => {
    const gh = new FakeGitHub();
    const lines: string[] = [];
    expect(await runClaims({ client: gh, repository: 'o/r', reader: null, now: new Date(T0), log: (l) => lines.push(l) })).toBe(0);
    expect(lines[0]).toContain('not read');
    expect(gh.posted).toEqual([]);
  });
  it('lists only pull request tasks and ignores a value in the set that is not one', async () => {
    const gh = new FakeGitHub();
    await runClaims({ client: gh, repository: 'o/r', reader: readerOf([claim(12)], ['gap:no_picture:x:abcd1234', '../etc', 'pr:0']), now: new Date(T0), log: () => {} });
    expect(gh.posted).toHaveLength(1);
  });
});

describe('the reader', () => {
  it('uses the read-only token only, and only the two read commands; with no pair it is null', async () => {
    const asked: { url: string; auth: string | null; body: string }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      asked.push({ url, auth: (init.headers as Record<string, string>)['authorization'] ?? null, body: String(init.body) });
      return new Response(JSON.stringify({ result: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    const env = { KV_REST_API_URL: 'https://x.upstash.io/', KV_REST_API_READ_ONLY_TOKEN: 'ro', KV_REST_API_TOKEN: 'rw', UPSTASH_REDIS_REST_TOKEN: 'rw2' };
    const r = claimReader(env, fetcher)!;
    await r.smembers(CLAIMS_SET);
    await r.mget(['a']);
    await r.mget([]);
    expect(asked.map((a) => a.auth)).toEqual(['Bearer ro', 'Bearer ro']);
    expect(asked.map((a) => JSON.parse(a.body)[0])).toEqual(['SMEMBERS', 'MGET']);
    expect(claimReader({ KV_REST_API_URL: 'https://x.upstash.io', KV_REST_API_TOKEN: 'rw' }, fetcher)).toBeNull();
    expect(claimReader({}, fetcher)).toBeNull();
  });
});
