import { describe, expect, test } from 'vitest';

import { FALLOFF, type Sun } from '../src/cast';
import { HER_SHADOW, SHARE_STEPS, herSuns } from '../src/her-shadow';
import { PAINTED_POOL } from '../src/light';
import { type CasterRaster, type HerShade, bodyKeep, keepKeyOf, casterLut, casterTexel, herShade, standsIn, liftTable, shadeLut, shadePatch, spreadShade } from '../src/pool-casters';

// Her night shadow laid in the pool's own light (track #1204, the manager's ruling A of 12.12): her shadow takes the light that casts it away inside that light's box,
// so the near half reads as dark as the pool is bright, never as a multiply under the pool's lift.

/** A body 8 art px wide and 40 high, its feet on land row 139, standing at land x 100..107. */
const body = (lying = false): CasterRaster => {
  const w = 8, h = 40;
  const mask = new Uint8Array(w * h).fill(1);
  return { x: 100, y: 100, w, h, foot: 140, mask, n: new Float32Array(w * h * 3), cx: 104, cy: 120, count: w * h, lying };
};
/** A night light on the left, level with her: its shadow falls to the right. */
const leftSun = (alpha = 1): Sun => ({ up: true, sx: 0.8, sy: 0, length: 0.8, alpha, thick: HER_SHADOW.depth, soft: true });
const at = (s: HerShade, gx: number, gy: number) => (gx < s.x || gy < s.y || gx >= s.x + s.w || gy >= s.y + s.h ? 0 : s.s[(gy - s.y) * s.w + (gx - s.x)]!);

describe('her shade on the land\'s art grid', () => {
  test('a lying body casts none, nor an empty one', () => {
    expect(herShade(body(true), leftSun(), body().mask)).toBeUndefined();
    const empty = { ...body(), count: 0 };
    expect(herShade(empty, leftSun(), new Uint8Array(8 * 40))).toBeUndefined();
  });

  test('it lies away from the light, from her feet out, its shares in sixteenths and never over its own', () => {
    const s = herShade(body(), leftSun(0.75), body().mask)!;
    expect(s).toBeDefined();
    // away from the light: right of her feet
    expect(s.x + s.w).toBeGreaterThan(108 + 10);
    let most = 0;
    for (const v of s.s) most = Math.max(most, v);
    expect(most).toBeLessThanOrEqual(Math.round(0.75 * SHARE_STEPS));
    expect(most).toBeGreaterThan(0);
  });

  test('the near end is darker than the far end (the 12-08 fade), and the shadow meets her feet', () => {
    const s = herShade(body(), leftSun(), body().mask)!;
    const row = 139;
    // no lit gap between her feet and her shadow: her own foot columns, which only the contact band throws, are in it
    expect(at(s, 100, row)).toBeGreaterThan(0);
    const near = Math.max(...[0, 1, 2, 3, 4, 5].map((k) => at(s, 108 + Math.round(FALLOFF.bands[0].to * 0.8) + k, row)));
    const far = Math.max(...[0, 1, 2].map((k) => at(s, s.x + s.w - 6 - k, row)));
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
  });

  test('a round body (a boulder, a clipped bush) keeps its shade on its curved foot: the ground right under its side is dark', () => {
    const w = 33;
    const mask = Uint8Array.from({ length: w * w }, (_, i) => (Math.hypot((i % w) - 16, Math.floor(i / w) - 16) <= 16.2 ? 1 : 0));
    const disc: CasterRaster = { ...body(), w, h: w, foot: 100 + w, mask, n: new Float32Array(w * w * 3), cx: 116, count: mask.reduce((n, v) => n + v, 0) };
    const [round, plain] = [herShade(disc, leftSun(), mask, 0, undefined, true)!, herShade(disc, leftSun(), mask)!];
    // a column on the shade's side whose foot climbs well over the lowest row: under the plain rule its shade lies down on the lowest row and the ground right under it stays lit
    const x = 30;
    let foot = w - 1;
    while (!mask[foot * w + x]) foot--;
    expect(foot).toBeLessThan(w - 4);
    expect(at(round, 100 + x, 100 + foot + 1)).toBeGreaterThan(0);
    expect(at(plain, 100 + x, 100 + foot + 1)).toBe(0);
  });

  test('a bird casts from its ground point even with the body and lowest wing row raised', () => {
    const stand = body();
    const air = { ...stand, y: 90, h: 34, count: stand.w * 34 };
    const mask = new Uint8Array(air.count).fill(1);
    const onGround = herShade(stand, leftSun(), stand.mask, 0, stand.foot)!;
    const inFlight = herShade(air, leftSun(), mask, 0, stand.foot)!;
    expect(inFlight.y).toBe(onGround.y);
    expect(at(inFlight, stand.x, stand.foot)).toBeGreaterThan(0);
    expect(herShade(air, leftSun(), mask)!.y).toBeLessThan(inFlight.y);
  });

  test('blurred by its bands, as every shadow of the land: soft away from the ground, the same darkness on the whole', () => {
    const hard = herShade(body(), leftSun(), body().mask)!;
    const soft = herShade(body(), leftSun(), body().mask, 1.8)!;
    const sum = (x: HerShade) => x.s.reduce((t, v) => t + v, 0);
    // the shadow spreads past its hard edge, and keeps its share on the whole (within the sixteenths' rounding)
    expect(soft.w).toBeGreaterThan(hard.w);
    expect(Math.abs(sum(soft) - sum(hard)) / sum(hard)).toBeLessThan(0.15);
    // its far edge is a slope, not a step: the column past the hard end still holds some of it
    const tip = hard.x + hard.w;
    let past = 0;
    for (let y = soft.y; y < soft.y + soft.h; y++) past = Math.max(past, at(soft, tip, y));
    expect(past).toBeGreaterThan(0);
    // never a dot grid: every share is a whole sixteenth
    for (const v of soft.s) expect(v).toBeLessThanOrEqual(SHARE_STEPS);
  });
});

