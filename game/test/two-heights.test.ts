/** The rules of an open tile with ground of two heights (helpers/two-heights.ts) on the terraces and in the south hall. The west meadow's bank has a file of its own, so the two run side by side. */
import { expect, test } from 'vitest';

import { ART_PX } from '../src/walking';
import { cut, judged, land, level } from './helpers/two-heights';

test('the valley has twenty-five open tiles a wall runs through, ten of them along the west meadow\'s bank', () => {
  // The oak moved south from 15,28. This list follows the open ground cut by the wall.
  expect(cut.filter(([x]) => x > 8).map(String).sort()).toEqual(['13,28', '14,28', '15,28', '16,28', '17,28', '18,28', '24,27', '26,27', '36,11', '36,12', '36,13', '36,14', '37,14', '37,8', '38,15']);
  expect(cut.filter(([x]) => x <= 8).map(String).sort()).toEqual(['1,11', '2,10', '2,11', '3,10', '3,9', '4,9', '5,8', '6,7', '6,8', '7,7']);
});

judged(cut.filter(([x]) => x > 8));

test('from under the terrace\'s front wall she hops up onto the ledge before its step wall, and it is the terrace\'s height', () => {
  const [x, y] = [37.5 * ART_PX, 15.5 * ART_PX];
  expect(land.free(x, y)).toBe(true);
  expect(land.jumps(x, y, [37, 15]).find((j) => j.pace === 'stand' && j.way[1] === -1)?.to).toEqual([37.5 * ART_PX, 14.5 * ART_PX]);
  expect([level([37, 15]), level([37, 14])]).toEqual([0, 1]);
});
