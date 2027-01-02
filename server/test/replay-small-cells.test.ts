/**
 * The proof of an account that crossed the halving of the bag's cells (kernel 0.53.0, DECISIONS 2026-12-19,
 * public #1255). A replay starts at today's kernel and has no old cells: a bag full in the old cells took less than it
 * takes now, so a step cut short then plays longer today, and every step stores a layout laid out in the old cells.
 * So the server writes the crossing as one adapt row that holds the state it held at that moment (without the secret
 * seed), and the proof restarts from that row: the rows before it stay in the log and are not played again,
 * `proveAccount` says from which row it proved, and everything after the row is compared token for token.
 * The phone is the other half: an opening from a phone of before 0.53.0 must replay legally under today's rules, and the
 * state that is kept is the replay's own, never the phone's copy.
 *
 * The accounts here are real runs through the API: today's rules play the rows before the crossing, then the
 * stored record is set back to the state a server of kernel 0.52.0 would hold (kernel, content tag, a bag arranged
 * in old cells), and the next request is the crossing. Nothing after the crossing is placed by hand.
 */
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, Server } from 'node:http';

import {
  KERNEL_VERSION,
  BURNT_PLACES_KERNEL,
  TAKEN_AT_ONCE_KERNEL,
  TOWN_TORCH_KERNEL,
  DEN_HUNT_KERNEL,
  NO_BASKET_KERNEL,
  TOOL_SPEED_KERNEL,
  WORKED_WAY_KERNEL,
  FIND_DOWN_KERNEL,
  FLAME_TOUCH_KERNEL,
  ONE_SKY_KERNEL,
  SMALL_CELLS_KERNEL,
  type Action,
  type Bundle,
  type LayoutEntry,
  type State,
  adaptState,
  bagGrid,
  carryLog,
  itemSize,
  newState,
  placeRoom,
  publicState,
  serialize,
  step,
} from '@game/kernel';

import { REPLAY_BREAKS, checkAccount, createGameApi, crossesReplayBreak, isAction, listen, proveAccount, readsAsKernel, replayAccount, seedColumn, takeOpening, type AccountBooks, type LedgerRow, type LoggedAction, type PlayerRecord } from '../src';
import { postScores } from '../src/boards.js';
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


/**
 * What the kernel of before the halving (0.52.0, commit ae0059a55) made, kept as files: not copies of today's output with
 * a unit taken out, but the old kernel's own answers. `old-opening-kernel-0.52.0.json` is one opening played twice by that
 * kernel, in which the bag fills (all 12 cells of the old 4 x 3 grid) and one pickup is cut short (3 berries on the ground,
 * 2 fit): once as a phone plays it (the opening log a phone uploads and the state it ends on) and once through a server of
 * that kernel (the stored record, the action log and the gold ledger). `old-steps-kernel-0.52.0.json` holds the steps no
 * opening can reach (a pack needs a fall, a dressing a kill), each as a state before, an action, a tick and the state the
 * old kernel itself reached. The seed (2026) and the name are made up; no player's data.
 */
