import { describe, expect, it } from 'vitest';
import barkData from '../src/painted-bark.json';
import { BARK_PLANS, FRESH_CUT, INK_KNEE, KIND_GAP_MIN, VARIANTS, barkNameOf, classOf, kindGap, kindOf, labOf, liftInk, rampBounds, readBarkSet, recolour, recolourSteps, rgbOf, shiftTrunk, shiftTrunkSteps, trunkMean, trunkShift, variantOf, type RawBarkSet } from '../src/painted-bark-core';

const set = readBarkSet((barkData as unknown as Record<string, RawBarkSet>)['valley-v1']!);
const ramps = set.ramps;

/** a small oak: green crown over a brown trunk, a clear corner */
function oak(): { data: Uint8ClampedArray; w: number; h: number } {
  const w = 8;
  const h = 10;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (x === 0 && y === 0) continue; // clear
      const crown = y < 6;
      const rgb = crown ? [40 + x * 8 + y * 3, 120 + y * 6, 30] : [110 - x * 3 - y * 2, 70 - x, 40];
      data.set([...rgb, 255], i);
    }
  }
  return { data, w, h };
}

describe('the plate\'s ramps', () => {
  it('the valley has a leaf and a wood ramp of 4096 steps, dark to light', () => {
    for (const k of ['leaf', 'wood'] as const) {
      expect(ramps[k]).toHaveLength(4096);
      const L = ramps[k].map((c) => labOf(c[0], c[1], c[2])[0]);
      expect(L[0]).toBeLessThan(L[4095]!);
      expect(L.every((v, i) => i === 0 || v >= L[i - 1]! - 3)).toBe(true);
    }
  });
});

describe('colour', () => {
  it('Lab and back keeps a colour to within one step', () => {
    for (const c of [[200, 120, 40], [30, 90, 20], [128, 128, 128], [250, 240, 200]] as const) {
      const [L, a, b] = labOf(c[0], c[1], c[2]);
      const back = rgbOf(L, a, b);
      expect(Math.abs(back[0] - c[0]) + Math.abs(back[1] - c[1]) + Math.abs(back[2] - c[2])).toBeLessThanOrEqual(2);
    }
  });
  it('reads the plate\'s classes', () => {
    expect(classOf(40, 140, 40)).toBe('leaf');
    expect(classOf(120, 80, 40)).toBe('wood');
    expect(classOf(128, 128, 128)).toBe('stone');
    expect(classOf(220, 30, 30)).toBe('red');
  });
});