describe('the shade takes a share of the light the pool adds, not of its byte', () => {
  const p = PAINTED_POOL.passes;
  const lift = liftTable(p);
  const lut = shadeLut(p);
  test('no share keeps every byte; the whole share leaves no lift', () => {
    for (let b = 0; b < 256; b++) {
      expect(lut[b]).toBe(b);
      expect(lut[SHARE_STEPS * 256 + b]).toBe(0);
    }
  });
  test('half the share leaves half the added light, within a byte', () => {
    for (const b of [40, 120, 200, 255]) {
      const got = lift[lut[(SHARE_STEPS / 2) * 256 + b]!]! - 1;
      const want = (lift[b]! - 1) / 2;
      expect(Math.abs(got - want)).toBeLessThanOrEqual(lift[b]! - lift[b - 1]!);
    }
  });
});

describe('the patch: her shade in the light that casts it, every other light as it was', () => {
  // two boxes of 8 x 8 texels, their centres 4 texels apart on the map's row: box 0 grey 200, box 1 grey 100
  const size = 8;
  const grey = (v: number) => (0xff000000 | (v << 16) | (v << 8) | v) >>> 0;
  const boxes = [
    { u32: new Uint32Array(size * size).fill(grey(200)), at: [10, 10] as const },
    { u32: new Uint32Array(size * size).fill(grey(100)), at: [14, 10] as const },
  ];
  const lut = shadeLut(PAINTED_POOL.passes);
  const shade = { k: 0, x: 9, y: 9, w: 6, h: 2, s: new Uint8Array(12).fill(SHARE_STEPS) };
  const patch = shadePatch(boxes, size, [shade], lut)!;
  const px = (x: number, y: number) => patch.u32[(y - patch.y) * patch.w + (x - patch.x)]! & 0xff;

  test('it covers the shade\'s rectangle', () => {
    expect([patch.x, patch.y, patch.w, patch.h]).toEqual([9, 9, 6, 2]);
  });
  test('inside the shade the casting light is gone and the other light still lights the ground (the brighter of what is left)', () => {
    // texel (9, 9) lies in box 0 only (box 1 runs from x 10): no light left
    expect(px(9, 9)).toBe(0);
    // texel (12, 9) lies in both: box 0 taken away, box 1's 100 holds
    expect(px(12, 9)).toBe(100);
  });
  test('a light that casts no shade keeps its texels, and a texel outside every box is none', () => {
    const none = shadePatch(boxes, size, [{ ...shade, k: 1 }], lut)!;
    const at = (x: number, y: number) => none.u32[(y - none.y) * none.w + (x - none.x)]! & 0xff;
    expect(at(12, 9)).toBe(200);
    expect(shadePatch(boxes, size, [], lut)).toBeUndefined();
  });
});

