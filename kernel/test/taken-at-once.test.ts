/**
 * A lying thing is taken at once (decisions/2027-01-02-a-lying-thing-is-taken-at-once.md; kernel 0.79.0): a hand-size stone and a find picked up
 * by hand keep nobody busy, so the next act may follow in the same moment. The large stone, a dig and a gather keep their time, and a state of an older
 * kernel keeps the wait it was played with.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, type State, type Tile, KERNEL_VERSION, TAKEN_AT_ONCE_KERNEL, adaptState, kernelBefore, newState, step, stoneSpots, treasureKind } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

const BEFORE = '0.78.0';
let b: Bundle;
beforeAll(() => { b = loadBundle(); });

function standing(at: Tile, kernel = KERNEL_VERSION): State {
  const r = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  const s: State = { ...r.state, kernel, player: { ...r.state.player, at: [at[0], at[1]] } };
  return s;
}
function act(s: State, a: Action, tick: number) {
  const r = step(b, s, a, tick);
  if (!r.ok) throw new Error(`${a.t} refused: ${r.error} (${JSON.stringify([s.player.bag, s.player.layout, s.player.attrs, s.player.camp])})`);
  return r;
}
const spotOf = (kind: 'core/stone' | 'core/large-stone'): Tile => {
  const spot = stoneSpots(b).find((s) => (s.kind ?? 'core/stone') === kind)!;
  return [spot.x, spot.y];
};
const treasure = (tool: boolean) => Object.entries(b.instances).find(([, i]) => i.kind === 'treasure' && !!b.treasures[i.source]!.tool === tool )!;

describe('what one hand takes', () => {
  test('a small stone is in the bag and she is free: the next act comes in the same moment', () => {
    const at = spotOf('core/stone');
    const s = standing(at);
    const had = s.player.bag['core/stone'] ?? 0;
    const r = act(s, { t: 'lift', kind: 'core/stone', at }, 1000);
    expect(r.state.player.bag['core/stone']).toBe(had + 1);
    expect(r.events.some((e) => e.e === 'busy')).toBe(false);
    expect(r.events.map((e) => e.e)).toEqual(expect.arrayContaining(['gain', 'lift']));
    expect(r.state.player.busyUntil).toBe(s.player.busyUntil);
    // the next act is free at once: she is not busy with the last one
    expect(step(b, r.state, { t: 'drop', item: 'core/stone', qty: 1, at }, 1000).ok).toBe(true);
  });

  test('a find that only has to be picked up is taken at once and comes back when it always did', () => {
    const [id, inst] = treasure(false);
    expect(treasureKind(b.treasures[inst.source]!)).toBe('pick');
    const at: Tile = [inst.x, inst.y];
    const dig: Action = { t: 'dig', spot: id, at };
    const hers = (kernel?: string): State => {
      const s = standing(at, kernel);
      return { ...s, player: { ...s.player, pocket: b.treasures[inst.source]!.pocket ?? s.player.pocket } };
    };
    const now = act(hers(), dig, 1000);
    const older = act(hers(BEFORE), dig, 1000);
    expect(now.events.some((e) => e.e === 'busy')).toBe(false);
    expect(older.events.some((e) => e.e === 'busy')).toBe(true);
    expect(now.state.nodes[id]).toEqual(older.state.nodes[id]);
    expect(now.state.player.bag).toEqual(older.state.player.bag);
    expect(now.state.player.xp).toEqual(older.state.player.xp);
  });
});

describe('what keeps its time', () => {
  test('the large stone takes the whole lift', () => {
    const at = spotOf('core/large-stone');
    const s = standing(at);
    s.player.attrs = { ...s.player.attrs, might: 1 };
    const r = act(s, { t: 'lift', kind: 'core/large-stone', at }, 1000);
    expect(r.state.player.busyUntil).toBe(1000 + b.params.stones.lift_ms);
    expect(step(b, r.state, { t: 'setdown', at }, 1001)).toEqual({ ok: false, error: 'You are still busy.' });
  });

  test('a dig and a gather are work', () => {
    const [id, inst] = treasure(true);
    const s = standing([inst.x, inst.y]);
    s.player.bag['core/trowel'] = 1;
    s.player.bag['core/shovel'] = 1;
    const dug = step(b, s, { t: 'dig', spot: id, at: s.player.at }, 1000);
    if (!dug.ok) throw new Error(dug.error);
    expect(dug.state.player.busyUntil).toBeGreaterThan(1000);
    const [node, herb] = Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && i.source === 'core/herb-patch') ?? Object.entries(b.instances).find(([, i]) => i.kind === 'resource' && !b.resources[i.source]!.tool && b.resources[i.source]!.level <= 1)!;
    const g = standing([herb.x, herb.y]);
    const picked = step(b, g, { t: 'gather', node, at: g.player.at }, 50_000);
    if (!picked.ok) throw new Error(picked.error);
    expect(picked.state.player.busyUntil).toBeGreaterThan(50_000);
  });
});

test('a state of an older kernel keeps the wait, and brought to this one it has none', () => {
  expect(kernelBefore(KERNEL_VERSION, TAKEN_AT_ONCE_KERNEL)).toBe(false);
  const at = spotOf('core/stone');
  const old = standing(at, BEFORE);
  const lift: Action = { t: 'lift', kind: 'core/stone', at };
  expect(act(old, lift, 1000).state.player.busyUntil).toBe(1000 + b.params.stones.lift_ms);
  const brought = adaptState(b, old, old.tick)!;
  expect(brought.kernel).toBe(KERNEL_VERSION);
  expect(act(brought, lift, 1000).state.player.busyUntil).toBe(old.player.busyUntil);
});
