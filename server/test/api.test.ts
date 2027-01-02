import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { KERNEL_VERSION, appearSlots, appears, dayOf, gaitStepMs, hpCap, jumpTargets, levelAt, makeWalkable, stepRuleFor, newState, npcTile, salePrice, serialize, step, type Action, type Bundle, type Gait, type GameEvent, type State, type Tile, weatherOn } from '@game/kernel';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, Server } from 'node:http';

import { createGameApi, createPlayerRecord, isAction, listen, replayAccount, type Books, type PlayerRecord, type PlayerStore } from '../src';
import { newerKernel, paceOf, spendWalk } from '../src/api';
import { applyStatePatch, isBurntPlaces, publicState } from '../src/patch';
import { bfsNear, bfsToTile, loadBundle, loadPixelBundle } from '../../tools/test/helpers/world.js';
import { type Open, Walker, canEnter } from '../../game/src/walking';
import { RemoteSession, fetchWire } from '../../game/src/remote';

const PLAYER = 'player-1';
let bundle: Bundle;
let server: Server | undefined;
const health = { up: true };

test('a saved player may omit burnt places or hold up to four ordered tile and tick pairs', () => {
  const place = { at: [2, 3], since: 10 };
  expect(isBurntPlaces(undefined, 20)).toBe(true);
  expect(isBurntPlaces([place, { at: [3, 4], since: 20 }], 20)).toBe(true);
  const lie = [{ x: -3, y: 0, turn: 7 }, { x: 3, y: 0, turn: 1 }];
  expect(isBurntPlaces([{ ...place, lie }], 20)).toBe(true);
  const invalidSites = [
    [{ ...place, lie: [lie[0]] }],
    [{ ...place, lie: [lie[0], { x: 8, y: 0, turn: 0 }] }],
    null,
    Array(5).fill(place),
    [{ ...place, at: [2.5, 3] }],
    [{ ...place, since: 10.5 }],
    [{ ...place, since: 21 }],
    [place, { at: [3, 4], since: 9 }],
    [{ ...place, stage: 'logs' }],
  ];
  for (const invalid of invalidSites) {
    expect(isBurntPlaces(invalid, 20)).toBe(false);
  }
});

test('the wire accepts each hunting action and keeps search takes distinct', () => {
  const at = [2, 3];
  expect(isAction({ t: 'take', prey: 0, at })).toBe(true);
  expect(isAction({ t: 'take', spot: 'core/hollow-tree', row: 0, at })).toBe(true);
  expect(isAction({ t: 'take', prey: 0, spot: 'core/hollow-tree', at })).toBe(false);
  expect(isAction({ t: 'take', prey: -1, at })).toBe(false);
  expect(isAction({ t: 'set_snare', tile: at, at })).toBe(true);
  expect(isAction({ t: 'check_snare', tile: at, at })).toBe(true);
  expect(isAction({ t: 'check_snare', tile: at, at, kind: 'core/wolf' })).toBe(false);
});

test('the wire accepts the recorded growth rule', () => {
  const gather = { t: 'gather', node: 'core/oak-trees#0', at: [2, 3] };
  expect(isAction({ ...gather, grow: true })).toBe(true);
  expect(isAction({ ...gather, grow: 3 })).toBe(false);
});

/** Every action with every field the kernel's type gives it: a field added there breaks this at typecheck, and one the wire does not know breaks the test. */
type Whole<K extends Action['t']> = Extract<Action, { t: K }> extends infer A ? (A extends unknown ? Required<A> : never) : never;
const at: [number, number] = [2, 3];
const WHOLE: { [K in Exclude<Action['t'], 'start' | 'take' | 'set_snare' | 'check_snare'>]: Whole<K> } = {
  carve: { t: 'carve', name: 'Tess' },
  gather: { t: 'gather', node: 'a', grade: 0, at, grow: true },
  dig: { t: 'dig', spot: 'a', grade: 0, at },
  search: { t: 'search', spot: 'a', at },
  sleep: { t: 'sleep', place: 'a', at },
  craft: { t: 'craft', recipe: 'a', at },
  eat: { t: 'eat', item: 'a' },
  treat: { t: 'treat', npc: 'a', at },
  feed: { t: 'feed', fire: 'a', item: 'a', at },
  kindle: { t: 'kindle', fire: at, at },
  lay: { t: 'lay', item: 'a', tile: at, at, lie: { x: -4, y: 2, turn: 7 } },
  unlay: { t: 'unlay', at },
  light: { t: 'light', at },
  buy: { t: 'buy', npc: 'a', item: 'a', qty: 1, at },
  sell: { t: 'sell', npc: 'a', item: 'a', qty: 1, at },
  restore: { t: 'restore', restore: 'a', at },
  build: { t: 'build', camp: 'a', at },
  accept: { t: 'accept', quest: 'a', at },
  turnin: { t: 'turnin', quest: 'a', at },
  visit: { t: 'visit', slot: 'a', at },
  learn: { t: 'learn', item: 'a' },
  spend: { t: 'spend', attr: 'might' },
  learn_node: { t: 'learn_node', node: 'a', at },
  equip: { t: 'equip', node: 'a', slot: 0, at },
  unequip: { t: 'unequip', slot: 0, at },
  wear: { t: 'wear', item: 'a', slot: 'hand' },
  unwear: { t: 'unwear', slot: 'hand', look: true },
  drop: { t: 'drop', item: 'a', qty: 1, at },
  arrange: { t: 'arrange', from: at, to: at },
  sort: { t: 'sort' },
  quick: { t: 'quick', place: 0, item: 'a' },
  pickup: { t: 'pickup', item: 'a', at, qty: 1 },
  takepack: { t: 'takepack', pack: 1, at },
  takepackitem: { t: 'takepackitem', pack: 1, index: 0, at },
  lift: { t: 'lift', kind: 'a', at, qty: 1 },
  setdown: { t: 'setdown', at },
  push: { t: 'push', kind: 'a', at, target: at },
  throw: { t: 'throw', at, aim: at, kind: 'a', power: 1000, prey: 0, stands: at },
  dress: { t: 'dress', carcass: 0, at },
  board: { t: 'board', passage: 'a', at },
  sail: { t: 'sail' },
  answer: { t: 'answer', choice: 0 },
  move: { t: 'move', at, gait: 'run' },
  jump: { t: 'jump', at },
};

test.each(Object.values(WHOLE))('the wire accepts a whole $t', (action) => {
  expect(isAction(action)).toBe(true);
});

test('a throw names the animal it is aimed at by its spot and a tile, and nothing else', () => {
  const thrown = { t: 'throw', at, aim: at };
  expect(isAction({ ...thrown, prey: -1 })).toBe(false);
  expect(isAction({ ...thrown, prey: 0, stands: [1] })).toBe(false);
  expect(isAction({ ...thrown, prey: 0, kills: true })).toBe(false);
});

beforeAll(() => {
  bundle = loadPixelBundle();
});

class MemoryStore implements PlayerStore {
  record: PlayerRecord;
  /** the two books, written only when the compare-and-set wins, as the postgres store does in one transaction */
  actionLog: Array<{ seq: number; books: Books }> = [];
  goldLedger: Array<{ seq: number; deltaMg: number; action: unknown; tick: number }> = [];

  constructor(state: State, acceptedAt: number) {
    this.record = createPlayerRecord(bundle, state, acceptedAt);
  }

  async load(playerId: string): Promise<PlayerRecord | undefined> {
    return playerId === PLAYER ? structuredClone(this.record) : undefined;
  }

  async compareAndSet(playerId: string, expectedVersion: number, next: PlayerRecord, books: Books): Promise<boolean> {
    if (playerId !== PLAYER || this.record.version !== expectedVersion) return false;
    this.record = structuredClone(next);
    this.actionLog.push({ seq: next.version, books: structuredClone(books) });
    for (const row of books.gold) {
      if (row.deltaMg === 0) continue;
      this.goldLedger.push({ seq: next.version, ...structuredClone(row) });
    }
    return true;
  }
}

async function api(state: State, now = 1_000_000, world: Bundle = bundle): Promise<{ store: MemoryStore; base: string; clock: { now: number } }> {
  const clock = { now };
  const store = new MemoryStore(state, now);
  server = createGameApi({
    bundle: world,
    store,
    now: () => clock.now,
    resolvePlayerId: async (request: IncomingMessage) => request.headers.authorization === 'Bearer test' ? PLAYER : undefined,
    health: async () => health.up,
  });
  const address = await listen(server, 0);
  return { store, base: `http://127.0.0.1:${address.port}`, clock };
}

