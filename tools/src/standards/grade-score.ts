/**
 * The grade's scorer (public #1066, part 3a): how far a picture of the valley is from the look the owner picked for its hour.
 *
 * Both pictures are reduced to a 64 x 36 grid of block-mean sRGB (a 30 px block of a 1920 x 1080 frame, so the reduction is a hard blur), and the score
 * is the mean CIE76 distance between the two grids' Lab values. It is `grade-fit.ts`'s own measure (blurred Lab distance to the target) taken on the
 * grid. The target and its grid stay local. The ledger records the scalar score and fitted recipe for recompute in CI.
 *
 * The blurred distance cannot see a washed-out or soft frame (the 29.11 day and sunset passed it at 10.64 and 12.52 while the owner called them
 * "needs work"), so the score adds seven terms measured on the full-resolution frame against its target (`tools/grade-fit/look_numbers.py`, which
 * stores them on the ledger row as numbers only). Each term is a ratio frame / target; it costs nothing inside the grade lane's own bar (within
 * 10% of the target, `TERM_BAND`) and one point for each percentage point outside it. A row with no term numbers is scored on the distance alone.
 *
 * Lower is better. A picture passes when its score is at or under the standard's threshold (`tools/standards/grade.json`).
 */
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { deltaE, lab } from '../light/grade-fit';

export const GRID_W = 64;
export const GRID_H = 36;
export const GRADE_SCORER = 'grid64x36-lab-mean+look-terms';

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

/* ---- the look terms: full-resolution numbers against the target, stored on the ledger row ---- */

/** The grade lane's own bar: a term is inside when its ratio to the target is within this much of 1. Not fitted to any verdict. */
export const TERM_BAND = 0.1;

/** Ledger `numbers` keys of the terms; the target's value of each sits beside it as `target_<key>`. Measured by `look_numbers.py --ledger`. */
export const TERMS = ['chroma_mean', 'chroma_p90', 'l_spread', 'clarity9', 'hue_entropy', 'local33', 'local101'] as const;

export interface TermRead { term: (typeof TERMS)[number]; ratio: number; excess: number }

/** The ratio of each term and how far it sits outside the band (0 inside); null when the row carries no term numbers. A half-stored set is an error. */
export function readTerms(numbers: Readonly<Record<string, number>> | undefined): TermRead[] | null {
  if (numbers === undefined) return null;
  const keys = TERMS.flatMap((t) => [t, `target_${t}`]);
  const have = keys.filter((k) => numbers[k] !== undefined);
  if (have.length === 0) return null;
  if (have.length !== keys.length) throw new Error(`grade look terms are stored whole or not at all; missing ${keys.filter((k) => numbers[k] === undefined).join(', ')}`);
  return TERMS.map((term) => {
    const target = numbers[`target_${term}`] as number;
    if (!(target > 0)) throw new Error(`grade look term target_${term} must be above 0, got ${target}`);
    const ratio = (numbers[term] as number) / target;
    return { term, ratio: Math.round(ratio * 1000) / 1000, excess: Math.max(0, Math.abs(ratio - 1) - TERM_BAND) };
  });
}

/** Points the terms add to the distance: percentage points outside the band, summed over the terms. */
export const termPenalty = (reads: readonly TermRead[] | null): number => (reads === null ? 0 : Math.round(reads.reduce((a, r) => a + r.excess, 0) * 10000) / 100);

/** The grade score: the blurred distance plus the terms' penalty, two decimals. Lower is better. */
export const gradeScore = (distance: number, numbers: Readonly<Record<string, number>> | undefined): number => Math.round((distance + termPenalty(readTerms(numbers))) * 100) / 100;
