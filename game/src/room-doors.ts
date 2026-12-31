/**
 * The doors into a character's room, as pure data (no scene, so a unit test reads them): a shop keeper's place is the door, a home's door is a house tile of its own
 * (DECISIONS 2026-12-21). The scene that opens behind them is scenes/room.ts.
 */
import { type Bundle, type PublicState, holds } from '@game/kernel';

/**
 * The NPC a door tile leads to, by "x,y": the keepers of shops with an interior (their place is the door), and the characters with a home (their `home.door` is a house tile and
 * they stand beside it, DECISIONS 2026-12-21).
 */
export function doorsOf(b: Bundle, npcTileOf: (id: string) => [number, number] | undefined): Map<string, string> {
  const doors = new Map<string, string>();
  for (const [id, npc] of Object.entries(b.npcs)) {
    if (npc.home) {
      doors.set(`${npc.home.door[0]},${npc.home.door[1]}`, id);
      continue;
    }
    if (!npc.shop || !b.shops[npc.shop]?.interior) continue;
    const t = npcTileOf(id);
    if (t) doors.set(`${t[0]},${t[1]}`, id);
  }
  return doors;
}

/** The tile of the door into a character's room: a home's own door tile, else their place (a shop's door). */
export function doorTileOf(b: Bundle, id: string, npcTileOf: (id: string) => [number, number] | undefined): [number, number] | undefined {
  const home = b.npcs[id]?.home;
  return home ? [home.door[0], home.door[1]] : npcTileOf(id);
}

/** Whether the door into this character's room opens at `tick` (the state's own is the last action's): a shop's always, a home's while its `when` holds. */
export function doorOpensFor(b: Bundle, state: PublicState, id: string, tick: number = state.tick): boolean {
  const home = b.npcs[id]?.home;
  return !home?.when || holds(b, state, home.when, tick);
}

/** How near a door into a room is when its boards are asked for, tiles. */
export const DOOR_NEAR = 8;

/** Whether a door lies within `DOOR_NEAR` of a tile. `doors`: their tiles, as `doorsOf` names them. */
export function nearDoor(doors: Iterable<string>, x: number, y: number): boolean {
  for (const at of doors) {
    const [dx, dy] = at.split(',').map(Number) as [number, number];
    if (Math.abs(dx - x) <= DOOR_NEAR && Math.abs(dy - y) <= DOOR_NEAR) return true;
  }
  return false;
}