async function post(base: string, path: string, body: unknown, authorization = 'Bearer test'): Promise<Response> {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { authorization, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function closeServer(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
  server = undefined;
}

afterEach(closeServer);

function started(): State {
  const result = step(bundle, newState(bundle, 17), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

/** The appear nodes the state's key makes stand now, as the kernel draws them: what a reply must list. */
function standing(state: State): string[] {
  return [...appearSlots(bundle).keys()].filter((id) => appears(bundle, state, id, state.tick)).sort();
}

/** The day's sky over the player's tile, as the server draws it (issue 581). */
function skyOf(state: State): string {
  return weatherOn(bundle, state, state.player.at[0], state.player.at[1], dayOf(bundle, state.tick));
}

function move(at: Tile, tick: number): { kind: 'move'; at: Tile; tick: number } {
  return { kind: 'move', at, tick };
}

function longMovementPath(state: State): Tile[] {
  const walkable = makeWalkable(bundle);
  const [x, y] = state.player.at;
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const target: Tile = [x + dx, y + dy];
      if (!walkable(target[0], target[1], state.player)) continue;
      const path = bfsToTile(bundle, state.player, state.player.at, target);
      if (path && path.length >= 5) return path;
    }
  }
  throw new Error('The starting area has no walkable path long enough to test movement limits.');
}

describe('Stage 2a server protocol', () => {
  test('starts the movement clock at the server-owned state tick', () => {
    const state = started();
    state.tick = 10_000;
    const record = createPlayerRecord(bundle, state, 1_000_000);
    expect(record.movementAt).toBe(state.tick);
    expect(record.movementCreditMs).toBe(2 * bundle.params.walk_step_ms);
  });

  test('requires an authenticated server-side identity and never accepts a client player id', async () => {
    const { base } = await api(started());
    const response = await post(base, '/action', {
      playerId: PLAYER,
      version: 1,
      tick: 0,
      action: { t: 'carve', name: 'Tess' },
    }, '');
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Sign in to continue.' });
  });

  test('a valid identity that also puts another player in the body acts only as the first', async () => {
    const { base, store } = await api(started());
    const response = await post(base, '/action', {
      playerId: 'player-2',
      version: 1,
      tick: 0,
      action: { t: 'carve', name: 'Tess' },
    });
    // the body is checked field by field: a player id there is refused, never read as who is acting
    expect(response.status).toBe(400);
    expect(store.record.version).toBe(1);
    expect(store.actionLog).toEqual([]);

    const resumed = await post(base, '/session', { playerId: 'player-2' });
    expect(resumed.status).toBe(400);
    const own = await post(base, '/session', {});
    expect(own.status).toBe(200);
  });

  test('the identity comes from the resolver alone: no header or body names the player', async () => {
    const { base } = await api(started());
    for (const headers of [{ 'x-player-id': PLAYER }, { 'x-player-id': 'player-2', authorization: 'Bearer other' }] as Array<Record<string, string>>) {
      const response = await fetch(`${base}/state`, { headers });
      expect(response.status).toBe(401);
    }
  });

  test('a successful action returns a versioned patch that reproduces the full state', async () => {
    const initial = newState(bundle, 17);
    const { base, store } = await api(initial);
    const response = await post(base, '/action', {
      version: 1,
      tick: 0,
      action: { t: 'start', starter: 'core/forager', name: 'Tess' },
    });
    expect(response.status, await response.clone().text()).toBe(200);
    const body = await response.json() as { events: unknown[]; patch: Parameters<typeof applyStatePatch>[1]; version: number };
    expect(body.version).toBe(2);
    expect(body.events.length).toBeGreaterThan(0);
    expect(applyStatePatch(publicState(initial), body.patch)).toEqual(publicState(store.record.state));
    expect(body.patch).not.toHaveProperty('seed');
    expect(store.record.state.player.name).toBe('Tess');
  });

  test.each([
    ['drop', (at: Tile) => ({ t: 'drop', item: 'constructor', qty: 1, at })],
    ['search', (at: Tile) => ({ t: 'search', spot: 'constructor', at })],
    ['build', (at: Tile) => ({ t: 'build', camp: 'toString', at })],
    ['restore', (at: Tile) => ({ t: 'restore', restore: '__proto__', at })],
  ])('refuses a %s that names a word every object answers to, and stores nothing', async (_, ask) => {
    const { base, store } = await api(started());
    const before = serialize(store.record.state);
    const response = await post(base, '/action', { version: 1, tick: 0, action: ask(store.record.state.player.at) });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ reason: 'refused' });
    expect(serialize(store.record.state)).toBe(before);
    expect(store.record.version).toBe(1);
  });

  test('refuses a client tick ahead of elapsed wall time without changing state', async () => {
    const { base, store } = await api(started());
    const before = serialize(store.record.state);
    const response = await post(base, '/action', {
      version: 1,
      tick: 2_001,
      action: { t: 'carve', name: 'Tess' },
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'That game time is ahead of the time elapsed.', reason: 'clock-ahead' });
    expect(serialize(store.record.state)).toBe(before);
    expect(store.record.version).toBe(1);
  });

  test('does not grant the two-second clock slack again after every accepted request', async () => {
    const { base, store, clock } = await api(started());
    const first = await post(base, '/moves', {
      version: 1,
      moves: [move(store.record.state.player.at, 2_000)],
    });
    expect(first.status, await first.clone().text()).toBe(200);

    const before = serialize(store.record.state);
    const repeatedSlack = await post(base, '/moves', {
      version: 2,
      moves: [move(store.record.state.player.at, 4_000)],
    });
    expect(repeatedSlack.status).toBe(409);
    expect(await repeatedSlack.json()).toEqual({ error: 'That game time is ahead of the time elapsed.', reason: 'clock-ahead' });
    expect(serialize(store.record.state)).toBe(before);
    expect(store.record.version).toBe(2);

    clock.now += 1_000;
    const elapsedTime = await post(base, '/moves', {
      version: 2,
      moves: [move(store.record.state.player.at, 3_000)],
    });
    expect(elapsedTime.status).toBe(200);
  });

  test('refuses a repeated action with its stale version without changing the accepted state', async () => {
    const { base, store } = await api(newState(bundle, 17));
    const body = { version: 1, tick: 0, action: { t: 'start', starter: 'core/forager', name: 'Tess' } };
    expect((await post(base, '/action', body)).status).toBe(200);
    const afterFirst = serialize(store.record.state);
    const response = await post(base, '/action', body);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'The game state changed; resume before sending another action.', reason: 'stale' });
    expect(serialize(store.record.state)).toBe(afterFirst);
    expect(store.record.version).toBe(2);
  });

  test('an optimistic version check lets only one concurrent request write', async () => {
    const { base, store } = await api(newState(bundle, 17));
    const body = { version: 1, tick: 0, action: { t: 'start', starter: 'core/forager', name: 'Tess' } };
    const responses = await Promise.all([post(base, '/action', body), post(base, '/action', body)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(store.record.version).toBe(2);
  });

  test('an accepted action writes one action_log row, at the version it made', async () => {
    const { base, store } = await api(newState(bundle, 17));
    const action = { t: 'start', starter: 'core/forager', name: 'Tess' };
    expect((await post(base, '/action', { version: 1, tick: 0, action })).status).toBe(200);
    expect(store.actionLog).toHaveLength(1);
    expect(store.actionLog[0]!.seq).toBe(2);
    expect(store.actionLog[0]!.books.action).toEqual(action);
    expect(store.actionLog[0]!.books.tick).toBe(store.record.state.tick);
    expect(store.goldLedger).toEqual([]);
  });

  test('a movement batch is one action_log row holding the batch, and a refused request writes nothing', async () => {
    const { base, store } = await api(started());
    const at = store.record.state.player.at;
    const reports = [move(at, 0), move(at, 100)];
    expect((await post(base, '/moves', { version: 1, moves: reports })).status).toBe(200);
    expect(store.actionLog).toHaveLength(1);
    expect(store.actionLog[0]!.books.action).toEqual({ kind: 'moves', moves: reports });
    // no step inside a batch pays gold today, and a step that does would book the report that paid, not the batch
    expect(store.actionLog[0]!.books.gold).toEqual([]);

    expect((await post(base, '/moves', { version: 1, moves: reports })).status).toBe(409);
    expect((await post(base, '/action', { version: 2, tick: 99_999_999, action: { t: 'carve', name: 'Tess' } })).status).toBe(409);
    expect(store.actionLog).toHaveLength(1);
  });

  test('a sale writes one gold_ledger row for the gold it paid, with its action and tick', async () => {
    const trader = Object.keys(bundle.npcs).sort().find((id) => {
      const shop = bundle.npcs[id]!.shop;
      return shop !== undefined && bundle.shops[shop]?.buys;
    })!;
    const state = started();
    state.player.attrs.might = 100;
    state.player.restored = ['core/old-bridge'];
    state.player.quests['core/first-fire'] = 'done';
    const item = Object.keys(bundle.items).sort().find((id) => {
      const probe = structuredClone(state);
      probe.player.bag[id] = 1;
      return (salePrice(bundle, probe, id, 1) ?? 0) >= 1;
    })!;
    state.player.bag[item] = 1;
    const [nx, ny] = npcTile(bundle, trader)!;
    const spot = { x: nx, y: ny, w: 1, h: 1 };
    const at = bfsNear(bundle, state.player, state.player.at, spot)!.at(-1)! as Tile;
    state.player.at = at;
    const pay = salePrice(bundle, state, item, 1)!;

    const { base, store } = await api(state);
    const action = { t: 'sell', npc: trader, item, qty: 1, at };
    const response = await post(base, '/action', { version: 1, tick: state.tick, action });
    expect(response.status, await response.clone().text()).toBe(200);
    expect(store.goldLedger).toEqual([{ seq: 2, deltaMg: pay, action, tick: store.record.state.tick }]);
    expect(store.actionLog).toHaveLength(1);
  });

  test('a lost race writes neither book', async () => {
    const { base, store } = await api(newState(bundle, 17));
    const body = { version: 1, tick: 0, action: { t: 'start', starter: 'core/forager', name: 'Tess' } };
    await Promise.all([post(base, '/action', body), post(base, '/action', body)]);
    expect(store.record.version).toBe(2);
    expect(store.actionLog).toHaveLength(1);
  });

  test('GET /health answers 200 with no identity and no store read, and 503 when the pool does not answer', async () => {
    const { base, store } = await api(started());
    const loads: string[] = [];
    const load = store.load.bind(store);
    store.load = async (id) => { loads.push(id); return load(id); };

    const up = await fetch(`${base}/health`);
    expect(up.status).toBe(200);
    expect(await up.json()).toEqual({ ok: true });
    expect(loads).toEqual([]);

    health.up = false;
    try {
      const down = await fetch(`${base}/health`);
      expect(down.status).toBe(503);
      expect(await down.json()).toEqual({ ok: false });
    } finally {
      health.up = true;
    }

    const wrong = await fetch(`${base}/health`, { method: 'POST' });
    expect(wrong.status).toBe(405);
  });

  test('refuses unknown action fields before reaching the kernel', async () => {
    const { base, store } = await api(newState(bundle, 17));
    const response = await post(base, '/action', {
      version: 1,
      tick: 0,
      action: { t: 'start', starter: 'core/forager', name: 'Tess', seed: 123 },
    });
    expect(response.status).toBe(400);
    expect(serialize(store.record.state)).toBe(serialize(newState(bundle, 17)));
  });

  test('resume returns server state, and client-supplied state is refused', async () => {
    const { base, store } = await api(started());
    const response = await post(base, '/session', {});
    expect(response.status).toBe(200);
    const resumed = await response.json() as { state: Record<string, unknown>; version: number };
    expect(resumed).toEqual({ state: publicState(store.record.state), version: 1, appears: standing(store.record.state), sky: skyOf(store.record.state) });
    expect(resumed.state).not.toHaveProperty('seed');
    const forged = await post(base, '/session', { state: newState(bundle, 1) });
    expect(forged.status).toBe(400);
  });

  test('GET state returns the canonical server-owned state', async () => {
    const state = started();
    const { base } = await api(state);
    const response = await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } });
    expect(response.status).toBe(200);
    const body = await response.json() as { state: Record<string, unknown>; version: number };
    expect(body).toEqual({ state: publicState(state), version: 1, appears: standing(state), sky: skyOf(state) });
    expect(body.state).not.toHaveProperty('seed');
  });

  test('refuses malformed and overlong movement batches without mutation', async () => {
    const { base, store } = await api(started());
    const before = serialize(store.record.state);
    const malformed = await post(base, '/moves', { version: 1, moves: [{ kind: 'move', at: [1], tick: 0 }] });
    expect(malformed.status).toBe(400);
    const oversized = await post(base, '/moves', {
      version: 1,
      moves: Array.from({ length: 257 }, () => move(store.record.state.player.at, 0)),
    });
    expect(oversized.status).toBe(400);
    expect(serialize(store.record.state)).toBe(before);
  });

  test('kindle names its fire as a tile, not as a fire id', async () => {
    const state = started();
    const { base, store } = await api(state);
    const before = serialize(store.record.state);
    const [x, y] = state.player.at;

    const tileFire = await post(base, '/action', {
      version: 1,
      tick: 0,
      action: { t: 'kindle', fire: [x + 1, y], at: [x, y] },
    });
    expect(tileFire.status, await tileFire.clone().text()).toBe(409);

    const fireId = await post(base, '/action', {
      version: 1,
      tick: 0,
      action: { t: 'kindle', fire: 'own', at: [x, y] },
    });
    expect(fireId.status).toBe(400);
    expect(await fireId.json()).toEqual({ error: 'Send one non-movement action.' });
    expect(serialize(store.record.state)).toBe(before);
  });

  test('lay accepts a log and a tile with an optional integer pose', () => {
    const lay = { t: 'lay', item: 'core/log', tile: at, at };
    expect(isAction(lay)).toBe(true);
    expect(isAction({ ...lay, lie: { x: -8, y: 7, turn: 0 } })).toBe(true);
    expect(isAction({ ...lay, lie: { x: -9, y: 0, turn: 1 } })).toBe(false);
    expect(isAction({ ...lay, lie: { x: 0, y: 0, turn: 1.5 } })).toBe(false);
    expect(isAction({ ...lay, lie: { x: 0, y: 0, turn: 1, z: 0 } })).toBe(false);
    expect(isAction({ t: 'lay', item: 'core/log', tile: 'own', at })).toBe(false);
    expect(isAction({ t: 'lay', item: 1, tile: at, at })).toBe(false);
    expect(isAction({ t: 'lay', item: 'core/log', tile: at, at, qty: 2 })).toBe(false);
    expect(isAction({ t: 'light', at, tile: at })).toBe(false);
    expect(isAction({ t: 'unlay' })).toBe(false);
  });

  test('a movement report names its kind, and an unknown kind is refused', async () => {
    const { base, store } = await api(started());
    const before = serialize(store.record.state);
    const at = store.record.state.player.at;

    const withoutKind = await post(base, '/moves', { version: 1, moves: [{ at, tick: 0 }] });
    expect(withoutKind.status).toBe(400);
    expect(await withoutKind.json()).toEqual({ error: 'Only movement reports are accepted here for now.' });

    const unknownKind = await post(base, '/moves', { version: 1, moves: [{ kind: 'encounter', at, tick: 0 }] });
    expect(unknownKind.status).toBe(400);
    expect(await unknownKind.json()).toEqual({ error: 'Only movement reports are accepted here for now.' });

    const extraField = await post(base, '/moves', { version: 1, moves: [{ kind: 'move', at, tick: 0, blows: [] }] });
    expect(extraField.status).toBe(400);
    expect(await extraField.json()).toEqual({ error: 'A movement report holds a kind, a tile, a tick and a gait, nothing else.' });

    expect(serialize(store.record.state)).toBe(before);
    expect(store.record.version).toBe(1);
  });

  test('movement credit is cumulative across reports and separate requests', async () => {
    const state = started();
    const path = longMovementPath(state);
    const { base, store } = await api(state);
    const before = serialize(store.record.state);
    const batch = await post(base, '/moves', {
      version: 1,
      moves: path.slice(1, 4).map((at) => move(at, 0)),
    });
    expect(batch.status).toBe(409);
    expect(serialize(store.record.state)).toBe(before);

    for (const [index, at] of path.slice(1, 3).entries()) {
      const response = await post(base, '/moves', {
        version: store.record.version,
        moves: [move(at, 0)],
      });
      expect(response.status, `movement report ${index + 1}`).toBe(200);
    }
    const afterTwoTiles = serialize(store.record.state);
    const thirdTile = await post(base, '/moves', {
      version: store.record.version,
      moves: [move(path[3]!, 0)],
    });
    expect(thirdTile.status).toBe(409);
    expect(serialize(store.record.state)).toBe(afterTwoTiles);
  });

  test('movement credit refills with elapsed game time', async () => {
    const state = started();
    const path = longMovementPath(state);
    const { base, store, clock } = await api(state);
    for (const at of path.slice(1, 3)) {
      const response = await post(base, '/moves', {
        version: store.record.version,
        moves: [move(at, 0)],
      });
      expect(response.status).toBe(200);
    }

    clock.now += bundle.params.walk_step_ms;
    const response = await post(base, '/moves', {
      version: store.record.version,
      moves: [move(path[3]!, bundle.params.walk_step_ms)],
    });
    expect(response.status).toBe(200);
  });
});

