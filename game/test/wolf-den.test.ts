/** The bank wolf's den: a solid mound beside its round, on a tile that was one of six covers; the crawl past it stays hidden all night. */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, coverAt, type Hazard, hazardsOf, nightEnds, nightFalls, sees, type Tile } from '@game/kernel';
import { kitRest } from '../src/cast';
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
});
