import { describe, expect, test } from 'vitest';

import { CASTER_LIGHT, bodyMean } from '../src/light';
import { type CasterLight, openShare } from '../src/pool-casters';

// A townsperson takes a light she holds and a fire's whole, as the ground at their feet does; a street lamp and a window at half, as every living body.

const R = 200;
const at = (x: number, more: Partial<CasterLight> = {}): CasterLight => ({ x, y: 100, R, held: false, ...more });
const torch = (x: number, more: Partial<CasterLight> = {}): CasterLight => at(x, { held: true, open: true, ...more });

describe('how much of the light at the feet is an open one', () => {
  test('all of it with her light or a fire alone, none with street lamps alone or out of reach', () => {
    expect(openShare(100, 100, [torch(150)])).toBe(1);
    expect(openShare(100, 100, [at(150, { open: true })])).toBe(1);
    expect(openShare(100, 100, [at(150)])).toBe(0);
    expect(openShare(100, 100, [torch(100 + R)])).toBe(0);
    expect(openShare(100, 100, [])).toBe(0);
  });
  test('beside a street lamp it grows by degrees as she walks up, and starts from nothing', () => {
    const lamp = at(120);
    let was = 0;
    for (let x = 100 + R; x >= 100; x--) {
      const s = openShare(100, 100, [lamp, torch(x)]);
      expect(s).toBeGreaterThanOrEqual(was);
      expect(s - was, `${x}`).toBeLessThan(0.03);
      was = s;
    }
    expect(was).toBeGreaterThan(0.4);
    expect(was).toBeLessThan(0.7);
  });
  test('at the edge of her pool it starts from nothing, a lamp that lights a shoulder and not the feet included', () => {
    const lamp = at(100 + R + 5);
    let was = 0;
    for (let x = 100 - R - 5; x <= 100; x++) {
      const s = openShare(100, 100, [lamp, torch(x)]);
      expect(s - was, `${x}`).toBeLessThan(0.08);
      expect(s).toBeGreaterThanOrEqual(was);
      was = s;
    }
    expect(was).toBe(1);
  });
  test('the flame\'s flicker does not move it: it is read at the steady radius', () => {
    const lamp = at(120);
    const now = (r: number): number => openShare(100, 100, [lamp, torch(180, { R: r, steady: R })]);
    expect(now(210)).toBe(now(190));
  });
});

test('the body\'s mean goes from the half of a living body to the whole pool, over the night lift; every other body keeps its number', () => {
  expect(bodyMean()).toBe(CASTER_LIGHT.mean);
  expect(bodyMean(1, false, 1)).toBe(1);
  expect(bodyMean(1.3, false, 1)).toBeCloseTo(1 / 1.3, 9);
  expect(bodyMean(1, false, 0.5)).toBeCloseTo((CASTER_LIGHT.mean + 1) / 2, 9);
  expect(bodyMean(1, true)).toBe(1);
});
