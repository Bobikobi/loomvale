/** The first fire opens the old bridge's stone and pays its purse once: a save that mended the bridge before the bridge was whole took the purse then. */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, type Rect, type State, campTile, newState, step } from '@game/kernel';

import { bfsNear, loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

function started(): State {
  const r = step(b, newState(b, 11), { t: 'start', starter: 'core/forager', name: 'Tester' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** The gold the first fire pays a character who stands at the fire spot with the logs, `restored` as given. */
function paidByTheFire(restored: string[]): { gold: number; opened: boolean } {
  let s = started();
  const spot = campTile(b, 'fire')!;
  const slot: Rect = { x: spot[0], y: spot[1], w: 1, h: 1 };
  const view = { restored: Object.values(b.restores).filter((x) => x.passable).map((x) => x.id), camp: [] };
  const at = bfsNear(b, view, s.player.at, slot)!.at(-1) as [number, number];
  s = { ...s, tick: 20_000, player: { ...s.player, at, movedAt: 20_000, busyUntil: 0, bag: { ...s.player.bag, 'core/log': 2 }, restored } };
  const before = s.player.gold;
  const action: Action = { t: 'build', camp: 'core/campfire', at };
  const r = step(b, s, action, 20_000);
  if (!r.ok) throw new Error(r.error);
  return { gold: r.state.player.gold - before, opened: r.state.player.restored.includes('core/old-bridge') };
}

describe('the first fire pays the purse once', () => {
  test('a new character takes the purse and opens the old bridge', () => {
    expect(paidByTheFire([])).toEqual({ gold: b.quests['core/first-fire']!.reward.gold_mg, opened: true });
  });

  test('a save that mended the bridge already took the purse then: no second 30000 mg is minted', () => {
    expect(paidByTheFire(['core/old-bridge'])).toEqual({ gold: 0, opened: true });
  });
});
