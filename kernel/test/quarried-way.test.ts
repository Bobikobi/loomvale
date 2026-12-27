/**
 * A place opened by the player's own work (`restore.work`, kernel 0.69.0), read on the broken arch (chat:2026-12-26:12852d11f6):
 * by night the four things in its way leave one at a time, from the player's side; by day nothing gives and a line says why.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type GameEvent, type State, type Tile, adaptState, characterLevel, clearedKeys, isNight, makeWalkable, newState, questSatisfied, riddleSlots, serialize, step } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';

const WAY = 'core/arch-way';
const QUEST = 'core/the-night-arch';
const RIDDLE = `${QUEST}#0`;
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/save-kernel-0.52.0-explorer.json', import.meta.url), 'utf8')) as State;

let b: Bundle;
let night: number;
let mouth: Tile;
let north: Tile;
let south: Tile;

beforeAll(() => {
  b = loadBundle();
  const day = b.params.day_length_ms;
  night = Array.from({ length: 48 }, (_, i) => Math.ceil((i * day) / 48)).find((t) => isNight(b, t))!;
  const slot = (id: string) => b.map.slots.find((s) => s.id === id)!;
  const way = slot(WAY);
  mouth = [slot('core/arch-mouth').x, slot('core/arch-mouth').y];
  north = [way.x, way.y];
  south = [way.x + 1, way.y + way.h - 1];
});

/** A started game; `quest` as the arch's own task stands. The tasks before it are done only when it is offered. */
function game(quest?: 'active'): State {
  const r = step(b, newState(b, 11), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  if (quest) {
    r.state.player.quests['core/a-coin-for-maru'] = 'done';
    r.state.player.quests[QUEST] = quest;
  }
  return r.state;
}

function put(s: State, at: Tile): State {
  return { ...s, player: { ...s.player, at: [...at] } };
}

function blow(s: State, at: Tile, tick: number): { state: State; events: GameEvent[]; ms: number } {
  const r = step(b, put(s, at), { t: 'restore', restore: WAY, at }, tick);
  if (!r.ok) throw new Error(r.error);
  const busy = r.events.find((e) => e.e === 'busy');
  return { state: r.state, events: r.events, ms: busy?.e === 'busy' ? busy.ms : 0 };
}

/** The whole work from one tile or more, one unit after another; what stands after each unit, by name. */
function work(s: State, from: Tile[], tick = night): { state: State; events: GameEvent[]; ms: number; gone: string[][] } {
  let at = tick;
  const events: GameEvent[] = [];
  const gone: string[][] = [];
  for (const tile of from) {
    const r = blow(s, tile, at);
    s = r.state;
    at += r.ms;
    events.push(...r.events);
    gone.push(clearedKeys(b.restores, s.player).filter((k) => k.includes('#')).map((k) => k.split('#')[1]!));
  }
  return { state: s, events, ms: at - tick, gone };
}

const four = (at: Tile): Tile[] => [at, at, at, at];
const opened = (events: GameEvent[]): number => events.filter((e) => e.e === 'restore' && e.restore === WAY).length;
const open = (s: State, x: number, y: number): boolean => makeWalkable(b)(x, y, s.player);

describe('by day', () => {
  test('nothing gives, a line says why, and nothing changes', () => {
    const s = put(game('active'), north);
    const before = serialize(s);
    const r = step(b, s, { t: 'restore', restore: WAY, at: north }, 1000);
    expect(r).toEqual({ ok: false, error: 'By day the stones swell and grip each other. Nothing gives.' });
    expect(serialize(s)).toBe(before);
  });

  test('a half-cleared way stays half cleared through the morning, and still does not give', () => {
    const half = work(game(), [north, north]).state;
    const day = night + b.params.day_length_ms / 2;
    expect(isNight(b, day)).toBe(false);
    const r = step(b, put(half, north), { t: 'restore', restore: WAY, at: north }, day);
    expect(r.ok).toBe(false);
    const moved = step(b, half, { t: 'move', at: half.player.at }, day);
    if (!moved.ok) throw new Error(moved.error);
    expect(moved.state.player.quarried).toEqual({ [WAY]: [2, 0] });
  });
});

describe('by night', () => {
  test('from the north the things leave north to south, from the south the other way, and both take the same time', () => {
    const n = work(game(), four(north));
    const s = work(game(), four(south));
    expect(n.gone).toEqual([['old-heap'], ['old-heap', 'north'], ['old-heap', 'north', 'middle'], []]);
    expect(s.gone).toEqual([['south'], ['middle', 'south'], ['north', 'middle', 'south'], []]);
    for (const r of [n, s]) {
      expect(r.state.player.restored).toContain(WAY);
      expect(r.state.player.quarried).toBeUndefined();
      expect(opened(r.events)).toBe(1);
    }
    expect(n.ms).toBe(s.ms);
    expect(n.ms).toBeLessThanOrEqual(10_000);
    expect(n.ms).toBeGreaterThan(9000);
  });

  test('from both sides nothing leaves from behind a thing that still stands', () => {
    const r = work(game(), [north, south, north, south]);
    expect(r.gone).toEqual([['old-heap'], ['old-heap', 'south'], ['old-heap', 'north', 'south'], []]);
    expect(opened(r.events)).toBe(1);
  });

  test('a tile opens with the last thing standing on it, never before and never after, in every order of the two sides', () => {
    const way = b.map.slots.find((s) => s.id === WAY)!;
    const { stages } = b.restores[WAY]!.work!;
    // the tiles that are shut while everything stands: each has something of the way on it
    const shut = Array.from({ length: way.w * way.h }, (_, i): Tile => [way.x + (i % way.w), way.y + Math.floor(i / way.w)]).filter(([x, y]) => !open(game(), x, y));
    expect(shut.length).toBe(6);
    const orders = Array.from({ length: 2 ** stages.length }, (_, n) => stages.map((_, k) => ((n >> k) & 1 ? south : north)));
    const ends = new Set<string>();
    for (const order of orders) {
      let s = game();
      for (const at of order) {
        // one unit after another, each as the one before it ends
        s = work(s, [at], Math.max(night, s.player.busyUntil)).state;
        const gone = s.player.restored.includes(WAY) ? stages.map((st) => `${WAY}#${st.id}`) : clearedKeys(b.restores, s.player);
        const stands = stages.filter((st) => !gone.includes(`${WAY}#${st.id}`));
        for (const [x, y] of shut) {
          const under = stands.some((st) => x >= way.x + st.x && x < way.x + st.x + st.w && y >= way.y + st.y && y < way.y + st.y + st.h);
          expect(open(s, x, y), `${x},${y} with ${stands.map((st) => st.id).join(', ') || 'nothing'} standing`).toBe(!under);
        }
        ends.add(stands.map((st) => st.id).join());
      }
    }
    // the orders are not one order said sixteen times
    expect(ends.size).toBeGreaterThan(stages.length + 1);
  });

  test('a pick makes it faster and wears once, and the work trains digging by its own time', () => {
    const plain = game();
    const dig = b.verbs.dig;
    const before = plain.player.xp[dig] ?? 0;
    const hand = work(plain, four(north));
    expect((hand.state.player.xp[dig] ?? 0) - before).toBe(b.restores[WAY]!.active_ms);
    const pick = Object.values(b.items).find((it) => it.tool?.kind === 'pick' && it.tool.tier === 1 && it.tool.uses !== undefined)
      ?? Object.values(b.items).find((it) => it.tool?.kind === 'hammer' && it.tool.uses !== undefined)!;
    // R9: what speeds work is held back by the character's level, and a first pick's whole help is let through at the third
    const third = (s: State): State => {
      const foraging = b.professions['core/foraging']!;
      s.player.xp['core/foraging'] = foraging.xp_levels[1]! * 1000;
      expect(characterLevel(b, s)).toBe(3);
      return s;
    };
    const armed = third(game());
    armed.player.bag[pick.id] = 1;
    const fast = work(armed, four(north));
    expect(fast.ms).toBeLessThan(work(third(game()), four(north)).ms);
    expect(fast.ms).toBeGreaterThan(8000);
    expect((fast.state.player.wear[pick.id] ?? 0) - (armed.player.wear[pick.id] ?? 0)).toBe(1);
  });

  test('an open way is not worked again', () => {
    const s = work(game(), four(north)).state;
    expect(step(b, put(s, north), { t: 'restore', restore: WAY, at: north }, night + 60_000)).toEqual({ ok: false, error: 'It is already restored.' });
  });
});

describe('the quest', () => {
  test('its reward names the way, and can never open it while the stones stand', () => {
    expect(b.quests[QUEST]!.reward.opens).toEqual([WAY]);
    const s = put(game('active'), mouth);
    const r = step(b, s, { t: 'visit', slot: 'core/arch-mouth', at: mouth }, night);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.player.solved).toContain(RIDDLE);
    expect(r.state.player.quests[QUEST]).toBe('active');
    expect(r.state.player.restored).not.toContain(WAY);
    expect(opened(r.events)).toBe(0);
    expect(questSatisfied(b, r.state, QUEST)).toBe(false);
    // three of the four gone is still a shut way
    const three = work(r.state, [north, north, north], night + 1000);
    expect(three.state.player.quests[QUEST]).toBe('active');
    expect(three.state.player.restored).not.toContain(WAY);
  });

  test('the last blow opens the way exactly once, though the work and the reward both name it', () => {
    const r = work(game('active'), four(north));
    expect(opened(r.events)).toBe(1);
    expect(r.state.player.restored.filter((id) => id === WAY)).toHaveLength(1);
    expect(r.state.player.quests[QUEST]).toBe('done');
  });

  test('from the south the riddle counts as answered by the work it leads to: nobody is sent back to the mouth', () => {
    const s = game('active');
    expect(riddleSlots(b, s)).toContain('core/arch-mouth');
    const r = work(s, four(south));
    expect(r.state.player.solved).not.toContain(RIDDLE);
    expect(r.state.player.quests[QUEST]).toBe('done');
    expect(riddleSlots(b, r.state)).not.toContain('core/arch-mouth');
  });

  test('a way cleared before the quest is offered counts when it comes', () => {
    const s = work(game(), four(north)).state;
    expect(s.player.quests[QUEST]).toBeUndefined();
    s.player.quests['core/a-coin-for-maru'] = 'done';
    const r = step(b, s, { t: 'move', at: s.player.at }, night + 60_000);
    if (!r.ok) throw new Error(r.error);
    expect(r.state.player.quests[QUEST]).toBe('done');
    expect(opened(r.events)).toBe(0);
  });
});

