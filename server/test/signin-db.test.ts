import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Pool } from 'pg';
import { newState, step, widenSeed, type Bundle, type Seed, type State } from '@game/kernel';

import { checkAccount, createPgAuthStore, createPgStore, createPlayerRecord, NEW_ACCOUNT_WINDOW_MS, pgAccountCounts, takeOpening, type AuthStore, type NewGame } from '../src';
import { CLOSED_ACCOUNT_GRACE_MS } from '../src/auth/store';
import { migrate } from '../src/migrate';
import { newToken, tokenHash } from '../src/auth/tokens';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { MemoryAuthStore } from './support/auth';
import { LocalPhone, STARTS, playOpening } from './support/phone.js';

/** Sign-in's tables against a real postgres (NEXT 18 e, migration 0003); skipped when none is given, as db.test.ts is. */
const DATABASE_URL = process.env.DATABASE_URL;
const NOW = Date.UTC(2026, 9, 21, 12);
const MINUTE = 60 * 1000;
/** the key the server gives each account here: a full 128 bits */
const ACCOUNT_KEY: Seed = [424242, 0x9e3779b9, 0x7f4a7c15, 0xf39cc060];

let bundle: Bundle;
let pool: Pool;
let schema: string;
let store: AuthStore;

beforeAll(async () => {
  bundle = loadBundle();
  if (!DATABASE_URL) return;
  schema = `signintest_${process.pid}_${Date.now()}`;
  const setup = new Pool({ connectionString: DATABASE_URL });
  await setup.query(`create schema ${schema}`);
  await setup.end();
  pool = new Pool({ connectionString: DATABASE_URL, options: `-c search_path=${schema}` });
  await migrate(pool);
  store = createPgAuthStore(pool);
});

afterAll(async () => {
  if (!pool) return;
  await pool.end();
  const cleanup = new Pool({ connectionString: DATABASE_URL });
  await cleanup.query(`drop schema ${schema} cascade`);
  await cleanup.end();
});

let made = 0;

/** A game as a sign-up without an opening starts it: a fresh state, before the start. */
function freshGame(): NewGame {
  return { record: createPlayerRecord(bundle, newState(bundle, 1), NOW) };
}

/** An account made the way the sign-up makes one: a ticket, then the account, its identity, its game, the ticket gone. */
async function account(name = `Player ${++made}`, game: NewGame = freshGame()): Promise<string> {
  const ticketHash = tokenHash(newToken());
  const email = `${name.toLowerCase().replace(/\s/g, '-')}@example.com`;
  const ticket = { ticketHash, provider: 'google' as const, subject: `sub-${name}`, email, createdAt: NOW, expiresAt: NOW + 30 * MINUTE };
  await store.saveTicket(ticket);
  const result = await store.createAccount({ email, name, country: 'IL' }, ticket, game);
  if (typeof result === 'string') throw new Error(result);
  return result.accountId;
}

async function count(table: string, accountId: string): Promise<number> {
  const { rows } = await pool.query<{ n: string }>(`select count(*) as n from ${table} where account_id = $1`, [accountId]);
  return Number(rows[0]!.n);
}

