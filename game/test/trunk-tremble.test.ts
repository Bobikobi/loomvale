/**
 * A held direction never leaves her trembling among the trunks. The push-out and the walker's sidestep answer "which way round?" from where she is now, so between two discs about a body width apart one sent her
 * right and the other left, one frame each, for as long as the key was down. After two turns back under one held input, a further turn that gets nowhere is refused and she stands.
 * The valley's sites come from the painted land itself, so a disc added by a later cut is walked without anyone listing it.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

import { STEP_MS } from '../src/config';
import { ART_PX, BODY_BOX, FACE_DISC_RADIUS, type Disc, type Open, Walker, boxFree, trunkDiscsOf } from '../src/walking';

const LAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'painted', 'valley-v1');
/** The base-mode land's tile origin in the valley's own tiles (painted-road.test.ts). */
const ORIGIN = 1;
/** Frame lengths in ms, taken in turn: three steady rates and a browser's uneven 60. */
const CLOCKS: readonly (readonly [string, readonly number[]])[] = [
  ['30 fps', [1000 / 30]],
  ['60 fps', [1000 / 60]],
  ['144 fps', [1000 / 144]],
  ['uneven 60 fps', [16, 17, 18, 15]],
];
/** The eight held directions and the leans a stick gives between them, in degrees. */
const ANGLES = [0, 10, 25, 45, 65, 80, 90, 100, 115, 135, 155, 170, 180, 190, 205, 225, 245, 260, 270, 280, 295, 315, 335, 350];
const HELD_MS = 900;
/** Among the valley's trunks one step aside and back is a way round: two reversals. A tremble turns every frame or two, so it passes that at once. */
const WIGGLE = 2;

/**
 * The default run walks a fixed sample of the valley's sites so that it ends inside the test's 120 s; `TREMBLE_FULL=1` walks every one (the carried walk map has over a thousand: about 8 minutes).
 * The sample is the same on every run: a seeded shuffle, so a disc added by a later cut changes it only where the sites change.
 */
