/** Where the birds live follows the map's own ground, the one the music and the steps go by. */
import { expect, test } from 'vitest';
import { tagAt } from '@game/kernel';

import { loadBundle } from '../../../tools/test/helpers/world';
import { AREA_BIRD_IDS, AREA_BIRDS } from '../../src/audio/area-birds';
import { type Area, areaAt } from '../../src/audio/areas';
import { livesIn } from '../../src/audio/nature-schedule';
import { VOICES } from '../../src/audio/recorded';
import { natureAt } from '../../src/soundscape';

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

test('every area has the birds the owner heard for it, each with its recording', () => {
  const own = (area: Area) => AREA_BIRD_IDS.filter((id) => AREA_BIRDS[id].area === area);
  expect(own('wood')).toEqual(['woodpecker', 'woodpecker-deep', 'song-thrush', 'nightingale']);
  expect(own('meadow')).toEqual(['skylark', 'corn-bunting']);
  expect(own('shore')).toEqual(['sandpiper', 'coot']);
  expect(own('ruins')).toEqual(['black-redstart', 'rock-thrush']);
  expect(own('town')).toEqual(['wood-pigeon', 'blackbird']);
  for (const id of ['songbird', ...AREA_BIRD_IDS] as const) expect(VOICES[id], id).toBeDefined();
  // the songbird stays where it was
  expect((['wood', 'meadow', 'shore', 'ruins', 'town'] as const).filter((area) => livesIn('songbird', area))).toEqual(['wood', 'meadow']);
});

test('the birds of the open ground call from their own area of the map, the shore\'s from beside the water', () => {
  const b = loadBundle();
  const trees = [{ x: 0, y: 0, area: 'wood' as const }];
  const { perches } = natureAt(b, 0, 5, 5, 0, undefined, undefined, trees);
  const tag = { meadow: 'meadow', shore: 'riverbank', ruins: 'ruin', town: 'town' } as Record<Area, string>;
  const count: Partial<Record<Area, number>> = {};
  for (const { x, y, area } of perches!) {
    count[area!] = (count[area!] ?? 0) + 1;
    expect(tagAt(b.map, x, y)).toBe(tag[area!]);
    if (area === 'shore') expect([[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dx, dy]) => tagAt(b.map, x + dx!, y + dy!) === 'water')).toBe(true);
  }
  for (const area of ['meadow', 'shore', 'ruins', 'town'] as const) expect(count[area], area).toBeGreaterThan(20);
  // one list for the whole visit, and none where the trees are not the drawn land's
  expect(natureAt(b, 250, 9, 9, 0, undefined, undefined, trees).perches).toBe(perches);
  expect(natureAt(b, 0, 5, 5, 0).perches).toBeUndefined();
});