/** The top-left tile of a square of open ground `side` tiles wide, for the forager. */
function openSquare(state: State, side: number): Tile {
  const walkable = makeWalkable(bundle);
  const { width: w, height: h } = bundle.map;
  for (let y = 0; y + side <= h; y++) {
    for (let x = 0; x + side <= w; x++) {
      let open = true;
      for (let dy = 0; dy < side && open; dy++) for (let dx = 0; dx < side && open; dx++) open = walkable(x + dx, y + dy, state.player);
      if (open) return [x, y];
    }
  }
  throw new Error(`The map has no open square of ${side} tiles.`);
}

describe('the free walk on the server (NEXT 22 c)', () => {
  // 20 s at the walk's old 190 ms a tile; the same distance at today's pace (DECISIONS 2026-11-29, the owner's pace pick c)
  const walkMs = () => Math.round((20_000 * bundle.params.walk_step_ms) / 190);
  /**
   * A free walk at full speed on a diagonal, as the client reports it: the feet cross a corner every
   * `walk_step_ms * sqrt 2`, and the side tile goes first, at the same tick, so the reports stay four-way.
   * It bounces between two corners of an open square, `pairs` tiles each way.
   */
  function diagonalWalk(start: Tile, pairs: number, ms: number): { kind: 'move'; at: Tile; tick: number }[] {
    const stepMs = bundle.params.walk_step_ms;
    const reports: { kind: 'move'; at: Tile; tick: number }[] = [];
    let at = start;
    let sign = 1;
    for (let k = 1; ; k++) {
      const tick = Math.round(k * stepMs * Math.SQRT2);
      if (tick > ms) break;
      const side: Tile = [at[0] + sign, at[1]];
      const corner: Tile = [at[0] + sign, at[1] + sign];
      reports.push(move(side, tick), move(corner, tick));
      at = corner;
      if (k % pairs === 0) sign = -sign;
    }
    return reports;
  }

  test('a 43 s diagonal walk at full speed passes from a fresh record, and a jump of 3 tiles is still refused', async () => {
    const state = started();
    const corner = openSquare(state, 6);
    state.player.at = corner;
    const { base, store, clock } = await api(state);
    const reports = diagonalWalk(corner, 5, walkMs());
    expect(reports.length).toBeGreaterThan(140);
    clock.now += walkMs();
    for (let i = 0; i < reports.length; i += 256) {
      const response = await post(base, '/moves', { version: store.record.version, moves: reports.slice(i, i + 256) });
      expect(response.status, await response.clone().text()).toBe(200);
    }
    const last = reports[reports.length - 1]!;
    expect(store.record.state.player.at).toEqual(last.at);

    // the same frame, three tiles on: further than a walk goes in that time
    const before = serialize(store.record.state);
    const jump = await post(base, '/moves', { version: store.record.version, moves: [move([last.at[0] + 3, last.at[1]], last.tick)] });
    expect(jump.status).toBe(409);
    expect(serialize(store.record.state)).toBe(before);
  });

  test('the same walk charged by its four-way length would run dry', () => {
    // what the octile charge fixes: four-way steps cost 1.41 walk_step_ms per walk_step_ms on a diagonal
    const stepMs = bundle.params.walk_step_ms;
    const reports = diagonalWalk([0, 0], 5, walkMs());
    const fourWay = reports.length * stepMs;
    const refill = walkMs() + 2 * stepMs;
    expect(fourWay).toBeGreaterThan(refill + bundle.params.move_reach_max * stepMs);
  });
});

