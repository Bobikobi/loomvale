/** Scratch of the lane first-night (never lands): what `onStone` (painted.ts) reads under each kit oak: the mean of 29 x 17 art px, its middle `up` px over the foot. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { test } from 'vitest';
import { readLayer } from '../src/painted-plate';
import { openPaintedScene } from '../src/painted-store';
import { REPO_ROOT } from '../src/load';
import { pavingShare } from '../../game/src/tree-seat-core';

let base4: Uint8Array | undefined, grown4: Uint8Array | undefined;
test('kit oaks', async () => {
  const read = openPaintedScene('valley-v1');
  const index = JSON.parse(Buffer.from(await read('tiles/index.json')).toString());
  const W = 2560, H = 1792;
  const px = new Uint8Array(W * H * 3), grown = new Uint8Array(W * H * 3);
  const share = (b: Uint8Array, fx: number, fy: number): number => {
    let k = 0, n = 0;
    for (let y = fy - 8; y <= fy + 8; y += 2) for (let x = fx - 14; x <= fx + 14; x += 2) { const i = (y * W + x) * 3, c = [b[i]!, b[i + 1]!, b[i + 2]!], m = Math.max(...c); n++; if (m > 120 && (m - Math.min(...c)) / m < 0.5) k++; }
    return Math.round(100 * k / n);
  };
  for (const u of index.units) {
    const p: PNG = await readLayer(read, u.layers.find((q: { name: string }) => q.name === 'ground'));
    const q: PNG = await readLayer(async (f) => readFileSync(join(REPO_ROOT, 'game/public/painted/valley-v1', f)), u.layers.find((l: { name: string }) => l.name === 'ground'));
    for (let y = 0; y < p.height && u.y + y < H; y++) for (let x = 0; x < p.width && u.x + x < W; x++) for (let c = 0; c < 3; c++) grown[((u.y + y) * W + u.x + x) * 3 + c] = q.data[(y * p.width + x) * 4 + c]!;
    for (let y = 0; y < p.height && u.y + y < H; y++) for (let x = 0; x < p.width && u.x + x < W; x++) for (let c = 0; c < 3; c++) px[((u.y + y) * W + u.x + x) * 3 + c] = p.data[(y * p.width + x) * 4 + c]!;
  }
  const mean = (fx: number, fy: number): [number, number, number] => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = fy - 8; y <= fy + 8; y += 2) for (let x = fx - 14; x <= fx + 14; x += 2) { const i = (y * W + x) * 3; r += px[i]!; g += px[i + 1]!; b += px[i + 2]!; n++; }
    return [r / n, g / n, b / n];
  };
  const trees: [string, number, number][] = [['oak', 3, 20], ['oak', 1, 13], ['oak', 2, 8], ['oak', 14, 10], ['oak', 27, 6], ['oak', 20, 7], ['oak', 29, 6], ['oak', 18, 7], ['oak', 29, 4], ['oak', 11, 19], ['oak', 20, 22],
    ['oak', 15, 23], ['oak', 19, 18], ['oak', 21, 24], ['oak', 28, 20], ['dead', 34.5, 2], ['dead', 13, 6], ['dead', 25, 6], ['dead', 12, 5], ['dead', 22, 15], ['dead', 1, 21], ['dead', 18, 8]];
  for (let x = 17; x < 20; x++) for (let y = 12; y < 16; y++) trees.push(['camp', x, y]);
  const sat = (m: number[]) => (Math.max(...m) - Math.min(...m)) / Math.max(...m);
  for (const [k, tx, ty] of trees) {
    const fx = Math.round((tx + 0.5) * 64 - 64), line = (ty + 1) * 64 - 64;
    const four = (b: Uint8Array) => { const o = new Uint8Array(W * H * 4); for (let k = 0; k < W * H; k++) { o[k * 4] = b[k * 3]!; o[k * 4 + 1] = b[k * 3 + 1]!; o[k * 4 + 2] = b[k * 3 + 2]!; } return o; };
    base4 ??= four(px); grown4 ??= four(grown);
    console.log(`TREE ${k} ${tx},${ty} share ${pavingShare(base4, W, H, fx, line - 4)?.toFixed(2)} with growth ${pavingShare(grown4, W, H, fx, line - 4)?.toFixed(2)}`);
  }
  const map = readFileSync(join(REPO_ROOT, 'game/src/tree-seat-core.ts'), 'utf8').length;
  console.log('core', map);
}, 120000);
