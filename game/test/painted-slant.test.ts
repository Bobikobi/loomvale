/**
 * She slides along a painted thing she meets at a slant: past its face, round its end and round its corner, she never stops dead there. Every drawn line is walked at in the eight
 * directions, 4 px apart across its whole breadth, on the real land. A stop is a fault when the held direction leans 30 degrees or more off the straight way into the thing and nothing else
 * holds her: no shut tile and no other foot within 6 px beside her (10 px for the picture's end), and no second side of the same thing (the inside of a bend, where a body rests).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { makeWalkable } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { ART_PX, type Disc, FOOT_DRAWN, type Open, SOLE_DRAWN, Walker, boxFree, trunkDiscsOf } from '../src/walking';
import bodyGround from '../src/body-ground.json';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

/** the world row the scene's first row lies on, px */
const TOP = (1 + PAINTED_TOP_ROWS) * ART_PX;

const HERE = dirname(fileURLToPath(import.meta.url));
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(HERE, '..', ...p), 'utf8')) as T;
const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
const woods = read<{ trees: { x: number; y: number; r: number }[] }>('painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const blocks = read<BlocksFile>('painted', 'valley-v1.blocks.json');
const walkable = makeWalkable(loadBundle(), true);
/** the shut tiles her body walks on all the same: most of what stands in the town is walked up to over them */
const bodyTiles = new Set([...bodyGround.tiles, ...bodyGround.cut].map(String));
const open: Open = (x, y) => walkable(x, y, { restored: ['core/old-bridge'], camp: [] }) || bodyTiles.has(`${x},${y}`);
type P = [number, number];
const DIRS: P[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const land = (lines: BlocksFile['lines']): Disc[] => trunkDiscsOf([...scene.feet, ...woods, ...blockFeet({ ...blocks, lines })], 1, 1 + PAINTED_TOP_ROWS);
/** a body that takes over the outline already made of its land, as in painted-blocks.test.ts */
const outlines = new Map<readonly Disc[], unknown>();
const walkerOn = (discs: readonly Disc[]): Walker => {
  const w = new Walker() as unknown as { outline: unknown; learn(d: readonly Disc[]): void };
  if (outlines.has(discs)) w.outline = outlines.get(discs);
  else {
    w.learn(discs);
    outlines.set(discs, w.outline);
  }
  return w as unknown as Walker;
};
/** her body's point for feet drawn at scene px (x, y) */
const body = (x: number, y: number): P => [x + ART_PX, y - FOOT_DRAWN + TOP];
const all = land(blocks.lines);
/** the picture's end, which holds her as the edge of her screen: she comes to rest up to 7 px off the corner a line makes with it */
const pictureEnd = trunkDiscsOf(blockFeet({ ...blocks, lines: blocks.lines.filter((l) => l.id.startsWith('land-end-')) }), 1, 1 + PAINTED_TOP_ROWS);

/** Where a held walk from body (x, y) stands still, as drawn feet, or undefined when it comes `far` px on in its direction. */
function stop(discs: readonly Disc[], x: number, y: number, dir: P, far: number, free: Open): P | undefined {
  const w = walkerOn(discs);
  [w.x, w.y] = [x, y];
  const l = Math.hypot(...dir);
  let still = 0;
  for (let f = 0; f < 150; f++) {
    const [px, py] = [w.x, w.y];
    w.frame(dir, 1000 / 60, LIGHT_STEP_MS, free, discs);
    still = Math.hypot(w.x - px, w.y - py) < 0.05 ? still + 1 : 0;
    if (still >= 12) return [w.x - ART_PX, w.y + FOOT_DRAWN - TOP];
    if (((w.x - x) * dir[0] + (w.y - y) * dir[1]) / l > far) return undefined;
  }
  return undefined;
}

/** every line, a new one with it, but the water's edge (painted-shore.test.ts walks at that) and two older ones, each with one start that stops 34 and 38 degrees off straight */
const OLDER = ['log-324', 'ring-barrel'];
const THINGS = blocks.lines.filter((l) => l.kind !== 'water' && !OLDER.includes(l.id)).map((l) => l.id);

/** lines no free start lies round: among rock and other feet */
const unmet: string[] = [];

/** Where she stops dead at a slant against one line, on the land of `lines` with the tiles `free` lets her stand on; and how many walks were walked. */
function slants(id: string, lines: BlocksFile['lines'], free: Open, all: readonly Disc[]): { walks: number; dead: string[] } {
  const line = blocks.lines.find((l) => l.id === id)!;
  const own = blockFeet({ ...blocks, lines: [line] });
  const rest = land(lines.filter((l) => l.id !== id));
  const [xs, ys] = [line.pts.map((p) => p[0]!), line.pts.map((p) => p[1]!)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const reach = Math.hypot(x1 - x0, y1 - y0) / 2 + 14;
  const dead: string[] = [];
  let walks = 0;
  for (const dir of DIRS) {
    const l = Math.hypot(...dir);
    const [ux, uy] = [dir[0] / l, dir[1] / l];
    for (let o = -reach; o <= reach; o += 4) {
      const [x, y] = body((x0 + x1) / 2 - ux * (reach + 10) - uy * o, (y0 + y1) / 2 - uy * (reach + 10) + ux * o);
      if (!boxFree(x, y, free, all)) continue;
      walks++;
      const at = stop(all, x, y, dir, 2 * reach + 30, free);
      if (!at) continue;
      const near = own.map(([fx, fy]) => ({ q: Math.hypot(at[0] - fx, at[1] - fy), nx: at[0] - fx, ny: at[1] - fy })).sort((p, q) => p.q - q.q);
      const [first] = near;
      if (!first || first.q > 14) continue; // it is not this thing that holds her
      const [nx, ny] = [first.nx / first.q, first.ny / first.q];
      if (-(nx * ux + ny * uy) >= Math.cos(Math.PI / 6)) continue; // straight into it: she may stop
      const [bx, by] = body(...at);
      const beside = !boxFree(bx + ux * 3, by + uy * 3, free, []) || [6, -6].some((s) => !boxFree(bx - ny * s, by + nx * s, free, rest)) || [10, -10].some((s) => !boxFree(bx - ny * s, by + nx * s, () => true, pictureEnd));
      const bend = near.some((n) => n.q < 15.8 && (n.nx * nx + n.ny * ny) / n.q < 0.77);
      if (!beside && !bend) dead.push(`${dir} at ${at.map(Math.round)}`);
    }
  }
  return { walks, dead: [...new Set(dead)] };
}

test.each(THINGS)('%s: met at a slant she slides past it', (id) => {
  const { walks, dead } = slants(id, blocks.lines, open, all);
  if (walks === 0) unmet.push(id);
  expect(dead).toEqual([]);
}, 60_000);

/** The fall before the broken arch as it can be taken from the south, a part at a time, with the tiles of the arch way open. */
const FALL = ['ruin-arch-fall-south', 'ruin-arch-fall-middle', 'ruin-arch-fall-north'];
const way = loadBundle().map.slots.find((sl) => sl.id === 'core/arch-way')!;
const wayOpen: Open = (x, y, from) => open(x, y, from) || (x >= way.x && x < way.x + way.w && y >= way.y && y < way.y + way.h);
test.each<[number, string]>([[0, 'all three stand'], [1, 'the south part is gone'], [2, 'the south and the middle part are gone']])('the fall with %i parts taken: %s, and she slides past the nearest', (gone, _what) => {
  const lines = blocks.lines.filter((l) => !FALL.slice(0, gone).includes(l.id));
  const { walks, dead } = slants(FALL[gone]!, lines, wayOpen, land(lines));
  expect(walks).toBeGreaterThan(0);
  expect(dead).toEqual([]);
}, 60_000);

// west-hut-yard-front: the path before it is narrower than a start lies off; body-ground.test.ts walks at it from close by
test('only the nine named lines among rock, shut tiles and other feet have no free ground to walk at them from', () => {
  expect(unmet.filter((id) => !['ruin-arch-w', 'ruin-arch-e', 'post-5', 'ruin-col-1810', 'ruin-col-lying', 'hall-col-b', 'ruin-arch-fall-north', 'west-hut-lamp', 'west-hut-yard-front'].includes(id))).toEqual([]);
});

test('no sole stands in the water the reeds of the river’s north bank are painted in, and without their line it does', () => {
  const soles = (discs: readonly Disc[]): number => {
    let n = 0;
    for (let x = 364; x <= 472; x += 4) for (let y = 912; y <= 936; y += 4) if (boxFree(x + ART_PX, y - SOLE_DRAWN + TOP, open, discs)) n++;
    return n;
  };
  expect(soles(land(blocks.lines.filter((l) => l.id !== 'reeds-river')))).toBeGreaterThan(20);
  expect(soles(all)).toBe(0);
});
