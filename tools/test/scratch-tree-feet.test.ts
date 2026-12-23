/** Scratch of the lane first-night (never lands): what `onStone` (painted.ts) reads under each kit oak: the mean of 29 x 17 art px, its middle `up` px over the foot. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { test } from 'vitest';
import { readLayer } from '../src/painted-plate';
import { openPaintedScene } from '../src/painted-store';
import { isStone } from '../../game/src/tree-seat-core';
import { REPO_ROOT } from '../src/load';

test('kit oaks', async () => {
  const read = openPaintedScene('valley-v1');
  const index = JSON.parse(Buffer.from(await read('tiles/index.json')).toString());
  const W = 2560, H = 1792;
  const px = new Uint8Array(W * H * 3);
  for (const u of index.units) {
    const p: PNG = await readLayer(read, u.layers.find((q: { name: string }) => q.name === 'ground'));
    for (let y = 0; y < p.height && u.y + y < H; y++) for (let x = 0; x < p.width && u.x + x < W; x++) for (let c = 0; c < 3; c++) px[((u.y + y) * W + u.x + x) * 3 + c] = p.data[(y * p.width + x) * 4 + c]!;
  }
  const mean = (fx: number, fy: number): [number, number, number] => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = fy - 8; y <= fy + 8; y += 2) for (let x = fx - 14; x <= fx + 14; x += 2) { const i = (y * W + x) * 3; r += px[i]!; g += px[i + 1]!; b += px[i + 2]!; n++; }
    return [r / n, g / n, b / n];
  };
  const oaks: [number, number][] = [[27, 6], [20, 7], [29, 6], [18, 7], [29, 4], [20, 22], [15, 23], [19, 18], [21, 24], [19, 15]];
  for (const [tx, ty] of oaks) {
    const fx = (tx + 0.5) * 64 - 64;
    const row: string[] = [];
    // the roots end about 0.8 of a tile down: rows from 20 px over that to 16 px under it
    for (let d = -24; d <= 20; d += 4) {
      const m = mean(fx, Math.round((ty + 0.8) * 64 - 64) + d), max = Math.max(...m);
      row.push(`${d}:${m.map(Math.round).join(',')}/${((max - Math.min(...m)) / max).toFixed(2)}${isStone(m) ? 'S' : '-'}`);
    }
    console.log(`OAK ${tx},${ty} ${row.join(' ')}`);
  }
  const map = readFileSync(join(REPO_ROOT, 'game/src/tree-seat-core.ts'), 'utf8').length;
  console.log('core', map);
}, 120000);
