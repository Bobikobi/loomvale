import { expect, test } from 'vitest';

import tables from '../src/painted-light.json';
import { LEAF_WARM, leafShadeTint, litAt, lightRowsOf, shadeTint } from '../src/painted-table.js';

const river = lightRowsOf({ id: 'valley', hourset: 'river' });

const worlds = Object.keys((tables as unknown as { worlds: Record<string, unknown> }).worlds);

test('a shade deeper than a quarter is never greener than it is red, unless it is the sky\'s own and has more blue than green, so pale stone does not turn green under it', () => {
  for (const hourset of worlds) {
    const rows = lightRowsOf({ id: hourset, hourset });
    for (let m = 0; m < 1440; m += 10) {
      const l = litAt(rows, m);
      const [r, g, b] = shadeTint(l, 1 - l.al);
      if (l.cool > 0 && r <= g) expect(b, `${hourset} at ${m}: blue over green`).toBeGreaterThan(g * 1.03);
      else if (g <= 0.75) expect(r, `${hourset} at ${m}`).toBeGreaterThan(g);
    }
  }
});

test('the depth is the table\'s own, and a lit surface and the night are not tinted', () => {
  const noon = litAt(river, 600);
  const v = 1 - noon.al;
  const g = (noon.amb[1] + noon.sun[1] * noon.elev * v) / (noon.amb[1] + noon.sun[1] * noon.elev);
  expect(shadeTint(noon, v)[1]).toBeCloseTo(g, 9);
  for (const c of shadeTint(noon, 1)) expect(c).toBeCloseTo(1, 9);
  for (const c of shadeTint(litAt(river, 0), 0.25)) expect(c).toBeCloseTo(1, 2);
});

test('in the evening a leaf in shade is as dark as the table says and has no more red than green, so a green crown does not turn brown', () => {
  let seen = 0;
  for (const hourset of worlds) {
    const rows = lightRowsOf({ id: hourset, hourset });
    for (let m = 0; m < 1440; m += 10) {
      const l = litAt(rows, m);
      const [r, g] = leafShadeTint(l, 1 - l.al);
      if (l.warm[0] - 1 < LEAF_WARM || g > 0.95) continue;
      seen++;
      expect(g, `${hourset} at ${m}`).toBeCloseTo((l.amb[1] + l.sun[1] * l.elev * (1 - l.al)) / (l.amb[1] + l.sun[1] * l.elev), 9);
      expect(r, `${hourset} at ${m}: red`).toBeLessThanOrEqual(g + 0.025);
    }
  }
  expect(seen).toBeGreaterThan(0);
  // the fault: at 18:30 the ground's tint has more red than green, the leaf's has less
  const l = litAt(river, 1110);
  const [gr, gg] = shadeTint(l, 1 - l.al * 0.85);
  const [lr, lg] = leafShadeTint(l, 1 - l.al * 0.85);
  expect(gr).toBeGreaterThan(gg);
  expect(lr).toBeLessThan(lg);
  for (const c of leafShadeTint(l, 1)) expect(c).toBeCloseTo(1, 9);
});

test('the picked colour of a crown in full shade in the river evening, 18:30 and 19:30', () => {
  const want: [number, [number, number, number]][] = [[1110, [0.659, 0.714, 0.675]], [1170, [0.798, 0.865, 0.869]]];
  for (const [m, rgb] of want) {
    const l = litAt(river, m);
    const got = leafShadeTint(l, 1 - l.al);
    for (const c of [0, 1, 2] as const) expect(got[c], `${m}, channel ${c}`).toBeCloseTo(rgb[c], 2);
  }
});

test('where the hour has no evening warmth a shaded leaf keeps the tint of the ground, and the way into the evening has no step', () => {
  for (const hourset of worlds) {
    const rows = lightRowsOf({ id: hourset, hourset });
    let was: number | undefined;
    for (let m = 360; m < 1230; m++) {
      const l = litAt(rows, m);
      const leaf = leafShadeTint(l, 0.4);
      const ground = shadeTint(l, 0.4);
      if (l.warm[0] <= 1) expect(leaf, `${hourset} at ${m}`).toEqual(ground);
      const apart = leaf[0] - ground[0];
      if (was !== undefined) expect(Math.abs(apart - was), `${hourset} at ${m}: step`).toBeLessThan(0.01);
      was = apart;
    }
  }
});

test('from noon to four the river shade is cooler than the sunlit ground beside it, and the evening keeps its warmth', () => {
  const blueOverRed = (m: number): number => {
    const l = litAt(river, m);
    const [r, , b] = shadeTint(l, 1 - l.al);
    return b / r;
  };
  for (const [m, least] of [[690, 1.05], [780, 1.1], [870, 1.35], [960, 1.4]] as const) expect(blueOverRed(m), `${m}`).toBeGreaterThan(least);
  for (const m of [1020, 1050, 1110]) expect(blueOverRed(m), `${m}`).toBeLessThan(0.9);
});
