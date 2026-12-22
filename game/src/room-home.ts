/**
 * The pieces of a character's home that the player can face and press A on (DECISIONS 2026-12-21, public #1521, PR 2b), as pure data so a unit test reads them: where the
 * desk and the wall piece stand in the cottage room, and what facing each one offers. What a home has is read from its content (a searchable hung on the home, a `note`
 * on it); the room draws a piece only when its data says so and reads no id.
 */
import type { Bundle } from '@game/kernel';
import { searchableInHome } from './text';

/** A home's back wall: three rows, and the floor is the player's from the fourth. */
export const HOME_BACK_ROWS = 3;

/** Where the desk stands: two tiles wide against the back wall, its feet on the foot of row 3 (the first floor row), in room units. */
export const DESK = { x: 32, bottom: 64, tiles: [[2, 3], [3, 3]] as ReadonlyArray<readonly [number, number]> };

/** Where the wall piece hangs: on the back wall right of the window, in room units; the wall tiles under it (row 2) are what the player faces from row 3. */
export const WALL_PIECE = { x: 80, y: 12, tiles: [[5, 2], [6, 2]] as ReadonlyArray<readonly [number, number]> };

/** Where the character stands in their own home at night (home-hours.ts), in tiles: on the floor left of the desk, clear of the way from the door to every piece. */
export const HOST_TILE: readonly [number, number] = [1, 4];

/** What pressing A on a faced piece does: look inside a searchable, or read a line in the character's voice, or talk to the character who is at home. */
export type HomeAct = { kind: 'search'; spot: string } | { kind: 'note'; text: string; by: string } | { kind: 'talk' };

export interface HomeFace {
  label: string;
  act: HomeAct;
}

/** The piece each faced tile ("x,y") of a character's home offers; empty for a home with neither. */
export function homeFaces(b: Bundle, npcId: string): Map<string, HomeFace> {
  const faces = new Map<string, HomeFace>();
  const npc = b.npcs[npcId];
  if (!npc?.home) return faces;
  const spot = searchableInHome(b, npcId);
  if (spot) for (const [x, y] of DESK.tiles) faces.set(`${x},${y}`, { label: `Search ${b.searchables[spot]!.title}`, act: { kind: 'search', spot } });
  if (npc.home.note) for (const [x, y] of WALL_PIECE.tiles) faces.set(`${x},${y}`, { label: 'Look at the map', act: { kind: 'note', text: npc.home.note, by: npc.name } });
  return faces;
}
