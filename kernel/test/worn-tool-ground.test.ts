/** A tool that was used stays used, wherever it lies: nothing but a new unit gives uses back (`tool.uses`; DECISIONS.md, 2026-10-10: "a tool keeps the fewer uses"). */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, type State, adaptState, fightHurt, groundKey, hpCap, newState, step } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

const AXE = 'core/axe';
let bundle: Bundle;
let uses: number;

beforeAll(() => {
  bundle = loadBundle();
  uses = bundle.items[AXE]!.tool!.uses!;
});

function holding(n: number, wear: number): State {
  const r = step(bundle, newState(bundle, 5), { t: 'start', race: 'core/human', name: '' }, 0);
  if (!r.ok) throw new Error(r.error);
  r.state.player.bag[AXE] = n;
  r.state.player.wear[AXE] = wear;
  return r.state;
}

function act(s: State, a: Action): State {
  const r = step(bundle, s, a, s.tick);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}
const drop = (s: State, qty: number): State => act(s, { t: 'drop', item: AXE, qty, at: s.player.at });
const pickup = (s: State): State => act(s, { t: 'pickup', item: AXE, at: s.player.at });

describe('a worn tool put down', () => {
  test('is picked up as worn as it was', () => {
    const down = drop(holding(1, 30), 1);
    expect(down.player.wear[AXE]).toBeUndefined();
    const up = pickup(down);
    expect(up.player.bag[AXE]).toBe(1);
    expect(up.player.wear[AXE]).toBe(30);
    expect(up.player.groundWear ?? {}).toEqual({});
  });

  test('stays in the bag\'s count while another unit does, and a new axe is not worn by the one that lies', () => {
    const one = drop(holding(2, 30), 1);
    expect(one.player.wear[AXE]).toBe(30);
    expect(pickup(one).player.wear[AXE]).toBe(30);
    const none = drop(holding(1, 30), 1);
    none.player.bag[AXE] = 1;
    expect(none.player.wear[AXE]).toBeUndefined();
  });

  test('two worn units add up, and a whole tool of uses is one unit used up', () => {
    const down = drop(holding(1, 30), 1);
    down.player.bag[AXE] = 1;
    down.player.wear[AXE] = 10;
    expect(pickup(down).player).toMatchObject({ bag: { [AXE]: 2 }, wear: { [AXE]: 40 } });
    down.player.wear[AXE] = uses - 25;
    expect(pickup(down).player).toMatchObject({ bag: { [AXE]: 1 }, wear: { [AXE]: 5 } });
  });

  test('two that make exactly one whole tool of uses leave one new unit and no empty entry', () => {
    const down = drop(holding(1, 30), 1);
    down.player.bag[AXE] = 1;
    down.player.wear[AXE] = uses - 30;
    const both = drop(down, 1);
    expect(both.player.ground![groundKey(both.player.at)]).toEqual({ [AXE]: 1 });
    expect(both.player.groundWear).toEqual({});
  });

  test('keeps its wear when the map moves under it', () => {
    const down = drop(holding(1, 30), 1);
    const moved = adaptState(bundle, { ...down, frame: 1 })!;
    const at = Object.keys(moved.player.ground!)[0]!;
    expect(moved.player.groundWear).toEqual({ [at]: { [AXE]: 30 } });
  });
});

describe('a save brought to newer content', () => {
  test('two worn tools the map brings to one tile join as in the bag: no use comes back', () => {
    const s = holding(1, 30);
    // both tiles fall outside a map one tile wide and high, so both are pulled to its one tile
    const small = (moved: Bundle): Bundle => ({ ...moved, map: { ...moved.map, frame: 9, remap: undefined, moved: { dx: -500, dy: -500 } } });
    s.player.ground = { '1,1': { [AXE]: 1 }, '2,2': { [AXE]: 1 } };
    s.player.groundWear = { '1,1': { [AXE]: 30 }, '2,2': { [AXE]: 15 } };
    s.frame = 1;
    const joined = adaptState(small(bundle), s)!;
    expect(joined.player.ground).toEqual({ '0,0': { [AXE]: 2 } });
    expect(joined.player.groundWear).toEqual({ '0,0': { [AXE]: 45 } });
    s.player.groundWear['2,2']![AXE] = uses - 10;
    const spent = adaptState(small(bundle), s)!;
    expect(spent.player.ground).toEqual({ '0,0': { [AXE]: 1 } });
    expect(spent.player.groundWear).toEqual({ '0,0': { [AXE]: 20 } });
  });

  test('a tool whose uses the content lowered has one use left, in the bag, on the ground and in a pack', () => {
    const s = holding(1, 45);
    const [x, y] = s.player.at;
    s.player.ground = { [`${x},${y}`]: { [AXE]: 1 } };
    s.player.groundWear = { [`${x},${y}`]: { [AXE]: 45 } };
    s.player.packs = [{ id: 1, at: [x, y], items: { [AXE]: 1 }, until: 900_000, wear: { [AXE]: 45 } }];
    const axe = bundle.items[AXE]!;
    const shorter: Bundle = { ...bundle, items: { ...bundle.items, [AXE]: { ...axe, tool: { ...axe.tool!, uses: 40 } } } };
    const p = adaptState(shorter, s)!.player;
    expect(p.wear[AXE]).toBe(39);
    expect(Object.values(p.groundWear!)).toEqual([{ [AXE]: 39 }]);
    expect(p.packs![0]!.wear).toEqual({ [AXE]: 39 });
    p.ground = {};
    p.groundWear = {};
    const down = step(shorter, { ...s, player: p }, { t: 'drop', item: AXE, qty: 1, at: p.at }, s.tick);
    expect(down.ok && Object.values(down.state.player.ground!)).toEqual([{ [AXE]: 1 }]);
  });
});

test('a worn tool lost in a fall lies in the pack as worn as it was', () => {
  const s = holding(1, 30);
  s.player.outing = { gained: { [AXE]: 1 }, solved: [], visited: [] };
  const fallen = fightHurt(bundle, s, hpCap(bundle, s), 'foe', 0).state;
  expect(fallen.player.wear[AXE]).toBeUndefined();
  const pack = fallen.player.packs![0]!;
  fallen.player.at = [pack.at[0], pack.at[1]];
  const back = act(fallen, { t: 'takepack', pack: pack.id, at: pack.at });
  expect(back.player).toMatchObject({ bag: { [AXE]: 1 }, wear: { [AXE]: 30 } });
  expect(back.player.ground?.[groundKey(pack.at)]).toBeUndefined();
});
