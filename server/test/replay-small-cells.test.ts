/**
 * The proof of an account that crossed the halving of the bag's cells (kernel 0.53.0, DECISIONS 2026-12-19,
 * public #1255). Every step stores the bag's layout, first fit around what lay there, so the layout an account holds
 * is the history of its own cells: a state of kernel 0.52.0 holds its layout in the old, coarser cells, `adaptState`
 * doubles it at the crossing, and a replay (which starts at today's kernel and has no old cells) cannot arrive at that
 * layout by playing the rows. The server writes the crossing on the adapt row, with the kernel versions and the layout it
 * made, and the replay takes the layout from there. The layout carries no worth (the bag settles into a repack before it
 * refuses a thing, so it never changes what an account owns), and every other byte of the state is still compared.
 *
 * The accounts here are real runs through the API: today's rules play the rows before the crossing, then the
 * stored record is set back to the state a server of kernel 0.52.0 would hold (kernel, content tag, a bag arranged
 * in old cells), and the next request is the crossing. Nothing after the crossing is placed by hand.
 */
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import type { IncomingMessage, Server } from 'node:http';

import {
  KERNEL_VERSION,
  SMALL_CELLS_KERNEL,
  type Action,
  type Bundle,
  type LayoutEntry,
  type State,
  type Tile,
  bagGrid,
  itemSize,
  newState,
  placeRoom,
  publicState,
  scaleLayout,
  serialize,
  step,
} from '@game/kernel';

import { checkAccount, createGameApi, listen, takeOpening, type AccountBooks } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { MemoryStore, PLAYER, SEED, STARTS, Wire, LocalPhone, playOpening } from './support/phone.js';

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

async function api(): Promise<{ store: MemoryStore; wire: Wire; base: string; clock: { now: number } }> {
  const clock = { now: 1_000_000 };
  const store = new MemoryStore(bundle, newState(bundle, SEED), clock.now);
  server = createGameApi({
    bundle,
    store,
    now: () => clock.now,
    resolvePlayerId: async (request: IncomingMessage) => (request.headers.authorization === 'Bearer test' ? PLAYER : undefined),
  });
  const address = await listen(server, 0);
  const base = `http://127.0.0.1:${address.port}`;
  return { store, wire: new Wire(bundle, base, publicState(store.record.state), clock), base, clock };
}

function booksOf(store: MemoryStore, over: Partial<AccountBooks> = {}): AccountBooks {
  return { seed: SEED, log: store.actionLog, state: store.record.state, ledger: store.goldLedger, ...over };
}

