import { describe, expect, it } from 'vitest';

import { GROUND_CIRCLE, circleDepth, circleKey, circleOf, insideCircle, ryOf } from '../src/ground-circle.js';
import { presenceOf } from '../src/painted-presence.js';

describe('the ground circle (#1446)', () => {
  it('only circle=1 or a positive width turns the circle on; a non-number, an empty value or a leading 0 leave it off', () => {
    for (const q of ['?circle=abc', '?circle=', '?circle=,160', '?circle=0,160,0.5']) expect(circleOf(q).on).toBe(false);
    expect(circleOf('?circle=21,90,0.5').on).toBe(true);
  });
  it('is off unless asked (circle=1 or a width), the first trial numbers when it is on and no query sets them', () => {
    expect(circleOf('').on).toBe(false);
    expect(circleOf('?painted=x&circle=0').on).toBe(false);
    expect(circleOf('?circle=1').on).toBe(true);
    expect(circleOf('?circle=1').rx).toBe(GROUND_CIRCLE.rx);
    const d = circleOf('');
    expect([d.rx, d.ry, d.grey, d.alpha]).toEqual([GROUND_CIRCLE.rx, ryOf(GROUND_CIRCLE.rx), GROUND_CIRCLE.grey, GROUND_CIRCLE.alpha]);
    expect(presenceOf('?circle=0').circle.on).toBe(false);
    expect(presenceOf('').circle.on).toBe(false);
    expect(presenceOf('?circle=21,90,0.5').circle).toEqual({ on: true, rx: 10, ry: 5, grey: 90, alpha: 0.5, lit: true });
  });

  it('reads width, grey and alpha from the query and keeps each inside its limits', () => {
    const a = circleOf('?circle=29,200,0.25');
    expect([a.rx, a.ry, a.grey, a.alpha]).toEqual([14, 7, 200, 0.25]);
    const wild = circleOf('?circle=1000,999,7');
    expect([wild.rx, wild.grey, wild.alpha]).toEqual([40, 255, 1]);
    const tiny = circleOf('?circle=1,-5,-1');
    expect([tiny.rx, tiny.grey, tiny.alpha]).toEqual([4, 0, 0]);
    // a value that is not a number leaves the default, and the width alone leaves the grey and the alpha
    const odd = circleOf('?circle=abc,,x');
    expect([odd.rx, odd.grey, odd.alpha]).toEqual([GROUND_CIRCLE.rx, GROUND_CIRCLE.grey, GROUND_CIRCLE.alpha]);
    const w = circleOf('?circle=21');
    expect(circleOf('?circlelit=0').lit).toBe(false);
    expect(circleOf('?circle=0,160,0.5').on).toBe(false);
    expect([w.rx, w.grey, w.alpha]).toEqual([10, GROUND_CIRCLE.grey, GROUND_CIRCLE.alpha]);
  });

  it('is a round ellipse of art pixels: the same each way round, the slant as tall as SQUASH of its width', () => {
    const { rx } = circleOf('');
    const ry = ryOf(rx);
    expect(ry).toBe(Math.round(rx / 2));
    let n = 0;
    for (let y = -ry; y <= ry; y++) {
      for (let x = -rx; x <= rx; x++) {
        const here = insideCircle(x, y, rx, ry);
        expect(insideCircle(-x, y, rx, ry)).toBe(here);
        expect(insideCircle(x, -y, rx, ry)).toBe(here);
        if (here) n++;
      }
    }
    // the middle row spans the whole width and the top and bottom rows are not empty
    expect(insideCircle(-rx, 0, rx, ry) && insideCircle(rx, 0, rx, ry)).toBe(true);
    expect(insideCircle(0, -ry, rx, ry) && insideCircle(0, ry, rx, ry)).toBe(true);
    // the area is the ellipse's within a tenth
    expect(Math.abs(n - Math.PI * (rx + 0.5) * (ry + 0.5)) / n).toBeLessThan(0.1);
  });

  it('lies on its own north edge: under the figure always, over what is behind it, under what stands in front', () => {
    const ART = 4;
    const foot = 400;
    const ry = ryOf(GROUND_CIRCLE.rx);
    const depth = circleDepth(foot, ry, ART);
    // under the figure (her depth is the foot row)
    expect(depth).toBeLessThan(foot);
    // the north edge is ry art px above the middle, ry / ART world rows
    expect(depth).toBeCloseTo(foot - ry / ART, 6);
    // a tree whose foot is south of the circle's north edge (in front of it, or standing inside its footprint) is drawn over it; one whose foot is north of the edge is drawn under it
    const treeInFront = foot - ry / ART + 0.5;
    const treeBehind = foot - ry / ART - 0.5;
    expect(treeInFront).toBeGreaterThan(depth);
    expect(treeBehind).toBeLessThan(depth);
    // a degenerate height still keeps the circle under the figure
    expect(circleDepth(foot, 0, ART)).toBeLessThan(foot);
  });

  it('draws one picture per size, whatever the grey and the alpha', () => {
    expect(circleKey(16, 8)).toBe(circleKey(circleOf('?circle=33,10,0.9').rx, circleOf('?circle=33,10,0.9').ry));
    expect(circleKey(16, 8)).not.toBe(circleKey(14, 7));
  });
});