interface OldOpening {
  madeBy: string;
  phoneNotes: Record<string, unknown>;
  accountNotes: Record<string, unknown>;
  phone: { seed: typeof SEED; log: { a: Action; tick: number }[]; state: string };
  account: { seed: typeof SEED; record: PlayerRecord; actionLog: LoggedAction[]; goldLedger: LedgerRow[] };
}
interface OldStep {
  name: string;
  what: string;
  action: Action;
  tick: number;
  before: string;
  after: string;
  track: string[];
}
const OLD_OPENING = JSON.parse(readFileSync(new URL('./fixtures/old-opening-kernel-0.52.0.json', import.meta.url), 'utf8')) as OldOpening;
const OLD_STEPS = (JSON.parse(readFileSync(new URL('./fixtures/old-steps-kernel-0.52.0.json', import.meta.url), 'utf8')) as { madeBy: string; steps: OldStep[] }).steps;
const BERRY = 'core/berry';
/** The files name the tiles of the map they were played on. */
const OLD_FRAME = 2;
/** A log of the files as a phone hands it over today: it moves the tiles of its own log when it loads the save (`carryLog`, DECISIONS 2026-12-26). */
function carried(log: { a: Action; tick: number }[]): { a: Action; tick: number }[] {
  const moved = carryLog(bundle, OLD_FRAME, log);
  if (!moved) throw new Error('the map of the files does not carry to today\'s');
  return moved;
}
const unitsOf = (state: State, item: string): number => state.player.bag[item] ?? 0;
const berriesOnGround = (state: State): number => Object.values(state.player.ground ?? {}).reduce((n, pile) => n + (pile[BERRY] ?? 0), 0);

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
async function oldAccount(content = 'an-older-world'): Promise<OldAccount> {
  const { store, wire, base, clock } = await api();
  await playOpening(wire, STARTS[2]);
  const log = store.actionLog;
  const before = log.length;
  const state = structuredClone(store.record.state);
  state.kernel = '0.52.0';
  state.content = content;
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

/** What the server holds in the crossing row: the stored state without its secret seed and without the character's name. */
function withoutSeed(state: State): Omit<State, 'seed'> {
  const { seed: _seed, ...rest } = state;
  return { ...rest, player: { ...rest.player, name: '' } };
}

describe('an account that crossed the halving of the cells (kernel 0.53.0)', () => {
  test('the crossing is one adapt row that names the kernels and holds the state the server held, without its seed', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const logged = account.store.actionLog[account.before]!;
    const row = logged.action as Record<string, unknown>;
    expect(row).toMatchObject({ kind: 'adapt', from: 'an-older-world', to: bundle.tag, fromKernel: '0.52.0', toKernel: KERNEL_VERSION });
    expect(Object.keys(row).sort()).toEqual(['from', 'fromKernel', 'kind', 'state', 'to', 'toKernel']);
    expect(row.state).not.toHaveProperty('seed');
    // the name is the log's own, carried by its first action: the row must not copy it (a copy would outlive an erased account)
    expect(account.store.record.state.player.name, 'the account has a name').not.toBe('');
    expect((row.state as State).player.name).toBe('');
    expect(JSON.stringify(row)).not.toContain(account.store.record.state.player.name);
    expect(row.state).toEqual(JSON.parse(JSON.stringify(withoutSeed(account.store.record.state))));
    expect((row.state as State).tick).toBe(logged.tick);
  });

  test('its log plays again from the crossing, and says from which row it proved and how many rows before it were not played', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const proof = proveAccount(bundle, booksOf(account.store));
    expect(proof.problems).toEqual([]);
    expect(proof.provedFrom).toMatchObject({ seq: account.store.actionLog[account.before]!.seq, skipped: account.before });
    expect(proof.provedFrom!.note).toContain(`proved from seq ${proof.provedFrom!.seq}`);
    expect(proof.provedFrom!.note).toContain('not from the start of the log');
    expect(proof.provedFrom!.note).toContain(', and the gold they paid sums, in total, to the gold the row holds');
    expect(checkAccount(bundle, booksOf(account.store))).toEqual([]);
  });

  test('a log that never crossed is proved whole: no row to prove from', async () => {
    const { store, wire } = await api();
    await playOpening(wire, STARTS[2]);
    const proof = proveAccount(bundle, booksOf(store));
    expect(proof.problems).toEqual([]);
    expect(proof.provedFrom).toBeUndefined();
  });

  test('the rows before the crossing are not played again: a step today\'s rules would refuse there does not matter, and is said to be unproven', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const log = structuredClone(account.store.actionLog);
    log[2] = { ...log[2]!, action: { t: 'move', at: [9999, 9999] } };
    const proof = proveAccount(bundle, booksOf(account.store, { log }));
    expect(proof.problems).toEqual([]);
    expect(proof.provedFrom!.skipped).toBe(account.before);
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
    // some tiles away, by the path the client would find (a neighbour found by the tile alone can lie behind a fence the kernel's step rule closes)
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
    expect(proveAccount(bundle, booksOf(store)).problems).toEqual([]);
  });

  test('one forged gold row fails: after the crossing for want of an action, and before it because those grants must sum to the gold the row holds', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const tick = account.store.record.state.tick;
    const sale = { t: 'sell', npc: 'core/trader', item: 'core/log', qty: 1 };
    const late = proveAccount(bundle, booksOf(account.store, { ledger: [...account.store.goldLedger, { deltaMg: 5_000, action: sale, tick: tick + 10 }] }));
    expect(late.problems.some((p) => p.includes('no action behind it'))).toBe(true);
    const early = proveAccount(bundle, booksOf(account.store, { ledger: [...account.store.goldLedger, { deltaMg: 5_000, action: sale, tick: tick - 10 }] }));
    expect(early.problems.some((p) => p.includes('sum to') || p.includes('the ledger sums to'))).toBe(true);
    // the note never says the sums agree beside a problem that says they do not
    expect(early.provedFrom!.note).toContain('does NOT sum');
    expect(early.provedFrom!.note).not.toContain(', and the gold they paid sums, in total');
  });

  test('one forged item fails: the replay does not land on the stored state', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const forged = structuredClone(account.store.record.state);
    forged.player.bag['core/berry'] = (forged.player.bag['core/berry'] ?? 0) + 1;
    const problems = checkAccount(bundle, booksOf(account.store, { state: forged }));
    expect(problems.some((p) => p.includes('does not land on the stored state'))).toBe(true);
  });

  test('a layout that is not the one stored after the crossing is a finding too', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const moved = structuredClone(account.store.record.state);
    moved.player.layout = moved.player.layout!.map((e, i) => (i === 0 ? { ...e, at: [e.at[0], e.at[1] + 1] as [number, number] } : e));
    const problems = checkAccount(bundle, booksOf(account.store, { state: moved }));
    expect(problems.some((p) => p.includes('does not land on the stored state'))).toBe(true);
  });

  test('a log with no crossing row stays strict: a stored layout the replay does not reach is a finding', async () => {
    const { store, wire } = await api();
    await playOpening(wire, STARTS[2]);
    expect(checkAccount(bundle, booksOf(store))).toEqual([]);
    const moved = structuredClone(store.record.state);
    moved.player.layout = oldArrangement(moved);
    expect(checkAccount(bundle, booksOf(store, { state: moved })).some((p) => p.includes('does not land on the stored state'))).toBe(true);
  });

  test('a crossing row whose state is tampered with, or is not a state, is refused or does not land', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const mutations: [string, (row: Record<string, unknown>) => void][] = [
      ['an item added to the row\'s state', (row) => { (row.state as State).player.bag['core/berry'] = 99; }],
      ['a string for a state', (row) => { row.state = 'a state'; }],
      ['a state with the secret seed in it', (row) => { (row.state as Record<string, unknown>).seed = { hi: 1, lo: 2 }; }],
      ['a state of another tick', (row) => { (row.state as State).tick += 1; }],
      ['a name copied into the row', (row) => { (row.state as State).player.name = 'Copy'; }],
    ];
    for (const [name, mutate] of mutations) {
      const log = structuredClone(account.store.actionLog);
      mutate(log[account.before]!.action as Record<string, unknown>);
      expect(proveAccount(bundle, booksOf(account.store, { log })).problems.length, name).toBeGreaterThan(0);
    }
  });

  test('no request can write the row: an adapt in an action, a movement batch or an opening is refused', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const { store, base } = account;
    const version = store.record.version;
    const held = JSON.parse(JSON.stringify(withoutSeed(store.record.state)));
    const row = { kind: 'adapt', from: 'x', to: 'y', fromKernel: '0.52.0', toKernel: KERNEL_VERSION, state: held };
    const asAction = await post(base, '/action', { version, tick: store.record.state.tick, action: row });
    expect(asAction.status).toBe(400);
    const asMove = await post(base, '/moves', { version, moves: [row] });
    expect(asMove.status).toBe(400);
    const asTyped = await post(base, '/action', { version, tick: store.record.state.tick, action: { t: 'adapt', state: held } });
    expect(asTyped.status).toBe(400);
    expect(store.record.version).toBe(version);
    expect(store.actionLog).toHaveLength(account.before + 1);
    // an opening whose log names an adapt is not played: the steps are the kernel's actions only
    const phone = new LocalPhone(bundle, SEED);
    await playOpening(phone, STARTS[2]);
    const upload = phone.upload();
    const smuggled = { ...upload, log: [...upload.log, { a: { kind: 'adapt', state: held } as unknown as Action, tick: upload.log[upload.log.length - 1]!.tick + 1 }] };
    expect(takeOpening(bundle, smuggled, SEED, 0).kept).toBe(false);
  });
});

