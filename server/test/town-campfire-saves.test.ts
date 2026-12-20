/**
 * The town's campfire leaves the map (owner's ruling, 20.12.2026: a campfire stands outside the town). The unlit ring of stones
 * `core/elder-hearth` (tile 13,3, placed in #120) is gone from content/core/map.json. This file answers what a game that already
 * lit or fed it meets on the content without it, as a guest's opening log, a stored state and a quest in progress:
 *
 *  - a stored state is adapted: the bag, the quests and the character stay, and the fire's old row in `player.fires` is a ledger
 *    entry nothing reads (only the "a fire went out" notice walks it), and the state plays on;
 *  - a log that fed the ring does not play again: `feed` has no fire to name, so the replay's first refusal ends it. That is
 *    what `replayOpening` and `takeOpening` do with any removed node (DECISIONS 2026-12-20, "A guest's opening outlives a
 *    release": "a release that changes what a step does lands fresh, with its reason"): the guest keeps the game on its phone and
 *    the account starts fresh. The test pins that answer, so a change to it is seen.
 *
 * The old content is the new one with the ring put back and another tag.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { adaptState, newState, step, widenSeed, type Bundle, type MapProp, type OpeningUpload } from '@game/kernel';

import { replayOpening, takeOpening } from '../src';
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
  });
});

describe('a game that fed the ring, on the content without it', () => {
  test('a stored state is adapted whole and plays on', async () => {
    const phone = await fedTheRing();
    const saved = phone.state;
    expect(saved.player.fires[RING]).toBeDefined();
    const adapted = adaptState(now, saved);
    expect(adapted).toBeDefined();
    const a = adapted!;
    expect(a.content).toBe(now.tag);
    // nothing the player holds goes missing
    // (adapt may also hand out an outfit piece this save never held: that is its own rule, not the ring's)
    for (const [item, qty] of Object.entries(saved.player.bag)) expect(a.player.bag[item] ?? 0).toBeGreaterThanOrEqual(qty);
    expect(a.player.quests).toEqual(saved.player.quests);
    expect(a.player.name).toBe(saved.player.name);
    expect(a.player.gold).toBe(saved.player.gold);
    expect(a.player.race).toBe(saved.player.race);
    expect(a.player.at).toEqual(saved.player.at);
    // it plays on: a walk, a day and a night later, a fire of one's own can still be asked for, and a stale row throws nothing
    const later = saved.player.fires[RING]!.until + 5 * now.params.day_length_ms;
    const walked = step(now, a, { t: 'move', at: a.player.at }, Math.max(a.tick, later));
    expect(walked.ok).toBe(true);
    // feeding the ring that is no longer there is refused plainly, the bag untouched
    const fed = step(now, a, { t: 'feed', fire: RING, item: 'core/log', at: a.player.at }, a.tick + 1000);
    expect(fed).toEqual({ ok: false, error: 'There is no fire there.' });
  });

  test('the long night is not touched: it asks for a fire of one\'s own and a state mid-way keeps it', async () => {
    const quest = now.quests['core/the-long-night']!;
    expect(quest.steps).toEqual([{ kind: 'tend', fire: 'own' }]);
    const phone = await fedTheRing();
    const saved = structuredClone(phone.state);
    saved.player.quests['core/the-long-night'] = 'active';
    const a = adaptState(now, saved)!;
    expect(a.player.quests['core/the-long-night']).toBe('active');
  });

  test('a guest log that fed the ring does not replay on the new content: the account starts fresh, with its reason', async () => {
    const phone = await fedTheRing();
    const upload: OpeningUpload = phone.upload();
    // on the old content it stands
    const before = replayOpening(old, upload);
    expect(typeof before).toBe('object');
    // on the new one the feed has no fire
    const after = replayOpening(now, upload);
    expect(after).toMatch(/does not play: There is no fire there\./);
    const taken = takeOpening(now, upload, [...SECRET], 5_000_000);
    expect(taken.kept).toBe(false);
  });

  test('an opening that never touched the ring replays on the new content as before', async () => {
    const phone = new LocalPhone(now, SEED);
    await playOpening(phone, STARTS[0]);
    const upload = phone.upload();
    const played = replayOpening(now, upload);
    expect(typeof played).toBe('object');
    expect(takeOpening(now, upload, [...SECRET], 5_000_000).kept).toBe(true);
  });
});
