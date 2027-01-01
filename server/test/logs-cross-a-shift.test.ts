/**
 * An account's books outlive a map that grows (`map.moved`): the rows before the shift name yesterday's tiles, so the server's adapt row holds
 * the state it made, as at the crossing of a kernel, and the proof restarts there. Real runs through the API: the rows before the shift are
 * played on the world of before, then a server of the grown world answers the next request.
 */
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import type { IncomingMessage, Server } from 'node:http';

import { KERNEL_VERSION, newState, publicState, serialize, widenSeed, type Bundle, type State } from '@game/kernel';

import { createGameApi, createPlayerRecord, listen, proveAccount, replayAccount, takeOpening, type AccountBooks } from '../src';
import { shiftedMap } from '../../kernel/test/helpers/shifted-map.js';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { torchWalk } from './support/town-torch';
import { LocalPhone, MemoryStore, PLAYER, SEED, STARTS, Wire, playOpening } from './support/phone.js';
import { outfitted, playTiles, westBankKey } from './support/tile-opening.js';

const SECRET = widenSeed(99);
const DOWN = { dx: 0, dy: 5 };

let before: Bundle;
let after: Bundle;
let server: Server | undefined;

beforeAll(() => {
  before = loadBundle();
  after = shiftedMap(before, DOWN);
});

async function close(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
  server = undefined;
}
afterEach(close);

/** A server of this world on the store, in place of the one before it. */
async function serve(world: Bundle, store: MemoryStore, clock: { now: number }): Promise<string> {
  await close();
  server = createGameApi({
    bundle: world,
    store,
    now: () => clock.now,
    resolvePlayerId: async (request: IncomingMessage) => (request.headers.authorization === 'Bearer test' ? PLAYER : undefined),
  });
  return `http://127.0.0.1:${(await listen(server, 0)).port}`;
}

const booksOf = (store: MemoryStore, seed = SEED): AccountBooks => ({ seed, log: store.actionLog, state: store.record.state, ledger: store.goldLedger });

/** The first request after a release: the server brings the stored state to its own world. */
async function visit(base: string): Promise<void> {
  expect((await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } })).status).toBe(200);
}

/** The account goes on in this world: the bush by the bridge, through the API. */
async function playOn(world: Bundle, base: string, store: MemoryStore, clock: { now: number }): Promise<void> {
  const wire = new Wire(world, base, publicState(store.record.state), clock);
  wire.version = store.record.version;
  clock.now += 60_000;
  await wire.gather('core/berry-bushes#0');
}

