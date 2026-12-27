/**
 * The rare find of a gathered node (docs/design/COLLECTING.md 2): a roll of its own after each unit, beside the unit and
 * never in its place. No node of the core holds one yet, so the world here is the core's with a find put on its bushes.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import {
  type Bundle,
  FIRST_FIND_DONE,
  type State,
  type StepResult,
  activitiesOf,
  computeValues,
  drawBasisPoints,
  groundKey,
  makeWalkable,
  newState,
  rollSideFind,
  sideFindBp,
  step,
} from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

type Find = NonNullable<Bundle['resources'][string]['find']>;
const BUSHES = 'core/berry-bushes';
const BERRY = 'core/berry';
const FIND = 'test/amber';

let plain: Bundle;
let node: string;
let at: [number, number];

beforeAll(() => {
  plain = structuredClone(loadBundle());
  // as large as the bare bag, so one berry in the bag leaves no room for it
  plain.items[FIND] = { ...plain.items['core/stone-idol']!, id: FIND, rarity: 'uncommon', size: [8, 6] };
  const [id, inst] = Object.entries(plain.instances).find(([, i]) => i.source === BUSHES)!;
  node = id;
  const walkable = makeWalkable(plain);
  const s = started(plain);
  at = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const).map(([dx, dy]): [number, number] => [inst.x + dx, inst.y + dy]).find(([x, y]) => walkable(x, y, s.player))!;
});

/** The core with a find on its bushes. */
function world(chance_bp: number, params: Partial<Bundle['params']> = {}): Bundle {
  const find: Find = { item: FIND, chance_bp, share_pct: 8 };
  return { ...plain, params: { ...plain.params, ...params }, resources: { ...plain.resources, [BUSHES]: { ...plain.resources[BUSHES]!, find } } };
}