describe('a 409 says why in a code as well as in words', () => {
  const stale = { error: 'The game state changed; resume before sending another action.', reason: 'stale' };

  async function reasonOf(response: Response): Promise<unknown> {
    return ((await response.json()) as { reason?: unknown }).reason;
  }

  test('a version the server has left behind is stale, on both of its places', async () => {
    // the version check, before the store is asked
    const { base } = await api(newState(bundle, 17));
    const body = { version: 1, tick: 0, action: { t: 'start', starter: 'core/forager', name: 'Tess' } };
    expect((await post(base, '/action', body)).status).toBe(200);
    const repeated = await post(base, '/action', body);
    expect(repeated.status).toBe(409);
    expect(await repeated.json()).toEqual(stale);

    // the compare-and-set losing the race, the second place that throws the same words
    const { base: racingBase } = await api(newState(bundle, 17));
    const raced = await Promise.all([post(racingBase, '/action', body), post(racingBase, '/action', body)]);
    expect(raced.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await raced.find((response) => response.status === 409)!.json()).toEqual(stale);
  });

  test('a tick ahead of the clock says clock-ahead, and so does the clock slack spent twice', async () => {
    const { base } = await api(started());
    const ahead = await post(base, '/action', { version: 1, tick: 2_001, action: { t: 'carve', name: 'Tess' } });
    expect(ahead.status).toBe(409);
    expect(await reasonOf(ahead)).toBe('clock-ahead');
  });

  test('a server clock set back an hour still takes an action that needs no game time, and gives none away', async () => {
    const { base, clock } = await api(started());
    clock.now -= 3_600_000;
    expect(await reasonOf(await post(base, '/action', { version: 1, tick: 1, action: { t: 'sort' } }))).toBe('clock-ahead');
    expect((await post(base, '/action', { version: 1, tick: 0, action: { t: 'sort' } })).status).toBe(200);
  });

  test('a walk further than the credit allows says walk-credit', async () => {
    const state = started();
    const path = longMovementPath(state);
    const { base } = await api(state);
    const beyond = await post(base, '/moves', { version: 1, moves: path.slice(1, 4).map((at) => move(at, 0)) });
    expect(beyond.status).toBe(409);
    expect((await beyond.json()) as { error: string }).toEqual({
      error: 'That is further than a walk goes in that time.',
      reason: 'walk-credit',
    });
  });

  test('a step the kernel refuses says refused, and the kernel keeps its own words', async () => {
    const { base } = await api(started());
    const refused = await post(base, '/action', { version: 1, tick: 0, action: { t: 'eat', item: 'core/not-a-thing' } });
    expect(refused.status).toBe(409);
    expect(await reasonOf(refused)).toBe('refused');
  });

  test('movement report times running backwards say backwards', async () => {
    const state = started();
    const path = longMovementPath(state);
    const { base } = await api(state);
    const backwards = await post(base, '/moves', { version: 1, moves: [move(path[1]!, 1_000), move(path[2]!, 500)] });
    expect(backwards.status).toBe(409);
    expect((await backwards.json()) as { error: string }).toEqual({
      error: 'Movement report times cannot run backwards.',
      reason: 'backwards',
    });
  });
});

describe('round-foot slide reports over /moves', () => {
  const DUSK = 400_000;
  const start: Tile = [4, 4];
  const trunk = { x: 320, y: 311, r: 9 };

  function slideWorld(closed = false): Bundle {
    const world = structuredClone(bundle);
    world.instances = {};
    world.npcs = {};
    world.restores = {};
    world.map = {
      ...world.map,
      width: 9,
      height: 9,
      ground: Array<string>(9).fill('.........'),
      levels: closed ? Array<string>(9).fill('000001111') : undefined,
      slots: [],
      regions: [5, 6].map((x) => ({ id: `arrival-${x}`, x, y: 4, w: 1, h: 1 })),
      props: [5, 6].map((x) => ({
        id: `test/trap-${x}`, x, y: 4, w: 1, h: 1, solid: false,
        sprite: 'core/base-kit:props/standing_stone', hazard: { kind: 'trap', window: ['night'] },
      })),
    };
    return world;
  }

  function walkerReports(world: Bundle, state: State) {
    const walker = new Walker();
    walker.place(start);
    walker.y = trunk.y - 6;
    const session = { pos: start, tick: state.tick, state };
    const walkable = makeWalkable(world, true);
    const open: Open = (x, y, from) => canEnter(world, walkable, new Map(), session, x, y, from, true);
    const reports: { kind: 'move'; at: Tile; tick: number; gait: Gait }[] = [];
    let tick = state.tick;
    for (const gait of ['walk', 'run', 'sneak'] as const) {
      const stepMs = gaitStepMs(world, state, gait);
      // Each gait is held until its next tile report. The first leg grazes the trunk.
      const count = reports.length;
      for (let i = 0; i < 120 && reports.length === count; i++) {
        tick += 16;
        for (const at of walker.frame([1, 0], 16, stepMs, open, [trunk])) reports.push({ kind: 'move', at, tick, gait });
      }
    }
    return { walker, reports, tick };
  }

  function slideState(): State {
    const state = started();
    state.tick = DUSK;
    state.player.at = start;
    state.player.movedAt = DUSK;
    return state;
  }

  test('replays accepted slide tiles, ticks and gaits with the same arrivals and hazards', async () => {
    const world = slideWorld();
    const state = slideState();
    const { walker, reports, tick } = walkerReports(world, state);
    expect(walker.y).toBeLessThan(trunk.y - 6);
    expect(reports.map(({ at, gait }) => [at, gait])).toEqual([[[5, 4], 'walk'], [[6, 4], 'run'], [[7, 4], 'sneak']]);

    let local = state;
    const expected: GameEvent[] = [];
    for (const report of reports) {
      const result = step(world, local, { t: 'move', at: report.at, gait: report.gait }, report.tick);
      if (!result.ok) throw new Error(result.error);
      expected.push(...result.events);
      local = result.state;
    }
    expect(expected.filter(({ e }) => e === 'hurt' || e === 'place')).toMatchObject([
      { e: 'hurt', id: 'test/trap-5' }, { e: 'place', id: `${world.map.id}/arrival-5` },
      { e: 'hurt', id: 'test/trap-6' }, { e: 'place', id: `${world.map.id}/arrival-6` },
    ]);

    const { base, store, clock } = await api(state, 1_000_000, world);
    clock.now += tick - state.tick;
    const response = await post(base, '/moves', { version: 1, moves: reports });
    expect(response.status, await response.clone().text()).toBe(200);
    const reply = await response.json() as { events: GameEvent[]; patch: Parameters<typeof applyStatePatch>[1]; version: number };
    expect(reply.events).toEqual(expected);
    expect(reply.version).toBe(2);
    expect(applyStatePatch(publicState(state), reply.patch).player.at).toEqual(walker.tile());
    expect(serialize(store.record.state)).toBe(serialize(local));
    expect(store.actionLog[0]?.books.action).toEqual({ kind: 'moves', moves: reports });
  });

  test.each([{ closed: true, reason: 'refused' }, { closed: false, reason: 'walk-credit' }])('the control still returns $reason', async ({ closed, reason }) => {
    const state = slideState();
    const { reports } = walkerReports(slideWorld(), state);
    const world = slideWorld(closed);
    if (closed) expect(walkerReports(world, state).reports).toEqual([]);
    const { base, store, clock } = await api(state, 1_000_000, world);
    const report = reports[0]!;
    if (!closed) {
      const pace = gaitStepMs(world, state, report.gait);
      store.record.movementCreditMs = pace - (report.tick - state.tick) - 1;
      expect(store.record.movementCreditMs).toBeGreaterThanOrEqual(0);
    }
    clock.now += report.tick - state.tick;
    const response = await post(base, '/moves', { version: 1, moves: [report] });
    expect(response.status, await response.clone().text()).toBe(409);
    expect(await response.json()).toMatchObject({ reason });
    expect(store.record.state.player.at).toEqual(start);
    expect(store.actionLog).toEqual([]);
  });
});

