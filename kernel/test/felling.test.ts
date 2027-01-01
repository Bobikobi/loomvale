/**
 * Felling (DECISIONS.md, 2026-10-10: the axe and the first starts): a tree is a node worked with an
 * axe, it trains woodcutting and not foraging, it stands in the way grown or felled, and a character
 * may begin with a small kit in the bag.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, LEGACY_STARTERS, type State, type StepResult, adaptState, layoutInstances, makeWalkable, newState, nodeVerb, recordAction, regrowthShare, replay, step } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;
let tree: string;

function begin(bundle: Bundle, starter = 'core/forager'): State {
  const r = step(bundle, newState(bundle, 7), { t: 'start', starter, name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** A tile next to the node where the player may stand. */
function beside(bundle: Bundle, state: State, node: string): [number, number] {
  const inst = bundle.instances[node]!;
  const walkable = makeWalkable(bundle);
  for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
    if (walkable(inst.x + dx, inst.y + dy, state.player)) return [inst.x + dx, inst.y + dy];
  }
  throw new Error(`No standing place next to ${node}.`);
}

/** One unit of a tree: a press takes one log. */
function fell(bundle: Bundle, state: State, node: string, tick: number): StepResult {
  return step(bundle, state, { t: 'gather', node, at: beside(bundle, state, node) }, tick);
}

/** The tree worked to its end, a unit after the last one ended, as the client does with no input. */
function fellAll(bundle: Bundle, state: State, node: string, tick: number): StepResult {
  let r = fell(bundle, state, node, tick);
  while (r.ok && r.state.nodes[node]?.taken !== undefined) r = fell(bundle, r.state, node, r.state.player.busyUntil);
  return r;
}

beforeAll(() => {
  b = loadBundle();
  tree = Object.keys(b.instances).sort().find((id) => b.instances[id]!.source === 'core/oak-trees')!;
});

describe('felling', () => {
  test('a tree is worked with an axe and trains the felling verb', () => {
    expect(b.resources['core/oak-trees']!.tool).toBe('axe');
    expect(nodeVerb(b.resources['core/oak-trees']!)).toBe('fell');
    expect(nodeVerb({ tool: 'trowel' })).toBe('gather');
    expect(nodeVerb({})).toBe('gather');
    expect(b.verbs.fell).toBe('core/woodcutting');
  });

  test('without an axe the tree is refused', () => {
    // a race start carries no tool: the pocket's tools lie on the ground
    const r = step(b, newState(b, 7), { t: 'start', race: 'core/elf', name: 'Tester' }, 0);
    if (!r.ok) throw new Error(r.error);
    const s = r.state;
    expect(s.player.bag['core/axe']).toBeUndefined();
    expect(fell(b, s, tree, 1000)).toEqual({ ok: false, error: 'You need an axe for this.' });
  });

  test('felling gives logs, trains woodcutting only and wears the axe', () => {
    const s = begin(b);
    const r = fellAll(b, s, tree, 1000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.player.bag['core/log']).toBe(3);
    expect(r.state.player.xp['core/woodcutting']).toBe(3000);
    expect(r.state.player.xp['core/foraging']).toBeUndefined();
    expect(r.state.player.wear['core/axe']).toBe(1);
  });

  test('a felled tree does not give again before it has grown back', () => {
    const first = fellAll(b, begin(b), tree, 1000);
    if (!first.ok) throw new Error(first.error);
    const again = fell(b, first.state, tree, first.state.player.busyUntil);
    expect(again).toEqual({ ok: false, error: 'This tree is too young to fell.' });
    const regrown = 5 * b.params.day_length_ms;
    const later = fell(b, first.state, tree, first.state.player.busyUntil + regrown);
    expect(later.ok).toBe(true);
  });

  test('a tree asks for its level in woodcutting', () => {
    const hard = structuredClone(b);
    hard.resources['core/oak-trees']!.level = 2;
    expect(fell(hard, begin(hard), tree, 1000)).toEqual({ ok: false, error: 'Needs Woodcutting level 2.' });
  });

  test('a tree stands in the way, grown or felled; a plain node does not', () => {
    const s = begin(b);
    const walkable = makeWalkable(b);
    const at = b.instances[tree]!;
    expect(walkable(at.x, at.y, s.player)).toBe(false);
    const r = fell(b, s, tree, 1000);
    if (!r.ok) throw new Error(r.error);
    expect(walkable(at.x, at.y, r.state.player)).toBe(false);
    const bush = Object.values(b.instances).find((i) => i.source === 'core/berry-bushes')!;
    expect(walkable(bush.x, bush.y, s.player)).toBe(true);
  });
});

