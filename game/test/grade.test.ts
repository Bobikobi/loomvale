import { describe, expect, test } from 'vitest';

import lightTables from '../src/painted-light.json';
import { GRADE_FS, IDENTITY_GRADE, applyGrade, gradeAt, gradeBetween, gradeOf, isIdentity, type GradeRow } from '../src/grade-shader.js';

/**
 * The grade (valley step F3): the identity changes no colour, a row with no `grade` fades the pass out without sliding its colour, the table's grade is one line through the day, and the shader's text names
 * the uniforms the filter sets.
 */
const SAMPLE: [number, number, number][] = [[0, 0, 0], [1, 1, 1], [0.5, 0.5, 0.5], [0.2, 0.6, 0.3], [0.9, 0.4, 0.1], [0.05, 0.1, 0.8]];
const WARM: GradeRow = { k: 1, mat: [1.05, 0, 0, 0, 1, 0, 0, 0, 0.92], gamma: 1.15, contrast: 0.3, sat: 1.1, shadow: [-0.02, 0, 0.03], light: [0.03, 0.01, -0.02], pool: 0.1 };

describe('the identity and the strength', () => {
  test('k 0 returns every colour unchanged, whatever the other numbers say', () => {
    for (const c of SAMPLE) expect(applyGrade(c, { ...WARM, k: 0 }, 1)).toEqual(c);
    expect(isIdentity(IDENTITY_GRADE)).toBe(true);
    expect(isIdentity({ ...WARM, k: 0 })).toBe(true);
    expect(isIdentity(WARM)).toBe(false);
  });
  test('the neutral numbers at k 1 change nothing either (to float rounding)', () => {
    for (const c of SAMPLE) {
      const out = applyGrade(c, { ...IDENTITY_GRADE, k: 1 });
      out.forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 9));
    }
  });
  test('k is a straight mix of the engine colour and the graded one', () => {
    for (const c of SAMPLE) {
      const full = applyGrade(c, WARM);
      const half = applyGrade(c, { ...WARM, k: 0.5 });
      half.forEach((v, i) => expect(v).toBeCloseTo((c[i]! + full[i]!) / 2, 9));
    }
  });
  test('a grade that lifts the middle keeps black and white where they are', () => {
    const g: GradeRow = { ...IDENTITY_GRADE, k: 1, gamma: 1.4, contrast: 0.4 };
    expect(applyGrade([0, 0, 0], g)).toEqual([0, 0, 0]);
    expect(applyGrade([1, 1, 1], g)).toEqual([1, 1, 1]);
    expect(applyGrade([0.4, 0.4, 0.4], g)[0]!).toBeGreaterThan(0.4);
  });
  test('the pool brightens near the figure and nowhere else', () => {
    const g: GradeRow = { ...IDENTITY_GRADE, k: 1, pool: 0.2 };
    expect(applyGrade([0.5, 0.5, 0.5], g, 0)[0]!).toBeCloseTo(0.5, 9);
    expect(applyGrade([0.5, 0.5, 0.5], g, 1)[0]!).toBeCloseTo(0.6, 9);
    // the falloff is the shader's smoothstep: a quarter of the way in gives 0.156 of the lift
    expect(applyGrade([0.5, 0.5, 0.5], g, 0.25)[0]!).toBeCloseTo(0.5 * (1 + 0.2 * 0.15625), 9);
  });
});