async function post(base: string, path: string, body: unknown): Promise<Response> {
  return fetch(`${base}${path}`, { method: 'POST', headers: { authorization: 'Bearer test', 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

/** The bag as a player of kernel 0.52.0 had arranged it: one thing to an old cell, in the old 4 x 3 grid, a few cells apart. */
function oldArrangement(state: State): LayoutEntry[] {
  const entries = state.player.layout ?? [];
  expect(entries.length, 'the played run holds a thing in its bag').toBeGreaterThan(0);
  // from the far corner of the old grid, so that today's first fit would not put it there
  return entries.map((entry, i) => ({ ...entry, at: [3 - (i % 4), 2 - (Math.floor(i / 4) % 3)] as [number, number] }));
}

interface OldAccount {
  store: MemoryStore;
  base: string;
  clock: { now: number };
  /** how many log rows were written before the crossing */
  before: number;
}

/**
 * An account that played under the old cells: today's rules play the opening, and the stored record is the
 * 0.52.0 one with its bag laid out in old cells. The crossing is the next request.
 */
async function oldAccount(): Promise<OldAccount> {
  const { store, wire, base, clock } = await api();
  await playOpening(wire, STARTS[2]);
  const log = store.actionLog;
  const before = log.length;
  const state = structuredClone(store.record.state);
  state.kernel = '0.52.0';
  state.content = 'an-older-world';
  state.player.layout = oldArrangement(state);
  store.record = { ...store.record, state };
  return { store, base, clock, before };
}

/** The crossing: the first read of the account after the deploy, which the server brings to today's content and writes as one adapt row. */
async function crossAndPlayOn(account: OldAccount): Promise<void> {
  const { store, base } = account;
  const read = await fetch(`${base}/state`, { headers: { authorization: 'Bearer test' } });
  expect(read.status).toBe(200);
  expect(store.record.state.kernel).toBe(KERNEL_VERSION);
  expect(store.actionLog).toHaveLength(account.before + 1);
}

describe('an account that crossed the halving of the cells (kernel 0.53.0)', () => {
  test('the crossing is one adapt row that names the kernels and the layout it made', async () => {
    const account = await oldAccount();
    const oldLayout = structuredClone(account.store.record.state.player.layout)!;
    await crossAndPlayOn(account);
    const row = account.store.actionLog[account.before]!.action as Record<string, unknown>;
    expect(row).toMatchObject({ kind: 'adapt', from: 'an-older-world', to: bundle.tag, fromKernel: '0.52.0', toKernel: KERNEL_VERSION });
    expect(row.layout).toEqual(scaleLayout(oldLayout, 2));
  });

  test('its log plays again to the stored state, token for token', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    expect(checkAccount(bundle, booksOf(account.store))).toEqual([]);
  });

  test('one forged gold row still fails', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const forged = [...account.store.goldLedger, { deltaMg: 5_000, action: { t: 'sell', npc: 'core/trader', item: 'core/log', qty: 1 }, tick: account.store.record.state.tick }];
    const problems = checkAccount(bundle, booksOf(account.store, { ledger: forged }));
    expect(problems.some((p) => p.includes('no action behind it') || p.includes('the ledger sums to'))).toBe(true);
  });

  test('one forged item still fails: the replay does not land on the stored state', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const forged = structuredClone(account.store.record.state);
    forged.player.bag['core/berry'] = (forged.player.bag['core/berry'] ?? 0) + 1;
    const problems = checkAccount(bundle, booksOf(account.store, { state: forged }));
    expect(problems.some((p) => p.includes('does not land on the stored state'))).toBe(true);
  });

  test('a layout that is not the one the crossing made is a finding too, after the crossing', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const moved = structuredClone(account.store.record.state);
    moved.player.layout = moved.player.layout!.map((e, i) => (i === 0 ? { ...e, at: [e.at[0], e.at[1] + 1] as [number, number] } : e));
    const problems = checkAccount(bundle, booksOf(account.store, { state: moved }));
    expect(problems.some((p) => p.includes('does not land on the stored state'))).toBe(true);
  });

  test('a player who walks right after the crossing is not refused, and the walk plays again with the rest', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const { store, base, clock } = account;
    const before = store.record.state.tick;
    const [x, y] = store.record.state.player.at;
    // a phone as the client keeps it: the state it was sent, the version, and a clock that moves with the game time it reports
    const wire = new Wire(bundle, base, publicState(store.record.state), clock);
    wire.version = store.record.version;
    // five tiles away, by the path the client would find (a neighbour found by the tile alone can lie behind a fence the kernel's step rule closes)
    let walked = false;
    for (const [dx, dy] of [[5, 0], [-5, 0], [0, 5], [0, -5], [3, 3], [-3, -3]] as const) {
      try {
        await wire.walkNear({ x: x + dx, y: y + dy, w: 1, h: 1 });
        walked = true;
        break;
      } catch (error) {
        // only a spot with no path is skipped; a refusal from the server is a failure
        if (!(error instanceof Error) || !error.message.startsWith('No walking path')) throw error;
      }
    }
    expect(walked, 'a spot some tiles away has a path').toBe(true);
    expect(store.record.state.player.at).not.toEqual([x, y]);
    expect(store.record.state.tick).toBeGreaterThan(before);
    expect(checkAccount(bundle, booksOf(store))).toEqual([]);
  });

  test('a log with no crossing row stays strict: a stored layout the replay does not reach is a finding', async () => {
    const { store, wire } = await api();
    await playOpening(wire, STARTS[2]);
    expect(checkAccount(bundle, booksOf(store))).toEqual([]);
    const moved = structuredClone(store.record.state);
    moved.player.layout = oldArrangement(moved);
    expect(checkAccount(bundle, booksOf(store, { state: moved })).some((p) => p.includes('does not land on the stored state'))).toBe(true);
  });

  test('a crossing row that names no layout, or a layout that is not one, is refused by the replay', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    for (const layout of [undefined, 'a layout', [{ item: 'core/berry', at: [1.5, 0], n: 1 }], [{ item: 5, at: [0, 0], n: 1 }]]) {
      const log = structuredClone(account.store.actionLog);
      const row = log[account.before]!.action as Record<string, unknown>;
      if (layout === undefined) delete row.layout; else row.layout = layout;
      const problems = checkAccount(bundle, booksOf(account.store, { log }));
      expect(problems.length, JSON.stringify(layout)).toBeGreaterThan(0);
    }
  });
});

