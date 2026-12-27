/** The rules of an open tile with ground of two heights (helpers/two-heights.ts) along the west meadow's bank. */
import { expect, test } from 'vitest';

import { cut, judged, land } from './helpers/two-heights';

judged(cut.filter(([x]) => x <= 8));

test('no jump comes down on 1,11: no step of the map leads from it, so she is never told there', () => {
  for (let x = 66; x < 128; x += 4) for (let y = 706; y < 768; y += 4) expect(land.ground.lands(x, y, land.near(x, y)), `${x},${y}`).toBe(false);
});
