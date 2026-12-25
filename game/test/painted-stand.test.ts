import { existsSync, readFileSync } from 'node:fs';
import { unzipSync } from 'node:zlib';

import { describe, expect, test } from 'vitest';

import { type Pieces } from '../src/painted-pieces.js';
import { CUT_CROWNS, LIT_FROM_FOOT, type PieceStand, type Stands, cutCrown, faceRow, groundAt, groundMap, lightRows, litStand, parseStands, standRects } from '../src/painted-stand.js';

/** The rule's own answers, pixel by pixel, written by the tool that made the readings (-1: baked ground). */
const { w, h, cases } = JSON.parse(readFileSync(new URL('./painted-stand.cases.json', import.meta.url), 'utf8')) as {
  w: number;
  h: number;
  cases: { name: string; foot: number; stand: PieceStand | null; g: number[][] }[];
};

describe('the ground row a pixel stands over', () => {
  test.each(cases)('$name', ({ foot, stand, g }) => {
    const got = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => groundAt(stand ?? undefined, foot, x, y) ?? -1));
    expect(got).toEqual(g);
  });
});

describe('the rectangles a piece is drawn again in', () => {
  // a picture with holes: every third pixel of a diagonal is undrawn
  const drawn = (x: number, y: number): boolean => (x + y) % 3 !== 0;

  test.each(cases)('$name: every drawn pixel with a ground row once, under its own row', ({ foot, stand }) => {
    const g = groundMap(stand ?? undefined, foot, w, h);
    const seen = new Int16Array(w * h).fill(-1);
    for (const r of standRects(g, w, h, drawn)) {
      for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) {
          if (!drawn(x, y)) continue;
          expect(seen[y * w + x], `${x},${y} taken twice`).toBe(-1);
          seen[y * w + x] = r.g;
        }
      }
    }
    const want = Array.from(g, (row, k) => (drawn(k % w, Math.floor(k / w)) ? row : -1));
    expect(Array.from(seen)).toEqual(want);
  });

  test('neighbours of one row are one rectangle, across undrawn pixels', () => {
    expect(standRects(groundMap(undefined, 9, 8, 8), 8, 8, drawn)).toEqual([{ x: 0, y: 0, w: 8, h: 8, g: 9 }]);
  });
});

describe('a piece seen through', () => {
  const drawn = (x: number, y: number): boolean => (x + y) % 3 !== 0;

  // its sprite sinks under the ground then, so the two sets of rectangles are the whole picture: a pixel twice would be thinned only once of the two
  test.each(cases)('$name: the rectangles with a ground row and the baked ones hold every drawn pixel exactly once', ({ foot, stand }) => {
    const g = groundMap(stand ?? undefined, foot, w, h);
    const baked = Int16Array.from(g, (v) => (v < 0 ? 0 : -1));
    const held = new Uint8Array(w * h);
    for (const r of [...standRects(g, w, h, drawn), ...standRects(baked, w, h, drawn)]) {
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (drawn(x, y)) held[y * w + x]!++;
    }
    expect([...held]).toEqual(Array.from({ length: w * h }, (_, k) => (drawn(k % w, Math.floor(k / w)) ? 1 : 0)));
  });
});

describe("a land's stand file", () => {
  const good: PieceStand = { base: [[0, 4], [9, 6]], parts: [{ box: [1, 1, 3, 3], ground: 7 }], flat: [[[0, 5], [9, 5], [9, 9]]] };
  const file = (pieces: unknown) => ({ format: 1, scene: 'land', pieces });

  test('keeps a sound entry as it is', () => {
    expect(parseStands(file({ '000000000001': good }), 'land')).toEqual(file({ '000000000001': good }));
  });

  test('a bad entry costs its own piece only', () => {
    const bad = {
      short: good,
      '000000000002': { base: [[4, 1], [4, 2]] },
      '000000000003': { parts: [{ box: [3, 0, 1, 2], ground: 4 }] },
      '000000000004': { flat: [[[0, 0], [1, 1]]] },
      '000000000005': {},
    };
    expect(Object.keys(parseStands(file({ ...bad, '000000000001': good }), 'land')!.pieces)).toEqual(['000000000001']);
  });

  test('is not read for another land or another format', () => {
    expect(parseStands(file({}), 'other')).toBeUndefined();
    expect(parseStands({ ...file({}), format: 2 }, 'land')).toBeUndefined();
    expect(parseStands(file([]), 'land')).toBeUndefined();
  });
});