describe('the move carries its gait to the server (DECISIONS 2026-10-29, the gaits)', () => {
  // the night round of kernel/test/stealth.test.ts: at dusk the wolf stands on [8, 22] and looks east
  const DUSK = 400_000;
  const ROUND: Tile[] = [[8, 22], [9, 22], [9, 23], [8, 23]];

  function wolfWorld(): Bundle {
    const b = structuredClone(bundle);
    b.map.props = [
      ...b.map.props.filter((p) => !p.hazard && p.cover !== true),
      {
        id: 'test/wolf',
        sprite: 'core/base-kit:props/standing_stone',
        x: 8,
        y: 22,
        w: 1,
        h: 1,
        solid: false,
        hazard: { kind: 'predator', window: ['night'], reach: 3, round: ROUND, pace_ms: 600, eyes: 5 },
      },
    ];
    return b;
  }

  function moveAt(at: Tile, tick: number, gait?: Gait): { kind: 'move'; at: Tile; tick: number; gait?: Gait } {
    return gait === undefined ? { kind: 'move', at, tick } : { kind: 'move', at, tick, gait };
  }

  /**
   * A fresh account in the wolf's world, played over the wire from its first request: the start, a day walk
   * from the spawn to [12, 22] (four tiles in front of the wolf's den, where a walk is heard and a sneak is
   * not), and at dusk one batch of `gait` steps that stays four tiles off the wolf. Every row is the server's own.
   */
  async function nightBatch(gait: Gait): Promise<{ world: Bundle; seed: State['seed']; store: MemoryStore }> {
    const world = wolfWorld();
    const fresh = newState(world, 17);
    const { base, store, clock } = await api(fresh, 1_000_000, world);
    const start = await post(base, '/action', { version: 1, tick: 0, action: { t: 'start', starter: 'core/forager', name: 'Tess' } });
    expect(start.status, await start.clone().text()).toBe(200);

    const path = bfsToTile(world, store.record.state.player, store.record.state.player.at, [12, 22]);
    expect(path, 'the day walk from the spawn to the wolf').toBeTruthy();
    const stepMs = world.params.walk_step_ms;
    const day = path!.slice(1).map((at, i) => moveAt(at, 1_000 + i * stepMs));
    clock.now += 1_000 + day.length * stepMs;
    const walked = await post(base, '/moves', { version: store.record.version, moves: day });
    expect(walked.status, await walked.clone().text()).toBe(200);
    expect(store.record.state.player.chase).toBeNull();

    clock.now += DUSK;
    const night = [moveAt([12, 23], DUSK + 100, gait), moveAt([12, 22], DUSK + 100, gait), moveAt([12, 23], DUSK + 100, gait)];
    const response = await post(base, '/moves', { version: store.record.version, moves: night });
    expect(response.status, await response.clone().text()).toBe(200);
    // the book holds the reports as they came, gait and all, so the replay hears the same steps
    expect(store.actionLog.at(-1)!.books.action).toEqual({ kind: 'moves', moves: night });
    return { world, seed: fresh.seed, store };
  }

  function logOf(store: MemoryStore): { seq: number; action: unknown; tick: number }[] {
    return store.actionLog.map(({ seq, books }) => ({ seq, action: books.action, tick: books.tick }));
  }

  test('a sneak batch four tiles off the wolf is not seen, the same batch run is (stealth.test.ts on the wire)', async () => {
    const sneak = await nightBatch('sneak');
    expect(sneak.store.record.state.player.chase).toBeNull();
    await closeServer();
    const run = await nightBatch('run');
    expect(run.store.record.state.player.chase).toEqual({ hazard: 'test/wolf', since: DUSK + 100, bites: 0 });
  });

  test('the replay of a log with gaits lands on the stored state, and the same log without them does not', async () => {
    const { world, seed, store } = await nightBatch('sneak');
    const replay = replayAccount(world, seed, logOf(store));
    expect(replay.ok, replay.ok ? '' : replay.problem).toBe(true);
    if (!replay.ok) return;
    expect(serialize(replay.replay.state)).toBe(serialize(store.record.state));

    // what the server did before the fix: every step a walk, and the wolf hears the walk at four tiles
    const walked = logOf(store).map((row) => {
      const action = row.action as { kind?: string; moves?: { gait?: Gait }[] };
      if (action.kind !== 'moves') return row;
      return { ...row, action: { ...action, moves: action.moves!.map(({ gait: _gait, ...report }) => report) } };
    });
    const asWalks = replayAccount(world, seed, walked);
    expect(asWalks.ok).toBe(true);
    if (!asWalks.ok) return;
    expect(asWalks.replay.state.player.chase).not.toBeNull();
  });

  test('an unknown gait is refused before the kernel, and a known one is an action', async () => {
    const { base, store } = await api(started());
    const before = serialize(store.record.state);
    const at = store.record.state.player.at;
    const crawl = await post(base, '/moves', { version: 1, moves: [{ kind: 'move', at, tick: 0, gait: 'crawl' }] });
    expect(crawl.status).toBe(400);
    expect(await crawl.json()).toEqual({ error: 'A movement report needs a valid gait.' });
    expect(serialize(store.record.state)).toBe(before);
    expect(store.record.version).toBe(1);
    expect(store.actionLog).toEqual([]);

    // The wire reads all four gaits and old moves without a gait.
    expect(isAction({ t: 'move', at, gait: 'sneak' })).toBe(true);
    expect(isAction({ t: 'move', at, gait: 'run' })).toBe(true);
    expect(isAction({ t: 'move', at, gait: 'walk' })).toBe(true);
    expect(isAction({ t: 'move', at, gait: 'slow_walk' })).toBe(true);
    expect(isAction({ t: 'move', at })).toBe(true);
    expect(isAction({ t: 'move', at, gait: 'crawl' })).toBe(false);
    expect(isAction({ t: 'move', at, gait: 1 })).toBe(false);

    // the crossing's three acts: the board names its passage and tile, the sail holds nothing, a riddle's answer is a whole number
    expect(isAction({ t: 'board', passage: 'core/bay-crossing', at })).toBe(true);
    expect(isAction({ t: 'board', passage: 'core/bay-crossing' })).toBe(false);
    expect(isAction({ t: 'sail' })).toBe(true);
    expect(isAction({ t: 'sail', segments: 3 })).toBe(false);
    expect(isAction({ t: 'answer' })).toBe(true);
    expect(isAction({ t: 'answer', choice: 1 })).toBe(true);
    expect(isAction({ t: 'answer', choice: 'left' })).toBe(false);
  });

  test('the credit pays a tile at the gait\'s pace: a run buys twice the tiles of a walk, a sneak half', async () => {
    const state = started();
    const path = longMovementPath(state);
    const creditMs = 2 * bundle.params.walk_step_ms;
    // a fresh record holds two tiles of credit at the content's walk: at the forager's light pace that buys four run tiles and one sneak tile
    expect(Math.floor(creditMs / gaitStepMs(bundle, state, 'run'))).toBe(4);
    expect(Math.floor(creditMs / gaitStepMs(bundle, state, 'sneak'))).toBe(1);

    const ran = await api(state);
    const run = await post(ran.base, '/moves', { version: 1, moves: path.slice(1, 5).map((at) => moveAt(at, 0, 'run')) });
    expect(run.status, await run.clone().text()).toBe(200);
    const spent = await post(ran.base, '/moves', { version: 2, moves: [moveAt(path[3]!, 0, 'run')] });
    expect(spent.status).toBe(409);
    expect(((await spent.json()) as { reason: string }).reason).toBe('walk-credit');
    await closeServer();

    // a sneak cannot be claimed at a walk's speed: the second tile in the same instant is past the credit
    const crept = await api(state);
    const first = await post(crept.base, '/moves', { version: 1, moves: [moveAt(path[1]!, 0, 'sneak')] });
    expect(first.status, await first.clone().text()).toBe(200);
    const second = await post(crept.base, '/moves', { version: 2, moves: [moveAt(path[2]!, 0, 'sneak')] });
    expect(second.status).toBe(409);
    expect(((await second.json()) as { reason: string }).reason).toBe('walk-credit');
  });
});

