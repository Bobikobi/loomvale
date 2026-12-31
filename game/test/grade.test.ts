import { describe, expect, test } from 'vitest';

import lightTables from '../src/painted-light.json';
import { lightRowsOf, YEAR_EVENINGS, yearEveningRowsOf, type GradedRow } from '../src/painted-table';
import { GRADE_FS, IDENTITY_GRADE, SECOND_CENTRES_DEG, applyGrade, figureRect, gradeAt, gradeTop, gradeTopOf, gradeBetween, gradeOf, isIdentity, secondary, waterBand, waterWeight, type GradeRow } from '../src/grade-shader.js';

/**
 * The grade (valley step F3): the identity changes no colour, a row with no `grade` fades the pass out without sliding its colour, the table's grade is one line through the day, and the shader's text names
 * the uniforms the filter sets.
 */
const SAMPLE: [number, number, number][] = [[0, 0, 0], [1, 1, 1], [0.5, 0.5, 0.5], [0.2, 0.6, 0.3], [0.9, 0.4, 0.1], [0.05, 0.1, 0.8]];
const WARM: GradeRow = { k: 1, own: 1, mat: [1.05, 0, 0, 0, 1, 0, 0, 0, 0.92], gamma: 1.15, contrast: 0.3, sat: 1.1, shadow: [-0.02, 0, 0.03], light: [0.03, 0.01, -0.02], pool: 0.1, hue: [0, 0, 0], chroma: [1, 1, 1], water: [0, 0, 1, 200, 0] };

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
        for (const v of [g.k, g.gamma, g.contrast, g.sat, g.pool, ...g.mat, ...g.shadow, ...g.light, ...g.hue, ...g.chroma, ...g.water]) expect(Number.isFinite(v), `${w} at ${m}`).toBe(true);
        expect(g.k, `${w} k at ${m}`).toBeGreaterThanOrEqual(0);
        expect(g.k, `${w} k at ${m}`).toBeLessThanOrEqual(1);
        expect(g.gamma, `${w} gamma at ${m}`).toBeGreaterThan(0.5);
        expect(g.gamma, `${w} gamma at ${m}`).toBeLessThan(2);
        expect(g.sat, `${w} sat at ${m}`).toBeGreaterThanOrEqual(0.5);
        expect(g.sat, `${w} sat at ${m}`).toBeLessThanOrEqual(1.5);
        expect(g.pool, `${w} pool at ${m}`).toBeLessThanOrEqual(0.3);
        for (const h of g.hue) expect(Math.abs(h), `${w} hue shift at ${m}`).toBeLessThanOrEqual(15);
        for (const c of g.chroma) {
          expect(c, `${w} band gain at ${m}`).toBeGreaterThanOrEqual(0.5);
          expect(c, `${w} band gain at ${m}`).toBeLessThanOrEqual(1.8);
        }
        expect(Math.abs(g.k - last.k), `${w} k jump at ${m}`).toBeLessThan(0.04);
        last = g;
      }
      for (const r of rows.filter((q) => q.minute < 240 || q.minute >= 1380)) expect(gradeOf(r)?.k ?? 0, `${w} night row ${r.minute}`).toBe(0);
    });
  }
});

/** The opponent plane of the secondary: a = (r - luma) / .587, b = (luma - b) / .587; the hue is its angle, the chroma its length. */
const opp = (c: readonly number[]): { l: number; h: number; ch: number } => {
  const l = 0.299 * c[0]! + 0.587 * c[1]! + 0.114 * c[2]!;
  const a = (c[0]! - l) / 0.587;
  const b = (l - c[2]!) / 0.587;
  return { l, h: (Math.atan2(b, a) * 180) / Math.PI, ch: Math.hypot(a, b) };
};
/** A colour whose opponent angle is `deg` and chroma `ch` at luma `l` (the inverse of opp). */
const fromOpp = (l: number, deg: number, ch: number): [number, number, number] => {
  const a = ch * Math.cos((deg * Math.PI) / 180);
  const b = ch * Math.sin((deg * Math.PI) / 180);
  const r = l + 0.587 * a;
  const bl = l - 0.587 * b;
  return [r, (l - 0.299 * r - 0.114 * bl) / 0.587, bl];
};

