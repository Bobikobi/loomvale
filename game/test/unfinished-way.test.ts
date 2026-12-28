import { type Bundle, type Tile, findSlot, isSafe, isTownTile, newState } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { lanternNight } from '../src/text';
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

describe('the lamp on the way under the broken arch, by night', () => {
  const fresh = newState(b, 1);
  /** the first evening, two game hours after dark (text.test.ts) */
  const night = 500_000;
  const states = [['shut', []], ['open', ['core/arch-way']]] as const;
  /** from the ruins to the town's first tile, and past it */
  const north = (x: number): Tile[] => Array.from({ length: 12 }, (_, k): Tile => [x, 19 - k]);

  describe.each(states)('the way %s', (_, restored) => {
    const s = { ...fresh, player: { ...fresh.player, restored: ['core/old-bridge', ...restored] } };
    const lit = (at: Tile): boolean => lanternNight(b, s, at, night) !== undefined;

    test('the row under the arch is a safe place and the lamp burns on it', () => {
      for (const at of [[23, 15], [24, 15]] as Tile[]) {
        expect(isSafe(b, s, at, night), `${at} is safe`).toBe(true);
        expect(lit(at), `${at} is lit`).toBe(true);
      }
    });

    test.each([23, 24])('from the ruins to the town in column %i it goes out once, on the first tile of the town', (x) => {
      const way = north(x);
      const out = way.findIndex((at) => !lit(at));
      expect(out).toBeGreaterThan(way.findIndex(([, y]) => y === 12));
      expect(out, 'the first tile of the town').toBe(way.findIndex((at) => isTownTile(b, at)));
      expect(way.slice(out).some(lit), 'it stays out in the town').toBe(false);
    });

    test.each([23, 24])('from the town to the ruins in column %i it is lit once, on the first tile outside, and stays lit', (x) => {
      const way = north(x).reverse();
      const on = way.findIndex(lit);
      expect(on, 'its first tile lies in the town').toBeGreaterThan(0);
      expect(on, 'the first tile outside the town').toBe(way.findIndex((at) => !isTownTile(b, at)));
      expect(way.slice(on).every(lit), 'it burns on every tile to the ruins').toBe(true);
    });

    test('a step over either edge of the row and back changes nothing, and by day no lamp burns there', () => {
      for (const x of [23, 24]) for (const y of [14, 15, 16, 15, 14, 15]) expect(lanternNight(b, s, [x, y], night), `${x},${y}`).toBe(lanternNight(b, s, [x, 16], night));
      expect(lanternNight(b, s, [24, 15], 100_000)).toBeUndefined();
    });
  });
});
