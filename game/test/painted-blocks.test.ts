/**
 * The valley's drawn foot lines (painted/valley-v1.blocks.json, painted-blocks.ts): fences, walls and heaps the plate draws without a piece. The walk map had no
 * wall there (scene.cells shut only some cells, scene.feet held only trunks and the lips of stone faces), so she walked through the scarecrow's fence
 * (fix desk, 19.12; DECISIONS 2026-12-19). Four bars, each on the game's own Walker and held keys, no browser:
 *  1. NO CROSSING: from a grid of starts on both sides of every line (all eight sides of a short one), 8 held directions for 1 s (60 frames, 2 tiles at the light pace, far more than any start's distance to the line), her drawn feet never cross a line's segment.
 *  2. NO TRAP, NO CLOSED-OFF GROUND: a body saved inside a line's chain steps out to a free spot from which she can walk; and the lines shut no ground of the valley but the
 *     inside of a closed ring (a flood of the plate's walk map, 8 px cells, with the lines and without).
 *  3. SLIDING: along a line, a held direction at up to 60 degrees to it keeps at least a fifth of the pace: a post does not catch her.
 *  4. NOTHING NEEDED INSIDE A RING: no non-solid map prop, stone or spawn of content/core/map.json stands in a closed ring (a closed ring has no gate), and no slot has every tile centre in one.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import { appearSlots, makeWalkable, newState, step, stepRuleFor } from '@game/kernel';

import { loadBundle } from '../../tools/test/helpers/world.js';
import bodyGround from '../src/body-ground.json';
import { type BlockLine, type BlocksFile, BLOCK_RADIUS, blockFeet, chainOf, clearedPieces, landDiscs, plateFeet, standingBlocks } from '../src/painted-blocks';
import { behindTrunk } from '../src/contact';
import { walkableCell } from '../src/painted-link';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, BODY_BOX, FACE_DISC_RADIUS, FOOT_DRAWN, FOOT_RADIUS, SOLE_DRAWN, type Disc, type Open, Walker, boxFree, canEnter, nearestClearTile, trunkDiscsOf } from '../src/walking';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

const HERE = dirname(fileURLToPath(import.meta.url));
const LAND = join(HERE, '..', 'public', 'painted', 'valley-v1');
const whole = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
/** the hand-drawn lines; the water's edge is made by a tool and has its own test (painted-shore.test.ts) */
const pools = whole.lines.filter((l) => l.kind === 'water').map((l) => l.pts as [number, number][]);
const blocks: BlocksFile = { ...whole, lines: whole.lines.filter((l) => l.kind !== 'water' && l.kind !== "picture's edge") };
const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as { cols: number; rows: number; cells: string[]; feet: [number, number, number][] };
// the painting's end is the scene's own, as the shut tiles round it are: these tests ask what a line does to the ground inside it
const pictureEnd = blockFeet({ ...whole, lines: whole.lines.filter((l) => l.kind === "picture's edge") });
scene.feet.push(...pictureEnd);
const map = (JSON.parse(readFileSync(join(HERE, '..', '..', 'content', 'core', 'map.json'), 'utf8')) as { map: MapShape }).map;
interface Box { x: number; y: number; w: number; h: number }
interface MapShape { props: (Box & { id?: string; sprite: string })[]; stones: { spots: { x: number; y: number; kind: string }[] }; spawn: { x: number; y: number }; slots: (Box & { id: string })[] }
const O = 1; // the game's one-tile ring: scene cell (cx, cy) is world tile (cx + 1, cy + 1)
const OY = O + PAINTED_TOP_ROWS; // and the rows on top of the map that wait for their paint
/** the shut tiles her body walks on all the same (body-ground.ts); the water tiles of that ground are the shore test's */
const bodyTiles = new Set([...bodyGround.tiles, ...bodyGround.cut].map(([x, y]) => `${x},${y}`));
/** the town's ground the map opened after the painting's cells were written: before the notice board, past the fire bowl, and the row behind the wall */
const openedSince = new Set(['14,7', '17,7', '15,9', '16,9', '19,9', '20,9']);
const open: Open = (x, y) => openedSince.has(`${x},${y}`) || walkableCell(scene.cells[y - OY]?.[x - O]) || bodyTiles.has(`${x},${y}`);
const without = trunkDiscsOf(scene.feet, O, OY);
const withLines = trunkDiscsOf([...scene.feet, ...blockFeet(blocks)], O, OY);
/** the land once every place a line waits for is restored: those lines gone, and the restored slots' tiles open, as the kernel opens them */
const UNTIL = blocks.lines.flatMap((l) => (l.until === undefined ? [] : [l.until]));
const openedLines = trunkDiscsOf([...scene.feet, ...blockFeet(standingBlocks(blocks, UNTIL))], O, OY);
/** the land with these lines alone */
const landOf = (lines: BlocksFile['lines']): readonly Disc[] => trunkDiscsOf([...scene.feet, ...blockFeet({ ...blocks, lines })], O, OY);
const openedSlots = map.slots.filter((s) => UNTIL.includes(s.id));
const openedTiles: Open = (x, y, from) => open(x, y, from) || openedSlots.some((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
const DIRS: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const DT = 1000 / 60;
type P = [number, number];
/** What the walk tests did not judge, counted so a later line cannot pass by being skipped (the last describe bounds each count). */
const tally = {
  zeroWalkLines: [] as string[], cornerOf: [] as string[], cornerAt: [] as { name: string; x: number; y: number; dir: readonly [number, number] }[],
  slide: { candidates: 0, inside: 0, corner: 0, scene: [] as string[], river: [] as string[], pastParapet: [] as string[], behind: [] as string[], judged: 0 },
};

/** A new body that takes over the outline already made of its land: the game makes it once, and these walks make thousands of bodies, which without this run for hours. */
const outlines = new Map<readonly Disc[], unknown>();
const walkerOn = (land: readonly Disc[]): Walker => {
  const w = new Walker() as unknown as { outline: unknown; learn(discs: readonly Disc[]): void };
  const made = outlines.get(land);
  if (made) w.outline = made;
  else {
    w.learn(land);
    outlines.set(land, w.outline);
  }
  return w as unknown as Walker;
};
/** a body's point, in the world's art px, for drawn feet at scene px (x, y) */
const bodyAt = (x: number, y: number): P => [x + O * ART_PX, y - FOOT_DRAWN + OY * ART_PX];
const feetOf = (w: { x: number; y: number }): P => [w.x - O * ART_PX, w.y + FOOT_DRAWN - OY * ART_PX];
const segments = (pts: P[], closed?: boolean): [P, P][] => pts.slice(0, -1).map((p, i) => [p, pts[i + 1]!] as [P, P]).concat(closed ? [[pts[pts.length - 1]!, pts[0]!]] : []);
/** Whether two open lines meet end to end: a fence cut into pieces is several lines, and the next one begins where this one ends. */
const goesOn = (a: { pts: readonly unknown[]; closed?: boolean }, b: { pts: readonly unknown[]; closed?: boolean }): boolean => {
  const ends = ({ pts }: { pts: readonly unknown[] }): P[] => [pts[0] as P, pts[pts.length - 1] as P];
  return !a.closed && !b.closed && ends(a).some((p) => ends(b).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1));
};
const cross = (a: P, b: P, c: P, d: P): boolean => {
  const s = (p: P, q: P, r: P): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};
const distSeg = (p: P, a: P, b: P): number => {
  const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2));
  return Math.hypot(p[0] - (a[0] + t * (b[0] - a[0])), p[1] - (a[1] + t * (b[1] - a[1])));
};
const insidePoly = (p: P, poly: P[]): boolean => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** The huts painted into the ground: a line round the walls and the roof, open only toward a fence with a line of its own. The ground inside is the house. */
const HUTS = blocks.lines.filter((l) => ['hut-walls', 'yard-hut-walls', 'west-hut-walls'].includes(l.id)).map((l) => l.pts as P[]);
/** The ground a walk from the start reaches with the lines there, in 8 px cells. */
let walkedCells: Set<string> | undefined;
/** Whether she can walk to within a step of these drawn feet. A named tile (body-ground.json) holds ground behind its wall as well, and nobody stands there. */
const comesTo = (x: number, y: number): boolean => {
  if (!walkedCells) {
    walkedCells = new Set();
    const stack: P[] = [[Math.round(((6 - O) * ART_PX + 32) / 8), Math.round(((12 - OY) * ART_PX + 32 + FOOT_DRAWN) / 8)]];
    while (stack.length) {
      const [i, j] = stack.pop()!;
      if (walkedCells.has(`${i},${j}`) || !boxFree(...bodyAt(i * 8, j * 8), open, withLines)) continue;
      walkedCells.add(`${i},${j}`);
      stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
    }
  }
  const [i, j] = [Math.round(x / 8), Math.round(y / 8)];
  return [-1, 0, 1].some((di) => [-1, 0, 1].some((dj) => walkedCells!.has(`${i + di},${j + dj}`)));
};

