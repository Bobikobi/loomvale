/**
 * No sole stands in water that is only painted into the ground. The water's edge (painted-shore.test.ts) is made from the still water's field, and the field leaves out what is drawn in the
 * ground picture with other things, as the reeds on the river's north bank. So the ground is read by its colour here, and every place where a sole has more water than land round it and the
 * field has none has to be shut. Bad case: without the reeds' line their bank is found.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { makeWalkable } from '@game/kernel';
import { readLayer } from '../../tools/src/painted-plate';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import type { StreamUnitMeta } from '../src/painted-stream';
import { ART_PX, type Disc, type Open, SOLE_DRAWN, boxFree, trunkDiscsOf } from '../src/walking';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAND = join(GAME, 'public', 'painted', 'valley-v1');
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(...p), 'utf8')) as T;
const scene = read<{ width: number; height: number; feet: [number, number, number][]; tiles: { units: StreamUnitMeta[] } }>(LAND, 'scene.json');
const trees = read<{ trees: { x: number; y: number; r: number }[] }>(GAME, 'painted', 'valley-v1.woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const blocks = read<BlocksFile>(GAME, 'painted', 'valley-v1.blocks.json');
const field = readPng(join(LAND, 'tiles', 'still-field.png'));
const walkable = makeWalkable(loadBundle(), true);
const open: Open = (x, y) => walkable(x, y, { restored: ['core/old-bridge'], camp: [] });
const land = (lines: BlocksFile['lines']): Disc[] => trunkDiscsOf([...scene.feet, ...trees, ...blockFeet({ ...blocks, lines })], 1, 1);

/** the square of ground read round a sole, px each way */
const ROUND = 8;
/** one texel of the still water's field, art px */
const TEXEL = 4;

/** Under the river bridge's arch: the parapet of #2048 shuts it, and then this list goes. */
const UNDER_THE_ARCH = ['528,424', '528,428'];

/** Soles, on a 4 px grid, with water colour over half the ground round them and none of the field's water there: teal, clearly more blue and green than red. */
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
  const still = (x: number, y: number): boolean => field.data[(Math.floor(y / TEXEL) * field.width + Math.floor(x / TEXEL)) * 4 + 3]! >= 128;
  const out: [number, number][] = [];
  for (let y = ROUND; y < h - ROUND; y += 4) for (let x = ROUND; x < w - ROUND; x += 4) {
    const [t, u] = [(y - ROUND) * (w + 1), (y + ROUND) * (w + 1)];
    if (sum[u + x + ROUND]! - sum[t + x + ROUND]! - sum[u + x - ROUND]! + sum[t + x - ROUND]! <= 2 * ROUND * ROUND) continue;
    if (![-ROUND, 0, ROUND - 1].some((dy) => [-ROUND, 0, ROUND - 1].some((dx) => still(x + dx, y + dy)))) out.push([x, y]);
  }
  return out;
}

test('no sole stands in water painted into the ground where the still water has none, and without the reeds’ line it does', async () => {
  const water = await painted();
  const stands = (discs: readonly Disc[]): string[] => water.filter(([x, y]) => boxFree(x + ART_PX, y - SOLE_DRAWN + ART_PX, open, discs)).map(String).filter((at) => !UNDER_THE_ARCH.includes(at));
  expect(stands(land(blocks.lines)), 'look at these places: a thing of water colour, or water that needs a line').toEqual([]);
  expect(stands(land(blocks.lines.filter((l) => l.id !== 'reeds-river'))).length).toBeGreaterThan(2);
}, 60_000);
