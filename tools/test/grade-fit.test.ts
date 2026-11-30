import { describe, expect, test } from 'vitest';

import { applyGrade, type GradeRow } from '../../game/src/grade-shader.js';
import { blur, deltaE, fit, lab, resize, rowOf } from '../src/light/grade-fit.js';

/**
 * The grade's fit (valley step F3, stage b): a known row is applied to a spread of colours and the fit must give the same colours back. The numbers it finds need not be the known ones (a matrix, a gamma and a
 * saturation overlap); the pictures it makes must be.
 */
const KNOWN: GradeRow = { k: 1, mat: [1.06, 0.02, -0.02, 0, 1.0, 0.01, -0.03, 0, 0.9], gamma: 1.2, contrast: 0.2, sat: 0.9, shadow: [-0.01, 0, 0.03], light: [0.03, 0.015, -0.02], pool: 0 };

/** a fixed spread of colours (no random numbers: the same run every time) */
const spread = (n: number): [number, number, number][] => {
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) out.push([((i * 0.6180339887) % 1), ((i * 0.7548776662) % 1), ((i * 0.5698402909) % 1)]);
  return out;
};

describe('the grade fit', () => {
  test('a known grade is given back as the same colours (mean Lab distance under 2)', () => {
    const pairs = spread(300).map((from) => ({ from, to: applyGrade(from, KNOWN) }));
    const { p, mse } = fit(pairs, 600);
    expect(mse).toBeLessThan(2e-4);
    const row = rowOf(p);
    let d = 0;
    for (const q of pairs) d += deltaE(lab(...applyGrade(q.from, row)), lab(...q.to));
    expect(d / pairs.length).toBeLessThan(2);
  });
  test('the numbers stay inside the fit\'s limits and a picture already equal fits to the identity', () => {
    const pairs = spread(200).map((from) => ({ from, to: from }));
    const { p } = fit(pairs, 200);
    p.slice(0, 9).forEach((v, i) => expect(v).toBeCloseTo(i % 4 === 0 ? 1 : 0, 1));
    expect(p[9]).toBeCloseTo(1, 1);
  });
  test('a fit given bounds stays inside them: a flat target does not take the contrast below its floor or the matrix past its off-diagonal limit', () => {
    // a target squeezed toward grey: a free fit lowers the contrast and spreads the matrix; the bounds hold both
    const pairs = spread(300).map((from) => ({ from, to: from.map((v) => 0.4 + (v - 0.4) * 0.3) as [number, number, number] }));
    const { p } = fit(pairs, 300, 2e-4, { contrast: [0.1, 0.6], sat: [0.9, 1.2], offdiag: 0.25 });
    expect(p[10]!).toBeGreaterThanOrEqual(0.1 - 1e-9);
    expect(p[11]!).toBeGreaterThanOrEqual(0.9 - 1e-9);
    expect(p[11]!).toBeLessThanOrEqual(1.2 + 1e-9);
    for (const i of [1, 2, 3, 5, 6, 7]) expect(Math.abs(p[i]!)).toBeLessThanOrEqual(0.25 + 1e-9);
  });
  test('resize and blur keep a flat picture flat and keep its size', () => {
    const flat = { width: 8, height: 4, data: new Float32Array(8 * 4 * 3).fill(0.4) };
    const big = resize(flat, 16, 8);
    expect([big.width, big.height]).toEqual([16, 8]);
    const soft = blur(big, 3);
    for (const v of soft.data) expect(v).toBeCloseTo(0.4, 5);
  });
});
