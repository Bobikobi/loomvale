import { expect, test } from 'vitest';
import { type Bundle, type Tile, newState } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { pilesInReach } from '../src/scenes/piles';

test('the list offers a pile on a shut diagonal tile and keeps duplicate items underfoot', () => {
  const base = loadBundle();
  const b: Bundle = {
    ...base,
    map: { ...base.map, width: 3, height: 3, ground: ['T.~', '...', '...'], props: [], slots: [] },
    npcs: {}, restores: {},
  };
  const s = newState(b, 5);
  const at: Tile = [1, 1];
  s.player.ground = {
    '0,0': { 'core/axe': 1, 'core/log': 1 },
    '1,0': { 'core/stone': 1 },
    '2,0': { 'core/stone': 1 },
    '1,1': { 'core/log': 1 },
  };

  expect(pilesInReach(b, s, at, [0, 0])).toEqual(['core/axe']);
  expect(pilesInReach(b, s, at, at)).toEqual(['core/log']);
  expect(pilesInReach(b, s, at, [1, 0])).toEqual([]);
  expect(pilesInReach(b, s, at, [2, 0])).toEqual([]);
});
