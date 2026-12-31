/**
 * The still water's tone (tiles/still-tone-*.png) carries the lake's dark over the painted cut at its north end. The river above has no such cut: there the tone keeps the painting's own colour,
 * all of it. A new cut of the land once made the seam finder fire on the river, and the water showed pale squares (#1804).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';

/** the first scene row the lake's band reaches is 307 */
const RIVER_ROWS = 300;

test('the river above the lake is not toned', () => {
  const tone = PNG.sync.read(readFileSync(join(__dirname, '..', '..', 'game', 'public', 'painted', 'valley-v1', 'tiles', 'still-tone-0-0.png')));
  let toned = 0;
  for (let i = 0; i < RIVER_ROWS * tone.width * 4; i++) if (tone.data[i] !== 255) toned++;
  expect(toned).toBe(0);
});