describe('a state stored under older content (a new image of the server)', () => {
  function olderWorld(): State {
    const state = started();
    state.content = 'an-older-world';
    // an item the older content had and today's does not
    state.player.bag['core/no-longer-made'] = 3;
    return state;
  }

  function neighbour(state: State): Tile {
    const walkable = makeWalkable(bundle);
    const [x, y] = state.player.at;
    const found = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dx, dy]): Tile => [x + dx, y + dy]).find(([tx, ty]) => walkable(tx, ty, state.player));
    if (!found) throw new Error('The start tile has no walkable neighbour.');
    return found;
  }

  test('a pre-ash save plays through its fire ending and replays the saved burnt place', async () => {
    const old = started();
    const at = neighbour(old);
    const since = old.tick + 1_000;
    old.kernel = '0.74.0';
    old.player.own = { at, lit: old.tick, until: since, log: 1_000 };
    const { base, store, clock } = await api(old);
    const read = await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } });
    expect(read.status).toBe(200);
    const opened = (await read.json()) as { state: State; version: number };
    expect(opened.version).toBe(2);
    expect(opened.state.player.burnt).toBeUndefined();
    clock.now += 10_000;
    const walked = await post(base, '/moves', { version: opened.version, moves: [move(at, since + bundle.params.walk_step_ms)] });
    expect(walked.status, await walked.clone().text()).toBe(200);
    expect(store.record.state.player.burnt).toEqual([{ at, since }]);
    const log = store.actionLog.map(({ seq, books: { action, tick } }) => ({ seq, action, tick }));
    const replay = replayAccount(bundle, old.seed, log);
    if (!replay.ok) throw new Error(replay.problem);
    expect(replay.replay.state.player.burnt).toEqual([{ at, since }]);
  });

  test('is adapted on its first read, logged once as its own version, and plays on', async () => {
    const { base, store, clock } = await api(olderWorld());
    const read = await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } });
    expect(read.status).toBe(200);
    const body = (await read.json()) as { state: State; version: number };
    expect(body.version).toBe(2);
    expect(body.state.content).toBe(bundle.tag);
    expect(body.state.player.bag['core/no-longer-made']).toBeUndefined();
    expect(store.actionLog).toEqual([{ seq: 2, books: { action: { kind: 'adapt', from: 'an-older-world', to: bundle.tag }, tick: store.record.state.tick, gold: [] } }]);
    // a second read finds today's content and writes nothing
    expect((await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } })).status).toBe(200);
    expect(store.actionLog).toHaveLength(1);

    clock.now += 10_000;
    const tick = store.record.state.tick + bundle.params.walk_step_ms;
    const walked = await post(base, '/moves', { version: 2, moves: [move(neighbour(store.record.state), tick)] });
    expect(walked.status).toBe(200);
    expect(store.record.version).toBe(3);
  });

  // a real save the server wrote on kernel 0.52.0 (the bag in old cells, 4 x 3); a live account on v0.1.21 reads as kernel 0.51.0
  test.each(['0.52.0', '0.51.0'])('a save from kernel %s has its bag layout doubled on the first read, once only (small cells, 2026-12-19)', async (kernel) => {
    const real = JSON.parse(readFileSync(new URL('../../kernel/test/fixtures/save-kernel-0.52.0-explorer.json', import.meta.url), 'utf8')) as State;
    const oldLayout = structuredClone(real.player.layout)!;
    expect(oldLayout.length).toBeGreaterThan(3);
    real.kernel = kernel;
    real.content = 'an-older-world';
    const { base, store } = await api(real);
    const first = (await (await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } })).json()) as { state: State };
    expect(first.state.kernel).toBe(KERNEL_VERSION);
    expect(first.state.player.layout).toEqual(oldLayout.map((e) => ({ ...e, at: [e.at[0] * 2, e.at[1] * 2] })));
    expect(store.actionLog).toHaveLength(1);
    // the row is the crossing the proof restarts from: both kernels and the state the server held then, without the secret seed
    const row = store.actionLog[0]!.books.action as { kind: string; fromKernel: string; toKernel: string; state: State };
    expect(row).toMatchObject({ kind: 'adapt', fromKernel: kernel, toKernel: KERNEL_VERSION });
    expect(row.state).not.toHaveProperty('seed');
    expect(row.state.player.layout).toEqual(first.state.player.layout);
    // the second read finds today's content and kernel: nothing is doubled again
    const second = (await (await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } })).json()) as { state: State };
    expect(second.state.player.layout).toEqual(first.state.player.layout);
    expect(store.actionLog).toHaveLength(1);
  });

  test('a request that names the version before the adapt is told to read the state again', async () => {
    const { base, store, clock } = await api(olderWorld());
    clock.now += 10_000;
    const tick = store.record.state.tick + bundle.params.walk_step_ms;
    const stale = await post(base, '/moves', { version: 1, moves: [move(neighbour(store.record.state), tick)] });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ reason: 'stale' });
    // the adapt was written, once, and the walk was not
    expect(store.record.version).toBe(2);
    expect(store.actionLog.map((entry) => entry.books.action)).toEqual([{ kind: 'adapt', from: 'an-older-world', to: bundle.tag }]);
  });

  test('a state a newer kernel wrote is left for the newer image: a rolled-back server never adapts it down', async () => {
    const newer = olderWorld();
    newer.kernel = '99.0.0';
    const { base, store } = await api(newer);
    const before = serialize(store.record.state);
    const read = await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } });
    expect(read.status).toBe(503);
    expect(serialize(store.record.state)).toBe(before);
    expect(store.actionLog).toHaveLength(0);
  });

  test('newerKernel compares major, minor and patch as numbers, and reads nothing it cannot parse as newer', () => {
    expect(newerKernel('0.22.1', '0.22.0')).toBe(true);
    expect(newerKernel('0.23.0', '0.22.9')).toBe(true);
    expect(newerKernel('0.10.0', '0.9.0')).toBe(true);
    expect(newerKernel('0.22.0', '0.22.0')).toBe(false);
    expect(newerKernel('0.20.0', '0.22.0')).toBe(false);
    expect(newerKernel(undefined, '0.22.0')).toBe(false);
    expect(newerKernel('next', '0.22.0')).toBe(false);
  });

  test('a character whose race left the content is refused, and its row is left as it was', async () => {
    const gone = olderWorld();
    gone.player.race = 'core/a-race-that-left';
    const { base, store } = await api(gone);
    const before = serialize(store.record.state);
    const read = await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } });
    expect(read.status).toBe(409);
    expect(await read.json()).toEqual({ error: 'The race of this character is no longer in the game.', reason: 'refused' });
    expect(serialize(store.record.state)).toBe(before);
    expect(store.actionLog).toHaveLength(0);
  });
});

