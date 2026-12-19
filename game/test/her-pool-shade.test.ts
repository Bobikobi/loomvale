import { describe, expect, test } from 'vitest';

import { FALLOFF, type Sun } from '../src/cast';
import { HER_SHADOW, SHARE_STEPS, herSuns } from '../src/her-shadow';
import { PAINTED_POOL } from '../src/light';
import { type CasterRaster, type HerShade, bodyKeep, keepKeyOf, casterLut, casterTexel, herShade, boneOf, standsIn, liftTable, shadeLut, shadePatch, spreadShade } from '../src/pool-casters';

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
  test('the light it keeps is taken after the turn: the other lights are not raised to make up for it', () => {
    const levels = new Float32Array([0.5, 0.8]);
    const luts = [casterLut([1, 1, 1], 300), casterLut([1, 1, 1], 300)];
    const whole = casterTexel(0.8, levels, 2, luts, 1);
    const kept = casterTexel(0.8, levels, 2, luts, 1, 0, new Float32Array([1, 0]));
    // without the stronger light the texel is the weaker light's at its own level, not lifted to the stronger's
    expect(kept & 0xff).toBeLessThan(whole & 0xff);
    // share / top = 1: the weaker light at its own level 0.5
    expect(kept & 0xff).toBe(luts[0]![Math.round(0.5 * 255) * 3]);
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


describe('a skeleton\'s torch shadow keeps the gaps between its bones (a local trial, off by default)', () => {
  // a body 12 x 40, opaque everywhere; its bones are the columns 0-2 and 9-11 (legs) and every second row of the middle (ribs): the rest is dark between
  const w = 12, h = 40;
  const mask = new Uint8Array(w * h).fill(1);
  const bone = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bone[y * w + x] = x < 3 || x >= 9 || y % 2 === 0 ? 1 : 0;
  const r: CasterRaster = { x: 100, y: 100, w, h, foot: 140, mask, n: new Float32Array(w * h * 3), cx: 106, cy: 120, count: w * h };
  const below: Sun = { up: true, sx: 0, sy: 0.7, length: 0.8, alpha: 1, thick: HER_SHADOW.depth, soft: true };
  const today = herShade(r, below, mask, 1.8)!;
  test('the lever off is today\'s shadow, texel by texel', () => {
    const again = herShade(r, below, mask, 1.8, undefined, undefined)!;
    expect(again.s).toEqual(today.s);
  });
  for (const mode of ['b', 'c'] as const) {
    test(`mode ${mode}: the same box, never darker than today, lighter somewhere inside, the outer ring as today`, () => {
      const sh = herShade(r, below, mask, 1.8, undefined, { mode, bone })!;
      expect([sh.x, sh.y, sh.w, sh.h]).toEqual([today.x, today.y, today.w, today.h]);
      let lighter = 0;
      for (let i = 0; i < sh.s.length; i++) {
        expect(sh.s[i]!).toBeLessThanOrEqual(today.s[i]!);
        if (sh.s[i]! < today.s[i]!) lighter++;
      }
      expect(lighter).toBeGreaterThan(10);
      // the outer rim of the blur (the texels at the box's edge, and the first two columns/rows of the shadow's own extent) is untouched in b; c carves only inside rows' weak texels
      for (let x = 0; x < sh.w; x++) {
        expect(sh.s[x]).toBe(today.s[x]);
        expect(sh.s[(sh.h - 1) * sh.w + x]).toBe(today.s[(sh.h - 1) * sh.w + x]);
      }
    });
  }
  test('the bone mask is the opaque texels whose palest colour is bright, and none without colours', () => {
    const c = new Float32Array(w * h * 3).fill(0.05);
    for (let k = 0; k < w * h; k++) if (bone[k]) c.fill(0.8, k * 3, k * 3 + 3);
    expect(Array.from(boneOf({ w, h, mask, c })!)).toEqual(Array.from(bone));
    expect(boneOf({ w, h, mask })).toBeUndefined();
  });
});