describe('each shadow names the light that casts it', () => {
  test('herSuns gives the index of its light in the list', () => {
    const lights = [
      { x: 0, y: 0, radius: 400, strength: 1, held: true },
      { x: 40, y: 0, radius: 400, strength: 1, kind: 'fire' as const },
    ];
    const suns = herSuns(60, 0, lights, 1);
    expect(suns.length).toBe(1);
    expect(suns[0]!.light).toBe(1);
  });
});

describe('a heap under a light in the hand', () => {
  const fire = { x: 0, y: 0, radius: 400, strength: 1, kind: 'fire' as const };
  test('throws no shadow from the torch she holds, and the fire beside it throws the same as off any other thing', () => {
    const lights = [{ x: 90, y: 0, radius: 400, strength: 1, kind: 'torch' as const, held: true }, fire];
    const [thing, heap] = [false, true].map((h) => herSuns(60, 0, lights, 1, 8, 60, h));
    expect(thing!.map((s) => s.light).sort()).toEqual([0, 1]);
    expect(heap).toEqual(thing!.filter((s) => s.light === 1));
  });
});

describe('a footprint is no larger than what stands on it', () => {
  const fire = [{ x: 0, y: 0, radius: 400, strength: 1, kind: 'fire' as const }];
  test('a bush of 8 art px stands on 8 rows, a wide thing on the whole depth', () => {
    expect(herSuns(60, 0, fire, 1, 2, 8)[0]!.thick).toBe(8);
    expect(herSuns(60, 0, fire, 1, 2, 60)[0]!.thick).toBe(HER_SHADOW.depth);
    expect(herSuns(60, 0, fire, 1)[0]!.thick).toBe(HER_SHADOW.depth);
  });
  test('only the torch in her own hand casts from her heels', () => {
    const torch = [{ x: 3, y: 0, radius: 400, strength: 1, kind: 'torch' as const, held: true }];
    expect(herSuns(0, 0, torch, 1)[0]!.heel).toBe(true);
    expect(herSuns(60, 0, fire, 1)[0]!.heel).toBeUndefined();
  });
  test('that shadow ends at the soles, with narrower ends than its middle', () => {
    const w = 12;
    const h = 30;
    const r = { x: 100, y: 50, w, h, count: w * h, lying: false };
    const mask = new Uint8Array(w * h).fill(1);
    const block = herShade(r, leftSun(), mask)!;
    const sh = herShade(r, { ...leftSun(), heel: true }, mask)!;
    expect(block.y + block.h - 1).toBeGreaterThan(r.y + h - 1);
    expect(sh.y + sh.h - 1).toBeLessThanOrEqual(r.y + h - 1);
    const wide = (j: number): number => sh.s.subarray(j * sh.w, (j + 1) * sh.w).filter((v) => v > 0).length;
    expect(wide(sh.h - 1)).toBeLessThan(wide(sh.h >> 1));
    expect(wide(0)).toBeLessThan(wide(sh.h >> 1));
  });
});

