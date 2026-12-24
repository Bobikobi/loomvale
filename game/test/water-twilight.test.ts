import { describe, expect, it } from 'vitest';
import { dayLit, dayWeight } from '../src/day-light';
import { applyGrade, gradeAt } from '../src/grade-shader';
import { groundLightOf, waterHold, waterHoldTwilight } from '../src/look';
import type { LightRow, Lit } from '../src/painted';
import { lightRowsOf, litAt } from '../src/painted-table';
import { stillLightOf } from '../src/waterstill';

const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });
const NAMED = [510, 570, 630, 690, 870, 960];
/** the light as the frame has it by day; the sun's direction does not reach the water's colour */
const lit = (r: readonly LightRow[], m: number): Lit => {
  const l = litAt(r, m);
  return dayLit(l, { up: true, sx: 1, sy: 0, length: 1 } as Parameters<typeof dayLit>[1], dayWeight(l.elev));
};
/** the river's middle before any light: read back from the game's own frame of 10:00 */
const RIVER = [0.1312, 0.4118, 0.4005];
const riverAt = (r: readonly LightRow[], m: number): number[] => {
  const { light, hold } = stillLightOf(lit(r, m));
  return applyGrade(RIVER.map((v, i) => v * light[i]! * hold[i]!) as [number, number, number], gradeAt(r, m)).map((v) => v * 255);
};

describe('a light row may name the still water\'s twilight hold', () => {
  it('the named hold stands in for the worked-out one, and the night\'s own hold stays beside it', () => {
    const l = lit(rows, 1380);
    const named = stillLightOf({ ...l, waterTwilight: [0.9, 1.1, 1.2] }).hold;
    waterHold(l.amb).forEach((n, i) => expect(named[i]).toBeCloseTo(n * [0.9, 1.1, 1.2][i]!, 6));
    waterHold(l.amb).forEach((n, i) => expect(stillLightOf(l).hold[i]).toBeCloseTo(n * waterHoldTwilight(l)[i]!, 6));
  });

  it('is a straight line between two rows, a side without one giving its own at its own minute', () => {
    for (const m of NAMED) expect(litAt(rows, m).waterTwilight).toEqual(rows.find((r) => r.minute === m)!.waterTwilight);
    const noon = waterHoldTwilight(lit(rows, 780));
    const after = rows.find((r) => r.minute === 870)!.waterTwilight!;
    litAt(rows, 825).waterTwilight!.forEach((v, i) => expect(v).toBeCloseTo((noon[i]! + after[i]!) / 2, 5));
    for (const m of [0, 360, 1080, 1170, 1380]) expect(litAt(rows, m).waterTwilight).toBeUndefined();
  });

  it('the river keeps its blue while the ground\'s light comes down (the colours of before, 10:00, 15:00 and 16:00)', () => {
    for (const [m, was] of [[600, [7, 110, 115]], [900, [12, 88, 82]], [960, [14, 82, 75]]] as const) riverAt(rows, m).forEach((v, i) => expect(Math.abs(v - was[i]!)).toBeLessThan(5));
    // without the field the same rows draw it green
    const bare = rows.map((r) => ({ ...r, waterTwilight: undefined }));
    expect(riverAt(bare, 600)[2]).toBeLessThan(95);
  });

  it('changes by no more than one level of 255 a game minute, 07:00 to 18:00', () => {
    let p = riverAt(rows, 420);
    for (let m = 421; m <= 1080; m++) {
      const c = riverAt(rows, m);
      c.forEach((v, i) => expect(Math.abs(v - p[i]!)).toBeLessThanOrEqual(1));
      p = c;
    }
  });
});

describe('the light ground does not burn by day', () => {
  /** the ground before any light, read back from the game's frames of 10:00: the paving's lightest tenth and the open sand */
  const seen = (own: readonly number[], m: number): number[] =>
    applyGrade(own.map((v, i) => Math.min(1, v * groundLightOf(lit(rows, m)).flat[i]!)) as [number, number, number], gradeAt(rows, m)).map((v) => v * 255);

  it('the paving\'s lightest stones stay under white in every channel, 08:30 to 16:00 (they stood at 255 before)', () => {
    // The bar keeps a stone from going plain white (255). It was 251 for the first fit; the refit that brought the grade inside the table's bounds and the red out of the thin mist went to 254.0 at
    // 09:29, so the light of 09:30 and 10:30 came down by 1%, to 252.5. The look lead allowed 253 on 24.12.2026 and closed it there: past it the light comes down, not the bar up.
    let most = { v: 0, at: 0 };
    for (let m = 510; m <= 960; m++) {
      const v = Math.max(...seen([0.768, 0.611, 0.46], m));
      if (v > most.v) most = { v, at: m };
    }
    expect(most.v, `the most, at minute ${most.at}`).toBeLessThan(253);
  });

  it('the open sand keeps a step between its red and its green, so it reads as sand and not as white or yellow', () => {
    for (let m = 510; m <= 960; m += 10) {
      const [r, g, b] = seen([0.845, 0.738, 0.435], m);
      expect(g).toBeLessThan(236);
      expect(r! - g!).toBeGreaterThan(5);
      expect(b).toBeLessThan(g! * 0.6);
    }
  });
});
