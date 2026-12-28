import { type Bundle, findSlot } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { onUnfinishedWay } from '../src/unfinished-way';

const b: Bundle = loadBundle();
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
