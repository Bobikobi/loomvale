/**
 * Maru's house (DECISIONS 2026-12-21, the owner): a character's `home` is a door of its own, a house tile above a step, and it opens only while its `when` holds (his key). The
 * keeper of a shop with an interior keeps the old rule: the place is the door and the door is always open.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { type Bundle, type State, makeWalkable, newState, npcTile, step } from '@game/kernel';
import { doorOpensFor, doorTileOf, doorsOf, DOOR_NEAR, nearDoor } from '../src/room-doors';
import { loadBundle } from '../../tools/test/helpers/world';

let b: Bundle;

beforeAll(() => {
  b = loadBundle();
});

function started(): State {
  const r = step(b, newState(b, 1), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

describe("Maru's door", () => {
  test('is a house tile above a free step, and Maru stands beside the step, not on it', () => {
    const home = b.npcs['core/elder']!.home!;
    expect(home.door).toEqual([13, 1]);
    const walkable = makeWalkable(b);
    const view = { restored: [], camp: [] };
    expect(walkable(home.door[0], home.door[1], view)).toBe(false);
    expect(walkable(home.door[0], home.door[1] + 1, view)).toBe(true);
    const maru = npcTile(b, 'core/elder')!;
    expect(maru).not.toEqual([home.door[0], home.door[1] + 1]);
    expect(Math.abs(maru[0] - home.door[0]) + Math.abs(maru[1] - (home.door[1] + 1))).toBe(1);
  });

  test("is on the land's door list beside Pell's, whose place is her door", () => {
    const doors = doorsOf(b, (id) => npcTile(b, id));
    expect([...doors.entries()].sort()).toEqual([['13,1', 'core/elder'], ['18,1', 'core/trader']]);
    expect(doorTileOf(b, 'core/elder', (id) => npcTile(b, id))).toEqual([13, 1]);
    expect(doorTileOf(b, 'core/trader', (id) => npcTile(b, id))).toEqual([18, 1]);
  });

  test('is near within some tiles of either door, so the boards behind it are asked for on the way', () => {
    const doors = doorsOf(b, (id) => npcTile(b, id));
    expect(nearDoor(doors.keys(), 13, 1 + DOOR_NEAR)).toBe(true);
    expect(nearDoor(doors.keys(), 18 + DOOR_NEAR, 2)).toBe(true);
    expect(nearDoor(doors.keys(), 13, 2 + DOOR_NEAR)).toBe(false);
    expect(nearDoor(doors.keys(), 19 + DOOR_NEAR, 2)).toBe(false);
  });

  test("opens with the key and not without, while Pell's door is always open", () => {
    const s = started();
    expect(doorOpensFor(b, s, 'core/elder')).toBe(false);
    s.player.bag['core/maru-house-key'] = 1;
    expect(doorOpensFor(b, s, 'core/elder')).toBe(true);
    expect(doorOpensFor(b, started(), 'core/trader')).toBe(true);
  });

  test('is shut by a line that says so, and the key is no thing a shop prices', () => {
    expect(b.npcs['core/elder']!.home!.locked).toBe('The door is locked.');
    expect(b.values['core/maru-house-key'] ?? 0).toBe(0);
  });

  test("the quest hands the key over and says why Maru needed it (the owner's B, 21.12)", () => {
    const q = b.quests['core/a-coin-for-maru']!;
    expect(q.reward?.items?.map((i) => i.item)).toContain('core/maru-house-key');
    const said = (q.talk?.done ?? []).join(' ');
    expect(said).toContain('my key with it');
    expect(said).toContain('I buried both the day the bells first rang. My door stayed shut');
    expect(said).not.toContain('lives here');
  });
});
