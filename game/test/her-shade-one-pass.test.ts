import { describe, expect, test } from 'vitest';

import { EDGE_BLUR } from '../src/painted-sun';
import { herShade } from '../src/pool-casters';
import { herShadeSpans } from './helpers/her-shade-spans';
import { ALPHAS, LENGTHS, type ShadeBody, differs, herBodies, nightSun, pieceBodies } from './helpers/shade-bodies';

// A night shadow is laid in one pass, the lowest height per texel, and its share read from it (track #1204). The judge is the way before it, kept word for word: the same rectangle and the same
// bytes, for her drawn frames and for what stands in the woods and at the camp.

const BLURS = [EDGE_BLUR.clear, 0, EDGE_BLUR.overcast] as const;

/** Every body under all sixteen turns, standing and round; the lengths, strengths and blurs take turns, so each meets every other over the bodies. */
function wrong(bodies: readonly ShadeBody[]): { cases: number; made: number; wrong: string[] } {
  const out = { cases: 0, made: 0, wrong: [] as string[] };
  let i = 0;
  for (const b of bodies) {
    for (let k = 0; k < 16; k++) {
      for (const round of [false, true]) {
        const length = LENGTHS[i % LENGTHS.length]!;
        const blur = BLURS[i % BLURS.length]!;
        const sun = nightSun(k, length, ALPHAS[i % ALPHAS.length]!, i % 7 !== 0);
        const foot = i % 5 === 0 ? b.r.y + b.r.h + 6 : undefined;
        i++;
        const was = herShadeSpans(b.r, sun, b.mask, blur, foot, round);
        const d = differs(herShade(b.r, sun, b.mask, blur, foot, round), was);
        out.cases++;
        if (was) out.made++;
        if (d) out.wrong.push(`${b.name}, turn ${k}, length ${length}, blur ${blur}${round ? ', round' : ''}: ${d}`);
      }
    }
  }
  return out;
}

describe('the one pass lays the same shadow as the spans did, to the byte', () => {
  test('her frames', () => {
    const got = wrong(herBodies());
    expect(got.wrong).toEqual([]);
    expect(got.made).toBeGreaterThan(500);
  }, 60_000);

  test('what stands in the woods and at the camp', () => {
    const got = wrong(pieceBodies());
    expect(got.wrong).toEqual([]);
    expect(got.made).toBeGreaterThan(1000);
  }, 60_000);

  test('one body under every length, strength and blur, and the ends: no length, a light level with it, no footprint, no strength', () => {
    const b = herBodies()[0]!;
    const got: string[] = [];
    for (let k = 0; k < 16; k++) for (const length of [0, 0.01, ...LENGTHS]) for (const alpha of [0, 0.02, ...ALPHAS]) for (const thick of [undefined, 1, 10]) for (const round of [false, true]) {
      const sun = { ...nightSun(k, length, alpha), thick };
      const d = differs(herShade(b.r, sun, b.mask, 0, undefined, round), herShadeSpans(b.r, sun, b.mask, 0, undefined, round));
      if (d) got.push(`turn ${k}, length ${length}, alpha ${alpha}, thick ${thick}${round ? ', round' : ''}: ${d}`);
    }
    expect(got).toEqual([]);
  }, 60_000);

  test('the judge can say no: a shadow one texel longer or one step paler differs', () => {
    const b = herBodies()[0]!;
    const was = herShadeSpans(b.r, nightSun(0, 0.8, 1), b.mask, 1.8);
    expect(differs(herShade(b.r, nightSun(0, 0.82, 1), b.mask, 1.8), was)).not.toBe('');
    expect(differs(herShade(b.r, nightSun(0, 0.8, 0.94), b.mask, 1.8), was)).not.toBe('');
  });
});