describe("the valley's stand file", () => {
  const file = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../painted/${path}`, import.meta.url), 'utf8')) as T;
  const raw = file<Stands>('valley-v1.stand.json');

  test('names pieces of the land only, and the reader drops nothing of it', () => {
    const known = new Set(Object.values(file<Pieces>('valley-v1.pieces.json').pieces));
    expect(Object.keys(raw.pieces).filter((id) => !known.has(id))).toEqual([]);
    expect(parseStands(raw, 'valley-v1')!.pieces).toEqual(raw.pieces);
  });

  // Until a wall behind a light has a sum of its own (decisions/2026-12-23-wall-behind-a-light.md): when that lands, house 403 leaves LIT_FROM_FOOT; the six trunk ends stay until their light is looked at again.
  test('house 403 and the six trunk ends with a skirt of ferns are lit from their one foot row, and still cover bodies by their reading', () => {
    const stands = parseStands(raw, 'valley-v1')!;
    const names = file<Pieces>('valley-v1.pieces.json').pieces;
    const foot = ['403', '547', '556', '558', '559', '560', '567'].map((i) => names[i]!);
    expect([...LIT_FROM_FOOT].sort()).toEqual([...foot].sort());
    expect(stands.pieces[foot[0]!]?.base).toBeDefined();
    for (const id of foot) {
      expect(stands.pieces[id]).toBeDefined();
      expect(litStand(stands, id)).toBeUndefined();
    }
    const others = Object.keys(raw.pieces).filter((id) => !foot.includes(id));
    expect(others.length).toBeGreaterThan(20);
    for (const id of others) expect(litStand(stands, id)).toBe(stands.pieces[id]);
    expect(litStand(stands, undefined)).toBeUndefined();
    expect(litStand(undefined, others[0])).toBeUndefined();
  });

  // The night's light only: a crown cut from its tree by a level row is lit from the row of the piece under it, so the cut shows no line of light.
  test('every cut crown and the piece under it are on the land, and no stand reading is lost to one', () => {
    const stands = parseStands(raw, 'valley-v1')!;
    const known = new Set(Object.values(file<Pieces>('valley-v1.pieces.json').pieces));
    expect(Object.keys(CUT_CROWNS)).toHaveLength(8);
    for (const [id, { under }] of Object.entries(CUT_CROWNS)) {
      expect(known.has(id)).toBe(true);
      expect(known.has(under)).toBe(true);
      expect(stands.pieces[id]).toBeUndefined();
    }
  });

  test('a cut crown is lit from the foot row of the piece under it, but for another tree beside it in its picture', () => {
    // 392 over 424, as they lie on the land: its foot row 61, the tree's 1196
    const o = { y0: 1043, w: 101, h: 62 };
    const lit = lightRows(cutCrown(o, { fy: 1196 }, CUT_CROWNS['a31e8ce5b926']), 61, o.w, o.h)!;
    const last = [...lit.d.subarray(o.w * (o.h - 1))];
    expect(last.map((d) => 1043 + 61 + d)).toEqual(last.map((_, x) => (x > 68 ? 1104 : 1196)));
    // with no column named the whole picture is the crown
    expect([...lightRows(cutCrown(o, { fy: 1196 }), 61, o.w, o.h)!.d].every((d) => d === 92)).toBe(true);
  });

  // The hut's yard fence (the yard pass, step 1 of the mend): its pixels are part of the house piece 403 (the piece's own px, 201 x 152, its foot row 151), so a body walks behind
  // and in front of it. A pixel is drawn over a body whose feet are on a row behind the ground row the pixel stands over (the rule at the top of painted-stand.ts).
  describe("the hut's new yard fence (piece 403)", () => {
    const st = raw.pieces['a7d128923c96']!;
    const FOOT = 151;
    const over = (x: number, y: number, feet: number): boolean => {
      const g = groundAt(st, FOOT, x, y);
      return g !== undefined && g > feet;
    };
    // pixels of the fence as the piece holds them, each with the row its post (or rail) stands on: post 1 (the westmost) and post 4 (the eastmost), a rail between
    const cases: [string, number, number, number][] = [
      ['post 1', 26, 102, 118],
      ['post 4', 95, 142, 151],
      ['the rail between posts 2 and 3', 73, 132, 149],
    ];

    test.each(cases)('%s stands over its own foot row, not over baked ground', (_name, x, y, foot) => {
      expect(groundAt(st, FOOT, x, y)).toBe(foot);
    });

    test.each(cases)('%s: a body behind it (feet on a row above its foot) is covered, one in front of it (feet below) is not', (_name, x, y, foot) => {
      expect(over(x, y, foot - 6)).toBe(true);
      expect(over(x, y, foot + 6)).toBe(false);
    });

    // the fence is drawn into the house piece but throws no shade and no contact of its own: its parts say cast false, so on the last row the house's walls reach (132) the columns
    // of post 2 (x 50-58) and of the rail and posts 3 and 4 (x 70-99) are the fence's, and the house's own pixels there (x 104-107) are not
    const flagged = (st.parts ?? []).filter((p) => p.cast === false).map((p) => p.box);
    const covered = (x: number, y: number): boolean => flagged.some((b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
    test('the fence casts nothing: post 2, the rail, posts 3 and 4 are flagged, the house and the table are not', () => {
      for (let x = 50; x <= 58; x++) expect(covered(x, 132), `x ${x}`).toBe(true);
      for (let x = 70; x <= 99; x++) expect(covered(x, 132), `x ${x}`).toBe(true);
      for (const x of [72, 75, 78]) expect(covered(x, 147), `post 3 foot ${x}`).toBe(true);
      for (const x of [93, 96, 99]) expect(covered(x, 149), `post 4 foot ${x}`).toBe(true);
      for (let x = 104; x <= 107; x++) expect(covered(x, 132), `x ${x}`).toBe(false);
      for (let x = 118; x <= 121; x++) expect(covered(x, 130), `x ${x}`).toBe(false);
      // the barrel and the table's east leg keep their own shade
      expect(covered(40, 90)).toBe(false);
      expect(covered(110, 120)).toBe(false);
    });
  });
});

describe('the row a light on a piece takes', () => {
  // a window on a sloping wall (rows 104 to 107), and the corner of a yard part twelve rows nearer that clips it
  const rects = [
    { x: 0, y: 0, w: 20, h: 4, g: 104 },
    { x: 0, y: 4, w: 20, h: 4, g: 106 },
    { x: 0, y: 8, w: 20, h: 4, g: 107 },
    { x: 16, y: 10, w: 4, h: 2, g: 119 },
  ];

  test('the frontmost row of the face under the middle, not the row of a nearer thing at a corner', () => {
    expect(faceRow(rects, 4, 0, 20, 12)).toBe(107);
  });

  test('a box on the nearer thing alone takes its row', () => {
    expect(faceRow(rects, 17, 10, 19, 12)).toBe(119);
  });

  test('nothing drawn at the middle: from the row that holds most of the box', () => {
    expect(faceRow([{ x: 0, y: 0, w: 10, h: 2, g: 50 }, { x: 0, y: 8, w: 2, h: 2, g: 90 }], 0, 0, 10, 10)).toBe(50);
  });

  test('a box no rectangle meets has no row', () => {
    expect(faceRow(rects, 40, 40, 44, 44)).toBe(-1);
  });
});

describe("the land's own readings", () => {
  const data = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../painted/valley-v1.${name}.json`, import.meta.url), 'utf8')) as T;
  const stands = parseStands(data('stand'), 'valley-v1')!;
  const { openings } = data<{ openings: Record<string, { kind: string; box: [number, number, number, number] }[]> }>('openings');
  const windows = Object.entries(stands.pieces).flatMap(([id, st]) => (openings[id] ?? []).filter((e) => e.kind === 'window').map((e) => [id, st, e.box] as const));

  // a part's box that takes in a window would draw its wall's pixels as a nearer thing: over the lit pane, and over a body before the wall
  test.each(windows)('%s: no nearer part reaches into a window', (_id, st, [x0, y0, x1, y1]) => {
    const wall = groundAt({ base: st.base! }, -1, (x0 + x1) >> 1, y0)!;
    const near = (st.parts ?? []).filter((p) => p.box[0] <= x1 && p.box[2] >= x0 - 1 && p.box[1] <= y1 && p.box[3] >= y0 - 1 && p.ground > wall + 3);
    expect(near).toEqual([]);
  });
});

