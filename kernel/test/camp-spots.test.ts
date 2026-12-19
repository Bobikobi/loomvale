/**
 * The camp's spots (kernel/src/world.ts, CAMP_SPOTS): a spot is a place inside the camp slot, and a save holds only the ids of what
 * stands there, so moving a spot moves the building with it and loses nothing. Storage and workshop were moved one tile south of
 * the slot's top corners, where the painted valley has an oak's trunk each.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, CAMP_SPOTS, type State, campBuilt, campTile, makeWalkable, newState, step } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';

let b: Bundle;
let s0: State;

beforeAll(() => {
  b = loadBundle();
  const r = step(b, newState(b, 7), { t: 'start', starter: 'core/forager', name: 'T' }, 0);
  if (!r.ok) throw new Error(r.error);
  s0 = r.state;
});

describe('the camp spots', () => {
  test('every spot lies inside the camp slot and on a tile the map lets a player stand on', () => {
    const slot = b.map.slots.find((s) => s.kind === 'camp')!;
    const walk = makeWalkable(b);
    for (const [spot, [dx, dy]] of Object.entries(CAMP_SPOTS)) {
      expect(dx >= 0 && dx < slot.w && dy >= 0 && dy < slot.h, spot).toBe(true);
      const t = campTile(b, spot as keyof typeof CAMP_SPOTS)!;
      expect(walk(t[0], t[1], { restored: [], camp: [] }), `${spot} at ${t}`).toBe(true);
    }
    expect(new Set(Object.values(CAMP_SPOTS).map(([x, y]) => `${x},${y}`)).size).toBe(4);
  });

  test('a camp saved before the move keeps its buildings: the save holds ids, the tiles follow the spots', () => {
    const built = ['core/storage-chest', 'core/workshop', 'core/campfire'];
    for (const id of built) expect(b.camps[id], id).toBeDefined();
    // the save of a camp: ids only, no tile anywhere in it
    const saved = JSON.parse(JSON.stringify({ ...s0, player: { ...s0.player, camp: built } })) as State;
    expect(Object.keys(saved.player).filter((k) => /tile|camp.*at/i.test(k))).toEqual([]);
    expect(saved.player.camp).toEqual(built);
    for (const id of built) expect(campBuilt(b, saved, id), id).toBe(true);
    // each building stands on its spot's tile as now set, and blocks that tile
    const slot = b.map.slots.find((s) => s.kind === 'camp')!;
    const walk = makeWalkable(b);
    const view = { restored: [], camp: saved.player.camp };
    for (const id of built) {
      const spot = b.camps[id]!.slot;
      const t = campTile(b, spot)!;
      expect(t).toEqual([slot.x + CAMP_SPOTS[spot][0], slot.y + CAMP_SPOTS[spot][1]]);
      expect(walk(t[0], t[1], view), `${id} blocks ${t}`).toBe(false);
    }
  });
});
