import { describe, expect, test } from 'vitest';

import { GAIN, GAIN_MS, GainFloats, type GainPicture, gainPose } from '../src/gain-float';

const TALL = 50;
const figure = (x = 100, feet = 200) => ({ x, crown: feet - TALL, tall: TALL });
const drawn = { width: 16, below: 6 };

function picture() {
  const p = { x: 0, y: 0, alpha: 1, gone: false };
  const as: GainPicture = { setPosition: (x, y) => Object.assign(p, { x, y }), setAlpha: (alpha) => Object.assign(p, { alpha }), destroy: () => (p.gone = true) };
  return { p, as };
}
/** the y of a picture's lowest drawn row */
const bottom = (p: { y: number }) => p.y + drawn.below;

describe('a gain pops up a little over the head, hangs, and fades where it is', () => {
  test('it lasts between 1.3 and 1.6 s and climbs under half a head', () => {
    expect(GAIN_MS).toBeGreaterThanOrEqual(1300);
    expect(GAIN_MS).toBeLessThanOrEqual(1600);
    // a head is about a third of the figure
    expect(GAIN.rise).toBeLessThanOrEqual(1 / 6);
  });

  test('it starts just over the crown, ends its rise early and then stands still while it fades', () => {
    const g = new GainFloats();
    const { p, as } = picture();
    g.add(as, drawn, 0, 0);
    g.step(0, figure(), true);
    expect(bottom(p)).toBeCloseTo(150 - GAIN.gap * TALL);
    const at: number[] = [];
    const seen: number[] = [];
    for (let now = GAIN.popMs; now < GAIN_MS; now += 100) {
      g.step(now, figure(), true);
      at.push(bottom(p));
      seen.push(p.alpha);
    }
    expect(new Set(at.map((y) => y.toFixed(6))).size, 'it does not climb while it hangs or fades').toBe(1);
    expect(at[0]).toBeCloseTo(150 - (GAIN.gap + GAIN.rise) * TALL);
    expect(seen[0]).toBe(1);
    expect(seen.at(-1)!).toBeLessThan(0.35);
    g.step(GAIN_MS, figure(), true);
    expect(p.gone).toBe(true);
    expect(g.any).toBe(false);
  });

  test('it goes with a figure that walks', () => {
    const g = new GainFloats();
    const { p, as } = picture();
    g.add(as, drawn, 0, 0);
    g.step(500, figure(100, 200), true);
    const y = p.y;
    g.step(600, figure(130, 190), true);
    expect([p.x, p.y]).toEqual([130, y - 10]);
  });

  test('two at once stand apart, the second a moment later, and a place left is taken again', () => {
    const g = new GainFloats();
    const [a, b, c] = [picture(), picture(), picture()];
    g.add(a.as, drawn, 0, 0);
    g.add(b.as, drawn, 0, 1);
    g.step(GAIN.staggerMs - 1, figure(), true);
    expect(b.p.alpha).toBe(0);
    g.step(600, figure(), true);
    expect(Math.abs(a.p.x - b.p.x)).toBeGreaterThanOrEqual(drawn.width);
    g.step(GAIN_MS, figure(), true);
    expect(a.p.gone).toBe(true);
    g.add(c.as, drawn, GAIN_MS, 0);
    g.step(GAIN_MS + 1, figure(), true);
    expect(c.p.x).toBe(100);
    expect(Math.abs(c.p.x - b.p.x)).toBeGreaterThanOrEqual(drawn.width);
  });

  test('without motion it stands where it came and fades', () => {
    expect(gainPose(0, false)).toEqual({ risen: 0, alpha: 1 });
    expect(gainPose(GAIN.popMs, false)).toEqual({ risen: 0, alpha: 1 });
    expect(gainPose(GAIN_MS - GAIN.fadeMs / 2, false)).toEqual({ risen: 0, alpha: 0.5 });
    expect(gainPose(GAIN_MS, false)).toBeUndefined();
  });
});
