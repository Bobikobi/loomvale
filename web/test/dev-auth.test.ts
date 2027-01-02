// Sign-in for the developers' area (public #727, stage 2) on a fake store and a fake provider: no network, no secret.
import { createHash } from 'node:crypto';
import type { APIContext } from 'astro';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_RATE,
  callback,
  cleanAvatar,
  cleanName,
  currentUser,
  deleteAccount,
  isTeam,
  me,
  providerConfig,
  readCookie,
  safeNext,
  SESSION_COOKIE,
  SESSION_TTL_S,
  signout,
  start,
  STATE_COOKIE,
  type Deps,
  type UserRecord,
} from '../src/dev/auth';
import type { DevStore } from '../src/dev/store';
import { GET as startRoute } from '../src/pages/api/dev/auth/[provider]/start';
import { GET as meRoute } from '../src/pages/api/dev/me';
import { FakeStore } from './dev-fake-store';

const ORIGIN = 'https://loomvale.vercel.app';
const ENV = { DEV_GOOGLE_CLIENT_ID: 'gid', DEV_GOOGLE_CLIENT_SECRET: 'gsecret', DEV_GITHUB_CLIENT_ID: 'hid', DEV_GITHUB_CLIENT_SECRET: 'hsecret' };
const NOW = Date.parse('2026-11-29T10:00:00Z');

interface Seen {
  url: string;
  body: string;
  headers: Record<string, string>;
}
const jwt = (claims: object): string => ['{"alg":"RS256"}', JSON.stringify(claims), 'sig'].map((p) => Buffer.from(p).toString('base64url')).join('.');
const inAnHour = (): number => Math.floor(Date.now() / 1000) + 3600;

/** A provider that answers what the real two do for a good code, and records what it was asked. Its ID token echoes the nonce the sign-in sent. */
function fakeProvider(profile: { google?: object; github?: object } = {}): { fetch: typeof fetch; seen: Seen[]; nonce: string | null } {
  const seen: Seen[] = [];
  const out = { fetch: null as unknown as typeof fetch, seen, nonce: null as string | null };
  out.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = String(init?.body ?? '');
    seen.push({ url, body, headers: (init?.headers ?? {}) as Record<string, string> });
    const ok = (b: object) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
    const good = body.includes('code=good');
    if (url === 'https://oauth2.googleapis.com/token') {
      const claims = { iss: 'https://accounts.google.com', aud: 'gid', sub: 'g-1', name: 'Gina Google', picture: 'https://lh3.googleusercontent.com/a/x', iat: inAnHour() - 3600, exp: inAnHour(), nonce: out.nonce, ...profile.google };
      return good ? ok({ access_token: 'tok-g', token_type: 'Bearer', id_token: jwt(claims) }) : new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    if (url === 'https://github.com/login/oauth/access_token') return good ? ok({ access_token: 'tok-gh', token_type: 'bearer' }) : ok({ error: 'bad_verification_code' });
    if (url === 'https://api.github.com/user') return ok(profile.github ?? { id: 4242, login: 'octo', name: null, avatar_url: 'https://avatars.githubusercontent.com/u/4242' });
    return new Response('no', { status: 404 });
  }) as typeof fetch;
  return out;
}

const deps = (over: Partial<Deps> = {}, store: DevStore | null = new FakeStore()): Deps => ({ store, env: ENV, fetch: fakeProvider().fetch, now: NOW, ...over });
const req = (path: string, init: RequestInit & { cookie?: string; origin?: string | null } = {}): Request => {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set('cookie', init.cookie);
  if (init.origin !== undefined && init.origin !== null) headers.set('origin', init.origin);
  return new Request(`${ORIGIN}${path}`, { ...init, headers });
};
const setCookies = (res: Response): string[] => res.headers.getSetCookie();
const cookieValue = (res: Response, name: string): string | null => {
  for (const c of setCookies(res)) if (c.startsWith(`${name}=`)) return c.slice(name.length + 1).split(';')[0] || null;
  return null;
};

/** The name each provider gives itself in its answer (RFC 9207), as its own published metadata has it. */
const ISS = { google: 'https://accounts.google.com', github: 'https://github.com/login/oauth' } as const;

