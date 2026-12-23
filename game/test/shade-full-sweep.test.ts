import { expect, test } from 'vitest';
import { herShade } from '../src/pool-casters';
import { herShadeSpans } from './helpers/her-shade-spans';
import { ALPHAS, LENGTHS, differs, herBodies, nightSun, pieceBodies } from './helpers/shade-bodies';

// A probe, never merged: every body x 16 turns x every length x 3 blurs x standing and round, the one pass beside the old way.
for (const part of [0, 1, 2, 3]) test(`the whole sweep, part ${part}`, () => {
  const bodies = [...herBodies(), ...pieceBodies()].filter((_, j) => j % 4 === part);
  let n = 0, made = 0, i = part;
  const bad: string[] = [];
  for (const b of bodies) for (let k = 0; k < 16; k++) for (const L of LENGTHS) for (const blur of [0, 1.8, 4.5]) for (const round of [false, true]) {
    const sun = nightSun(k, L, ALPHAS[i++ % 4]!, i % 7 !== 0);
    const g = i % 3 ? undefined : 480;
    const was = herShadeSpans(b.r, sun, b.mask, blur, g, round);
    const d = differs(herShade(b.r, sun, b.mask, blur, g, round), was);
    n++;
    if (was) made++;
    if (d) bad.push(`${b.name} ${k} ${L} ${blur} ${round}: ${d}`);
  }
  console.log(`SWEEP part ${part}: bodies ${bodies.length}, cases ${n}, made ${made}, differ ${bad.length}`);
  expect(bad.slice(0, 10)).toEqual([]);
  expect(n).toBe(bodies.length * 16 * LENGTHS.length * 6);
}, 1_500_000);