describe("the well yard's fence and the rubble by the long wall (the land cut whole, 22.12)", () => {
  const pieces = (JSON.parse(readFileSync(new URL('../painted/valley-v1.stand.json', import.meta.url), 'utf8')) as Stands).pieces;
  // the piece's id, its number and corner in the land, its foot row there, a pixel of it (land px), and a body's feet in front of what that pixel draws and behind it
  const CASES: [name: string, id: string, corner: [number, number], foot: number, px: [number, number], front: number, behind: number][] = [
    ['657, the middle post', '2b793c977061', [1908, 1191], 1241, [1946, 1215], 1240, 1222],
    ['656, the left post', 'ec6e23acb1cc', [1849, 1194], 1232, [1854, 1220], 1231, 1218],
    ['658, the right post', 'c6f5af3d967d', [1963, 1220], 1269, [1991, 1245], 1268, 1250],
    ['314, the stones right of the broken column', '64f30154408a', [1556, 720], 878, [1674, 850], 862, 846],
  ];
  test.each(CASES)('%s covers a body behind it and not one in front', (_name, id, [x0, y0], foot, [x, y], front, behind) => {
    const row = y0 + groundAt(pieces[id], foot - y0, x - x0, y - y0)!;
    expect(row).toBeGreaterThan(behind);
    expect(row).toBeLessThanOrEqual(front);
    // one row for the whole piece, as these were before, draws it over the body in front
    expect(foot).toBeGreaterThan(front);
  });
});

