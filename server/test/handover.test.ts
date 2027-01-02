/**
 * The opening handover (NEXT 18 d): what the phone played before the account existed is played again on
 * the server, and kept only when every step plays under the server's rules and lands on the phone's state.
 *
 * Each opening below is captured from `LocalPhone`, which plays the server tests' opening script the way
 * the demo plays it: the phone's own kernel under the phone's own seed, no travel check, every step kept.
 * A forged opening is that capture with one thing changed, so each refusal names the one change.
 */
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import type { IncomingMessage, Server } from 'node:http';

import { KERNEL_VERSION, BURNING_BRANCH, LEGACY_STARTERS, OPENING_LOG_MAX, flightRule, makeWalkable, newState, npcTile, publicState, serialize, step, type Action, type Bundle, type OpeningUpload, type Seed, type State, type Tile, widenSeed } from '@game/kernel';

import {
  OPENING_PAY_MAX_MG,
  checkAccount,
  createGameApi,
  listen,
  openingReason,
  proveAccount,
  replayOpening,
  takeOpening,
  type AccountBooks,
  type Handover,
} from '../src';
import { openingQuests } from '../../tools/src/play.js';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { LocalPhone, MemoryStore, PLAYER, STARTS, Wire, playOpening, type Start } from './support/phone.js';

import { torchWalk } from './support/town-torch';

/** The phone's key: the demo draws under it, and the account never plays under it again. */
const PHONE_SEED: Seed = widenSeed(77);
/** The key the server gives the account: its own, and nobody else's, all 128 bits of it. */
const SECRET_SEED: Seed = [424242, 0x9e3779b9, 0x7f4a7c15, 0xf39cc060];
const NOW = 5_000_000;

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

async function captured(start: Start = STARTS[0]): Promise<{ phone: LocalPhone; upload: OpeningUpload }> {
  const phone = new LocalPhone(bundle, PHONE_SEED);
  await playOpening(phone, start);
  return { phone, upload: phone.upload() };
}

/** Play an edited log on the phone's own kernel, as a phone that played it would have ended. */
function phonePlays(log: OpeningUpload['log']): string {
  let state = newState(bundle, PHONE_SEED);
  for (const { a, tick } of log) {
    const result = step(bundle, state, a, tick);
    if (!result.ok) throw new Error(`The phone refused ${JSON.stringify(a)}: ${result.error}`);
    state = result.state;
  }
  return serialize(state);
}

function expectFresh(handover: Handover, problem: RegExp): void {
  expect(handover.kept).toBe(false);
  if (handover.kept) return;
  expect(handover.problem).toMatch(problem);
  // nothing of the upload is kept: the account begins before the start, under its own seed
  expect(serialize(handover.record.state)).toBe(serialize(newState(bundle, SECRET_SEED)));
}

function kept(handover: Handover): Extract<Handover, { kept: true }> {
  if (!handover.kept) throw new Error(`The opening was not kept: ${handover.problem}`);
  return handover;
}

/** The account's books as the sign-up writes them: the opening's row, its gold rows, and the state. */
function booksAfter(handover: Extract<Handover, { kept: true }>): AccountBooks {
  return { seed: SECRET_SEED, log: [{ seq: 1, action: handover.opening, tick: handover.tick }], state: handover.record.state, ledger: handover.gold };
}

/** The quests the opening runs through: each start's own task, and the chain up to the arch at night. */
function openingGoldMg(): number {
  const ids = openingQuests(bundle);
  const seen = new Set<string>();
  const queue = ['core/the-night-arch'];
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...(bundle.quests[id]?.requires ?? []));
  }
  return [...new Set([...ids, ...seen])].reduce((total, id) => total + (bundle.quests[id]?.reward?.gold_mg ?? 0), 0);
}