describe('the kit piece in the painting\'s colours', () => {
  it('names the pieces that take them, and the standing stone (owner 19.12), but not the statue', () => {
    expect(barkNameOf('core/base-kit:props/tree_oak')).toBe('tree_oak');
    expect(barkNameOf('bark3:core/base-kit:props/tree_oak')).toBe('tree_oak');
    expect(barkNameOf('core/base-kit:props/dead_tree')).toBe('dead_tree');
    expect(barkNameOf('core/base-kit:props/standing_stone')).toBe('standing_stone');
    expect(barkNameOf('core/base-kit:props/broken_statue')).toBeUndefined();
    expect(Object.keys(BARK_PLANS).sort()).toEqual(['bush_berry', 'bush_empty', 'dead_tree', 'fig_tree', 'fig_tree_empty', 'log_fallen', 'oak_stump', 'rock_mossy', 'rock_stones', 'rubble', 'sapling', 'standing_stone', 'stone', 'stone_small', 'stump', 'tree_oak', 'young_tree']);
  });

  it('keeps every alpha and the clear pixels, and draws the crown from the leaf ramp and the trunk from the wood ramp', () => {
    const { data, w, h } = oak();
    const r = recolour(data, w, h, 'tree_oak', set);
    for (let i = 0; i < w * h; i++) expect(r.data[i * 4 + 3]).toBe(data[i * 4 + 3]);
    expect(r.trunk.length).toBeGreaterThan(0);
    const has = (ramp: readonly (readonly number[])[], i: number): boolean => ramp.some((c) => c[0] === r.data[i * 4] && c[1] === r.data[i * 4 + 1] && c[2] === r.data[i * 4 + 2]);
    for (const i of r.trunk) expect(has(ramps.wood, i)).toBe(true);
    expect(has(ramps.leaf, 2 * w + 3)).toBe(true);
  });

  it('a lone brown speck in a crown is a leaf, not bark: no red dot (the art dithers its trunk\'s browns into the foliage)', () => {
    const { data, w, h } = oak();
    const specks = [2 * w + 2, 2 * w + 4, 4 * w + 2, 4 * w + 4];
    for (const i of specks) data.set([110, 66, 38, 255], i * 4);
    const r = recolour(data, w, h, 'tree_oak', set);
    const trunk = new Set(r.trunk);
    for (const i of specks) {
      expect(trunk.has(i)).toBe(false);
      expect(ramps.leaf.some((c) => c[0] === r.data[i * 4] && c[1] === r.data[i * 4 + 1] && c[2] === r.data[i * 4 + 2])).toBe(true);
    }
    // the trunk below stays bark, and so does a lone pixel of it that no leaves surround
    expect(trunk.has(7 * w + 3)).toBe(true);
  });

  it('a speck keeps its place in the bark\'s ranking: the trunk keeps the tone it had (the oaks\' trunks were set by eye, 06.12)', () => {
    // the same six lighter browns in the crown, once as lone specks and once as one patch: both rank above the trunk
    const tree = (lighter: [number, number][]): Uint8ClampedArray => {
      const data = new Uint8ClampedArray(12 * 12 * 4);
      for (let i = 0; i < 12 * 12; i++) data.set(i < 8 * 12 ? [60, 130, 30, 255] : [80, 50, 30, 255], i * 4);
      for (const [x, y] of lighter) data.set([150, 100, 60, 255], (y * 12 + x) * 4);
      return data;
    };
    const lone = recolour(tree([[2, 2], [5, 2], [8, 2], [2, 5], [5, 5], [8, 5]]), 12, 12, 'tree_oak', set);
    const patch = recolour(tree([[2, 2], [3, 2], [4, 2], [2, 3], [3, 3], [4, 3]]), 12, 12, 'tree_oak', set);
    const inTrunk = (10 * 12 + 5) * 4;
    expect([...lone.data.slice(inTrunk, inTrunk + 3)]).toEqual([...patch.data.slice(inTrunk, inTrunk + 3)]);
    // and the speck takes the colour of the leaves beside it
    expect([...lone.data.slice((2 * 12 + 2) * 4, (2 * 12 + 2) * 4 + 3)]).toEqual([...lone.data.slice((2 * 12 + 1) * 4, (2 * 12 + 1) * 4 + 3)]);
  });

  it('a piece with no plan comes back as it was, and a berry\'s red stays', () => {
    const { data, w, h } = oak();
    expect(Array.from(recolour(data, w, h, 'broken_statue', set).data)).toEqual(Array.from(data));
    const bush = new Uint8ClampedArray([220, 30, 30, 255, 40, 140, 40, 255, 60, 150, 50, 255, 30, 100, 30, 255]);
    const r = recolour(bush, 2, 2, 'bush_berry', set);
    expect(Array.from(r.data.slice(0, 4))).toEqual([220, 30, 30, 255]);
  });

  it('gives the fresh cut of a stump the colour of cut wood, its rings darker, and its bark the wood ramp', () => {
    const px = new Uint8ClampedArray([248, 222, 98, 255, 246, 160, 127, 255, 60, 38, 24, 255, 120, 78, 44, 255]);
    for (const piece of ['stump', 'oak_stump']) {
      const r = recolour(px, 4, 1, piece, set);
      expect(Array.from(r.data.slice(0, 4)), piece).toEqual([...FRESH_CUT, 255]);
      const [ring, face] = [r.data[4]! / FRESH_CUT[0], r.data[5]! / FRESH_CUT[1]];
      expect(ring, piece).toBeGreaterThan(0.7);
      expect(ring, piece).toBeLessThan(0.9);
      expect(Math.abs(ring - face), piece).toBeLessThan(0.01);
      expect(Array.from(r.trunk).sort(), piece).toEqual([2, 3]);
    }
  });
  it('the dead tree stands darker than the plate\'s lightest wood: the dimmed ramp', () => {
    const { data, w, h } = oak();
    const dead = recolour(data, w, h, 'dead_tree', set).data;
    const mean = (a: Uint8ClampedArray): number => {
      let s = 0;
      for (let i = 0; i < w * h; i++) if (a[i * 4 + 3]) s += labOf(a[i * 4]!, a[i * 4 + 1]!, a[i * 4 + 2]!)[0];
      return s / (w * h - 1);
    };
    const log = recolour(data, w, h, 'log_fallen', set).data;
    expect(mean(dead)).toBeLessThan(mean(log) - 5);
  });
});