describe('a content release after the crossing', () => {
  /** The same game under another content tag: the next release, which makes the server bring every stored state to it on the next read. */
  async function nextRelease(account: OldAccount): Promise<{ base: string; later: Bundle }> {
    await new Promise<void>((resolve, reject) => server!.close((error) => (error ? reject(error) : resolve())));
    const later: Bundle = { ...bundle, tag: `${bundle.tag}-and-a-later-release` };
    server = createGameApi({
      bundle: later,
      store: account.store,
      now: () => account.clock.now,
      resolvePlayerId: async (request: IncomingMessage) => (request.headers.authorization === 'Bearer test' ? PLAYER : undefined),
    });
    const address = await listen(server, 0);
    return { base: `http://127.0.0.1:${address.port}`, later };
  }

  test('an honest account that crossed, walked, and met the next release still proves: the held state is brought to the bundle in hand', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const { store, base, clock } = account;
    const [x, y] = store.record.state.player.at;
    const wire = new Wire(bundle, base, publicState(store.record.state), clock);
    wire.version = store.record.version;
    let walked = false;
    for (const [dx, dy] of [[5, 0], [-5, 0], [0, 5], [0, -5], [3, 3], [-3, -3]] as const) {
      try {
        await wire.walkNear({ x: x + dx, y: y + dy, w: 1, h: 1 });
        walked = true;
        break;
      } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith('No walking path')) throw error;
      }
    }
    expect(walked, 'a spot some tiles away has a path').toBe(true);
    expect(proveAccount(bundle, booksOf(store)).problems, 'proved before the release').toEqual([]);

    // the next release: another content tag; the first read after it is an ordinary adapt row (the kernel did not change, so no state in it)
    const rows = store.actionLog.length;
    const { base: later, later: laterBundle } = await nextRelease(account);
    const read = await fetch(`${later}/state`, { headers: { authorization: 'Bearer test' } });
    expect(read.status).toBe(200);
    expect(store.record.state.content).toBe(laterBundle.tag);
    expect(store.actionLog).toHaveLength(rows + 1);
    expect(Object.keys(store.actionLog[rows]!.action as object).sort()).toEqual(['from', 'kind', 'to']);

    const proof = proveAccount(laterBundle, booksOf(store));
    expect(proof.problems).toEqual([]);
    // still proved from the crossing, the one row that holds a state
    expect(proof.provedFrom!.seq).toBe(store.actionLog[account.before]!.seq);
  });

  test('the same content tag with a kernel across a break writes one row that holds the state, once, and the proof passes', async () => {
    const account = await oldAccount(bundle.tag);
    await crossAndPlayOn(account);
    const row = account.store.actionLog[account.before]!.action as Record<string, unknown>;
    expect(row).toMatchObject({ kind: 'adapt', from: bundle.tag, to: bundle.tag, fromKernel: '0.52.0', toKernel: KERNEL_VERSION });
    expect(row.state).toBeDefined();
    const version = account.store.record.version;
    // a second request finds the kernel stamped: no second row
    const again = await fetch(`${account.base}/state`, { headers: { authorization: 'Bearer test' } });
    expect(again.status).toBe(200);
    expect(account.store.actionLog).toHaveLength(account.before + 1);
    expect(account.store.record.version).toBe(version);
    // `from` and `to` are the same tag: the replay and the checkpoint reader take it
    const proof = proveAccount(bundle, booksOf(account.store));
    expect(proof.problems).toEqual([]);
    expect(proof.provedFrom).toMatchObject({ seq: account.store.actionLog[account.before]!.seq, skipped: account.before });
  });

  test('the same content tag with the running kernel writes no row for the account', async () => {
    const account = await oldAccount(bundle.tag);
    const state = structuredClone(account.store.record.state);
    state.kernel = KERNEL_VERSION;
    account.store.record = { ...account.store.record, state };
    const version = account.store.record.version;
    const read = await fetch(`${account.base}/state`, { headers: { authorization: 'Bearer test' } });
    expect(read.status).toBe(200);
    expect(account.store.actionLog).toHaveLength(account.before);
    expect(account.store.record.version).toBe(version);
  });

  test('a stored kernel that is missing or does not read counts as before the break, for the writer: it is written as a crossing', () => {
    // the phone's copy is the other way (an unreadable claim is no claim): a stored state is the server's own, and `adaptState` doubles a layout for it too
    for (const saved of [undefined, '', 'garbage']) expect(crossesReplayBreak(saved, KERNEL_VERSION), String(saved)).toBe(true);
  });

  test('a bare adapt row (the first 0.53.0 build wrote one with no state) gives no checkpoint: the proof starts from the log\'s start and says what does not land, never a throw', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const log = structuredClone(account.store.actionLog);
    const row = log[account.before]!.action as { from: string; to: string };
    log[account.before] = { ...log[account.before]!, action: { kind: 'adapt', from: row.from, to: row.to } };
    const proof = proveAccount(bundle, booksOf(account.store, { log }));
    expect(proof.provedFrom).toBeUndefined();
    expect(proof.problems.length).toBeGreaterThan(0);
    expect(proof.problems.join(' ')).toMatch(/does not land|does not play again/);
    // the account itself plays on: the proof is a separate read of the log
    const read = await fetch(`${account.base}/state`, { headers: { authorization: 'Bearer test' } });
    expect(read.status).toBe(200);
  });

  test('a crossing row whose state cannot be brought to the content in hand (its race left the game) is a plain problem, not a throw', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    const log = structuredClone(account.store.actionLog);
    const row = log[account.before]!.action as { state: State };
    row.state.player.race = 'a-race-that-left-the-game';
    const proof = proveAccount(bundle, booksOf(account.store, { log }));
    expect(proof.problems.join(' ')).toContain('cannot be brought to this content');
  });
});

