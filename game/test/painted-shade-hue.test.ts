import { expect, test } from 'vitest';

import { SHADE_RED, litAt, lightRowsOf, shadeTint } from '../src/painted-table.js';

const river = lightRowsOf({ id: 'valley', hourset: 'river' });

test('a shadow takes no more red than green at any hour, so pale stone does not turn green under it', () => {
  for (let m = 0; m < 1440; m += 10) {
    const l = litAt(river, m);
    const [r, g] = shadeTint({ ...l, warm: [1, 1, 1] }, 1 - l.al);
    expect(r).toBeGreaterThanOrEqual(Math.min(1, g * (1 + (SHADE_RED - 1) * Math.min(1, 4 * (1 - g)))) - 1e-9);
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
