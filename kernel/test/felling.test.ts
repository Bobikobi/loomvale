/**
 * Felling (DECISIONS.md, 2026-10-10: the axe and the first starts): a tree is a node worked with an
 * axe, it trains woodcutting and not foraging, it stands in the way grown or felled, and a character
 * may begin with a small kit in the bag.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, LEGACY_STARTERS, type State, type StepResult, layoutInstances, makeWalkable, newState, nodeVerb, step } from '@game/kernel';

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
    expect(nodeVerb({ tool: 'basket' })).toBe('gather');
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
    expect(again).toEqual({ ok: false, error: 'It has not grown back yet.' });
    const regrown = b.resources['core/oak-trees']!.respawn_ms;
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

  test('two of them fall one after the other: three logs each, each back a game day after its last log', () => {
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
    expect(second.state.nodes[one]!.readyAt - s.player.busyUntil).toBe(b.params.day_length_ms);
    expect(second.state.nodes[two]!.readyAt - second.state.player.busyUntil).toBe(b.params.day_length_ms);
  });

  test('a small one gives one log, a great one five', () => {
    for (const [source, logs] of [['core/painted-oaks-small', 1], ['core/painted-oaks-great', 5]] as const) {
      const s = begin(b);
      delete s.player.bag['core/log'];
      const id = mine(source)[0]!;
      // the bag of the start has no room for a great tree's logs beside its kit: each is laid down before the next
      let cut = 0;
      for (let r = fell(b, s, id, 1000); ; r = fell(b, r.state, id, r.state.player.busyUntil)) {
        if (!r.ok) throw new Error(`${source}: ${r.error}`);
        cut += r.state.player.bag['core/log'] ?? 0;
        delete r.state.player.bag['core/log'];
        if (r.state.nodes[id]?.taken === undefined) break;
      }
      expect(cut, source).toBe(logs);
    }
  });

  test('grown or cut, its tile stays open to the kernel, so a step an older log took there still plays', () => {
    const s = begin(b);
    const open = makeWalkable(b, true);
    for (const id of mine()) expect(open(b.instances[id]!.x, b.instances[id]!.y, s.player), id).toBe(true);
  });
});