describe('a ruin whose stone ends higher than its frontmost row does not cover a body standing in front of it', () => {
  const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')) as T;
  interface Obj { i: number; x0: number; y0: number; w: number; h: number; fy: number }
  interface Tiles { units: { alpha: string; layers: { name: string; w: number }[] }[]; pieces: [number, number, number][] }
  const LAND = 'public/painted/valley-v1';

  /** The share of a standing body, 15 px wide and 48 tall with its feet at land px (x, y), that the piece is drawn over. */
  function covered(id: string, x: number, y: number): number {
    const i = Number(Object.entries(json<Pieces>('painted/valley-v1.pieces.json').pieces).find(([, v]) => v === id)![0]);
    const o = json<{ objects: Obj[] }>(`${LAND}/scene.json`).objects.find((p) => p.i === i)!;
    const tiles = json<Tiles>(`${LAND}/tiles/index.json`);
    const [unit, sx, sy] = tiles.pieces[i]!;
    const alpha = unzipSync(readFileSync(new URL(`../${LAND}/${tiles.units[unit]!.alpha}`, import.meta.url)));
    const wide = tiles.units[unit]!.layers.find((l) => l.name === 'objects')!.w;
    const g = groundMap(json<Stands>('painted/valley-v1.stand.json').pieces[id], o.fy - o.y0, o.w, o.h);
    let n = 0;
    for (let py = Math.max(0, y - 48 - o.y0); py <= Math.min(o.h - 1, y - o.y0); py++) {
      for (let px = Math.max(0, x - 7 - o.x0); px <= Math.min(o.w - 1, x + 7 - o.x0); px++) {
        if (alpha[(sy + py) * wide + sx + px]! > 0 && o.y0 + g[py * o.w + px]! > y) n++;
      }
    }
    return n / (49 * 15);
  }

  // the piece, a spot in front of its stone, one behind it: read off today's pictures, so a repaint of one of these pieces reads its spots again. They test the reading's rows: a block's foot keeps a walk off some of them. The pictures are fetched, not in git
  const SPOTS: [name: string, id: string, front: [number, number], behind: [number, number]][] = [
    ['the low temple wall (tile 20,8): weeds hang below its stone', '66e2d0f99684', [1248, 524], [1248, 510]],
    ['the rubble by the long wall', '64f30154408a', [1684, 862], [1684, 846]],
    ['the slanting stones at the south road', '0dd395507a18', [1712, 1456], [1712, 1448]],
    ['the back of the broken well', '4ccd47cacfe1', [1236, 724], [1236, 714]],
    ['the slanting rock 401', 'aa4924da2c16', [910, 1136], [896, 1136]],
  ];
  test.skipIf(!existsSync(new URL(`../${LAND}/scene.json`, import.meta.url))).each(SPOTS)('%s', (_name, id, front, behind) => {
    expect(covered(id, ...front)).toBeLessThan(0.1);   // a column that does stand in front may still touch it
    expect(covered(id, ...behind)).toBeGreaterThan(0.14);
  });
});

test("the valley's stand file reads no piece that lies along the ground: a reading turns off the foot line such a piece sorts by, and covers a player it lay under", () => {
  const file = (name: string): unknown => JSON.parse(readFileSync(new URL(`../painted/valley-v1.${name}.json`, import.meta.url), 'utf8'));
  const rests = file('rests') as { lying: string[]; embedded: string[] };
  const read = Object.keys((file('stand') as Stands).pieces);
  expect([...rests.lying, ...rests.embedded].filter((id) => read.includes(id))).toEqual([]);
});
