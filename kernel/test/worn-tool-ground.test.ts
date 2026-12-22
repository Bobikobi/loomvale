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

  test('keeps its wear when the map moves under it', () => {
    const down = drop(holding(1, 30), 1);
    const moved = adaptState(bundle, { ...down, frame: 1 })!;
    const at = Object.keys(moved.player.ground!)[0]!;
    expect(moved.player.groundWear).toEqual({ [at]: { [AXE]: 30 } });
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
