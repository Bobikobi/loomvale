/** Maru's new house as data: it agrees with its painting outside, keeps the measures of the picture the owner picked from, and every thing in it can be walked to. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import openingsFile from '../painted/valley-v1.openings.json';
import { BODY, CELL, type House, HOUSES, cellsOf, houseBlocked, houseDisagrees, houseFaces, houseHoles, housePlayable, houseReach } from '../src/room-house';
import { roomZoom } from '../src/room-view';
import { ART_PX, BODY_BOX, Walker } from '../src/walking';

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

describe('the character at home', () => {
  test.each(Object.entries(HOUSES).filter(([, h]) => !h.keeper))('%s: stands on open floor, off the way in, and every thing and every floor cell can still be reached beside them', (_id, h) => {
    const taken = cellsOf(h.host);
    const open = houseReach(h);
    for (const c of taken) expect(open.has(c), `cell ${c}`).toBe(true);
    expect(taken.some((c) => Number(c.split(',')[0]) === h.door)).toBe(false);
    const home: House = { ...h, pieces: [...h.pieces, { name: 'host', box: [0, 0, 1, 1], body: h.host }] };
    expect([...houseReach(home)].sort()).toEqual([...open].filter((c) => !taken.includes(c)).sort());
    expect([...housePlayable(home)].sort()).toEqual([...housePlayable(h)].sort());
    // faced from the front and from a side
    const [x, y, w, d] = h.host;
    expect(houseReach(home).has(`${x},${y + d}`)).toBe(true);
    expect(houseReach(home).has(`${x - 1},${y}`) || houseReach(home).has(`${x + w},${y}`)).toBe(true);
  });
});

describe('the keeper of a shop', () => {
  test.each(Object.entries(HOUSES).filter(([, h]) => h.keeper))('%s: stands behind the counter where nobody comes, and is talked to across it from every cell before it', (_id, h) => {
    const open = houseReach(h);
    for (const c of cellsOf(h.host)) expect(open.has(c), `cell ${c}`).toBe(false);
    const counter = h.pieces.find((p) => p.act === 'talk')!;
    const [x, y, w, d] = counter.body!;
    // the ends of the counter are the keeper's to walk to: the whole row behind it is their floor
    for (let i = x; i < x + w; i++) expect(open.has(`${i},${y}`), `behind the counter at ${i}`).toBe(false);
    const faces = houseFaces(h);
    for (let i = x; i < x + w; i++) {
      expect(open.has(`${i},${y + d}`), `before the counter at ${i}`).toBe(true);
      expect(faces.get(`${i},${y + d - 1}`)).toBe('talk');
    }
    // the feet are covered by the counter, and enough above them that nobody seems to stand on its edge; the head is over it
    const feet = (h.host[1] + h.host[3]) * CELL + (h.hostDown ?? 0);
    expect(feet - counter.box[1]).toBeGreaterThan(0.25 * BODY);
    expect(feet).toBeLessThan(counter.box[1] + counter.box[3]);
    expect(feet - BODY).toBeLessThan(counter.box[1]);
  });

  test("Pell's shop: everything but what is built in can be walked to, and past the staffs there is room for a body", () => {
    const pell = HOUSES['core/trader']!;
    const open = houseReach(pell);
    const free = pell.cols * (pell.rows - pell.wall) - cellsOf([3, 5, 5, 3]).length - pell.pieces.filter((p) => p.body && p.act !== 'talk').reduce((n, p) => n + cellsOf(p.body!).length, 0);
    expect(open.size).toBe(free);
    expect(open.has('8,6') && open.has('9,6')).toBe(true);
  });
});

describe('a piece with nothing drawn behind it never leaves its place', () => {
  test.each(Object.entries(HOUSES))('%s: no fixed piece is to be taken, moved or pushed', (_id, h) => {
    expect(houseHoles(h)).toEqual([]);
  });

  test.each(['take', 'move', 'push'] as const)('the wood basket marked "%s" is refused, the boots are not', (loose) => {
    const marked = (name: string): House => ({ ...maru, pieces: maru.pieces.map((p) => (p.name === name ? { ...p, loose } : p)) });
    expect(houseHoles(marked('wood basket'))).toEqual([`wood basket: ${loose} is refused, the room's picture has nothing behind it`]);
    expect(houseHoles(marked('boots'))).toEqual([]);
  });

  test("the pieces of Maru's house whose place is drawn", () => {
    expect(maru.pieces.filter((p) => !p.fixed).map((p) => p.name)).toEqual(['stool', 'bucket', 'jar', 'sack', 'egg basket', 'small bucket', 'mat', 'boots', 'broom and jug']);
  });
});

describe("Maru's house", () => {
  test('keeps the measures of the picked picture, in body heights', () => {
    expect(bodies(maru.cols * CELL)).toBeCloseTo(5, 5);
    expect(bodies((maru.rows - maru.wall) * CELL)).toBeCloseTo(2, 5);
    expect(bodies(piece('washroom door').box[3])).toBeCloseTo(1.08, 1); // the leaf; 1.20 with its frame
    expect(bodies(piece('bed').box[3])).toBeCloseTo(1.35, 1);
    expect(bodies(piece('desk').box[2])).toBeCloseTo(0.85, 1);
  });

  test('is seen whole on a 1080 screen, at two screen pixels an art pixel', () => {
    const { size, px } = JSON.parse(readFileSync(join(__dirname, '..', 'painted', 'rooms', `${maru.sheet}.json`), 'utf8')) as { size: [number, number]; px: number };
    const [w, h] = [size[0] / px, size[1] / px];
    expect(roomZoom(1920, 1080, w, h)).toBe(8);
    expect(h * 8).toBeLessThanOrEqual(1080);
    // a smaller screen shows its full width as large as it can, and the view follows the player up and down
    expect(roomZoom(1280, 720, w, h) * w).toBeLessThanOrEqual(1280);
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

  test('a body lies under its own drawing: each of its columns is covered by a quarter at least, and its last row is where the foot stands', () => {
    for (const p of maru.pieces) {
      if (!p.body) continue;
      const [x, y, w, h] = p.box;
      const [bx, by, bw, bh] = p.body;
      for (let c = bx; c < bx + bw; c++) expect(Math.min(x + w, (c + 1) * CELL) - Math.max(x, c * CELL), `${p.name}, column ${c}`).toBeGreaterThanOrEqual(CELL / 4);
      expect(Math.ceil((y + h) / CELL) - 1, `${p.name}, its foot`).toBe(by + bh - 1);
    }
  });

  test('a piece set on the way in leaves nothing to walk to', () => {
    const barred: House = { ...maru, pieces: [...maru.pieces, { name: 'plug', box: [48, 80, 8, 8], body: [maru.door, maru.rows - 1, 1, 1] }] };
    expect(houseReach(barred).size).toBe(0);
    expect(housePlayable(barred).size).toBe(0);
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

describe("a body on the house's walk map", () => {
  const blocked = houseBlocked(maru);
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < maru.cols && y < maru.rows && !blocked.has(`${x},${y}`);
  const cell = CELL * 4;
  /** walks from the way in along the legs, each held for `s` seconds, and says where the feet stand */
  const walk = (legs: [number, number, number][]) => {
    const w = new Walker(cell);
    w.place([maru.door, maru.rows - 1]);
    for (const [x, y, s] of legs) for (let i = 0; i < s * 60; i++) w.frame([x, y], 1000 / 60, 364, open);
    return w;
  };

  test('stands clear of every wall: the back wall, the stairs and the beams stop the box, not the feet alone', () => {
    const up = walk([[0, -1, 4]]);
    expect(up.y - BODY_BOX.h / 2).toBeCloseTo(maru.wall * cell, 3);
    const left = walk([[-1, 0, 3]]);
    expect(left.x - BODY_BOX.w / 2).toBeCloseTo(4 * cell, 3);
    expect(left.tile()).toEqual([4, 10]);
  });

  test("walks into the kitchen beside the post, up to the hearth's side", () => {
    // up to the row of the opening, right through it
    const w = new Walker(cell);
    w.place([9, 7]);
    for (let i = 0; i < 240; i++) w.frame([1, 0], 1000 / 60, 364, open);
    expect(w.tile()).toEqual([13, 7]);
  });

  test('covers a tile in the time a tile takes, as it does in the valley', () => {
    const near = new Walker(cell);
    const far = new Walker();
    near.frame([1, 0], 100, 364, () => true);
    far.frame([1, 0], 100, 364, () => true);
    expect(near.x - cell / 2).toBeCloseTo(far.x - ART_PX / 2, 6);
  });

  test('a slow frame crosses one cell at most, and discs are refused on a finer map', () => {
    const w = new Walker(cell);
    w.place([5, 8]);
    expect(w.frame([1, 0], 5000, 364, open)).toEqual([[6, 8]]);
    expect(() => w.frame([1, 0], 16, 364, open, [{ x: 0, y: 0, r: 10 }])).toThrow('whole tiles');
  });

  /** walks the shortest way from the middle of one cell to another as held keys do, and says the cell the feet end on */
  const go = (from: readonly [number, number], to: readonly [number, number]): string => {
    const came = new Map<string, string>([[`${from}`, '']]);
    for (const c of came.keys()) {
      const [x, y] = c.split(',').map(Number) as [number, number];
      for (const [i, j] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) if (open(i, j) && !came.has(`${i},${j}`)) came.set(`${i},${j}`, c);
    }
    const way: string[] = [];
    for (let c = came.has(`${to}`) ? `${to}` : ''; c; c = came.get(c)!) way.unshift(c);
    const w = new Walker(cell);
    w.place([...from]);
    for (const c of way) {
      const [x, y] = c.split(',').map((n) => (Number(n) + 0.5) * cell) as [number, number];
      for (let i = 0; i < 60 && Math.hypot(x - w.x, y - w.y) > 3; i++) {
        const across = Math.abs(x - w.x) > Math.abs(y - w.y);
        w.frame(across ? [Math.sign(x - w.x), 0] : [0, Math.sign(y - w.y)], 1000 / 60, 364, open);
      }
    }
    return `${w.tile()}`;
  };

  test.each([
    { goal: 'the hearth, under its chimney', start: [6, 10], end: [13, 7], piece: 'hearth' },
    { goal: 'the cellar stairs', start: [6, 10], end: [4, 9], piece: 'stairs' },
    { goal: 'the washroom door', start: [6, 10], end: [8, 5], piece: 'washroom door' },
    { goal: 'the way out, from the hearth', start: [13, 7], end: [6, 10], piece: undefined },
  ] as const)('a walk to $goal ends at it', ({ start, end, piece: name }) => {
    expect(go(start, end)).toBe(`${end}`);
    if (name === undefined) return expect(end).toEqual([maru.door, maru.rows - 1]);
    const at = piece(name);
    const cells = cellsOf(at.faced ?? at.body!);
    const [x, y] = end;
    expect([`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y - 1}`].some((c) => cells.includes(c)), `${name} is faced from ${end}`).toBe(true);
  });

  test('a thing set down across the kitchen is seen: the walk to the hearth does not arrive', () => {
    blocked.add('10,7').add('10,8');
    expect(go([6, 10], [13, 7])).toBe('6,10');
    blocked.delete('10,7');
    blocked.delete('10,8');
  });
});