describe('the list of kernels a replay cannot cross', () => {
  test('a save is written as a crossing only when it was before an entry the running kernel has reached', () => {
    expect(REPLAY_BREAKS).toEqual([SMALL_CELLS_KERNEL, FLAME_TOUCH_KERNEL, ONE_SKY_KERNEL, FIND_DOWN_KERNEL, DEN_HUNT_KERNEL, NO_BASKET_KERNEL, WORKED_WAY_KERNEL, TOOL_SPEED_KERNEL, BURNT_PLACES_KERNEL, TOWN_TORCH_KERNEL, TAKEN_AT_ONCE_KERNEL]);
    expect(crossesReplayBreak('0.52.0', KERNEL_VERSION)).toBe(true);
    expect(crossesReplayBreak('0.74.0', KERNEL_VERSION)).toBe(true);
    expect(crossesReplayBreak('0.40.3', KERNEL_VERSION)).toBe(true);
    expect(crossesReplayBreak(undefined, KERNEL_VERSION)).toBe(true);
    expect(crossesReplayBreak(KERNEL_VERSION, KERNEL_VERSION)).toBe(false);
    // a server that has not reached the entry yet writes nothing
    expect(crossesReplayBreak('0.52.0', '0.52.4')).toBe(false);
  });

  test('a later entry adds a crossing of its own: 0.53.0 to 0.54.0 is one once 0.54.0 is listed, and 0.52.0 straight to 0.54.0 is one either way', () => {
    expect(crossesReplayBreak('0.53.0', '0.54.0')).toBe(true);
    const listed = [SMALL_CELLS_KERNEL, '0.54.0'];
    expect(crossesReplayBreak('0.53.0', '0.54.0', listed)).toBe(true);
    expect(crossesReplayBreak('0.52.0', '0.54.0', listed)).toBe(true);
    expect(crossesReplayBreak('0.54.0', '0.54.0', listed)).toBe(false);
    // an entry the running kernel has not reached is not a crossing yet
    expect(crossesReplayBreak('0.53.0', '0.53.2', listed)).toBe(false);
  });

  test('only three whole numbers read as a kernel version', () => {
    for (const good of ['0.52.0', '0.53.0', '1.0.12']) expect(readsAsKernel(good), good).toBe(true);
    for (const bad of ['', '0.52', '0.52.x', 'garbage', '0.52.0.1', '-1.0.0', '0.5 2.0', ' 0.52.0', '0.52.0\n']) expect(readsAsKernel(bad), JSON.stringify(bad)).toBe(false);
    for (const bad of [undefined, null, 52, {}, ['0.52.0']]) expect(readsAsKernel(bad)).toBe(false);
  });
});