describe('the blocks file', () => {
  test('is the declared format with unique ids, a height and a chain with no gap', () => {
    expect(blocks.format).toBe('loomvale-painted-blocks/1');
    expect(new Set(blocks.lines.map((l) => l.id)).size).toBe(blocks.lines.length);
    for (const line of blocks.lines) {
      // a bank's lip hides nobody
      if (line.kind === 'bank') expect(line.height, line.id).toBe(0);
      // the bridge's north wings lie beside the jump from 7,9 to 7,11: a wall with a height would stop it (jump-water.test.ts)
      else if (line.id.startsWith('bridge-wing-')) expect(line.height, line.id).toBe(0);
      else expect(line.height, line.id).toBeGreaterThan(0);
      const chain = chainOf(line);
      const closed = line.closed ? 1 : 0;
      for (let i = 0; i + 1 < chain.length + closed; i++) {
        const a = chain[i]!;
        const b = chain[(i + 1) % chain.length]!;
        // neighbouring feet overlap: the edge gap is negative, so nothing, her own foot included, passes between
        expect(Math.hypot(a[0] - b[0], a[1] - b[1]) - a[2] - b[2], `${line.id} #${i}`).toBeLessThan(0);
        // a chain with two feet on one spot has a zero-length segment: its normal is NaN and a walk from it never ends
        expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${line.id} #${i} doubled point`).toBeGreaterThan(0.5);
      }
      for (const [x, y] of chain) {
        expect(x).toBeGreaterThan(0);
        expect(y).toBeGreaterThan(0);
        expect(x).toBeLessThan(2560);
        expect(y).toBeLessThan(1792);
      }
    }
  });
});

test('the foot of a wall painted into the ground moves no draw row, and is no water to a jump', () => {
  const line: BlockLine = { id: 'wall', kind: 'hut', height: 60, pts: [[100, 100], [140, 100]] };
  const feet = (l: BlockLine): readonly Disc[] => landDiscs(1, OY)({ format: 'loomvale-painted-blocks/1', scene: 'valley-v1', lines: [l] });
  const [plain, ground] = [feet(line), feet({ ...line, ground: true })];
  const row = (discs: readonly Disc[]): number => behindTrunk(discs[0]!.x + 10, discs[0]!.y - 11, discs, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN);
  expect([row(plain), row(ground)]).toEqual([plain[0]!.y, Infinity]);
  // a jump over a stream leaves the water's own edge (`flat`) out; a wall beside the stream stays in its way (flight.ts)
  expect(ground.length).toBeGreaterThan(5);
  expect(ground.filter((d) => d.flat)).toEqual([]);
});

describe('a held direction never takes her feet across a line', () => {
  /** The held walks from the grid of starts round one line on a land: how many there were, and those whose feet crossed it. */
  const held = (line: BlockLine, tiles: Open, land: readonly Disc[], more: readonly P[] = []): { walks: number; crossed: string[] } => {
    const segs = segments(line.pts as P[], line.closed);
    const crossed: string[] = [];
    let walks = 0;
    const walkFrom = (start: P): void => {
      const [bx, by] = bodyAt(start[0], start[1]);
      if (!boxFree(bx, by, tiles, land)) return;
      for (const dir of DIRS) {
        walks++;
        const w = walkerOn(land);
        w.x = bx;
        w.y = by;
        let prev = feetOf(w);
        let hit = false;
        let still = 0;
        for (let f = 0; f < 60 && !hit && still < 8; f++) {
          w.frame(dir, DT, LIGHT_STEP_MS, tiles, land);
          const now = feetOf(w);
          hit = segs.some(([c, d]) => cross(prev, now, c, d));
          // a body held against the line stands still: nothing more can happen in this walk
          still = Math.hypot(now[0] - prev[0], now[1] - prev[1]) < 0.01 ? still + 1 : 0;
          prev = now;
        }
        if (hit) crossed.push(`${start.map((v) => v.toFixed(0))} ${dir}`);
      }
    };
    for (const [a, b] of segs) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [nx, ny] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      for (let t = 0; t <= len; t += Math.max(10, len / 4)) {
        // a short line (a column, a post) is met from every side: eight compass starts; a long one from both sides of its run
        const offsets: P[] = len < 20 ? DIRS.flatMap(([dx, dy]) => [14, 30].map((o) => [(dx / Math.hypot(dx, dy)) * o, (dy / Math.hypot(dx, dy)) * o] as P)) : [-1, 1].flatMap((side) => {
          // one start a side, 20 px off the line; where 20 is not free ground (rock, another foot), 30 and then 14 are tried
          const at = (o: number): P => [a[0] + ((b[0] - a[0]) * t) / len + side * nx * o, a[1] + ((b[1] - a[1]) * t) / len + side * ny * o];
          const o = [20, 30, 14].find((q) => boxFree(...bodyAt(...at(q)), tiles, land));
          return o === undefined ? [] : [[side * nx * o, side * ny * o] as P];
        });
        for (const [ox, oy] of offsets) walkFrom([a[0] + ((b[0] - a[0]) * t) / len + ox, a[1] + ((b[1] - a[1]) * t) / len + oy]);
      }
    }
    for (const start of more) walkFrom(start);
    return { walks, crossed };
  };

  test.each(blocks.lines.map((l) => [l.id, l] as const))('%s', (_id, line) => {
    const segs = segments(line.pts as P[], line.closed);
    let { walks, crossed } = held(line, open, withLines);
    // a line shut in by a heap that goes later is met only once it is gone; one that goes later itself (a part of the fall behind another) still stands then, or there is nothing to meet
    if (walks === 0) ({ walks, crossed } = held(line, openedTiles, line.until === undefined ? openedLines : landOf([...standingBlocks(blocks, UNTIL)!.lines, line])));
    // no free start at 14 or 30 px: she is walked from the ground around it that she comes to (27.12); with none, the line stands where she cannot stand without it (rock, water, another foot)
    if (walks === 0) {
      const around = chainOf(line).flatMap(([fx, fy]) => Array.from({ length: 18 * 18 }, (_, k): P => [fx - 34 + (k % 18) * 4, fy - 34 + Math.floor(k / 18) * 4]))
        .filter(([x, y]) => boxFree(...bodyAt(x, y), open, withLines) && comesTo(x, y));
      if (around.length === 0) tally.zeroWalkLines.push(line.id);
      else {
        ({ walks, crossed } = held(line, open, withLines, around));
        expect(walks).toBeGreaterThan(0);
      }
      // a line in open ground is walked from many starts; one inside rock, water or beside other feet has few free starts, and the floor scales with it
    } else expect(walks).toBeGreaterThan(Math.min(50, segs.length * 2));
    expect(crossed).toEqual([]);
  }, 120_000);

  /** The fall before the broken arch as it can be taken from the south, a part at a time (the tiles under it open, the old heap north of it standing). */
  const FALL = ['ruin-arch-fall-east', 'ruin-arch-fall-west', 'ruin-arch-fall-north'];
  test.each<[number, string]>([[0, 'all three stand'], [1, 'the east part is gone'], [2, 'the east and the west part are gone']])('the fall with %i parts taken: %s', (gone, _what) => {
    const land = landOf(blocks.lines.filter((l) => !FALL.slice(0, gone).includes(l.id)));
    const met = FALL.slice(gone).map((id) => ({ id, ...held(blocks.lines.find((l) => l.id === id)!, openedTiles, land) }));
    expect(met.flatMap((m) => m.crossed.map((c) => `${m.id}: ${c}`))).toEqual([]);
    // the part that is now the nearest is walked at
    expect(met[0]!.walks, met[0]!.id).toBeGreaterThan(0);
  }, 120_000);

  test('the south ruin\'s corner is shut from the drawn stones to the wall\'s head, and its court stays in reach', () => {
    // the break in the drawing: from the shut cell's corner to the first point of ruin-south-arc
    const [c, d]: [P, P] = [[1728, 1411], [1757, 1452]];
    const crossings: string[] = [];
    let walks = 0;
    for (let x = 1700; x <= 1830; x += 10) for (let y = 1390; y <= 1500; y += 10) {
      const [bx, by] = bodyAt(x, y);
      if (!boxFree(bx, by, open, withLines)) continue;
      for (const dir of DIRS) {
        walks++;
        const w = walkerOn(withLines);
        w.x = bx;
        w.y = by;
        let prev = feetOf(w);
        for (let f = 0; f < 60; f++) {
          w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
          const now = feetOf(w);
          if (cross(prev, now, c, d)) { crossings.push(`${x},${y} ${dir}`); break; }
          prev = now;
        }
      }
    }
    expect(walks).toBeGreaterThan(500);
    expect(crossings).toEqual([]);
    // from the heather east of the corner to the court, in 8 px steps: 5.6 tiles now, where the way through the stones was 2.6
    const STEP = 8;
    const seen = new Map([['1800,1424', 0]]);
    const queue: P[] = [[1800, 1424]];
    for (const [x, y] of queue) for (const [dx, dy] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]] as const) {
      const at: P = [x + dx, y + dy];
      if (seen.has(`${at}`) || !boxFree(...bodyAt(...at), open, withLines)) continue;
      seen.set(`${at}`, seen.get(`${x},${y}`)! + 1);
      queue.push(at);
    }
    expect(((seen.get('1688,1480') ?? Infinity) * STEP) / ART_PX).toBeLessThan(12);
  }, 180_000);

  test('the test can fail: without the lines the scarecrow ring is crossed', () => {
    const ring = blocks.lines.find((l) => l.id === 'scarecrow-ring')!;
    const segs = segments(ring.pts as P[], true);
    let crossings = 0;
    for (const dir of DIRS) for (let off = -30; off <= 30; off += 6) {
      const len = Math.hypot(dir[0], dir[1]);
      const [bx, by] = bodyAt(1960 - (dir[0] / len) * 110 - (dir[1] / len) * off, 800 - (dir[1] / len) * 110 + (dir[0] / len) * off);
      const w = walkerOn(without);
      w.x = bx;
      w.y = by;
      let prev = feetOf(w);
      for (let f = 0; f < 180; f++) {
        w.frame(dir, DT, LIGHT_STEP_MS, open, without);
        const now = feetOf(w);
        if (segs.some(([c, d]) => cross(prev, now, c, d))) crossings++;
        prev = now;
      }
    }
    expect(crossings).toBeGreaterThan(10);
  });
});

