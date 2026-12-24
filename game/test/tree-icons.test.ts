import { expect, it } from 'vitest';
import { iconScale } from '../src/treelook';
import { NODE_RADIUS } from '../src/treelayout';
import { TREE_UNIT } from '../src/ui/tree';

it('draws a small node\'s picture at 24 px at zoom 1, inside its ring', () => {
  const size = Math.round(NODE_RADIUS.small * 2 * TREE_UNIT);
  expect(iconScale(size)).toBe(1.5);
  // the longest picture reaches 43.8 of its 64 art pixels from the middle; the ring's inside is 1.5 px in from the edge
  expect((43.8 / 64) * 16 * iconScale(size)).toBeLessThanOrEqual(size / 2 - 1.5);
});
