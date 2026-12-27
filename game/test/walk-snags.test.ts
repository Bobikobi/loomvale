/**
 * The walk-snag sweep as a test (fix desk, track #40): the game's own Walker, a stepped clock and no browser, over round trunk feet.
 *
 * Two bars, each held today and failing the day a walker change breaks it:
 *  (a) a held direction never ends caught at ONE round foot. A stop counts as caught at one foot when that foot alone, with every wall and every other foot taken away, still holds a fresh walker from the same spot.
 *      There is no head-on band: a dead-centre meeting goes round (DECISIONS 2026-11-28), so the band measured is 0 px, in an open field at every offset in half-pixel steps and in all eight directions.
 *  (b) a gap between two round feet at least her own foot wide (2 x FOOT_RADIUS = 12.5 art px, narrower than the 28 px body box of #1406) is always passed.
 * A stop at a wall's corner, in a gap narrower than the foot, or at a stone face (the hybrid of DECISIONS 2026-12-16 keeps develop's face code) may stand: it is a real dead end.
 *
 * The valley half is a seeded subset of the 1200-leg sweep of 16.12 (8 directions held 8 s from walkable tiles, 60 fps, the pace of `LIGHT_STEP_MS`). It prints the disc-stop rate per 100 tiles walked as INFO.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

import bodyGround from '../src/body-ground.json';
import { STEP_MS } from '../src/config';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, BODY_BOX, FACE_DISC_RADIUS, FOOT_RADIUS, type Disc, type Open, Walker, boxFree, trunkDiscsOf } from '../src/walking';
import { walkableCell } from '../src/painted-link';

const LAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'painted', 'valley-v1');
const DIRECTIONS: readonly (readonly [string, number, number])[] = [['E', 1, 0], ['SE', 1, 1], ['S', 0, 1], ['SW', -1, 1], ['W', -1, 0], ['NW', -1, -1], ['N', 0, -1], ['NE', 1, -1]];
const DT = 1000 / 60;
// the two paces a held key walks at in the game: the light pace of the first minutes and the steady one
const STEPS = [LIGHT_STEP_MS, STEP_MS] as const;
const paceOf = (step: number): number => (ART_PX * DT) / step; // art px a frame at full pace
const STOP_SHARE = 0.1; // under a tenth of the pace is a stop: a crawl counts
const STOP_FRAMES = 18; // for 0.3 s
const FIELD: Open = () => true;

type Stop = { x: number; y: number; dir: readonly [number, number]; at: Disc[]; step: number };

/** The share of the pace a fresh walker makes from a spot with the held direction, over half a second. */
function moves(x: number, y: number, dir: readonly [number, number], open: Open, discs: readonly Disc[], step: number = LIGHT_STEP_MS): number {
  const walker = new Walker();
  walker.x = x;
  walker.y = y;
  let total = 0;
  for (let i = 0; i < 30; i++) {
    const [px, py] = [walker.x, walker.y];
    walker.frame(dir, DT, step, open, discs);
    total += Math.hypot(walker.x - px, walker.y - py);
  }
  return total / (30 * paceOf(step));
}

/** A new body that takes over the outline already made of its land: the game makes it once, and these legs make over a thousand bodies. */
const outlines = new Map<readonly Disc[], unknown>();
function walkerOn(land: readonly Disc[]): Walker {
  const w = new Walker() as unknown as { outline: unknown; learn(discs: readonly Disc[]): void };
  if (land.length < 100) return w as unknown as Walker;
  if (outlines.has(land)) w.outline = outlines.get(land);
  else {
    w.learn(land);
    outlines.set(land, w.outline);
  }
  return w as unknown as Walker;
}

/** Hold `dir` for `seconds`; the spot where she ended if she was stopped for the last 0.3 s. */
function leg(start: readonly [number, number], dir: readonly [number, number], open: Open, discs: readonly Disc[], seconds: number, step: number = LIGHT_STEP_MS): { stopped: boolean; held: boolean; x: number; y: number; walked: number } {
  const walker = walkerOn(discs);
  walker.x = start[0];
  walker.y = start[1];
  let run = 0;
  let walked = 0;
  for (let f = 0; f < seconds * 60; f++) {
    const [px, py] = [walker.x, walker.y];
    walker.frame(dir, DT, step, open, discs);
    const d = Math.hypot(walker.x - px, walker.y - py);
    walked += d;
    run = d < STOP_SHARE * paceOf(step) ? run + 1 : 0;
  }
  const held = (walker as unknown as { held?: { stalled: boolean } }).held?.stalled === true;
  return { stopped: run >= STOP_FRAMES, held, x: walker.x, y: walker.y, walked };
}

