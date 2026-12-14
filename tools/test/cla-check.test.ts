import { expect, test } from 'vitest';

import { comment, findPull, judge, MARKER, run, SIGN_PHRASE, signedInComments, signedNames, STATUS_CONTEXT } from '../src/cla/check';
import type { LoopClient } from '../src/loop/github';

const SHA = 'a'.repeat(40);

/** A GitHub that answers from a table of paths and records every write. */
function fake(table: Record<string, unknown>, options: { refuse?: boolean } = {}) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  const asked: string[] = [];
  const client: LoopClient = {
    async get<T>(path: string) {
      asked.push(path);
      if (!(path in table)) throw new Error(`GitHub GET ${path} failed with 404`);
      return table[path] as T;
    },
    async list<T>(path: string) {
      asked.push(path);
      return (table[path] ?? []) as T[];
    },
    async write<T>(method: 'POST' | 'PATCH' | 'PUT', path: string, body: unknown) {
      writes.push({ method, path, body });
      return options.refuse ? undefined : ({} as T);
    },
  };
  return { client, writes, asked };
}

const signatures = (...names: string[]) => ({ encoding: 'base64', content: Buffer.from(JSON.stringify({ signedContributors: names.map((name) => ({ name })) })).toString('base64') });
const R = 'o/r';
const SIGNATURES = `/repos/${R}/contents/signatures/v1/cla.json?ref=cla-signatures`;
const world = (opener: string, authors: (string | null)[], signed: string[], comments: { id: number; body: string; user?: { login: string } }[] = []) => ({
  [`/repos/${R}/pulls/7`]: { user: { login: opener }, head: { sha: SHA } },
  [`/repos/${R}/pulls/7/commits?per_page=100`]: authors.map((login) => ({ author: login === null ? null : { login } })),
  [SIGNATURES]: signatures(...signed),
  [`/repos/${R}/issues/7/comments?per_page=100`]: comments,
});

test('the owner\'s own pull request, and a bot\'s commits on it, need no signature', () => {
  expect(judge('Bobikobi', [{ author: { login: 'someone' } }], [])).toMatchObject({ state: 'success', unsigned: [] });
  expect(judge('JustArandomGuyFromTheInternet', [{ author: { login: 'claude' } }], [])).toMatchObject({ state: 'success' });
  expect(judge('newcomer', [{ author: { login: 'newcomer' } }, { author: { login: 'dependabot[bot]' } }, { author: { login: 'Bobikobi' } }], ['Newcomer'])).toMatchObject({ state: 'success' });
});

test('an author who is not in cla.json fails the check, is named once, and gets the how-to-sign comment', async () => {
  const { client, writes } = fake(world('newcomer', ['newcomer', 'newcomer', 'other'], ['other']));
  const verdict = await run(client, R, 7);
  expect(verdict).toMatchObject({ state: 'failure', unsigned: ['newcomer'] });
  const status = writes.find((write) => write.path === `/repos/${R}/statuses/${SHA}`);
  expect(status).toMatchObject({ method: 'POST', body: { state: 'failure', context: STATUS_CONTEXT } });
  const posted = writes.find((write) => write.path === `/repos/${R}/issues/7/comments`);
  expect(posted?.method).toBe('POST');
  const text = (posted?.body as { body: string }).body;
  expect(text).toContain(MARKER);
  expect(text).toContain('@newcomer');
  expect(text).toContain(SIGN_PHRASE);
});

test('once the author has signed, the status is a success and the earlier comment is edited, not repeated', async () => {
  const { client, writes } = fake(world('newcomer', ['newcomer'], ['NEWCOMER'], [{ id: 99, body: `${MARKER}\nold` }]));
  expect((await run(client, R, 7)).state).toBe('success');
  expect(writes.find((write) => write.path === `/repos/${R}/statuses/${SHA}`)).toMatchObject({ body: { state: 'success' } });
  expect(writes.filter((write) => write.path.endsWith('/comments'))).toEqual([]);
  expect(writes.find((write) => write.path === `/repos/${R}/issues/comments/99`)).toMatchObject({ method: 'PATCH' });
});

test('a pull request that never needed a comment gets none', async () => {
  const { client, writes } = fake(world('Bobikobi', ['Bobikobi'], []));
  await run(client, R, 7);
  expect(writes.map((write) => write.path)).toEqual([`/repos/${R}/statuses/${SHA}`]);
});

