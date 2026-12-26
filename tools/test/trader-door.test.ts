/**
 * Pell's door is the tile under the door the painted house draws (public #1521): the shop slot `core/trader-stall` sits at x 18, one tile right of where the pixel valley's
 * house stood, so a player pushing in from the step in front of it walks into the drawn opening. Nothing a player saved names that tile: a quest step is held by the quest's
 * id, so a save taken before the move turns the task in from the old doorstep (still next to the door) and from the new one alike.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, makeWalkable, newState, npcTile, step } from '@game/kernel';

import { loadBundle } from './helpers/world.js';

let bundle: Bundle;

beforeAll(() => {
  bundle = loadBundle();
});

const DOOR: [number, number] = [18, 6];
const STEP: [number, number] = [18, 7];
/** where the same door and its step stood before the move */
const OLD_STEP: [number, number] = [17, 7];
const OLD_DOOR: [number, number] = [17, 6];

describe("Pell's shop door", () => {
  test('is the slot at (18, 6): the keeper stands in the door and the step in front of it is open ground', () => {
    const slot = bundle.map.slots.find((s) => s.id === 'core/trader-stall')!;
    expect([slot.x, slot.y, slot.w, slot.h]).toEqual([DOOR[0], DOOR[1], 1, 1]);
    expect(npcTile(bundle, 'core/trader')).toEqual(DOOR);
    const walkable = makeWalkable(bundle);
    const view = newState(bundle, 1).player;
    expect(walkable(STEP[0], STEP[1], view)).toBe(true);
    expect(walkable(OLD_STEP[0], OLD_STEP[1], view)).toBe(true);
    // the door tile is the keeper's, and the tile it left is wall again: no way round the door into the house
    expect(walkable(DOOR[0], DOOR[1], view)).toBe(false);
    expect(walkable(OLD_DOOR[0], OLD_DOOR[1], view)).toBe(false);
  });

  test('turns in a task taken before the move: a save carried through JSON turns in from the old doorstep and from the new one', () => {
    for (const from of [OLD_STEP, STEP]) {
      const started = step(bundle, newState(bundle, 7), { t: 'start', race: 'core/elf', name: 'Tester' }, 0);
      if (!started.ok) throw new Error(started.error);
      const base: State = structuredClone(started.state);
      base.player.quests['core/into-town'] = 'done';
      base.player.quests['core/herbs-for-pell'] = 'active';
      base.player.bag['core/sunleaf'] = 1;
      base.player.at = [from[0], from[1]];
      // the save: only what the state holds, nothing of the map
      const saved = JSON.parse(JSON.stringify(base)) as State;
      const result = step(bundle, saved, { t: 'turnin', quest: 'core/herbs-for-pell', at: [from[0], from[1]] }, saved.tick);
      if (!result.ok) throw new Error(`from ${from}: ${result.error}`);
      expect(result.state.player.quests['core/herbs-for-pell'], `from ${from}`).toBe('done');
      expect(result.events.some((e) => e.e === 'quest' && e.state === 'done')).toBe(true);
    }
  });
});
