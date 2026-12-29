/**
 * The finds the whole cut moved (#1804): each is reached on foot from every wake where it lies now, on open ground, beside its own tile.
 * Maru's coin and two of the hall's finds went out from under crowns the new cut draws whole; the mushroom patch went out from behind a bush.
 */
import { near } from '@game/kernel';
import { expect, test } from 'vitest';
import { wakes, walkFrom } from '../src/balance/reckon';
import { walkBitmap } from '../src/reach';
import { loadBundle } from './helpers/world';

const b = loadBundle();
const MOVED: readonly (readonly [id: string, x: number, y: number])[] = [
  ['core/forest-mushrooms#7', 23, 24],
  ['core/lantern-foot#0', 30, 19],
  ['core/ruins-hall#0', 23, 19],
  ['core/ruins-hall#2', 24, 18],
];

test.each(MOVED)('%s lies at %i,%i on open ground and every wake walks up to it', (id, x, y) => {
  expect(b.instances[id]).toMatchObject({ x, y });
  const open = walkBitmap(b);
  expect(open[y * b.map.width + x], 'its own tile is open').toBe(1);
  for (const w of wakes(b)) {
    const dist = walkFrom(b, open, w.at);
    const best = Math.min(...[...dist].flatMap((d, i) => (d >= 0 && near([i % b.map.width, Math.floor(i / b.map.width)], { x, y, w: 1, h: 1 }) ? [d] : [])));
    expect(best, `from ${w.pocket}`).toBeLessThan(Infinity);
  }
});