/**
 * The ground joined to a body's point inside a closed line, and whether no walk leaves the line from there. The flood goes over a half-pixel grid with every round foot
 * shrunk by 0.75 px, more than the 0.36 px from any point to its nearest grid point, and with no tile wall and no stone face in the way: every real path lies inside the
 * flooded cells, so the flood can say "she gets out" too often and never too seldom. It ends at the first cell outside the line's polygon: the line has a gap there.
 */
interface Ground { cells: Set<number>; shut: boolean }
const GRID = 0.5;
const SHRUNK = 0.75;
const AROUND: readonly P[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const groundIn = (ring: BlockLine, bx: number, by: number, land: readonly Disc[], known: Map<string, Ground[]>): Ground => {
  const key = (i: number, j: number): number => i * 8192 + j;
  const from: P = [Math.round(bx / GRID), Math.round(by / GRID)];
  let floods = known.get(ring.id);
  if (!floods) known.set(ring.id, (floods = []));
  // two starts in one pocket share its flood
  const seen = floods.find((g) => g.cells.has(key(from[0], from[1])));
  if (seen) return seen;
  const pts = ring.pts.map(([x, y]) => bodyAt(x, y));
  const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
  // only a foot that reaches into the ring's box can stop a body there
  const near = land.filter((d) => d.r !== FACE_DISC_RADIUS && d.x > x0 - d.r - FOOT_RADIUS && d.x < x1 + d.r + FOOT_RADIUS && d.y > y0 - d.r - FOOT_RADIUS && d.y < y1 + d.r + FOOT_RADIUS);
  const ground: Ground = { cells: new Set(), shut: true };
  const stack: P[] = [from];
  while (stack.length > 0) {
    const [i, j] = stack.pop()!;
    const k = key(i, j);
    if (ground.cells.has(k)) continue;
    const [x, y] = [i * GRID, j * GRID];
    if (!near.every((d) => Math.hypot(x - d.x, y - d.y) >= d.r + FOOT_RADIUS - SHRUNK)) continue;
    ground.cells.add(k);
    if (!insidePoly(feetOf({ x, y }), ring.pts as P[])) {
      ground.shut = false;
      break;
    }
    for (const [di, dj] of AROUND) stack.push([i + di, j + dj]);
  }
  floods.push(ground);
  return ground;
};
const RINGS = blocks.lines.filter((l) => l.closed);
const shutGround = new Map<string, Ground[]>();
/** The closed line that shuts a start in, if one does: her drawn feet stand inside its polygon and the ground joined to them never leaves it. */
const shutInside = (sx: number, sy: number, land: readonly Disc[] = withLines, known = shutGround): BlockLine | undefined => {
  const ring = RINGS.find((l) => insidePoly([sx, sy], l.pts as P[]));
  return ring && groundIn(ring, ...bodyAt(sx, sy), land, known).shut ? ring : undefined;
};
/**
 * The six starts the walk along one outline was stopped on (23.12, #1855), by line, foot of its chain and offset. Each stands inside a closed line, in a pocket of the
 * drawing that she cannot walk to: the slab heap's is 28 by 10 px and the stump's 15 by 2. A body set down there walks to the pocket's end under any walker, so the bar
 * below does not ask it for 10 px (the manager's ruling, 23.12). They stay here by name: each must still be a start, and must still be found shut in.
 */
const SHUT_IN_STARTS: readonly (readonly [line: string, foot: number, dx: number, dy: number])[] = [
  ['rock-506', 4, 16, 8],
  ['rock-506', 7, 8, 16],
  ['rock-506', 10, 0, 16],
  ['rock-506', 26, -8, -16],
  ['rock-506', 28, 0, -16],
  ['stump-499', 0, 16, 0],
];

describe('the south ruin is entered by its stair and round its ends, not through its north wall', () => {
  /** the wall's own drawing, from the stair's west post to the shut cell in the corner; the ring rock-506 stands in it */
  const WALL = ['ruin-gate-w', 'ruin-gate-e', 'ruin-north-wall'].flatMap((id) => segments(blocks.lines.find((l) => l.id === id)!.pts as P[]));

  test('held at the wall from the heather and from the court, no walk goes through it, and the stair lets her down and up', () => {
    const through: string[] = [];
    let walks = 0;
    const walk = (x: number, y: number, dir: readonly [number, number], frames: number): P | undefined => {
      const [bx, by] = bodyAt(x, y);
      if (!boxFree(bx, by, open, withLines)) return undefined;
      walks++;
      const w = walkerOn(withLines);
      w.x = bx;
      w.y = by;
      let prev = feetOf(w);
      for (let f = 0; f < frames; f++) {
        w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
        const now = feetOf(w);
        if (WALL.some(([c, d]) => cross(prev, now, c, d))) { through.push(`${x},${y} ${dir}`); break; }
        prev = now;
      }
      return prev;
    };
    for (let x = 1370; x <= 1660; x += 5) for (const dx of [-1, 0, 1]) {
      walk(x, 1330, [dx, 1], 90);
      walk(x, 1430, [dx, -1], 90);
    }
    expect(walks).toBeGreaterThan(250);
    expect(through).toEqual([]);
    // the stair, between the posts
    expect(walk(1443, 1330, [0, 1], 90)![1]).toBeGreaterThan(1410);
    expect(walk(1443, 1430, [0, -1], 90)![1]).toBeLessThan(1345);
  }, 60_000);

  test('the inner corner by the standing slabs stops her only up-right and straight up; the other six directions walk on', () => {
    const walked = DIRS.map((dir) => {
      const w = walkerOn(withLines);
      [w.x, w.y] = bodyAt(1615, 1425);
      for (let f = 0; f < 90; f++) w.frame([1, -1], DT, LIGHT_STEP_MS, open, withLines);
      const [x, y] = feetOf(w);
      // The joined outline bridges this inner corner with a flat, and the walk does not slide back against the held way into it: she stands 19 px from the corner
      // point (a walk that does stands at 12). The ways out end where they did, and straight up now walks 22 px before it stops.
      expect(Math.hypot(x - 1642, y - 1385), 'she stands in the corner').toBeLessThan(20);
      for (let f = 0; f < 30; f++) w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
      const [ex, ey] = feetOf(w);
      return { dir: `${dir}`, px: Math.hypot(ex - x, ey - y) };
    });
    expect(walked.length).toBe(8);
    // to the right she ends at the same point as a walk out of the corner itself (1650, 1410), which is 9.8 px from where she now stands: it counts from 9
    expect(walked.filter((d) => d.px < (d.dir === '1,0' ? 9 : 10) && d.dir !== '1,-1' && d.dir !== '0,-1')).toEqual([]);
  });

  test('the way round the wall is short: from behind its middle to the court under it in 6 tiles', () => {
    const STEP = 8;
    const seen = new Map([['1600,1328', 0]]);
    const queue: P[] = [[1600, 1328]];
    for (const [x, y] of queue) for (const [dx, dy] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]] as const) {
      const at: P = [x + dx, y + dy];
      if (seen.has(`${at}`) || !boxFree(...bodyAt(...at), open, withLines)) continue;
      seen.set(`${at}`, seen.get(`${x},${y}`)! + 1);
      queue.push(at);
    }
    const tiles = ((seen.get('1600,1440') ?? Infinity) * STEP) / ART_PX;
    expect(tiles).toBeGreaterThan(4);
    expect(tiles).toBeLessThan(8);
  }, 30_000);
});