describe('between two rows', () => {
  test('a graded row beside an ungraded one fades k and keeps the colour numbers', () => {
    const half = gradeBetween(WARM, undefined, 0.5);
    expect(half.k).toBeCloseTo(0.5, 9);
    expect(half.mat).toEqual(WARM.mat);
    expect(half.gamma).toBe(WARM.gamma);
    const into = gradeBetween(undefined, WARM, 0.25);
    expect(into.k).toBeCloseTo(0.25, 9);
    expect(into.sat).toBe(WARM.sat);
    expect(gradeBetween(undefined, undefined, 0.5)).toBe(IDENTITY_GRADE);
  });
  test('two graded rows are a straight line in every number', () => {
    const b: GradeRow = { ...WARM, k: 0.5, gamma: 1.35, sat: 0.9, pool: 0 };
    const m = gradeBetween(WARM, b, 0.5);
    expect(m.k).toBeCloseTo(0.75, 9);
    expect(m.gamma).toBeCloseTo(1.25, 9);
    expect(m.sat).toBeCloseTo(1.0, 9);
    expect(m.pool).toBeCloseTo(0.05, 9);
  });
  test('a row names only the fields it changes', () => {
    const g = gradeOf({ grade: { k: 0.6, gamma: 1.1 } })!;
    expect(g.mat).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(g.shadow).toEqual([0, 0, 0]);
    expect(g.sat).toBe(1);
    expect(gradeOf({})).toBeUndefined();
  });
  test('the clock goes round: the last row to the first over midnight', () => {
    const rows = [{ minute: 600, grade: { k: 1, gamma: 1.2 } }, { minute: 1200, grade: undefined }];
    expect(gradeAt(rows, 600).k).toBe(1);
    expect(gradeAt(rows, 900).k).toBeCloseTo(0.5, 9);
    expect(gradeAt(rows, 1200).k).toBe(0);
    // over midnight the line runs from the last row (1200, ungraded) to the first (600, graded): 340 of its 840 minutes at 100
    expect(gradeAt(rows, 100).k).toBeCloseTo(340 / 840, 9);
    expect(gradeAt(rows, 1439).k).toBeCloseTo(239 / 840, 9);
    expect(gradeAt([], 100)).toBe(IDENTITY_GRADE);
  });
});

describe('the table', () => {
  const worlds = lightTables.worlds as unknown as Record<string, { rows: { minute: number; grade?: Partial<GradeRow> }[] }>;
  for (const w of Object.keys(worlds)) {
    test(`world ${w}: the grade is the engine's own at night, finite and inside its bounds at every minute, and moves slowly`, () => {
      const rows = worlds[w]!.rows;
      let last = gradeAt(rows, 0);
      for (let m = 0; m < 1440; m++) {
        const g = gradeAt(rows, m);
        for (const v of [g.k, g.gamma, g.contrast, g.sat, g.pool, ...g.mat, ...g.shadow, ...g.light]) expect(Number.isFinite(v), `${w} at ${m}`).toBe(true);
        expect(g.k, `${w} k at ${m}`).toBeGreaterThanOrEqual(0);
        expect(g.k, `${w} k at ${m}`).toBeLessThanOrEqual(1);
        expect(g.gamma, `${w} gamma at ${m}`).toBeGreaterThan(0.5);
        // 2.5: the evening rows are lifted by hand to gamma 2.1 (DECISIONS 2026-11-30), past the fit's own 1.8 limit
        expect(g.gamma, `${w} gamma at ${m}`).toBeLessThan(2.5);
        expect(g.sat, `${w} sat at ${m}`).toBeGreaterThanOrEqual(0.5);
        expect(g.sat, `${w} sat at ${m}`).toBeLessThanOrEqual(1.5);
        expect(g.pool, `${w} pool at ${m}`).toBeLessThanOrEqual(0.3);
        expect(Math.abs(g.k - last.k), `${w} k jump at ${m}`).toBeLessThan(0.04);
        last = g;
      }
      for (const r of rows.filter((q) => q.minute < 240 || q.minute >= 1380)) expect(gradeOf(r)?.k ?? 0, `${w} night row ${r.minute}`).toBe(0);
    });
  }
});

describe('the shader text', () => {
  test('reads the uniforms the filter sets', () => {
    for (const u of ['uMainSampler', 'uMat', 'uCurve', 'uShadow', 'uLight', 'uFig']) expect(GRADE_FS).toContain(u);
  });
});