test('commits authored as an owner or a bot do not excuse an opener who has not signed', () => {
  const spoofed = [{ author: { login: 'Bobikobi' } }, { author: { login: 'dependabot[bot]' } }];
  expect(judge('newcomer', spoofed, [])).toMatchObject({ state: 'failure', unsigned: ['newcomer'] });
  expect(judge('newcomer', spoofed, ['newcomer'])).toMatchObject({ state: 'success' });
  expect(judge('dependabot[bot]', [{ author: { login: 'dependabot[bot]' } }], [])).toMatchObject({ state: 'success' });
});

test('a commit that GitHub cannot tie to an account fails the check and says what to do', async () => {
  const verdict = judge('newcomer', [{ author: { login: 'newcomer' } }, { author: null }], ['newcomer']);
  expect(verdict).toMatchObject({ state: 'failure', unlinked: 1, unsigned: [] });
  expect(comment(verdict, 'https://x/CLA.md')).toContain('git config user.email');
});

test('a pull request from a fork is found by the fork owner\'s branch and the exact head commit, never by a number someone wrote', async () => {
  const path = `/repos/${R}/pulls?state=open&per_page=100&head=${encodeURIComponent('forker:feat/x')}`;
  const { client, asked } = fake({ [path]: [{ number: 5, head: { sha: 'b'.repeat(40) } }, { number: 8, head: { sha: SHA } }] });
  expect(await findPull(client, R, { sha: SHA, owner: 'forker', branch: 'feat/x' })).toBe(8);
  expect(asked).toEqual([path]);
  expect(await findPull(client, R, { sha: 'c'.repeat(40), owner: 'forker', branch: 'feat/x' })).toBeUndefined();
  expect(await findPull(client, R, { sha: SHA, owner: 'other', branch: 'feat/x' })).toBeUndefined();
});

test('a branch name with query characters is sent as one value', async () => {
  const { client, asked } = fake({});
  await findPull(client, R, { sha: SHA, owner: 'forker', branch: 'x&state=closed#y' });
  expect(asked[0]).toBe(`/repos/${R}/pulls?state=open&per_page=100&head=forker%3Ax%26state%3Dclosed%23y`);
});

test('no signatures file is no signatures, any other failure is a failure', async () => {
  expect(await signedNames(fake({}).client, R)).toEqual([]);
  const broken: LoopClient = { ...fake({}).client, get: async () => { throw new Error('GitHub GET x failed with 500'); } };
  await expect(signedNames(broken, R)).rejects.toThrow('500');
});

test('a status the job\'s token may not write is a failed job, not a quiet pass', async () => {
  await expect(run(fake(world('newcomer', ['newcomer'], []), { refuse: true }).client, R, 7)).rejects.toThrow('refused');
});

test('an opener who authored none of the commits signs by their own comment of the exact words, nobody else can for them', () => {
  expect(signedInComments('newcomer', [{ user: { login: 'NewComer' }, body: `  ${SIGN_PHRASE}\n` }])).toBe(true);
  expect(signedInComments('newcomer', [{ user: { login: 'someone-else' }, body: SIGN_PHRASE }])).toBe(false);
  expect(signedInComments('newcomer', [{ user: { login: 'newcomer' }, body: `${SIGN_PHRASE} maybe` }, { user: null, body: SIGN_PHRASE }])).toBe(false);
});

test('a pull request opened by an account that authored no commit passes once the opener has commented the words, and not before', async () => {
  const commits = ['Bobikobi', 'dependabot[bot]'];
  const before = fake(world('newcomer', commits, []));
  expect(await run(before.client, R, 7)).toMatchObject({ state: 'failure', unsigned: ['newcomer'] });
  const after = fake(world('newcomer', commits, [], [{ id: 5, body: SIGN_PHRASE, user: { login: 'newcomer' } }, { id: 6, body: `${MARKER}\nold`, user: { login: 'github-actions[bot]' } }]));
  expect(await run(after.client, R, 7)).toMatchObject({ state: 'success' });
  expect(after.writes.find((write) => write.path === `/repos/${R}/issues/comments/6`)).toMatchObject({ method: 'PATCH' });
  const other = fake(world('newcomer', commits, [], [{ id: 5, body: SIGN_PHRASE, user: { login: 'someone-else' } }]));
  expect(await run(other.client, R, 7)).toMatchObject({ state: 'failure' });
});
