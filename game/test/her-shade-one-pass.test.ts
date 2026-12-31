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

describe('a standing thing sweeps an oval footprint, so a light level with it lays no bar under its roots', () => {
  // roots 40 px wide under a trunk of 8
  const w = 40;
  const h = 30;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (y >= h - 6 || Math.abs(x - 19.5) < 4) mask[y * w + x] = 1;
  const r = { x: 100, y: 50, w, h, count: mask.reduce((a, b) => a + b, 0), lying: false };
  /** how many texels of each ground row the shadow of a sun takes, by the land's row */
  const rows = (oval: boolean, turn: number): Map<number, number> => {
    const sh = herShade(r, nightSun(turn, 0.5, 1, true), mask, 0, undefined, false, oval)!;
    return new Map(Array.from({ length: sh.h }, (_, j) => [sh.y + j, sh.s.subarray(j * sh.w, (j + 1) * sh.w).filter((v) => v > 0).length]));
  };

  test('level with it the first and last rows are narrower than the middle, which stays as wide as the block', () => {
    const block = [...rows(false, 0).values()];
    const oval = [...rows(true, 0).values()];
    expect(new Set(block).size).toBe(1);
    expect(oval.length).toBe(block.length);
    expect(Math.max(...oval)).toBeGreaterThanOrEqual(block[0]! - 2);
    for (const end of [oval[0]!, oval[oval.length - 1]!]) expect(end).toBeLessThan(block[0]! * 0.65);
  });

  /** the share at a texel of the land, 0 outside the shadow's box */
  const at = (sh: NonNullable<ReturnType<typeof herShade>>, x: number, y: number): number => (x < sh.x || y < sh.y || x >= sh.x + sh.w || y >= sh.y + sh.h ? 0 : sh.s[(y - sh.y) * sh.w + x - sh.x]!);

  test('from every side each texel of a trunk on low roots lies in the block', () => {
    for (let turn = 0; turn < 16; turn++) {
      const block = herShade(r, nightSun(turn, 0.5, 1, true), mask, 0)!;
      const oval = herShade(r, nightSun(turn, 0.5, 1, true), mask, 0, undefined, false, true)!;
      let out = 0;
      for (let y = oval.y; y < oval.y + oval.h; y++) for (let x = oval.x; x < oval.x + oval.w; x++) if (at(oval, x, y) > 0 && at(block, x, y) === 0) out++;
      expect(out, `turn ${turn}`).toBe(0);
    }
  });

  test('a tiny plant: its shadow starts at its stem, no deeper than the stem is wide, and lies in the block', () => {
    // a stem 2 px wide and 3 high under a crown of 8
    const plant = new Uint8Array(64);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (y < 5 || x === 3 || x === 4) plant[y * 8 + x] = 1;
    const p = { x: 100, y: 50, w: 8, h: 8, count: plant.reduce((a, b) => a + b, 0), lying: false };
    const sun = { ...nightSun(0, 3, 1, true), thick: 8 };
    const block = herShade(p, sun, plant, 0)!;
    const sh = herShade(p, sun, plant, 0, undefined, false, false, true)!;
    const deep = (s: typeof sh, x: number): number => Array.from({ length: s.h }, (_, j) => at(s, x, s.y + j)).filter((v) => v > 0).length;
    expect(deep(block, 103)).toBe(8);
    expect(deep(sh, 103)).toBe(2);
    expect(Math.max(...Array.from({ length: sh.w }, (_, i) => deep(sh, sh.x + i)))).toBe(8);
    for (let y = sh.y; y < sh.y + sh.h; y++) for (let x = sh.x; x < sh.x + sh.w; x++) if (at(sh, x, y) > 0) expect(at(block, x, y)).toBeGreaterThan(0);
  });

  test('two posts far apart keep each its own foot, as one post alone does', () => {
    const two = new Uint8Array(w * h);
    const one = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x < 3 || x >= w - 3) two[y * w + x] = 1;
      if (x < 3) one[y * w + x] = 1;
    }
    // straight away from the light, so the posts' shadows never meet
    const sun = nightSun(4, 0.5, 1, true);
    const both = herShade({ ...r, count: 6 * h }, sun, two, 0, undefined, false, true)!;
    const alone = herShade({ ...r, count: 3 * h }, sun, one, 0, undefined, false, true)!;
    for (let y = both.y; y < both.y + both.h; y++) for (let x = r.x - 2; x < r.x + 6; x++) expect(at(both, x, y), `${x},${y}`).toBe(at(alone, x, y));
  });

  test('a crown level with the light throws an oval, no bar with straight ends and no stripe of light', () => {
    // a crown 80 px wide in two boughs with a gap between them, on a trunk: the oak by the camp's fire
    const cw = 80;
    const ch = 90;
    const tree = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (y < 55 ? Math.abs(x - 45) >= 4 && Math.hypot((x - 39.5) / 40, (y - 27) / 28) < 1 : Math.abs(x - 39.5) < 4) tree[y * cw + x] = 1;
    const sh = herShade({ x: 100, y: 50, w: cw, h: ch, count: tree.reduce((a, b) => a + b, 0), lying: false }, nightSun(0, 0.8, 1, true), tree, 0, undefined, false, true)!;
    const wide = Array.from({ length: sh.h }, (_, j) => sh.s.subarray(j * sh.w, (j + 1) * sh.w).filter((v) => v > 0).length);
    // the block was 10 rows deep and nearly as wide in its first row as in its middle
    expect(sh.h).toBeGreaterThanOrEqual(22);
    for (const end of [wide[0]!, wide[wide.length - 1]!]) expect(end).toBeLessThan(Math.max(...wide) * 0.6);
    let holes = 0;
    for (let j = 0; j < sh.h; j++) {
      const row = sh.s.subarray(j * sh.w, (j + 1) * sh.w);
      const first = row.findIndex((v) => v > 0);
      let last = sh.w - 1;
      while (last > first && !row[last]) last--;
      for (let x = first; x <= last; x++) if (!row[x]) holes++;
    }
    expect(holes).toBe(0);
  });

  test('bare limbs keep the light between them: each of their texels lies in the block', () => {
    // three limbs 4 px wide, 14 px of air between them, on a trunk
    const lw = 40;
    const lh = 80;
    const limbs = new Uint8Array(lw * lh);
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) if (y < 50 ? x % 18 < 4 : Math.abs(x - 19.5) < 3) limbs[y * lw + x] = 1;
    const l = { x: 100, y: 50, w: lw, h: lh, count: limbs.reduce((a, b) => a + b, 0), lying: false };
    for (let turn = 0; turn < 16; turn++) {
      const block = herShade(l, nightSun(turn, 0.5, 1, true), limbs, 0)!;
      const oval = herShade(l, nightSun(turn, 0.5, 1, true), limbs, 0, undefined, false, true)!;
      let out = 0;
      for (let y = oval.y; y < oval.y + oval.h; y++) for (let x = oval.x; x < oval.x + oval.w; x++) if (at(oval, x, y) > 0 && at(block, x, y) === 0) out++;
      expect(out, `turn ${turn}`).toBe(0);
    }
  });

  test('its far end still runs down to nothing under a light from the corner', () => {
    // a wide top row, so the end of the shadow is wide
    const flag = new Uint8Array(mask);
    for (let y = 0; y < 5; y++) flag.fill(1, y * w, (y + 1) * w);
    const sun = nightSun(2, 1, 1, true);
    const sh = herShade({ ...r, count: flag.reduce((a, b) => a + b, 0) }, sun, flag, 0, undefined, false, true)!;
    let far = -Infinity;
    let end = 99;
    for (let y = 0; y < sh.h; y++) for (let x = 0; x < sh.w; x++) {
      const v = sh.s[y * sh.w + x]!;
      if (v > 0 && x + y > far) [far, end] = [x + y, v];
    }
    expect(end).toBeLessThanOrEqual(2);
  });
});
