import { describe, expect, test } from 'vitest';

import { GAIN, GAIN_MS, GainFloats, type GainPicture, gainAlpha, gainRisen } from '../src/gain-float';

const TALL = 50;
const figure = (x = 100, feet = 200) => [x, feet - TALL, TALL] as const;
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
    g.add(as, drawn, 0, 0, TALL);
    g.step(0, ...figure(), true);
    expect(bottom(p)).toBeCloseTo(150 - GAIN.gap * TALL);
    const at: number[] = [];
    const seen: number[] = [];
    for (let now = GAIN.popMs; now < GAIN_MS; now += 100) {
      g.step(now, ...figure(), true);
      at.push(bottom(p));
      seen.push(p.alpha);
    }
    expect(new Set(at.map((y) => y.toFixed(6))).size, 'it does not climb while it hangs or fades').toBe(1);
    expect(at[0]).toBeCloseTo(150 - (GAIN.gap + GAIN.rise) * TALL);
    expect(seen[0]).toBe(1);
    expect(seen.at(-1)!).toBeLessThan(0.35);
    g.step(GAIN_MS, ...figure(), true);
    expect(p.gone).toBe(true);
    expect(g.any).toBe(false);
  });

  test('it goes with a figure that walks', () => {
    const g = new GainFloats();
    const { p, as } = picture();
    g.add(as, drawn, 0, 0, TALL);
    g.step(500, ...figure(100, 200), true);
    const y = p.y;
    g.step(600, ...figure(130, 190), true);
    expect([p.x, p.y]).toEqual([130, y - 10]);
  });

  test('two at once stand apart, the second a moment later, and a place left is taken again', () => {
    const g = new GainFloats();
    const [a, b, c] = [picture(), picture(), picture()];
    g.add(a.as, drawn, 0, 0, TALL);
    g.add(b.as, drawn, 0, 1, TALL);
    g.step(GAIN.staggerMs - 1, ...figure(), true);
    expect(b.p.alpha).toBe(0);
    g.step(600, ...figure(), true);
    expect(Math.abs(a.p.x - b.p.x)).toBeGreaterThanOrEqual(drawn.width);
    g.step(GAIN_MS, ...figure(), true);
    expect(a.p.gone).toBe(true);
    g.add(c.as, drawn, GAIN_MS, 0, TALL);
    g.step(GAIN_MS + 1, ...figure(), true);
    expect(c.p.x).toBe(100);
    expect(Math.abs(c.p.x - b.p.x)).toBeGreaterThanOrEqual(drawn.width);
  });

  test('a picture keeps its side place when a wider one comes and when it goes', () => {
    const g = new GainFloats();
    const [log, chip, sack] = [picture(), picture(), picture()];
    g.add(log.as, { width: 16, below: 6 }, 0, 0, TALL);
    g.add(chip.as, { width: 6, below: 6 }, 0, 1, TALL);
    g.step(500, ...figure(), true);
    const at = chip.p.x;
    expect(at).toBeCloseTo(100 + (16 + 6) / 2 + GAIN.apart * TALL);
    g.add(sack.as, { width: 24, below: 6 }, 500, 0, TALL);
    g.step(600, ...figure(), true);
    expect(chip.p.x).toBe(at);
    expect(100 - sack.p.x).toBeGreaterThanOrEqual((16 + 24) / 2);
    g.step(GAIN_MS, ...figure(), true);
    expect([log.p.gone, chip.p.x]).toEqual([true, at]);
  });

  test('without motion it stands where it came and fades', () => {
    expect([gainRisen(0, false), gainRisen(GAIN.popMs, false)]).toEqual([0, 0]);
    expect([gainAlpha(-1), gainAlpha(0), gainAlpha(GAIN_MS - GAIN.fadeMs / 2), gainAlpha(GAIN_MS)]).toEqual([0, 1, 0.5, 0]);
  });
});