/** The feet a stopped walker touches: within 3 art px of contact. */
function touching(x: number, y: number, discs: readonly Disc[]): Disc[] {
  return discs.filter((d) => (d.r === FACE_DISC_RADIUS
    ? Math.max(Math.abs(x - d.x) - BODY_BOX.w / 2 - d.r, Math.abs(y - d.y) - BODY_BOX.h / 2 - d.r)
    : Math.hypot(x - d.x, y - d.y) - d.r - FOOT_RADIUS) <= 3);
}

describe('a held direction in an open field', () => {
  test.each([9, 7, 4])('is never caught at one round foot of radius %i, at any offset or direction (the head-on band is 0 px)', (r) => {
    const caught: string[] = [];
    for (const [name, dx, dy] of DIRECTIONS) {
      const len = Math.hypot(dx, dy);
      const [ux, uy] = [dx / len, dy / len];
      const reach = r + FOOT_RADIUS + 2;
      for (let offset = -reach; offset <= reach; offset += 0.5) {
        const foot: Disc = { x: 1000, y: 1000, r };
        const start: [number, number] = [foot.x - ux * 120 - uy * offset, foot.y - uy * 120 + ux * offset];
        if (leg(start, [dx, dy], FIELD, [foot], 6).stopped) caught.push(`${name} ${offset}`);
      }
    }
    expect(caught).toEqual([]);
  });

  test.each([13, 16, 20, 28, 40])('always passes a gap of %i px between two round feet of radius 9, from any offset and direction', (gap) => {
    const caught: string[] = [];
    for (const [name, dx, dy] of DIRECTIONS) {
      const len = Math.hypot(dx, dy);
      const [ux, uy] = [dx / len, dy / len];
      // the tilted pair is narrower than `gap` across her line of travel: the 13 px case relies on her sliding through it
      for (const tilt of [0, Math.PI / 6]) {
        const half = (gap + 18) / 2;
        const angle = Math.atan2(ux, -uy) + tilt;
        const a: Disc = { x: 1000 + Math.cos(angle) * half, y: 1000 + Math.sin(angle) * half, r: 9 };
        const b: Disc = { x: 1000 - Math.cos(angle) * half, y: 1000 - Math.sin(angle) * half, r: 9 };
        for (let offset = -(gap / 2 + 4); offset <= gap / 2 + 4; offset += 1) {
          const start: [number, number] = [1000 - ux * 120 - uy * offset, 1000 - uy * 120 + ux * offset];
          if (leg(start, [dx, dy], FIELD, [a, b], 6).stopped) caught.push(`${name} tilt ${tilt.toFixed(2)} offset ${offset}`);
        }
      }
    }
    expect(caught).toEqual([]);
  });

  test('is held by a gap narrower than her foot (the test can fail)', () => {
    const a: Disc = { x: 1000, y: 1000 - 14, r: 9 };
    const b: Disc = { x: 1000, y: 1000 + 14, r: 9 }; // an edge gap of 10 px, under the foot's 12.5
    expect(leg([880, 1000], [1, 0], FIELD, [a, b], 6).stopped).toBe(true);
  });
});