describe('a save', () => {
  test('from before the work keeps the way it had open', () => {
    const s = adaptState(b, structuredClone(FIXTURE))!;
    expect(s.player.restored).toContain(WAY);
    expect(s.player.quests[QUEST]).toBe('done');
    expect(s.player.quarried).toBeUndefined();
  });

  test('with the riddle solved and the way shut goes on from there', () => {
    const old = structuredClone(FIXTURE);
    old.player.restored = old.player.restored.filter((id) => id !== WAY);
    old.player.quests[QUEST] = 'active';
    const s = adaptState(b, old)!;
    expect(s.player.solved).toContain(RIDDLE);
    expect(s.player.quests[QUEST]).toBe('active');
    const later = s.tick + b.params.day_length_ms;
    const tick = Array.from({ length: 48 }, (_, i) => later + Math.ceil((i * b.params.day_length_ms) / 48)).find((t) => isNight(b, t))!;
    const r = work(s, four(north), tick);
    expect(r.state.player.quests[QUEST]).toBe('done');
    expect(opened(r.events)).toBe(1);
  });

  test('half cleared comes back half cleared, and content that lost things leaves one to break', () => {
    const half = work(game(), [north, south]).state;
    expect(adaptState(b, JSON.parse(serialize(half)) as State)!.player.quarried).toEqual({ [WAY]: [1, 1] });
    const odd = structuredClone(half);
    odd.player.quarried = { [WAY]: [3, 3], 'core/nowhere': [1, 0] };
    expect(adaptState(b, odd)!.player.quarried).toEqual({ [WAY]: [3, 0] });
    odd.player.restored = [...odd.player.restored, WAY].sort();
    expect(adaptState(b, odd)!.player.quarried).toBeUndefined();
  });
});
