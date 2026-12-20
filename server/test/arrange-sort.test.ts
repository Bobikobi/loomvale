/**
 * Moving things about in the bag over the wire (DECISIONS 2026-12-20, public #1255). The kernel has `arrange` and `sort`
 * (the Gear window sends them), and `isAction` is the gate a request passes before the kernel sees it: with no case there,
 * a signed-in player's every move in the bag was refused with a 400 and undone on the screen. The shape is strict (two spots,
 * or nothing), whether a spot lies on the bag and what stands there stays the kernel's to judge, and the request goes the way of
 * every action: one `/action` with a version, a tick the clock allows, a request body of the same size limit, and one
 * `action_log` row when it plays, which a replay plays again.
 */
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import type { IncomingMessage, Server } from 'node:http';

import { type Bundle, type LayoutEntry, type State, arrangeEntry, bagGrid, bagLayout, itemSize, newState, publicState, step } from '@game/kernel';

import { checkAccount, createGameApi, isAction, listen, takeOpening, type AccountBooks } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { LocalPhone, MemoryStore, PLAYER, SEED, STARTS, Wire, playOpening } from './support/phone.js';

let bundle: Bundle;
let server: Server | undefined;

beforeAll(() => {
  bundle = loadBundle();
});

afterEach(async () => {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
  server = undefined;
});

async function playedAccount(bodyLimit?: number): Promise<{ store: MemoryStore; wire: Wire; base: string; clock: { now: number } }> {
  const clock = { now: 1_000_000 };
  const store = new MemoryStore(bundle, newState(bundle, SEED), clock.now);
  server = createGameApi({
    bundle,
    store,
    now: () => clock.now,
    ...(bodyLimit === undefined ? {} : { bodyLimit }),
    resolvePlayerId: async (request: IncomingMessage) => (request.headers.authorization === 'Bearer test' ? PLAYER : undefined),
  });
  const address = await listen(server, 0);
  const base = `http://127.0.0.1:${address.port}`;
  const wire = new Wire(bundle, base, publicState(store.record.state), clock);
  await playOpening(wire, STARTS[2]);
  return { store, wire, base, clock };
}

function booksOf(store: MemoryStore): AccountBooks {
  return { seed: SEED, log: store.actionLog, state: store.record.state, ledger: store.goldLedger };
}

async function post(base: string, version: number, tick: number, action: unknown): Promise<Response> {
  return fetch(`${base}/action`, { method: 'POST', headers: { authorization: 'Bearer test', 'content-type': 'application/json' }, body: JSON.stringify({ version, tick, action }) });
}

/** A thing of the bag and a spot the kernel itself accepts for it, other than where it lies. */
function aLegalMove(state: State): { from: [number, number]; to: [number, number] } {
  const [cols, rows] = bagGrid(bundle, state);
  const layout = bagLayout(bundle, state).layout;
  const input = { grid: bagGrid(bundle, state), stack: bundle.params.place_stack, sizeOf: (id: string) => itemSize(bundle, id), layout };
  expect(layout.length, 'the played opening holds a thing in its bag').toBeGreaterThan(0);
  const from = layout[0]!.at;
  for (let y = rows - 1; y >= 0; y--) {
    for (let x = cols - 1; x >= 0; x--) {
      const r = arrangeEntry(input, from, [x, y]);
      if ('layout' in r && (x !== from[0] || y !== from[1])) return { from: [from[0], from[1]], to: [x, y] };
    }
  }
  throw new Error('the bag has no spot to move a thing to');
}