describe('a body standing in her shadow takes it, a body in front of it keeps its own light', () => {
  // her shade of light 1: land rows 100..109, columns 200..219, the whole share
  const shade: HerShade = { x: 200, y: 100, w: 20, h: 10, s: new Uint8Array(200).fill(SHARE_STEPS) };
  // a body 4 x 4 art px at (205, 104) lit by two lights
  const piece = (foot: number) => ({ x: 205, y: 104, w: 4, h: 4, foot, mask: new Uint8Array(16).fill(1) });
  test('its feet among the rows of the shadow: the light that casts it is gone from its texels, the other light holds', () => {
    const keep = bodyKeep(piece(108), 2, [{ li: 1, sh: shade }])!;
    expect(keep).toBeDefined();
    expect(keep[0 * 2 + 1]).toBe(0);
    expect(keep[0 * 2 + 0]).toBe(1);
  });
  test('its feet in front of the shadow (nearer the viewer): it keeps its own light', () => {
    expect(bodyKeep(piece(114), 2, [{ li: 1, sh: shade }])).toBeUndefined();
    expect(standsIn(piece(114), shade)).toBe(false);
  });
  // an oak's shade behind a figure: whole down to row 105, its soft margin to row 109
  const oak: HerShade = { ...shade, s: new Uint8Array(200).fill(SHARE_STEPS, 0, 120) };
  // a deep one, rows 100..179
  const deep: HerShade = { ...shade, h: 80, s: new Uint8Array(1600).fill(SHARE_STEPS) };
  const figure = (foot: number, sole: number) => ({ ...piece(foot), sole });
  const kept = (foot: number, sh: HerShade): number => bodyKeep(figure(foot, 0), 2, [{ li: 1, sh }])?.[1] ?? 1;
  test('a figure takes no shade by its rectangle alone: about its soles there must be a share', () => {
    expect(standsIn(piece(107), oak)).toBe(true);
    expect(standsIn(figure(107, 11), oak)).toBe(false);
    expect(bodyKeep(figure(107, 11), 2, [{ li: 1, sh: oak }])).toBeUndefined();
  });
  test('a figure whose soles are in a shade takes one share on its whole body, no line across it', () => {
    // its rows 104..107 lie over the shade and under its last whole row
    const keep = bodyKeep(figure(101, 3), 2, [{ li: 1, sh: oak }])!;
    expect(new Set(keep.filter((_, i) => i % 2 === 1)).size).toBe(1);
    expect(keep[1]).toBeLessThan(1);
    expect([...new Set(keep.filter((_, i) => i % 2 === 0))]).toEqual([1]);
  });
  test('half of its feet in the shade is half the share', () => {
    expect(kept(140, deep)).toBe(0);
    expect(kept(140, { ...deep, x: 207 })).toBe(0.5);
  });
  test('a walk over a hard edge darkens it bit by bit: no more than 0.15 of the light in a picture (3 art px)', () => {
    let most = 0;
    for (let foot = 80; foot < 200; foot++) most = Math.max(most, Math.abs(kept(foot + 3, deep) - kept(foot, deep)));
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(0.15);
  });
  test('the light it keeps is taken after the turn: the other lights are not raised to make up for it', () => {
    const levels = new Float32Array([0.5, 0.8]);
    const luts = [casterLut([1, 1, 1], 300), casterLut([1, 1, 1], 300)];
    const whole = casterTexel(0.8, levels, 2, luts, 1);
    const kept = casterTexel(0.8, levels, 2, luts, 1, 0, new Float32Array([1, 0]));
    // without the stronger light the texel is the weaker light's at its own level, not lifted to the stronger's
    expect(kept & 0xff).toBeLessThan(whole & 0xff);
    // share / top is 1 but for the levels' single precision, which decides the rounding at 127.5: the weaker light at its own level 0.5
    expect(kept & 0xff).toBe(luts[0]![Math.round(0.5 * (0.8 / levels[1]!) * 255) * 3]);
  });
});

