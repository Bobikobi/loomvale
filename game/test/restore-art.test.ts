/** T16 (public #1013): a restore's pixel tiles are drawn on the pixel ground and never over a painting that covers the slot, before or after the mend. */
import { beforeAll, describe, expect, test } from 'vitest';
import { type Bundle, findSlot } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { PAINTED_TOP_ROWS as N } from '../src/map-shift';
import { restoreArtShown, restoresOutsideBase, slotCovered } from '../src/restore-art';

const slot = { x: 4, y: 4, w: 2, h: 1 };

describe('a restore on the pixel ground', () => {
  test('draws its tiles (CI plays this ground): the before-tile, and the after-tile once mended', () => {
    expect(restoreArtShown(slotCovered(slot, undefined))).toBe(true);
  });
});

describe('a restore on a painted page', () => {
  test('draws no pixel tile over a painting that covers the slot, before or after the mend', () => {
    expect(restoreArtShown(slotCovered(slot, () => true))).toBe(false);
  });
  test('keeps its pixel tiles where the painting does not reach every tile of the slot', () => {
    expect(restoreArtShown(slotCovered(slot, (x) => x < 5))).toBe(true);
  });
});

describe('the content under the painted base', () => {
  let b: Bundle;
  beforeAll(() => {
    b = loadBundle();
  });
  test('every restore slot of the bundle lies inside the painted block (the map without its outer ring), so none is left without art', () => {
    const slots = Object.fromEntries(
      Object.entries(b.restores).map(([id, r]) => {
        const s = findSlot(b.map, r.place.slot);
        if (!s) throw new Error(`restore ${id}: slot ${r.place.slot} not found`);
        return [id, s];
      }),
    );
    expect(Object.keys(slots).length).toBeGreaterThan(0);
    expect(restoresOutsideBase(b.map.width, b.map.ground.length, slots)).toEqual([]);
  });
  test('the check finds a slot in the ring or on the shut rows', () => {
    expect(restoresOutsideBase(10, 10 + N, { in: { x: 1, y: 1 + N, w: 8, h: 8 }, edge: { x: 0, y: 3 + N, w: 1, h: 1 }, wide: { x: 8, y: 8 + N, w: 2, h: 1 }, above: { x: 4, y: N, w: 1, h: 1 } })).toEqual(['edge', 'wide', 'above']);
  });
});
