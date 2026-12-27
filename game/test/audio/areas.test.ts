/** Where the birds live follows the map's own ground, the one the music and the steps go by. */
import { expect, test } from 'vitest';

import { type Area, areaAt } from '../../src/audio/areas';
import { DISTANCES, type SoundRow } from '../../src/audio/distance';
import { BIRDS } from '../../src/audio/nature-schedule';
import { VOICES } from '../../src/audio/recorded';

const ROWS = ['~_.', '"-.', '"-g', '#%g'];
const TAG: Record<string, string | undefined> = { '~': 'water', _: 'riverbank', '.': 'meadow', '"': 'grove', '-': 'path', g: 'town', '%': 'ruin', '#': 'cliff' };
const at = (x: number, y: number) => areaAt((tx, ty) => TAG[ROWS[ty]?.[tx] ?? ''], x, y);

test('a tree has the area of the ground it stands on, and on a path the one beside it', () => {
  expect([at(0, 0), at(1, 0), at(2, 0), at(0, 1), at(2, 2), at(1, 3)]).toEqual(['shore', 'shore', 'meadow', 'wood', 'town', 'ruins']);
  expect(at(1, 2)).toBe('ruins');
  // the tile under it is a path too: then the one to its right
  expect(at(1, 1)).toBe('meadow');
  expect(at(0, 3)).toBeUndefined();
});

test('every bird names its areas, and which areas still wait for a recording is known', () => {
  const singers = (area: Area) => Object.entries(BIRDS).filter(([id, { row }]) => VOICES[id as keyof typeof BIRDS] && (DISTANCES[row] as SoundRow).areas?.includes(area)).map(([id]) => id);
  for (const { row, hours: [from, to] } of Object.values(BIRDS)) {
    expect((DISTANCES[row] as SoundRow).areas?.length, row).toBeGreaterThan(0);
    expect(from).toBeLessThan(to);
  }
  expect(singers('wood')).toEqual(['songbird']);
  expect(singers('meadow')).toEqual(['songbird']);
  // a recording approved for one of these is a row in VOICES and its line here
  for (const area of ['shore', 'ruins', 'town'] as const) expect(singers(area), area).toEqual([]);
});
