import { expect, test } from 'vitest';

import tables from '../src/painted-light.json';
import { litAt, lightRowsOf, shadeTint } from '../src/painted-table.js';

const river = lightRowsOf({ id: 'valley', hourset: 'river' });

const worlds = Object.keys((tables as unknown as { worlds: Record<string, unknown> }).worlds);

test('a shade deeper than a quarter is never greener than it is red, in every world and with its warmth, so pale stone does not turn green under it', () => {
  for (const hourset of worlds) {
    const rows = lightRowsOf({ id: hourset, hourset });
    for (let m = 0; m < 1440; m += 10) {
      const l = litAt(rows, m);
      const [r, g] = shadeTint(l, 1 - l.al);
      if (g <= 0.75) expect(r, `${hourset} at ${m}`).toBeGreaterThan(g);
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
