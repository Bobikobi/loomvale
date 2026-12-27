/** The haze of a dry morning (game/src/morning-haze.ts) and its place in the day's colour pass. */
import { describe, expect, test } from 'vitest';
import { GRADE_FS } from '../src/grade-shader';
import { HAZE, hazed, morningHaze } from '../src/morning-haze';

const at = (h: number, m = 0): number => h * 60 + m;

describe('the morning haze', () => {
  test('is whole at 10:00 on a dry day, and none at noon, in the evening, at night, in rain or in fog', () => {
    expect(morningHaze('clear', at(10))).toBe(HAZE.top);
    for (const m of [at(6, 30), at(12), at(18), at(22), 0]) expect(morningHaze('clear', m)).toBe(0);
    for (const word of ['rain', 'fog'] as const) expect(morningHaze(word, at(10))).toBe(0);
  });

  test('comes and goes with no step a player could see', () => {
    for (let m = 1; m < 1440; m++) expect(Math.abs(morningHaze('clear', m) - morningHaze('clear', m - 1))).toBeLessThan(0.004);
  });

  test('pales the far part toward the sky and leaves the foot of the view and white alone', () => {
    const grass = [0.4, 0.45, 0.2];
    expect(hazed(grass, 0.4, HAZE.top, 0)).toEqual(grass);
    expect(hazed([1, 1, 1], 1, HAZE.top, 1)).toEqual([1, 1, 1]);
    expect(hazed(grass, 0.4, HAZE.top, 1)[2]).toBeCloseTo(0.2 + (0.92 - 0.2) * 0.2, 9);
  });

  test('is one mix behind a branch, after the way out of an hour with no grade, and reads no picture of its own', () => {
    const branch = GRADE_FS.indexOf('if (uHaze > 0.0)');
    expect(branch).toBeGreaterThan(GRADE_FS.indexOf('return;'));
    expect(GRADE_FS.slice(branch, GRADE_FS.indexOf('gl_FragColor', branch))).not.toContain('texture2D');
  });
});
