/**
 * Sign-in for the developers' area (public issue 727, stage 2; the plan accepted 29.11): Google and GitHub by the OAuth 2
 * authorization-code flow (oauth4webapi, pinned, checks the provider's answers), a session by a random token in a cookie.
 * Everything here is a function over a store and a fetch, so the tests run on fakes; the route files only pass the request in.
 *
 * What is kept: a provider, the provider's subject, a display name and an avatar address. No email: GitHub's address is
 * an unsigned answer and joining accounts by it is how accounts get taken over. One identity is one account.
 * The session is the OWASP way: 32 random bytes in an HttpOnly, Secure, SameSite=Lax, `__Host-` cookie; only the SHA-256 of
 * it is stored, so a read of the store gives no session; thirty days, renewed while it is used; sign-out deletes it.
 * A sign-in is bound to the browser that began it: a state in the address, the same state in a cookie, and for Google a
 * PKCE verifier that never leaves the server. A provider without both of its variables answers "opens soon".
 */
import { createHash, randomBytes } from 'node:crypto';
import * as oauth from 'oauth4webapi';
import { purgeClaims } from './claim-data';
import { keys as socialKeys, purgeSocial } from './social-data';
import type { DevStore } from './store';

export type Provider = 'google' | 'github';
export const PROVIDERS: readonly Provider[] = ['google', 'github'];
export const isProvider = (p: unknown): p is Provider => p === 'google' || p === 'github';

export const SESSION_COOKIE = '__Host-dev_session';
export const STATE_COOKIE = '__Host-dev_oauth';
export const SESSION_TTL_S = 30 * 24 * 3600;
/** the session's expiry is pushed out when less than half is left, so a page view is not a write */
const RENEW_BELOW_S = SESSION_TTL_S / 2;
const STATE_TTL_S = 600;
/** a sign-in start or callback: per address, per ten minutes */
export const AUTH_RATE = { limit: 30, windowS: 600 } as const;

const landing = '/developers/join/';
const home = '/developers/';
/**
 * A sign-in begun in a window goes back under it when it stops: the home page's, or the feed for one begun in the area. The
 * start's `from` is kept after a dot in the state cookie, which every way of stopping still holds; it only picks one of
 * these paths, and no address is ever taken from the request.
 */
const WINDOWS = { home: '/', area: home } as const;
type From = keyof typeof WINDOWS;
const isFrom = (v: string | null | undefined): v is From => v === 'home' || v === 'area';

export interface UserRecord {
  id: string;
  provider: Provider;
  subject: string;
  name: string;
  avatar: string | null;
  created: string;
  /** GitHub accounts only: the login GitHub itself returned at the last sign-in (never the display name, which a person types) */
  login?: string;
  /** set by the team (PR3): the account cannot like, comment or report */
  blocked?: boolean;
}

interface SessionRecord {
  uid: string;
  /** seconds since the epoch */
  exp: number;
}

export interface Deps {
  store: DevStore | null;
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
  /** milliseconds since the epoch */
  now: number;
  /** the GitHub logins of the team (`.github/dev-area.json` team_handles), lower case; the moderators. Empty when not given. */
  team?: readonly string[];
}

/**
 * Whether an account is a moderator: a GitHub sign-in whose login, as GitHub returned it at sign-in, is on the team's list. A
 * Google account never is, and neither is a GitHub account whose display name merely reads like a handle.
 * Residual risk: a login the team gives up can be taken by someone else, who would then sign in as it; the list is short and read
 * from the repository, so a handle that changes hands is removed there.
 */
export const isTeam = (user: UserRecord, team: readonly string[] | undefined): boolean =>
  user.provider === 'github' && typeof user.login === 'string' && !user.blocked && (team ?? []).includes(user.login.toLowerCase());

// ---------------------------------------------------------------- small helpers

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const b64url = (b: Buffer): string => b.toString('base64url');
export const newToken = (): string => b64url(randomBytes(32));

