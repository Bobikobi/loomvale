/**
 * What a character's home offers to face (DECISIONS 2026-12-21, public #1521, PR 2b): Maru's desk is searched and his map is read, each from any floor tile that faces one of its
 * tiles (the faced tile decides, not the side); a shop room and a home with neither offer nothing. The pieces come from the content, so a creator's home gets its own with no code.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import type { Bundle } from '@game/kernel';
import { DESK, HOME_BACK_ROWS, HOST_TILE, WALL_PIECE, homeFaces } from '../src/room-home';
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
    expect(faces.size).toBe(DESK.tiles.length + WALL_PIECE.tiles.length);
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
    expect(HOME_PROPS).toEqual(['maru_desk', 'maru_map']);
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
});

describe("another character's room", () => {
  test("a shop keeper with no home offers nothing at the walls", () => {
    expect(homeFaces(b, 'core/trader').size).toBe(0);
  });
  test('a name that is no character offers nothing', () => {
    expect(homeFaces(b, 'core/nobody').size).toBe(0);
  });
});