describe('no body caught and no ground shut but the inside of a ring', () => {
  test('a body standing free against a line is never in a pocket: some direction walks on', () => {
    const bad: string[] = [];
    const behind = new Set<string>();
    const shutIn: Record<string, number> = {};
    let judged = 0;
    for (const line of blocks.lines) {
      let last: P | undefined;
      for (const [fx, fy] of chainOf(line)) {
        // a foot every 7 px along the chain is enough: neighbouring feet overlap
        if (last && Math.hypot(fx - last[0], fy - last[1]) < 7) continue;
        last = [fx, fy];
        for (let dx = -16; dx <= 16; dx += 8) for (let dy = -16; dy <= 16; dy += 8) {
          const [bx, by] = bodyAt(fx + dx, fy + dy);
          if (!boxFree(bx, by, open, withLines)) continue;
          // ground she cannot walk to is not judged: the inside of a closed line with no gap, found by the flood and never by the polygon alone
          const ring = shutInside(fx + dx, fy + dy);
          if (ring) {
            shutIn[ring.id] = (shutIn[ring.id] ?? 0) + 1;
            continue;
          }
          judged++;
          // the first direction that walks on clears the spot: most spots need one try
          const walksOn = DIRS.some((dir) => {
            const w = walkerOn(withLines);
            w.x = bx;
            w.y = by;
            for (let f = 0; f < 30; f++) w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
            return Math.hypot(w.x - bx, w.y - by) >= 10;
          });
          if (!walksOn && !comesTo(fx + dx, fy + dy)) behind.add(line.id);
          else if (!walksOn) bad.push(`${line.id} ${fx.toFixed(0)},${fy.toFixed(0)} (${dx},${dy}) in a pocket`);
        }
      }
    }
    expect(bad).toEqual([]);
    // 27.12: narrow ends of the ground a named tile holds behind its wall, where no walk comes; by name (west-hut-stones: its top foot shuts the narrow end between the stones and the fence)
    // 28.12: the fall before the arch and the stone beside it (ruin-frag-sw) leave the list: its middle line is gone, each tile's stones have a line of their own
    expect([...behind].sort()).toEqual(['moor-fall', 'ruin-corner-beam', 'west-hut-stones', 'west-hut-walls']);
    // Measured 23.12: 4,125 starts, 349 of them shut in one of eight closed lines, 3,776 judged. The count of each ring is the measured one, each way: a new ring, a ring
    // that grew or one that opened moves its number, and the new number is written down with its reason, not retried.
    // 24.12: rock-506 26 to 28. The south ruin's wall stands through the slab heap's ring, and one spot beside its own feet on each of ruin-gate-e and ruin-north-wall
    // falls inside that pocket. The pocket itself did not change.
    // 25.12: the stone ring round the column is shut all round, and the tile behind it with it while the arch is shut (82 and 54). The line behind the west post ends beside it: one of that line's own spots falls inside the ring (83).
    // 26.12: ruin-hole-heap 91 to 89: its south-west edge is drawn in to the stones.
    // 26.12: ruin-ring 83 to 84: the stones before the shut arch begin beside the ring, and one of their line's own spots falls inside it. The ring did not change.
    // 27.12: town-corner-house, new: the town's corner house is a closed line, from its front up to where its walls go in under the roof.
    // 27.12: scarecrow-ring 45 to 101, hall-heap 78 to 138 and rock-601 with 45: a tile inside each was shut and is named now, so the spots inside the ring count. No ring changed. The
    // feet of the ruins' north-west wall beside two rings give one spot each to ruin-ring-pocket (54 to 55) and ruin-heap-slab.
    expect(shutIn).toEqual({ 'scarecrow-ring': 101, 'town-corner-house': 137, 'ruin-heap-behind': 34, 'hall-heap': 138, 'ruin-hole-heap': 89, 'ruin-ring': 84, 'ruin-ring-pocket': 55, 'ruin-heap-slab': 1, 'rock-601': 45, 'rock-603': 3, 'rock-627': 71, 'rock-506': 28, 'stump-499': 1, 'knoll-cliff': 7 });
    // and the bar keeps judging: the skip never becomes most of it
    expect(judged).toBeGreaterThan(3000);
  }, 120_000);

  test.each(SHUT_IN_STARTS)('%s, foot %i, offset (%i, %i): a start of the pocket bar, and shut in by its own line', (id, foot, dx, dy) => {
    const line = blocks.lines.find((l) => l.id === id)!;
    const [fx, fy] = chainOf(line)[foot]!;
    const [bx, by] = bodyAt(fx + dx, fy + dy);
    expect(boxFree(bx, by, open, withLines), 'a body stands free there').toBe(true);
    expect(shutInside(fx + dx, fy + dy)?.id).toBe(id);
    // the whole pocket, with the feet shrunk: the heap's reads 218 px2 and the stump's 36, far under the ground one tile gives (4,096)
    expect(groundIn(line, bx, by, withLines, shutGround).cells.size * GRID * GRID).toBeLessThan(300);
  });

  test('the skip can fail: with thirteen feet of its east end gone the slab heap shuts nobody in, and with three gone it still does', () => {
    const rock = blocks.lines.find((l) => l.id === 'rock-506')!;
    const chain = chainOf(rock);
    const [fx, fy] = chain[4]!;
    const lacking = (first: number, last: number): Disc[] => {
      const gone = chain.slice(first, last + 1).map(([x, y]) => bodyAt(x, y));
      // one disc a point: the chain's point at 1541,1380 is also the south ruin's north wall's foot, which stays
      const left = [...withLines];
      for (const [x, y] of gone) left.splice(left.findIndex((d) => Math.hypot(d.x - x, d.y - y) < 1e-6), 1);
      return left;
    };
    // thirteen feet gone: the two left at the gap stand 27 px apart, and her point passes between two feet 20.5 px apart. Three gone: 14.8 px apart, and it does not.
    expect(lacking(13, 25)).toHaveLength(withLines.length - 13);
    expect(shutInside(fx + 16, fy + 8, lacking(13, 25), new Map())).toBeUndefined();
    expect(lacking(18, 20)).toHaveLength(withLines.length - 3);
    expect(shutInside(fx + 16, fy + 8, lacking(18, 20), new Map())?.id).toBe('rock-506');
  });

  test('a save inside a line or a closed ring is moved to the nearest clear tile, outside every ring', () => {
    const rings = blocks.lines.filter((l) => l.closed).map((l) => l.pts as P[]);
    const shut = (x: number, y: number): boolean => {
      const [sx, sy] = feetOf({ x, y });
      return rings.some((ring) => insidePoly([sx, sy], ring)) || blockFeet(blocks).some(([fx, fy, r]) => { const [bx, by] = bodyAt(fx, fy); return Math.hypot(x - bx, y - by) < r + FOOT_RADIUS; });
    };
    let checked = 0;
    for (let tx = 1; tx < 41; tx++) for (let ty = 1; ty < 35; ty++) {
      const x = tx * ART_PX + ART_PX / 2;
      const y = ty * ART_PX + ART_PX / 2;
      if (!shut(x, y)) continue;
      checked++;
      const to = nearestClearTile([tx, ty], open, withLines, shut, 2);
      expect(to, `${tx},${ty}`).toBeDefined();
      const [cx, cy] = [to![0] * ART_PX + ART_PX / 2, to![1] * ART_PX + ART_PX / 2];
      expect(boxFree(cx, cy, open, withLines) && !shut(cx, cy), `${tx},${ty} -> ${to}`).toBe(true);
      expect(Math.max(Math.abs(to![0] - tx), Math.abs(to![1] - ty))).toBeLessThanOrEqual(2);
    }
    expect(checked).toBeGreaterThan(0);
  });

  test('the lines shut no walkable ground of the valley except the inside of a closed ring', () => {
    const STEP = 8;
    const flood = (discs: readonly Disc[], tiles: Open = open): Set<number> => {
      const W = Math.ceil((scene.cols * ART_PX) / STEP);
      const H = Math.ceil((scene.rows * ART_PX) / STEP);
      const free = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < W && j < H && boxFree(...bodyAt(i * STEP, j * STEP), tiles, discs);
      const seen = new Set<number>();
      const start = [Math.round(((6 - O) * ART_PX + 32) / STEP), Math.round(((12 - OY) * ART_PX + 32 + FOOT_DRAWN) / STEP)] as const;
      const stack: [number, number][] = [[start[0], start[1]]];
      while (stack.length) {
        const [i, j] = stack.pop()!;
        const k = j * W + i;
        if (seen.has(k) || !free(i, j)) continue;
        seen.add(k);
        stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
      }
      return seen;
    };
    // before: the ground the map's own open tiles lead to. A tile named in body-ground.json holds ground behind its wall too, which nobody walked on and its line is there to shut (27.12)
    // and the map's heights count: the terraces are come to by a jump alone, so their drawn rim shuts no way of a walk
    const goes = stepRuleFor(loadBundle());
    const before = flood(without, (x, y, from) => walkableCell(scene.cells[y - OY]?.[x - O]) && (Math.abs(x - from[0]) + Math.abs(y - from[1]) !== 1 || goes(from[0], from[1], x, y)));
    const after = flood(withLines);
    expect(before.size).toBeGreaterThan(5000);
    const W = Math.ceil((scene.cols * ART_PX) / STEP);
    const rings = blocks.lines.filter((l) => l.closed).map((l) => l.pts as P[]);
    const lost = [...before].filter((k) => !after.has(k)).map((k) => [(k % W) * STEP, Math.floor(k / W) * STEP] as P);
    // the river south of the bridge was walked on from the deck; the parapet ends that, and the drawn water is no ground
    // and the strip of sand below the bridge's south tile 9,12 was stood on through the parapet only: no tile beside it leads there
    const underBridge = (p: P): boolean => { const [x, y] = bodyAt(...p).map((v) => Math.floor(v / ART_PX)); return x === 9 && y === 12; };
    const strays = lost.filter((p) => ![...rings, ...HUTS].some((ring) => insidePoly(p, ring)) && !pools.some((pool) => insidePoly(p, pool)) && !underBridge(p));
    // the lines' own footprint takes cells too: a cell within a chain's reach is not stray ground
    const near = (p: P): boolean => blocks.lines.some((l) => chainOf(l).some(([x, y]) => Math.hypot(p[0] - x, p[1] - y) <= BLOCK_RADIUS + 30));
    expect(strays.filter((p) => !near(p)).slice(0, 5)).toEqual([]);
  });
});

