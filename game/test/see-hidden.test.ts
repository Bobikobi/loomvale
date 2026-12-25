import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { silhouettePoints } from '../src/painted-silhouette';
import { HIDDEN, HiddenBody } from '../src/see-hidden';

/** the human's own standing frame, sampled as the window samples it (painted.ts figScale) */
const sheet = readPng(join(CONTENT_DIR, 'kit/core/chars/human_idle_front.png'));
const POINTS = silhouettePoints(sheet.data, sheet.width, { x: 0, y: 0, w: 128, h: 128 }, 3, 1);
const TOP = Math.max(...POINTS.map((p) => p[1]));

/** one frame: the points `under` picks are covered */
const frame = (body: HiddenBody, under: (up: number, across: number) => boolean): boolean => {
  POINTS.forEach(([x, y], k) => { if (under(y / TOP, x)) body.mark(k); });
  body.settle(POINTS);
  return body.now;
};
const shareUnder = (h: number): number => POINTS.filter(([, y]) => y / TOP < h).length / POINTS.length;
/** the height a cover from the ground up has to reach to cover a share of her */
const heightFor = (share: number): number => { let h = 0; while (shareUnder(h) < share) h += 0.005; return h; };

describe('the window opens only on a hidden body', () => {
  test('a small crown over her legs and hips leaves it shut (tile 6,12: 46 percent of her height)', () => {
    expect(frame(new HiddenBody(), (up) => up < 0.46)).toBe(false);
  });

  test('coming out of a deeper cover, the same crown shuts it: 0.46 of her points (the game read 0.47 of the old man at 6,12)', () => {
    const body = new HiddenBody();
    expect(frame(body, () => true)).toBe(true);
    const h = heightFor(0.46);
    expect(shareUnder(h)).toBeLessThan(0.5);
    expect(frame(body, (up) => up < h)).toBe(false);
  });

  test('a cover over her head alone opens it, and so does one over half of her body', () => {
    expect(frame(new HiddenBody(), (up) => up > 0.7)).toBe(true);
    expect(frame(new HiddenBody(), (up) => up < heightFor(HIDDEN.open + 0.02))).toBe(true);
  });

  test('two things that cover a part each count together', () => {
    const left = (up: number, across: number): boolean => up < 0.68 && across < 0;
    const right = (up: number, across: number): boolean => up < 0.68 && across >= 0;
    expect([frame(new HiddenBody(), left), frame(new HiddenBody(), right)], 'either alone').toEqual([false, false]);
    const body = new HiddenBody();
    for (const under of [left, right]) POINTS.forEach(([x, y], k) => { if (under(y / TOP, x)) body.mark(k); });
    body.settle(POINTS);
    expect(body.now).toBe(true);
  });

  test('between the two shares it stays as it was, so a cover that wavers there does not make it flicker', () => {
    // from the soles up, point by point (a whole row at a time jumps over the band)
    const lowest = (body: HiddenBody, share: number): boolean => {
      for (let k = 0; k < Math.round(share * POINTS.length); k++) body.mark(k);
      body.settle(POINTS);
      return body.now;
    };
    const between = (HIDDEN.open + HIDDEN.close) / 2;
    const body = new HiddenBody();
    expect(lowest(body, between), 'not yet open').toBe(false);
    expect(lowest(body, 1)).toBe(true);
    expect(lowest(body, between), 'still open').toBe(true);
    expect(lowest(body, HIDDEN.close - 0.02), 'shut again').toBe(false);
  });

  test('a frame\'s marks do not stay for the next, and no points is not hidden', () => {
    const body = new HiddenBody();
    frame(body, () => true);
    expect(frame(body, () => false)).toBe(false);
    body.settle([]);
    expect(body.now).toBe(false);
  });
});
