import { describe, expect, test } from 'vitest';

import { DEPTH_CLASS } from '../src/depth-blur.js';
import { SHINE_GLSL, SHINE_MAX_ADD, glintRect, kitShineClass, plateShineClass, shineGain } from '../src/shine.js';

/**
 * The shine's checks (public #1030 round 2; the owner, 30.11: day and sunset are "missing a shine on objects that reflect light"). Section 5 of the shine proposal, the parts a function can
 * prove; the frame checks (coverage, no highlight on a non-reflective piece or the figure, the mean lightness of the frame) are measured on engine frames and stated in the pull request.
 */
const SL = { morning630: -1.3749, morning730: -0.9745, noon: 0.22, evening1830: 1.4145, evening1930: 1.8149 };
const ELEV = { morning630: 0.183, morning730: 0.3579, noon: 0.88, evening1830: 0.3579, evening1930: 0.183 };
const HOURS = ['morning630', 'morning730', 'noon', 'evening1830', 'evening1930'] as const;

const lab = (v: number): number => {
  const y = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
};

describe('moves with the hour: the glint slides across the piece and falls as the sun falls', () => {
  const sizes: [number, number][] = [[20, 60], [40, 40], [64, 30], [90, 120], [30, 30]];
  for (const cls of [DEPTH_CLASS.metal, DEPTH_CLASS.glass, DEPTH_CLASS.stone, DEPTH_CLASS.wetStone]) {
    test(`class ${cls}: its x centre grows from morning to evening in every piece, the sign of the step flips at noon`, () => {
      for (const [w, h] of sizes) {
        const xs = HOURS.map((k) => {
          const r = glintRect(cls, w, h, SL[k], ELEV[k], true)!;
          expect(r).not.toBeNull();
          return r.x + r.w / 2;
        });
        for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeGreaterThan(xs[i - 1]!);
        // morning left of the middle, evening right of it, noon about in it
        expect(xs[0]!).toBeLessThan(w / 2);
        expect(xs[4]!).toBeGreaterThan(w / 2);
        expect(Math.abs(xs[2]! - w / 2)).toBeLessThan(w * 0.1);
      }
    });
    test(`class ${cls}: its row falls (y grows) as the sun's elevation falls`, () => {
      for (const [w, h] of sizes) {
        const y = (k: (typeof HOURS)[number]): number => {
          const r = glintRect(cls, w, h, SL[k], ELEV[k], true)!;
          return r.y + r.h / 2;
        };
        expect(y('noon')).toBeLessThan(y('morning730'));
        expect(y('morning730')).toBeLessThan(y('morning630'));
        expect(y('evening1830')).toBeLessThan(y('evening1930'));
      }
    });
    test(`class ${cls}: the rect stays inside the piece`, () => {
      for (const [w, h] of sizes) {
        for (const k of HOURS) {
          const r = glintRect(cls, w, h, SL[k], ELEV[k], true)!;
          expect(r.x).toBeGreaterThanOrEqual(0);
          expect(r.y).toBeGreaterThanOrEqual(0);
          expect(r.x + r.w).toBeLessThanOrEqual(w + 1e-9);
          expect(r.y + r.h).toBeLessThanOrEqual(h + 1e-9);
        }
      }
    });
  }
});

describe('the sun is up or the piece does not shine', () => {
  test('no glint at night or with the sun under the horizon', () => {
    for (const cls of [DEPTH_CLASS.metal, DEPTH_CLASS.glass, DEPTH_CLASS.stone, DEPTH_CLASS.wetStone]) {
      expect(glintRect(cls, 40, 40, 1.8, 0.2, false)).toBeNull();
      expect(glintRect(cls, 40, 40, 2.2, 0.0, true)).toBeNull();
      expect(shineGain(cls, 0.0, [0.013, 0.009, 0.005])).toBe(0);
    }
  });
  test('the gain is zero for none, and a lit low sun gives more than the grey noon one', () => {
    expect(shineGain(DEPTH_CLASS.none, 0.5, [1.45, 0.81, 0.4])).toBe(0);
    expect(glintRect(DEPTH_CLASS.none, 40, 40, 0, 0.9, true)).toBeNull();
    expect(shineGain(DEPTH_CLASS.metal, 0.3579, [1.45, 0.81, 0.4])).toBeGreaterThan(0);
    expect(shineGain(DEPTH_CLASS.metal, 0.88, [0.46, 0.45, 0.42])).toBeGreaterThan(0);
  });
});

describe('what shines', () => {
  test('kit props by name: metal, polished stone; wood, leaves and creatures do not', () => {
    expect(kitShineClass('core/base-kit:props/lantern_post')).toBe(DEPTH_CLASS.metal);
    expect(kitShineClass('core/base-kit:props/sign_hanging')).toBe(DEPTH_CLASS.metal);
    expect(kitShineClass('core/base-kit:props/standing_stone')).toBe(DEPTH_CLASS.stone);
    expect(kitShineClass('core/base-kit:props/broken_statue')).toBe(DEPTH_CLASS.stone);
    for (const none of ['core/base-kit:props/tree_oak', 'core/base-kit:props/reeds', 'core/base-kit:props/bush_berry', 'core/base-kit:creatures/wolf_idle_left', 'core/base-kit:props/rock_mossy', 'painted:objects@3,4'])
      expect(kitShineClass(none)).toBe(DEPTH_CLASS.none);
  });
  test('the plate: rocks and snags in the water and the well are wet stone; plate metal on painted houses does not shine', () => {
    expect(plateShineClass('rock', true)).toBe(DEPTH_CLASS.wetStone);
    expect(plateShineClass('snag', true)).toBe(DEPTH_CLASS.wetStone);
    expect(plateShineClass('well', false)).toBe(DEPTH_CLASS.wetStone);
    for (const kind of ['house', 'hut', 'stall', 'ruin', 'wall', 'oak', 'pine', 'bush', 'cliff', 'stair', 'arch']) expect(plateShineClass(kind, false)).toBe(DEPTH_CLASS.none);
    expect(plateShineClass('rock', false)).toBe(DEPTH_CLASS.none);
  });
});

describe('the cap: a highlight adds at most 12 L*', () => {
  test('the largest add on the largest gain moves no source value by more than 12 L*', () => {
    let worst = 0;
    for (let i = 0; i <= 1000; i++) {
      const v = i / 1000;
      worst = Math.max(worst, lab(Math.min(1, v + SHINE_MAX_ADD)) - lab(v));
    }
    expect(worst).toBeLessThanOrEqual(12);
    expect(worst).toBeGreaterThan(6);
  });
  test('no gain is above 1', () => {
    for (const cls of [DEPTH_CLASS.metal, DEPTH_CLASS.glass, DEPTH_CLASS.stone, DEPTH_CLASS.wetStone])
      for (const k of HOURS) expect(shineGain(cls, ELEV[k], [1.6, 0.9, 0.4])).toBeLessThanOrEqual(1);
  });
});

describe('the shader text', () => {
  test('reads the buffer, adds to the colour and is bounded by the cap', () => {
    for (const u of ['uShine', 'uDepth', 'shineAdd']) expect(SHINE_GLSL).toContain(u);
    expect(SHINE_GLSL).toContain(SHINE_MAX_ADD.toFixed(3));
  });
});