// The shade's edge spread (pool-casters.ts spreadShade) is one row pass and one column pass per band: the same shares as spreading each pixel over the 2-D Gaussian (track #1204, F: a caster in the
// torch's reach is shaded again every few frames, and this spread was most of that cost). The reference below is the earlier scatter, kept here as the proof.
describe('the shade spread is the Gaussian scatter, in fewer steps', () => {
  const reference = (a: Float32Array, band: Int8Array, w: number, h: number, blur: number): Float32Array => {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = a[y * w + x]!;
        if (v <= 0) continue;
        const sigma = FALLOFF.bands[band[y * w + x]!]!.blur * blur;
        if (sigma < 0.1) {
          out[y * w + x]! += v;
          continue;
        }
        const r = Math.ceil(3 * sigma);
        const n = 2 * r + 1;
        const k = new Float32Array(n * n);
        let sum = 0;
        for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) sum += k[(j + r) * n + i + r] = Math.exp(-(i * i + j * j) / (2 * sigma * sigma));
        for (let i = 0; i < k.length; i++) k[i]! /= sum;
        for (let j = -r; j <= r; j++) {
          const yy = y + j;
          if (yy < 0 || yy >= h) continue;
          for (let i = -r; i <= r; i++) {
            const xx = x + i;
            if (xx < 0 || xx >= w) continue;
            out[yy * w + xx]! += v * k[(j + r) * n + i + r]!;
          }
        }
      }
    }
    return out;
  };

  /** An oak (crown and trunk), a bush (a low heap) and a log (a long low bar) as shares and bands, the way herShade lays them before the spread (a different speckle in each). */
  const shapes = (kind: 'oak' | 'bush' | 'log', w: number, h: number, seed: number): { a: Float32Array; band: Int8Array } => {
    const a = new Float32Array(w * h);
    const band = new Int8Array(w * h);
    let s = seed;
    const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const inside = kind === 'oak'
          ? ((x - w / 2) / (w * 0.42)) ** 2 + ((y - h * 0.4) / (h * 0.4)) ** 2 < 1 || (Math.abs(x - w / 2) < 4 && y > h * 0.7)
          : kind === 'bush'
            ? ((x - w / 2) / (w * 0.5)) ** 2 + ((y - h * 0.6) / (h * 0.4)) ** 2 < 1
            : y > h * 0.35 && y < h * 0.8 && x > 2 && x < w - 2;
        if (!inside) continue;
        a[y * w + x] = Math.round((0.35 + 0.65 * rnd()) * SHARE_STEPS) / SHARE_STEPS;
        band[y * w + x] = Math.min(FALLOFF.bands.length - 1, Math.floor((y / h) * FALLOFF.bands.length));
      }
    }
    return { a, band };
  };

  test.each([0, 0.8, 1.8])('blur %s: every texel is the scatter\'s to a rounding of a thousandth, flips of a sixteenth counted', (blur) => {
    let texels = 0;
    let flips = 0;
    let worst = 0;
    for (const [kind, w, h, seed] of [['oak', 110, 160, 2], ['oak', 40, 60, 1], ['bush', 70, 50, 5], ['log', 120, 30, 6], ['bush', 9, 7, 3], ['log', 1, 30, 4]] as const) {
      const { a, band } = shapes(kind, w, h, seed);
      const want = reference(a, band, w, h, blur);
      const got = spreadShade(a, band, w, h, blur);
      for (let i = 0; i < want.length; i++) {
        worst = Math.max(worst, Math.abs(want[i]! - got[i]!));
        // the sixteenth a texel is stored at (herShade): a flip only where the two sit either side of a half step
        if (Math.round(Math.min(1, want[i]!) * SHARE_STEPS) !== Math.round(Math.min(1, got[i]!) * SHARE_STEPS)) flips++;
      }
      texels += want.length;
    }
    console.log(`spread vs scatter, blur ${blur}: ${texels} texels, worst difference ${worst.toExponential(2)}, sixteenth flips ${flips}`);
    expect(worst).toBeLessThan(1e-3);
    expect(flips).toBeLessThanOrEqual(Math.ceil(texels * 0.0005));
  });

  test('a band with no spread stays where it is, and an empty shade stays empty', () => {
    const band = new Int8Array(12);
    const a = new Float32Array(12);
    a[5] = 0.75;
    expect(Array.from(spreadShade(a, band, 4, 3, 0.05))).toEqual(Array.from(a));
    expect(spreadShade(new Float32Array(12), band, 4, 3, 1.8).every((v) => v === 0)).toBe(true);
  });
});

describe('a piece is keyed by the share her shadow leaves it, not by the shadow (#1204, F)', () => {
  const piece = { x: 205, y: 104, w: 4, h: 4, foot: 108, mask: new Uint8Array(16).fill(1) };
  const shadeAt = (x: number): HerShade => ({ x, y: 100, w: 20, h: 10, s: new Uint8Array(200).fill(SHARE_STEPS) });
  test('a shade that moves and still covers the whole piece leaves the same key; one that stops covering it changes it', () => {
    const key = (x: number) => keepKeyOf(bodyKeep(piece, 2, [{ li: 1, sh: shadeAt(x) }]));
    expect(key(200)).toBe(key(198));
    expect(key(200)).not.toBe('');
    // the shade's left edge now past the piece's columns: no texel is touched
    expect(key(215)).toBe('');
  });
  test('one texel of the share changing changes the key', () => {
    const a = bodyKeep(piece, 2, [{ li: 1, sh: shadeAt(200) }])!;
    const b = new Float32Array(a);
    b[5] = 0.5;
    expect(keepKeyOf(a)).not.toBe(keepKeyOf(b));
    expect(keepKeyOf(undefined)).toBe('');
  });
});
