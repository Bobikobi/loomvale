/**
 * A reward that finds no room is never lost (DECISIONS.md, 2026-10-10, "A full bag": a quest's reward that does not fit
 * waits with its giver). What no giver hands over (the sea) lies on the player's tile, as a dressed animal's goods do.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, type Tile, bagCapacity, bagUsed, loadMax, loadWeight, newState, npcTile, placeRoom, seaWindow, serialize, step } from '@game/kernel';

import { bfsNear, loadBundle } from '../../tools/test/helpers/world.js';

let bundle: Bundle;

beforeAll(() => {
  bundle = loadBundle();
});

function started(): State {
  const r = step(bundle, newState(bundle, 5), { t: 'start', race: 'core/human', name: '' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** A character beside a quest's giver with the quest open. */
function atGiver(quest: string): { s: State; at: Tile } {
  const s = started();
  const [x, y] = npcTile(bundle, bundle.quests[quest]!.giver!)!;
  const at = bfsNear(bundle, s.player, s.player.at, { x, y, w: 1, h: 1 })!.at(-1)!;
  s.player.at = at;
  s.player.quests[quest] = 'active';
  return { s, at };
}

/** The bag up to its last cell with a weightless thing, then to its last weight with branches when asked. */
function fillCells(s: State): void {
  while (placeRoom(bundle, s, 'core/sunleaf') > 0) s.player.bag['core/sunleaf'] = (s.player.bag['core/sunleaf'] ?? 0) + placeRoom(bundle, s, 'core/sunleaf');
}

describe('a quest reward with no room', () => {
  test('the key to Maru\'s house waits with Maru while the character carries all they can, and comes when there is room', () => {
    const quest = 'core/a-coin-for-maru';
    const { s, at } = atGiver(quest);
    s.player.solved = [`${quest}#0`];
    s.player.bag['core/maru-coin'] = 1;
    s.player.bag['core/branch'] = loadMax(bundle, s) - loadWeight(bundle, s);
    expect(loadWeight(bundle, s)).toBe(loadMax(bundle, s));
    const before = serialize(s);
    expect(step(bundle, s, { t: 'turnin', quest, at }, 0)).toEqual({ ok: false, error: expect.stringMatching(/heav/) });
    expect(serialize(s)).toBe(before);

    s.player.bag['core/branch']! -= 1;
    const r = step(bundle, s, { t: 'turnin', quest, at }, 0);
    expect(r.ok && r.state.player.bag['core/maru-house-key']).toBe(1);
    expect(r.ok && r.state.player.quests[quest]).toBe('done');
  });

  test('a bag with no free cell keeps the task open, and what was brought stays in the bag', () => {
    const quest = 'core/something-warm';
    const { s, at } = atGiver(quest);
    s.player.made['core/herb-stew'] = 1;
    fillCells(s);
    expect(placeRoom(bundle, s, 'core/branch')).toBe(0);
    expect(step(bundle, s, { t: 'turnin', quest, at }, 0)).toEqual({ ok: false, error: 'Your bag is full.' });
  });

  test('a bag with a free cell the reward does not fit names the reward, as every other gain does', () => {
    const quest = 'core/something-warm';
    const { s, at } = atGiver(quest);
    s.player.made['core/herb-stew'] = 1;
    fillCells(s);
    for (let n = s.player.bag['core/sunleaf']!; bagUsed(bundle, s) >= bagCapacity(bundle, s) && n > 0; n--) s.player.bag['core/sunleaf']! -= 1;
    // a log takes more than the cells one leaf gives back
    const def = bundle.quests[quest]!;
    const logs: Bundle = { ...bundle, quests: { ...bundle.quests, [quest]: { ...def, reward: { ...def.reward, items: [{ item: 'core/log', qty: 1 }] } } } };
    expect(step(logs, s, { t: 'turnin', quest, at }, 0)).toEqual({ ok: false, error: 'No room for the log.' });
  });

  test('the room the brought thing leaves counts', () => {
    const quest = 'core/the-south-bank';
    const { s, at } = atGiver(quest);
    s.player.bag['core/moonreed'] = 1;
    fillCells(s);
    const r = step(bundle, s, { t: 'turnin', quest, at }, 0);
    expect(r.ok && r.state.player.bag['core/first-aid-kit']).toBe(1);
  });
});

test('what the sea gives a full bag lies on the tile the boat left from', () => {
  const passage = bundle.passages['core/bay-crossing']!;
  const event = passage.events.findIndex((e) => e.act.kind !== 'bring' && e.act.kind !== 'riddle' && e.act.kind !== 'tend' && (e.reward.items ?? []).length > 0);
  const [gift] = passage.events[event]!.reward.items!;
  const s = started();
  fillCells(s);
  s.player.aboard = { passage: passage.id, segment: seaWindow(passage, passage.events[event]!).first, event, answers: 0, answeredAt: -1, outcome: 'open' };
  const r = step(bundle, s, { t: 'answer' }, 0);
  if (!r.ok) throw new Error(r.error);
  const [x, y] = r.state.player.at;
  expect((r.state.player.bag[gift!.item] ?? 0) + (r.state.player.ground?.[`${x},${y}`]?.[gift!.item] ?? 0)).toBe(gift!.qty);
});

describe('the first bag as a reward', () => {
  /** What a first day leaves in the hands after digging the collapsed hall for the bowl. */
  const firstDay = { 'core/axe': 1, 'core/walking-staff': 1, 'core/herb': 2, 'core/log': 1, 'core/bellberry': 2, 'core/trowel': 1, 'core/sunleaf': 1, 'core/pottery-shard': 7, 'core/old-coin': 1, 'core/whole-bowl': 1 };

  test('a whole bowl is handed in with a first day\'s things in the hands, and Pell\'s satchel is hers', () => {
    const quest = 'core/a-whole-one';
    const { s, at } = atGiver(quest);
    Object.assign(s.player.bag, firstDay);
    const r = step(bundle, s, { t: 'turnin', quest, at }, 0);
    expect(r.ok ? 'handed in' : r.error).toBe('handed in');
    expect(r.ok && r.state.player.bag['core/satchel']).toBe(1);
  });
});