describe('the players counter (GET /stats)', () => {
  async function counted(counts: (now: number) => Promise<{ accounts: number; new_7d: number }>, clock = { now: 1_000_000 }) {
    const store = new MemoryStore(started(), clock.now);
    const loads: string[] = [];
    const load = store.load.bind(store);
    store.load = async (id) => { loads.push(id); return load(id); };
    server = createGameApi({ bundle, store, now: () => clock.now, resolvePlayerId: async () => undefined, accountCounts: counts });
    const address = await listen(server, 0);
    return { base: `http://127.0.0.1:${address.port}`, loads };
  }

  test('answers the two counts to anyone, with no identity and no player row read, and lets a cache keep them a minute', async () => {
    const { base, loads } = await counted(async () => ({ accounts: 12, new_7d: 3 }));
    const response = await fetch(`${base}/stats`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await response.json()).toEqual({ accounts: 12, new_7d: 3 });
    expect(loads).toEqual([]);
    expect((await fetch(`${base}/stats`, { method: 'POST' })).status).toBe(405);
    expect((await fetch(`${base}/stats?who=all`)).status).toBe(400);
  });

  test('reads the store once a minute however often it is asked, and asks again after a failed read', async () => {
    const clock = { now: 1_000_000 };
    let reads = 0;
    let failing = false;
    const { base } = await counted(async () => {
      reads++;
      if (failing) throw new Error('the database is away');
      return { accounts: reads, new_7d: 0 };
    }, clock);
    await Promise.all(Array.from({ length: 5 }, () => fetch(`${base}/stats`)));
    expect(reads).toBe(1);
    clock.now += 59_999;
    expect(await (await fetch(`${base}/stats`)).json()).toEqual({ accounts: 1, new_7d: 0 });
    clock.now += 1;
    failing = true;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const down = await fetch(`${base}/stats`).finally(() => quiet.mockRestore());
    expect(down.status).toBe(503);
    expect(down.headers.get('cache-control')).toBe('no-store');
    failing = false;
    expect(await (await fetch(`${base}/stats`)).json()).toEqual({ accounts: 3, new_7d: 0 });
    expect(reads).toBe(3);
  });

  test('is not found where players are not accounts (the header mode passes no counter)', async () => {
    const { base } = await api(started());
    expect((await fetch(`${base}/stats`)).status).toBe(404);
  });
});

test('a path that reads as no address is not found, not a server error', async () => {
  const { base } = await api(started());
  expect((await fetch(`${base}//`)).status).toBe(404);
});

describe('the jump on the wire (DECISIONS 2026-11-22, the jump and the fall)', () => {
  /** A pair of real valley tiles a walk cannot cross and a jump can: `drop` levels fallen (negative: climbed). */
  function pair(drop: number): { from: Tile; to: Tile } {
    const walkable = makeWalkable(bundle);
    const view = { restored: [] as string[], camp: [] as string[] };
    const open = stepRuleFor(bundle);
    for (let y = 0; y < bundle.map.height; y++) {
      for (let x = 0; x < bundle.map.width; x++) {
        if (!walkable(x, y, view)) continue;
        for (const t of jumpTargets(bundle, [x, y])) {
          if (t.across || t.drop !== drop || !walkable(t.to[0], t.to[1], view) || open(x, y, t.to[0], t.to[1])) continue;
          return { from: [x, y], to: t.to };
        }
      }
    }
    throw new Error(`The valley has no pair of tiles for a jump of ${drop} levels.`);
  }

  function jumper(at: Tile): State {
    const s = started();
    return { ...s, player: { ...s.player, at, movedAt: 0 } };
  }

  test('a jump is an action: it climbs a face a walk cannot, and is booked as sent', async () => {
    const { from, to } = pair(-1);
    expect(levelAt(bundle.map, to[0], to[1])).toBe(levelAt(bundle.map, from[0], from[1]) + 1);
    const state = jumper(from);
    const { base, store, clock } = await api(state);
    clock.now += 70_000;
    const walked = await post(base, '/moves', { version: 1, moves: [move(to, 70_000)] });
    expect(walked.status, 'a walk cannot cross the face').toBe(409);
    // half a minute after waking: a jump is hers from the first second
    const r = await post(base, '/action', { version: 1, tick: 30_000, action: { t: 'jump', at: to } });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(store.record.state.player.at).toEqual(to);
    expect(store.record.state.player.breath).toBeDefined();
    expect(store.actionLog.at(-1)!.books.action).toEqual({ t: 'jump', at: to });
  });

  test('the wire knows the jump and no more than its tile', () => {
    expect(isAction({ t: 'jump', at: [3, 4] })).toBe(true);
    expect(isAction({ t: 'jump' })).toBe(false);
    expect(isAction({ t: 'jump', at: [3, 4], gait: 'run' })).toBe(false);
    expect(isAction({ t: 'jump', at: [3.5, 4] })).toBe(false);
  });

  test('a jump on the run is paid as a run: two tiles ahead with less credit than a walk of two tiles costs', () => {
    const walkable = makeWalkable(bundle);
    const view = { restored: [] as string[], camp: [] as string[] };
    const free = (x: number, y: number) => [0, 1, 2].every((dy) => [0, 1, 2].every((dx) => walkable(x + dx, y + dy, view) && levelAt(bundle.map, x + dx, y + dy) === levelAt(bundle.map, x, y)));
    const from = Array.from({ length: bundle.map.height * bundle.map.width }, (_, i): Tile => [i % bundle.map.width, Math.floor(i / bundle.map.width)]).find(([x, y]) => free(x, y))!;
    const to: Tile = [from[0] + 2, from[1]];
    const state = jumper(from);
    // she has run just before: what is left covers the way at a run and not at a walk
    const left = Math.floor(1.5 * gaitStepMs(bundle, state, 'walk'));
    const pays = (gait: Gait | undefined) => spendWalk(bundle, state, from, to, 0, 0, left, null, gait, true);
    expect(paceOf({ t: 'jump', at: to })).toBe('run');
    expect(pays(paceOf({ t: 'jump', at: to }))).toBeDefined();
    // at the walk's price, as before, the server would refuse her a jump she made at her own speed
    expect(pays('walk')).toBeUndefined();
    // on the slant, over water or up a face there is no walk of the reach to charge: the jump still pays its length, and with nothing left it is refused
    const slant: Tile = [from[0] + 2, from[1] + 2];
    expect(spendWalk(bundle, state, from, slant, 0, 0, 0, null, 'run', true)).toBeUndefined();
    const run = gaitStepMs(bundle, state, 'run');
    expect(spendWalk(bundle, state, from, slant, 0, 0, 3 * run, null, 'run', true)?.creditMs).toBe(3 * run - Math.floor(2.828 * run));
    expect(paceOf({ t: 'move', at: to, gait: 'sneak' })).toBe('sneak');
    expect(paceOf({ t: 'pickup', at: to } as Action)).toBeUndefined();
  });

  test('a fall of two levels takes a fifth of the health over the wire', async () => {
    // the valley's faces are one level high: make one of them two, in a copy of the world
    const { from: low, to: high } = pair(-1);
    const world = structuredClone(bundle);
    const levels = world.map.levels!.map((r) => r.split(''));
    levels[low[1]]![low[0]] = '0';
    levels[high[1]]![high[0]] = '2';
    world.map.levels = levels.map((r) => r.join(''));
    const state = jumper(high);
    const { base, store, clock } = await api(state, 1_000_000, world);
    clock.now += 70_000;
    const r = await post(base, '/action', { version: 1, tick: 70_000, action: { t: 'jump', at: low } });
    expect(r.status, await r.clone().text()).toBe(200);
    const events = ((await r.json()) as { events: { e: string; by?: string }[] }).events;
    expect(events.find((e) => e.e === 'hurt')).toMatchObject({ by: 'fall' });
    const cap = hpCap(world, state);
    expect(state.player.hp - store.record.state.player.hp).toBe(cap / 5);
  });
});