/** The starts at the bridge's south parapet that the sliding bar leaves to the river's own tiles: her drawn feet (scene px) and the held direction. Both start in the slot between the deck and the river's shut tiles.
 * This file's ground is the scene's cells, where the bridge's middle is river; on the map's own tiles nobody is trapped at any of them (painted-shore.test.ts). */
const AT_THE_RIVER = ['541,372 1,1', '541,372 -1,0'];

/** The starts that run on past the parapet's lean west end within the 20 frames: judged for their pace, a closed list as well. */
const PAST_THE_PARAPET = ['399,396 -1,1'];

/** The one start the oak above the west meadow's bank pinches (tile 7,7, held due east): its foot stands 8.6 px from the drawn lip and hers is 12.5 px wide, so she does not fit,
 * and what stops her is drawn (west-bank.test.ts reads it at her soles). This ground calls it a dead end of the scene; it is named, not counted. */
const AT_THE_OAK = ['west-bank-high 407,91 1,0'];

/** Whether a held walk comes as far in its direction with the lines there as without them: what stops it is the land's own shut tile, not a line. */
const sameStop = (bx: number, by: number, dir: readonly [number, number]): boolean => {
  const [lined, bare] = [withLines, without].map((land) => {
    const w = walkerOn(land);
    w.x = bx;
    w.y = by;
    for (let f = 0; f < 20; f++) w.frame(dir, DT, LIGHT_STEP_MS, open, land);
    return w;
  }) as [Walker, Walker];
  return Math.abs((lined.x - bare.x) * dir[0] + (lined.y - bare.y) * dir[1]) < 1;
};

describe('sliding along a line', () => {
  test.each(blocks.lines.map((l) => [l.id, l] as const))('%s: a held direction at up to 60 degrees to the line keeps a fifth of the pace', (_id, line) => {
    const stuck: string[] = [];
    for (const [a, b] of segments(line.pts as P[], line.closed)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 40) continue;
      const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const [nx, ny] = [-uy, ux];
      for (const side of [-1, 1]) for (const dir of DIRS) {
        const dl = Math.hypot(dir[0], dir[1]);
        const along = Math.abs((dir[0] * ux + dir[1] * uy) / dl);
        if (along < 0.5) continue; // more than 60 degrees to the line: a head-on meeting, she may stop
        // start one foot off the line near its start; the direction leans into the line
        const lean = Math.sign(-(dir[0] * nx + dir[1] * ny) * side) === 0 ? 0 : 1;
        const toward = (dir[0] * nx + dir[1] * ny) * side < 0;
        if (!toward && lean === 0) continue;
        if (!toward) continue; // away from the line: nothing to slide on
        const sx = a[0] + ux * 6 + side * nx * (BLOCK_RADIUS + FOOT_RADIUS + 3);
        const sy = a[1] + uy * 6 + side * ny * (BLOCK_RADIUS + FOOT_RADIUS + 3);
        const [bx, by] = bodyAt(sx, sy);
        if (!boxFree(bx, by, open, withLines)) continue;
        tally.slide.candidates++;
        // a start inside a closed line is not ground she can walk to, and is not a place to slide from
        if (line.closed && insidePoly([sx, sy], line.pts as P[])) { tally.slide.inside++; continue; }
        // at the bridge a channel too narrow for her body is the land's own slot: its far side is a shut tile of the river or the bank, with the line taken off too. Every other narrow channel is judged
        const far = BLOCK_RADIUS + FOOT_RADIUS + 3 + 2 * FOOT_RADIUS + 4;
        if (line.id === 'bridge-south' && !boxFree(...bodyAt(a[0] + ux * 6 + side * nx * far, a[1] + uy * 6 + side * ny * far), open, without)) { tally.slide.river.push(`${sx.toFixed(0)},${sy.toFixed(0)} ${dir}`); continue; }
        // a run she cannot keep up even without the lines (a scene wall a little way on, a cliff) is the scene's dead end, not this line's
        const bare = walkerOn(without);
        bare.x = bx;
        bare.y = by;
        for (let f = 0; f < 8; f++) bare.frame(dir, DT, LIGHT_STEP_MS, open, without);
        const [bmx, bmy] = [bare.x, bare.y];
        for (let f = 0; f < 12; f++) bare.frame(dir, DT, LIGHT_STEP_MS, open, without);
        if (Math.hypot(bare.x - bmx, bare.y - bmy) < 0.2 * ((ART_PX * 12 * DT) / LIGHT_STEP_MS)) {
          if (line.id === 'bridge-south' && sameStop(bx, by, dir)) tally.slide.river.push(`${sx.toFixed(0)},${sy.toFixed(0)} ${dir}`);
          else tally.slide.scene.push(`${line.id} ${sx.toFixed(0)},${sy.toFixed(0)} ${dir}`);
          continue;
        }
        const w = walkerOn(withLines);
        w.x = bx;
        w.y = by;
        // 8 frames to leave the start and meet the line, then 12 frames judged: a short line is not walked past before the end of them
        for (let f = 0; f < 8; f++) w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
        const [mx, my] = [w.x, w.y];
        for (let f = 0; f < 12; f++) w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
        const moved = Math.hypot(w.x - mx, w.y - my);
        const pace = (ART_PX * 12 * DT) / LIGHT_STEP_MS;
        // a run past the line's end is judged like any other: she is free there, so she keeps the pace, or something of this line holds her
        const [fx, fy] = feetOf(w);
        const t = ((fx - a[0]) * ux + (fy - a[1]) * uy) / len;
        // the bridge's south parapet by name, and judged with the rest
        if (line.id === 'bridge-south' && (t < 0.05 || t > 0.95)) tally.slide.pastParapet.push(`${sx.toFixed(0)},${sy.toFixed(0)} ${dir}`);
        tally.slide.judged++;
        // a line that runs out of the picture: she stands in the corner it makes with the picture's end
        if (moved < 0.2 * pace && pictureEnd.some(([ex, ey, er]) => Math.hypot(fx - ex, fy - ey) < er + FOOT_RADIUS + 8)) { tally.slide.scene.push(`${line.id} ${sx.toFixed(0)},${sy.toFixed(0)} ${dir}`); continue; }
        if (moved < 0.2 * pace && !comesTo(sx, sy)) { tally.slide.behind.push(`${line.id} ${dir}`); continue; }
        if (moved < 0.2 * pace) {
          // stopped by another segment of the same line (the inside of a sharp bend, a wedge by its shape) is a corner, not a snag on this segment
          const reach = (BLOCK_RADIUS + FOOT_RADIUS + 3) * 1.2;
          // only a SHARP bend is a corner (the other segment turns more than 60 degrees from this one): a shallow joint is part of the same wall and a stop at it is a snag
          const sharp = ([c, d]: [P, P]): boolean => Math.abs(((d[0] - c[0]) * ux + (d[1] - c[1]) * uy) / (Math.hypot(d[0] - c[0], d[1] - c[1]) || 1)) < 0.5;
          // and so is a segment she meets head-on, as she may be stopped by this one: the inside of a wall's bend
          const headOn = ([c, d]: [P, P]): boolean => Math.abs(((d[0] - c[0]) * dir[0] + (d[1] - c[1]) * dir[1]) / (Math.hypot(d[0] - c[0], d[1] - c[1]) || 1) / dl) < 0.5;
          // and so is the place where two things meet and she touches both: a wall against a pier, a wall beside a stone (27.12), each by name below
          // within the same reach as a bend of one line: she comes to rest up to 4 px off both
          const touches = (l: (typeof blocks.lines)[number]): boolean => chainOf(l).some(([x, y]) => Math.hypot(fx - x, fy - y) < reach);
          const between = touches(line) && blocks.lines.some((other) => other !== line && touches(other));
          // a fence cut into pieces goes on in the piece that begins where this one ends: their bend is a bend of one line (the well rail's peak, 29.12)
          const run = blocks.lines.filter((l) => l === line || goesOn(l, line));
          if (between || run.flatMap((l) => segments(l.pts as P[], l.closed)).some((seg) => seg[0] !== a && (sharp(seg) || headOn(seg)) && distSeg([fx, fy], seg[0], seg[1]) < reach)) { tally.slide.corner++; tally.cornerOf.push(`${line.id} ${dir}`); tally.cornerAt.push({ name: `${line.id} ${dir}`, x: w.x, y: w.y, dir }); continue; }
        }
        if (moved < 0.2 * pace) stuck.push(`${line.id} ${a.map((v) => v.toFixed(0))} dir ${dir} side ${side}: ${moved.toFixed(1)} of ${pace.toFixed(1)}, feet at ${fx.toFixed(1)},${fy.toFixed(1)}`);
      }
    }
    expect(stuck).toEqual([]);
  });
});