describe('the opening handover (NEXT 18 d)', () => {
  test.each(STARTS.map((start) => [start.starter, start] as const))(
    '%s: a captured opening replays to the same state, and the account plays on under its own seed',
    async (_starter, start) => {
      const { phone, upload } = await captured(start);
      const handover = kept(takeOpening(bundle, upload, SECRET_SEED, NOW));
      expect(serialize(handover.record.state)).toBe(serialize({ ...phone.state, seed: SECRET_SEED }));
      expect(handover.record.state.player.race).toBe(LEGACY_STARTERS[start.starter]!.race);
      expect(handover.opening).toEqual({ kind: 'opening', seed: PHONE_SEED, log: upload.log });
      expect(handover.tick).toBe(phone.state.tick);
      // the bridge's purse, the berry and the log: the opening's grants, each with the step that paid it
      expect(handover.gold.reduce((total, row) => total + row.deltaMg, 0)).toBe(phone.state.player.gold);
      expect(handover.gold).toHaveLength(3);
    },
  );

  test('a name that is taken costs nothing: the opening is kept under the account\'s name, the state and every book', async () => {
    const { phone, upload } = await captured();
    expect(phone.state.player.name).toBe('Tess');
    // the same name, or no account name, leaves the phone's log as it was sent
    expect(kept(takeOpening(bundle, upload, SECRET_SEED, NOW, undefined, 'Tess')).opening.log).toEqual(upload.log);
    expect(kept(takeOpening(bundle, upload, SECRET_SEED, NOW)).opening.log).toEqual(upload.log);
    // another name, or the same in another case (the stored name is the one the world shows), is written where the old one stood
    for (const name of ['Wren', 'tess', 'A b-c_9 Z']) {
      const sent = structuredClone(upload);
      const handover = kept(takeOpening(bundle, sent, SECRET_SEED, NOW, undefined, name));
      expect(sent, 'the upload is not written to').toEqual(upload);
      // the name is the only thing that differs from what the phone played
      expect(serialize(handover.record.state)).toBe(serialize({ ...phone.state, seed: SECRET_SEED, player: { ...phone.state.player, name } }));
      expect(handover.opening.log).toEqual(upload.log.map((entry, index) => (index === 0 ? { ...entry, a: { ...entry.a, name } } : entry)));
      expect(checkAccount(bundle, booksAfter(handover))).toEqual([]);
      // the name the phone played under stands nowhere in what the account keeps
      expect(JSON.stringify(handover)).not.toContain('Tess');
      // the line the sign-up logs names no one
      expect(openingReason(handover)).toBe('opening kept (compare: same)');
    }
  });

  test('a name cut at the stone is changed where it was cut, and the start that left it empty stays empty', async () => {
    const phone = new LocalPhone(bundle, PHONE_SEED);
    await phone.act({ t: 'start', starter: STARTS[0].starter, name: '' }, 0);
    await phone.act({ t: 'carve', name: 'Wanderer' }, 0);
    const handover = kept(takeOpening(bundle, phone.upload(), SECRET_SEED, NOW, undefined, 'Wren'));
    expect(handover.opening.log.map((entry) => entry.a)).toMatchObject([{ t: 'start', name: '' }, { t: 'carve', name: 'Wren' }]);
    expect(handover.record.state.player.name).toBe('Wren');
    expect(checkAccount(bundle, booksAfter(handover))).toEqual([]);
  });

  test('where a start pays starting gold, its gold row carries the account\'s name too, and the books prove', async () => {
    const paying: Bundle = { ...bundle, params: { ...bundle.params, starting_gold_mg: 5_000 } };
    const phone = new LocalPhone(paying, PHONE_SEED);
    await phone.act({ t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
    const handover = kept(takeOpening(paying, phone.upload(), SECRET_SEED, NOW, undefined, 'Wren'));
    expect(handover.gold).toMatchObject([{ deltaMg: 5_000, fund: 'bound', action: { t: 'start', name: 'Wren' } }]);
    expect(checkAccount(paying, booksAfter(handover))).toEqual([]);
  });

  test('a name the sign-up would refuse is not written into an opening', async () => {
    const { upload } = await captured();
    for (const name of ['', '   ', 'x'.repeat(17), 'Wren!', 'W\nren', ' Wren', 'Wren ']) {
      expectFresh(takeOpening(bundle, upload, SECRET_SEED, NOW, undefined, name), /^the account's name is not one a sign-up takes$/);
    }
  });

  test('the change of name proves nothing else: a forged opening is refused under a new name as under its own', async () => {
    const { upload } = await captured();
    const state = JSON.parse(upload.state) as State;
    // the phone's copy already claims the new name, which its log never gave: the compare comes before the change
    const claimed = serialize({ ...state, player: { ...state.player, name: 'Wren' } });
    expectFresh(takeOpening(bundle, { ...upload, state: claimed }, SECRET_SEED, NOW, undefined, 'Wren'), /does not land on the phone's state/);
    const richer = serialize({ ...state, player: { ...state.player, gold: state.player.gold + 1 } });
    expectFresh(takeOpening(bundle, { ...upload, state: richer }, SECRET_SEED, NOW, undefined, 'Wren'), /does not land on the phone's state/);
    // a phone cannot ask for a name beside its log
    expectFresh(takeOpening(bundle, { ...upload, name: 'Wren' }, SECRET_SEED, NOW, undefined, 'Wren'), /nothing else/);
  });

  test('the name changes at the hand-over and never again: a name changed afterwards, in the log, the state or by one more row, fails the proof', async () => {
    const { upload } = await captured();
    const handover = kept(takeOpening(bundle, upload, SECRET_SEED, NOW, undefined, 'Wren'));
    const books = booksAfter(handover);
    const renamed = (name: string) => handover.opening.log.map((entry, index) => (index === 0 ? { ...entry, a: { ...entry.a, name } as Action } : entry));
    const row = { seq: 1, action: { ...handover.opening, log: renamed('Mallory') }, tick: handover.tick };
    const state = { ...books.state, player: { ...books.state.player, name: 'Mallory' } };
    expect(checkAccount(bundle, { ...books, log: [row] }).join()).toMatch(/does not land on the stored state/);
    expect(checkAccount(bundle, { ...books, state }).join()).toMatch(/does not land on the stored state/);
    // a second opening, a second start and a second carve are no way to it either
    const more = (action: unknown) => checkAccount(bundle, { ...books, log: [...books.log, { seq: 2, action, tick: handover.tick }], state }).join();
    expect(more(row.action)).toMatch(/only as the first row/);
    expect(more({ t: 'start', starter: STARTS[0].starter, name: 'Mallory' })).toMatch(/already chosen/);
    expect(more({ t: 'carve', name: 'Mallory' })).toMatch(/already carved/);
  });

  test('an opening that starts as a word every object answers to begins afresh, and never throws', () => {
    const upload = { seed: [1, 2, 3, 4], log: [{ a: { t: 'start', race: 'constructor', name: '' }, tick: 0 }], state: 'x' };
    expect(takeOpening(bundle, upload, SECRET_SEED, NOW).kept).toBe(false);
  });

  test('an opening that carved an empty name yet is kept under any account name: the stone\'s line is cut over the wire, held to the account\'s name', async () => {
    const phone = new LocalPhone(bundle, PHONE_SEED);
    await phone.act({ t: 'start', starter: STARTS[0].starter, name: '' }, 0);
    expect(phone.state.player.name).toBe('');
    const handover = kept(takeOpening(bundle, phone.upload(), SECRET_SEED, NOW, undefined, 'Wren'));
    expect(handover.record.state.player.name).toBe('');
  });

  test('a log with one illegal action is refused whole', async () => {
    const { upload } = await captured();
    const at = upload.log.findIndex((entry) => entry.a.t === 'build');
    // the fire built a second time, right after the first: the kernel refuses it, and so does the server
    const log = [...upload.log.slice(0, at + 1), upload.log[at]!, ...upload.log.slice(at + 1)];
    expectFresh(takeOpening(bundle, { ...upload, log }, SECRET_SEED, NOW), new RegExp(`^step ${at + 1} does not play`));
  });

  test('a step the phone took and the server cannot, a jump across the map, is refused whole', async () => {
    // the explorer walks to the glint by the bridge before it digs (on V1, the hand-drawn valley, the glint lies a few tiles from the wake: it was fifteen)
    const { upload } = await captured(STARTS[2]);
    // that walk taken out, and the dig made from where the walk began: the phone checks the travel of a walked
    // tile only, so it digs at once from afar; the server checks the tile of every step. On V1 the glint lies two
    // tiles from the wake, so the walk taken out is the longest run of steps in the opening: the road to the bridge
    let from = 1;
    let best = { from: 0, to: 0 };
    for (let index = 1; index <= upload.log.length; index++) {
      if (index < upload.log.length && upload.log[index]!.a.t === 'move') continue;
      if (index - from > best.to - best.from) best = { from, to: index };
      from = index + 1;
    }
    const task = best.to;
    const walked = best.from;
    expect(task - walked).toBeGreaterThan(4);
    const log = [upload.log[0]!, { a: upload.log[task]!.a, tick: upload.log[walked]!.tick }, ...upload.log.slice(task + 1)];
    const state = phonePlays(log);
    expectFresh(takeOpening(bundle, { ...upload, log, state }, SECRET_SEED, NOW), /^step 1 (walks further|does not play)/);
  });

  test('a log with a tampered coin count falls back to a fresh start', async () => {
    const { upload } = await captured();
    const state = JSON.parse(upload.state) as State;
    const tampered = serialize({ ...state, player: { ...state.player, gold: state.player.gold + 100_000 } });
    expectFresh(takeOpening(bundle, { ...upload, state: tampered }, SECRET_SEED, NOW), /does not land on the phone's state/);
  });

  test('a forged opening that leaves the growth stamp out gets no faster tree: the server stamps it, and the account starts fresh', async () => {
    const { upload } = await captured();
    const log: OpeningUpload['log'] = upload.log.map(({ a, tick }) => {
      if (a.t !== 'gather') return { a, tick };
      const { grow: _, ...unstamped } = a;
      return { a: unstamped, tick };
    });
    expect(log).not.toEqual(upload.log);
    // the state a forger computes: the kernel reads an unstamped gather of a log as the old rule, where the tree is back sooner
    let state = newState(bundle, PHONE_SEED);
    for (const { a, tick } of log) {
      const result = step(bundle, state, a, tick, { replay: true });
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
    expectFresh(takeOpening(bundle, { ...upload, log, state: serialize(state) }, SECRET_SEED, NOW), /does not land on the phone's state/);
  });

  test('a walk faster than the movement time allows is refused, though the phone accepted it', async () => {
    const { upload } = await captured();
    // two tiles the phone itself walked stand side by side, and the log walks between them every 5 ms: the
    // kernel takes each step, and the movement credit (32 tiles, refilled by the time claimed) does not. A
    // step that closes a diagonal pair costs 1414 for the two (the octile walk, G56), so the claim has to be
    // less than the walk's own time for a log this short to run dry.
    const walked = upload.log.filter((entry) => entry.a.t === 'move') as { a: { t: 'move'; at: [number, number] }; tick: number }[];
    const [first, second] = walked;
    if (!first || !second) throw new Error('the captured opening does not walk');
    const [here, there] = [first.a.at, second.a.at];
    const start = upload.log[0]!;
    const log: OpeningUpload['log'] = [start];
    let tick = start.tick;
    for (let i = 0; i < 60; i++) {
      tick += 5;
      log.push({ a: { t: 'move', at: i % 2 === 0 ? there : here }, tick });
    }
    const state = phonePlays(log);
    expectFresh(takeOpening(bundle, { ...upload, log, state }, SECRET_SEED, NOW), /walks further than the time allows/);
  });

  test('a hop over water with no walk credit left is kept from the kernel that charged none, and refused from one that does', async () => {
    const { upload } = await captured();
    const start = upload.log[0]!;
    const woke = step(bundle, newState(bundle, PHONE_SEED), start.a, start.tick);
    if (!woke.ok) throw new Error(woke.error);
    const [x, y] = woke.state.player.at;
    // the wake's own row, laid out for the test: open ground, one tile of water, the far bank
    const { ground, legend } = bundle.map;
    const water = Object.keys(legend).find((k) => legend[k]!.tag === 'water')!;
    const row = ground[y]!;
    const grass = row[x]!;
    const dir = [1, -1].find((d) => [1, 2].every((n) => makeWalkable(bundle)(x + d * n, y, { restored: [], camp: [] })) && makeWalkable(bundle)(x - d, y, { restored: [], camp: [] }))!;
    expect(dir, 'the wake has open ground on both sides').toBeDefined();
    const cells = [...row];
    cells[x + dir] = water;
    cells[x + 2 * dir] = grass;
    const world: Bundle = { ...bundle, map: { ...bundle.map, ground: ground.map((r, i) => (i === y ? cells.join('') : r)) } };
    // two steps spend what a character starts with, and the hop follows at once
    const log: OpeningUpload['log'] = [start, { a: { t: 'move', at: [x - dir, y] }, tick: start.tick + 5 }, { a: { t: 'move', at: [x, y] }, tick: start.tick + 10 }, { a: { t: 'jump', at: [x + 2 * dir, y] }, tick: start.tick + 15 }];
    let state = newState(world, PHONE_SEED);
    for (const { a, tick } of log) {
      const r = step(world, state, a, tick);
      if (!r.ok) throw new Error(r.error);
      state = r.state;
    }
    const from = (kernel: string): OpeningUpload => ({ ...upload, log, state: serialize({ ...state, kernel }) });
    expect(kept(takeOpening(world, from('0.53.0'), SECRET_SEED, NOW)).record.state.player.at).toEqual([x + 2 * dir, y]);
    expectFresh(takeOpening(world, from(state.kernel), SECRET_SEED, NOW), /walks further than the time allows/);
    // a flight over open ground on the slant is of today's kernel alone: an old kernel's name does not make it free
    const slant = ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([dx, dy]): Tile => [x + dx, y + dy]).find((to) => flightRule(bundle, () => true)([x, y], to).ok)!;
    const flown = { ...from('0.53.0'), log: [...log.slice(0, 3), { a: { t: 'jump' as const, at: slant }, tick: start.tick + 15 }] };
    expectFresh(takeOpening(bundle, flown, SECRET_SEED, NOW), /walks further than the time allows/);
  });

  test('a second start, time run backwards, or a log that does not open with a start is refused', async () => {
    const { upload } = await captured();
    const start = upload.log[0]!;
    expectFresh(takeOpening(bundle, { ...upload, log: [start, { a: start.a, tick: 1 }] }, SECRET_SEED, NOW), /starts a second character/);
    const backwards = upload.log.map((entry, index) => (index === 5 ? { ...entry, tick: upload.log[3]!.tick - 1 } : entry));
    expectFresh(takeOpening(bundle, { ...upload, log: backwards }, SECRET_SEED, NOW), /runs time backwards|does not play/);
    expectFresh(takeOpening(bundle, { ...upload, log: upload.log.slice(1) }, SECRET_SEED, NOW), /does not begin with a start/);
  });

  test('an opening over either cap starts fresh: the game time it claims, and the pay it carries', async () => {
    const { phone, upload } = await captured();
    const lastTick = upload.log.at(-1)!.tick;
    kept(takeOpening(bundle, upload, SECRET_SEED, NOW, { timeMs: lastTick, payMg: OPENING_PAY_MAX_MG }));
    expectFresh(takeOpening(bundle, upload, SECRET_SEED, NOW, { timeMs: lastTick - 1, payMg: OPENING_PAY_MAX_MG }), /more than .* ms of game time/);
    // the pay is the purse and what the bag would sell for: a cap at the purse alone refuses a bag with anything in it
    const gold = phone.state.player.gold;
    expect(Object.keys(phone.state.player.bag).length).toBeGreaterThan(0);
    expectFresh(takeOpening(bundle, upload, SECRET_SEED, NOW, { timeMs: lastTick, payMg: gold }), /past the cap of/);
  });

  test("the caps leave an honest opening room: the hour and the pay stand above the content's own opening", async () => {
    // the quests' gold up to the arch at night, which every honest opening is paid in full
    expect(openingGoldMg()).toBeGreaterThan(0);
    expect(OPENING_PAY_MAX_MG).toBeGreaterThanOrEqual(openingGoldMg() + 50_000);
    for (const start of STARTS) {
      const { upload } = await captured(start);
      expect(upload.log.at(-1)!.tick).toBeLessThan(60 * 60 * 1000);
    }
  });

  test(`a log past ${OPENING_LOG_MAX} steps, an unknown field, or a malformed step is refused before anything plays`, async () => {
    const { upload } = await captured();
    const long = [...upload.log, ...Array.from({ length: OPENING_LOG_MAX }, () => upload.log.at(-1)!)];
    expectFresh(takeOpening(bundle, { ...upload, log: long }, SECRET_SEED, NOW), /runs past/);
    expectFresh(takeOpening(bundle, { ...upload, gold: 1 }, SECRET_SEED, NOW), /nothing else/);
    expectFresh(takeOpening(bundle, { ...upload, log: [{ a: { t: 'start' }, tick: -1 }] }, SECRET_SEED, NOW), /^step 0 is not/);
    expectFresh(takeOpening(bundle, undefined, SECRET_SEED, NOW), /no opening was sent/);
    expectFresh(takeOpening(bundle, 'opening', SECRET_SEED, NOW), /nothing else/);
  });

  test('a phone of kernel 0.19 or before sent a 32-bit seed: its opening was drawn under the old draw and starts the account fresh', async () => {
    const { upload } = await captured();
    expectFresh(takeOpening(bundle, { ...upload, seed: 77 }, SECRET_SEED, NOW), /no seed/);
    expectFresh(takeOpening(bundle, { ...upload, seed: [77, 0, 0] }, SECRET_SEED, NOW), /no seed/);
    expectFresh(takeOpening(bundle, { ...upload, seed: [77, 0, 0, 2 ** 32] }, SECRET_SEED, NOW), /no seed/);
    expectFresh(takeOpening(bundle, { ...upload, seed: [77, 0, 0, -1] }, SECRET_SEED, NOW), /no seed/);
  });

  test('the phone\'s key stays the phone\'s: the account plays under its own, and the books keep only the phone\'s', async () => {
    const { upload } = await captured();
    const handover = kept(takeOpening(bundle, upload, SECRET_SEED, NOW));
    expect(handover.record.state.seed).toEqual(SECRET_SEED);
    expect(handover.opening.seed).toEqual(PHONE_SEED);
    expect(JSON.stringify(handover.opening)).not.toContain(String(SECRET_SEED[1]));
    expect(publicState(handover.record.state)).not.toHaveProperty('seed');
  });

  test('books written before kernel 0.20 still replay: an opening row with the phone\'s 32-bit seed widens as a save does', async () => {
    const { upload } = await captured();
    const handover = kept(takeOpening(bundle, upload, SECRET_SEED, NOW));
    // PHONE_SEED is widenSeed(77): the row the old server wrote held the number itself
    const oldRow = { ...handover.opening, seed: 77 };
    const books = { seed: SECRET_SEED, log: [{ seq: 1, action: oldRow, tick: handover.tick }], state: handover.record.state, ledger: handover.gold };
    expect(checkAccount(bundle, books)).toEqual([]);
    expect(checkAccount(bundle, { ...books, log: [{ seq: 1, action: { ...oldRow, seed: 2 ** 32 }, tick: handover.tick }] })).toEqual([
      'seq 1: the opening row holds no seed or log',
    ]);
  });

  test.each(['Tess', 'Wren'])('a kept account proves itself under the name %s: its log, opening first, replays to the stored state after it plays on over the wire', async (name) => {
    const { upload } = await captured(STARTS[2]);
    // the opening carved "Tess": the books replay to the stored state, name and all, under that name and under another
    const handover = kept(takeOpening(bundle, upload, SECRET_SEED, NOW, undefined, name));
    expect(handover.record.state.player.name).toBe(name);

    const clock = { now: NOW };
    const store = new MemoryStore(bundle, newState(bundle, SECRET_SEED), NOW);
    store.record = structuredClone(handover.record);
    server = createGameApi({
      bundle,
      store,
      now: () => clock.now,
      resolvePlayerId: async (request: IncomingMessage) => (request.headers.authorization === 'Bearer test' ? PLAYER : undefined),
    });
    const address = await listen(server, 0);
    const wire = new Wire(bundle, `http://127.0.0.1:${address.port}`, publicState(store.record.state), clock);

    // the walk back to the stall and one more berry: a movement batch and a payment, under the account's seed
    const trader = npcTile(bundle, 'core/trader')!;
    await wire.walkNear({ x: trader[0], y: trader[1], w: 1, h: 1 });
    const buy: Action = { t: 'buy', npc: 'core/trader', item: 'core/berry', qty: 1, at: wire.state.player.at };
    await wire.act(buy);
    expect(store.actionLog.length).toBeGreaterThanOrEqual(2);

    const log = [{ seq: 1, action: handover.opening, tick: handover.tick }, ...store.actionLog];
    const books = { seed: SECRET_SEED, log, state: store.record.state, ledger: [...handover.gold, ...store.goldLedger] };
    expect(checkAccount(bundle, books)).toEqual([]);
    // the same books under the phone's seed do not prove: the account's luck is the server's from the sign-up on
    expect(checkAccount(bundle, { ...books, seed: PHONE_SEED })).not.toEqual([]);
  });
});

test('a 0.75 opening through town keeps its torch and proves after signup', () => {
  const old = torchWalk(bundle, PHONE_SEED, '0.75.0');
  expect(old.state.player.torchLit).toBe('core/torch');
  const upload = { seed: PHONE_SEED, log: old.log, state: serialize(old.state) };
  const replayed = replayOpening(old.bundle, upload);
  if (typeof replayed === 'string') throw new Error(replayed);
  expect(replayed.state.player.torchLit).toBe('core/torch');
  expect(serialize(replayed.state)).toBe(upload.state);
  const handover = kept(takeOpening(old.bundle, upload, SECRET_SEED, NOW));
  expect(handover.via).toBe('same');
  expect(handover.record.state.player.torchLit).toBe('core/torch');
  expect(proveAccount(old.bundle, booksAfter(handover)).problems).toEqual([]);

  const current = torchWalk(bundle, PHONE_SEED, KERNEL_VERSION);
  const fresh = kept(takeOpening(current.bundle, { ...upload, state: serialize(current.state) }, SECRET_SEED, NOW));
  expect(fresh.record.state.player.torchLit).toBeUndefined();
  expectFresh(takeOpening(old.bundle, { ...upload, state: serialize({ ...old.state, kernel: KERNEL_VERSION }) }, SECRET_SEED, NOW), /phone's state/);

  const forged = structuredClone(old.state);
  forged.player.gold += 1;
  expectFresh(takeOpening(old.bundle, { ...upload, state: serialize(forged) }, SECRET_SEED, NOW), /phone's state/);

  const branchLog = old.log.map((entry) => entry.a.t === 'feed' && entry.a.item === 'core/torch'
    ? { ...entry, a: { ...entry.a, item: BURNING_BRANCH } }
    : entry);
  expect(typeof replayOpening(old.bundle, { ...upload, log: branchLog })).toBe('string');
});