function started(b: Bundle, seed = 5): State {
  const r = step(b, newState(b, seed), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  // nothing carried and nothing worn: the bare bag's room
  Object.assign(r.state.player, { bag: {}, worn: {}, looks: {} });
  return r.state;
}

/** One unit, as soon as the player is free and the bush has grown back. */
function unit(b: Bundle, s: State): Extract<StepResult, { ok: true }> {
  const r = step(b, s, { t: 'gather', node, at }, Math.max(s.player.busyUntil, s.nodes[node]?.readyAt ?? 0));
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** `n` units with the bag emptied before each, and the acts (from 1) that gave the find. */
function hits(b: Bundle, s: State, n: number): { at: number[]; state: State } {
  const out: number[] = [];
  let state = s;
  for (let i = 1; i <= n; i += 1) {
    state = structuredClone(state);
    state.player.bag = {};
    const before = state.player.ground?.[groundKey(at)]?.[FIND] ?? 0;
    state = unit(b, state).state;
    if ((state.player.bag[FIND] ?? 0) + (state.player.ground?.[groundKey(at)]?.[FIND] ?? 0) > before) out.push(i);
  }
  return { at: out, state };
}

/** What a unit surely does: everything but the find's own counters. */
function sure(s: State): unknown {
  const c = structuredClone(s);
  delete c.player.dry;
  for (const n of Object.values(c.nodes)) n.draws = 0;
  return c;
}

describe('the roll beside the sure thing', () => {
  test('a node with no find draws nothing and leaves no counter', () => {
    const s = unit(plain, started(plain)).state;
    expect(s.nodes[node]!.draws).toBe(0);
    expect(s.player).not.toHaveProperty('dry');
  });

  test('a miss changes nothing the player surely gets: unit, time, level and respawn, over a whole node', () => {
    const b = world(1);
    let without = started(plain);
    let withRoll = started(b);
    for (let i = 0; i < plain.resources[BUSHES]!.yield; i += 1) {
      const p = unit(plain, without);
      const r = unit(b, withRoll);
      expect(r.events).toEqual(p.events);
      expect(sure(r.state)).toEqual(sure(p.state));
      [without, withRoll] = [p.state, r.state];
    }
    expect(withRoll.nodes[node]!.draws).toBe(plain.resources[BUSHES]!.yield);
    expect(withRoll.player.dry).toBe(plain.resources[BUSHES]!.yield);
  });

  test('a hit gives the unit too', () => {
    const r = unit(world(10_000, { find_chance_max_bp: 10_000 }), started(plain));
    expect(r.state.player.bag[BERRY]).toBe(1);
    expect(r.events.filter((e) => e.e === 'gain' && e.item === BERRY)).toHaveLength(1);
    expect(r.state.nodes[node]!.draws).toBe(1);
  });

  test('the same act from the same state draws the same number: stopping and asking again wins nothing', () => {
    const b = world(1000);
    const s = started(b);
    expect(unit(b, s)).toEqual(unit(b, structuredClone(s)));
    // the number is the node's own keyed draw, one an act, hit or miss
    const seen = hits(b, s, 60).at;
    const drawn = Array.from({ length: 60 }, (_, i) => i + 1).filter((i) => drawBasisPoints(s.seed, node, i - 1) < 1000);
    expect(seen).toEqual(drawn);
    expect(seen.length).toBeGreaterThan(0);
  });

  test('with no room the find lies at the feet, a find of the walk, and the unit is in the bag', () => {
    const b = world(10_000, { find_chance_max_bp: 10_000 });
    const s = started(b);
    s.player.outing = { gained: {}, solved: [], visited: [] };
    const r = unit(b, s).state;
    expect(r.player.bag).toEqual({ [BERRY]: 1 });
    expect(r.player.ground?.[groundKey(at)]).toEqual({ [FIND]: 1 });
    expect(r.player.groundFinds?.[groundKey(at)]?.items).toEqual({ [FIND]: 1 });
  });

  test('with room it goes into the bag, counted on the walk', () => {
    const b = world(10_000, { find_chance_max_bp: 10_000 });
    b.items = { ...b.items, [FIND]: { ...b.items[FIND]!, size: [1, 1] } };
    const s = started(b);
    s.player.outing = { gained: {}, solved: [], visited: [] };
    const r = unit(b, s).state;
    expect(r.player.bag).toEqual({ [BERRY]: 1, [FIND]: 1 });
    expect(r.player.outing?.gained).toEqual({ [BERRY]: 1, [FIND]: 1 });
    expect(r.player.ground?.[groundKey(at)]).toBeUndefined();
  });
});

describe('the first find is sure', () => {
  /** A seed whose first 320 draws at the bush all miss a chance of 1. */
  function dryStart(b: Bundle): State {
    for (let seed = 1; seed < 50; seed += 1) {
      const s = started(b, seed);
      if (Array.from({ length: 320 }, (_, i) => drawBasisPoints(s.seed, node, i)).every((d) => d >= 1)) return s;
    }
    throw new Error('no dry seed');
  }

  test('it comes at act 150 whatever the rolls say, and never a second time', () => {
    const b = world(1);
    expect(b.params.first_find_acts).toBe(150);
    const run = hits(b, dryStart(b), 310);
    expect(run.at).toEqual([150]);
    expect(run.state.player.dry).toBe(FIRST_FIND_DONE);
  });

  test('a find won by the roll ends the wait too', () => {
    expect(rollSideFind(99, 100, 3, 150)).toEqual({ found: true, dry: FIRST_FIND_DONE });
    expect(rollSideFind(100, 100, 3, 150)).toEqual({ found: false, dry: 4 });
    expect(rollSideFind(9999, 100, 149, 150)).toEqual({ found: true, dry: FIRST_FIND_DONE });
    expect(rollSideFind(9999, 100, FIRST_FIND_DONE, 1)).toEqual({ found: false, dry: FIRST_FIND_DONE });
  });
});

describe('the chance', () => {
  test('luck tilts a rare find only, and nothing passes the ceiling', () => {
    expect(sideFindBp(100, 1, 1500, 1000)).toBe(100);
    expect(sideFindBp(100, 2, 1500, 1000)).toBe(150);
    expect(sideFindBp(900, 3, 1500, 1000)).toBe(1000);
    expect(sideFindBp(1200, 0, 1000, 1000)).toBe(1000);
  });
});

describe('the value', () => {
  test('the find carries its share of the cost, the sure thing the rest, and the shares are whole', () => {
    const b = world(150);
    const a = activitiesOf(b).find((x) => x.id === BUSHES)!;
    const yields = b.resources[BUSHES]!.yield;
    expect(a.outputs).toEqual([
      { item: BERRY, num: yields, den: 1, share: 92 },
      { item: FIND, num: yields * 150, den: 10_000, share: 8 },
    ]);
    expect(activitiesOf(plain).find((x) => x.id === BUSHES)!.outputs).toEqual([{ item: BERRY, num: yields, den: 1, share: 100 }]);
    // 8% of the cost over 1.5% of the units, against 92% over every unit
    const { values } = computeValues(b);
    const ratio = values[FIND]! / values[BERRY]!;
    expect(ratio).toBeGreaterThan(5.7);
    expect(ratio).toBeLessThan(5.9);
  });
});
