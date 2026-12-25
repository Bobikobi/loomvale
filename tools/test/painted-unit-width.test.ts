import { runInNewContext } from 'node:vm';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import type { StreamUnitMeta } from '../../game/src/painted-stream';
import { compose } from '../src/dead-screens-cli.js';
import { LAND, paintingOf } from '../src/painted-gate.js';
import { plateCrop, readLayer } from '../src/painted-plate.js';

// a land of two units, 8 and 5 px wide, whose right ground is padded with black to 8 as the valley's was to 1280: column x of the land is the grey 10 (x + 1)
const LEFT = 8;
const RIGHT = 5;
const H = 4;
const picture = (w: number, grey: (x: number) => number, alpha = 255): Buffer => {
  const png = new PNG({ width: w, height: H });
  for (let i = 0; i < w * H; i++) {
    png.data.fill(grey(i % w), i * 4, i * 4 + 3);
    png.data[i * 4 + 3] = alpha;
  }
  return PNG.sync.write(png);
};
const files: Record<string, Buffer> = {
  'ground-0.png': picture(LEFT, (x) => 10 * (x + 1)),
  'ground-1.png': picture(LEFT, (x) => (x < RIGHT ? 10 * (LEFT + x + 1) : 0)),
  'walls.png': picture(LEFT, () => 255, 0),
};
const read = async (file: string): Promise<Buffer> => files[file]!;
const units = [[0, 0, LEFT], [1, LEFT, RIGHT]].map(([ux, x, w]) => ({
  ux: ux!, uy: 0, x: x!, y: 0, w: w!, h: H,
  layers: [{ name: 'ground', file: `ground-${ux}.png`, w: w!, h: H }, { name: 'walls', file: 'walls.png', w: w!, h: H }],
})) as StreamUnitMeta[];
const scene = { width: LEFT + RIGHT, height: H, tiles: { units, pieces: [] }, objects: [] };
const columns = Array.from({ length: LEFT + RIGHT }, (_, x) => 10 * (x + 1));
const firstRow = (img: { width: number; data: Uint8Array }): number[] => Array.from({ length: img.width }, (_, x) => img.data[x * 4]!);

test('a layer file padded past its index is cut to it, and one smaller than its index is refused', async () => {
  const right = units[1]!.layers[0]!;
  expect(firstRow(await readLayer(read, right))).toEqual(columns.slice(LEFT));
  await expect(readLayer(read, { ...right, w: LEFT + 1 })).rejects.toThrow('smaller than its index');
  await expect(readLayer(read, right, true)).rejects.toThrow('not its index');
});

test('the cut keeps the rows as they are, the first on top', async () => {
  const tall = new PNG({ width: LEFT, height: H + 2 });
  for (let i = 0; i < tall.width * tall.height; i++) tall.data.fill(10 * (Math.floor(i / LEFT) + 1), i * 4, i * 4 + 4);
  const got = await readLayer(async () => PNG.sync.write(tall), { file: 'tall.png', w: RIGHT, h: H });
  expect([got.width, got.height]).toEqual([RIGHT, H]);
  expect(Array.from({ length: H }, (_, y) => got.data[y * RIGHT * 4])).toEqual([10, 20, 30, 40]);
});

test('the plate over a padded right unit is the painting, column by column', async () => {
  expect(firstRow(await plateCrop(read, units, { x: 0, y: 0, w: LEFT + RIGHT, h: 1 }))).toEqual(columns);
});

test('the dead screens compose the padded right unit too', async () => {
  expect(firstRow(await compose(read, scene as unknown as Parameters<typeof compose>[1]))).toEqual(columns);
});

test.each([['the land', LAND], ['the golden screens', paintingOf([0, 0, LEFT + RIGHT, H])]])('the painted gate draws %s one painting pixel to one, the padding left out', async (_, script) => {
  const drawn: { from: number; to: number }[] = [];
  const inkless = new Proxy({}, { get: (_t, k) => (k === 'drawImage' ? (img: { width: number }, _x: number, _y: number, w: number) => drawn.push({ from: img.width, to: w }) : k === 'getImageData' ? () => ({ data: [] }) : () => undefined) });
  await runInNewContext(script, {
    window: { __game: { painted: { base: '', scene, tiles: { units } } } },
    document: { createElement: () => ({ getContext: () => inkless, toDataURL: () => '' }) },
    fetch: async (url: string) => ({ blob: async () => PNG.sync.read(files[url.slice(1)]!) }),
    createImageBitmap: async (file: PNG, _x = 0, _y = 0, w = file.width) => ({ width: w, close: () => undefined }),
    btoa: () => '',
  });
  const scale = script === LAND ? 4 : 1;
  expect(drawn.length).toBeGreaterThanOrEqual(4);
  for (const { from, to } of drawn) expect(from).toBe(to * scale);
});