/** Run a whole sign-in against a provider and return the callback's response, the store and what the provider saw. */
async function signIn(provider: 'google' | 'github', over: { code?: string; next?: string; store?: FakeStore; iss?: string } = {}) {
  const store = over.store ?? new FakeStore();
  const prov = fakeProvider();
  const d = deps({ fetch: prov.fetch }, store);
  const began = await start(req(`/api/dev/auth/${provider}/start${over.next ? `?next=${encodeURIComponent(over.next)}` : ''}`), provider, d);
  const to = new URL(began.headers.get('location')!);
  const state = to.searchParams.get('state')!;
  prov.nonce = to.searchParams.get('nonce');
  const back = await callback(req(`/api/dev/auth/${provider}/callback?code=${over.code ?? 'good'}&state=${state}&iss=${encodeURIComponent(over.iss ?? ISS[provider])}`, { cookie: `${STATE_COOKIE}=${cookieValue(began, STATE_COOKIE)}` }), provider, d);
  return { began, to, state, back, store, d, prov };
}

describe('built closed', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['missing', 'invalid'] as const)('answers at the HTTP routes with %s store configuration and no OAuth credentials', async (kind) => {
    for (const name of [...Object.keys(ENV), 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) vi.stubEnv(name, undefined);
    vi.stubEnv('UPSTASH_REDIS_REST_URL', kind === 'invalid' ? 'invalid-url' : undefined);
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', kind === 'invalid' ? 'unused' : undefined);

    const session = await meRoute({ request: req('/api/dev/me/') } as APIContext);
    expect(session.status).toBe(200);
    expect(await session.json()).toEqual({ signedIn: false, open: [] });

    for (const provider of ['google', 'github']) {
      const context: Pick<APIContext, 'request' | 'params'> = {
        request: req(`/api/dev/auth/${provider}/start/`),
        params: { provider },
      };
      const response = await startRoute(context as APIContext);
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/developers/join/?signin=soon');
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });

  it('a provider without both variables, or with no store, or on a preview address, sends the visitor to the landing, opens nothing', async () => {
    for (const d of [deps({ env: {} }), deps({ env: { DEV_GOOGLE_CLIENT_ID: 'x' } }), deps({}, null)]) {
      const res = await start(req('/api/dev/auth/google/start'), 'google', d);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/developers/join/?signin=soon');
      expect(setCookies(res)).toEqual([]);
    }
    const preview = await start(new Request('https://loomvale-git-x-bobikobi.vercel.app/api/dev/auth/google/start'), 'google', deps());
    expect(preview.headers.get('location')).toBe('/developers/join/?signin=soon');
    expect(providerConfig('google', ENV, 'http://localhost:4321')).not.toBeNull();
    expect(providerConfig('github', ENV, 'http://evil.localhost.example')).toBeNull();
  });
  it('/api/dev/me says nobody is signed in and which providers are open', async () => {
    const closed = await (await me(req('/api/dev/me'), deps({ env: {} }))).json();
    expect(closed).toEqual({ signedIn: false, open: [] });
    const open = await (await me(req('/api/dev/me'), deps())).json();
    expect(open).toEqual({ signedIn: false, open: ['google', 'github'] });
  });
});