const FULL = process.env.TREMBLE_FULL === '1';
const SAMPLE = 250;
function sample<T>(sites: readonly T[], count: number): T[] {
  let seed = 1216;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = sites.map((site, i) => [next(), i, site] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return order.slice(0, count).map(([, , site]) => site);
}

/** Whether the walker's guard holds her: it refuses every frame that meets anything until the key turns. */
const guardHolds = (w: Walker): boolean => (w as unknown as { held?: { stalled: boolean } }).held?.stalled === true;
/** Whether a stone face stands within 8 px of her box: the faces keep their own code, and a hold there is not this bar's. */
const byStone = (w: Walker, discs: readonly Disc[]): boolean => discs.some((d) => d.r === FACE_DISC_RADIUS && Math.max(Math.abs(w.x - d.x) - BODY_BOX.w / 2 - d.r, Math.abs(w.y - d.y) - BODY_BOX.h / 2 - d.r) <= 8);

/** How often, in the last third of a held walk, a frame's move points back against the move before it. A walk that ends held away from any stone is named in `stuck`. */
function reversals(x: number, y: number, deg: number, clock: readonly number[], open: Open, discs: readonly Disc[], stuck?: string[]): number {
  const w = new Walker();
  w.x = x;
  w.y = y;
  const input: [number, number] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  let count = 0;
  let last: [number, number] = [0, 0];
  for (let t = 0, i = 0; t < HELD_MS; i++) {
    const ms = clock[i % clock.length]!;
    const [px, py] = [w.x, w.y];
    w.frame(input, ms, STEP_MS, open, discs);
    t += ms;
    const [dx, dy] = [w.x - px, w.y - py];
    if (t > (HELD_MS * 2) / 3 && dx * last[0] + dy * last[1] < -0.25) count++;
    if (Math.hypot(dx, dy) > 0.2) last = [dx, dy];
  }
  if (stuck && guardHolds(w) && !byStone(w, discs)) stuck.push(`held ${deg} deg from ${x.toFixed(1)},${y.toFixed(1)}`);
  return count;
}

/** Every start around a site, every angle, every clock: the walks that still reverse more than `most` times at the end. */
function trembling(cx: number, cy: number, open: Open, discs: readonly Disc[], most: number, stuck?: string[]): string[] {
  const found: string[] = [];
  for (const [name, clock] of CLOCKS) {
    for (const deg of ANGLES) {
      const [ux, uy] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      for (let side = -16; side <= 16; side += 4) {
        const x = cx - ux * 34 - uy * side;
        const y = cy - uy * 34 + ux * side;
        if (!boxFree(x, y, open, discs)) continue;
        if (reversals(x, y, deg, clock, open, discs, stuck) > most) found.push(`${name}, held ${deg} deg from ${x.toFixed(1)},${y.toFixed(1)}`);
      }
    }
  }
  return found;
}

describe('no trembling between trunks', () => {
  test.each([
    ['trunks of radius 9, 30 px apart', 9, 30],
    ['posts of radius 4, 29 px apart', 4, 29],
  ])('two %s', (_, r, apart) => {
    const discs: Disc[] = [
      { x: 500 - apart / 2, y: 500, r },
      { x: 500 + apart / 2, y: 500, r },
    ];
    expect(trembling(500, 500, () => true, discs, 0)).toEqual([]);
  });

  test('a gap a body width and 2 px wide is still walked through', () => {
    const clear = BODY_BOX.w + 2;
    const discs: Disc[] = [
      { x: 500 - clear / 2 - 9, y: 500, r: 9 },
      { x: 500 + clear / 2 + 9, y: 500, r: 9 },
    ];
    for (const [, clock] of CLOCKS) {
      const w = new Walker();
      w.x = 500;
      w.y = 560;
      for (let i = 0; i < 200 && w.y > 440; i++) w.frame([0, -1], clock[i % clock.length]!, STEP_MS, () => true, discs);
      expect(w.y).toBeLessThanOrEqual(440);
    }
  });

  // Narrow ways through that a stricter guard (refusing the first turn back) shut: leaning into one, she gets through only after a step aside and back.
  // Each gap has 30 px of clear ground; the wall is the closed tiles from x 832.
  test.each([
    ['two posts, one 3 px lower, leaning down and left of the middle', [[781, 800, 4], [819, 803, 4]], false, [794, 730], 80, 144],
    ['a trunk and a wall, leaning up', [[793, 803, 9]], true, [817, 870], 260, 60],
  ] as const)('a narrow gap between %s is still walked through', (_, feet, walled, start, deg, hz) => {
    const discs: Disc[] = feet.map(([x, y, r]) => ({ x, y, r }));
    const open: Open = walled ? (tx) => tx < 13 : () => true;
    const down = start[1] < 800;
    const w = new Walker();
    [w.x, w.y] = start;
    const input: [number, number] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const past = () => (down ? w.y > 850 : w.y < 750);
    for (let i = 0; i < 3 * hz && !past(); i++) w.frame(input, 1000 / hz, STEP_MS, open, discs);
    expect(past()).toBe(true);
  });

  test("nowhere among the painted valley's trunks: where two stand within a tile of each other, or one beside a closed tile", () => {
    const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as { cells: string[]; feet: [number, number, number][] };
    const woods = JSON.parse(readFileSync(join(LAND, 'woods.json'), 'utf8')) as { trees: { x: number; y: number; r: number }[] };
    const discs = trunkDiscsOf([...scene.feet, ...woods.trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r])], ORIGIN, ORIGIN);
    const open: Open = (x, y) => scene.cells[y - ORIGIN]?.[x - ORIGIN] === '.';
    const pairs = discs.flatMap((a, i) => discs.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < ART_PX).map((b) => [(a.x + b.x) / 2, (a.y + b.y) / 2] as const));
    const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    const walled = discs
      .filter((d) => beside.some(([ox, oy]) => !open(Math.floor((d.x + (ox * ART_PX) / 2) / ART_PX), Math.floor((d.y + (oy * ART_PX) / 2) / ART_PX), [0, 0])))
      .map((d) => [d.x, d.y] as const);
    expect(pairs.length).toBeGreaterThan(0);
    expect(walled.length).toBeGreaterThan(0);
    const found: string[] = [];
    // a trembling bar cannot see a freeze (a held body turns back no more), so the walks the guard holds are counted beside it
    const stuck: string[] = [];
    // A face of discs a few px apart gives a site for every pair of them: sites within 4 px of each other are one walk's worth (the starts beside each site already step 4 px).
    const seen = new Set<string>();
    const all = [...pairs, ...walled].filter(([x, y]) => !seen.has(`${Math.round(x / 4)},${Math.round(y / 4)}`) && seen.add(`${Math.round(x / 4)},${Math.round(y / 4)}`));
    const sites = FULL ? all : sample(all, SAMPLE);
    for (const [cx, cy] of sites) {
      const near = discs.filter((d) => Math.hypot(d.x - cx, d.y - cy) < 6 * ART_PX);
      found.push(...trembling(cx, cy, open, near, WIGGLE, stuck));
    }
    expect(found).toEqual([]);
    expect({ heldByTheGuardWithNoStoneNear: stuck.length, first: stuck.slice(0, 3) }).toEqual({ heldByTheGuardWithNoStoneNear: 0, first: [] });
  }, FULL ? 3_600_000 : 120_000);
});
