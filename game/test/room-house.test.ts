/** Maru's new house as data: it agrees with its painting outside, keeps the measures of the picture the owner picked from, and every thing in it can be walked to. */
import { describe, expect, test } from 'vitest';
import openingsFile from '../painted/valley-v1.openings.json';
import { BODY, CELL, type House, HOUSES, cellsOf, houseBlocked, houseDisagrees, houseFaces, housePlayable, houseReach } from '../src/room-house';
import { roomZoom } from '../src/room-view';

const openings = openingsFile.openings as unknown as Record<string, { kind: string; box: [number, number, number, number] }[]>;
const doorOf = (h: House): [number, number] => {
  const d = openings[h.outside.piece]?.find((o) => o.kind === 'door');
  if (!d) throw new Error(`no door is drawn on piece ${h.outside.piece}: the house was repainted, measure it again`);
  return [d.box[0], d.box[2]];
};
const maru = HOUSES['core/elder']!;
const piece = (name: string) => maru.pieces.find((p) => p.name === name)!;
const bodies = (n: number) => n / BODY;

describe('every house agrees with its painting outside', () => {
  test.each(Object.entries(HOUSES))('%s: the way in and the hearth stand where the door and the chimney do', (_id, h) => {
    expect(houseDisagrees(h, doorOf(h))).toEqual([]);
  });

  test('a way in at the middle, and a hearth across from its chimney, are refused', () => {
    expect(houseDisagrees({ ...maru, door: 7 }, doorOf(maru))).toEqual(['the way in is at 50% inside, the door at 45% outside']);
    expect(houseDisagrees({ ...maru, hearth: 'left' }, doorOf(maru))).toHaveLength(2);
  });
});

describe("Maru's house", () => {
  test('keeps the measures of the picked picture, in body heights', () => {
    expect(bodies(maru.cols * CELL)).toBeCloseTo(5, 5);
    expect(bodies((maru.rows - maru.wall) * CELL)).toBeCloseTo(2, 5);
    expect(bodies(piece('washroom door').box[3])).toBeCloseTo(1.2, 1);
    expect(bodies(piece('bed').box[3])).toBeCloseTo(1.35, 1);
    expect(bodies(piece('desk').box[2])).toBeCloseTo(0.85, 1);
  });

  test('is seen whole on a 1080 screen, at two screen pixels an art pixel', () => {
    expect(roomZoom(1920, 1080, maru.cols * CELL + 8, maru.rows * CELL + 8)).toBe(8);
  });

  test('every piece stands inside the room, and no two bodies take one cell', () => {
    const taken = new Map<string, string>();
    for (const p of maru.pieces) {
      const [x, y, w, h] = p.box;
      expect(x >= 0 && y >= 0 && x + w <= maru.cols * CELL && y + h <= maru.rows * CELL, p.name).toBe(true);
      for (const c of p.body ? cellsOf(p.body) : []) {
        expect(taken.get(c), `${p.name} on ${c}`).toBeUndefined();
        taken.set(c, p.name);
      }
    }
  });

  test('the desk, the map, the stairs and the washroom door can each be stood at, and no free cell is walled in', () => {
    expect([...housePlayable(maru)].sort()).toEqual(['map', 'search', 'shut', 'stairs']);
    const free = maru.cols * maru.rows - houseBlocked(maru).size;
    expect(houseReach(maru).size).toBe(free);
    expect(houseFaces(maru).get('3,5')).toBe('search');
  });

  test('the kitchen is entered beside the post, and nowhere else', () => {
    expect(houseReach(maru).has('12,8')).toBe(true);
    const shut: House = { ...maru, pieces: [...maru.pieces, { name: 'plug', box: [80, 56, 4, 16], body: [10, 7, 1, 2] }] };
    expect(houseReach(shut).has('12,8')).toBe(false);
  });
});