describe('what the layout can change', () => {
  test('nothing: a fragmented bag takes what a sorted one takes, because the bag settles into a repack before it refuses', () => {
    const started = step(bundle, newState(bundle, SEED), { t: 'start', starter: 'core/explorer', name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    const [cols, rows] = bagGrid(bundle, started.state);
    const plain = Object.keys(bundle.items).filter((id) => itemSize(bundle, id).join('x') === '2x2' && !bundle.items[id]!.tool && !bundle.items[id]!.wear).sort();
    const [held, wanted] = [plain[0]!, plain[1]!];
    // six things in blocks of 2 x 2 with a one-cell lane between them: 24 cells are free and no 2 x 2 spot is among them
    const lanes: LayoutEntry[] = [];
    for (let y = 0; y + 2 <= rows && lanes.length < 6; y += 3) for (let x = 0; x + 2 <= cols && lanes.length < 6; x += 3) lanes.push({ item: held, at: [x, y], n: 1 });
    expect(lanes).toHaveLength(6);
    const fragmented = structuredClone(started.state);
    fragmented.player.bag = { [held]: 6 };
    fragmented.player.worn = {};
    fragmented.player.layout = lanes;
    const sorted = structuredClone(fragmented);
    sorted.player.layout = undefined;
    // the layout as stored has no 2 x 2 spot free, yet what the bag takes is the same: a thing is refused only when it cannot fit at all
    expect(placeRoom(bundle, fragmented, wanted)).toBe(placeRoom(bundle, sorted, wanted));
    expect(placeRoom(bundle, fragmented, wanted)).toBeGreaterThan(0);
    // and it holds on the other side: fill the bag so full that one more does not fit, in either layout
    const full = placeRoom(bundle, sorted, wanted);
    for (const state of [fragmented, sorted]) {
      state.player.bag = { [held]: 6, [wanted]: full };
      expect(placeRoom(bundle, state, wanted)).toBe(0);
    }
  });
});

describe('a phone opening from before the crossing', () => {
  /** A real opening played on the phone's kernel, its state text as a phone of kernel 0.52.0 would have sent it: the labels and the bag's cells of the old world. */
  async function oldPhoneUpload(): Promise<{ seed: typeof SEED; log: { a: Action; tick: number }[]; state: string }> {
    const phone = new LocalPhone(bundle, SEED);
    await playOpening(phone, STARTS[2]);
    const upload = phone.upload();
    const written = JSON.parse(upload.state) as State;
    written.kernel = '0.52.0';
    written.content = 'an-older-world';
    written.player.layout = oldArrangement(written);
    return { ...upload, seed: SEED, state: serialize(written) };
  }

  test('an opening played on kernel 0.52.0 is kept: its version is in the upload, and its labels and layout are the old world\'s', async () => {
    const upload = await oldPhoneUpload();
    expect(JSON.parse(upload.state).kernel).toBe('0.52.0');
    expect(SMALL_CELLS_KERNEL).toBe('0.53.0');
    const taken = takeOpening(bundle, upload, SEED, 0);
    expect(taken.problem).toBeUndefined();
    expect(taken.kept).toBe(true);
  });

  test('the same opening with one forged item is not kept', async () => {
    const upload = await oldPhoneUpload();
    const written = JSON.parse(upload.state) as State;
    written.player.bag['core/berry'] = (written.player.bag['core/berry'] ?? 0) + 1;
    expect(takeOpening(bundle, { ...upload, state: serialize(written) }, SEED, 0).kept).toBe(false);
  });

  test('naming an old version gains nothing: a log the old rules could not have produced is refused by the replay', async () => {
    const upload = await oldPhoneUpload();
    // a gold grant the log never earned: one forged sale at the front of a log that is otherwise real
    const forgedLog = [{ a: { t: 'sell', npc: 'core/trader', item: 'core/log', qty: 1 } as Action, tick: 1 }, ...upload.log];
    expect(takeOpening(bundle, { ...upload, log: forgedLog }, SEED, 0).kept).toBe(false);
    // and a step that the rules of every version refuse, claimed under the old version
    const impossible = [...upload.log, { a: { t: 'move', at: [9999, 9999] } as Action, tick: upload.log[upload.log.length - 1]!.tick + 1 }];
    expect(takeOpening(bundle, { ...upload, log: impossible }, SEED, 0).kept).toBe(false);
    // and a state that differs from the replay anywhere but the three left out (the gold)
    const written = JSON.parse(upload.state) as State;
    written.player.gold = written.player.gold + 100;
    expect(takeOpening(bundle, { ...upload, state: serialize(written) }, SEED, 0).kept).toBe(false);
  });

  test('an opening of today\'s kernel is compared whole: a changed layout is not kept', async () => {
    const phone = new LocalPhone(bundle, SEED);
    await playOpening(phone, STARTS[2]);
    const upload = phone.upload();
    expect(takeOpening(bundle, upload, SEED, 0).kept).toBe(true);
    const written = JSON.parse(upload.state) as State;
    written.player.layout = oldArrangement(written);
    expect(takeOpening(bundle, { ...upload, state: serialize(written) }, SEED, 0).kept).toBe(false);
  });
});
