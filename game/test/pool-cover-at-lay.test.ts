/**
 * May the covers move from a body's lighting to its laying (track #1204, the hollow night)? A body lit with nothing in front of it, and then cleared where its covers lie (`coverCaster`), must be
 * the body lit under those covers, texel for texel: then a thing that moves in front of a piece needs no light of the piece made again. Run through the pool's own `fillCaster`.
 */
import { describe, expect, it, vi } from 'vitest';
import type { PoolCaster } from '../src/painted-pool';
import { poolRadiusArt } from '../src/light';
import { type CasterLight, type CasterRaster, type HerShade, type SheetMaps, casterKey, casterLut, coloursOf, coverCaster } from '../src/pool-casters';
import { SHARE_STEPS } from '../src/her-shadow';
import { gradeTopOf } from '../src/grade-shader';
import { H, W, maps, rig, viewAt } from './helpers/pool-rig';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const ART = 4;
const BASE = [0.2, 0.22, 0.35];
const GAINS = [[2.4, 1.7, 0.9], [1.6, 1.3, 0.8]];
type Lit = { raster?: CasterRaster; u32: Uint32Array; w: number };
type Fill = (c: number, cs: PoolCaster, place: string, lights: string, all: readonly CasterLight[], luts: readonly Uint8Array[], base: readonly number[], top: unknown, ox: number, oy: number, shades: readonly { li: number; sh: HerShade }[], baseKey?: string) => Lit | undefined;

/** The body at (70, 55) world px: its feet at (300, 280) art px of the land. A lamp stands behind its shoulder, and she holds a light in front of it. */
const view = viewAt(70, 55);
const LIGHTS: CasterLight[] = [
  { x: 330, y: 262, R: poolRadiusArt(), held: false, high: 40 },
  { x: 272, y: 300, R: poolRadiusArt() * 0.8, held: true, hand: { high: 20, ahead: 4 } },
];
const colours = (() => {
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) rgba.set([60 + ((i * 13) % 190), 50 + ((i * 7) % 170), 40 + ((i * 3) % 150), 255], i * 4);
  return coloursOf(rgba, W * H)!;
})();
const box = (x0: number, y0: number, x1: number, y1: number) => new Uint8Array(W * H).map((_, i) => (i % W >= x0 && i % W < x1 && i >= y0 * W && i < y1 * W ? 1 : 0));

const cover = (key: string, x: number, y: number, flipX = false) => ({ key: `${key}@${x},${y}`, view: { ...viewAt(x, y), flipX }, alpha: maps.alpha, aw: W, ah: H });
/** the same cover as a page's own pixels give it: four bytes a pixel, the alpha the last */
const rgbaCover = (x: number, y: number) => ({ ...cover('rgba', x, y), alpha: new Uint8Array(W * H * 4).map((_, i) => (i % 4 === 3 ? maps.alpha[i >> 2]! : 0)), step: 4 as const });
const COVERS: Record<string, PoolCaster['covers']> = {
  'one over its side': [cover('her', 75, 57)],
  'two, one flipped, off the art grid': [cover('her', 65.4, 58.3, true), cover('walker', 76.1, 50.2)],
  'one read from the page, over its feet': [rgbaCover(71.3, 64)],
  'one over nearly all of it': [cover('bush', 70.25, 55.25)],
};
const shade: HerShade = { x: 285, y: 250, w: 30, h: 50, s: new Uint8Array(30 * 50).map((_, i) => i % (SHARE_STEPS + 1)) };
const glass = box(14, 8, 26, 22);
const glow = box(18, 12, 22, 16);

const CASES: Record<string, { cs: Partial<PoolCaster>; maps?: Partial<SheetMaps>; shades?: { li: number; sh: HerShade }[]; grade?: boolean }> = {
  'a body with no colours known': { cs: {} },
  'a body with its colours, under the evening\'s grade': { cs: {}, maps: { colours }, grade: true },
  'a person with a night twin': { cs: { lift: 1.6 }, maps: { colours } },
  'a painted piece, its rim left the ground\'s': { cs: { steady: true, rest: 'standing' }, maps: { colours, full: true } },
  'a painted piece in parts, one of them casting nothing': { cs: { steady: true, rest: 'standing', built: true, view: { ...view, castless: [[0, 0, 39, 15]] } }, maps: { colours, full: true } },
  'a body standing in a shadow': { cs: {}, maps: { colours }, shades: [{ li: 0, sh: shade }] },
  'a painted piece standing in two shadows': { cs: { steady: true }, maps: { colours, full: true }, shades: [{ li: 0, sh: shade }, { li: 1, sh: { ...shade, x: 278, y: 262 } }] },
  'a lamp\'s post with its lit glass and its flame': { cs: { steady: true, post: true }, maps: { colours, full: true, glass, glow } },
  'a fire\'s ring of stones, lying': { cs: { view: { ...view, lying: true } }, maps: { colours, glow } },
};