describe('an account with rows on both sides of a shift', () => {
  test('the replay lands on the stored state, the books prove, and the row holds neither the seed nor the name', async () => {
    const clock = { now: 1_000_000 };
    const store = new MemoryStore(before, newState(before, SEED), clock.now);
    await playOpening(new Wire(before, await serve(before, store, clock), publicState(store.record.state), clock), STARTS[0]);
    expect(proveAccount(before, booksOf(store)).problems).toEqual([]);
    const rows = store.actionLog.length;

    const base = await serve(after, store, clock);
    await visit(base);
    expect(store.actionLog).toHaveLength(rows + 1);
    await playOn(after, base, store, clock);
    expect(store.actionLog.length).toBeGreaterThan(rows + 1);

    const played = replayAccount(after, SEED, store.actionLog);
    expect(played.ok, played.ok ? '' : played.problem).toBe(true);
    if (played.ok) expect(serialize(played.replay.state)).toBe(serialize(store.record.state));
    const proof = proveAccount(after, booksOf(store));
    expect(proof.problems).toEqual([]);
    expect(proof.provedFrom).toMatchObject({ seq: store.actionLog[rows]!.seq, skipped: rows });

    const row = store.actionLog[rows]!.action as { kind: string; fromKernel: string; toKernel: string; state: State };
    expect(row).toMatchObject({ kind: 'adapt', from: before.tag, to: after.tag, fromKernel: KERNEL_VERSION, toKernel: KERNEL_VERSION });
    expect(row.state.frame).toBe(after.map.frame);
    expect(row.state).not.toHaveProperty('seed');
    expect(row.state.player.name).toBe('');
    expect(JSON.stringify(row)).not.toContain('Tess');
  });

  test('a second shift, and a release between that moves nothing, prove as well', async () => {
    const clock = { now: 1_000_000 };
    const store = new MemoryStore(before, newState(before, SEED), clock.now);
    await playOpening(new Wire(before, await serve(before, store, clock), publicState(store.record.state), clock), STARTS[0]);
    const still = { ...after, tag: `${after.tag}+later` } as Bundle;
    const third = shiftedMap(still, { dx: 2, dy: 1 });
    await visit(await serve(after, store, clock));
    await visit(await serve(still, store, clock));
    // the ground did not move, so the row keeps its two fields
    expect(store.actionLog.at(-1)!.action).toEqual({ kind: 'adapt', from: after.tag, to: still.tag });
    const base = await serve(third, store, clock);
    await visit(base);
    await playOn(third, base, store, clock);
    expect(proveAccount(third, booksOf(store)).problems).toEqual([]);
  });

  test('an account whose first row is the opening it brought from the phone', async () => {
    const world = outfitted(before);
    const grown = shiftedMap(world, DOWN);
    const phone = new LocalPhone(world, westBankKey(world).seed);
    await playTiles(phone);
    const taken = takeOpening(world, phone.upload(), SECRET, 1_000_000);
    if (!taken.kept) throw new Error(taken.problem);
    const clock = { now: 1_000_000 };
    const store = new MemoryStore(world, taken.record.state, clock.now);
    store.record = createPlayerRecord(world, taken.record.state, clock.now);
    store.actionLog = [{ seq: 1, action: taken.opening, tick: taken.tick }];
    store.goldLedger = structuredClone(taken.gold);
    const base = await serve(grown, store, clock);
    await visit(base);
    await playOn(grown, base, store, clock);
    expect(proveAccount(grown, booksOf(store, SECRET)).problems).toEqual([]);
  });
});

describe('a server rolled back to the map of before', () => {
  /** A state the grown world wrote, under this kernel, read by a server on the map of before: what every endpoint answers, and the row left behind. */
  async function rolledBack(kernel: string): Promise<{ store: MemoryStore; was: string; statuses: number[] }> {
    const clock = { now: 1_000_000 };
    const store = new MemoryStore(after, { ...newState(after, SEED), kernel }, clock.now);
    const was = JSON.stringify([store.record, store.actionLog, store.goldLedger]);
    const base = await serve(before, store, clock);
    const statuses: number[] = [];
    for (const [path, body] of [['/state', undefined], ['/session', {}], ['/action', { version: 1, action: { t: 'sort' } }], ['/moves', { version: 1, moves: [] }]] as const) {
      const headers = { authorization: 'Bearer test', 'content-type': 'application/json' };
      statuses.push((await fetch(`${base}${path}`, body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) })).status);
    }
    return { store, was, statuses };
  }

  test('a state of a later frame and a newer kernel is refused with 503 and left as it was', async () => {
    const [major, minor] = KERNEL_VERSION.split('.').map(Number) as [number, number];
    const { store, was, statuses } = await rolledBack(`${major}.${minor + 1}.0`);
    expect(store.record.state.frame).toBeGreaterThan(before.map.frame ?? 1);
    expect(statuses).toEqual([503, 503, 503, 503]);
    expect(JSON.stringify([store.record, store.actionLog, store.goldLedger])).toBe(was);
  });

  test('the kernel alone refuses it: under the same version the state is written down to the older content, its frame still the later one', async () => {
    const { store, statuses } = await rolledBack(KERNEL_VERSION);
    expect(statuses[0]).toBe(200);
    expect(store.record.state.content).toBe(before.tag);
    expect(store.record.state.frame).toBe(after.map.frame);
  });
});

test('the stored 0.75 account proves its torch walk before any upgrade checkpoint', () => {
  const seed = widenSeed(77);
  const old = torchWalk(before, seed, '0.75.0');
  expect(old.state.player.torchLit).toBe('core/torch');
  const log = old.log.map(({ a, tick }, i) => ({ seq: i + 1, action: a, tick }));
  expect(proveAccount(old.bundle, { seed, log, state: old.state, ledger: old.ledger }).problems).toEqual([]);
});