describe('the sign-in', () => {
  it.each(['google', 'github'] as const)('takes an answer from %s under the name it gives itself, and none under another', async (provider) => {
    const { back } = await signIn(provider);
    expect(back.headers.get('location')).toBe('/developers/');
    expect(cookieValue(back, SESSION_COOKIE)).toBeTruthy();
    const other = await signIn(provider, { iss: 'https://elsewhere.example' });
    expect(other.back.headers.get('location')).toBe('/developers/join/?signin=failed');
    expect(cookieValue(other.back, SESSION_COOKIE)).toBeNull();
  });

  it('sends Google to its page with a state, PKCE S256 and the scopes openid profile, and binds the state to the browser', async () => {
    const { began, to, state, store } = await signIn('google');
    expect(`${to.origin}${to.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(to.searchParams.get('client_id')).toBe('gid');
    expect(to.searchParams.get('scope')).toBe('openid profile');
    expect(to.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/dev/auth/google/callback/`);
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    expect(state.length).toBeGreaterThanOrEqual(40);
    const [c] = setCookies(began);
    expect(c).toMatch(/^__Host-dev_oauth=/);
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(c).toContain(flag);
    expect(c).not.toContain('Domain');
    // the state is stored by its hash, never in the clear
    expect([...store.data.keys()].some((key) => key.includes(state))).toBe(false);
  });
  it('sends GitHub to its page with no scope (the public profile only)', async () => {
    const { to } = await signIn('github');
    expect(`${to.origin}${to.pathname}`).toBe('https://github.com/login/oauth/authorize');
    expect(to.searchParams.get('scope')).toBeNull();
    expect(to.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/dev/auth/github/callback/`);
  });
  it('proves the PKCE verifier to Google, which only the server holds', async () => {
    const { to, prov } = await signIn('google');
    const token = prov.seen.find((s) => s.url === 'https://oauth2.googleapis.com/token')!;
    const verifier = new URLSearchParams(token.body).get('code_verifier')!;
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(to.searchParams.get('code_challenge'));
    expect(token.body).toContain('grant_type=authorization_code');
  });
  it('makes an account and a session: the cookie is HttpOnly, Secure, Lax, 30 days; the store holds only the hash', async () => {
    const { back, store } = await signIn('github');
    expect(back.status).toBe(302);
    expect(back.headers.get('location')).toBe('/developers/');
    const token = cookieValue(back, SESSION_COOKIE)!;
    const header = setCookies(back).find((c) => c.startsWith(SESSION_COOKIE))!;
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', `Max-Age=${SESSION_TTL_S}`]) expect(header).toContain(flag);
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect([...store.data.keys()].some((key) => key.includes(token))).toBe(false);
    expect(store.ttl.get(`dev:sess:${createHash('sha256').update(token).digest('hex')}`)).toBe(SESSION_TTL_S);
    // the state cookie is cleared
    expect(setCookies(back).some((c) => c.startsWith(`${STATE_COOKIE}=;`) && c.includes('Max-Age=0'))).toBe(true);
    const who = await (await me(req('/api/dev/me', { cookie: `${SESSION_COOKIE}=${token}` }), deps({}, store))).json();
    expect(who).toMatchObject({ signedIn: true, name: 'octo', provider: 'github', avatar: 'https://avatars.githubusercontent.com/u/4242' });
    expect(Object.keys(who as object).sort()).toEqual(['avatar', 'name', 'open', 'provider', 'signedIn']);
  });
  it('keeps no email and joins no accounts: the record holds provider, subject, name, avatar', async () => {
    const { store } = await signIn('google');
    const user = JSON.parse([...store.data.entries()].find(([k]) => k.startsWith('dev:user:'))![1]);
    expect(Object.keys(user).sort()).toEqual(['avatar', 'created', 'id', 'name', 'provider', 'subject']);
  });
  it('signs the same person in twice as one account, and the other provider as another', async () => {
    const store = new FakeStore();
    await signIn('github', { store });
    await signIn('github', { store });
    expect([...store.data.keys()].filter((k) => k.startsWith('dev:user:'))).toHaveLength(1);
    await signIn('google', { store });
    expect([...store.data.keys()].filter((k) => k.startsWith('dev:user:'))).toHaveLength(2);
  });
  it('refuses a callback whose state this browser was not given, one used twice, one with a bad code, and a provider mix-up', async () => {
    const { to, store, d, began } = await signIn('github');
    const state = to.searchParams.get('state')!;
    // the state was taken by the first callback: a replay finds nothing
    const replay = await callback(req(`/api/dev/auth/github/callback?code=good&state=${state}`, { cookie: `${STATE_COOKIE}=${state}` }), 'github', d);
    expect(replay.headers.get('location')).toBe('/developers/join/?signin=failed');
    expect(cookieValue(replay, SESSION_COOKIE)).toBeNull();
    // a fresh state, but the browser holds no matching cookie (a link someone else began)
    const b2 = await start(req('/api/dev/auth/github/start'), 'github', d);
    const s2 = new URL(b2.headers.get('location')!).searchParams.get('state')!;
    const noCookie = await callback(req(`/api/dev/auth/github/callback?code=good&state=${s2}`), 'github', d);
    expect(noCookie.headers.get('location')).toBe('/developers/join/?signin=failed');
    const wrong = await callback(req(`/api/dev/auth/github/callback?code=good&state=${s2}`, { cookie: `${STATE_COOKIE}=other` }), 'github', d);
    expect(wrong.headers.get('location')).toBe('/developers/join/?signin=failed');
    // the right browser, a code the provider refuses
    const bad = await callback(req(`/api/dev/auth/github/callback?code=bad&state=${s2}`, { cookie: `${STATE_COOKIE}=${s2}` }), 'github', d);
    expect(bad.headers.get('location')).toBe('/developers/join/?signin=failed');
    // a state begun for GitHub does not complete a Google sign-in
    const b3 = await start(req('/api/dev/auth/github/start'), 'github', d);
    const s3 = new URL(b3.headers.get('location')!).searchParams.get('state')!;
    const mix = await callback(req(`/api/dev/auth/google/callback?code=good&state=${s3}`, { cookie: `${STATE_COOKIE}=${s3}` }), 'google', d);
    expect(mix.headers.get('location')).toBe('/developers/join/?signin=failed');
    expect(began.status).toBe(302);
    expect([...store.data.keys()].filter((k) => k.startsWith('dev:sess:'))).toHaveLength(1);
  });
  it('sends a sign-in begun on the home page back to its window when it stops, and to the area when it works', async () => {
    const prov = fakeProvider();
    const store = new FakeStore();
    const d = deps({ fetch: prov.fetch }, store);
    const begin = async () => {
      const began = await start(req('/api/dev/auth/github/start?next=/developers/&from=home'), 'github', d);
      const state = new URL(began.headers.get('location')!).searchParams.get('state')!;
      return { state, cookie: `${STATE_COOKIE}=${cookieValue(began, STATE_COOKIE)}` };
    };
    const end = (query: string, cookie: string) => callback(req(`/api/dev/auth/github/callback?${query}`, { cookie }), 'github', d);
    let s = await begin();
    expect((await end(`error=access_denied&state=${s.state}`, s.cookie)).headers.get('location')).toBe('/?signin=declined');
    s = await begin();
    expect((await end(`code=bad&state=${s.state}`, s.cookie)).headers.get('location')).toBe('/?signin=failed');
    s = await begin();
    const good = await end(`code=good&state=${s.state}`, s.cookie);
    expect(good.headers.get('location')).toBe('/developers/');
    expect(cookieValue(good, SESSION_COOKIE)).not.toBeNull();
    // the mark alone lets nothing in: the state before the dot must still be the one in the address
    s = await begin();
    expect((await end(`code=good&state=${s.state}`, `${STATE_COOKIE}=other.home`)).headers.get('location')).toBe('/?signin=failed');
    // a cookie without the mark is the landing's sign-in, as before
    s = await begin();
    expect((await end(`code=bad&state=${s.state}`, `${STATE_COOKIE}=${s.state}`)).headers.get('location')).toBe('/developers/join/?signin=failed');
    // closed sign-in: back to the window too; any other `from` is the landing, never an address from the request
    expect((await start(req('/api/dev/auth/google/start?from=home'), 'google', deps({ env: {} }))).headers.get('location')).toBe('/?signin=soon');
    expect((await start(req('/api/dev/auth/google/start?from=https://elsewhere.example'), 'google', deps({ env: {} }))).headers.get('location')).toBe('/developers/join/?signin=soon');
    // the area's own window: back to the feed, under it
    expect((await start(req('/api/dev/auth/google/start?from=area'), 'google', deps({ env: {} }))).headers.get('location')).toBe('/developers/?signin=soon');
    const began = await start(req('/api/dev/auth/github/start?next=%2Fdevelopers%2F%23i-pr-12&from=area'), 'github', d);
    const state = new URL(began.headers.get('location')!).searchParams.get('state')!;
    const res = await end(`error=access_denied&state=${state}`, `${STATE_COOKIE}=${cookieValue(began, STATE_COOKIE)}`);
    expect(res.headers.get('location')).toBe('/developers/?signin=declined');
  });
  it('says "declined" when the person turned the provider down', async () => {
    const res = await callback(req('/api/dev/auth/google/callback?error=access_denied&state=x&code=y', { cookie: `${STATE_COOKIE}=x` }), 'google', deps());
    expect(res.headers.get('location')).toBe('/developers/join/?signin=declined');
  });
  it('goes on to a page under /developers/ only: no other site, no protocol-relative address', async () => {
    expect((await signIn('github', { next: '/developers/join/' })).back.headers.get('location')).toBe('/developers/join/');
    for (const bad of ['https://evil.example/', '//evil.example', '/developers//evil.example', '/other/', '/developers/\\evil', 'javascript:alert(1)']) {
      expect(safeNext(bad), bad).toBe('/developers/');
    }
  });
  it('limits sign-in starts per address, then answers 429', async () => {
    const d = deps();
    let last: Response | null = null;
    for (let i = 0; i <= AUTH_RATE.limit; i++) last = await start(req('/api/dev/auth/google/start', { headers: { 'x-real-ip': '203.0.113.9' } }), 'google', d);
    expect(last!.status).toBe(429);
    const other = await start(req('/api/dev/auth/google/start', { headers: { 'x-real-ip': '203.0.113.10' } }), 'google', d);
    expect(other.status).toBe(302);
  });
});

describe('the session', () => {
  it('is renewed only once less than half is left, and not for an expired or unknown token', async () => {
    const { back, store } = await signIn('github');
    const token = cookieValue(back, SESSION_COOKIE)!;
    const c = `${SESSION_COOKIE}=${token}`;
    const fresh = await currentUser(req('/x', { cookie: c }), deps({ now: NOW + 3600_000 }, store));
    expect(fresh?.renewed).toBeNull();
    const old = await currentUser(req('/x', { cookie: c }), deps({ now: NOW + 20 * 24 * 3600_000 }, store));
    expect(old?.renewed).toContain(`Max-Age=${SESSION_TTL_S}`);
    // the renewal above ran to day 50; a session left alone past its 30 days is gone
    const other = await signIn('github', { store: new FakeStore() });
    const oc = `${SESSION_COOKIE}=${cookieValue(other.back, SESSION_COOKIE)!}`;
    expect(await currentUser(req('/x', { cookie: oc }), deps({ now: NOW + 31 * 24 * 3600_000 }, other.store))).toBeNull();
    expect(await currentUser(req('/x', { cookie: `${SESSION_COOKIE}=nope` }), deps({}, store))).toBeNull();
    expect(await currentUser(req('/x'), deps({}, store))).toBeNull();
  });
  it('ends at sign-out: the record is gone, the cookie is cleared, a request from another site is refused', async () => {
    const { back, store } = await signIn('github');
    const token = cookieValue(back, SESSION_COOKIE)!;
    const c = `${SESSION_COOKIE}=${token}`;
    const d = deps({}, store);
    expect((await signout(req('/api/dev/signout', { method: 'POST', cookie: c }), d)).status).toBe(403);
    expect((await signout(req('/api/dev/signout', { method: 'POST', cookie: c, origin: 'https://evil.example' }), d)).status).toBe(403);
    expect((await signout(req('/api/dev/signout', { method: 'POST', cookie: c, origin: 'null' }), d)).status).toBe(403);
    expect(await currentUser(req('/x', { cookie: c }), d)).not.toBeNull();
    const out = await signout(req('/api/dev/signout', { method: 'POST', cookie: c, origin: ORIGIN }), d);
    expect(out.status).toBe(204);
    expect(setCookies(out)[0]).toContain('Max-Age=0');
    expect(await currentUser(req('/x', { cookie: c }), d)).toBeNull();
  });
  it('is deleted with the account, and only on a confirmed POST from this site by a signed-in person', async () => {
    const { back, store } = await signIn('github');
    const c = `${SESSION_COOKIE}=${cookieValue(back, SESSION_COOKIE)!}`;
    const d = deps({}, store);
    const post = (body: string, over: { cookie?: string; origin?: string } = {}) => deleteAccount(req('/api/dev/account', { method: 'POST', body, cookie: over.cookie ?? c, origin: over.origin ?? ORIGIN }), d);
    expect((await post('{"delete":true}', { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post('{"delete":true}', { cookie: '' })).status).toBe(401);
    expect((await post('{}')).status).toBe(400);
    expect((await post('not json')).status).toBe(400);
    expect((await post('{"delete":true}')).status).toBe(204);
    expect([...store.data.keys()].filter((k) => /^dev:(user|ident|sess):/.test(k))).toEqual([]);
    expect(await currentUser(req('/x', { cookie: c }), d)).toBeNull();
  });
});

describe('deleting the account takes every sign-in of it, not only this browser\'s (privacy finding F4)', () => {
  const sessionKeys = (store: FakeStore) => [...store.data.keys()].filter((k) => k.startsWith('dev:sess:'));
  it('two browsers signed in to one account: deleting from one leaves no session record of the other', async () => {
    const first = await signIn('github');
    const second = await signIn('github', { store: first.store });
    const a = cookieValue(first.back, SESSION_COOKIE)!;
    const b = cookieValue(second.back, SESSION_COOKIE)!;
    expect(a).not.toBe(b);
    expect(sessionKeys(first.store)).toHaveLength(2);
    const d = deps({}, first.store);
    const res = await deleteAccount(req('/api/dev/account', { method: 'POST', body: '{"delete":true}', cookie: `${SESSION_COOKIE}=${a}`, origin: ORIGIN }), d);
    expect(res.status).toBe(204);
    expect(sessionKeys(first.store)).toEqual([]);
    expect([...first.store.data.keys()].filter((k) => /^dev:(user|ident|sess|usess):/.test(k))).toEqual([]);
    expect(await currentUser(req('/x', { cookie: `${SESSION_COOKIE}=${b}` }), d)).toBeNull();
  });
  it('signing out takes only that session off the account\'s list; the other browser stays signed in', async () => {
    const first = await signIn('github');
    const second = await signIn('github', { store: first.store });
    const d = deps({}, first.store);
    await signout(req('/api/dev/signout', { method: 'POST', cookie: `${SESSION_COOKIE}=${cookieValue(first.back, SESSION_COOKIE)!}`, origin: ORIGIN }), d);
    expect(sessionKeys(first.store)).toHaveLength(1);
    expect(await currentUser(req('/x', { cookie: `${SESSION_COOKIE}=${cookieValue(second.back, SESSION_COOKIE)!}` }), d)).not.toBeNull();
    const list = JSON.parse(first.store.data.get([...first.store.data.keys()].find((k) => k.startsWith('dev:usess:'))!)!) as string[];
    expect(list).toHaveLength(1);
  });
  it('an account that signs in on many browsers keeps at most ten sessions: the oldest one is ended, never left without an index', async () => {
    const first = await signIn('github');
    for (let i = 0; i < 11; i++) await signIn('github', { store: first.store });
    const list = JSON.parse(first.store.data.get([...first.store.data.keys()].find((k) => k.startsWith('dev:usess:'))!)!) as string[];
    expect(list).toHaveLength(10);
    expect(sessionKeys(first.store)).toHaveLength(10);
  });
});

describe('what a provider hands us is cleaned', () => {
  it('keeps a name as plain text of at most 60 characters, never empty', () => {
    expect(cleanName('  Ada\u0000 \n Lovelace‮ ')).toBe('Ada Lovelace');
    expect(cleanName('x'.repeat(100))).toHaveLength(60);
    expect(cleanName('')).toBe('a developer');
    expect(cleanName(null)).toBe('a developer');
    expect(cleanName(42)).toBe('a developer');
  });
  it('keeps an avatar address only from the two providers\' picture hosts over https', () => {
    expect(cleanAvatar('https://avatars.githubusercontent.com/u/1')).toBe('https://avatars.githubusercontent.com/u/1');
    for (const bad of ['http://avatars.githubusercontent.com/u/1', 'https://evil.example/a.png', 'javascript:alert(1)', 'https://avatars.githubusercontent.com.evil.example/x', 42, null]) expect(cleanAvatar(bad), String(bad)).toBeNull();
  });
  it('reads a cookie by exact name', () => {
    const r = req('/x', { cookie: 'a=1; __Host-dev_session=abc; b=2' });
    expect(readCookie(r, SESSION_COOKIE)).toBe('abc');
    expect(readCookie(r, 'dev_session')).toBeNull();
  });
  it('refuses a Google ID token made for another client, by another issuer, expired, without a subject, or answering another sign-in', async () => {
    const bad: object[] = [{ aud: 'someone-else' }, { iss: 'https://evil.example' }, { sub: '' }, { exp: Math.floor(Date.now() / 1000) - 600, iat: Math.floor(Date.now() / 1000) - 4200 }, { nonce: 'not-the-one-we-sent' }];
    for (const override of bad) {
      const prov = fakeProvider({ google: override });
      const d = deps({ fetch: prov.fetch });
      const began = await start(req('/api/dev/auth/google/start'), 'google', d);
      const to = new URL(began.headers.get('location')!);
      const state = to.searchParams.get('state')!;
      prov.nonce = to.searchParams.get('nonce');
      const back = await callback(req(`/api/dev/auth/google/callback?code=good&state=${state}`, { cookie: `${STATE_COOKIE}=${state}` }), 'google', d);
      expect(back.headers.get('location'), JSON.stringify(override)).toBe('/developers/join/?signin=failed');
      expect(cookieValue(back, SESSION_COOKIE)).toBeNull();
    }
  });
  it('sends a nonce to Google and none to GitHub', async () => {
    const g = await signIn('google');
    expect(g.to.searchParams.get('nonce')!.length).toBeGreaterThanOrEqual(20);
    expect((await signIn('github')).to.searchParams.get('nonce')).toBeNull();
  });
  it('treats a provider that answers with an error or no subject as a failed sign-in', async () => {
    const store = new FakeStore();
    const prov = fakeProvider({ github: { login: 'no-id' } });
    const d = deps({ fetch: prov.fetch }, store);
    const began = await start(req('/api/dev/auth/github/start'), 'github', d);
    const state = new URL(began.headers.get('location')!).searchParams.get('state')!;
    const back = await callback(req(`/api/dev/auth/github/callback?code=good&state=${state}`, { cookie: `${STATE_COOKIE}=${state}` }), 'github', d);
    expect(back.headers.get('location')).toBe('/developers/join/?signin=failed');
    expect([...store.data.keys()].filter((k) => k.startsWith('dev:user:'))).toEqual([]);
  });
});

describe('what the team and the blocks rely on (PR3)', () => {
  async function signInAs(provider: 'google' | 'github', profile: { google?: object; github?: object }, store: FakeStore) {
    const prov = fakeProvider(profile);
    const d = deps({ fetch: prov.fetch }, store);
    const began = await start(req(`/api/dev/auth/${provider}/start`), provider, d);
    const to = new URL(began.headers.get('location')!);
    const state = to.searchParams.get('state')!;
    prov.nonce = to.searchParams.get('nonce');
    const back = await callback(req(`/api/dev/auth/${provider}/callback?code=good&state=${state}`, { cookie: `${STATE_COOKIE}=${state}` }), provider, d);
    const users = [...store.data.entries()].filter(([k]) => k.startsWith('dev:user:')).map(([, v]) => JSON.parse(v) as UserRecord);
    return { back, users };
  }
  it('keeps the login GitHub returned, not the display name a person typed, and only for GitHub', async () => {
    const store = new FakeStore();
    const { users } = await signInAs('github', { github: { id: 7, login: 'octo', name: 'bobikobi', avatar_url: null } }, store);
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ name: 'bobikobi', login: 'octo', provider: 'github' });
    expect(isTeam(users[0]!, ['bobikobi'])).toBe(false);
    const google = await signInAs('google', { google: { name: 'bobikobi' } }, new FakeStore());
    expect(google.users[0]!.login).toBeUndefined();
    expect(isTeam(google.users[0]!, ['bobikobi'])).toBe(false);
  });
  it('makes a GitHub account of a listed login a moderator, in any case of letters, and a login that is not a login is dropped', async () => {
    const { users } = await signInAs('github', { github: { id: 8, login: 'BobiKobi', name: null } }, new FakeStore());
    expect(users[0]!.login).toBe('BobiKobi');
    expect(isTeam(users[0]!, ['bobikobi'])).toBe(true);
    const odd = await signInAs('github', { github: { id: 9, login: 'not a login!!', name: 'x' } }, new FakeStore());
    expect(odd.users[0]!.login).toBeUndefined();
  });
  it('gives a blocked identity a blocked account again, after the account was deleted', async () => {
    const store = new FakeStore();
    await store.set('dev:blockedident:github:7', '1');
    const { users } = await signInAs('github', { github: { id: 7, login: 'octo', name: 'octo' } }, store);
    expect(users[0]!.blocked).toBe(true);
    const other = await signInAs('github', { github: { id: 8, login: 'oct2', name: 'oct2' } }, store);
    expect(other.users.find((u) => u.subject === '8')!.blocked).toBeUndefined();
  });
});