function lit(cs: PoolCaster, k: (typeof CASES)[string], at = LIGHTS): Lit {
  const { pool } = rig();
  const p = pool as unknown as { fillCaster: Fill; glassLit: unknown[] };
  p.glassLit = [{ tint: [1, 0.744, 0.385], burn: 1 }, { tint: [1, 0.8, 0.5], burn: 1 }];
  const n = Math.ceil(255 * 2) + 1;
  const grade = { k: 1, gamma: 1.1, contrast: 1.2, sat: 1.1, pool: 0, mat: [1.1, 0, 0, 0, 1, 0, 0, 0, 0.9], shadow: [0.9, 1, 1.1], light: [1.1, 1, 0.9], hue: [0, 0, 0], chroma: [1, 1, 1], water: [1, 1, 1] };
  const top = k.grade ? gradeTopOf(grade as unknown as Parameters<typeof gradeTopOf>[0], 1) : undefined;
  const ct = p.fillCaster(0, cs, casterKey(cs.key, cs.view, cs.covers, ART, 0, 0), 'lights', at, GAINS.map((g) => casterLut(g, n)), BASE, top, 0, 0, k.shades ?? [], 'base');
  expect(ct).toBeDefined();
  return ct!;
}

describe('covers taken out of a body after it was lit', () => {
  for (const [name, k] of Object.entries(CASES)) {
    for (const [how, covers] of Object.entries(COVERS)) {
      it(`${name}: ${how}`, () => {
        // a post is lit as its own by the lamp at its foot
        const lights = k.cs.post ? [{ ...LIGHTS[0]!, x: 300, y: 280 }, LIGHTS[1]!] : LIGHTS;
        const cs: PoolCaster = { key: 'body#0', view, maps: { ...maps, ...k.maps } as SheetMaps, ...k.cs };
        const under = lit({ ...cs, covers }, k, lights);
        const after = lit(cs, k, lights);
        const r = after.raster!;
        const whole = r.mask.slice(0, r.w * r.h);
        const taken = coverCaster(r, covers!, ART, 0, 0);
        expect(taken).toBeGreaterThan(50);
        let cleared = 0;
        let left = 0;
        const got = after.u32.slice();
        for (let j = 0; j < r.h; j++) {
          for (let i = 0; i < r.w; i++) {
            const at = j * after.w + i;
            if (whole[j * r.w + i] && !r.mask[j * r.w + i]) {
              if (got[at]) cleared++;
              got[at] = 0;
            } else if (got[at]) left++;
          }
        }
        // the covers lie over texels that were lit, and some of the body stays: else nothing is asked here
        expect(cleared).toBeGreaterThan(20);
        expect(left).toBeGreaterThan(0);
        expect([under.w, under.raster!.x, under.raster!.y]).toEqual([after.w, r.x, r.y]);
        expect(under.u32.findIndex((v, i) => v !== got[i])).toBe(-1);
      });
    }
  }

  it('would find a light that read the covers: a body lit from the uncovered part alone differs', () => {
    const cs: PoolCaster = { key: 'body#0', view, maps: { ...maps, colours } as SheetMaps };
    const covers = COVERS['one over its side']!;
    const half = { ...maps, colours, alpha: maps.alpha.map((a, i) => (i % W < W / 2 ? a : 0)) } as SheetMaps;
    const whole = lit(cs, { cs: {} });
    const cut = lit({ ...cs, maps: half, covers }, { cs: {} });
    let differ = 0;
    for (let i = 0; i < cut.u32.length; i++) if (cut.u32[i] && cut.u32[i] !== whole.u32[i]) differ++;
    expect(differ).toBeGreaterThan(0);
  });
});