const noStore = { 'Cache-Control': 'private, no-store' };
export const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...noStore, ...headers } });
const redirect = (to: string, headers: [string, string][] = []): Response => {
  const h = new Headers({ Location: to, ...noStore });
  for (const [k, v] of headers) h.append(k, v);
  return new Response(null, { status: 302, headers: h });
};

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}
const cookie = (name: string, value: string, maxAge: number): string => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const cleared = (name: string): string => cookie(name, '', 0);

/** Whether a POST came from a page of this site (a browser always sends Origin on a POST; a missing or `null` one is refused). */
export function fromThisSite(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (origin === null || origin === 'null') return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/** A display name from a provider's answer: text only, no control characters, 60 characters at most, never empty. */
export function cleanName(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim() : '';
  return Array.from(text).slice(0, 60).join('') || 'a developer';
}

const AVATAR_HOSTS = ['avatars.githubusercontent.com', 'lh3.googleusercontent.com'];
/** An avatar address only from the two providers' picture hosts, over https; anything else is no avatar. */
export function cleanAvatar(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 500) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && AVATAR_HOSTS.includes(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

/** Where to go after a sign-in: a path under /developers/ only, never another site, never a protocol-relative address. */
export function safeNext(raw: string | null): string {
  if (raw && /^\/developers\/[A-Za-z0-9\-._~/?=&%#]*$/.test(raw) && !raw.includes('//')) return raw;
  return home;
}

// ---------------------------------------------------------------- the providers

interface ProviderConfig {
  id: string;
  secret: string;
  redirect: string;
}

/**
 * The provider's keys, when sign-in is open for it: both variables are set and the request is for the production address
 * (a preview's address changes with every build and is not registered with the provider) or for localhost. The callback
 * address ends in a slash: the site's `trailingSlash: 'always'` makes every route answer only that form.
 */
export function providerConfig(provider: Provider, env: Record<string, string | undefined>, origin: string): ProviderConfig | null {
  const prefix = provider === 'google' ? 'DEV_GOOGLE' : 'DEV_GITHUB';
  const id = env[`${prefix}_CLIENT_ID`];
  const secret = env[`${prefix}_CLIENT_SECRET`];
  if (!id || !secret) return null;
  const production = env['VERCEL_PROJECT_PRODUCTION_URL'] ? `https://${env['VERCEL_PROJECT_PRODUCTION_URL']}` : 'https://loomvale.vercel.app';
  const local = /^http:\/\/localhost:\d+$/.test(origin);
  if (origin !== production && !local) return null;
  return { id, secret, redirect: `${origin}/api/dev/auth/${provider}/callback/` };
}

/** What each provider calls itself and where its two doors are. Google speaks OpenID Connect, GitHub plain OAuth 2. The name is the one the provider sends back as `iss` (its published metadata has it); under any other no sign-in passes. */
const SERVERS: Record<Provider, oauth.AuthorizationServer> = {
  google: { issuer: 'https://accounts.google.com', authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth', token_endpoint: 'https://oauth2.googleapis.com/token' },
  github: { issuer: 'https://github.com/login/oauth', authorization_endpoint: 'https://github.com/login/oauth/authorize', token_endpoint: 'https://github.com/login/oauth/access_token' },
};

/** What a sign-in remembers between the start and the callback, under the state's hash. */
interface Pending {
  provider: Provider;
  verifier: string;
  nonce: string;
  next: string;
}

async function authorizeUrl(provider: Provider, c: ProviderConfig, pending: Pending, state: string): Promise<string> {
  const url = new URL(SERVERS[provider].authorization_endpoint!);
  const q = url.searchParams;
  q.set('client_id', c.id);
  q.set('redirect_uri', c.redirect);
  q.set('state', state);
  if (provider === 'google') {
    q.set('response_type', 'code');
    q.set('scope', 'openid profile');
    q.set('nonce', pending.nonce);
    q.set('code_challenge', await oauth.calculatePKCECodeChallenge(pending.verifier));
    q.set('code_challenge_method', 'S256');
    q.set('prompt', 'select_account');
  }
  // GitHub: no scope, so it gives the public profile only
  return url.toString();
}

interface Profile {
  subject: string;
  name: string;
  avatar: string | null;
  login?: string;
}

/**
 * The callback for the provider's profile. oauth4webapi (panva's, the library under openid-client) checks the answer: the
 * state in the address, the token response's shape, and for Google the ID token's issuer, audience, expiry and nonce, which
 * came straight from its token endpoint over TLS (OpenID Connect lets that be trusted without a signature). GitHub's profile
 * is one read of the public user with the new token. Throws or returns null on any failure.
 */
async function exchange(provider: Provider, c: ProviderConfig, callbackUrl: URL, pending: Pending, state: string, doFetch: typeof fetch): Promise<Profile | null> {
  const as = SERVERS[provider];
  const client: oauth.Client = { client_id: c.id };
  const params = oauth.validateAuthResponse(as, client, callbackUrl, state);
  const options = { [oauth.customFetch]: doFetch, signal: AbortSignal.timeout(8000) };
  const res = await oauth.authorizationCodeGrantRequest(as, client, oauth.ClientSecretPost(c.secret), params, c.redirect, provider === 'google' ? pending.verifier : oauth.nopkce, options);
  if (provider === 'google') {
    const result = await oauth.processAuthorizationCodeResponse(as, client, res, { expectedNonce: pending.nonce, requireIdToken: true });
    const claims = oauth.getValidatedIdTokenClaims(result);
    if (!claims || typeof claims.sub !== 'string' || !claims.sub) return null;
    return { subject: claims.sub, name: cleanName(claims['name']), avatar: cleanAvatar(claims['picture']) };
  }
  const result = await oauth.processAuthorizationCodeResponse(as, client, res, { expectedNonce: oauth.expectNoNonce });
  const me = await doFetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${result.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'loomvale-developers' },
    signal: AbortSignal.timeout(8000),
  });
  if (!me.ok) return null;
  const body = (await me.json()) as Record<string, unknown> | null;
  const idNum = body?.['id'];
  if (typeof idNum !== 'number' || !Number.isSafeInteger(idNum)) return null;
  const login = typeof body?.['login'] === 'string' && /^[A-Za-z0-9-]{1,39}$/.test(body['login']) ? body['login'] : undefined;
  return { subject: String(idNum), name: cleanName(body?.['name'] || body?.['login']), avatar: cleanAvatar(body?.['avatar_url']), ...(login ? { login } : {}) };
}

// ---------------------------------------------------------------- the store's keys

const k = {
  oauth: (state: string) => `dev:oauth:${sha256(state)}`,
  sess: (token: string) => `dev:sess:${sha256(token)}`,
  /** the session names (hashes of the tokens) of an account, a JSON list, so deleting the account can take every one */
  usess: (uid: string) => `dev:usess:${uid}`,
  sessByHash: (hash: string) => `dev:sess:${hash}`,
  user: (id: string) => `dev:user:${id}`,
  ident: (provider: Provider, subject: string) => `dev:ident:${provider}:${subject}`,
  rate: (ip: string, minute: number) => `dev:rate:auth:${sha256(ip).slice(0, 24)}:${minute}`,
};

/** Most sign-ins an account keeps at once; a new one past it ends the oldest. */
export const MAX_SESSIONS = 10;

async function sessionList(store: DevStore, uid: string): Promise<string[]> {
  const list = parse<unknown>(await store.get(k.usess(uid)));
  return Array.isArray(list) ? list.filter((h): h is string => typeof h === 'string') : [];
}

async function saveSessionList(store: DevStore, uid: string, list: string[]): Promise<void> {
  if (list.length) await store.set(k.usess(uid), JSON.stringify(list), SESSION_TTL_S);
  else await store.del(k.usess(uid));
}

/** The store key of an account's record (the team's block and the account deletion reach it). */
export const userKey = (id: string): string => k.user(id);

async function limited(store: DevStore, ip: string, now: number): Promise<boolean> {
  const n = await store.incr(k.rate(ip, Math.floor(now / 1000 / AUTH_RATE.windowS)), AUTH_RATE.windowS);
  return n > AUTH_RATE.limit;
}

const parse = <T>(text: string | null): T | null => {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
};

async function upsertUser(store: DevStore, provider: Provider, p: Profile, now: number): Promise<UserRecord> {
  const ident = k.ident(provider, p.subject);
  const existing = await store.get(ident);
  const prior = existing ? parse<UserRecord>(await store.get(k.user(existing))) : null;
  const user: UserRecord = prior
    ? { ...prior, name: p.name, avatar: p.avatar }
    : { id: b64url(randomBytes(16)), provider, subject: p.subject, name: p.name, avatar: p.avatar, created: new Date(now).toISOString() };
  if (p.login) user.login = p.login;
  // a block outlives the account: deleting it and signing in again does not lift it
  if (await store.get(socialKeys.blockedIdent(provider, p.subject))) user.blocked = true;
  await store.set(k.user(user.id), JSON.stringify(user));
  if (!prior) await store.set(ident, user.id);
  return user;
}

// ---------------------------------------------------------------- the handlers

export const clientIp = (request: Request): string => (request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0]!.trim();

/** GET /api/dev/auth/<provider>/start: set the state, send the browser to the provider. */
export async function start(request: Request, provider: Provider, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const config = providerConfig(provider, deps.env, url.origin);
  const asked = url.searchParams.get('from');
  const from = isFrom(asked) ? asked : null;
  // closed: no keys, no store, or an address the provider does not know; the landing (or the window) says sign-in opens soon
  if (!config || !deps.store) return redirect(`${from ? WINDOWS[from] : landing}?signin=soon`);
  if (await limited(deps.store, clientIp(request), deps.now)) return json(429, { error: 'rate' }, { 'Retry-After': String(AUTH_RATE.windowS) });
  const state = oauth.generateRandomState();
  const pending: Pending = { provider, verifier: oauth.generateRandomCodeVerifier(), nonce: oauth.generateRandomNonce(), next: safeNext(url.searchParams.get('next')) };
  await deps.store.set(k.oauth(state), JSON.stringify(pending), STATE_TTL_S);
  return redirect(await authorizeUrl(provider, config, pending, state), [['Set-Cookie', cookie(STATE_COOKIE, from ? `${state}.${from}` : state, STATE_TTL_S)]]);
}

/** GET /api/dev/auth/<provider>/callback: check the state twice, exchange the code, make or find the account, open a session. */
export async function callback(request: Request, provider: Provider, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const config = providerConfig(provider, deps.env, url.origin);
  const held = readCookie(request, STATE_COOKIE);
  const mark = held?.slice(held.lastIndexOf('.') + 1);
  const from = held?.includes('.') && isFrom(mark) ? mark : null;
  const back = from ? WINDOWS[from] : landing;
  if (!config || !deps.store) return redirect(`${back}?signin=soon`);
  if (await limited(deps.store, clientIp(request), deps.now)) return json(429, { error: 'rate' }, { 'Retry-After': String(AUTH_RATE.windowS) });
  const failed = (why: string): Response => redirect(`${back}?signin=${why}`, [['Set-Cookie', cleared(STATE_COOKIE)]]);
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (url.searchParams.get('error')) return failed('declined');
  if (!state || !code || state.length > 200 || code.length > 2000) return failed('failed');
  // the state in the address must be the one this browser was given, and it can be taken once
  if (held !== (from ? `${state}.${from}` : state)) return failed('failed');
  const saved = parse<Pending>(await deps.store.take(k.oauth(state)));
  if (!saved || saved.provider !== provider) return failed('failed');
  const profile = await exchange(provider, config, url, saved, state, deps.fetch).catch(() => null);
  if (!profile) return failed('failed');
  const user = await upsertUser(deps.store, provider, profile, deps.now);
  const token = newToken();
  const exp = Math.floor(deps.now / 1000) + SESSION_TTL_S;
  await deps.store.set(k.sess(token), JSON.stringify({ uid: user.id, exp } satisfies SessionRecord), SESSION_TTL_S);
  const list = [...(await sessionList(deps.store, user.id)), sha256(token)];
  const ended = list.splice(0, Math.max(0, list.length - MAX_SESSIONS));
  if (ended.length) await deps.store.del(...ended.map(k.sessByHash));
  await saveSessionList(deps.store, user.id, list);
  return redirect(safeNext(saved.next), [
    ['Set-Cookie', cookie(SESSION_COOKIE, token, SESSION_TTL_S)],
    ['Set-Cookie', cleared(STATE_COOKIE)],
  ]);
}

/** The signed-in account of a request, renewing the session while it is used; null when there is none. */
export async function currentUser(request: Request, deps: Deps): Promise<{ user: UserRecord; renewed: string | null } | null> {
  if (!deps.store) return null;
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || token.length > 100) return null;
  const sess = parse<SessionRecord>(await deps.store.get(k.sess(token)));
  const nowS = Math.floor(deps.now / 1000);
  if (!sess || sess.exp <= nowS) return null;
  const user = parse<UserRecord>(await deps.store.get(k.user(sess.uid)));
  if (!user) return null;
  let renewed: string | null = null;
  if (sess.exp - nowS < RENEW_BELOW_S) {
    await deps.store.set(k.sess(token), JSON.stringify({ uid: sess.uid, exp: nowS + SESSION_TTL_S } satisfies SessionRecord), SESSION_TTL_S);
    renewed = cookie(SESSION_COOKIE, token, SESSION_TTL_S);
  }
  return { user, renewed };
}

/** GET /api/dev/me: who is signed in. Never the identity's subject, never an email. */
export async function me(request: Request, deps: Deps): Promise<Response> {
  const open = PROVIDERS.filter((p) => providerConfig(p, deps.env, new URL(request.url).origin) && deps.store);
  const found = await currentUser(request, deps);
  const headers: Record<string, string> = found?.renewed ? { 'Set-Cookie': found.renewed } : {};
  if (!found) return json(200, { signedIn: false, open }, headers);
  const { user } = found;
  return json(200, { signedIn: true, name: user.name, avatar: user.avatar, provider: user.provider, open }, headers);
}

/** POST /api/dev/signout: delete this session. Always 204 for a request from this site, signed in or not. */
export async function signout(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method' }, { Allow: 'POST' });
  if (!fromThisSite(request)) return json(403, { error: 'origin' });
  const token = readCookie(request, SESSION_COOKIE);
  if (token && deps.store) {
    const sess = parse<SessionRecord>(await deps.store.get(k.sess(token)));
    await deps.store.del(k.sess(token));
    if (sess?.uid) await saveSessionList(deps.store, sess.uid, (await sessionList(deps.store, sess.uid)).filter((h) => h !== sha256(token)));
  }
  return new Response(null, { status: 204, headers: { 'Set-Cookie': cleared(SESSION_COOKIE), ...noStore } });
}

/**
 * POST /api/dev/account with `{"delete":true}`: remove the account, its identity record and every session of it, and what the account
 * made: its likes come off the counts and its comments are deleted (PR3). The claims of a later stage hook in here too.
 */
export async function deleteAccount(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method' }, { Allow: 'POST' });
  if (!fromThisSite(request)) return json(403, { error: 'origin' });
  const found = await currentUser(request, deps);
  if (!found || !deps.store) return json(401, { error: 'signed_out' });
  const body: unknown = parse<unknown>((await request.text()).slice(0, 200));
  if (!body || typeof body !== 'object' || (body as Record<string, unknown>)['delete'] !== true) return json(400, { error: 'confirm' });
  const token = readCookie(request, SESSION_COOKIE)!;
  const { user } = found;
  await purgeSocial(deps.store, user.id);
  await purgeClaims(deps.store, user.id);
  // every sign-in of the account, in every browser, not only the one that pressed the button
  const others = await sessionList(deps.store, user.id);
  await deps.store.del(k.sess(token), ...others.map(k.sessByHash), k.usess(user.id), k.ident(user.provider, user.subject), k.user(user.id));
  return new Response(null, { status: 204, headers: { 'Set-Cookie': cleared(SESSION_COOKIE), ...noStore } });
}
