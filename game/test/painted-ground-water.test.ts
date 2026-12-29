/**
 * No sole stands in drawn water, read from the ground picture itself. The water's edge (painted-shore.test.ts) is made from the still water's field, so a field that leaves water out, as the
 * reeds on the river's north bank once were, takes its edge and its test with it. Here every place she walks to is read by the ground's colour alone: more water than land round a sole is a find.
 * The field is not asked: since it holds all the drawn water, a test of only the places it leaves out looked at none (25.12).
 * Bad cases: without the reeds' line their bank is found, and without the river's edge the river is.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { makeWalkable } from '@game/kernel';
import { readLayer } from '../../tools/src/painted-plate';
import { loadBundle } from '../../tools/test/helpers/world';
import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import type { StreamUnitMeta } from '../src/painted-stream';
import { ART_PX, type Disc, type Open, SOLE_DRAWN, boxFree, trunkDiscsOf } from '../src/walking';
import { PAINTED_TOP_ROWS } from '../src/map-shift';

/** the world row the scene's first row lies on, px */
const TOP = (1 + PAINTED_TOP_ROWS) * ART_PX;

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAND = join(GAME, 'public', 'painted', 'valley-v1');
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(...p), 'utf8')) as T;
const scene = read<{ width: number; height: number; feet: [number, number, number][]; tiles: { units: StreamUnitMeta[] } }>(LAND, 'scene.json');
const trees = read<{ trees: { x: number; y: number; r: number }[] }>(GAME, 'painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const blocks = read<BlocksFile>(GAME, 'painted', 'valley-v1.blocks.json');
const bundle = loadBundle();
const walkable = makeWalkable(bundle, true);
const open: Open = (x, y) => walkable(x, y, { restored: ['core/old-bridge'], camp: [] });
const land = (lines: BlocksFile['lines']): Disc[] => trunkDiscsOf([...scene.feet, ...trees, ...blockFeet({ ...blocks, lines })], 1, 1 + PAINTED_TOP_ROWS);

/** the square of ground read round a sole, px each way */
const ROUND = 8;
/** the grid of places, art px */
const STEP = 4;
/** Where the lake's edge itself lets a sole a texel into the wash (painted-shore.test.ts holds how far): a closed list. */
const IN_THE_WASH = ['236,984', '264,980', '272,976'];

/** Soles, on the grid, with water colour over half the ground round them: teal, clearly more blue and green than red. */
async function painted(): Promise<[number, number][]> {
  const { width: w, height: h } = scene;
  const sum = new Uint32Array((w + 1) * (h + 1));
  const water = new Uint8Array(w * h);
  for (const unit of scene.tiles.units) {
    const img = await readLayer(async (file) => readFileSync(join(LAND, file)), unit.layers.find((l) => l.name === 'ground')!);
    for (let y = 0; y < Math.min(unit.h, h - unit.y); y++) for (let x = 0; x < Math.min(unit.w, w - unit.x); x++) {
      const i = (y * img.width + x) * 4;
      const [r, g, b] = [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!];
      if (b > r + 25 && g > r + 15 && b > 50) water[(unit.y + y) * w + unit.x + x] = 1;
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + (row += water[y * w + x]!);
  const out: [number, number][] = [];
  for (let y = ROUND; y < h - ROUND; y += STEP) for (let x = ROUND; x < w - ROUND; x += STEP) {
    const [t, u] = [(y - ROUND) * (w + 1), (y + ROUND) * (w + 1)];
    if (sum[u + x + ROUND]! - sum[t + x + ROUND]! - sum[u + x - ROUND]! + sum[t + x - ROUND]! > 2 * ROUND * ROUND) out.push([x, y]);
  }
  return out;
}

const key = (bx: number, by: number): number => bx * 10_000 + by;
/** Every place her body reaches on foot from the start, on the grid. */
function walked(discs: readonly Disc[]): Set<number> {
  const near = new Map<number, Disc[]>();
  const cell = (x: number, y: number): number => Math.floor(x / ART_PX) * 1000 + Math.floor(y / ART_PX);
  for (const d of discs) for (const dx of [-ART_PX, 0, ART_PX]) for (const dy of [-ART_PX, 0, ART_PX]) {
    const k = cell(d.x + dx, d.y + dy);
    const list = near.get(k);
    if (list) list.push(d);
    else near.set(k, [d]);
  }
  const seen = new Set<number>();
  const queue: [number, number][] = [[(bundle.map.spawn.x + 0.5) * ART_PX, (bundle.map.spawn.y + 0.5) * ART_PX]];
  while (queue.length) {
    const [x, y] = queue.pop()!;
    if (seen.has(key(x, y)) || !boxFree(x, y, open, near.get(cell(x, y)) ?? [])) continue;
    seen.add(key(x, y));
    queue.push([x + STEP, y], [x - STEP, y], [x, y + STEP], [x, y - STEP]);
  }
  return seen;
}

test('no sole stands in drawn water; without the reeds’ line it does, and without the river’s edge', async () => {
  const water = await painted();
  const wet = (lines: BlocksFile['lines']): string[] => {
    const reached = walked(land(lines));
    return water.filter(([x, y]) => reached.has(key(x + ART_PX, y - SOLE_DRAWN + TOP))).map(String);
  };
  expect(wet(blocks.lines).sort(), 'look at these places: a thing of water colour, or water that needs a line').toEqual([...IN_THE_WASH].sort());
  // The recut water-1 closes the shore gap, leaving 24 wet samples without the reeds' line.
  expect(wet(blocks.lines.filter((l) => l.id !== 'reeds-river')).length).toBeGreaterThan(20);
  expect(wet(blocks.lines.filter((l) => !/^(water|bridge)-/.test(l.id))).length).toBeGreaterThan(900);
}, 60_000);
