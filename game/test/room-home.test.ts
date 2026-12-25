/**
 * What a character's home offers to face (DECISIONS 2026-12-21, public #1521, PR 2b): Maru's desk is searched and his map is read, each from any floor tile that faces one of its
 * tiles (the faced tile decides, not the side); a shop room and a home with neither offer nothing. The pieces come from the content, so a creator's home gets its own with no code.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import type { Bundle } from '@game/kernel';
import { BARREL, BED, CELLAR_LINE, DESK, HOME_BACK_ROWS, HOME_COLS, HOME_DOOR, HOME_ROWS, HOST_TILE, SHELF, STAIRS, STAIRS_TOP, WALL_PIECE, homeBlocked, homeFaces, reachable, standingTiles } from '../src/room-home';
import { HOME_PROPS } from '../src/room-native';
import { loadBundle } from '../../tools/test/helpers/world';

let b: Bundle;

beforeAll(() => {
  b = loadBundle();
});

describe("Maru's room", () => {
  test('offers the desk to search on its two tiles and the map to read on the wall under it', () => {
    const faces = homeFaces(b, 'core/elder');
    for (const [x, y] of DESK.tiles) expect(faces.get(`${x},${y}`)).toEqual({ label: "Search Maru's desk", act: { kind: 'search', spot: 'core/maru-desk' } });
    for (const [x, y] of WALL_PIECE.tiles) {
      const f = faces.get(`${x},${y}`)!;
      expect(f.label).toBe('Look at the map');
      expect(f.act).toEqual({ kind: 'note', text: b.npcs['core/elder']!.home!.note, by: 'Elder Maru' });
    }
    expect(faces.get(`${STAIRS.tile[0]},${STAIRS.tile[1]}`)).toEqual({ label: 'Go down to the cellar', act: { kind: 'stairs', to: 'cellar' } });
    expect(faces.size).toBe(DESK.tiles.length + WALL_PIECE.tiles.length + 1);
  });

  test('the desk stands on the first floor row and the map on the wall, clear of the window and each other', () => {
    for (const [x, y] of DESK.tiles) expect([x, y]).toEqual([x, HOME_BACK_ROWS]);
    const deskCols = DESK.tiles.map(([x]) => x);
    for (const [x, y] of WALL_PIECE.tiles) {
      expect(y).toBe(HOME_BACK_ROWS - 1);
      expect(deskCols).not.toContain(x);
      expect(x).toBeLessThan(7);
    }
    // the window takes the first 23 room units; the desk and the map start right of it
    expect(DESK.x).toBeGreaterThanOrEqual(23);
    expect(WALL_PIECE.x).toBeGreaterThan(DESK.x + 2 * 16 - 1);
  });

  test("the desk's table hangs on Maru's home and holds rows (the build prices them, tools/src/search.ts)", () => {
    const def = b.searchables['core/maru-desk']!;
    expect(def.place).toEqual({ home: 'core/elder' });
    expect(def.rows.length).toBeGreaterThan(0);
  });

  test("the map's line is Maru's, one box, and the room loads the pieces' sheets", () => {
    const note = b.npcs['core/elder']!.home!.note!;
    expect(note.length).toBeLessThanOrEqual(80);
    expect(HOME_PROPS).toEqual(['maru_desk', 'maru_map', 'shelf', 'pear_barrel', 'maru_bed', 'maru_stairs', 'hanging_lantern']);
  });
});

describe("Maru's room: the way through it", () => {
  const house = () => homeBlocked(b, 'core/elder');
  const cellar = () => homeBlocked(b, 'core/elder', true);

  test('the shelf and the barrel stand on the floor of the room, apart from every other piece', () => {
    const taken = new Set<string>([...DESK.tiles, ...WALL_PIECE.tiles, STAIRS.tile].map(([x, y]) => `${x},${y}`));
    for (const [x, y] of [SHELF.tile, BARREL.tile]) {
      expect(y).toBeGreaterThanOrEqual(HOME_BACK_ROWS);
      expect(x).toBeLessThan(HOME_COLS);
      expect(taken.has(`${x},${y}`)).toBe(false);
      expect(house().has(`${x},${y}`)).toBe(true);
    }
  });

  test('the door, the runner and the mat are never blocked, and the door is the way out', () => {
    for (let y = HOME_BACK_ROWS; y < HOME_ROWS; y++) expect(house().has(`${HOME_DOOR},${y}`)).toBe(y === HOME_BACK_ROWS);
    expect(reachable(house(), [HOME_DOOR, HOME_ROWS - 1])).toBe(true);
  });

  test('from the door the player can stand facing the desk, the map and the stairs', () => {
    const blocked = house();
    for (const piece of [...DESK.tiles, ...WALL_PIECE.tiles, STAIRS.tile]) {
      const spots = standingTiles(blocked, piece).filter((t) => reachable(blocked, t));
      expect(spots.length, `no way to face ${piece}`).toBeGreaterThan(0);
    }
    expect(reachable(blocked, STAIRS_TOP)).toBe(true);
  });

  test('every floor tile that is not a body is reachable from the door: nothing is walled in', () => {
    const blocked = house();
    for (let y = HOME_BACK_ROWS; y < HOME_ROWS; y++) for (let x = 0; x < HOME_COLS; x++) if (!blocked.has(`${x},${y}`)) expect(reachable(blocked, [x, y]), `${x},${y}`).toBe(true);
  });

  test("the cellar: the bed is faced from the floor below it, reachable from the foot of the stairs, and the way back up is the door", () => {
    const faces = homeFaces(b, 'core/elder', true);
    for (const [x, y] of BED.tiles) expect(faces.get(`${x},${y}`)).toEqual({ label: 'Sleep', act: { kind: 'sleep', place: 'core/elder' } });
    expect(faces.size).toBe(BED.tiles.length);
    const blocked = cellar();
    for (const piece of BED.tiles) expect(standingTiles(blocked, piece).filter((t) => reachable(blocked, t)).length).toBeGreaterThan(0);
    expect(blocked.has(`${HOME_DOOR},${HOME_ROWS - 1}`)).toBe(false);
  });

  test('the first way down says what the cellar is, in one short line that states nothing of the past', () => {
    expect(CELLAR_LINE).toBe('This cellar is yours to sleep in.');
    expect(CELLAR_LINE.length).toBeLessThanOrEqual(80);
  });

  test('a home without a bed has no stairs and no cellar bed', () => {
    const elder = b.npcs['core/elder']!;
    const plain = { ...b, npcs: { ...b.npcs, 'core/elder': { ...elder, home: { ...elder.home!, bed: undefined } } } } as Bundle;
    expect([...homeFaces(plain, 'core/elder').values()].some((f) => f.act.kind === 'stairs')).toBe(false);
    expect(homeFaces(plain, 'core/elder', true).size).toBe(0);
  });
});

describe('Maru at home', () => {
  test('stands on open floor: off the desk, the runner to the door and the tiles the map is read from, with floor on three sides to talk to him from', () => {
    const [x, y] = HOST_TILE;
    expect(y).toBeGreaterThan(HOME_BACK_ROWS - 1);
    expect(DESK.tiles.map(String)).not.toContain(String(HOST_TILE));
    // the door's column is 3 and the runner lies along it; the desk and the map are faced from row 4 and row 3
    expect(x).not.toBe(3);
    expect(DESK.tiles.map(([dx, dy]) => String([dx, dy + 1]))).not.toContain(String(HOST_TILE));
    expect(WALL_PIECE.tiles.map(([wx, wy]) => String([wx, wy + 1]))).not.toContain(String(HOST_TILE));
    const taken = new Set([...DESK.tiles.map(String), String(HOST_TILE)]);
    const open = ([[x - 1, y], [x + 1, y], [x, y + 1]] as const).filter(([nx, ny]) => nx >= 0 && nx < 7 && ny < 9 && !taken.has(String([nx, ny])));
    expect(open).toHaveLength(3);
  });

  test('with him in the room every piece can still be faced, and no floor tile is walled in', () => {
    const blocked = new Set([...homeBlocked(b, 'core/elder'), HOST_TILE.join(',')]);
    for (const piece of [...DESK.tiles, ...WALL_PIECE.tiles, STAIRS.tile]) expect(standingTiles(blocked, piece).some((t) => reachable(blocked, t)), `no way to face ${piece}`).toBe(true);
    for (let y = HOME_BACK_ROWS; y < HOME_ROWS; y++) for (let x = 0; x < HOME_COLS; x++) if (!blocked.has(`${x},${y}`)) expect(reachable(blocked, [x, y]), `${x},${y}`).toBe(true);
    expect(homeBlocked(b, 'core/elder').has(HOST_TILE.join(','))).toBe(false);
  });
});

describe("another character's room", () => {
  test("a shop keeper with no home offers nothing at the walls", () => {
    expect(homeFaces(b, 'core/trader').size).toBe(0);
  });
  test('a name that is no character offers nothing', () => {
    expect(homeFaces(b, 'core/nobody').size).toBe(0);
  });
});