describe('the hue-band secondary (round 2)', () => {
  const ID = { ...IDENTITY_GRADE, k: 1 };
  const SEC: GradeRow = { ...ID, hue: [6, -3, 9], chroma: [1.4, 0.9, 0.95] };
  test('no shift and gain 1 change nothing; a grey is never moved by any band', () => {
    for (const c of SAMPLE) applyGrade(c, { ...ID, hue: [0, 0, 0], chroma: [1, 1, 1] }).forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 9));
    for (const v of [0.1, 0.4, 0.8]) applyGrade([v, v, v], SEC).forEach((x) => expect(x).toBeCloseTo(v, 9));
  });
  test('a colour at a band centre takes that band\'s gain and shift, and keeps its luma', () => {
    const c = fromOpp(0.45, SECOND_CENTRES_DEG[0], 0.2);
    const o = opp(applyGrade(c, SEC));
    expect(o.l).toBeCloseTo(0.45, 3);
    expect(o.ch / 0.2).toBeGreaterThan(1.3);
    expect(o.h - SECOND_CENTRES_DEG[0]).toBeGreaterThan(4);
    expect(o.h - SECOND_CENTRES_DEG[0]).toBeLessThan(8);
  });
  test('a colour far from every band (a blue) is left alone', () => {
    const c: [number, number, number] = [0.1, 0.2, 0.8];
    applyGrade(c, SEC).forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 9));
  });
  test('the bands blend smoothly: the output hue and chroma never jump along the hue circle', () => {
    let last = opp(applyGrade(fromOpp(0.45, 0, 0.2), SEC));
    for (let deg = 1; deg <= 120; deg++) {
      const o = opp(applyGrade(fromOpp(0.45, deg, 0.2), SEC));
      expect(Math.abs(o.ch - last.ch), `chroma at ${deg}`).toBeLessThan(0.02);
      expect(Math.abs(o.h - deg - (last.h - (deg - 1))), `hue at ${deg}`).toBeLessThan(2.5);
      last = o;
    }
  });
  test('no hue family is crossed: in every row that has a secondary the hue map keeps its order and moves a hue by at most 15 degrees', () => {
    const rows = (lightTables.worlds as unknown as Record<string, { rows: { minute: number; grade?: Partial<GradeRow> }[] }>).river!.rows;
    // no row carries a secondary since 23.12.2026: the old sunrise's stands here, so the sums of the map stay held for the next row that takes one
    const SUNRISE = { minute: -1, grade: { k: 1, hue: [7.32, -5.05, 9.37], chroma: [1.413, 0.94, 0.941] } as Partial<GradeRow> };
    let seen = 0;
    for (const r of [...rows, SUNRISE]) {
      const g = gradeOf(r);
      if (!g || (g.hue.every((h) => h === 0) && g.chroma.every((c) => c === 1))) continue;
      seen++;
      const sec: GradeRow = { ...IDENTITY_GRADE, k: 1, hue: g.hue, chroma: g.chroma };
      let last = -1e9;
      for (let deg = -60; deg <= 160; deg += 0.5) {
        const o = opp(applyGrade(fromOpp(0.45, deg, 0.2), sec));
        const out = o.h < deg - 180 ? o.h + 360 : o.h;
        expect(Math.abs(out - deg), `row ${r.minute} at ${deg}`).toBeLessThanOrEqual(15);
        expect(out, `row ${r.minute} order at ${deg}`).toBeGreaterThanOrEqual(last - 0.05);
        last = out;
      }
    }
    expect(seen, 'the old sunrise at least was read').toBeGreaterThanOrEqual(1);
  });
  test('the rows carry the secondary and a row without one is the identity', () => {
    expect(gradeOf({ grade: { k: 1 } })!.hue).toEqual([0, 0, 0]);
    expect(gradeOf({ grade: { k: 1 } })!.chroma).toEqual([1, 1, 1]);
    const m = gradeBetween({ ...ID, hue: [4, 0, 8], chroma: [1.2, 1, 1] }, { ...ID, hue: [0, 0, 0], chroma: [1, 1, 1] }, 0.5);
    expect(m.hue).toEqual([2, 0, 4]);
    expect(m.chroma[0]).toBeCloseTo(1.1, 9);
  });
});