describe("a held direction across the painted valley's trunks", () => {
  const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as { cols: number; rows: number; cells: string[]; feet: [number, number, number][] };
  const ORIGIN = 1; // the game's one-tile ring: scene cell (cx, cy) is world tile (cx + 1, cy + 1)
  /** the tiles her body walks on that the painting's cells call shut: named for it (body-ground.ts), or opened in the map since, by the town; without the map's rows on top */
  const bodyTiles = new Set([...bodyGround.tiles, ...(bodyGround.cut as number[][]), [14, 7], [17, 7], [15, 9], [16, 9], [19, 9], [20, 9]].map(([x, y]) => `${x},${y! - PAINTED_TOP_ROWS}`));
  const open: Open = (x, y) => walkableCell(scene.cells[y - ORIGIN]?.[x - ORIGIN]) || bodyTiles.has(`${x},${y}`);
  // the drawn foot lines too: fences, walls, the bridge's parapets and the water's edge
  const blocks = JSON.parse(readFileSync(join(LAND, '..', '..', '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
  const discs = trunkDiscsOf([...scene.feet, ...blockFeet(blocks)], ORIGIN, ORIGIN);
  /** A fixed seed: the same starts on every machine, the first ones the same however many are asked for. */
  const startsOf = (count: number): [number, number][] => {
    let seed = 20261216;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const starts: [number, number][] = [];
    while (starts.length < count) {
      const cx = Math.floor(random() * scene.cols);
      const cy = Math.floor(random() * scene.rows);
      const x = (cx + ORIGIN) * ART_PX + ART_PX / 2;
      const y = (cy + ORIGIN) * ART_PX + ART_PX / 2;
      if (walkableCell(scene.cells[cy]?.[cx]) && boxFree(x, y, open, discs)) starts.push([x, y]);
    }
    return starts;
  };

  // The sweep's 1200 legs at the light pace. One is known to be held, at stone faces alone (east from 2272,800, ends 2430.5,796.6; held at 30 and 60 fps, free at 120):
  // the first case for a later look at the stones. The count is here so that a second one shows.
  test('is held by the guard in at most one of the 1200 legs', () => {
    const held: string[] = [];
    for (const [name, dx, dy] of DIRECTIONS) {
      for (const start of startsOf(150)) {
        if (leg(start, [dx, dy], open, discs, 8).held) held.push(`${name} from ${start}`);
      }
    }
    console.info(`walk snags (INFO): the guard holds her in ${held.length} of 1200 legs: ${held.join('; ')}`);
    expect(held.length, held.join('; ')).toBeLessThanOrEqual(1);
  }, 120_000);

  test('is not caught at one round foot, nor in a gap wider than her foot, and the rate of stops is printed', () => {
    const starts = startsOf(50); // 800 legs (two paces)
    const stops: Stop[] = [];
    let walked = 0;
    for (const step of STEPS) {
      for (const [, dx, dy] of DIRECTIONS) {
        for (const start of starts) {
          const res = leg(start, [dx, dy], open, discs, 8, step);
          walked += res.walked;
          if (res.stopped) stops.push({ x: res.x, y: res.y, dir: [dx, dy], at: touching(res.x, res.y, discs), step });
        }
      }
    }
    const round = stops.filter((s) => s.at.some((d) => d.r !== FACE_DISC_RADIUS));
    // (a) caught at one round foot: that foot alone, in an open field, still holds her
    const lone = round.filter((s) => s.at.filter((d) => d.r !== FACE_DISC_RADIUS).some((d) => moves(s.x, s.y, s.dir, FIELD, [d], s.step) < STOP_SHARE));
    // (b) a gap at least her foot wide between two feet that touch her, which still hold her when those two stand alone in an open field
    const wide = round.filter((s) => {
      const feet = s.at.filter((d) => d.r !== FACE_DISC_RADIUS);
      return feet.some((a, i) => feet.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r >= 2 * FOOT_RADIUS && moves(s.x, s.y, s.dir, FIELD, [a, b], s.step) < STOP_SHARE));
    });
    const stopsOnFaces = stops.length - round.length;
    // INFO, not a bar: every stop at a foot or a face, not at a wall or the map's edge, per 100 tiles walked
    console.info(`walk snags (INFO): ${stops.length} stops in ${starts.length * DIRECTIONS.length * STEPS.length} legs, ${(walked / ART_PX).toFixed(0)} tiles walked; ${round.length} at a round foot (${((round.length / (walked / ART_PX)) * 100).toFixed(2)} per 100 tiles), ${stopsOnFaces} at a face or a wall; caught at one foot ${lone.length}, in a wide gap ${wide.length}`);
    expect(lone.map((s) => `${s.dir} (${s.x.toFixed(0)}, ${s.y.toFixed(0)})`)).toEqual([]);
    expect(wide.map((s) => `${s.dir} (${s.x.toFixed(0)}, ${s.y.toFixed(0)})`)).toEqual([]);
  }, 120_000);
});