describe('the oaks\' trunks: small shifts inside one bound', () => {
  it('nine shifts, none beyond 4 L* and 5 degrees, one of them none, spread about half the painting\'s own', () => {
    expect(VARIANTS).toHaveLength(9);
    expect(VARIANTS[0]).toEqual([0, 0]);
    expect(Math.max(...VARIANTS.map((v) => Math.abs(v[0])))).toBeLessThanOrEqual(4);
    expect(Math.max(...VARIANTS.map((v) => Math.abs(v[1])))).toBeLessThanOrEqual(5);
    const sd = (xs: number[]): number => Math.sqrt(xs.reduce((s, x) => s + x * x, 0) / xs.length - (xs.reduce((s, x) => s + x, 0) / xs.length) ** 2);
    expect(sd(VARIANTS.map((v) => v[0]))).toBeGreaterThan(2);
    expect(sd(VARIANTS.map((v) => v[0]))).toBeLessThan(3);
  });

  it('the shift is chosen by place, the same every time, and all nine come up over a map', () => {
    expect(variantOf(12.34, 56.78)).toBe(variantOf(12.34, 56.78));
    const seen = new Set<number>();
    for (let x = 0; x < 40; x++) for (let y = 0; y < 40; y++) seen.add(variantOf(x * 1.37, y * 0.91));
    expect(seen.size).toBe(9);
    expect([...seen].every((v) => v >= 0 && v < 9)).toBe(true);
  });

  it('a shift changes the trunk only: leaves, alpha and the clear corner are as the base, and the trunk stays inside the wood ramp\'s reach', () => {
    const { data, w, h } = oak();
    const base = recolour(data, w, h, 'tree_oak', set);
    const oakKind = kindOf(set, 'tree_oak')!;
    expect(Array.from(shiftTrunk(base, { dL: 0, dHue: 0, chroma: 1 }, ramps.wood))).toEqual(Array.from(base.data));
    const trunk = new Set(base.trunk);
    const reach = rampBounds(ramps.wood);
    for (let v = 1; v < 9; v++) {
      const s2 = shiftTrunk(base, trunkShift(oakKind, v), ramps.wood);
      let moved = 0;
      for (let i = 0; i < w * h; i++) {
        expect(s2[i * 4 + 3]).toBe(base.data[i * 4 + 3]);
        const same = s2[i * 4] === base.data[i * 4] && s2[i * 4 + 1] === base.data[i * 4 + 1] && s2[i * 4 + 2] === base.data[i * 4 + 2];
        if (!trunk.has(i)) expect(same).toBe(true);
        else {
          if (!same) moved++;
          const L = labOf(s2[i * 4]!, s2[i * 4 + 1]!, s2[i * 4 + 2]!)[0];
          expect(L).toBeGreaterThanOrEqual(reach.L[0] - 1.5);
          expect(L).toBeLessThanOrEqual(reach.L[1] + 1.5);
        }
      }
      expect(moved).toBeGreaterThan(0);
    }
  });
});

describe('tree kinds: one signature each, apart from one another and inside the ramp', () => {
  it('names a kind for every piece that takes the painting\'s colours, and each kind exists', () => {
    for (const piece of Object.keys(BARK_PLANS)) expect(kindOf(set, piece)).toBeDefined();
    expect(set.pieces['standing_stone']).toBe('stone');
    expect(set.pieces['stone']).toBe('boulder');
    for (const lying of ['stone_small', 'rock_stones', 'rock_mossy', 'rubble']) expect(set.pieces[lying]).toBe('loose');
    expect(set.pieces['broken_statue']).toBeUndefined();
    for (const k of Object.values(set.kinds)) {
      expect(Math.abs(k.bark[0])).toBeLessThanOrEqual(14);
      expect(Math.abs(k.bark[1])).toBeLessThanOrEqual(10);
      expect(k.spread).toBeGreaterThanOrEqual(0);
      expect(k.spread).toBeLessThanOrEqual(1);
    }
  });

  it('a kind\'s own offset plus its widest variant stays within 18 L* and 10 degrees of the ramp\'s own (the oak is set down so its trunk reads in the plate oaks\' lit range)', () => {
    for (const k of Object.values(set.kinds)) for (let v = 0; v < 9; v++) {
      const { dL, dHue: dH } = trunkShift(k, v);
      expect(Math.abs(dL)).toBeLessThanOrEqual(18);
      expect(Math.abs(dH)).toBeLessThanOrEqual(10);
    }
  });

  it('the plate\'s own kinds are recorded, and the kinds with a recorded trunk sit at least KIND_GAP_MIN from one another', () => {
    const plate = set.plate!;
    expect(Object.keys(plate).sort()).toEqual(['oak', 'pine', 'snag']);
    const names = Object.keys(plate);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) expect(kindGap(plate[names[i]!]!, plate[names[j]!]!)).toBeGreaterThanOrEqual(KIND_GAP_MIN);
  });

  it('the fig\'s broad leaves come out even: two pixels of near lightness are near in colour, where the bare ramp jumps', () => {
    const w = 40;
    const h = 40;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data.set([40 + ((i * 7) % 50), 90 + ((i * 7) % 90), 40, 255], i * 4);
    const jumps = (piece: string): number => {
      const r = recolour(data, w, h, piece, set).data;
      const lab = (i: number) => labOf(r[i * 4]!, r[i * 4 + 1]!, r[i * 4 + 2]!);
      const crown = Array.from({ length: w * 20 }, (_, i) => lab(i)).sort((p, q) => p[0] - q[0]);
      return crown.slice(1).reduce((n, c, i) => n + Math.hypot(c[1] - crown[i]![1], c[2] - crown[i]![2]), 0) / crown.length;
    };
    expect(set.pieces.fig_tree).toBe('fig');
    expect(jumps('fig_tree')).toBeLessThan(jumps('tree_oak') / 3);
  });

  it('the fig\'s own ramps are the place\'s, averaged: run docs/art/reuse/painted-bark/even.py after ramps.py', () => {
    const own = set.kinds.fig!.ramps!;
    for (const k of ['leaf', 'wood'] as const) {
      expect(own[k].length).toBe(512);
      for (let s = 0; s < 512; s += 37) {
        const at = Math.floor(((s + 0.5) * ramps[k].length) / 512);
        let near = ramps[k].slice(Math.max(0, at - 40), at + 41);
        if (k === 'leaf') near = near.map((c) => ({ c, a: labOf(c[0], c[1], c[2])[1] })).sort((p, q) => p.a - q.a).slice(0, Math.ceil(near.length / 2)).map(({ c }) => c);
        for (const ch of [0, 1, 2] as const) expect(Math.abs(own[k][s]![ch] - near.reduce((n, c) => n + c[ch], 0) / near.length), `${k} ${s}`).toBeLessThan(1);
      }
    }
  });

  it('trunkMean reads a mean colour, and kindGap is 0 for the same', () => {
    const d = new Uint8ClampedArray([120, 80, 40, 255, 120, 80, 40, 255]);
    const m = trunkMean(d, Int32Array.from([0, 1]))!;
    expect(kindGap(m, m)).toBe(0);
    expect(m.L).toBeGreaterThan(30);
  });
});

