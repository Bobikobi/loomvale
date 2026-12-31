/**
 * A reward that finds no room is never lost (DECISIONS.md, 2026-10-10, "A full bag": a quest's reward that does not fit
 * waits with its giver). What no giver hands over (the sea) lies on the player's tile, as a dressed animal's goods do.
 * A bag a giver hands to a bare back is hung there and asks no place.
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
    expect(step(bundle, s, { t: 'turnin', quest, at }, 0)).toEqual({ ok: false, error: 'Your bag is full: no room for the dry branch.' });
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
    expect(step(logs, s, { t: 'turnin', quest, at }, 0)).toEqual({ ok: false, error: 'No room for the log. Make room in your bag first.' });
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

/** What a first day leaves a player with: the hands of the painted nightly run that found the satchel refused (27.12). */
const FIRST_DAY: Record<string, number> = { 'core/axe': 1, 'core/walking-staff': 1, 'core/herb': 2, 'core/log': 1, 'core/bellberry': 2, 'core/trowel': 1, 'core/sunleaf': 1, 'core/pottery-shard': 7, 'core/old-coin': 1 };

function handIn(s: State, quest: string, at: Tile, of: Bundle = bundle) {
  return step(of, s, { t: 'turnin', quest, at }, 0);
}

describe('the first bag as a reward', () => {
  const quest = 'core/a-whole-one';

  test('a whole bowl is handed in with full hands, and Pell\'s satchel is on her back', () => {
    const { s, at } = atGiver(quest);
    s.player.bag['core/whole-bowl'] = 1;
    fillCells(s);
    const r = handIn(s, quest, at);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.player.worn.back).toBe('core/satchel');
    expect(r.state.player.bag['core/satchel']).toBe(1);
  });

  test('with a bag already on her back the satchel waits like any reward, and is named', () => {
    const { s, at } = atGiver(quest);
    s.player.bag['core/frame-pack'] = 1;
    s.player.worn.back = 'core/frame-pack';
    s.player.bag['core/whole-bowl'] = 1;
    fillCells(s);
    const before = serialize(s);
    expect(handIn(s, quest, at)).toEqual({ ok: false, error: expect.stringMatching(/no room for the satchel/i) });
    expect(serialize(s)).toBe(before);
  });
});

describe('a refused hand-in is mended by laying one thing down', () => {
  const quest = 'core/something-warm';
  const logs = (): Bundle => {
    const def = bundle.quests[quest]!;
    return { ...bundle, quests: { ...bundle.quests, [quest]: { ...def, reward: { ...def.reward, items: [{ item: 'core/log', qty: 1 }] } } } };
  };
  const drop = (s: State, item: string, qty = 1): State => {
    const r = step(bundle, s, { t: 'drop', item, qty, at: s.player.at }, 0);
    if (!r.ok) throw new Error(r.error);
    return r.state;
  };

  test('short of places: the line says so, and with a log laid down the same press hands in', () => {
    const { s, at } = atGiver(quest);
    s.player.made['core/herb-stew'] = 1;
    s.player.bag['core/log'] = 1;
    fillCells(s);
    expect(handIn(s, quest, at, logs())).toEqual({ ok: false, error: 'Your bag is full: no room for the log.' });
    expect(handIn(drop(s, 'core/log'), quest, at, logs()).ok).toBe(true);
  });

  test('short of weight: the line says so, and with the two branches\' weight laid down the same press hands in', () => {
    const { s, at } = atGiver(quest);
    s.player.made['core/herb-stew'] = 1;
    s.player.bag['core/branch'] = loadMax(bundle, s) - loadWeight(bundle, s);
    expect(handIn(s, quest, at)).toEqual({ ok: false, error: 'Too heavy to take the dry branch. Lighten your load first.' });
    // the reward is two branches, so one laid down is not yet enough
    expect(handIn(drop(s, 'core/branch'), quest, at).ok).toBe(false);
    expect(handIn(drop(s, 'core/branch', 2), quest, at).ok).toBe(true);
  });
});

test('every task with a reward is handed in by a player who holds what it asks and a first day\'s things', () => {
  const tasks = Object.values(bundle.quests).filter((q) => q.giver !== undefined && (q.reward.items ?? []).length > 0);
  expect(tasks.length).toBeGreaterThan(3);
  const refused: string[] = [];
  for (const q of tasks) {
    const { s, at } = atGiver(q.id);
    for (const [item, qty] of Object.entries(FIRST_DAY)) s.player.bag[item] = (s.player.bag[item] ?? 0) + qty;
    // what the task has her hold is what it takes back; its other steps (a night kept, a place seen) ask no room
    const carried = q.steps.filter((st) => st.kind === 'bring' || st.kind === 'find');
    for (const st of carried) s.player.bag[st.item] = (s.player.bag[st.item] ?? 0) + (st.kind === 'bring' ? st.qty : 1);
    const of: Bundle = { ...bundle, quests: { ...bundle.quests, [q.id]: { ...q, steps: carried } } };
    let r = handIn(s, q.id, at, of);
    if (!r.ok) {
      // Pin the core refusals so contributors can add quests whose rewards need room too.
      if (q.id.startsWith('core/')) refused.push(`${q.id}: ${r.error}`);
      // one thing laid down, and the same press hands in
      const laid = step(of, s, { t: 'drop', item: 'core/walking-staff', qty: 1, at: s.player.at }, 0);
      if (laid.ok) r = handIn(laid.state, q.id, at, of);
      expect(r.ok, q.id).toBe(true);
      if (!r.ok) continue;
    }
    for (const stack of q.reward.items!) expect(r.state.player.bag[rewardItem(bundle, r.state.player.pocket, stack)] ?? 0, q.id).toBeGreaterThanOrEqual(stack.qty);
  }
  // a second long staff does not go in beside a first day's: that one waits with its giver until the player makes room
  expect(refused).toEqual(['core/three-fruits: No room for the walking staff. Make room in your bag first.']);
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