describe('the sunset rows are one soft light', () => {
  const rows = (lightTables.worlds as unknown as Record<string, { rows: { minute: number; grade?: Partial<GradeRow> }[] }>).river!.rows;
  const at = (minute: number): GradeRow => gradeAt(rows, minute);
  const SUNSET = [1050, 1110, 1170];
  const sum = (g: GradeRow, row: number): number => g.mat[row * 3]! + g.mat[row * 3 + 1]! + g.mat[row * 3 + 2]!;
  test('the matrix stays near the diagonal, the curve lifts the middle, and no band is needed', () => {
    for (const m of SUNSET) {
      const g = at(m);
      expect(sum(g, 1), `green row at ${m}`).toBeLessThanOrEqual(1.031);
      expect(sum(g, 0), `red row at ${m}`).toBeLessThanOrEqual(1.201);
      expect(sum(g, 2), `blue row at ${m}`).toBeLessThanOrEqual(1.101);
      for (const v of g.mat) expect(v, `a negative term at ${m}`).toBeGreaterThanOrEqual(0);
      expect(g.gamma, `gamma at ${m}`).toBeGreaterThanOrEqual(1.1);
      expect(g.gamma, `gamma at ${m}`).toBeLessThanOrEqual(1.25);
      expect(g.contrast, `S-curve at ${m}`).toBeLessThanOrEqual(0.3);
      expect(g.hue, `hue at ${m}`).toEqual([0, 0, 0]);
      expect(g.chroma, `chroma at ${m}`).toEqual([1, 1, 1]);
      expect(g.water[0], `band at ${m}`).toBe(0);
    }
  });
  test('a lit pane, the sand and the path keep red over green, a teal keeps blue over green, and the shade does not fall to black', () => {
    const warm = [[237, 168, 58], [248, 222, 98], [195, 120, 70], [160, 85, 45]].map((c) => c.map((v) => v / 255) as [number, number, number]);
    for (const m of SUNSET) {
      for (const c of warm) {
        const o = applyGrade(c, at(m));
        expect(o[0], `${c} at ${m}`).toBeGreaterThan(o[1]);
      }
      const w = applyGrade([15 / 255, 95 / 255, 105 / 255], at(m));
      expect(w[2], `teal at ${m}`).toBeGreaterThan(w[1]);
      const s = applyGrade([35 / 255, 35 / 255, 20 / 255], at(m));
      expect(Math.max(...s), `shade at ${m}`).toBeGreaterThan(35 / 255);
    }
  });
  test('at 17:30 the open grass still reads green and is no stronger a colour than an hour later, and the paving stays warm', () => {
    const sat = (o: readonly number[]): number => { const mx = Math.max(...o), mn = Math.min(...o); return (mx - mn) / (mx + mn); };
    // the meadow's grass in two places as the engine draws it at 17:30, grade off
    for (const c of [[126, 121, 21], [124, 109, 13]].map((c) => c.map((v) => v / 255) as [number, number, number])) {
      const o = applyGrade(c, at(1050));
      expect(o[1], `green over red, ${c}`).toBeGreaterThanOrEqual(o[0] - 1 / 255);
      expect(sat(o), `strength, ${c}`).toBeLessThanOrEqual(0.8);
    }
    const stone = applyGrade([189 / 255, 122 / 255, 85 / 255], at(1050));
    expect(stone[0]).toBeGreaterThan(stone[1] + 0.15);
  });
  test('from 17:00 on the afternoon is as it was: the held row lies on the line the table drew before 24.12.2026', () => {
    // the 16:00 row until 24.12.2026
    const before: GradeRow = { ...IDENTITY_GRADE, k: 1, mat: [1.306, -0.32067, -0.09767, 0.24133, 1.14233, -0.45267, 0.26833, -0.189, 0.69533], gamma: 0.98033, contrast: 0.43667, sat: 1.04667, shadow: [0.035, 0.069, 0.08067], light: [-0.01, 0.003, 0.076], pool: 0.05, water: [0.66667, 0, 0.75, 203, 0.5] };
    for (const m of [1020, 1030, 1040, 1050]) {
      const was = gradeBetween(before, at(1050), (m - 960) / 90);
      for (const c of SAMPLE) applyGrade(c, at(m)).forEach((v, i) => expect(Math.abs(v - applyGrade(c, was)[i]!), `${c} at ${m}`).toBeLessThan(1 / 255));
    }
  });
});