describe('the standing stone in the plate\'s own stone colours', () => {
  it('is re-ranked by lightness into the stone ramp, alpha untouched, and keeps its own colours with no stone ramp', () => {
    const px = new Uint8ClampedArray([40, 40, 40, 255, 120, 120, 120, 255, 200, 200, 200, 255, 0, 0, 0, 0]);
    const r = recolour(px, 4, 1, 'standing_stone', set);
    expect(r.data[3]).toBe(255);
    expect(r.data[15]).toBe(0);
    const l = (i: number): number => labOf(r.data[i * 4]!, r.data[i * 4 + 1]!, r.data[i * 4 + 2]!)[0];
    expect(l(0)).toBeLessThan(l(1));
    expect(l(1)).toBeLessThan(l(2));
    const bare = { ...set, ramps: { leaf: set.ramps.leaf, wood: set.ramps.wood } };
    expect(Array.from(recolour(px, 4, 1, 'standing_stone', bare).data)).toEqual(Array.from(px));
  });
});

describe('the ink floor', () => {
  it('starts the lowest rank at the floor, keeps the order, and moves nothing from the knee up', () => {
    expect(liftInk(0.03, 0.17)).toBeCloseTo(0.17);
    for (let q = 0.03; q < 0.96; q += 0.01) {
      expect(liftInk(q + 0.01, 0.17)).toBeGreaterThan(liftInk(q, 0.17));
      if (q >= INK_KNEE) expect(liftInk(q, 0.17)).toBe(q);
      expect(liftInk(q, 0)).toBe(q);
      expect(liftInk(q, 0.9)).toBe(liftInk(q, INK_KNEE));
    }
  });
});

it('resumes the oak and stump in bands with the same bytes as a whole copy', () => {
  const art = oak();
  const w = art.w * 5;
  const h = art.h * 5;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = (y % art.h) * art.w * 4;
    for (let x = 0; x < w; x += art.w) data.set(art.data.subarray(row, row + art.w * 4), (y * w + x) * 4);
  }
  for (const name of ['tree_oak', 'oak_stump']) {
    const base = recolour(data, w, h, name, set);
    const colour = recolourSteps(data, w, h, name, set);
    let got = colour.next();
    expect(got.done).toBe(false);
    while (!got.done) got = colour.next();
    expect(got.value).toEqual(base);
    const shift = trunkShift(kindOf(set, name)!, 2);
    const variant = shiftTrunkSteps(got.value, shift, ramps.wood);
    let shifted = variant.next();
    expect(shifted.done).toBe(false);
    while (!shifted.done) shifted = variant.next();
    expect(shifted.value).toEqual(shiftTrunk(base, shift, ramps.wood));
  }
});