describe('the kit of a format 1 starter (a replayed start)', () => {
  test.each(['core/forager', 'core/explorer'])('%s begins with its pocket\'s tools in the bag', (starter) => {
    const s = begin(b, starter);
    for (const stack of b.pockets[LEGACY_STARTERS[starter]!.pocket]!.ground) expect(s.player.bag[stack.item]).toBe(stack.qty);
    expect(Object.keys(s.player.bag).length).toBeGreaterThan(0);
  });

  test('the kit is given once', () => {
    const s = begin(b);
    const again = step(b, s, { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
    expect(again.ok).toBe(false);
    expect(s.player.bag['core/axe']).toBe(1);
  });
});

describe("the painting's own oaks (trees step 1)", () => {
  const PAINTED = 'core/painted-oaks';
  const mine = (source?: string): string[] => Object.keys(b.instances).filter((id) => { const s = b.instances[id]!.source; return source ? s === source : b.resources[s]?.painted === true; }).sort();

  test('every node that was there before keeps its number and its tile', () => {
    const rest = Object.fromEntries(Object.entries(b.resources).filter(([, r]) => !r.painted));
    const before = layoutInstances(b.map, rest, b.treasures);
    const { ...now } = b.instances;
    for (const id of mine()) delete now[id];
    expect(now).toEqual(before);
  });

  test('two of them fall one after the other: three logs each, each full grown five days after its last log', () => {
    let s = begin(b);
    const [one, two] = mine(PAINTED) as [string, string];
    const first = fellAll(b, s, one, 1000);
    if (!first.ok) throw new Error(first.error);
    s = first.state;
    expect(s.player.bag['core/log']).toBe(3);
    // the bag of the start holds one tree's logs beside its kit
    delete s.player.bag['core/log'];
    expect(s.nodes[two]).toBeUndefined();
    const second = fellAll(b, s, two, s.player.busyUntil);
    if (!second.ok) throw new Error(second.error);
    expect(second.state.player.bag['core/log']).toBe(3);
    expect(second.state.nodes[one]!.readyAt - s.player.busyUntil).toBe(5 * b.params.day_length_ms);
    expect(second.state.nodes[two]!.readyAt - second.state.player.busyUntil).toBe(5 * b.params.day_length_ms);
  });

  test('a small painted oak gives one log', () => {
    const id = mine('core/painted-oaks-small')[0]!;
    const result = fellAll(b, begin(b), id, 1000);
    if (!result.ok) throw new Error(result.error);
    expect(result.state.player.bag['core/log']).toBe(1);
  });

  test('grown or cut, its tile stays open to the kernel, so a step an older log took there still plays', () => {
    const s = begin(b);
    const open = makeWalkable(b, true);
    for (const id of mine()) expect(open(b.instances[id]!.x, b.instances[id]!.y, s.player), id).toBe(true);
  });
});

describe('wood by age', () => {
  test.each([
    ['core/painted-oaks-small', 3, 0, 0, 1],
    ['core/oak-trees', 5, 1, 2, 3],
    ['core/painted-oaks', 5, 1, 2, 3],
    ['core/painted-valley-oaks-small', 3, 0, 0, 1],
    ['core/painted-valley-oaks-middle', 5, 1, 2, 3],
    ['core/painted-oaks-great', 7, 2, 3, 5],
  ] as const)('%s yields by its regrowth age', (source, days, first, late, full) => {
    const id = Object.keys(b.instances).find((key) => b.instances[key]!.source === source)!;
    const from = 1000;
    const span = days * b.params.day_length_ms;
    for (const [share, qty] of [[599, 0], [600, first], [799, first], [800, late], [999, late], [1000, full]] as const) {
      const s = begin(b);
      s.nodes[id] = { readyAt: from + span, draws: 0, regrowFrom: from };
      s.player.bag = { 'core/axe': 1 };
      s.player.layout = [];
      let result = fell(b, s, id, from + span * share / 1000);
      let logs = 0;
      while (result.ok) {
        logs += result.state.player.bag['core/log'] ?? 0;
        if (result.state.nodes[id]?.taken === undefined) break;
        // A great tree can give more logs than fit in the starting bag at once.
        delete result.state.player.bag['core/log'];
        result.state.player.layout = [];
        result = fell(b, result.state, id, result.state.player.busyUntil);
      }
      if (!qty) expect(result).toEqual({ ok: false, error: 'This tree is too young to fell.' });
      else {
        if (!result.ok) throw new Error(result.error);
        expect(logs).toBe(qty);
        expect(result.state.nodes[id]!.readyAt).toBe(result.state.player.busyUntil + span);
      }
    }
  });

  test('an unmarked historical gather keeps its original cooldown in replay', () => {
    const s = begin(b);
    const at = beside(b, s, tree);
    const action = { t: 'gather', node: tree, at } as const;
    const old = structuredClone(b);
    delete old.resources['core/oak-trees']!.growth_days;
    delete old.resources['core/oak-trees']!.young_adult;
    let legacy = s;
    const log = [];
    for (let unit = 0; unit < 3; unit++) {
      const tick = Math.max(1000, legacy.player.busyUntil);
      const expected = step(old, legacy, action, tick);
      if (!expected.ok) throw new Error(expected.error);
      log.push({ a: action, tick });
      legacy = expected.state;
    }
    const played = replay(b, s, log);
    expect(played.error).toBeUndefined();
    expect(played.state).toEqual(legacy);
    expect(played.state.nodes[tree]!.readyAt - played.state.player.busyUntil).toBe(120_000);
  });

  test('a marked cut replays identically and keeps its yield when resumed at full age', () => {
    const s = begin(b);
    const span = 5 * b.params.day_length_ms;
    s.nodes[tree] = { readyAt: span, draws: 0, regrowFrom: 0 };
    const tick = span - 1;
    const action = recordAction(b, { t: 'gather', node: tree, at: beside(b, s, tree) });
    const cut = step(b, s, action, tick);
    expect(cut).toEqual(step(b, s, action, tick, { replay: true }));
    if (!cut.ok) throw new Error(cut.error);
    expect(cut.state.nodes[tree]!.harvestYield).toBe(2);
    const next = step(b, cut.state, action, cut.state.player.busyUntil);
    if (!next.ok) throw new Error(next.error);
    expect(next.state.player.bag['core/log']).toBe(2);
    expect(next.state.nodes[tree]!.taken).toBeUndefined();
  });

  test('the same tree ages across a saved night in bed and an absence', () => {
    const elder = b.npcs['core/elder']!;
    const world = { ...b, npcs: { ...b.npcs, [elder.id]: { ...elder, home: { ...elder.home!, bed: true } } } };
    const s = begin(world);
    const cut = fellAll(world, s, tree, 1000);
    if (!cut.ok) throw new Error(cut.error);
    const day = b.params.day_length_ms;
    const door = elder.home!.door;
    const at: [number, number] = [door[0], door[1] + 1];
    cut.state.player.at = at;
    cut.state.player.bag['core/maru-house-key'] = 1;
    const saved = adaptState(world, JSON.parse(JSON.stringify(cut.state)))!;
    const dusk = 7 * day / 24;
    const sleep = step(world, saved, { t: 'sleep', place: elder.id, at }, dusk);
    if (!sleep.ok) throw new Error(sleep.error);
    const dawn = sleep.state.player.busyUntil;
    expect(regrowthShare(sleep.state.nodes[tree], dawn)).toBeGreaterThan(regrowthShare(saved.nodes[tree], dusk));
    const later = dusk + 3 * day;
    const back = step(world, sleep.state, { t: 'move', at }, later, { inactiveMs: later - dawn });
    if (!back.ok) throw new Error(back.error);
    expect(back.state.nodes[tree]).toEqual(saved.nodes[tree]);
    expect(regrowthShare(back.state.nodes[tree], later)).toBeGreaterThanOrEqual(600);
  });
});

test('a young cut pays the same per log as a full cut, and its log replays', () => {
  const s = begin(b);
  const span = 5 * b.params.day_length_ms;
  s.nodes[tree] = { readyAt: span, draws: 0, regrowFrom: 0 };
  const action = { t: 'gather', node: tree, at: beside(b, s, tree) } as const;
  const stamped = recordAction(b, action);
  const tick = span * 3 / 5;
  const young = step(b, s, stamped, tick);
  const full = step(b, s, stamped, span);
  if (!young.ok || !full.ok) throw new Error('Expected both cuts to work');
  const ms = (cut: typeof young, at: number) => cut.state.player.busyUntil - at;
  const xp = (cut: typeof young) => cut.state.player.xp['core/woodcutting'];
  expect(young.state.player.bag['core/log']).toBe(1);
  expect(ms(young, tick)).toBe(ms(full, span));
  expect(xp(young)).toBe(xp(full));
  expect(step(b, s, stamped, tick, { replay: true })).toEqual(young);
});

test('a live gather on a resource without growth strips a supplied growth stamp', () => {
  const node = Object.keys(b.instances).find((id) => b.instances[id]!.source === 'core/berry-bushes')!;
  const action: Action = { t: 'gather', node, at: [0, 0], grow: true };
  expect(recordAction(b, action)).toEqual({ t: 'gather', node, at: [0, 0] });
});