function started(name = 'Tess'): State {
  const result = step(bundle, newState(bundle, 17), { t: 'start', starter: 'core/forager', name }, 0);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

test('the in-memory sign-in store retains the opening books without the name at erasure', async () => {
  const memory = new MemoryAuthStore();
  const name = 'Memory Juniper';
  const email = 'memory@example.com';
  const ticket = { ticketHash: 'ticket', provider: 'google' as const, subject: 'memory', email, createdAt: NOW, expiresAt: NOW + MINUTE };
  const record = createPlayerRecord(bundle, started(name), NOW);
  const action = { t: 'start', starter: 'core/forager', name };
  const opening = { kind: 'opening', seed: 17, log: [{ a: action, tick: 0 }] };
  const result = await memory.createAccount({ name, email }, ticket, {
    record, books: { action: opening, tick: 0, gold: [{ action, tick: 0, deltaMg: 25 }] },
  });
  if (typeof result === 'string') throw new Error(result);
  const { accountId } = result;
  await memory.closeAccount(accountId, NOW);
  expect(await memory.eraseClosed(NOW + CLOSED_ACCOUNT_GRACE_MS - 1, CLOSED_ACCOUNT_GRACE_MS)).toBe(0);
  expect(memory.games.get(accountId)?.books?.action).toEqual(opening);

  const later = NOW + CLOSED_ACCOUNT_GRACE_MS;
  expect(await memory.eraseClosed(later, CLOSED_ACCOUNT_GRACE_MS)).toBe(1);
  expect(memory.games.has(accountId)).toBe(false);
  const erased = memory.erasedBooks.get(accountId);
  const unnamed = { t: 'start', starter: 'core/forager' };
  expect(erased).toEqual({
    seq: record.version, tick: 0, action: { ...opening, log: [{ a: unnamed, tick: 0 }] },
    gold: [{ action: unnamed, tick: 0, deltaMg: 25 }],
  });
  expect(await memory.eraseClosed(later, CLOSED_ACCOUNT_GRACE_MS)).toBe(0);
  expect(memory.erasedBooks.get(accountId)).toEqual(erased);
});

describe.skipIf(!DATABASE_URL)('sign-in in postgres (NEXT 18 e)', () => {
  test('an email link is spent by exactly one of two requests that race for it', async () => {
    const token = newToken();
    await store.saveEmailLink({ tokenHash: tokenHash(token), email: 'race@example.com', createdAt: NOW, expiresAt: NOW + 15 * MINUTE });
    const both = await Promise.all([store.useEmailLink(tokenHash(token), NOW), store.useEmailLink(tokenHash(token), NOW)]);
    expect(both.filter((result) => typeof result === 'object')).toHaveLength(1);
    expect(both.filter((result) => result === 'used')).toHaveLength(1);
    expect(await store.useEmailLink(tokenHash(newToken()), NOW)).toBeUndefined();
  });

  test('an OAuth state answers once', async () => {
    const stateHash = tokenHash(newToken());
    await store.saveFlow({ stateHash, provider: 'google', verifier: newToken(), nonce: newToken(), createdAt: NOW, expiresAt: NOW + 10 * MINUTE });
    expect((await store.takeFlow(stateHash))?.provider).toBe('google');
    expect(await store.takeFlow(stateHash)).toBeUndefined();
  });

  test('a token is kept only as a sha-256: the table refuses anything else', async () => {
    await expect(pool.query(
      'insert into sessions (token_hash, account_id, expires_at) values ($1, $2, now())',
      [newToken(), await account()],
    )).rejects.toThrow(/sessions_token_hash_is_sha256/);
  });

  test('the sign-up makes the account, its identity, and ends the ticket in one go; a name in any case is taken once', async () => {
    const accountId = await account('Rowan');
    expect(await store.accountForIdentity('google', 'sub-Rowan')).toBe(accountId);
    expect(await store.accountForEmail('rowan@example.com')).toBe(accountId);

    const ticket = { ticketHash: tokenHash(newToken()), provider: 'email' as const, subject: 'x@example.com', email: 'x@example.com', createdAt: NOW, expiresAt: NOW + MINUTE };
    await store.saveTicket(ticket);
    expect(await store.createAccount({ email: 'x@example.com', name: 'ROWAN', country: 'IL' }, ticket, freshGame())).toBe('name-taken');
    // the refusal rolled back whole: no account, no identity, and the ticket still stands
    expect(await store.accountForEmail('x@example.com')).toBeUndefined();
    expect(await store.loadTicket(ticket.ticketHash)).toBeDefined();
    expect(await store.createAccount({ email: 'rowan@example.com', name: 'Other', country: 'IL' }, ticket, freshGame())).toBe('email-taken');
    expect(await store.createAccount({ email: 'x@example.com', name: 'Other', country: 'IL' }, ticket, freshGame())).toEqual({ accountId: expect.any(String) });
    expect(await store.loadTicket(ticket.ticketHash)).toBeUndefined();
  });

  test('a kept opening is written with the account in one go: its state, its log row and its grants, and the books prove it', async () => {
    const phone = new LocalPhone(bundle, widenSeed(77));
    await playOpening(phone, STARTS[0]);
    const handover = takeOpening(bundle, phone.upload(), ACCOUNT_KEY, NOW);
    if (!handover.kept) throw new Error(handover.problem);
    const accountId = await account(undefined, { record: handover.record, books: { action: handover.opening, tick: handover.tick, gold: handover.gold } });

    const log = await pool.query<{ seq: string; action: unknown; tick: string }>('select seq, action, tick from action_log where account_id = $1 order by seq', [accountId]);
    const ledger = await pool.query<{ delta_mg: string; action: unknown; tick: string }>('select delta_mg, action, tick from gold_ledger where account_id = $1 order by id', [accountId]);
    const stored = (await createPgStore(pool).load(accountId))!;
    expect(log.rows.map((row) => Number(row.seq))).toEqual([1]);
    expect(ledger.rows).toHaveLength(3);
    expect(stored.state.seed).toEqual(ACCOUNT_KEY);
    expect(checkAccount(bundle, {
      seed: stored.state.seed,
      log: log.rows.map((row) => ({ seq: Number(row.seq), action: row.action, tick: Number(row.tick) })),
      state: stored.state,
      ledger: ledger.rows.map((row) => ({ deltaMg: Number(row.delta_mg), action: row.action, tick: Number(row.tick) })),
    })).toEqual([]);
  });

  test('a sign-up refused for its name leaves no game behind: no state row, no log row, no grant', async () => {
    await account('Ash');
    const ticket = { ticketHash: tokenHash(newToken()), provider: 'email' as const, subject: 'ash2@example.com', email: 'ash2@example.com', createdAt: NOW, expiresAt: NOW + MINUTE };
    await store.saveTicket(ticket);
    const before = await pool.query<{ n: string }>('select (select count(*) from player_state) + (select count(*) from action_log) + (select count(*) from gold_ledger) as n');
    const phone = new LocalPhone(bundle, widenSeed(77));
    await playOpening(phone, STARTS[0]);
    const handover = takeOpening(bundle, phone.upload(), ACCOUNT_KEY, NOW);
    if (!handover.kept) throw new Error(handover.problem);
    const game = { record: handover.record, books: { action: handover.opening, tick: handover.tick, gold: handover.gold } };
    expect(await store.createAccount({ email: 'ash2@example.com', name: 'ash', country: 'IL' }, ticket, game)).toBe('name-taken');
    const after = await pool.query<{ n: string }>('select (select count(*) from player_state) + (select count(*) from action_log) + (select count(*) from gold_ledger) as n');
    expect(after.rows[0]!.n).toBe(before.rows[0]!.n);
  });

  test('a session stands while it is neither revoked nor past its end', async () => {
    const accountId = await account();
    const live = tokenHash(newToken());
    await store.createSession(live, accountId, NOW, NOW + 30 * 24 * 60 * MINUTE);
    expect(await store.sessionAccount(live, NOW)).toBe(accountId);
    expect(await store.sessionAccount(live, NOW + 30 * 24 * 60 * MINUTE)).toBeUndefined();
    await store.revokeSession(live, NOW);
    expect(await store.sessionAccount(live, NOW)).toBeUndefined();
  });

  test('a proof of the address drops the weaker ways in and ends the sessions in one go, and only when one went', async () => {
    const accountId = await account();
    await store.addIdentity('discord', '80351110224678912', accountId);
    const before = await pool.query<{ provider: string }>('select provider from sign_in_identities where account_id = $1 order by provider', [accountId]);
    const kept = before.rows.map((row) => row.provider).filter((provider) => provider !== 'discord');
    const session = tokenHash(newToken());
    await store.createSession(session, accountId, NOW, NOW + MINUTE);
    expect(await store.dropIdentities(accountId, ['discord'], NOW)).toBe(1);
    expect(await store.sessionAccount(session, NOW)).toBeUndefined();
    expect(await store.accountForIdentity('discord', '80351110224678912')).toBeUndefined();
    const after = await pool.query<{ provider: string }>('select provider from sign_in_identities where account_id = $1 order by provider', [accountId]);
    expect(after.rows.map((row) => row.provider)).toEqual(kept);
    // a sign-in through the dropped way makes no session; one through a way that still leads in does
    expect(await store.createSession(tokenHash(newToken()), accountId, NOW, NOW + MINUTE, { provider: 'discord', subject: '80351110224678912' })).toBe(false);
    // `account()` makes its accounts through Google, as `sub-<name>`
    const { rows } = await pool.query<{ subject: string }>("select subject from sign_in_identities where account_id = $1 and provider = 'google'", [accountId]);
    expect(await store.createSession(tokenHash(newToken()), accountId, NOW, NOW + MINUTE, { provider: 'google', subject: rows[0]!.subject })).toBe(true);
    // nothing weaker left: a later proof ends no session
    const next = tokenHash(newToken());
    await store.createSession(next, accountId, NOW, NOW + MINUTE);
    expect(await store.dropIdentities(accountId, ['discord'], NOW)).toBe(0);
    expect(await store.sessionAccount(next, NOW)).toBe(accountId);
  });

  test('a closed account gets no session through its own way in, however late the close landed', async () => {
    const accountId = await account();
    const { rows } = await pool.query<{ subject: string }>("select subject from sign_in_identities where account_id = $1 and provider = 'google'", [accountId]);
    const google = { provider: 'google' as const, subject: rows[0]!.subject };
    await store.closeAccount(accountId, NOW);
    expect(await store.createSession(tokenHash(newToken()), accountId, NOW, NOW + MINUTE, google)).toBe(false);
    expect(await count('sessions', accountId)).toBe(0);
    await store.reopenAccount(accountId);
    expect(await store.createSession(tokenHash(newToken()), accountId, NOW, NOW + MINUTE, google)).toBe(true);
  });

  test('a link whose mail did not go out is gone and not counted', async () => {
    const lost = tokenHash(newToken());
    await store.saveEmailLink({ tokenHash: lost, email: 'lost@example.com', createdAt: NOW, expiresAt: NOW + MINUTE });
    expect(await store.countEmailLinks('lost@example.com', NOW)).toBe(1);
    await store.dropEmailLink(lost);
    expect(await store.countEmailLinks('lost@example.com', NOW)).toBe(0);
    expect(await store.useEmailLink(lost, NOW)).toBeUndefined();
  });

  /** An account with a played game, a session, a board place and a ledger row, ready to be closed. */
  async function played(name = `Player ${++made}`): Promise<string> {
    const record = createPlayerRecord(bundle, started(name), NOW);
    const accountId = await account(name, { record });
    await store.createSession(tokenHash(newToken()), accountId, NOW, NOW + MINUTE);
    const action = { t: 'carve', name };
    await createPgStore(pool).compareAndSet(accountId, 1, { ...record, version: 2 }, { action, tick: 0, gold: [{ deltaMg: 500, action, tick: 0 }] });
    await pool.query('insert into boards (week, board, rank, account_id, score) values ($1, $2, 1000000 + $3, $4, 10)', ['2026-10-19', 'gold', ++made, accountId]);
    return accountId;
  }

  test('closing an account hides it at once and deletes nothing: sessions and board places go, the books stay', async () => {
    const accountId = await played();
    const other = await account();
    await store.closeAccount(accountId, NOW);
    expect(await store.account(accountId)).toBeUndefined();
    expect(await store.isClosed(accountId)).toBe(true);
    expect(await count('sessions', accountId)).toBe(0);
    expect(await count('boards', accountId)).toBe(0);
    for (const table of ['sign_in_identities', 'player_state', 'action_log', 'gold_ledger']) expect(await count(table, accountId), table).toBeGreaterThan(0);
    expect(await store.account(other)).toBeDefined();
    // a book still refuses a removal
    await expect(pool.query('delete from action_log where account_id = $1', [accountId])).rejects.toThrow(/append-only/);
  });

  test('signing in within the 30 days brings the account back', async () => {
    const accountId = await played();
    await store.closeAccount(accountId, NOW);
    expect(await store.eraseClosed(NOW + CLOSED_ACCOUNT_GRACE_MS - 1, CLOSED_ACCOUNT_GRACE_MS)).toBe(0);
    expect(await store.accountForEmail((await pool.query<{ email: string }>('select email from accounts where id = $1', [accountId])).rows[0]!.email)).toBe(accountId);
    expect(await store.reopenAccount(accountId)).toBe(true);
    expect(await store.isClosed(accountId)).toBe(false);
    expect(await store.account(accountId)).toBeDefined();
    expect(await store.reopenAccount(accountId)).toBe(false);
  });

  test('after 30 days the details are erased, the ledger and the action log stay under the number, and a second run changes nothing', async () => {
    const later = NOW + CLOSED_ACCOUNT_GRACE_MS;
    await store.eraseClosed(later, CLOSED_ACCOUNT_GRACE_MS); // accounts earlier tests left closed
    const name = 'Erased Juniper';
    const accountId = await played(name);
    const kept = await played('Open Rowan');
    const waiting = await played('Closed Hazel');
    await store.closeAccount(accountId, NOW);
    await store.closeAccount(waiting, NOW + MINUTE);
    const books = async (id: string) => ({
      log: (await pool.query('select * from action_log where account_id = $1 order by seq', [id])).rows,
      gold: (await pool.query('select * from gold_ledger where account_id = $1 order by id', [id])).rows,
    });
    const named = await books(accountId);
    const openBooks = await books(kept);
    const waitingBooks = await books(waiting);
    expect(named.log).toHaveLength(1);
    expect(named.gold).toHaveLength(1);
    expect(JSON.stringify(named)).toContain(name);
    expect(JSON.stringify(openBooks)).toContain('Open Rowan');
    expect(JSON.stringify(waitingBooks)).toContain('Closed Hazel');

    expect(await store.eraseClosed(later, CLOSED_ACCOUNT_GRACE_MS)).toBe(1);
    const erased = await books(accountId);
    expect(JSON.stringify(erased)).not.toContain(name);
    expect(erased).toEqual({
      log: named.log.map((row) => ({ ...row, action: { t: 'carve' } })),
      gold: named.gold.map((row) => ({ ...row, action: { t: 'carve' } })),
    });
    expect(await books(kept)).toEqual(openBooks);
    expect(await books(waiting)).toEqual(waitingBooks);

    const row = (await pool.query<{ email: string | null; name: string | null; erased_at: Date | null }>('select email, name, erased_at from accounts where id = $1', [accountId])).rows[0]!;
    expect(row.email).toBeNull();
    expect(row.name).toBeNull();
    expect(row.erased_at).not.toBeNull();
    for (const table of ['sign_in_identities', 'sessions', 'player_state', 'boards']) expect(await count(table, accountId), table).toBe(0);
    expect(await store.isClosed(accountId)).toBe(false);
    expect(await store.reopenAccount(accountId)).toBe(false);
    // the open account is untouched
    expect(await store.account(kept)).toBeDefined();
    expect(await count('player_state', kept)).toBe(1);

    const before = await pool.query('select * from accounts order by id');
    expect(await store.eraseClosed(later, CLOSED_ACCOUNT_GRACE_MS)).toBe(0);
    expect(await books(accountId)).toEqual(erased);
    expect((await pool.query('select * from accounts order by id')).rows).toEqual(before.rows);

    // a second erased account does not collide on the empty name or email
    const second = await played();
    await store.closeAccount(second, NOW);
    expect(await store.eraseClosed(later, CLOSED_ACCOUNT_GRACE_MS)).toBe(1);
  });

  test('the sign-up keeps that the age check passed and the country, and no birth band', async () => {
    const accountId = await account();
    const row = (await pool.query<Record<string, unknown>>('select * from accounts where id = $1', [accountId])).rows[0]!;
    expect(row.age_checked).toBe(true);
    expect(row.country).toBe('IL');
    expect(Object.keys(row)).not.toContain('birth_band');
  });

  test('the sweep removes what has ended and keeps what has not', async () => {
    const ended = tokenHash(newToken());
    const open = tokenHash(newToken());
    await store.saveEmailLink({ tokenHash: ended, email: 'sweep@example.com', createdAt: NOW - 20 * MINUTE, expiresAt: NOW - 5 * MINUTE });
    await store.saveEmailLink({ tokenHash: open, email: 'sweep@example.com', createdAt: NOW, expiresAt: NOW + 15 * MINUTE });
    await store.sweep(NOW);
    expect(await store.countEmailLinks('sweep@example.com', 0)).toBe(1);
    expect(await store.useEmailLink(open, NOW)).toMatchObject({ email: 'sweep@example.com' });
  });

  test('the sweep ends the sessions past their end and the revoked ones, each by its own index (finding 10)', async () => {
    const accountId = await account();
    const [ended, revoked, live] = [tokenHash(newToken()), tokenHash(newToken()), tokenHash(newToken())];
    await store.createSession(ended, accountId, NOW - 2 * MINUTE, NOW - MINUTE);
    await store.createSession(revoked, accountId, NOW, NOW + MINUTE);
    await store.createSession(live, accountId, NOW, NOW + MINUTE);
    await store.revokeSession(revoked, NOW);
    await store.sweep(NOW);
    const left = await pool.query<{ token_hash: string }>('select token_hash from sessions where account_id = $1', [accountId]);
    expect(left.rows.map((row) => row.token_hash)).toEqual([live]);
    const indexes = await pool.query<{ indexname: string }>("select indexname from pg_indexes where tablename = 'sessions' and schemaname = current_schema()");
    expect(indexes.rows.map((row) => row.indexname)).toEqual(expect.arrayContaining(['sessions_expires', 'sessions_revoked']));
  });

  test('a name is taken in any case while a live or closed account holds it, and free once that account is erased (finding 12)', async () => {
    const accountId = await played('Juniper');
    expect(await store.nameTaken('juniper')).toBe(true);
    expect(await store.nameTaken('JUNIPER')).toBe(true);
    expect(await store.nameTaken('Juniper2')).toBe(false);
    await store.closeAccount(accountId, NOW);
    expect(await store.nameTaken('Juniper')).toBe(true);
    await store.eraseClosed(NOW + CLOSED_ACCOUNT_GRACE_MS, CLOSED_ACCOUNT_GRACE_MS);
    expect(await store.nameTaken('Juniper')).toBe(false);
  });

  test('the players counter counts the open accounts and the ones opened in the window, and nothing of a closed one', async () => {
    const counts = pgAccountCounts(pool);
    // an instant after everything earlier tests made, so their accounts count in the total and not as new
    const later = Date.UTC(2031, 0, 1);
    const before = await counts(later);
    const add = (email: string, name: string, openedAt: number, closedAt: number | null) =>
      pool.query("insert into accounts (email, name, country, created_at, closed_at) values ($1, $2, 'DE', $3, $4)", [email, name, new Date(openedAt), closedAt === null ? null : new Date(closedAt)]);
    await add('fresh@example.com', 'Fresh', later - 24 * 60 * MINUTE, null);
    await add('edge@example.com', 'Edge', later - NEW_ACCOUNT_WINDOW_MS, null);
    await add('settled@example.com', 'Settled', later - NEW_ACCOUNT_WINDOW_MS - MINUTE, null);
    await add('gone@example.com', 'Gone', later - MINUTE, later);
    expect(await counts(later)).toEqual({ accounts: before.accounts + 3, new_7d: before.new_7d + 2 });
  });
});