describe('loose stones on the wire (DECISIONS 2026-11-22)', () => {
  test('the wire knows lift, setdown and throw, with their tiles and no more', () => {
    expect(isAction({ t: 'lift', kind: 'core/stone', at: [3, 4] })).toBe(true);
    expect(isAction({ t: 'lift', kind: 'core/large-stone', at: [3, 4], qty: 2 })).toBe(true);
    expect(isAction({ t: 'lift', size: 'huge', at: [3, 4] })).toBe(false);
    expect(isAction({ t: 'lift', at: [3, 4] })).toBe(false);
    expect(isAction({ t: 'push', kind: 'core/log', at: [3, 4], target: [4, 4] })).toBe(true);
    expect(isAction({ t: 'push', kind: 'core/log', at: [3, 4] })).toBe(false);
    expect(isAction({ t: 'setdown', at: [3, 4] })).toBe(true);
    expect(isAction({ t: 'setdown', at: [3, 4], size: 'large' })).toBe(false);
    expect(isAction({ t: 'throw', at: [3, 4], aim: [8, 4] })).toBe(true);
    expect(isAction({ t: 'throw', at: [3, 4], aim: [8, 4], power: 1000 })).toBe(true);
    expect(isAction({ t: 'throw', at: [3, 4] })).toBe(false);
    expect(isAction({ t: 'throw', at: [3, 4], aim: [8.5, 4] })).toBe(false);
    expect(isAction({ t: 'pickup', item: 'core/stone', at: [3, 4], qty: 2 })).toBe(true);
    expect(isAction({ t: 'pickup', item: 'core/stone', at: [3, 4], qty: 1.5 })).toBe(false);
    expect(isAction({ t: 'takepack', pack: 2, at: [3, 4] })).toBe(true);
    expect(isAction({ t: 'takepack', pack: 2.5, at: [3, 4] })).toBe(false);
    expect(isAction({ t: 'takepack', at: [3, 4] })).toBe(false);
  });

  test('the wire accepts only a pack id, a nonnegative integer drop index, and a standing tile for takepackitem', () => {
    const pick = { t: 'takepackitem', pack: 2, index: 0, at: [3, 4] };
    expect(isAction(pick)).toBe(true);
    for (const index of [undefined, -1, 0.5, '0']) expect(isAction({ ...pick, index })).toBe(false);
    expect(isAction({ ...pick, pack: 2.5 })).toBe(false);
    expect(isAction({ ...pick, at: [3.5, 4] })).toBe(false);
    expect(isAction({ ...pick, qty: 2 })).toBe(false);
  });

  test('a stone is lifted at its spot and thrown, and both are booked as sent', async () => {
    const spot = bundle.map.stones!.spots.find((s) => s.kind === 'core/stone')!;
    const at: Tile = [spot.x, spot.y];
    const s0 = started();
    const state: State = { ...s0, player: { ...s0.player, at, movedAt: 0 } };
    const { base, store, clock } = await api(state);
    clock.now += 70_000;
    const lifted = await post(base, '/action', { version: 1, tick: 70_000, action: { t: 'lift', kind: 'core/stone', at } });
    expect(lifted.status, await lifted.clone().text()).toBe(200);
    expect(store.record.state.player.bag['core/stone']).toBe(1);
    expect(store.record.state.player.stones?.taken).toEqual({ [String(bundle.map.stones!.spots.indexOf(spot))]: true });
    clock.now += 10_000;
    const aim: Tile = [at[0] + 1, at[1]];
    const thrown = await post(base, '/action', { version: 2, tick: 80_000, action: { t: 'throw', at, aim } });
    expect(thrown.status, await thrown.clone().text()).toBe(200);
    expect(((await thrown.json()) as { events: { e: string }[] }).events.some((e) => e.e === 'stone_thrown')).toBe(true);
    expect(store.record.state.player.bag['core/stone']).toBeUndefined();
    expect(store.actionLog.at(-1)!.books.action).toEqual({ t: 'throw', at, aim });
  });
});

describe('a night in a bed over /action (public #1521, PR 3a)', () => {
  const KEY = 'core/maru-house-key';
  const HOUR = (): number => valley.params.day_length_ms / 24;
  /** the tick of an hour, counted from the noon start: 5 is the dawn before it, 29 the dawn after the first night */
  const at = (hour: number): number => (hour - 12) * HOUR();

  /** the valley as it is played (the painted map): Maru's door and its step are drawn there, and the pixel map this file otherwise reads has no such step */
  let valley: Bundle;
  beforeAll(() => {
    valley = loadBundle();
  });

  function houseWithBed(): Bundle {
    const elder = valley.npcs['core/elder']!;
    return { ...valley, npcs: { ...valley.npcs, 'core/elder': { ...elder, home: { ...elder.home!, bed: true } } } };
  }

  /** the same house with its bed taken away: the content now gives Maru's house one, so a refusal needs this one */
  function houseWithoutBed(): Bundle {
    const elder = valley.npcs['core/elder']!;
    const { bed: _bed, ...home } = elder.home!;
    return { ...valley, npcs: { ...valley.npcs, 'core/elder': { ...elder, home } } };
  }

  /** a player on the step of Maru's door at 21:00 with the key, whose clock is as late as the wall clock says */
  function atTheDoor(world: Bundle): State {
    const door = world.npcs['core/elder']!.home!.door;
    const first = step(world, newState(world, 11), { t: 'start', race: 'core/human', name: 'Sleeper' }, 0);
    if (!first.ok) throw new Error(first.error);
    const base = first.state;
    return { ...base, tick: at(21), player: { ...base.player, at: [door[0], door[1] + 1], bag: { ...base.player.bag, [KEY]: 1 } } };
  }

  test('the wire accepts the sleep action and nothing else shaped like it', () => {
    const tile = [2, 3];
    expect(isAction({ t: 'sleep', place: 'core/elder', at: tile })).toBe(true);
    expect(isAction({ t: 'sleep', place: 'core/elder' })).toBe(false);
    expect(isAction({ t: 'sleep', place: 5, at: tile })).toBe(false);
    expect(isAction({ t: 'sleep', place: 'core/elder', at: tile, until: 1 })).toBe(false);
  });

  test('the night counts as time elapsed for the sleeper\'s clock check, and only theirs: the next action may stand at dawn', async () => {
    const world = houseWithBed();
    const state = atTheDoor(world);
    const { base, store } = await api(state, 1_000_000, world);
    const anchor = store.record.acceptedAt;
    const slept = await post(base, '/action', { version: 1, tick: at(21), action: { t: 'sleep', place: 'core/elder', at: state.player.at } });
    expect(slept.status, await slept.clone().text()).toBe(200);
    const body = (await slept.json()) as { events: { e: string; until?: number }[] };
    expect(body.events).toEqual([{ e: 'sleep', place: 'core/elder', until: at(29) }]);
    const night = at(29) - at(21);
    // the record's anchor moves back by the night: the clock check will take the night as elapsed
    expect(store.record.acceptedAt).toBe(anchor - night);
    expect(store.record.state.player.busyUntil).toBe(at(21) + night);
    // a second night cannot be begun before dawn (the allowance is spent once), and the refusal leaves the record as it was
    const keep = serialize(store.record.state);
    const again = await post(base, '/action', { version: 2, tick: at(22), action: { t: 'sleep', place: 'core/elder', at: state.player.at } });
    expect(again.status).toBe(409);
    expect(serialize(store.record.state)).toBe(keep);
    expect(store.record.acceptedAt).toBe(anchor - night);
    // an action at dawn passes the check with no wall time spent; one a night later does not
    const dawn = store.record.state.player.busyUntil;
    const early = await post(base, '/action', { version: 2, tick: dawn + 2_001, action: { t: 'sort' } });
    expect(early.status).toBe(409);
    expect(await early.json()).toMatchObject({ reason: 'clock-ahead' });
    const woke = await post(base, '/action', { version: 2, tick: dawn, action: { t: 'sort' } });
    expect(woke.status, await woke.clone().text()).toBe(200);
  });

  test("the game's own clock stands at dawn after the night, the server takes what comes next, and a page opened again right after it wakes at dawn too", async () => {
    const state = atTheDoor(valley);
    const { base, store } = await api(state, 1_000_000, valley);
    const signedIn: typeof fetch = (input, init) => fetch(input, { ...init, headers: { ...(init?.headers as Record<string, string>), authorization: 'Bearer test' } });
    const wire = fetchWire(base, signedIn);
    const game = await RemoteSession.join(valley, wire, null);
    expect(game.tick).toBe(at(21));
    const slept = await game.act({ t: 'sleep', place: 'core/elder', at: state.player.at });
    expect(slept.ok, slept.ok ? '' : slept.error).toBe(true);
    expect(game.tick).toBe(at(29));
    expect(game.busy).toBe(false);

    // the page closed before anything else was sent: the record still stands at the evening, the clock does not
    expect(store.record.state.tick).toBe(at(21));
    const again = await RemoteSession.join(valley, wire, null);
    expect(again.tick).toBe(at(29));
    expect(again.busy).toBe(false);

    // a page that never heard the answer reads the state again and wakes at the same dawn
    const deaf = await RemoteSession.join(valley, wire, null);
    deaf.tick = at(21);
    await deaf.resumeFromServer();
    expect(deaf.tick).toBe(at(29));

    // with no wall time spent, the server accepts an action at that dawn, and its own clock is there after it
    const next = await again.act({ t: 'sort' });
    expect(next.ok, next.ok ? '' : next.error).toBe(true);
    expect(store.record.state.tick).toBe(at(29));
  });

  test('without a bed in the house the same request is refused and the record is left as it was', async () => {
    const world = houseWithoutBed();
    const state = atTheDoor(world);
    const { base, store } = await api(state, 1_000_000, world);
    const before = serialize(store.record.state);
    const refusedSleep = await post(base, '/action', { version: 1, tick: at(21), action: { t: 'sleep', place: 'core/elder', at: state.player.at } });
    expect(refusedSleep.status).toBe(409);
    expect(serialize(store.record.state)).toBe(before);
    expect(store.record.version).toBe(1);
  });
});