describe('nothing the game needs lies inside a closed ring', () => {
  test('no prop, stone, spawn or slot of the map stands in a closed ring (a closed ring has no gate)', () => {
    const inRing: string[] = [];
    const rings = blocks.lines.filter((l) => l.closed).map((l) => ({ id: l.id, poly: l.pts as P[] }));
    const tileIn = (tx: number, ty: number, poly: P[]): boolean => {
      // a tile (world) is inside when its centre, or any of its 5 x 5 sampled points, is in the ring in scene px
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (insidePoly([(tx - O + i / 4) * ART_PX, (ty - OY + j / 4) * ART_PX], poly)) return true;
      return false;
    };
    // a solid prop is a thing she cannot stand on or in anyway (a rubble heap, a hazard): inside a ring it loses nothing she can walk to
    // the two lamps by the arch burn by the hour and nobody uses them: the stone ring round the column holds their light, not a thing to reach
    const LAMPS = ['core/arch-bowl-west', 'core/arch-bowl-east'];
    for (const r of rings) {
      for (const p of (map.props as { id?: string; sprite: string; x: number; y: number; w: number; h: number; solid?: boolean }[]).filter((q) => !q.solid && !LAMPS.includes(q.id ?? ''))) for (let x = p.x; x < p.x + p.w; x++) for (let y = p.y; y < p.y + p.h; y++) if (tileIn(x, y, r.poly)) inRing.push(`${r.id}: prop ${p.id ?? p.sprite} ${x},${y}`);
      for (const s of map.stones.spots as { x: number; y: number; kind: string }[]) if (tileIn(s.x, s.y, r.poly)) inRing.push(`${r.id}: stone ${s.kind} ${s.x},${s.y}`);
      if (tileIn(map.spawn.x, map.spawn.y, r.poly)) inRing.push(`${r.id}: spawn`);
    }
    // a slot is a rectangle of tiles that names a place (the ruins' gate is five by five): a ring that takes some of its tiles loses the place only when its ring holds the centre of every one
    for (const s of map.slots as { id: string; x: number; y: number; w: number; h: number }[]) {
      let tiles = 0;
      let shut = 0;
      for (let x = s.x; x < s.x + s.w; x++) for (let y = s.y; y < s.y + s.h; y++) {
        tiles++;
        if (rings.some((r) => insidePoly([(x - O + 0.5) * ART_PX, (y - OY + 0.5) * ART_PX], r.poly))) shut++;
      }
      if (shut === tiles) inRing.push(`slot ${s.id}: every tile of ${tiles} inside a ring`);
    }
    expect(inRing).toEqual([]);
  });
});

describe('what she uses beside a line she can still use', () => {
  test('every prop, stone spot and slot tile near a line keeps a standing tile beside it that she can reach', () => {
    const things: { what: string; x: number; y: number }[] = [];
    for (const p of map.props) for (let x = p.x; x < p.x + p.w; x++) for (let y = p.y; y < p.y + p.h; y++) things.push({ what: `prop ${p.sprite}`, x, y });
    for (const t of map.stones.spots) things.push({ what: `stone ${t.kind}`, x: t.x, y: t.y });
    for (const sl of map.slots as { id: string; x: number; y: number; w: number; h: number; tiles?: { x: number; y: number }[] }[]) for (let x = sl.x; x < sl.x + sl.w; x++) for (let y = sl.y; y < sl.y + sl.h; y++) if (sl.tiles?.some((t) => t.x === x && t.y === y) ?? true) things.push({ what: `slot ${sl.id}`, x, y });
    // a slot that names its tiles is used there and nowhere else in its rectangle (above)
    const mid = (tx: number, ty: number): P => [tx * ART_PX + ART_PX / 2, ty * ART_PX + ART_PX / 2];
    const nearLine = (tx: number, ty: number): boolean => {
      const [bx, by] = mid(tx, ty);
      const [fx, fy] = feetOf({ x: bx, y: by });
      return blocks.lines.some((l) => chainOf(l).some(([x, y]) => Math.hypot(fx - x, fy - y) <= ART_PX * 2));
    };
    const lost: string[] = [];
    let judged = 0;
    for (const t of things) {
      if (!nearLine(t.x, t.y)) continue;
      judged++;
      // the tiles an action reaches from: the tile itself and its eight neighbours
      const standable = (d: readonly Disc[]): number => {
        let n = 0;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const [x, y] = mid(t.x + dx, t.y + dy); if (boxFree(x, y, open, d)) n++; }
        return n;
      };
      if (standable(without) > 0 && standable(withLines) === 0) lost.push(`${t.what} ${t.x},${t.y}`);
    }
    expect(lost).toEqual([]);
    expect(judged, 'the nearness test still finds things beside the lines').toBeGreaterThan(0);
  });

  test('the table is decoration: no map prop or stone stands on its feet (a slot is a whole place and may hold the table)', () => {
    const table = blocks.lines.find((l) => l.id === 'hut-table')!;
    const feet = chainOf(table);
    expect(feet.length).toBeGreaterThan(0);
    const tiles: { what: string; x: number; y: number }[] = [];
    for (const p of map.props) for (let x = p.x; x < p.x + p.w; x++) for (let y = p.y; y < p.y + p.h; y++) tiles.push({ what: `prop ${p.sprite}`, x, y });
    for (const t of map.stones.spots) tiles.push({ what: `stone ${t.kind}`, x: t.x, y: t.y });
    for (const sl of map.slots) for (let x = sl.x; x < sl.x + sl.w; x++) for (let y = sl.y; y < sl.y + sl.h; y++) tiles.push({ what: `slot ${sl.id}`, x, y });
    for (const t of tiles) {
      const [cx, cy] = [(t.x - O) * ART_PX, (t.y - OY) * ART_PX];
      for (const [fx, fy] of feet) expect(Math.abs(fx - cx - 32) < 32 && Math.abs(fy - cy - 32) < 32 && (t.what.startsWith('prop') || t.what.startsWith('stone')), `${t.what} ${t.x},${t.y} on a foot`).toBe(false);
    }
  });
});

