/**
 * The town's campfire leaves the map (owner's ruling, 20.12.2026: a campfire stands outside the town). The unlit ring of stones
 * `core/elder-hearth` (tile 13,3, placed in #120) is gone from content/core/map.json. This file answers what a game that already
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
import { beforeAll, describe, expect, test } from 'vitest';

import { adaptState, newState, serialize, step, widenSeed, type Bundle, type MapProp, type OpeningUpload } from '@game/kernel';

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
  const ring: MapProp = { id: RING, sprite: 'core/base-kit:props/campfire_unlit', w: 1, h: 1, solid: true, fire: true, x: 13, y: 3 };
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
    expect(now.map.props.some((p) => p.fire === true)).toBe(false);
    expect(now.map.retired_fires).toEqual([{ id: RING, x: 13, y: 3, last_content: '0.1.22' }]);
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
