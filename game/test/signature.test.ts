import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { FIGURE_WIDTH_OVER_HEIGHT, NOTCH, boxesMeet, figureBox, labelBox } from '../src/signature';

describe('the signature label gives way to the figure', () => {
  const label = labelBox({ x: 100, y: 50 }, 60, 22);

  test('the label hangs from its bottom middle and its notch reaches below the box', () => {
    expect(label).toEqual({ l: 70, t: 28, r: 130, b: 50 + NOTCH });
  });

  test('the figure box stands on her feet, as wide as the ratio says', () => {
    const f = figureBox({ x: 100, y: 80 }, 20);
    expect(f.b).toBe(80);
    expect(f.t).toBe(20);
    expect(f.r - f.l).toBeCloseTo(60 * FIGURE_WIDTH_OVER_HEIGHT, 6);
    expect((f.l + f.r) / 2).toBe(100);
  });

  test('a figure standing in front of the sign under the label meets it; one two tiles away does not', () => {
    // feet at the label's anchor line: the head is inside the label (the measured worst case: just north of the sign)
    expect(boxesMeet(label, figureBox({ x: 100, y: 52 }, -8))).toBe(true);
    // feet well below the notch: the label hangs over the empty ground above her head
    expect(boxesMeet(label, figureBox({ x: 100, y: 130 }, 71))).toBe(false);
    // beside the label
    expect(boxesMeet(label, figureBox({ x: 200, y: 52 }, -8))).toBe(false);
  });

  test('boxes that only touch do not meet', () => {
    expect(boxesMeet({ l: 0, t: 0, r: 10, b: 10 }, { l: 10, t: 0, r: 20, b: 10 })).toBe(false);
  });

  test('both worlds use the rule, and the style fades the label out', () => {
    for (const f of ['../src/scenes/world.ts', '../src/play3d/world3d.ts']) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8');
      expect(src, f).toContain("classList.toggle('yield', boxesMeet(");
    }
    const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.signature\.yield\s*\{\s*opacity:\s*0;/);
  });
});
