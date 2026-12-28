/**
 * The earth bank of the west meadow is drawn on a slant, and the map's two heights meet on the tiles' edges: from below she stopped in the grass, up to 60 art px short of the bank.
 * The tiles with ground of both heights are named `cut` in `body-ground.json`, and a drawn line through the plate's face feet along the bank holds her. Held here: she reaches the bank
 * from below and from above, and it is crossed by the stairs alone.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, makeWalkable, newState, step } from '@game/kernel';
import { beforeAll, describe, expect, test } from 'vitest';

import { loadCoreBundle } from '../../tools/test/helpers/world';
import named from '../src/body-ground.json';
import { bodyGroundOf } from '../src/body-ground';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, landDiscs, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { type Disc, type Open, FOOT_DRAWN, SOLE_DRAWN, Walker, boxFree, canEnter } from '../src/walking';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = <T>(...path: string[]): T => JSON.parse(readFileSync(join(GAME, ...path), 'utf8')) as T;

const b: Bundle = loadCoreBundle();
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const state = { ...started.state, player: { ...started.state.player, restored: ['core/old-bridge'] } };
const walkable = makeWalkable(b, true);
const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);

/** the stair tile of the meadow: the one way between its heights */
const STAIRS = [5, 9] as const;
/** how far from her lowest sole the foot that stops her may lie (seen-stops.test.ts) */
const SEEN = 16;

let discs: Disc[];
/** the lips of the stone faces the plate itself has along the bank: what her soles are measured to, apart from the line that stops her */
let faces: Disc[];
let ground: ReturnType<typeof bodyGroundOf>;
let firstMs = 0;
beforeAll(() => {
  const t = performance.now();
  ground = bodyGroundOf(b, walkable);
  firstMs = performance.now() - t;
  const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
  discs = landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(read<BlocksFile>('painted', 'valley-v1.blocks.json'), state.player.restored)!, [scene, () => scene.feet]);
  faces = landDiscs(1, 1 + PAINTED_TOP_ROWS)(undefined, [scene, () => scene.feet.filter(([, , r]) => r < 1)]);
});

const openOf = (g: ReturnType<typeof bodyGroundOf>): Open => (x, y, from) => g.open(land, x, y, from);
const free = (open: Open, x: number, y: number): boolean => boxFree(x, y, open, discs.filter((d) => Math.abs(d.x - x) < 64 && Math.abs(d.y - y) < 64));
const middle = (tx: number, ty: number): [number, number] => [tx * 64 + 32, ty * 64 + 32];

/** the drawn gap of the bank, where the stairs go up (scene px, as the two lines end) */
const GAP = { low: [249, 211], high: [313, 168] } as const;

/** The tiles her body point comes to from the middle of `start`, in steps of 4 art px, with the stairs and the drawn gap walled off. */
function reach(start: readonly [number, number]): Set<string> {
  const open = openOf(ground);
  const walled: Open = (x, y, from) => !(x === STAIRS[0] && y === STAIRS[1]) && open(x, y, from);
  const shut = landDiscs(1, 1 + PAINTED_TOP_ROWS)({ format: 'loomvale-painted-blocks/1', scene: 'valley-v1', lines: [{ id: 'gap', kind: 'heap', height: 24, pts: [[...GAP.low], [...GAP.high]] }] });
  const all = [...discs, ...shut];
  const near = (x: number, y: number): boolean => boxFree(x, y, walled, all.filter((d) => Math.abs(d.x - x) < 64 && Math.abs(d.y - y) < 64));
  const [w, h] = [12 * 64 / 4, 16 * 64 / 4];
  const seen = new Uint8Array(w * h);
  const queue: number[] = [];
  const tiles = new Set<string>();
  const visit = (i: number, j: number): void => {
    if (i < 0 || j < 0 || i >= w || j >= h || seen[j * w + i] || !near(i * 4, j * 4)) return;
    seen[j * w + i] = 1;
    queue.push(j * w + i);
  };
  const [x, y] = middle(start[0], start[1]);
  visit(x / 4, y / 4);
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    const [i, j] = [k % w, Math.floor(k / w)];
    tiles.add(`${Math.floor(i / 16)},${Math.floor(j / 16)}`);
    visit(i - 1, j); visit(i + 1, j); visit(i, j - 1); visit(i, j + 1);
  }
  return tiles;
}

/** From the middle of a tile straight up or down until the body stops: how far from her lowest sole the nearest face foot of the plate then lies, and where she is. */
function walkTo(open: Open, tx: number, ty: number, dy: 1 | -1): { gap: number; y: number } {
  const [x, start] = middle(tx, ty);
  let y = start;
  expect(free(open, x, y), `${tx},${ty} stands free`).toBe(true);
  while (Math.abs(y - middle(tx, ty)[1]) < 4 * 64 && free(open, x, y + dy)) y += dy;
  // a disc stands FOOT_DRAWN over its drawn foot: from her sole to the drawing is the disc's own row (seen-stops.test.ts)
  const gap = Math.min(...faces.map((d) => Math.max(0, Math.hypot(d.x - x, d.y - y) - d.r)));
  return { gap, y };
}

