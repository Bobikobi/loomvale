/** The pit at night (pit-rim.ts): its broken rim stays to be seen, its hole is lost in the dark, and nothing is drawn where the day's picture draws nothing. */
import { join } from 'node:path';

import { expect, test } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { HOLE_NIGHT, RIM_NIGHT, rimAlpha } from '../src/pit-rim';

const pit = readPng(join(CONTENT_DIR, 'kit', 'core', 'props', 'hazard_pit.png'));
const at = (x: number, y: number): number => y * pit.width + x;

test("the rim of the kit's pit shows at night and its hole does not", () => {
  const night = rimAlpha(pit.data, pit.width, pit.height);
  const rim = Math.round(255 * RIM_NIGHT);
  const hole = Math.round(255 * HOLE_NIGHT);
  let [rims, holes] = [0, 0];
  for (let i = 0; i < night.length; i++) {
    const day = pit.data[i * 4 + 3]!;
    if (day === 0) expect(night[i]).toBe(0);
    else if (night[i] === rim) rims++;
    else if (night[i] === hole) holes++;
    else expect.fail(`pixel ${i % pit.width},${Math.floor(i / pit.width)} has ${night[i]}`);
  }
  // the middle of the mouth is the hole, the top and the bottom of the drawing are rim
  expect(night[at(32, 54)]).toBe(hole);
  expect(night[at(33, 42)]).toBe(rim);
  expect(night[at(33, 62)]).toBe(rim);
  expect(rims).toBeGreaterThan(250);
  expect(holes).toBeGreaterThan(200);
});
