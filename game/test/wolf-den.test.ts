/** The bank wolf's den: a solid mound beside its round, on a tile that was one of six covers; the crawl past it stays hidden all night. */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, coverAt, type Hazard, hazardsOf, nightEnds, nightFalls, sees, type Tile } from '@game/kernel';
import { kitRest } from '../src/cast';
import { heapFeet } from '../src/painted-blades-core';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';

const DEN = 'core/base-kit:props/wolf_den';
const CRAWL: readonly Tile[] = [[9, 27], [10, 27], [11, 27]];

describe('the bank wolf\'s den', () => {
  let b: Bundle;
  let wolf: Hazard;
  beforeAll(() => {
    b = loadBundle();
    wolf = hazardsOf(b).find((h) => h.id === 'core/bank-wolf')!;
  });

  test('stands solid beside the round and on none of its tiles', () => {
    const [den, ...more] = b.map.props.filter((p) => p.sprite === DEN);
    expect(more).toEqual([]);
    expect(den!.solid).toBe(true);
    const gaps = wolf.round!.map(([x, y]) => Math.max(Math.abs(x - den!.x), Math.abs(y - den!.y)));
    expect(Math.min(...gaps)).toBe(1);
    expect(kitRest(DEN)).toBe('embedded');
  });

  test('leaves five covers, and the crawl past it is never seen in a whole night', () => {
    expect(b.map.props.filter((p) => p.cover === true)).toHaveLength(5);
    const dusk = nightFalls(b, 0);
    for (const at of CRAWL) {
      expect(coverAt(b, at), String(at)).toBe(true);
      for (let tick = dusk; tick < nightEnds(b, dusk); tick += 50) expect(sees(b, wolf, tick, at), `${at} at ${tick}`).toBe(false);
    }
  });

  test('has a foot for the grass on both sides, and none before its mouth and stones', () => {
    const png = readPng(new URL('../../content/kit/core/props/wolf_den.png', import.meta.url).pathname);
    const m = { w: png.width, h: png.height, d: Array.from({ length: png.width * png.height }, (_, q) => (png.data[q * 4 + 3]! > 16 ? 1 : 0)) };
    const feet = heapFeet(m, { x: 1000, y: 500, w: m.w, h: m.h }, [13, 51]);
    const cols = feet.map(([x]) => x - 1000);
    expect(cols).toEqual([...Array.from({ length: 13 }, (_, i) => i), ...Array.from({ length: 28 }, (_, i) => 52 + i)]);
    // the straight line of earth, not the crumbs that spill lower before the mouth
    expect(new Set(feet.map(([, y]) => y))).toEqual(new Set([547]));
    // mirrored, the open side goes over with the mouth
    expect(heapFeet(m, { x: 1000, y: 0, w: m.w, h: m.h }, [13, 51], true).map(([x]) => x - 1000)).toEqual(cols.map((c) => 79 - c).reverse());
  });
});
