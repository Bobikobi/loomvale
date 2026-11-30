/**
 * The grade's scorer (public #1066, part 3a): how far a picture of the valley is from the look the owner picked for its hour.
 *
 * Both pictures are reduced to a 64 x 36 grid of block-mean sRGB (a 30 px block of a 1920 x 1080 frame, so the reduction is a hard blur), and the score
 * is the mean CIE76 distance between the two grids' Lab values. It is `grade-fit.ts`'s own measure (blurred Lab distance to the target) taken on the
 * grid, so a standard's examples can live in the repo as numbers: CI has no pictures. A target mock-up never enters git as a picture; a 64 x 36 grid of it
 * (a thirtieth of the frame's width) is the numbers the scorer reads.
 *
 * Lower is better. A picture passes when its score is at or under the standard's threshold (`tools/standards/grade.json`).
 */
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { deltaE, lab } from '../light/grade-fit';

export const GRID_W = 64;
export const GRID_H = 36;
export const GRADE_SCORER = 'grid64x36-lab-mean';

/** A grid of block-mean sRGB, one byte a channel, row by row. */
export interface Grid { w: number; h: number; rgb: Uint8Array }

export function gridOfPng(file: string): Grid {
  const p = PNG.sync.read(readFileSync(file));
  const rgb = new Uint8Array(GRID_W * GRID_H * 3);
  for (let gy = 0; gy < GRID_H; gy++) {
    const y0 = Math.floor((gy * p.height) / GRID_H), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * p.height) / GRID_H));
    for (let gx = 0; gx < GRID_W; gx++) {
      const x0 = Math.floor((gx * p.width) / GRID_W), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * p.width) / GRID_W));
      const s = [0, 0, 0];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * p.width + x) * 4; s[0]! += p.data[i]!; s[1]! += p.data[i + 1]!; s[2]! += p.data[i + 2]!; }
      const n = (y1 - y0) * (x1 - x0);
      for (let c = 0; c < 3; c++) rgb[(gy * GRID_W + gx) * 3 + c] = Math.round(s[c]! / n);
    }
  }
  return { w: GRID_W, h: GRID_H, rgb };
}

export const gridToBase64 = (g: Grid): string => Buffer.from(g.rgb).toString('base64');

export function gridFromBase64(b64: string): Grid {
  const rgb = new Uint8Array(Buffer.from(b64, 'base64'));
  if (rgb.length !== GRID_W * GRID_H * 3) throw new Error(`a grid holds ${GRID_W * GRID_H * 3} bytes, this one ${rgb.length}`);
  return { w: GRID_W, h: GRID_H, rgb };
}

const labAt = (g: Grid, i: number): [number, number, number] => lab(g.rgb[i * 3]! / 255, g.rgb[i * 3 + 1]! / 255, g.rgb[i * 3 + 2]! / 255);

/** Mean CIE76 distance of two grids, two decimals. Lower is closer to the target. */
export function scoreGrids(result: Grid, target: Grid): number {
  let s = 0;
  const n = result.w * result.h;
  for (let i = 0; i < n; i++) s += deltaE(labAt(result, i), labAt(target, i));
  return Math.round((s / n) * 100) / 100;
}

export const scorePictures = (resultPng: string, targetPng: string): number => scoreGrids(gridOfPng(resultPng), gridOfPng(targetPng));