describe('the board, for an account proved from its crossing', () => {
  /** A pool as far as `postScores` reads it: the state row, the log and the ledger of one account, and no connection to rank on (the proof is handed over before that). */
  function poolOf(store: MemoryStore): { query: (sql: string) => Promise<{ rows: unknown[] }>; connect: () => Promise<never> } {
    return {
      query: async (sql: string) => {
        if (sql.includes('from player_state')) return { rows: [{ state: publicState(store.record.state), seed: seedColumn(SEED) }] };
        if (sql.includes('from action_log')) return { rows: store.actionLog.map((row) => ({ seq: String(row.seq), action: row.action, tick: String(row.tick) })) };
        if (sql.includes('from gold_ledger')) {
          return { rows: store.goldLedger.map((row) => ({ delta_mg: String(row.deltaMg), fund: row.fund ?? 'purse', action: row.action, tick: String(row.tick) })) };
        }
        throw new Error(`unexpected query: ${sql}`);
      },
      connect: async () => {
        throw new Error('ranking reached');
      },
    };
  }

  test('the score is accepted, and the proof it was accepted on says it began at the crossing', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    let seen: { provedFrom?: { seq: number; skipped: number; note: string } } | undefined;
    // ranking needs a database (boards.test.ts); here the pool refuses to connect, and the proof was handed on before it did
    await expect(postScores(poolOf(account.store) as never, bundle, 'an-account', '2026-12-14', (proof) => (seen = proof))).rejects.toThrow('ranking reached');
    expect(seen?.provedFrom?.skipped).toBe(account.before);
    expect(seen?.provedFrom?.note).toContain('not from the start of the log');
  });

  test('a forged state is still refused, and the proof is not handed on', async () => {
    const account = await oldAccount();
    await crossAndPlayOn(account);
    account.store.record = { ...account.store.record, state: { ...account.store.record.state, player: { ...account.store.record.state.player, gold: account.store.record.state.player.gold + 100_000 } } };
    let seen = false;
    await expect(postScores(poolOf(account.store) as never, bundle, 'an-account', '2026-12-14', () => (seen = true))).rejects.toThrow(/stored state|ledger sums/);
    expect(seen).toBe(false);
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
  /** The opening kernel 0.52.0 played on a phone: the state text it ended on exactly as that kernel wrote it, and its log with the tiles moved to today's map, as the phone sends it. */
  async function oldPhoneUpload(): Promise<{ seed: typeof SEED; log: { a: Action; tick: number }[]; state: string }> {
    const { seed, log, state } = structuredClone(OLD_OPENING.phone);
    return { seed, log: carried(log), state };
  }

  test('the fixture is the old kernel\'s own: kernel 0.52.0, the bag full in the old cells, a pickup cut short', () => {
    const state = JSON.parse(OLD_OPENING.phone.state) as State;
    expect(state.kernel).toBe('0.52.0');
    expect(OLD_OPENING.madeBy).toContain('ae0059a55');
    expect(OLD_OPENING.phoneNotes).toMatchObject({ grid: [4, 3], cellsUsedWhenFull: 12, pileBefore: 3, pileLeft: 1, berriesAfterPickup: 10 });
    expect(OLD_OPENING.phoneNotes.pickupEvents).toEqual([{ e: 'gain', item: BERRY, qty: 2 }, { e: 'bag_full', item: BERRY, qty: 1 }]);
    // what that kernel left: ten berries in the bag and one on the ground
    expect(unitsOf(state, BERRY)).toBe(10);
    expect(berriesOnGround(state)).toBe(1);
    expect(state.player.layout!.every((entry) => entry.at[0] < 4 && entry.at[1] < 3), 'everything sits inside the 4 x 3 grid').toBe(true);
    expect(OLD_OPENING.phone.log.length).toBe(OLD_OPENING.phoneNotes.cutShortRow);
  });

  test('an opening played on kernel 0.52.0 is kept, and the state kept is the replay\'s own: today\'s kernel and layout, not the phone\'s', async () => {
    const upload = await oldPhoneUpload();
    expect(JSON.parse(upload.state).kernel).toBe('0.52.0');
    expect(SMALL_CELLS_KERNEL).toBe('0.53.0');
    const taken = takeOpening(bundle, upload, SEED, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
    expect(taken.record.state.kernel).toBe(KERNEL_VERSION);
    expect(taken.record.state.content).toBe(bundle.tag);
    expect(taken.record.state.player.layout).not.toEqual((JSON.parse(upload.state) as State).player.layout);
    // this log's pickup (3 berries, room for 2) is cut short the same under today's cells: the berries' cell is a whole old cell either way
    const old = JSON.parse(upload.state) as State;
    expect(unitsOf(taken.record.state, BERRY)).toBe(unitsOf(old, BERRY));
    expect(berriesOnGround(taken.record.state)).toBe(berriesOnGround(old));
    // and what the phone had in the bag is what the replay holds, on a layout that is not the phone's
    expect(taken.record.state.player.bag).toEqual(old.player.bag);
  });

  test('the phone\'s copy decides nothing: a copy tampered to hold less than the replay, or more, is kept as the replay\'s own state', async () => {
    const upload = await oldPhoneUpload();
    const honest = takeOpening(bundle, upload, SEED, 0);
    expect(honest.kept).toBe(true);
    const honestBag = honest.record.state.player.bag;
    const [item] = Object.keys(honestBag);
    expect(item, 'the opening holds a thing in the bag').toBeDefined();
    // the copy of a phone whose bag was full in the old cells: a unit fewer than today's rules give the same steps
    const less = JSON.parse(upload.state) as State;
    less.player.bag[item!] = honestBag[item!]! - 1;
    if (less.player.bag[item!] === 0) delete less.player.bag[item!];
    const keptLess = takeOpening(bundle, { ...upload, state: serialize(less) }, SEED, 0);
    expect(keptLess.kept).toBe(true);
    expect(keptLess.record.state.player.bag).toEqual(honestBag);
    // and a copy that holds more: the same, and the kept state has none of it
    const more = JSON.parse(upload.state) as State;
    more.player.bag['core/berry'] = (more.player.bag['core/berry'] ?? 0) + 7;
    more.player.gold = more.player.gold + 100;
    const keptMore = takeOpening(bundle, { ...upload, state: serialize(more) }, SEED, 0);
    expect(keptMore.kept).toBe(true);
    expect(keptMore.record.state.player.bag).toEqual(honestBag);
    expect(keptMore.record.state.player.gold).toBe(honest.record.state.player.gold);
    expect((keptMore as { gold?: unknown }).gold).toEqual((honest as { gold?: unknown }).gold);
  });

  test('naming an old version gains nothing: a log the rules could not have produced is refused by the replay', async () => {
    const upload = await oldPhoneUpload();
    // a gold grant the log never earned: one forged sale at the front of a log that is otherwise real
    const forgedLog = [{ a: { t: 'sell', npc: 'core/trader', item: 'core/log', qty: 1 } as Action, tick: 1 }, ...upload.log];
    expect(takeOpening(bundle, { ...upload, log: forgedLog }, SEED, 0).kept).toBe(false);
    // a step that the rules refuse, claimed under the old version
    const impossible = [...upload.log, { a: { t: 'move', at: [9999, 9999] } as Action, tick: upload.log[upload.log.length - 1]!.tick + 1 }];
    expect(takeOpening(bundle, { ...upload, log: impossible }, SEED, 0).kept).toBe(false);
  });

  test('a copy whose kernel does not read as a version claims no age: it is compared whole, and a changed layout is not kept', async () => {
    const upload = await oldPhoneUpload();
    expect(takeOpening(bundle, upload, SEED, 0).kept).toBe(true);
    for (const kernel of ['', 'garbage', '0.52', '0.52.x', '0.52.0.1', ' 0.52.0', 52, null, undefined]) {
      const written = JSON.parse(upload.state) as Record<string, unknown>;
      if (kernel === undefined) delete written.kernel;
      else written.kernel = kernel;
      const taken = takeOpening(bundle, { ...upload, state: JSON.stringify(written) }, SEED, 0);
      expect(taken.kept, `kernel ${JSON.stringify(kernel)}`).toBe(false);
    }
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

describe('an account a server of kernel 0.52.0 kept: its own books, played by the real opening', () => {
  /** The stored record, the action log and the gold ledger exactly as the old server left them, served by today's API. */
  async function oldServerAccount(): Promise<OldAccount> {
    const clock = { now: OLD_OPENING.account.record.acceptedAt };
    const store = new MemoryStore(bundle, newState(bundle, SEED), clock.now);
    store.record = structuredClone(OLD_OPENING.account.record);
    store.actionLog = structuredClone(OLD_OPENING.account.actionLog);
    store.goldLedger = structuredClone(OLD_OPENING.account.goldLedger);
    server = createGameApi({
      bundle,
      store,
      now: () => clock.now,
      resolvePlayerId: async (request: IncomingMessage) => (request.headers.authorization === 'Bearer test' ? PLAYER : undefined),
    });
    const address = await listen(server, 0);
    return { store, base: `http://127.0.0.1:${address.port}`, clock, before: store.actionLog.length };
  }

  test('the books are the old kernel\'s: kernel 0.52.0, the bag full in the old cells, the pickup cut short, and a ledger that sums to the purse', () => {
    const { record, actionLog, goldLedger } = OLD_OPENING.account;
    expect(record.state.kernel).toBe('0.52.0');
    expect(OLD_OPENING.accountNotes).toMatchObject({ grid: [4, 3], cellsUsedWhenFull: 12, pileBefore: 3, pileLeft: 1, berriesAfterPickup: 10 });
    expect(unitsOf(record.state, BERRY)).toBe(10);
    expect(berriesOnGround(record.state)).toBe(1);
    expect((actionLog[actionLog.length - 1]!.action as Action).t).toBe('pickup');
    expect(goldLedger.reduce((n, row) => n + row.deltaMg, 0)).toBe(record.state.player.gold);
  });

  test('without a crossing row the old books are not proved: the stored state is a 0.52.0 one, and the replay is today\'s', () => {
    // the rows name today's tiles, so the walk itself plays: what does not agree is the kernel's
    const rows = OLD_OPENING.account.actionLog;
    // a server's row may hold a batch of moves, `{ kind: 'moves', moves }`
    const log = rows.map((row) => {
      const batch = row.action as unknown as { kind?: string; moves: { kind: 'move'; at: [number, number]; tick: number }[] };
      if (batch.kind !== 'moves') return { ...row, action: carried([{ a: row.action as Action, tick: row.tick }])[0]!.a };
      const moves = batch.moves.map((m) => ({ ...m, at: (carried([{ a: { t: 'move', at: m.at }, tick: m.tick }])[0]!.a as { at: [number, number] }).at }));
      return { ...row, action: { ...batch, moves } as unknown as Action };
    });
    const proof = proveAccount(bundle, { seed: SEED, log, state: OLD_OPENING.account.record.state, ledger: OLD_OPENING.account.goldLedger });
    expect(proof.problems.join('\n')).toContain('the replay does not land on the stored state');
  });

  test('it crosses on its first read: one adapt row holding the state the old server held, and the proof restarts there and passes', async () => {
    const account = await oldServerAccount();
    await crossAndPlayOn(account);
    const row = account.store.actionLog[account.before]!.action as Record<string, unknown>;
    expect(row).toMatchObject({ kind: 'adapt', fromKernel: '0.52.0', toKernel: KERNEL_VERSION, to: bundle.tag });
    // the crossing keeps what the old kernel left: ten berries and the one on the ground
    expect(unitsOf(account.store.record.state, BERRY)).toBe(10);
    expect(berriesOnGround(account.store.record.state)).toBe(1);
    const proof = proveAccount(bundle, booksOf(account.store, { seed: SEED }));
    expect(proof.problems).toEqual([]);
    expect(proof.provedFrom).toMatchObject({ seq: account.store.actionLog[account.before]!.seq, skipped: account.before });
  });

  test('the player goes on from the cut-short state: a berry put down and picked up again is cut short under today\'s cells too, and the whole log proves', async () => {
    const account = await oldServerAccount();
    await crossAndPlayOn(account);
    const { store, base, clock } = account;
    const wire = new Wire(bundle, base, publicState(store.record.state), clock);
    wire.version = store.record.version;
    const at = store.record.state.player.at;
    await wire.act({ t: 'drop', item: BERRY, qty: 1, at });
    expect(unitsOf(store.record.state, BERRY)).toBe(9);
    await wire.act({ t: 'pickup', item: BERRY, at });
    expect(unitsOf(store.record.state, BERRY)).toBe(10);
    expect(berriesOnGround(store.record.state)).toBe(1);
    expect(proveAccount(bundle, booksOf(store, { seed: SEED })).problems).toEqual([]);
  });

  test('a forged item or forged gold in the stored state of that account is a finding', async () => {
    const account = await oldServerAccount();
    await crossAndPlayOn(account);
    const books = booksOf(account.store, { seed: SEED });
    const richer = structuredClone(books.state);
    richer.player.bag[BERRY] = unitsOf(richer, BERRY) + 1;
    expect(proveAccount(bundle, { ...books, state: richer }).problems.length).toBeGreaterThan(0);
    const gold = structuredClone(books.state);
    gold.player.gold += 1000;
    expect(proveAccount(bundle, { ...books, state: gold }).problems.length).toBeGreaterThan(0);
  });
});

describe('the steps the old bag cut short: a state before, an action, a tick and the old kernel\'s own after-state', () => {
  /** What a state holds of one thing: in the bag, on the ground of its tile, in the pack. */
  const held = (state: State, item: string): number =>
    unitsOf(state, item)
    + Object.values(state.player.ground ?? {}).reduce((n, pile) => n + (pile[item] ?? 0), 0)
    + (state.player.packs ?? []).reduce((n, pack) => n + (pack.items[item] ?? 0), 0);

  test('the four steps are the old kernel\'s own: kernel 0.52.0 before and after, laid out in the old 4 x 3 cells', () => {
    expect(OLD_STEPS.map((fx) => fx.name)).toEqual(['pickup', 'takepack', 'takepack-two-kinds', 'dress']);
    for (const fx of OLD_STEPS) {
      const before = JSON.parse(fx.before) as State;
      const after = JSON.parse(fx.after) as State;
      expect([before.kernel, after.kernel], fx.name).toEqual(['0.52.0', '0.52.0']);
      expect(after.player.layout!.every((entry) => entry.at[0] < 4 && entry.at[1] < 3), fx.name).toBe(true);
      expect(fx.track.length, fx.name).toBeGreaterThan(0);
    }
  });

  for (const fx of OLD_STEPS) {
    test(`${fx.name}: from the same state today's rules put more in the bag than the old kernel did, never less, and nothing is lost`, () => {
      const before = JSON.parse(fx.before) as State;
      const oldAfter = JSON.parse(fx.after) as State;
      const brought = adaptState(bundle, before)!;
      const [now] = carried([{ a: fx.action, tick: fx.tick }]);
      const played = step(bundle, brought, now!.a, fx.tick, { validateTravel: true });
      if (!played.ok) throw new Error(`${fx.name}: today's rules refuse the step: ${played.error}`);
      let more = 0;
      for (const item of fx.track) {
        expect(unitsOf(played.state, item), `${fx.name}: ${item} in the bag`).toBeGreaterThanOrEqual(unitsOf(oldAfter, item));
        // every unit is somewhere: the step moves things, it does not make or lose them
        expect(held(played.state, item), `${fx.name}: ${item} held`).toBe(held(oldAfter, item));
        more += unitsOf(played.state, item) - unitsOf(oldAfter, item);
      }
      expect(more, `${fx.name}: the old bag cut this step short, so today's bag holds more of what it was offered`).toBeGreaterThan(0);
    });

    test(`${fx.name}: the account the old server stored after that step crosses on its next read and proves from the crossing; a replay from the start of the same log cannot`, async () => {
      const after = JSON.parse(fx.after) as State;
      const clock = { now: 1_000_000 + after.tick };
      const store = new MemoryStore(bundle, newState(bundle, SEED), clock.now);
      store.record = { ...store.record, state: after, version: 2, acceptedAt: clock.now, movementAt: after.tick };
      store.actionLog = [
        { seq: 1, action: { t: 'start', starter: 'core/explorer', name: after.player.name }, tick: 0 },
        { seq: 2, action: fx.action, tick: fx.tick },
      ];
      // the purse of the real run these states were taken from, and the grants that paid it
      store.goldLedger = structuredClone(OLD_OPENING.account.goldLedger);
      server = createGameApi({
        bundle,
        store,
        now: () => clock.now,
        resolvePlayerId: async (request: IncomingMessage) => (request.headers.authorization === 'Bearer test' ? PLAYER : undefined),
      });
      const address = await listen(server, 0);
      const account: OldAccount = { store, base: `http://127.0.0.1:${address.port}`, clock, before: 2 };
      // the old rows are the old kernel's: a replay of them from the start does not play (the step's own pile, pack or carcass is not in a fresh game)
      expect(replayAccount(bundle, SEED, store.actionLog).ok, `${fx.name}: the old rows play from the start`).toBe(false);
      await crossAndPlayOn(account);
      const proof = proveAccount(bundle, booksOf(store, { seed: SEED }));
      expect(proof.problems).toEqual([]);
      expect(proof.provedFrom).toMatchObject({ seq: 3, skipped: 2 });
      // what the crossing row holds is the old kernel's own after-state brought to today's content, so the stored state is not another one
      expect(held(store.record.state, fx.track[0]!)).toBe(held(after, fx.track[0]!));
    });
  }
});

test('the wire exposes no chest deposit or player trade for a held branch', () => {
  const item = 'core/burning-branch';
  expect(isAction({ t: 'deposit', chest: 'core/storage-chest', item, qty: 1 })).toBe(false);
  expect(isAction({ t: 'trade', player: 'other', item, qty: 1 })).toBe(false);
});
