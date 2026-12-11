import { describe, expect, test } from 'vitest';

import { bucketCentre, cameraMaps } from '../src/filter-bucket.js';

/** where the sprite's origin must be inside the filter frame: its own frame in the middle of the bigger one */
const wanted = (o: number, w: number, W: number): number => (W - w) / 2 + o * w;

describe('the see-through filter frame keeps the sprite in the middle of its bucket', () => {
  // frame sizes of real crowns (71 x 85 a woods oak, 200 x 180 a plate tree) in filters of the next multiple of 128, drawn at 1 / 4 (zoom 4), origin at the foot
  const cases: [number, number, number, number, number][] = [
    [0.44, 1, 71, 128, 4],
    [0.5, 1, 85, 128, 4],
    [0.5, 0.5, 200, 256, 4],
    [0.37, 1, 180, 256, 4],
    [0.5, 0.5, 128, 128, 4],
    [0.5, 1, 60, 128, 1],
  ];
  for (const [ox, oy, f, F, z] of cases) {
    test(`origin ${ox},${oy}, frame ${f} in ${F} at zoom ${z}`, () => {
      const pos = 1234.5;
      for (const o of [ox, oy]) {
        const c = bucketCentre(pos, o, f, F, z);
        expect(cameraMaps(pos, c, o, F, z)).toBeCloseTo(wanted(o, f, F), 6);
      }
    });
  }

  test('a frame that fills its bucket stays where Phaser\'s own focus puts it', () => {
    expect(bucketCentre(10, 0.3, 128, 128, 4)).toBeCloseTo(10 + 0.2 * 128, 9);
  });
});