describe('the yard fence and the stone beside the hut (they land with the yard pictures)', () => {
  const yard = blocks.lines.filter((l) => l.id === 'yard-fence' || l.id === 'yard-stone');
  test('both lines are there and each is met and held from every side', () => {
    expect(yard.map((l) => l.id).sort()).toEqual(['yard-fence', 'yard-stone']);
    for (const line of yard) {
      const segs = segments(line.pts as P[], line.closed);
      let walks = 0;
      let crossed = 0;
      for (const [a, b] of segs) for (let t = 0; t <= 1; t += 0.25) for (const dir of DIRS) for (const off of [16, 28]) {
        const dl = Math.hypot(dir[0], dir[1]);
        const start: P = [a[0] + (b[0] - a[0]) * t - (dir[0] / dl) * off * 3, a[1] + (b[1] - a[1]) * t - (dir[1] / dl) * off * 3];
        const [bx, by] = bodyAt(...start);
        if (!boxFree(bx, by, open, withLines)) continue;
        const w = walkerOn(withLines);
        w.x = bx;
        w.y = by;
        let prev = feetOf(w);
        walks++;
        for (let f = 0; f < 60; f++) {
          w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
          const now = feetOf(w);
          if (segs.some(([c, d]) => cross(prev, now, c, d))) crossed++;
          prev = now;
        }
      }
      expect(walks, `${line.id} walks`).toBeGreaterThan(20);
      expect(crossed, `${line.id}: crossings`).toBe(0);
    }
  });

  test('the door, the stones and the ground round the yard stay reachable from the start as without the two lines', () => {
    const without2 = trunkDiscsOf([...scene.feet, ...blockFeet({ ...blocks, lines: blocks.lines.filter((l) => !yard.includes(l)) })], O, OY);
    const STEP = 8;
    const W = Math.ceil((scene.cols * ART_PX) / STEP);
    const H = Math.ceil((scene.rows * ART_PX) / STEP);
    const flood = (discs: readonly Disc[]): Set<number> => {
      const seen = new Set<number>();
      const stack: [number, number][] = [[Math.round(((6 - O) * ART_PX + 32) / STEP), Math.round(((12 - OY) * ART_PX + 32 + FOOT_DRAWN) / STEP)]];
      while (stack.length) {
        const [i, j] = stack.pop()!;
        const k = j * W + i;
        if (i < 0 || j < 0 || i >= W || j >= H || seen.has(k) || !boxFree(...bodyAt(i * STEP, j * STEP), open, discs)) continue;
        seen.add(k);
        stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
      }
      return seen;
    };
    const before = flood(without2);
    const after = flood(withLines);
    // the house door of the yard (scene 2028,1114) and the two stones near it, a step from the spot they are used from, and the ends of the fence
    const spots: [string, P][] = [['the house door', [2028, 1126]], ['stone 34,22', [2144, 1100]], ['stone 29,21', [1824, 1040]], ['fence west end', [1895, 1100]], ['fence east end', [2010, 1141]], ['south of the fence', [1960, 1165]]];
    for (const [what, [x, y]] of spots) {
      const k = Math.round(y / STEP) * W + Math.round(x / STEP);
      // a spot standable without the lines must be reached with them (a spot nobody can stand on is not this test's)
      if (before.has(k)) expect(after.has(k), `${what} at ${x},${y} is reached from the start`).toBe(true);
    }
    const lostFar = [...before].filter((k) => !after.has(k)).map((k) => [(k % W) * STEP, Math.floor(k / W) * STEP] as P).filter((p) => !yard.some((l) => chainOf(l).some(([cx, cy]) => Math.hypot(p[0] - cx, p[1] - cy) <= BLOCK_RADIUS + 30)) && !HUTS.some((hut) => insidePoly(p, hut)));
    expect(lostFar, 'ground the two lines shut away from their own feet').toEqual([]);
  });
});


describe('what the walk tests left unjudged', () => {
  // Counted in the tests above (they run first, in this file's order; filtered out, there is nothing to bound). Measured 20.12: 2 zero-walk lines; of 40 sliding starts
  // 13 judged (1 of them a corner stop), 8 exempt (3 inside a ring, 5 in a narrow channel), 19 past the line's end. The bounds are the measured values: a new line that
  // passes by being skipped moves one of them, and raising one is a decision to be written down, not a retry.
  // Measured 23.12 with the walk along one outline (DECISIONS 2026-12-23): 11 judged (none a corner stop), the same 8 exempt, 21 past the line's end. Two starts went from
  // judged to past the end because she walks further there and has left the line when the frames close: log-286 from 790,841 held down and left, where she stood at the
  // corner (0.0 of 35.2 px in the judged frames, the one corner stop) and now walks 33.1 px; log-291 from 880,818 held right, 31.2 px where she walked 29.3, which ends
  // her at 0.99 of the 59 px run, and the judged part ends at 0.95.
  // Measured 24.12 on develop: the south ruin's north wall and its stair's west post
  // add 7 starts, 2 judged and 5 that lean back past the line's start or run past the 40 px post. Those 5 are theirs by name; the 19 stays for the rest of the land
  // (decisions/2026-12-24-south-ruin-north-wall-stops-a-body.md).
  // With both on one land the walk along one outline keeps its 21 for the rest of the land, and the ruin's 5 stay by name.
  // 24.12: a run past the line's end is no longer left unjudged, it owes the same pace, so the counts of those runs (21, and the ruin's 5) are gone and every start is judged
  // but the 8 exempt ones: at least 39 of 47 (decisions/2026-12-24-painted-things-get-a-line-at-her-soles.md).
  // 25.12: a start in a narrow channel is judged like any other: all seven keep the pace, the passage behind the small house (house-85) with them. 4 exempt are left, and the bridge's by name.
  // 27.12: the knoll's cliff is a closed ring (its starts lie inside it) and the slab's north side runs out of the picture at its east end: 6 and 1, where there were 4; with the ruin's pocket below 12.
  // 27.12: 9 inside a ring: the tiles west and north of ruin-ring-pocket are walked on now, so five starts inside the pocket are no longer stopped by a tile first; and one at the east end of moor-wall-one, where the picture ends.
  test('no more lines than the two columns get no crossing walk, and the sliding bar keeps judging', () => {
    if (tally.slide.candidates === 0) return;
    expect(tally.zeroWalkLines.length, `lines with no walk: ${tally.zeroWalkLines.join(', ')}`).toBeLessThanOrEqual(2);
    const { candidates, judged, inside, corner, scene, river } = tally.slide;
    expect(candidates).toBeGreaterThanOrEqual(47);
    expect(judged, `of ${candidates} sliding starts: ${inside} inside a ring, ${scene.length} at the scene's dead end; ${judged} judged, ${corner} of them stopped at a corner`).toBeGreaterThanOrEqual(39);
    expect(scene.filter((start) => AT_THE_OAK.includes(start)), 'the start at the oak is no dead end now: take its name out').toEqual(AT_THE_OAK);
    expect(inside + scene.length - AT_THE_OAK.length, `${inside} inside a ring; at the scene's dead end: ${scene.join('; ')}`).toBeLessThanOrEqual(12);
    // starts behind a wall, on ground no walk comes to (terr-L-top: the wall's top between its two rims, in the tiles 38,18 and 39,18)
    expect(tally.slide.behind.sort()).toEqual(['hut-walls -1,-1', 'hut-walls 1,0', 'hut-walls 1,1', 'ruin-ring-pocket 1,1', 'terr-L-top -1,1']);
    // the bridge's south parapet by name (24.12): two starts in the slot its shut tiles leave, each only while the land alone makes it so; a third fails. That the
    // deck is walked is judged by the walks over it (painted-shore.test.ts)
    expect(river).toEqual(AT_THE_RIVER);
    expect(tally.slide.pastParapet, "past the south parapet's west end, each at a walking pace").toEqual(PAST_THE_PARAPET);
    // by name since every run is judged, and the list may only shrink: the inside of the well rail's peak, held up into it, and the west post of the south ruin's stair;
    // 27.12: the broken wall against its pier, from both sides of the wall, the moor wall beside the stone before it, the fallen beams beside the wall's end, and the terraces' rim where it meets the bend; and the bends of the town wall, met from inside the bend; and the knoll's cliff where its lip begins
    expect(tally.cornerOf.sort()).toEqual(['knoll-cliff -1,-1', 'moor-wall-one -1,1', 'ruin-corner-beam 1,-1', 'ruin-gate-w 1,1', 'ruin-w-pier -1,1', 'ruin-w-wall -1,-1', 'ruin-w-wall -1,1', 'terr-rim-top 1,1', 'town-wall-east 1,1', 'town-wall-west -1,1', 'well-fence-657 -1,-1', 'well-fence-657 0,-1']);
  });

  // the list may only shrink, and none of them may hold her. Into the corner point the direction that stopped her, and the one 45 degrees beside it when it goes nearly straight
  // (within 25 degrees) into a foot she touches; every other key moves her from its first frame, at a fifth of the pace or more over the twelve
  test('from each stop in a corner she gets out at once, in every direction that does not point into the corner', () => {
    if (tally.slide.candidates === 0) return;
    expect(tally.cornerAt.length).toBe(tally.cornerOf.length);
    const held: string[] = [];
    for (const { name, x, y, dir: stop } of tally.cornerAt) {
      const sides = withLines.filter((d) => Math.hypot(x - d.x, y - d.y) < Math.max(BLOCK_RADIUS, d.r) + FOOT_RADIUS + 3).map((d): P => [x - d.x, y - d.y]);
      const cos = (a: P, b: P): number => (a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b);
      let free = 0;
      for (const dir of DIRS) {
        const beside = cos([...dir], [...stop]);
        if (beside > 0.99 || (beside > 0.7 && sides.some((n) => cos([...dir], n) < -0.9))) continue;
        free++;
        const w = walkerOn(withLines);
        [w.x, w.y] = [x, y];
        w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
        const first = Math.hypot(w.x - x, w.y - y);
        for (let f = 1; f < 12; f++) w.frame(dir, DT, LIGHT_STEP_MS, open, withLines);
        const pace = (ART_PX * DT) / LIGHT_STEP_MS;
        if (first < 0.2 * pace || Math.hypot(w.x - x, w.y - y) < 0.2 * 12 * pace) held.push(`${name} at ${feetOf({ x, y }).map(Math.round)} pressed ${dir}: ${first.toFixed(1)} px in the first frame`);
      }
      expect(free, name).toBeGreaterThanOrEqual(5);
    }
    expect(held).toEqual([]);
  });

  test('no node to gather stands in a closed ring, laid or made to appear', () => {
    const bundle = loadBundle();
    const rings = blocks.lines.filter((l) => l.closed);
    const shut: string[] = [];
    for (const [id, n] of [...Object.entries(bundle.instances), ...appearSlots(bundle)]) {
      const ring = rings.find((r) => insidePoly([(n.x - O + 0.5) * ART_PX, (n.y - OY + 0.5) * ART_PX], r.pts as P[]));
      if (ring) shut.push(`${id} at ${n.x},${n.y} in ${ring.id}`);
    }
    expect(shut).toEqual([]);
  });
});

