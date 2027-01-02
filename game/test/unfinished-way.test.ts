import { type Bundle, findSlot, isSafe, newState } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { onUnfinishedWay } from '../src/unfinished-way';

const b: Bundle = loadBundle();

test.each([false, true])('the row under the arch is safe at night with the way open: %s', (open) => {
  const state = newState(b, 1);
  state.player.restored = open ? ['core/old-bridge', 'core/arch-way'] : ['core/old-bridge'];
  for (const x of [23, 24]) expect(isSafe(b, state, [x, 15], 500_000)).toBe(true);
});
const threshold = findSlot(b.map, 'core/night-threshold')!;

describe('the threshold under the broken arch', () => {
  test('is not visited while the way over it is being cleared: its words say that the way is open', () => {
    expect(onUnfinishedWay(b, { restored: ['core/old-bridge'] }, threshold)).toBe(true);
  });

  test('is visited once the way is open', () => {
    expect(onUnfinishedWay(b, { restored: ['core/old-bridge', 'core/arch-way'] }, threshold)).toBe(false);
  });

  test('is the only area that waits: every other one is visited as before', () => {
    expect(b.map.slots.filter((s) => s.kind === 'area' && onUnfinishedWay(b, { restored: [] }, s)).map((s) => s.id)).toEqual(['core/night-threshold']);
  });
});
