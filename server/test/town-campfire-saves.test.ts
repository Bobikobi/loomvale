/**
 * The town's campfire leaves the map (owner's ruling, 20.12.2026: a campfire stands outside the town). The unlit ring of stones
 * `core/elder-hearth` (tile 13,8, placed in #120 as 13,3) is gone from content/core/map.json. This file answers what a game that already
 * lit or fed it meets on the content without it, as a guest's opening log, a stored state and a quest in progress:
 *
 *  - a stored state is adapted: the bag, the quests and the character stay, and the fire's old row in `player.fires` is a ledger
 *    entry nothing reads (only the "a fire went out" notice walks it), and the state plays on;
 *  - a log that fed the ring still plays: the map lists the ring under `retired_fires`, so a logged `feed` on it replays as it
 *    was (same wood, same burn) in a guest's opening and in an account's proof, while a live `feed` is refused. Measured before
 *    that list existed: with no crossing row after the feed the proof stopped at it ("There is no fire there") and the account could
 *    not post to the boards; with a crossing row that holds the state the rows before it were never played and nothing was lost.
 *
 * The old content is the new one with the ring put back and another tag.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';

import { NO_FIRE, adaptState, newState, noPileAt, serialize, step, widenSeed, type Bundle, type OpeningUpload } from '@game/kernel';

import { proveAccount, replayAccount, replayOpening, takeOpening, type AccountBooks, type LoggedAction } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { LocalPhone, STARTS, playOpening } from './support/phone.js';

const RING = 'core/elder-hearth';
const SEED = widenSeed(77);
const SECRET = [424242, 0x9e3779b9, 0x7f4a7c15, 0xf39cc060] as const;

let now: Bundle;
let old: Bundle;

beforeAll(() => {
  now = loadBundle();
  old = structuredClone(now);
  const ring: Bundle['map']['props'][number] = { id: RING, sprite: 'core/base-kit:props/campfire_unlit', w: 1, h: 1, solid: true, fire: true, x: 13, y: 8 };
  old.map.props.push(ring);
  delete old.map.retired_fires;
  old.tag = `${now.tag}+ring`;
});

/** A guest who played the start, took a log from the oak and fed the ring, on the old content. */
async function fedTheRing(): Promise<LocalPhone> {
  const phone = new LocalPhone(old, SEED);
  await phone.act({ t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
  const [oak] = Object.entries(old.instances).filter(([, i]) => i.source === 'core/oak-trees').sort(([a], [b]) => a.localeCompare(b))[0]!;
  await phone.gather(oak);
  const ring = old.map.props.find((p) => p.id === RING)!;
  await phone.walkNear(ring);
  await phone.act({ t: 'feed', fire: RING, item: 'core/log', at: phone.state.player.at });
  return phone;
}

describe('the ring is out of the new content', () => {
  test('the old content has it and the new one does not', () => {
    expect(now.map.props.some((p) => p.id === RING)).toBe(false);
    // the one fire on the map now is the town's basket (#1602), under its own id; no ring came back
    expect(now.map.props.filter((p) => p.fire === true).map((p) => p.id)).toEqual(['core/town-fire']);
    expect(now.map.retired_fires).toEqual([{ id: RING, x: 13, y: 8, last_content: '0.1.22' }]);
    // a retired id is never given to a prop again (the town fire planned in #1602 gets a new id)
    for (const r of now.map.retired_fires ?? []) expect(now.map.props.some((p) => p.id === r.id)).toBe(false);
  });
});

/** What the phone sends after a release brought its game to the new content: the same log, and the saved state adapted (`adaptState`). */
function uploadAfterRelease(phone: LocalPhone): OpeningUpload {
  const adapted = adaptState(now, phone.state)!;
  return { seed: SEED, log: structuredClone(phone.log), state: serialize(adapted) };
}

describe('a game that fed the ring, on the content without it', () => {
  test('a stored state is adapted whole and plays on', async () => {
    const phone = await fedTheRing();
    const saved = phone.state;
    expect(saved.player.fires[RING]).toBeDefined();
    const adapted = adaptState(now, saved);
    expect(adapted).toBeDefined();
    const a = adapted!;
    expect(a.content).toBe(now.tag);
    // nothing the player holds goes missing (adapt may also hand out an outfit piece this save never held: its own rule, not the ring's)
    for (const [item, qty] of Object.entries(saved.player.bag)) expect(a.player.bag[item] ?? 0).toBeGreaterThanOrEqual(qty);
    expect(a.player.quests).toEqual(saved.player.quests);
    expect(a.player.name).toBe(saved.player.name);
    expect(a.player.gold).toBe(saved.player.gold);
    expect(a.player.race).toBe(saved.player.race);
    expect(a.player.at).toEqual(saved.player.at);
    // it plays on, a few days later, and a live feed of the ring is refused plainly
    const later = saved.player.fires[RING]!.until + 5 * now.params.day_length_ms;
    expect(step(now, a, { t: 'move', at: a.player.at }, Math.max(a.tick, later)).ok).toBe(true);
    const fed = step(now, a, { t: 'feed', fire: RING, item: 'core/log', at: a.player.at }, a.tick + 1000);
    expect(fed).toEqual({ ok: false, error: 'There is no fire there.' });
  });

  test("the long night is not touched: it asks for a fire of one's own and a state mid-way keeps it", async () => {
    expect(now.quests['core/the-long-night']!.steps).toEqual([{ kind: 'tend', fire: 'own' }]);
    const phone = await fedTheRing();
    const saved = structuredClone(phone.state);
    saved.player.quests['core/the-long-night'] = 'active';
    expect(adaptState(now, saved)!.player.quests['core/the-long-night']).toBe('active');
  });

  test('a guest opening that fed the ring replays and is kept on the new content, the same wood spent', async () => {
    const phone = await fedTheRing();
    const played = replayOpening(now, phone.upload());
    expect(typeof played).toBe('object');
    if (typeof played === 'string') return;
    expect(played.state.player.fires[RING]).toEqual(phone.state.player.fires[RING]);
    expect(played.state.player.bag['core/log'] ?? 0).toBe(phone.state.player.bag['core/log'] ?? 0);
    const taken = takeOpening(now, uploadAfterRelease(phone), [...SECRET], 5_000_000);
    expect(taken.kept).toBe(true);
  });

  test('a live feed of the ring is refused, replay or not asked', async () => {
    const phone = await fedTheRing();
    const adapted = adaptState(now, phone.state)!;
    const feed = { t: 'feed', fire: RING, item: 'core/log', at: adapted.player.at } as const;
    expect(step(now, adapted, feed, adapted.tick + 1000)).toEqual({ ok: false, error: 'There is no fire there.' });
    expect(step(now, adapted, feed, adapted.tick + 1000, { validateTravel: true })).toEqual({ ok: false, error: 'There is no fire there.' });
  });

  test('an id that is not retired gets no help from a replay', async () => {
    const phone = await fedTheRing();
    const log = structuredClone(phone.log);
    for (const row of log) if (row.a.t === 'feed') row.a = { ...row.a, fire: 'core/never-was' };
    expect(replayOpening(now, { seed: SEED, log, state: phone.upload().state })).toMatch(/There is no fire there\./);
  });

  test('an opening that never touched the ring replays on the new content as before', async () => {
    const phone = new LocalPhone(now, SEED);
    await playOpening(phone, STARTS[0]);
    const upload = phone.upload();
    expect(typeof replayOpening(now, upload)).toBe('object');
    expect(takeOpening(now, upload, [...SECRET], 5_000_000).kept).toBe(true);
  });
});

describe('an account whose log fed the ring: the proof on the content without it', () => {
  const SECRET_SEED = [...SECRET] as [number, number, number, number];
  const openingRow = (phone: LocalPhone): LoggedAction => ({ seq: 1, tick: 0, action: { kind: 'opening', seed: SEED, log: phone.log } });

  test('the log replays and proves: no crossing row, and one that comes after the release', async () => {
    const phone = await fedTheRing();
    const log: LoggedAction[] = [openingRow(phone), { seq: 2, tick: phone.state.tick, action: { kind: 'adapt', from: old.tag, to: now.tag } }];
    const played = replayAccount(now, SECRET_SEED, log);
    expect(played.ok).toBe(true);
    // the stored state is what the live server holds: the account's state under the old content, brought to the new by the adapt
    const oldPlay = replayAccount(old, SECRET_SEED, [log[0]!]);
    expect(oldPlay.ok).toBe(true);
    if (!oldPlay.ok) return;
    const stored = adaptState(now, oldPlay.replay.state)!;
    const books: AccountBooks = { seed: SECRET_SEED, log, state: stored, ledger: [] };
    expect(proveAccount(now, books).problems).toEqual([]);
  });

  test('with a crossing row that holds the state after the feed, the rows before it are not played at all', async () => {
    const phone = await fedTheRing();
    const log = [openingRow(phone)];
    const oldPlay = replayAccount(old, SECRET_SEED, log);
    expect(oldPlay.ok).toBe(true);
    if (!oldPlay.ok) return;
    const { seed: _seed, ...rest } = oldPlay.replay.state;
    const held = { ...rest, player: { ...rest.player, name: '' } };
    const crossing: LoggedAction = { seq: 2, tick: oldPlay.replay.state.tick, action: { kind: 'adapt', from: old.tag, to: now.tag, state: held } };
    expect(replayAccount(now, SECRET_SEED, [...log, crossing]).ok).toBe(true);
  });

  test('without the retired list the same log stops at the feed (the measured loss: the proof fails, the live game is untouched)', async () => {
    const phone = await fedTheRing();
    const bare = structuredClone(now);
    delete bare.map.retired_fires;
    const played = replayAccount(bare, SECRET_SEED, [openingRow(phone)]);
    expect(played).toEqual({ ok: false, problem: expect.stringMatching(/does not play again: There is no fire there\./) });
  });
});

describe('what a replayed feed of the retired ring leaves and gains', () => {
  const SECRET_SEED = [...SECRET] as [number, number, number, number];

  test('the replayed state is the stored state whole, and the next steps play on it', async () => {
    const phone = await fedTheRing();
    const log: LoggedAction[] = [
      { seq: 1, tick: 0, action: { kind: 'opening', seed: SEED, log: phone.log } },
      { seq: 2, tick: phone.state.tick, action: { kind: 'adapt', from: old.tag, to: now.tag } },
    ];
    const replayed = replayAccount(now, SECRET_SEED, log);
    const lived = replayAccount(old, SECRET_SEED, [log[0]!]);
    expect(replayed.ok && lived.ok).toBe(true);
    if (!replayed.ok || !lived.ok) return;
    // the live game brought its stored state to the new content by the same adapt: the two are the same text, not only "a proof that holds"
    expect(serialize(replayed.replay.state)).toBe(serialize(adaptState(now, lived.replay.state)!));
    // the fire's row is all a fed ring leaves: lit, until, nothing else, and the world has no fire for it to name
    const row = replayed.replay.state.player.fires[RING]!;
    expect(Object.keys(row).sort()).toEqual(['lit', 'until']);
    // and the next steps trip on nothing: a walk, a bite to eat past its burn end, a log set down
    let state = replayed.replay.state;
    const after = row.until + 1000;
    for (const [action, tick] of [
      [{ t: 'move', at: state.player.at }, after],
      [{ t: 'drop', item: 'core/log', qty: 1, at: state.player.at }, after + 1000],
    ] as const) {
      const next = step(now, state, action, tick, { validateTravel: true });
      expect(next.ok, JSON.stringify(next)).toBe(true);
      if (next.ok) state = next.state;
    }
  });

  test('what a feed of the ring gains is what a feed of a live fire gained: one log spent (the spend event), a burn row, the fire event, nothing else', async () => {
    const phone = await fedTheRing();
    // play the opening up to the feed and look at the one step: nothing but the bag's log, the fire row and the busy clock moves
    let state = newState(old, SEED);
    let last = state;
    for (const { a, tick } of phone.log) {
      const r = step(old, state, a, tick);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      last = state;
      state = r.state;
    }
    const events = step(old, last, phone.log[phone.log.length - 1]!.a, phone.log[phone.log.length - 1]!.tick);
    expect(events.ok && events.events.map((e) => e.e)).toEqual(['spend', 'fire']);
    expect((last.player.bag['core/log'] ?? 0) - (state.player.bag['core/log'] ?? 0)).toBe(1);
    expect(state.player.xp).toEqual(last.player.xp);
    expect(state.player.quests).toEqual(last.player.quests);
    expect(state.player.gold).toBe(last.player.gold);
    expect(state.player.hp).toBe(last.player.hp);
    // a replayed feed on the new content gives the same state, tick for tick
    const again = replayOpening(now, phone.upload());
    expect(typeof again).toBe('object');
    if (typeof again === 'string') return;
    expect(again.state.player.fires[RING]).toEqual(state.player.fires[RING]);
    expect(again.state.player.bag).toEqual(state.player.bag);
  });

  test('a log that stood at the ring and did something other than feed replays on the new content', async () => {
    const phone = await fedTheRing();
    // stood beside the ring and set a log down, took it up, ate; none of these reads a fire by place
    const at = phone.state.player.at;
    await phone.act({ t: 'drop', item: 'core/log', qty: 1, at });
    await phone.act({ t: 'pickup', item: 'core/log', at });
    const played = replayOpening(now, phone.upload());
    expect(typeof played).toBe('object');
    if (typeof played === 'string') return;
    expect(played.state.player.bag).toEqual(phone.state.player.bag);
  });

  test('a log laid beside the ring is refused as before: its yard is the town, with the ring and without it', async () => {
    const phone = await fedTheRing();
    const adapted = adaptState(now, phone.state)!;
    const at = adapted.player.at;
    const yard = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [13 + dx, 8 + dy] as [number, number])).filter((t) => t[0] !== at[0] || t[1] !== at[1]);
    for (const tile of yard) {
      const why = noPileAt(now, adapted, tile, at);
      expect(why, `${tile}`).toBeDefined();
      if (tile[0] !== 13 || tile[1] !== 8) expect(why).toBe(noPileAt(old, phone.state, tile, at));
    }
    const beside = yard.find((t) => Math.max(Math.abs(t[0] - at[0]), Math.abs(t[1] - at[1])) === 1 && noPileAt(now, adapted, t, at) === 'town')!;
    const laid = step(now, adapted, { t: 'lay', item: 'core/log', tile: beside, at }, Math.max(adapted.tick, adapted.player.busyUntil));
    expect(laid).toEqual({ ok: false, error: NO_FIRE.town });
  });

  test('the same ring on wild ground: logs laid beside it are kept by the save, light on the new content, and the log replays', async () => {
    const start = async (content: Bundle): Promise<LocalPhone> => {
      const phone = new LocalPhone(content, SEED);
      await phone.act({ t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
      const [oak] = Object.entries(content.instances).filter(([, i]) => i.source === 'core/oak-trees').sort(([a], [b]) => a.localeCompare(b))[0]!;
      while ((phone.state.player.bag['core/log'] ?? 0) < 3) await phone.gather(oak);
      return phone;
    };
    // where the oak is worked from, and two free tiles there that touch each other: one for the ring, one for the logs
    const scout = await start(now);
    const at = scout.state.player.at;
    const free = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [at[0] + dx, at[1] + dy] as [number, number])).filter((t) => noPileAt(now, scout.state, t, at) === undefined);
    const [ring, beside] = free.flatMap((a) => free.map((b) => [a, b] as const)).find(([a, b]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1)!;
    const wildOld = structuredClone(old);
    Object.assign(wildOld.map.props.find((p) => p.id === RING)!, { x: ring[0], y: ring[1] });
    const wildNow = structuredClone(now);
    wildNow.map.retired_fires = [{ id: RING, x: ring[0], y: ring[1], last_content: '0.1.22' }];

    const phone = await start(wildOld);
    expect(phone.state.player.at).toEqual(at);
    await phone.act({ t: 'feed', fire: RING, item: 'core/log', at });
    // the ring's own tile is refused while it stands (its stones are solid), so no log ever holds a lay on it; without the ring it is plain ground
    expect(noPileAt(wildOld, phone.state, ring, at)).toBe('solid');
    expect(noPileAt(wildNow, phone.state, ring, at)).toBeUndefined();
    await phone.act({ t: 'lay', item: 'core/log', tile: beside, at });
    await phone.act({ t: 'lay', item: 'core/log', tile: beside, at });
    const pile = phone.state.player.pile;
    expect(pile).toMatchObject({ at: beside, logs: ['core/log', 'core/log'] });

    const adapted = adaptState(wildNow, phone.state)!;
    // both logs, where they lay; new content ends the walk, so none of them is a find at stake any more (G33)
    expect(adapted.player.outing).toBeNull();
    expect(adapted.player.pile).toEqual({ at: beside, logs: ['core/log', 'core/log'] });
    const lit = step(wildNow, adapted, { t: 'light', at }, Math.max(adapted.tick, adapted.player.busyUntil));
    expect(lit.ok ? lit.state.player.own?.at : lit.error).toEqual(beside);

    const played = replayOpening(wildNow, phone.upload());
    expect(typeof played === 'string' ? played : played.state.player.pile).toEqual(pile);
    expect(typeof played !== 'string' && played.state.player.bag).toEqual(phone.state.player.bag);
    expect(typeof played !== 'string' && played.state.player.fires[RING]).toEqual(phone.state.player.fires[RING]);
  });

  test('fire props are read by `feed` and by fires.ts only (the flame contact, and `fireStandsOn` for the ground of a fire the player makes): a new reader of `fire === true` must come through the retired list too', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(path);
        else if (path.endsWith('.ts')) files.push(path);
      }
    };
    walk(new URL('../../kernel/src', import.meta.url).pathname);
    const readers = files.filter((f) => /\.fire\s*===\s*true|\bp\.fire\b|prop\.fire\b/.test(readFileSync(f, 'utf8'))).map((f) => f.split('/').pop());
    // fires.ts: flame contact (G32) reads the map's live fire props, and a retired fire is no longer a prop, so it hurts nothing and keeps no tile
    expect([...readers].sort()).toEqual(['fires.ts', 'step.ts']);
    const hits = readFileSync(files.find((f) => f.endsWith('/step.ts'))!, 'utf8').split('\n').filter((l) => /\bfire === true/.test(l));
    expect(hits).toHaveLength(1);
    // that one is the feed, which asks the retired list; and the ground rule is the one caller of `fireStandsOn`
    expect(hits[0]).toMatch(/\?\? \(retired &&/);
    const callers = files.filter((f) => /\bfireStandsOn\(bundle, \w+\)/.test(readFileSync(f, 'utf8'))).map((f) => f.split('/').pop());
    expect(callers).toEqual(['own-fire.ts']);
  });
});