describe('the west meadow bank', () => {
  test('is crossed by the stairs alone: without them neither height reaches the other', () => {
    const [low, high] = [reach([4, 12]), reach([3, 7])];
    expect(['3,7', '2,8', '4,8', '6,6'].filter((t) => low.has(t)), 'from below she came up over the bank').toEqual([]);
    expect(['4,12', '4,11', '5,10', '7,9'].filter((t) => high.has(t)), 'from above she came down over the bank').toEqual([]);
    expect([low.has('5,11'), high.has('4,7')], 'each flood walked its own ground').toEqual([true, true]);
  });

  test('stops her with its foot at her soles, from below and from above', () => {
    const open = openOf(ground);
    const gaps = [[2, 12, -1], [4, 11, -1], [6, 10, -1], [7, 8, -1], [1, 12, -1], [2, 9, 1], [3, 8, 1], [4, 8, 1], [6, 7, 1]].map(([tx, ty, dy]) => `${tx},${ty} ${dy! < 0 ? 'up' : 'down'} ${Math.round(walkTo(open, tx!, ty!, dy as 1 | -1).gap)}`);
    const timed = (names: typeof named): number => {
      const t = performance.now();
      bodyGroundOf(b, walkable, names);
      return performance.now() - t;
    };
    console.log(`bodyGroundOf first call ${firstMs.toFixed(1)} ms, again ${timed(named).toFixed(1)} ms, without the bank's cut tiles ${timed({ ...named, cut: [] }).toFixed(1)} ms; gaps: ${gaps.join(', ')}`);
    expect(gaps.filter((g) => Number(g.split(' ')[2]) > SEEN)).toEqual([]);
    // as the tiles were before they were named: she stopped short of it
    const before = openOf(bodyGroundOf(b, walkable, { ...named, cut: [] }));
    expect(walkTo(before, 4, 11, -1).gap, 'from below, short of the bank').toBeGreaterThan(SEEN);
    expect(walkTo(open, 4, 11, -1).y, 'and now she walks up into the upper tile').toBeLessThan(walkTo(before, 4, 11, -1).y);
  });

  test('the one stop the oak makes above the bank (tile 7,7, held due east) is at her soles', () => {
    // the oak's drawn foot stands 8.6 px from the bank's lip and her foot is 12.5 px wide: she does not fit between them (painted-blocks.test.ts names the start)
    const scene = read<{ feet: [number, number, number][] }>('public', 'painted', 'valley-v1', 'scene.json');
    const oak = landDiscs(1, 1 + PAINTED_TOP_ROWS)(undefined, [scene, () => scene.feet.filter(([x, y]) => x === 415 && y === 78)]);
    expect(oak.length, "the oak's foot").toBe(1);
    const w = new Walker();
    [w.x, w.y] = [455, 443];
    for (let f = 0; f < 180; f++) w.frame([1, 0], 1000 / 60, LIGHT_STEP_MS, openOf(ground), discs);
    // her lowest sole to the oak's drawn foot or the lip, the nearer
    const gap = Math.min(...[...faces, ...oak].map((d) => Math.hypot(d.x - w.x, d.y - w.y - (SOLE_DRAWN - FOOT_DRAWN)) - d.r));
    const at = `held east from 455,443 she ends at ${w.x.toFixed(1)},${w.y.toFixed(1)}, ${gap.toFixed(1)} px from her lowest sole to the drawing`;
    console.log(at);
    expect(w.x, at).toBeLessThan(480);
    expect(gap, at).toBeLessThanOrEqual(SEEN);
  });

  test('the open sand past the end of the bank has no step nothing is drawn at', () => {
    const open = openOf(ground);
    let y = 540;
    expect(free(open, 496, y), 'she stands on the sand').toBe(true);
    while (free(open, 496, y - 1)) y--;
    expect(y, 'north over the tiles\' edge to the bank\'s line').toBeLessThan(470);
    while (free(open, 496, y + 1)) y++;
    expect(y, 'and back south').toBeGreaterThan(540);
    // nearer the water her box meets the corner of a water tile: a held key slides past it
    const w = new Walker();
    [w.x, w.y] = [504, 540];
    for (let f = 0; f < 120; f++) w.frame([0, -1], 1000 / 60, LIGHT_STEP_MS, open, discs);
    expect(w.y, `held north from 504,540 she ends at ${Math.round(w.x)},${Math.round(w.y)}`).toBeLessThan(490);
  });

  test('the lone tile at the west end of the bank is walked on up to the line, and she is told beside it, never on it', () => {
    const open = openOf(ground);
    // west along the lower ground: the tiles' seam, where nothing is drawn, held her at x 142
    const [start, y] = middle(2, 11);
    let x = start;
    while (free(open, x - 1, y)) x--;
    expect(x, 'on past the seam, to the drawn line').toBeLessThanOrEqual(138);
    expect(ground.told(x, y, [2, 11]).filter(([tx, ty]) => tx === 1 && ty === 11)).toEqual([]);
    expect(ground.beside(1, 11)!.some(([tx, ty]) => tx === 1 && ty === 11)).toBe(false);
    expect(ground.told(96, 720, [2, 10]).filter(([, ty]) => ty !== 10), 'from above she stays told above').toEqual([]);
    // the map's own steps lead nowhere from it: a save there stays where it is until she leaves the tile
    expect(ground.told(...middle(1, 11), [1, 11])).toEqual([]);
  });

  test('she is told on the height she came from, by the stairs too, and it takes no time', () => {
    const at: [number, number] = [4 * 64 + 32, 9 * 64 + 48];
    expect(ground.told(...at, [4, 8]).at(-1), 'from above the tile is its own').toEqual([4, 9]);
    expect(ground.told(...at, [4, 10]), 'from below she stays told below').toEqual([]);
    const t = performance.now();
    for (let i = 0; i < 100; i++) ground.told(5 * 64 + 8, 8 * 64 + 32, [5, 9]);
    const each = (performance.now() - t) / 100;
    console.log(`told() on neither side ${each.toFixed(3)} ms; from the stairs: ${JSON.stringify(ground.told(5 * 64 + 32, 8 * 64 + 32, [5, 9]))}`);
    expect(each).toBeLessThan(0.5);
  });
});
