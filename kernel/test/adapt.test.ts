/** A save from older content, brought to today's (kernel/src/adapt.ts): the phone and the server run the same rule. */
import { beforeAll, describe, expect, test } from 'vitest';

import { KERNEL_VERSION, adaptState, newState, serialize, step, type Bundle, type State } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;

beforeAll(() => {
  b = loadBundle();
});

function olderWorld(): State {
  const result = step(b, newState(b, 17), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!result.ok) throw new Error(result.error);
  const state = result.state;
  state.content = 'an-older-world';
  state.kernel = '0.0.1';
  state.player.bag['core/no-longer-made'] = 3;
  state.player.journal = [...state.player.journal, 'core/no-longer-made'];
  return state;
}

describe('adaptState', () => {
  test('keeps what still exists, drops what left the content, and takes the bundle tag and the kernel version', () => {
    const saved = olderWorld();
    const adapted = adaptState(b, saved)!;
    expect(adapted.content).toBe(b.tag);
    expect(adapted.kernel).toBe(KERNEL_VERSION);
    expect(adapted.player.bag['core/no-longer-made']).toBeUndefined();
    expect(adapted.player.journal).not.toContain('core/no-longer-made');
    for (const [item, qty] of Object.entries(saved.player.bag)) if (item in b.items) expect(adapted.player.bag[item]).toBe(qty);
    expect(adapted.player.gold).toBe(saved.player.gold);
    // the adapted state plays: step refuses only a state of other content
    expect(step(b, saved, { t: 'eat', item: 'core/berry' }, saved.tick + 1)).toMatchObject({ ok: false, error: 'This save belongs to different game content.' });
    const played = step(b, adapted, { t: 'eat', item: 'core/berry' }, adapted.tick + 1);
    expect(played.ok ? '' : played.error).not.toBe('This save belongs to different game content.');
  });

  test.each([
    ['mended with the keystone', { 'core/fix-the-bridge': 'done' }, ['core/old-bridge']],
    ['still holding the keystone task', { 'core/fix-the-bridge': 'active' }, []],
  ])('a save from before the whole bridge, %s, loads and the opening goes on', (_label, quests, restored) => {
    const saved = olderWorld();
    Object.assign(saved.player.quests, quests);
    saved.player.bag['core/keystone'] = 1;
    saved.player.restored = restored;
    const adapted = adaptState(b, saved)!;
    expect(adapted).toBeDefined();
    // the quest and the stone left the content: nothing of them is kept, and nothing asks for them
    expect(adapted.player.quests['core/fix-the-bridge']).toBeUndefined();
    expect(adapted.player.bag['core/keystone']).toBeUndefined();
    expect(b.quests['core/fix-the-bridge']).toBeUndefined();
    expect(b.resources['core/keystone']).toBeUndefined();
    // a mended bridge stays mended; an unmended one is opened by the first fire's reward, as for a new character
    expect(adapted.player.restored).toEqual(restored);
    expect(b.quests['core/first-fire']!.reward.opens).toContain('core/old-bridge');
    const played = step(b, adapted, { t: 'eat', item: 'core/berry' }, adapted.tick + 1);
    expect(played.ok ? '' : played.error).not.toBe('This save belongs to different game content.');
  });

  test('an item that left the content leaves the ground and the packs too, and what stays there stays whole', () => {
    const saved = olderWorld();
    const p = saved.player;
    const [x, y] = p.at;
    const batches = () => ({ 'core/no-longer-made': [{ qty: 2, until: 900_000 }], 'core/hare-meat': [{ qty: 1, until: 900_000 }] });
    p.ground = { [`${x},${y}`]: { 'core/no-longer-made': 2, 'core/berry': 1 }, '1,1': { 'core/no-longer-made': 1 } };
    p.huntStock = { bag: {}, ground: { [`${x},${y}`]: batches() } };
    p.packs = [
      { id: 1, at: [x, y], items: { 'core/no-longer-made': 2, 'core/hare-meat': 1 }, drops: ['core/hare-meat', 'core/no-longer-made', 'core/no-longer-made'], until: 900_000, batches: batches() },
      { id: 2, at: [x, y], items: { 'core/no-longer-made': 1 }, until: 900_000 },
    ];
    const adapted = adaptState(b, saved)!;
    expect(serialize(adapted)).not.toContain('no-longer-made');
    expect(Object.values(adapted.player.ground!)).toEqual([{ 'core/berry': 1 }]);
    expect(adapted.player.packs).toHaveLength(1);
    expect(adapted.player.packs![0]).toMatchObject({ items: { 'core/hare-meat': 1 }, drops: ['core/hare-meat', null, null] });
    const picked = step(b, adapted, { t: 'pickup', item: 'core/no-longer-made', at: adapted.player.at }, adapted.tick);
    expect(picked).toMatchObject({ ok: false });
  });

  test('is pure: the saved state is left as it was', () => {
    const saved = olderWorld();
    const before = serialize(saved);
    adaptState(b, saved);
    expect(serialize(saved)).toBe(before);
  });

  test('moves ice_grip from its old feet place to hands', () => {
    const bundle = structuredClone(b);
    bundle.items['test/ice-gloves'] = {
      ...structuredClone(bundle.items['core/reed-hat']!),
      id: 'test/ice-gloves',
      name: 'ice gloves',
      wear: { slot: 'hands', trait: 'ice_grip' },
    };
    const saved = olderWorld();
    saved.player.bag['test/ice-gloves'] = 1;
    saved.player.worn.feet = 'test/ice-gloves';
    const adapted = adaptState(bundle, saved)!;
    expect(adapted.player.worn).toMatchObject({ hands: 'test/ice-gloves' });
    expect(adapted.player.worn.feet).toBeUndefined();
  });

  test('gives an outfit piece the save never held once, and never again one it sold or dropped', () => {
    const started = step(b, newState(b, 17), { t: 'start', race: 'core/elf', name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    const outfit = (b.races['core/elf']!.outfit ?? []).map((stack) => stack.item);
    expect(outfit.length).toBeGreaterThan(1);
    const [sold, never] = outfit as [string, string];
    const saved = structuredClone(started.state);
    saved.content = 'an-older-world';
    // one piece was sold or dropped: gone from the bag and its place, still in the journal
    delete saved.player.bag[sold];
    saved.player.worn = Object.fromEntries(Object.entries(saved.player.worn).filter(([, id]) => id !== sold));
    expect(saved.player.journal).toContain(sold);
    // the other came with this version: the save never held it
    delete saved.player.bag[never];
    saved.player.worn = Object.fromEntries(Object.entries(saved.player.worn).filter(([, id]) => id !== never));
    saved.player.journal = saved.player.journal.filter((id) => id !== never);

    const adapted = adaptState(b, saved)!;
    expect(adapted.player.bag[sold]).toBeUndefined();
    expect(adapted.player.bag[never]).toBe(1);
    expect(adapted.player.journal).toContain(never);
    // the next release finds it held, sold or not
    delete adapted.player.bag[never];
    adapted.content = 'a-later-world';
    const later = adaptState(b, adapted)!;
    expect([later.player.bag[sold], later.player.bag[never]]).toEqual([undefined, undefined]);
  });

  test('gives up on a character whose race left the content', () => {
    const saved = olderWorld();
    saved.player.race = 'core/a-race-that-left';
    expect(adaptState(b, saved)).toBeUndefined();
  });
});