describe('by day the figure keeps her own colour through the grade', () => {
  const worlds = lightTables.worlds as unknown as Record<string, { rows: { minute: number; grade?: Partial<GradeRow> }[] }>;
  // the warm skin of the base body B as the engine draws it (the sheet's ramp (237,168,58) and (184,102,31), lit: stills of the town door, grade off)
  const SKIN: [number, number, number][] = [[252, 174, 59], [196, 106, 32], [217, 131, 65], [172, 90, 49]].map((c) => c.map((v) => v / 255) as [number, number, number]);
  const STONE: [number, number, number] = [214 / 255, 159 / 255, 96 / 255];
  const GRASS: [number, number, number] = [0.35, 0.55, 0.2];
  for (const [w, minute] of Object.entries(worlds).flatMap(([id]) => [780, 960].map((m) => [id, m] as const))) {
    const g = gradeAt(worlds[w]!.rows, minute);
    if (g.k <= 0) continue;
    test(`world ${w} at ${minute}: on her body the skin comes out within 6 of 255 per channel of the engine's own, and stone and grass still take the grade`, () => {
      for (const c of SKIN) applyGrade(c, g, 1, 1).forEach((v, i) => expect(Math.abs(v - c[i]!) * 255, `skin ${c} channel ${i}`).toBeLessThanOrEqual(6));
      for (const c of [STONE, GRASS]) expect(applyGrade(c, g, 1, 1), 'a colour that is not skin is graded on her body too').toEqual(applyGrade(c, g, 1, 0));
    });
  }
  test('off her body nothing is kept', () => {
    const g = gradeAt(worlds.river!.rows, 780);
    for (const c of SKIN) expect(applyGrade(c, g, 0, 0)).toEqual(applyGrade(c, g));
  });
  // the camera of the 19:30 square: 160 x 90 world units on 1920 x 1080, her ground point in the middle; the front idle sheet's frame of 128 at the size she is drawn at (1.563 screen px a row)
  const CAM = [12, 0, 0, 12, 0, 0];
  const SCALE = 1.563 / 12;
  const spr = { x: 80, y: 45, scaleX: SCALE, scaleY: SCALE, flipX: false, displayOriginX: 64, displayOriginY: 92.54 };
  const part = { x: 0, y: 0, width: 128, height: 128, u0: 0.25, v0: 1, u1: 0.5, v1: 0.5 };
  const sheetAt = (box: number[], cut: number[], px: number, py: number): [number, number] => [cut[0]! + (px / 1920 - box[0]!) * box[2]! * cut[2]!, cut[1]! + (py / 1080 - box[1]!) * box[3]! * cut[3]!];
  test('her frame lies on the screen where it is drawn: rows 22 to 118 of the sheet at 430 to 580, legs and all', () => {
    const box = [0, 0, 0, 0];
    const cut = [0, 0, 0, 0];
    figureRect(box, cut, CAM, 1920, 1080, spr, part, 128);
    const y = (row: number): number => (box[1]! + row / 128 / box[3]!) * 1080;
    expect(y(22)).toBeCloseTo(429.7, 0);
    expect(y(118)).toBeCloseTo(579.8, 0);
    // the sheet's middle column and its top row
    expect(sheetAt(box, cut, 960, 540 - 92.54 * 1.563)[0]).toBeCloseTo(0.375, 6);
    expect(sheetAt(box, cut, 960, 540 - 92.54 * 1.563)[1]).toBeCloseTo(1, 6);
  });
  test('flipped, a point right of her middle reads the sheet as far left of it; a trimmed frame and a moved camera keep their place', () => {
    const [box, cut, back, backCut] = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    figureRect(box, cut, CAM, 1920, 1080, spr, part, 128);
    figureRect(back, backCut, CAM, 1920, 1080, { ...spr, flipX: true }, part, 128);
    expect(sheetAt(back, backCut, 990, 500)[0]).toBeCloseTo(sheetAt(box, cut, 930, 500)[0], 6);
    expect(sheetAt(back, backCut, 990, 500)[1]).toBeCloseTo(sheetAt(box, cut, 930, 500)[1], 6);
    // the same sheet cut to columns 32 to 96: the same point of the screen reads the same point of the sheet, flipped or not
    const trimmed = { ...part, x: 32, width: 64, u0: 0.3125, u1: 0.4375 };
    for (const flipX of [false, true]) {
      figureRect(back, backCut, CAM, 1920, 1080, { ...spr, flipX }, part, 128);
      figureRect(box, cut, CAM, 1920, 1080, { ...spr, flipX }, trimmed, 128);
      expect(sheetAt(box, cut, 940, 500)[0]).toBeCloseTo(sheetAt(back, backCut, 940, 500)[0], 6);
    }
    figureRect(box, cut, CAM, 1920, 1080, spr, part, 128);
    figureRect(back, backCut, [12, 0, 0, 12, -24, 36], 1920, 1080, spr, part, 128);
    expect((back[0]! - box[0]!) * 1920).toBeCloseTo(-24, 6);
    expect((back[1]! - box[1]!) * 1080).toBeCloseTo(36, 6);
  });
  test('nothing to show leaves an empty rect', () => {
    const box = [1, 1, 1, 1];
    figureRect(box, [0, 0, 0, 0], CAM, 1920, 1080, spr, { ...part, height: 0 }, 128);
    expect(box).toEqual([0, 0, 0, 0]);
  });
  test('the shader reads her frame inside its rect only', () => {
    expect(GRADE_FS).toContain('if (uBox.w > 0.0)');
    expect(GRADE_FS.match(/texture2D\(uBody/g)).toHaveLength(1);
  });
});

describe("in the evening the figure takes the hour's light", () => {
  const valley = { id: 'valley-v1' };
  const sets: Record<string, GradedRow[]> = { calm: lightRowsOf(valley) as GradedRow[], ...Object.fromEntries(YEAR_EVENINGS.map((n) => [n, yearEveningRowsOf(valley, n)])) };
  const SKIN = [[222, 124, 45], [167, 74, 21], [110, 45, 18]].map((c) => c.map((v) => v / 255) as [number, number, number]);
  const STONE: [number, number, number] = [214 / 255, 159 / 255, 96 / 255];
  /** the most any channel moves from the minute before to `m`, of 255, over the pool's two ends */
  const step = (rows: Parameters<typeof gradeAt>[0], c: [number, number, number], m: number): number => {
    let most = 0;
    for (const pool of [0, 1]) {
      const was = applyGrade(c, gradeAt(rows, (m + 1439) % 1440), pool, 1);
      applyGrade(c, gradeAt(rows, m), pool, 1).forEach((v, i) => (most = Math.max(most, Math.abs(v - was[i]!) * 255)));
    }
    return most;
  };
  for (const [name, rows] of Object.entries(sets)) {
    test(`${name}: from 17:30 to 21:30 her skin is graded as the ground is, and from 23:00 to 16:00 it is held back as before`, () => {
      for (const c of SKIN) {
        for (let m = 1050; m <= 1290; m++) expect(applyGrade(c, gradeAt(rows, m), 0, 1), `${c} at ${m}`).toEqual(applyGrade(c, gradeAt(rows, m), 0, 0));
        for (let m = 1380; m <= 1440 + 960; m++) expect(gradeAt(rows, m % 1440).own, `at ${m % 1440}`).toBe(1);
      }
    });
    test(`${name}: no minute of the day moves her skin by a step`, () => {
      for (const c of SKIN) {
        for (let m = 0; m < 1440; m++) {
          // An evening is held whole to 19:30 and the plain row of 20:00 is another picture, so the whole frame turns in that half hour: there she may pass 3, but only with the pale stone
          // beside her, at most 0.4 over it and 4.5 in all. The picked overcast evening measures 4.40 and 0.36 (the old grey one, for which the bar was 4.1 and 0.3, was slower); the look lead
          // allowed it on 24.12.2026 and closed it there: an evening that goes over 4.5 gets a softer turn, not a wider bar.
          const turns = m > 1170 && m <= 1200;
          expect(step(rows, c, m), `${c} at ${m}`).toBeLessThanOrEqual(turns ? Math.max(3, Math.min(4.5, step(rows, STONE, m) + 0.4)) : 3);
        }
      }
    });
  }
  test('a row that does not name it holds her colour back whole, and a fade to an ungraded row keeps the share', () => {
    expect(gradeOf({ grade: { k: 1 } })!.own).toBe(1);
    expect(gradeBetween({ ...WARM, own: 0 }, undefined, 0.5).own).toBe(0);
    expect(gradeBetween({ ...WARM, own: 0 }, { ...WARM, own: 1 }, 0.25).own).toBeCloseTo(0.25, 9);
  });
});

describe('the shader text', () => {
  test('reads the uniforms the filter sets', () => {
    for (const u of ['uMainSampler', 'uMat', 'uCurve', 'uShadow', 'uLight', 'uFig', 'uBody', 'uBox', 'uCut', 'uSecA', 'uSecB']) expect(GRADE_FS).toContain(u);
  });
});

describe('the brightest channel through the grade, with no array made (the night pool\'s knee)', () => {
  test('gradeTop is the largest channel applyGrade gives, at every pool weight, for a fitted row and a made one', () => {
    const rows = (lightTables.worlds as unknown as Record<string, { rows: { minute: number; grade?: Partial<GradeRow> }[] }>).river!.rows;
    const evening = gradeAt(rows, 22 * 60);
    expect(evening.k).toBeGreaterThan(0);
    const turned: GradeRow = { ...WARM, hue: [8, -5, 0], chroma: [1.2, 0.9, 1] };
    for (const g of [evening, WARM, turned]) {
      for (const pool of [0, 0.5, 1]) {
        for (let i = 0; i < 200; i++) {
          const c: [number, number, number] = [((i * 37) % 101) / 100, ((i * 53) % 103) / 102, ((i * 71) % 107) / 106];
          expect(gradeTop(c[0], c[1], c[2], g, pool)).toBeCloseTo(Math.max(...applyGrade(c, g, pool)), 6);
        }
      }
    }
  });

  test('reuses a graded RGB scratch across colours while standalone bands return independent colours', () => {
    const g: GradeRow = { ...WARM, hue: [8, -5, 0], chroma: [1.2, 0.9, 1], water: [1, 14, 0.75, 197, 1] };
    const a = [0.096, 0.278, 0.229] as const;
    const b = [0.8, 0.3, 0.25] as const;
    const top = gradeTopOf(g, 1);
    const first = top(...a);
    const turned = secondary(a, g.hue, g.chroma);
    const water = waterBand(a, turned, g.water);
    const firstTurn = turned.slice();
    const firstWater = water.slice();
    expect(top(...b)).toBeCloseTo(Math.max(...applyGrade(b, g, 1)), 9);
    expect(top(...a)).toBe(first);
    expect(first).toBeCloseTo(Math.max(...applyGrade(a, g, 1)), 9);
    expect(secondary(b, g.hue, g.chroma)).not.toBe(turned);
    expect(waterBand(b, b, g.water)).not.toBe(water);
    expect(turned).toEqual(firstTurn);
    expect(water).toEqual(firstWater);
  });

  test('below(x) is safe: no colour whose brightest channel is under it shows over x, for every evening row and a made one', () => {
    const rows = (lightTables.worlds as unknown as Record<string, { rows: { minute: number; grade?: Partial<GradeRow> }[] }>).river!.rows;
    const turned: GradeRow = { ...WARM, hue: [8, -5, 0], chroma: [1.2, 0.9, 1] };
    for (const g of [...[1200, 1230, 1290, 1320, 1350].map((m) => gradeAt(rows, m)), WARM, turned]) {
      const top = gradeTopOf(g, 1);
      for (const x of [0.5, 0.78, 0.9]) {
        const calm = top.below(x);
        expect(calm).toBeGreaterThanOrEqual(0);
        expect(calm).toBeLessThanOrEqual(1);
        for (let i = 0; i < 400; i++) {
          const c = [((i * 37) % 101) / 100, ((i * 53) % 103) / 102, ((i * 71) % 107) / 106];
          const s = calm / Math.max(1e-6, ...c);
          expect(top(c[0]! * s, c[1]! * s, c[2]! * s)).toBeLessThanOrEqual(x + 1e-9);
        }
      }
    }
    // the 22:00 row lets a fair share of a dim body skip the grade
    expect(gradeTopOf(gradeAt(rows, 22 * 60), 1).below(0.78)).toBeGreaterThan(0.5);
  });
});

describe("the water's band", () => {
  const rows = (lightTables.worlds as unknown as Record<string, { rows: { minute: number; grade?: Partial<GradeRow> }[] }>).river!.rows;
  const at = (minute: number): GradeRow => gradeAt(rows, minute);
  /** the row the band was made on: the river's 19:30 until 23.12.2026, whose strong matrix turned a teal green. The evening rows and the morning rows no longer need a band; the night's still do. */
  const STRONG: GradeRow = { k: 1, own: 1, mat: [1.325, 0.049, 0.391, 0.173, 1.472, -0.084, 0.245, 0.079, 0.866], gamma: 0.712, contrast: 0.781, sat: 0.74, shadow: [0.01, 0.077, 0.116], light: [-0.114, -0.095, -0.146], pool: 0.08, hue: [7.32, -5.05, 9.37], chroma: [1.413, 0.94, 0.941], water: [1, 14, 0.75, 197, 1] };
  const plain = (g: GradeRow): GradeRow => ({ ...g, water: [0, 0, 1, 200, 0] });
  /** the source colours of the engine's own stills at 19:30 with `hold=grade` (the river under the bridge, the lake's deep and its shallows, the foam in the shade and on the sun's side) */
  const WATER: [number, number, number][] = [[0.127, 0.294, 0.254], [0.096, 0.278, 0.229], [0.067, 0.251, 0.268], [0.065, 0.241, 0.238]];
  const FOAM: [number, number, number][] = [[0.41, 0.53, 0.42], [0.4, 0.54, 0.46], [0.59, 0.62, 0.47]];
  test('water in, water out: under a strong row a teal leaves blue-green and no brighter than the grade makes it; without the band the same teal is green', () => {
    for (const c of WATER) {
      const out = applyGrade(c, STRONG);
      const before = applyGrade(c, plain(STRONG));
      expect(before[2] / before[1]).toBeLessThan(0.88);
      expect(out[2] / out[1]).toBeGreaterThan(0.88);
      expect(opp(out).l).toBeCloseTo(opp(before).l, 6);
    }
  });
  test('foam leaves the lime: its red and green within 6%, and its blue a third of the way to the sand, in the shade and on the sun side; with no low sun it is neutral', () => {
    for (const c of FOAM) {
      const out = applyGrade(c, STRONG);
      const before = applyGrade(c, plain(STRONG));
      expect(before[2] / before[1]).toBeLessThan(0.7);
      expect(Math.abs(out[1] / out[0] - 1)).toBeLessThan(0.06);
      expect(out[2] / out[1]).toBeGreaterThan(0.72);
      expect(out[2] / out[1]).toBeLessThan(0.85);
      const g = STRONG;
      const calm = applyGrade(c, { ...g, water: [g.water[0], g.water[1], g.water[2], g.water[3], 0] });
      expect(Math.abs(calm[2] / calm[0] - 1)).toBeLessThan(0.05);
      expect(Math.abs(calm[2] / calm[1] - 1)).toBeLessThan(0.05);
    }
  });
  test('the painted shallows round a stone take the band while the sun is low, and not at night', () => {
    const shallow: [number, number, number] = [0.17, 0.24, 0.19];
    expect(waterWeight(shallow, 197, 1)).toBeGreaterThan(0.9);
    expect(waterWeight(shallow, 212, 0)).toBeLessThan(0.05);
  });
  test('at night a leaf the mist lays its thin blue on takes none of it, the night water takes it whole', () => {
    for (const m of [1230, 1290]) {
      expect(waterWeight([0.112, 0.144, 0.139], at(m).water[3], at(m).water[4]), `leaf at ${m}`).toBeLessThan(0.02);
      expect(waterWeight([0.031, 0.09, 0.122], at(m).water[3], at(m).water[4]), `water at ${m}`).toBeGreaterThan(0.9);
    }
  });
  test('every row whose matrix turns the water green carries the band (a refit that drops it fails here)', () => {
    for (const m of [1200, 1230, 1290]) expect(at(m).water[0], `at ${m}`).toBe(1);
  });
  test('the morning carries no band and needs none: from 05:30 to 08:30 no water is greener than it was painted', () => {
    for (const c of WATER) for (let m = 330; m <= 510; m++) {
      const o = applyGrade(c, at(m));
      expect(o[2] / o[1], `${c} at ${m}`).toBeGreaterThan(c[2]! / c[1]! - 0.02);
    }
  });
  test('between 19:30 and 20:30 the water never goes greener than at the greener end: the band is whole before the night matrix is', () => {
    const blue = (c: readonly [number, number, number], m: number): number => { const o = applyGrade(c, at(m)); return o[2] / o[1]; };
    for (const c of WATER) for (let m = 1171; m < 1230; m++) expect(blue(c, m), `${c} at ${m}`).toBeGreaterThan(Math.min(blue(c, 1170), blue(c, 1230)) - 0.05); // 0.07 to 0.11 under it with no 20:00 row
  });
  test('a grey takes none of it, nor do the sand, the bridge, a leaf, the skin and a blue cloth', () => {
    const others: [number, number, number][] = [[0.1, 0.1, 0.1], [0.4, 0.4, 0.4], [0.8, 0.8, 0.8], [0.83, 0.48, 0.22], [0.63, 0.35, 0.2], [0.127, 0.211, 0.014], [0.8, 0.42, 0.2], [0.2, 0.25, 0.6]];
    for (const [m, g] of [[390, at(390)], [450, at(450)], ['strong', STRONG]] as const) for (const c of others) {
      expect(waterWeight(c, g.water[3], g.water[4]), `${c.join(',')} at ${m}`).toBeLessThan(1e-6);
      applyGrade(c, g).forEach((v, i) => expect(v).toBeCloseTo(applyGrade(c, plain(g))[i]!, 9));
    }
  });
  test('the share fades to a row without the band and keeps its turn, gain and middle; the day and the night carry none', () => {
    const half = gradeBetween(WARM, { ...WARM, water: [1, 14, 0.75, 197, 1] }, 0.5);
    expect(half.water).toEqual([0.5, 14, 0.75, 197, 1]);
    for (const m of [0, 180, 510, 780, 1380]) expect(at(m).water[0] * at(m).k, `at ${m}`).toBe(0);
  });
  test('the knee reads the same brightest channel as the pass, band and all', () => {
    for (const g of [at(450), STRONG, at(1170), at(1200), at(1230)]) for (const c of [...WATER, ...FOAM, ...SAMPLE]) expect(gradeTop(c[0], c[1], c[2], g)).toBeCloseTo(Math.max(...applyGrade(c, g)), 9);
  });
  test('the shader names the band\'s uniforms', () => {
    for (const u of ['uWater', 'uWaterDir']) expect(GRADE_FS).toContain(`uniform vec3 ${u};`);
  });
});