describe('arrange and sort are actions the wire accepts', () => {
  test('the shape: two spots, or nothing, and no field besides', () => {
    expect(isAction({ t: 'arrange', from: [0, 0], to: [2, 2] })).toBe(true);
    expect(isAction({ t: 'sort' })).toBe(true);
    const bad: unknown[] = [
      { t: 'arrange' },
      { t: 'arrange', from: [0, 0] },
      { t: 'arrange', to: [0, 0] },
      { t: 'arrange', from: [0, 0, 0], to: [1, 1] },
      { t: 'arrange', from: [0], to: [1, 1] },
      { t: 'arrange', from: [0.5, 0], to: [1, 1] },
      { t: 'arrange', from: ['0', '0'], to: [1, 1] },
      { t: 'arrange', from: [0, 0], to: [1, 1], at: [1, 1] },
      { t: 'arrange', from: [0, 0], to: [1, 1], extra: true },
      { t: 'arrange', from: { x: 0, y: 0 }, to: [1, 1] },
      { t: 'arrange', from: null, to: [1, 1] },
      { t: 'arrange', from: [Number.NaN, 0], to: [1, 1] },
      { t: 'arrange', from: [2 ** 60, 0], to: [1, 1] },
      { t: 'sort', extra: 1 },
      { t: 'sort', from: [0, 0], to: [1, 1] },
    ];
    for (const action of bad) expect(isAction(action), JSON.stringify(action)).toBe(false);
  });

  test('a move in the bag plays: one log row, the layout the kernel makes, and the log plays again', async () => {
    const { store, base } = await playedAccount();
    const before = store.actionLog.length;
    const move = aLegalMove(store.record.state);
    const version = store.record.version;
    const reply = await post(base, version, store.record.state.tick, { t: 'arrange', ...move });
    expect(reply.status).toBe(200);
    expect(store.record.version).toBe(version + 1);
    expect(store.actionLog).toHaveLength(before + 1);
    expect(store.actionLog.at(-1)!.action).toEqual({ t: 'arrange', ...move });
    const moved = store.record.state.player.layout!.find((e: LayoutEntry) => e.at[0] === move.to[0] && e.at[1] === move.to[1]);
    expect(moved, 'the thing lies where it was moved to').toBeDefined();
    expect(checkAccount(bundle, booksOf(store))).toEqual([]);
  });

  test('sort plays, and what it makes is the kernel\'s own packing', async () => {
    const { store, base } = await playedAccount();
    const move = aLegalMove(store.record.state);
    expect((await post(base, store.record.version, store.record.state.tick, { t: 'arrange', ...move })).status).toBe(200);
    const state = structuredClone(store.record.state);
    const tick = state.tick;
    const expected = step(bundle, state, { t: 'sort' }, tick);
    if (!expected.ok) throw new Error(expected.error);
    const reply = await post(base, store.record.version, tick, { t: 'sort' });
    expect(reply.status).toBe(200);
    expect(store.record.state.player.layout).toEqual(expected.state.player.layout);
    // packed: the first thing is back at the top left corner of the bag
    expect(store.record.state.player.layout![0]!.at).toEqual([0, 0]);
    expect(checkAccount(bundle, booksOf(store))).toEqual([]);
  });

  test('the kernel is the judge of a spot: an empty spot, one off the bag, a negative one and a huge one are refused, and nothing is written', async () => {
    const { store, base } = await playedAccount();
    const { from } = aLegalMove(store.record.state);
    const [cols, rows] = bagGrid(bundle, store.record.state);
    const before = { version: store.record.version, rows: store.actionLog.length };
    const refusals: unknown[] = [
      { t: 'arrange', from: [cols - 1, rows - 1], to: [0, 0] }, // nothing lies at this corner
      { t: 'arrange', from, to: [cols, rows] },
      { t: 'arrange', from, to: [-1, 0] },
      { t: 'arrange', from, to: [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER] },
      { t: 'arrange', from: [-5, -5], to: from },
    ];
    for (const action of refusals) {
      const reply = await post(base, store.record.version, store.record.state.tick, action);
      expect(reply.status, JSON.stringify(action)).toBe(409);
      expect(await reply.json()).toMatchObject({ reason: 'refused' });
    }
    expect(store.record.version).toBe(before.version);
    expect(store.actionLog).toHaveLength(before.rows);
  });

  test('a malformed one is a 400 and writes nothing', async () => {
    const { store, base } = await playedAccount();
    const { from, to } = aLegalMove(store.record.state);
    const before = { version: store.record.version, rows: store.actionLog.length };
    const malformed: unknown[] = [
      { t: 'arrange' },
      { t: 'arrange', from },
      { t: 'arrange', from: [1.5, 0], to },
      { t: 'arrange', from: [...from, 0], to },
      { t: 'arrange', from, to, at: [0, 0] },
      { t: 'arrange', from: 'a1', to: 'b2' },
      { t: 'sort', extra: 1 },
    ];
    for (const action of malformed) {
      const reply = await post(base, store.record.version, store.record.state.tick, action);
      expect(reply.status, JSON.stringify(action)).toBe(400);
    }
    expect(store.record.version).toBe(before.version);
    expect(store.actionLog).toHaveLength(before.rows);
  });

  test('an oversized request is refused as any request is: by the body limit, before it is read as an action', async () => {
    const { store, base } = await playedAccount(2048);
    const { from } = aLegalMove(store.record.state);
    const huge = await post(base, store.record.version, store.record.state.tick, { t: 'arrange', from, to: Array.from({ length: 5000 }, () => 1) });
    expect(huge.status).toBe(413);
    // and a list of spots that fits the limit but is not two numbers is a malformed one
    const long = await post(base, store.record.version, store.record.state.tick, { t: 'arrange', from, to: Array.from({ length: 100 }, () => 1) });
    expect(long.status).toBe(400);
  });

  test('it goes the way of every action: a stale version, a tick ahead of the clock and a missing sign-in are refused as they are for any', async () => {
    const { store, base } = await playedAccount();
    const move = aLegalMove(store.record.state);
    const stale = await post(base, store.record.version - 1, store.record.state.tick, { t: 'arrange', ...move });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ reason: 'stale' });
    const ahead = await post(base, store.record.version, store.record.state.tick + 10_000_000, { t: 'arrange', ...move });
    expect(ahead.status).toBe(409);
    expect(await ahead.json()).toMatchObject({ reason: 'clock-ahead' });
    const anonymous = await fetch(`${base}/action`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ version: store.record.version, tick: store.record.state.tick, action: { t: 'sort' } }) });
    expect(anonymous.status).toBe(401);
  });
});

describe('an opening that moved things about in the bag', () => {
  test('is kept: the phone\'s own arrange and sort replay under the server\'s rules, and the layout is the one they made', async () => {
    const phone = new LocalPhone(bundle, SEED);
    await playOpening(phone, STARTS[2]);
    const move = aLegalMove(phone.state);
    await phone.act({ t: 'arrange', ...move });
    await phone.act({ t: 'sort' });
    const upload = phone.upload();
    expect(upload.log.some((entry) => entry.a.t === 'arrange')).toBe(true);
    const taken = takeOpening(bundle, upload, SEED, 0);
    if (!taken.kept) throw new Error(`the opening was not kept: ${taken.problem}`);
    expect(taken.record.state.player.layout).toEqual(phone.state.player.layout);
  });
});
