/**
 * The pieces of a character's home that the player can face and press A on (DECISIONS 2026-12-21, public #1521, PR 2b), as pure data so a unit test reads them: where the
 * desk and the wall piece stand in the cottage room, and what facing each one offers. What a home has is read from its content (a searchable hung on the home, a `note`
 * on it); the room draws a piece only when its data says so and reads no id.
 */
import type { Bundle } from '@game/kernel';
import { searchableInHome } from './text';

/** The room in tiles (the scene's COLS, ROWS and DOOR: the room scene imports them from here). */
export const HOME_COLS = 7;
export const HOME_ROWS = 9;
export const HOME_DOOR = 3;

/** A home's back wall: three rows, and the floor is the player's from the fourth. */
export const HOME_BACK_ROWS = 3;

/** Where the desk stands: two tiles wide against the back wall, its feet on the foot of row 3 (the first floor row), in room units. */
export const DESK = { x: 32, bottom: 64, tiles: [[2, 3], [3, 3]] as ReadonlyArray<readonly [number, number]> };

/** Where the wall piece hangs: on the back wall right of the window, in room units; the wall tiles under it (row 2) are what the player faces from row 3. */
export const WALL_PIECE = { x: 80, y: 12, tiles: [[5, 2], [6, 2]] as ReadonlyArray<readonly [number, number]> };

/** Where the character stands in their own home at night (home-hours.ts), in tiles: on the floor left of the desk, clear of the way from the door to every piece. */
export const HOST_TILE: readonly [number, number] = [1, 4];
/** Where the lantern hangs, in room units: its chain's top on the beam, over the desk; the height of its flame, and its light at night (room-shade.ts), full down the wall to near the desk. */
export const LAMP = { x: 48, top: 3, flame: 9.5, heart: 24, reach: 104 } as const;

/** A small shelf of jars on the first floor row between the desk and the map, a barrel against the right wall: furniture of the cottage, stood on the floor, blocking their one tile each (DECISIONS 2026-12-22, the manager's pick from the existing kit). */
export const SHELF = { name: 'shelf', cx: 72, bottom: 64, tile: [4, 3] as readonly [number, number] };
export const BARREL = { name: 'pear_barrel', cx: 104, bottom: 112, tile: [6, 6] as readonly [number, number] };

/** The stairs down to the cellar a home's `bed` gives: on the left wall, faced from the floor tile beside them. */
export const STAIRS = { prop: 'maru_stairs', tile: [0, 6] as readonly [number, number] };

/** The cellar's bed: two tiles wide on the first floor row, in line with the runner, faced from the row below. */
export const BED = { prop: 'maru_bed', x: 32, bottom: 64, tiles: [[2, 3], [3, 3]] as ReadonlyArray<readonly [number, number]> };

/** What the cellar is, said once on the first way down in a page's life (no stored value: a reload says it again), in the character's voice. */
export const CELLAR_LINE = 'This cellar is yours to sleep in.';

/** Where the player stands when they come up the cellar stairs: the floor tile beside them. */
export const STAIRS_TOP: readonly [number, number] = [1, 6];

/** What pressing A on a faced piece does: look inside a searchable, read a line in the character's voice, take the stairs, lie down in the bed, or talk to the character who is at home. */
export type HomeAct =
  | { kind: 'search'; spot: string }
  | { kind: 'note'; text: string; by: string }
  | { kind: 'stairs'; to: 'cellar' }
  | { kind: 'sleep'; place: string }
  | { kind: 'talk' };

export interface HomeFace {
  label: string;
  act: HomeAct;
}

/** The piece each faced tile ("x,y") of a character's home offers: the house room, or its cellar; empty for a home with nothing to offer. */
export function homeFaces(b: Bundle, npcId: string, cellar = false): Map<string, HomeFace> {
  const faces = new Map<string, HomeFace>();
  const npc = b.npcs[npcId];
  if (!npc?.home) return faces;
  if (cellar) {
    if (npc.home.bed) for (const [x, y] of BED.tiles) faces.set(`${x},${y}`, { label: 'Sleep', act: { kind: 'sleep', place: npcId } });
    return faces;
  }
  const spot = searchableInHome(b, npcId);
  if (spot) for (const [x, y] of DESK.tiles) faces.set(`${x},${y}`, { label: `Search ${b.searchables[spot]!.title}`, act: { kind: 'search', spot } });
  if (npc.home.note) for (const [x, y] of WALL_PIECE.tiles) faces.set(`${x},${y}`, { label: 'Look at the map', act: { kind: 'note', text: npc.home.note, by: npc.name } });
  if (npc.home.bed) faces.set(`${STAIRS.tile[0]},${STAIRS.tile[1]}`, { label: 'Go down to the cellar', act: { kind: 'stairs', to: 'cellar' } });
  return faces;
}

/** The tiles ("x,y") nobody stands on in a home's room or its cellar: the back wall, and each piece that has a body. The room scene blocks exactly these. */
export function homeBlocked(b: Bundle, npcId: string, cellar = false): Set<string> {
  const out = new Set<string>();
  for (let y = 0; y < HOME_BACK_ROWS; y++) for (let x = 0; x < HOME_COLS; x++) out.add(`${x},${y}`);
  for (const k of homeFaces(b, npcId, cellar).keys()) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    // a note hangs in the wall rows, already blocked; every other faced tile is a body on the floor
    out.add(`${x},${y}`);
  }
  if (!cellar && b.npcs[npcId]?.home) for (const [x, y] of [SHELF.tile, BARREL.tile]) out.add(`${x},${y}`);
  return out;
}

/** Whether a floor tile ("x,y") is reachable on foot from the door (4-way steps, over tiles `blocked` does not hold). */
export function reachable(blocked: ReadonlySet<string>, to: readonly [number, number], from: readonly [number, number] = [HOME_DOOR, HOME_ROWS - 1]): boolean {
  const seen = new Set<string>([`${from[0]},${from[1]}`]);
  const queue: [number, number][] = [[from[0], from[1]]];
  while (queue.length) {
    const [x, y] = queue.shift()!;
    if (x === to[0] && y === to[1]) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const k = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= HOME_COLS || ny >= HOME_ROWS || seen.has(k) || blocked.has(k)) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return false;
}

/** The floor tiles the player may stand on to face a piece at (x, y): the four neighbours the room leaves open. */
export function standingTiles(blocked: ReadonlySet<string>, [x, y]: readonly [number, number]): [number, number][] {
  return ([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][]).filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < HOME_COLS && ny < HOME_ROWS && !blocked.has(`${nx},${ny}`));
}
