/**
 * The find and riddle steps (GRUNT P-2): a riddle completes on its answer's
 * event and on nothing else. A find with a giver is a bring of one that the
 * hand-in takes; a find with no giver counts once the item is in the journal.
 * A task nobody gave keeps in the bag what it asked to bring or find.
 * A place reward opens a restore that does not open by hand.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import {
  type Bundle,
  type QuestDef,
  type Rect,
  type State,
  hourOf,
  inRect,
  isNight,
  makeWalkable,
  near,
  newState,
  npcTile,
  questSatisfied,
  riddleSlots,
  step,
} from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let base: Bundle;

beforeAll(() => {
  base = loadBundle();
});

const GATE = 'core/ruins-gate';
const DEEP = 'core/ruins-deep';
const GLADE = 'core/west-glade';

function quest(steps: QuestDef['steps']): QuestDef {
  return { id: 'test/q', creator: 'core', title: 'A test', file: 'test.json', summary: 'For the test.', steps, reward: { rep: 0 } };
}

function withQuest(q: QuestDef): Bundle {
  return { ...base, quests: { ...base.quests, [q.id]: q } };
}

/** A started game with every dig level and a trowel in the bag; the test quest starts by itself (no giver). */
function started(bundle: Bundle): State {
  const r = step(bundle, newState(bundle, 11), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  const s = r.state;
  s.player.xp[bundle.verbs.dig] = 1_000_000_000;
  const trowel = Object.values(bundle.items).find((it) => it.tool?.kind === 'trowel');
  if (!trowel) throw new Error('no trowel in the content');
  s.player.bag[trowel.id] = 1;
  return s;
}

function act(bundle: Bundle, s: State, action: Parameters<typeof step>[2], tick: number) {
  const r = step(bundle, s, action, tick);
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** Put the player on a walkable tile next to the target (the kernel checks the tile, not the walk). */
function standNear(bundle: Bundle, s: State, target: Rect, inside = false): [number, number] {
  const walkable = makeWalkable(bundle);
  for (let y = target.y - 1; y <= target.y + target.h; y++) {
    for (let x = target.x - 1; x <= target.x + target.w; x++) {
      const ok = inside ? inRect(x, y, target) : near([x, y], target);
      if (ok && walkable(x, y, s.player)) {
        s.player.at = [x, y];
        return [x, y];
      }
    }
  }
  throw new Error('no walkable tile at the target');
}

function spotOf(bundle: Bundle, treasure: string): [string, Rect] {
  const found = Object.entries(bundle.instances).find(([, i]) => i.source === treasure);
  if (!found) throw new Error(`no dig spot for ${treasure}`);
  return [found[0], { x: found[1].x, y: found[1].y, w: 1, h: 1 }];
}

function slotOf(bundle: Bundle, id: string): Rect {
  const slot = bundle.map.slots.find((s) => s.id === id);
  if (!slot) throw new Error(`no slot ${id}`);
  return slot;
}

/** The first tick at which the valley's hour is `hour` (tick 0 is noon). */
function tickAt(bundle: Bundle, hour: number): number {
  const day = bundle.params.day_length_ms;
  const tick = Math.ceil((((hour - 12 + 24) % 24) * day) / 24) + 1;
  if (hourOf(bundle, tick) !== hour) throw new Error(`tick ${tick} is not hour ${hour}`);
  return tick;
}

describe('a riddle answered by a dig', () => {
  const dug = () => withQuest(quest([{ kind: 'riddle', clue: 'Under the statue that faces the hills.', props: ['core/stone-a'], answer: { kind: 'dig', treasure: GATE } }]));

  test('starts with the game and is not satisfied', () => {
    const b = dug();
    const s = started(b);
    expect(s.player.quests['test/q']).toBe('active');
    expect(questSatisfied(b, s, 'test/q')).toBe(false);
    expect(riddleSlots(b, s).size).toBe(0);
  });

  test('is not solved by a dig elsewhere', () => {
    const b = dug();
    const s = started(b);
    const [spot, rect] = spotOf(b, DEEP);
    const at = standNear(b, s, rect);
    const r = act(b, s, { t: 'dig', spot, grade: 3, at }, 0);
    expect(r.state.player.solved).toEqual([]);
    expect(r.state.player.quests['test/q']).toBe('active');
    expect(r.events.some((e) => e.e === 'riddle')).toBe(false);
  });

  test('is solved by a dig at the named spot, whatever comes up, and the quest closes', () => {
    const b = dug();
    const s = started(b);
    const [spot, rect] = spotOf(b, GATE);
    const at = standNear(b, s, rect);
    const r = act(b, s, { t: 'dig', spot, grade: 0, at }, 0);
    expect(r.events).toContainEqual({ e: 'riddle', quest: 'test/q' });
    expect(r.state.player.quests['test/q']).toBe('done');
    expect(r.state.player.solved).toEqual(['test/q#0']);
  });

  test('replays the same way', () => {
    const b = dug();
    const [spot, rect] = spotOf(b, GATE);
    const one = started(b);
    const two = started(b);
    const at = standNear(b, one, rect);
    standNear(b, two, rect);
    expect(act(b, one, { t: 'dig', spot, grade: 2, at }, 0).state).toEqual(act(b, two, { t: 'dig', spot, grade: 2, at }, 0).state);
  });
});

describe('a riddle answered by a place by night', () => {
  const byNight = () => withQuest(quest([{ kind: 'riddle', clue: 'Where the mist sits like a lid, after dark.', props: ['core/stone-a'], answer: { kind: 'visit', slot: GLADE, at: 'night' } }]));

  test('waits for the night: a visit by day does not solve it, a visit at night does', () => {
    const b = byNight();
    const s = started(b);
    expect(riddleSlots(b, s)).toEqual(new Set([GLADE]));
    const at = standNear(b, s, slotOf(b, GLADE), true);
    expect(isNight(b, 0)).toBe(false);
    const day = act(b, s, { t: 'visit', slot: GLADE, at }, 0);
    expect(day.state.player.visited).toContain(GLADE);
    expect(day.state.player.solved).toEqual([]);
    const night = tickAt(b, 22);
    expect(isNight(b, night)).toBe(true);
    const r = act(b, day.state, { t: 'visit', slot: GLADE, at }, night);
    expect(r.events).toContainEqual({ e: 'riddle', quest: 'test/q' });
    expect(r.state.player.quests['test/q']).toBe('done');
    expect(riddleSlots(b, r.state).size).toBe(0);
  });

  test('a visit to a place already seen still counts when the hour is right', () => {
    const b = byNight();
    const s = started(b);
    s.player.visited = [GLADE];
    const at = standNear(b, s, slotOf(b, GLADE), true);
    const r = act(b, s, { t: 'visit', slot: GLADE, at }, tickAt(b, 3));
    expect(r.state.player.solved).toEqual(['test/q#0']);
    expect(r.events.some((e) => e.e === 'visit')).toBe(false);
  });
});

describe('night for the rules', () => {
  test('starts at noon, so the first dusk falls inside the first session', () => {
    expect(hourOf(base, 0)).toBe(12);
    expect(isNight(base, 0)).toBe(false);
    expect(tickAt(base, 20)).toBeLessThan(base.params.day_length_ms / 2);
  });

  test('runs from 20:00 to 05:00', () => {
    for (const h of [20, 23, 0, 4]) expect(isNight(base, tickAt(base, h))).toBe(true);
    for (const h of [5, 6, 12, 19]) expect(isNight(base, tickAt(base, h))).toBe(false);
  });
});

describe('a find', () => {
  const coin = 'core/old-coin';
  const find = (giver?: string) =>
    withQuest({ ...quest([{ kind: 'find', item: coin, clue: 'Old pottery lies under the gate stones; the coin is in the same rubble.' }]), ...(giver ? { giver } : {}) });

  test('with no giver, counts once the item is in the journal, and takes nothing', () => {
    const b = find();
    const s = started(b);
    s.player.bag[coin] = 2;
    expect(questSatisfied(b, s, 'test/q')).toBe(false);
    // found once is found: sold or eaten since, it still counts
    s.player.journal = [...s.player.journal, coin].sort();
    delete s.player.bag[coin];
    expect(questSatisfied(b, s, 'test/q')).toBe(true);
    s.player.bag[coin] = 2;
    const at = standNear(b, s, slotOf(b, GLADE), true);
    const r = act(b, s, { t: 'visit', slot: GLADE, at }, 0);
    expect(r.state.player.quests['test/q']).toBe('done');
    expect(r.state.player.bag[coin]).toBe(2);
  });

  test('with a giver, is a bring of one that the hand-in takes', () => {
    const b = find('core/elder');
    const s = started(b);
    s.player.quests['test/q'] = 'active';
    s.player.journal = [...s.player.journal, coin].sort();
    expect(questSatisfied(b, s, 'test/q')).toBe(false);
    s.player.bag[coin] = 2;
    expect(questSatisfied(b, s, 'test/q')).toBe(true);
    const [x, y] = npcTile(b, 'core/elder')!;
    const at = standNear(b, s, { x, y, w: 1, h: 1 });
    const r = act(b, s, { t: 'turnin', quest: 'test/q', at }, 0);
    expect(r.state.player.quests['test/q']).toBe('done');
    expect(r.state.player.bag[coin]).toBe(1);
  });

  test('a bring nobody gave keeps what it asked for in the bag', () => {
    const b = withQuest(quest([{ kind: 'bring', item: coin, qty: 2 }]));
    const s = started(b);
    s.player.bag[coin] = 2;
    const at = standNear(b, s, slotOf(b, GLADE), true);
    const r = act(b, s, { t: 'visit', slot: GLADE, at }, 0);
    expect(r.state.player.quests['test/q']).toBe('done');
    expect(r.state.player.bag[coin]).toBe(2);
  });
});

describe('a place reward', () => {
  const ARCH = 'core/arch-way';
  const opener = () => withQuest({ ...quest([{ kind: 'visit', slot: GLADE }]), reward: { rep: 0, opens: [ARCH] } });

  test('a restore with no inputs and no work does not open by hand', () => {
    const { work: _, ...shut } = base.restores[ARCH]!;
    const b = { ...base, restores: { ...base.restores, [ARCH]: shut } };
    const s = started(b);
    const at = standNear(b, s, slotOf(b, ARCH));
    const r = step(b, s, { t: 'restore', restore: ARCH, at }, 0);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('This does not open by hand.');
  });

  test('opens its restore when the quest is done', () => {
    const b = opener();
    const s = started(b);
    const at = standNear(b, s, slotOf(b, GLADE), true);
    const r = act(b, s, { t: 'visit', slot: GLADE, at }, 0);
    expect(r.state.player.quests['test/q']).toBe('done');
    expect(r.state.player.restored).toContain(ARCH);
    expect(r.events).toContainEqual({ e: 'restore', restore: ARCH });
  });

  test('a place already open stays open once, with no second event', () => {
    const b = opener();
    const s = started(b);
    s.player.restored = [...s.player.restored, ARCH].sort();
    const at = standNear(b, s, slotOf(b, GLADE), true);
    const r = act(b, s, { t: 'visit', slot: GLADE, at }, 0);
    expect(r.state.player.quests['test/q']).toBe('done');
    expect(r.state.player.restored.filter((id) => id === ARCH)).toHaveLength(1);
    expect(r.events.some((e) => e.e === 'restore')).toBe(false);
  });
});
