/**
 * A reward is never lost and never holds up what earned it: what finds no room lies on the player's tile, as a dressed
 * animal's goods do, and a bag a giver hands to a bare back is hung there.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, type Tile, bagCapacity, bagUsed, loadMax, loadWeight, newState, npcTile, placeRoom, rewardItem, seaWindow, serialize, step } from '@game/kernel';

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

/** What lies on the ground under her. */
function under(s: State): Record<string, number> {
  return s.player.ground?.[`${s.player.at[0]},${s.player.at[1]}`] ?? {};
}

function handIn(s: State, quest: string, at: Tile, of: Bundle = bundle): State {
  const r = step(of, s, { t: 'turnin', quest, at }, 0);
  if (!r.ok) throw new Error(`${quest}: ${r.error}`);
  return r.state;
}

describe('a quest reward with no room', () => {
  test('the key to Maru\'s house is at her feet when she carries all she can', () => {
    const quest = 'core/a-coin-for-maru';
    const { s, at } = atGiver(quest);
    s.player.solved = [`${quest}#0`];
    s.player.bag['core/maru-coin'] = 1;
    s.player.bag['core/branch'] = loadMax(bundle, s) - loadWeight(bundle, s) + 1;
    const after = handIn(s, quest, at);
    expect(after.player.quests[quest]).toBe('done');
    expect(under(after)['core/maru-house-key']).toBe(1);
  });

  test('a reward with no place lies at her feet, and the full bag is said', () => {
    const quest = 'core/something-warm';
    const { s, at } = atGiver(quest);
    s.player.made['core/herb-stew'] = 1;
    fillCells(s);
    const def = bundle.quests[quest]!;
    const logs: Bundle = { ...bundle, quests: { ...bundle.quests, [quest]: { ...def, reward: { ...def.reward, items: [{ item: 'core/log', qty: 1 }] } } } };
    const r = step(logs, s, { t: 'turnin', quest, at }, 0);
    if (!r.ok) throw new Error(r.error);
    expect(under(r.state)['core/log']).toBe(1);
    expect(r.events).toContainEqual({ e: 'bag_full', item: 'core/log', qty: 1 });
  });

  test('the room the brought thing leaves counts', () => {
    const quest = 'core/the-south-bank';
    const { s, at } = atGiver(quest);
    s.player.bag['core/moonreed'] = 1;
    fillCells(s);
    expect(handIn(s, quest, at).player.bag['core/first-aid-kit']).toBe(1);
  });
});

describe('the first bag as a reward', () => {
  const quest = 'core/a-whole-one';

  test('a whole bowl is handed in with full hands, and Pell\'s satchel is on her back', () => {
    const { s, at } = atGiver(quest);
    s.player.bag['core/whole-bowl'] = 1;
    fillCells(s);
    const after = handIn(s, quest, at);
    expect(after.player.worn.back).toBe('core/satchel');
    expect(after.player.bag['core/satchel']).toBe(1);
    expect(under(after)['core/satchel']).toBeUndefined();
  });

  test('with a bag already on her back the satchel is hers as another thing: in the hands, or at her feet', () => {
    const { s, at } = atGiver(quest);
    s.player.bag['core/frame-pack'] = 1;
    s.player.worn.back = 'core/frame-pack';
    s.player.bag['core/whole-bowl'] = 1;
    fillCells(s);
    const after = handIn(s, quest, at);
    expect(after.player.worn.back).toBe('core/frame-pack');
    expect((after.player.bag['core/satchel'] ?? 0) + (under(after)['core/satchel'] ?? 0)).toBe(1);
  });
});

/** Every task in the content, so that a new reward cannot refuse its own hand-in. */
describe('every task with a reward is handed in by a player who holds what it asks and has no room left', () => {
  const tasks = () => Object.values(loadBundle().quests).filter((q) => q.giver !== undefined && (q.reward.items ?? []).length > 0);

  test('the content has such tasks', () => {
    expect(tasks().length).toBeGreaterThan(3);
  });

  test('each is done, and each reward is hers or at her feet', () => {
    for (const q of tasks()) {
      const { s, at } = atGiver(q.id);
      // what the task has her hold is what it takes back; the other steps (a night kept, a place seen) ask no room
      const carried = q.steps.filter((st) => st.kind === 'bring' || st.kind === 'find');
      for (const st of carried) s.player.bag[st.item] = (s.player.bag[st.item] ?? 0) + (st.kind === 'bring' ? st.qty : 1);
      const bare: Bundle = { ...bundle, quests: { ...bundle.quests, [q.id]: { ...q, steps: carried } } };
      fillCells(s);
      const after = handIn(s, q.id, at, bare);
      for (const stack of q.reward.items!) {
        const item = rewardItem(bundle, after.player.pocket, stack);
        expect((after.player.bag[item] ?? 0) + (under(after)[item] ?? 0), `${q.id}: ${item}`).toBeGreaterThanOrEqual(stack.qty);
      }
    }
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