describe('the rubble before the broken arch goes when the arch way opens', () => {
  const ARCH = 'core/arch-way';
  const bundle = loadBundle();
  const walkable = makeWalkable(bundle, true);
  /** The game's own rule for a tile (walking.ts canEnter), with these places restored. */
  const enter = (restored: string[]): Open => {
    const started = step(bundle, newState(bundle, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    const s = { tick: 0, pos: [23, 16], state: { ...started.state, player: { ...started.state.player, restored } } } as unknown as Parameters<typeof canEnter>[3];
    return (x, y, from) => canEnter(bundle, walkable, new Map(), s, x, y, from, true);
  };
  /** The land with these places restored, made once for each set: the game hands the walker one list until a foot changes, and a new list every frame has the outline made again every frame (the walks below then run for minutes). */
  const lands = new Map<string, Disc[]>();
  const lines = (restored: string[]): Disc[] => {
    const key = restored.join(' ');
    let land = lands.get(key);
    if (!land) lands.set(key, (land = trunkDiscsOf([...scene.feet, ...blockFeet(standingBlocks(blocks, restored))], O, OY)));
    return land;
  };
  /** Up from the middle of tile 23,16 for 4 s: the row her body ends in. */
  const up = (tiles: string[], line: string[], tx = 23): number => {
    const land = lines(line);
    const tilesOpen = enter(tiles);
    const w = walkerOn(land);
    w.x = (tx + 0.5) * ART_PX;
    w.y = 16.5 * ART_PX;
    for (let f = 0; f < 240; f++) w.frame([0, -1], DT, LIGHT_STEP_MS, tilesOpen, land);
    return w.y / ART_PX;
  };

  test.each([23, 24])('up from %i,16: stopped while the way is shut, and through to the arch mouth once it is open', (tx) => {
    expect(up([], [], tx)).toBeGreaterThan(16);
    expect(up([ARCH], [ARCH], tx)).toBeLessThan(11.5);
    // the fault: the kernel's tiles open and the drawn heap's line still there
    expect(up([ARCH], [], tx)).toBeGreaterThan(14);
  });

  // the open way is five rows of free tiles as wide as the whole arch, so its pillars stand on free tiles and only their own feet can stop her (#1744: she walked through both)
  /** One walk due north or south with the way open: every spot her drawn feet took. */
  const walk = (x: number, y: number, dy: 1 | -1, frames: number): P[] => {
    const land = lines([ARCH]);
    const tilesOpen = enter([ARCH]);
    const w = walkerOn(land);
    [w.x, w.y] = bodyAt(x, y);
    const path: P[] = [feetOf(w)];
    for (let f = 0; f < frames; f++) {
      w.frame([0, dy], DT, LIGHT_STEP_MS, tilesOpen, land);
      path.push(feetOf(w));
    }
    return path;
  };
  // the drawn width of each pillar, and its foot row
  test.each([['west', 1419, 1441, 538], ['east', 1500, 1527, 527]] as const)('no walk crosses the foot of the %s pillar, over its whole drawn width', (_, x0, x1, y) => {
    for (let x = x0; x <= x1; x += 2) {
      for (const dy of [1, -1] as const) {
        const path = walk(x, y - 40 * dy, dy, 120);
        const through = path.filter((p, k) => k > 0 && (path[k - 1]![1] - y) * (p[1] - y) <= 0 && p[0] >= x0 && p[0] <= x1);
        expect(through, `from ${dy > 0 ? 'the north' : 'the south'} at x ${x}`).toEqual([]);
      }
    }
  });

  test('the way between the two pillars stays open: straight through, 24 px wide', () => {
    for (const x of [1458, 1470, 1482]) {
      const end = walk(x, 620, -1, 72).pop()!;
      expect(end[1], `x ${x}`).toBeLessThan(420); // north of the arch
      expect(end[0], `x ${x}`).toBeCloseTo(x, 0); // and never pushed aside
    }
  });

  test('its line and its drawing go by the one restore, and the slab beside it stays', () => {
    const { pieces } = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.pieces.json'), 'utf8')) as { pieces: Record<string, string> };
    // the plate's own pieces, and the stones laid again from it (painted-woods.ts)
    const { stones } = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.woods.json'), 'utf8')) as { stones: { id: string }[] };
    const drawn = [...Object.values(pieces), ...stones.map((s) => s.id)];
    for (const l of blocks.lines) {
      if (l.until === undefined) expect(l.pieces, `${l.id} names pieces and never goes`).toBeUndefined();
      else {
        const [place, stage] = l.until.split('#') as [string, string?];
        expect(bundle.restores[place], `${l.id} waits for ${l.until}`).toBeDefined();
        if (stage !== undefined) expect(bundle.restores[place]!.work?.stages.map((st) => st.id), `${l.id} waits for ${l.until}`).toContain(stage);
        // a new cut that lost the picture would leave the drawing standing in an open way
        for (const id of l.pieces ?? []) expect(drawn, `${l.id}: piece ${id}`).toContain(id);
      }
    }
    // the restores alone: the trees taken out for good are another matter (below)
    const lines = { ...blocks, gone: undefined };
    expect(clearedPieces(lines, [])).toEqual([]);
    expect(clearedPieces(lines, ['core/old-bridge'])).toEqual([]);
    expect(standingBlocks(blocks, ['core/old-bridge'])).toBe(blocks);
    // broken out of a way still shut, each thing goes alone, its drawing and its line
    for (const [stage, line] of [['old-heap', 'ruin-heap-nw'], ['north', 'ruin-arch-fall-north'], ['west', 'ruin-arch-fall-west'], ['east', 'ruin-arch-fall-east']] as const) {
      const gone = [`${ARCH}#${stage}`];
      expect(clearedPieces(lines, gone)).toEqual(blocks.lines.find((l) => l.id === line)!.pieces);
      expect(blocks.lines.filter((l) => !standingBlocks(blocks, gone)!.lines.includes(l)).map((l) => l.id)).toEqual([line]);
    }
    expect(clearedPieces(lines, [ARCH])).toEqual(['e7115ae5842c', 'arch-fall-east', 'arch-fall-seam', 'arch-loose-corner', 'arch-fall-west', 'arch-fall-north', 'arch-loose-head', 'arch-loose-west', 'arch-loose-east']);
    const left = standingBlocks(blocks, [ARCH])!.lines.map((l) => l.id);
    expect(blocks.lines.map((l) => l.id).filter((id) => !left.includes(id))).toEqual(['ruin-heap-nw', 'ruin-arch-fall-east', 'ruin-arch-fall-west', 'ruin-arch-fall-north', 'ruin-ring-pocket']);
  });

  test('a tree taken out for good is never drawn and stops nobody, whatever is restored, and every other trunk still does', () => {
    const { pieces } = JSON.parse(readFileSync(join(HERE, '..', 'painted', 'valley-v1.pieces.json'), 'utf8')) as { pieces: Record<string, string> };
    const gone = blocks.gone!;
    expect(new Set(gone.pieces).size).toBe(gone.pieces.length);
    for (const id of gone.pieces) expect(Object.values(pieces), id).toContain(id);
    for (const restored of [[], ['core/old-bridge'], [ARCH]]) expect(clearedPieces(blocks, restored).slice(0, gone.pieces.length)).toEqual(gone.pieces);
    const feet: [number, number, number][] = [[10, 20, 4], [30, 40, 9], ...gone.feet.map(([x, y]): [number, number, number] => [x, y, 6])];
    expect(plateFeet(blocks, feet)).toEqual(feet.slice(0, 2));
    expect(plateFeet({ ...blocks, gone: undefined }, feet)).toEqual(feet);
    expect(plateFeet(undefined, feet)).toEqual(feet);
  });
});
