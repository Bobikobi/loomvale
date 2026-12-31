/** The sizes of a painted room's things beside the person in it: the shop drawn on 22.12 is refused, the houses of today pass. */
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../src/load';
import { checkRoomSizes } from '../src/room-sizes-check';
import { type RoomSize, roomSizeProblem, roomSizeProblems, timesLife } from '../src/kit/room-sizes';

/** The shop as it was drawn on 22.12, art px beside a person of 70 (docs/design/places/valley-room.md, its first sizes). */
const OLD_SHOP: readonly (readonly [string, RoomSize, number, number])[] = [
  ['counter', { w: 2.8 }, 320, 79],
  ['chimney', { w: 2 }, 256, 191],
  ['window', { w: 1 }, 88, 80],
  ['jar shelf', { w: 1 }, 73, 70],
  ['pear barrel', { h: 0.75 }, 39, 49],
  ['cat', { w: 0.45 }, 45, 39],
  ['scales', { w: 0.4 }, 43, 39],
  ['tea mug', { w: 0.12 }, 31, 27],
];

describe('the things of a painted room beside the person in it', () => {
  test('every room of the game passes', () => {
    expect(checkRoomSizes(REPO_ROOT)).toEqual([]);
  });

  test.each(OLD_SHOP)('the old shop: its %s is refused', (_name, size, w, h) => {
    expect(roomSizeProblem(size, w, h, 70)).toMatch(/times life/);
  });

  test('a thing of life size passes, and 1.3 times life is the edge', () => {
    expect(timesLife(96, 1.75)).toBe(1);
    expect(roomSizeProblem({ h: 1.75 }, 10, 124)).toBeUndefined();
    expect(roomSizeProblem({ h: 1.75 }, 10, 126)).toMatch(/1\.31 times life/);
  });

  test('a piece that stands in a room with no row, and a row with no piece, are named', () => {
    const room = { id: 'x', stand: [{ id: 'crate' }], objects: [{ id: 'crate', frame: [0, 0, 20, 20] }] };
    expect(roomSizeProblems(room, {})).toEqual([expect.stringContaining('crate has no row')]);
    expect(roomSizeProblems(room, { crate: { w: 0.5 }, jar: { h: 0.3 } })).toEqual([expect.stringContaining('jar has a size')]);
  });
});
