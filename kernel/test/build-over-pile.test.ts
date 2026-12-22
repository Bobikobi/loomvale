/** A camp part shuts its tile for good (`campTile`), and a dropped thing is picked up only from its own tile: no part is built over one. */
import { expect, test } from 'vitest';

import { campTile, groundKey, newState, step } from '@game/kernel';

import { bfsNear, loadBundle } from '../../tools/test/helpers/world.js';

test('a camp part is not built over what lies on its tile; with the tile cleared it is', () => {
  const bundle = loadBundle();
  const r = step(bundle, newState(bundle, 5), { t: 'start', race: 'core/human', name: '' }, 0);
  if (!r.ok) throw new Error(r.error);
  const s = r.state;
  const camp = Object.values(bundle.camps).find((c) => c.requires === undefined || c.requires.length === 0)!;
  const tile = campTile(bundle, camp.slot)!;
  for (const input of camp.inputs) s.player.bag[input.item] = input.qty;
  const at = bfsNear(bundle, s.player, s.player.at, { x: tile[0], y: tile[1], w: 1, h: 1 })!.find(([x, y], i, path) => i === path.length - 1 && (x !== tile[0] || y !== tile[1]))!;
  s.player.at = at;
  s.player.ground = { [groundKey(tile)]: { 'core/maru-house-key': 1 } };
  expect(step(bundle, s, { t: 'build', camp: camp.id, at }, 0)).toEqual({ ok: false, error: 'Something is already there.' });
  delete s.player.ground;
  expect(step(bundle, s, { t: 'build', camp: camp.id, at }, 0)).toMatchObject({ ok: true });
});
