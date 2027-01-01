import { readFileSync } from 'node:fs';
import { SQUASH } from '../src/ring';
import { describe, expect, test } from 'vitest';

import { gradeAt, gradeTop, gradeTopOf } from '../src/grade-shader';
import lightTables from '../src/painted-light.json';

import { FLAME_LEVELS, bodyHigh, bodyMean, PAINTED_LIGHTS, PAINTED_POOL, flameLevel, lightNow, paintedPoolTexel, poolRadiusArt, poolSmoothLevel, poolTexelValue } from '../src/light';
import { join } from 'node:path';

import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { withinReach } from '../src/pool-casters';
import { sharedTable } from '../src/sheet-colours';
import { type CasterLight, type CasterView, poolLevelAt, type SheetMaps, KNEE, bodiesInReach, casterKey, casterShadeHeight, casterSlots, coloursNear, coloursOf, coloursSteps, casterLut, casterTexel, coverCaster, bodyTexels, flameBase, glassTexel, warmerTexel, kneeTexel, liftTable, lightBody, lightCaster as lightRaw, rasterCaster, outOfReach, readyLights, rimOf, steadyCoverKey, steadyKeyFor, steadyLights, LYING_PIECES } from '../src/pool-casters';
import { CONTACT, type CasterRaster, type ContactShade, contactFeet, contactFoot, contactShade } from '../src/pool-casters';
import { washVeil } from '../src/rain';
import { type PieceStand, lightRows, lowestRow } from '../src/painted-stand';

/** how many times laying a body's raster lighting it may take (the timing test below): 14 to 18 measured on 13.12 (lit 1.3 to 2.5 ms); the trial's every-box refill was about four times today's light, near 60 */
const RATIO_BAR = 40;
const lightCaster = (r: ReturnType<typeof rasterCaster>, k: number, lights: CasterLight[], levels: Float32Array) => lightRaw(r, k, readyLights(r, lights), levels);

/** A sheet of one `w` x `h` frame, every pixel opaque where `solid` says so, every normal `n` (right, up, toward the viewer), or `n` of the map's pixel (half the sheet's). */
function sheet(w: number, h: number, n: [number, number, number] | ((mx: number, my: number) => [number, number, number]), solid = (_x: number, _y: number) => true): SheetMaps {
  const nw = Math.ceil(w / 2);
  const nh = Math.ceil(h / 2);
  const normal = new Uint8ClampedArray(nw * nh * 4);
  for (let i = 0; i < nw * nh; i++) {
    const v = typeof n === 'function' ? n(i % nw, Math.floor(i / nw)) : n;
    normal[i * 4] = Math.round((v[0] + 1) * 127.5);
    normal[i * 4 + 1] = Math.round((v[1] + 1) * 127.5);
    normal[i * 4 + 2] = Math.round((v[2] + 1) * 127.5);
    normal[i * 4 + 3] = 255;
  }
  const alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) alpha[y * w + x] = solid(x, y) ? 255 : 0;
  return { normal, nw, nh, alpha, aw: w, ah: h };
}

/** A body of `w` x `h` art px standing with its feet at (fx, fy) art px of the land, its sheet at one sheet pixel an art pixel. */
const view = (w: number, h: number, fx: number, fy: number, flipX = false) => ({ bx: (fx - w / 2) / 4, by: (fy - h) / 4, bw: w / 4, bh: h / 4, cutX: 0, cutY: 0, cutW: w, cutH: h, flipX, footY: fy / 4 });

describe('the pool under a lit body is a smooth slope (#1204)', () => {
  const R = poolRadiusArt();
  test('full at the core, none at the edge and beyond, never rising outward', () => {
    expect(poolSmoothLevel(0, R)).toBe(1);
    expect(poolSmoothLevel(R, R)).toBe(0);
    expect(poolSmoothLevel(R * 2, R)).toBe(0);
    let last = 1;
    for (let d = 0; d <= R; d += 0.25) {
      const v = poolSmoothLevel(d, R);
      expect(v).toBeLessThanOrEqual(last + 1e-9);
      expect(v).toBeGreaterThanOrEqual(0);
      last = v;
    }
  });

  test('it keeps the rings\' light: across each ring its mean is within 0.05 of the ground\'s round the same circle (the ground is smooth too since night-pool-smooth)', () => {
    const { edges } = PAINTED_POOL;
    const c = R + 4;
    let from = 0;
    for (let i = 0; i < edges.length; i++) {
      const to = edges[i]! * R;
      let smooth = 0;
      let stepped = 0;
      let n = 0;
      for (let d = Math.ceil(from); d < to; d++) {
        smooth += poolSmoothLevel(d + 0.5, R);
        // the ground's level round the whole circle at this distance (light.ts paintedPoolTexel), read on the art grid
        let round = 0;
        for (let k = 0; k < 64; k++) {
          const th = (k / 64) * 2 * Math.PI;
          round += paintedPoolTexel(Math.floor(c + (d + 0.5) * Math.cos(th)), Math.floor(c + (d + 0.5) * SQUASH * Math.sin(th)), c, R);
        }
        stepped += round / 64;
        n++;
      }
      expect(Math.abs(smooth - stepped) / n).toBeLessThan(0.05);
      from = to;
    }
  });
});

describe('a body laid on the land\'s art grid (#1204)', () => {
  test('its opaque pixels are the sheet\'s, and a flipped body faces its normals the other way', () => {
    const maps = sheet(8, 16, [0.6, 0, 0.8], (x) => x < 4);
    const r = rasterCaster(view(8, 16, 100, 200), maps, 4, 0, 0);
    expect(r.w).toBe(9);
    expect(r.count).toBe(4 * 16);
    const k = r.mask.indexOf(1);
    expect(r.n[k * 3]).toBeCloseTo(0.6, 1);
    const f = rasterCaster(view(8, 16, 100, 200, true), maps, 4, 0, 0);
    expect(f.count).toBe(4 * 16);
    const kf = f.mask.indexOf(1);
    // the opaque half now lies on the right, its normals facing left
    expect(kf % f.w).toBeGreaterThanOrEqual(4);
    expect(f.n[kf * 3]).toBeCloseTo(-0.6, 1);
  });
});

describe('a lit body turns toward the light (#1204, pick C)', () => {
  const light = (x: number, y: number, held = false): CasterLight => ({ x, y, R: poolRadiusArt(), held });
  const levels = new Float32Array(4);
  const at = (r: ReturnType<typeof rasterCaster>, i: number, j: number) => j * r.w + i;

  /** A body whose left half faces left and right half faces right (both a little toward the viewer). */
  const split = () => {
    const maps = sheet(20, 50, [0, 0, 1]);
    for (let y = 0; y < 25; y++) {
      for (let x = 0; x < 10; x++) {
        const q = (y * 10 + x) * 4;
        maps.normal[q] = Math.round(((x < 5 ? -0.7 : 0.7) + 1) * 127.5);
        maps.normal[q + 2] = Math.round((0.714 + 1) * 127.5);
      }
    }
    return rasterCaster(view(20, 50, 100, 200), maps, 4, 0, 0);
  };

  test('a side that faces a light beside the body takes more than a side that faces away', () => {
    const r = split();
    const fire = [light(140, 200)];
    expect(lightCaster(r, at(r, 16, 25), fire, levels)).toBeGreaterThan(lightCaster(r, at(r, 3, 25), fire, levels) * 1.3);
  });

  test('a light behind her and to one side still turns the body: the edge that faces it takes more than the edge that faces away', () => {
    // a fire behind the body (north) and to the left
    const r = split();
    const fire = [light(70, 150)];
    const left = lightCaster(r, at(r, 3, 25), fire, levels);
    const right = lightCaster(r, at(r, 16, 25), fire, levels);
    expect(left).toBeGreaterThan(right * 1.3);
  });

  test('copies plain light back to each caller before the next texel uses the scratch', () => {
    const r = split();
    const fire = [light(140, 200)];
    const first = { top: 0, share: 0 };
    const second = { top: -1, share: -1 };
    const k = at(r, 16, 25);
    const share = lightRaw(r, k, readyLights(r, fire), levels, first);
    expect(first.top).toBeGreaterThan(0);
    expect(first.share).toBe(share);
    const saved = { ...first };
    lightRaw(r, at(r, 3, 25), readyLights(r, []), levels, second);
    expect(second).toEqual({ top: 0, share: 0 });
    expect(first).toEqual(saved);
  });

  test('on the whole the body keeps the pool\'s light: its mean share is within 15% of the mean smooth level a body with no map takes over the same pixels (the cap `high` 1.5 clips the bright side a little more than 2 did: 12%, lightBody scales the rest)', () => {
    const r = rasterCaster(view(20, 50, 100, 200), sheet(20, 50, [0.4, 0.3, 0.866]), 4, 0, 0);
    // the pool lies at the camera's slant (SQUASH): a light d art px of ground before or behind the feet (row 200) stands d x SQUASH from them on screen
    for (const fire of [[light(140, 200)], [light(100, 200 + 40 * SQUASH)], [light(70, 200 - 50 * SQUASH)], [light(100, 200 - 40 * SQUASH, true)]]) {
      const ready = readyLights(r, fire);
      let sum = 0;
      let flat = 0;
      for (let k = 0; k < r.w * r.h; k++) {
        if (!r.mask[k]) continue;
        sum += lightRaw(r, k, ready, levels);
        flat += levels[0]!;
      }
      expect(Math.abs(sum - flat) / flat).toBeLessThan(0.15);
    }
  });

  test('a light beside a round body turns it smoothly: brighter step by step toward the light, no seam down the middle where the normal crosses it', () => {
    // a cylinder standing up: across its 40 art px the normal swings from facing left to facing right
    const r = rasterCaster(view(40, 80, 100, 200), sheet(40, 80, (mx) => { const t = (mx + 0.5) / 20 * 2 - 1; return [t, 0, Math.sqrt(1 - t * t)]; }), 4, 0, 0);
    for (const fire of [[light(190, 195)], [light(190, 170)]]) {
      const ready = readyLights(r, fire);
      const row = Array.from({ length: 40 }, (_, x) => lightRaw(r, at(r, x, 40), ready, levels));
      const top = Math.max(...row);
      for (let x = 1; x < 40; x++) {
        expect(row[x]!).toBeGreaterThanOrEqual(row[x - 1]! - 1e-9);
        expect(row[x]! - row[x - 1]!).toBeLessThan(0.12 * top);
      }
      expect(row[39]!).toBeGreaterThan(row[0]! * 1.5);
    }
  });

  test('what stands in front of a lit body keeps the ground\'s light: its opaque pixels are taken out of the body, its clear ones are not', () => {
    const r = rasterCaster(view(20, 50, 100, 200), sheet(20, 50, [0.4, 0.3, 0.866]), 4, 0, 0);
    const before = r.count;
    // a bush 12 art px wide over the body's lower left: its left half opaque, its right half clear (flipped, the opaque half lands on its right, 94..100)
    const alpha = new Uint8Array(12 * 20);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 6; x++) alpha[y * 12 + x] = 255;
    const bush = { view: { bx: 88 / 4, by: 185 / 4, bw: 12 / 4, bh: 20 / 4, cutX: 0, cutY: 0, cutW: 12, cutH: 20, flipX: false }, alpha, aw: 12, ah: 20 };
    const taken = coverCaster(r, [bush], 4, 0, 0);
    // the body's x runs 90..110, the bush's opaque half 88..94: 4 columns of the body, 15 rows of it (185..200)
    expect(taken).toBe(4 * 15);
    expect(r.mask[at(r, 1, 40)]).toBe(0);
    expect(r.mask[at(r, 5, 40)]).toBe(1);
    expect(r.mask[at(r, 1, 30)]).toBe(1);
    const flipped = rasterCaster(view(20, 50, 100, 200), sheet(20, 50, [0.4, 0.3, 0.866]), 4, 0, 0);
    expect(coverCaster(flipped, [{ ...bush, view: { ...bush.view, flipX: true } }], 4, 0, 0)).toBe(6 * 15);
    // a window of the painting reads its alpha out of RGBA pixels
    const rgba = new Uint8ClampedArray(12 * 20 * 4);
    for (let i = 0; i < 12 * 20; i++) rgba[i * 4 + 3] = alpha[i]!;
    const again = rasterCaster(view(20, 50, 100, 200), sheet(20, 50, [0.4, 0.3, 0.866]), 4, 0, 0);
    expect(coverCaster(again, [{ ...bush, alpha: rgba, step: 4 }], 4, 0, 0)).toBe(4 * 15);
    expect(before).toBe(20 * 50);
  });

  test('the light falls off across the body: the near side of a flat card takes more than the far side', () => {
    const r = rasterCaster(view(20, 50, 100, 200), sheet(20, 50, [0, 0, 1]), 4, 0, 0);
    const fire = [light(140, 200)];
    expect(lightCaster(r, at(r, 18, 25), fire, levels)).toBeGreaterThan(lightCaster(r, at(r, 1, 25), fire, levels));
  });

  test('no light, no share; a body far outside every pool takes none', () => {
    const r = rasterCaster(view(20, 50, 100, 200), sheet(20, 50, [0, 0, 1]), 4, 0, 0);
    expect(lightCaster(r, at(r, 10, 25), [], levels)).toBe(0);
    expect(lightCaster(r, at(r, 10, 25), [light(1000, 1000)], levels)).toBe(0);
  });

  test('a body that glows takes its own light as bright on the head as on the legs, and any other body still loses it with height', () => {
    const r = rasterCaster(view(20, 62, 100, 200), sheet(20, 62, [0, 0, 1]), 4, 0, 0);
    const own: CasterLight[] = [{ x: 100, y: 200, R: 75, held: false, skin: true }];
    const level = (glows: boolean, up: number): number => {
      const ready = readyLights(r, own, false, undefined, glows);
      const out = new Float32Array(1);
      const k = (r.foot - up - r.y) * r.w + (100 - r.x);
      const share = lightRaw(r, k, ready, out);
      return Math.min(share, out[0]!);
    };
    expect(level(true, 58)).toBeGreaterThan(0.8);
    expect(Math.abs(level(true, 58) - level(true, 10))).toBeLessThan(0.15);
    expect(level(false, 58)).toBeLessThan(0.2);
  });

  test('the glow of a short, narrow body reaches its head too', () => {
    const r = rasterCaster(view(8, 20, 100, 200), sheet(8, 20, [0, 0, 1]), 4, 0, 0);
    const ready = readyLights(r, [{ x: 100, y: 200, R: 75, held: false, skin: true }], false, undefined, true);
    for (const up of [1, 10, 18]) expect(lightRaw(r, (r.foot - up - r.y) * r.w + (100 - r.x), ready, new Float32Array(1))).toBeGreaterThan(0.5);
  });

  test('a figure-sized body under three lights is lit in a few times what laying its raster takes (the trial refilled every box: +6 ms)', () => {
    // a wall-clock bar flakes on a loaded machine (3 ms failed at load 20 and passed alone, 13.12): the light is judged against a baseline timed in the same run, laying the same body's
    // raster, which every body that moves pays anyway. The frame's own cost in ms is measured in the game (the refill bar of track #1204: frame p90 with and without the casters)
    const v = view(40, 80, 100, 200);
    const maps = sheet(40, 80, [0.3, 0.2, 0.93]);
    const r = rasterCaster(v, maps, 4, 0, 0);
    const lights = [light(100, 160, true), light(150, 205), light(60, 190)];
    const ready = readyLights(r, lights);
    for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) lightRaw(r, k, ready, levels);
    // the best of 30 of each, interleaved: a machine busy with other work stretches a run, never shortens one, and both runs share the same moments
    let lit = Infinity;
    let base = Infinity;
    for (let rep = 0; rep < 30; rep++) {
      const t0 = performance.now();
      rasterCaster(v, maps, 4, 0, 0, r);
      const t1 = performance.now();
      const now = readyLights(r, lights);
      for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) lightRaw(r, k, now, levels);
      const t2 = performance.now();
      base = Math.min(base, t1 - t0);
      lit = Math.min(lit, t2 - t1);
    }
    // a coarse timer can read the raster as 0 ms: the baseline is floored at a twentieth of a ms, and a loose ceiling in ms stays beside the ratio
    expect(lit / Math.max(base, 0.05)).toBeLessThan(RATIO_BAR);
    expect(lit).toBeLessThan(50);
  });
});

describe('a lit body takes each light\'s colour at that light\'s own level (review of #1213)', () => {
  // two lights of plain colours, linear in the share: a red one and a blue one, up to twice the core
  const MAX = 2;
  const lut = (c: number) => {
    const t = new Uint8Array((Math.ceil(255 * MAX) + 1) * 3);
    for (let i = 0; i * 3 < t.length; i++) t[i * 3 + c] = Math.min(255, i);
    return t;
  };
  const luts = [lut(0), lut(2)];
  const rgb = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff];

  test('a light that barely reaches a body in another light\'s core gives its faint colour there, not its core\'s', () => {
    const levels = new Float32Array([1, 0.1]);
    const [r, , b] = rgb(casterTexel(1, levels, 2, luts, MAX));
    expect(r).toBe(255);
    expect(b).toBe(26);
  });

  test('the body\'s turn toward or away from the light scales every light by the same factor', () => {
    const levels = new Float32Array([0.8, 0.4]);
    // the pixel takes 0.6 where the brightest level is 0.8: three quarters of each
    const [r, , b] = rgb(casterTexel(0.6, levels, 2, luts, MAX));
    expect(r).toBe(153);
    expect(b).toBe(77);
  });

  test('no light reaching the pixel leaves it dark and opaque; a light past its reach adds nothing', () => {
    expect(casterTexel(0, new Float32Array([0, 0]), 2, luts, MAX) >>> 0).toBe(0xff000000);
    const [r, , b] = rgb(casterTexel(0.5, new Float32Array([0.5, 0]), 2, luts, MAX));
    expect(r).toBe(128);
    expect(b).toBe(0);
  });
});

describe('the bodies a light reaches, back to front (#1204, the animals)', () => {
  const body = (x: number, y: number, depth: number, w = 16, h = 16) => ({ x, y, w, h, depth });
  test('a body inside a pool is lit, one far outside every pool is not, and the order is by depth whatever the list\'s', () => {
    const lights = [{ x: 100, y: 100, kind: 'fire' as const }];
    const near = body(90, 90, 120);
    const behind = body(110, 80, 96);
    const far = body(1000, 1000, 50);
    expect(bodiesInReach([near, far, behind], lights, 4)).toEqual([behind, near]);
  });
  test('the reach is the light\'s widest flicker: a body just inside it is lit, just outside it is not', () => {
    const R = lightNow(PAINTED_LIGHTS.fire, FLAME_LEVELS).radius / 4;
    const lights = [{ x: 0, y: 0, kind: 'fire' as const }];
    expect(bodiesInReach([body(R - 1, -8, 1)], lights, 4)).toHaveLength(1);
    expect(bodiesInReach([body(R + 1, -8, 1)], lights, 4)).toHaveLength(0);
  });
});

describe('a long body close to a light keeps the pool\'s light on the whole (#1204, the animals)', () => {
  const light = (x: number, y: number): CasterLight => ({ x, y, R: poolRadiusArt(), held: false });
  // a wolf's side: 96 x 48 art px, its normal a dome over an ellipse
  const dome = (mx: number, my: number): [number, number, number] => {
    const u = ((mx + 0.5) / 48) * 2 - 1;
    const v = ((my + 0.5) / 24) * 2 - 1;
    const z = Math.sqrt(Math.max(0.05, 1 - u * u - v * v));
    const l = Math.hypot(u, -v, z);
    return [u / l, -v / l, z / l];
  };
  const inside = (x: number, y: number) => ((x + 0.5) / 48 - 1) ** 2 + ((y + 0.5) / 24 - 1) ** 2 <= 1;
  const r = rasterCaster(view(96, 48, 200, 200), sheet(96, 48, dome, inside), 4, 0, 0);
  // the fire 48 art px beside it, behind it and in front of it
  const fires = { beside: light(110, 190), behind: light(200, 152), front: light(200, 248) };
  const means = (fire: CasterLight, built = false) => {
    const ready = readyLights(r, [fire]);
    const lv = new Float32Array(1);
    let raw = 0;
    let flat = 0;
    for (let k = 0; k < r.w * r.h; k++) {
      if (!r.mask[k]) continue;
      raw += lightRaw(r, k, ready, lv);
      flat += lv[0]!;
    }
    const b = lightBody(r, ready, undefined, 1, built);
    let kept = 0;
    for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) kept += b.share[k]!;
    // raw: the shares as lightCaster gives them, which drift from the pool's level (+38% beside here); kept: after lightBody's scale
    return { raw: raw / flat - 1, kept: kept / flat - 1 };
  };
  for (const [where, fire] of Object.entries(fires)) {
    test(`with the light ${where}, its mean share is CASTER_LIGHT.mean of the mean pool level under it, within 1%`, () => {
      expect(Math.abs(means(fire).kept - (bodyMean() - 1))).toBeLessThan(0.01);
    });
  }
  test('a built thing of the painting takes the pool whole, as the wall beside it, and its side toward the lamp may go past a living body\'s cap', () => {
    for (const fire of Object.values(fires)) expect(Math.abs(means(fire, true).kept)).toBeLessThan(0.01);
    const ready = readyLights(r, [fires.beside]);
    const [living, built] = [false, true].map((b) => lightBody(r, ready, undefined, 1, b));
    for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) expect(built!.share[k]!).toBeGreaterThanOrEqual(living!.share[k]!);
    expect([bodyMean(1, true), bodyHigh(true), bodyHigh()]).toEqual([1, 2, 1.5]);
  });
  test('the scale only moves the whole: the side facing the light stays brighter than the side facing away', () => {
    const b = lightBody(r, readyLights(r, [fires.beside]));
    const row = 24 * r.w;
    let first = -1;
    let last = -1;
    for (let i = 0; i < r.w; i++) {
      if (!r.mask[row + i]) continue;
      if (first < 0) first = i;
      last = i;
    }
    expect(b.share[row + first + 2]!).toBeGreaterThan(b.share[row + last - 2]!);
  });
});

describe('a lit body keeps the light\'s colour past the core (#1204, the animals)', () => {
  // a fire's gain on a night ground (the west bank at 22:00): red is full at the core
  const gain = [0.994, 0.597, 0.109];
  const steps = Math.ceil(255 * 2) + 1;
  const lut = casterLut(gain, steps);
  const at = (f: number) => [0, 1, 2].map((c) => lut[Math.round(f * 255) * 3 + c]!);
  test('up to the share where red is full it is the box\'s own colour', () => {
    for (const f of [0.25, 0.5, 0.75, 1]) {
      const v = poolTexelValue(Math.round(f * 255) / 255, false);
      expect(at(f)).toEqual(gain.map((g) => Math.round(255 * Math.min(1, v * g))));
    }
  });
  test('past it the colour holds: green over red and blue over red stay as at the core, not rising toward yellow', () => {
    const core = at(1.15);
    for (const f of [1.3, 1.6, 2]) {
      const c = at(f);
      expect(c[0]).toBe(255);
      expect(Math.abs(c[1]! / c[0]! - core[1]! / core[0]!)).toBeLessThan(0.02);
      expect(Math.abs(c[2]! / c[0]! - core[2]! / core[0]!)).toBeLessThan(0.02);
    }
  });
});

describe('a lit body keeps its texture while nothing it hangs on moves', () => {
  const view = { bx: 10.1, by: 20.1, bw: 12, bh: 8, cutX: 0, cutY: 0, cutW: 48, cutH: 32, flipX: false, footY: 28 };
  const key = (v: CasterView = view, frame = 'wolf#0#0', covers: { key: string }[] = []) => casterKey(frame, v, covers, 4, 0, 0);

  test('the covers\' keys follow the place, each after a plus, in their order, and none adds nothing', () => {
    const bare = key();
    expect(key(view, 'wolf#0#0', [{ key: 'bush#0#0@1,2,3,4' }, { key: 'grass' }])).toBe(`${bare}+bush#0#0@1,2,3,4+grass`);
    expect(key(view, 'wolf#0#0', [])).toBe(bare);
    expect(bare.endsWith('+')).toBe(false);
  });

  test('the same frame in the same art pixel gives the same key, a step under an art pixel too', () => {
    expect(key()).toBe(key({ ...view }));
    expect(key({ ...view, bx: 10.2, footY: 28.05 })).toBe(key());
  });

  test('a flying body keeps its key while its ground point moves less than an art pixel, and changes it at one', () => {
    const fly = { ...view, groundX: 14.1 };
    expect(key({ ...fly, groundX: 14.2 })).toBe(key(fly));
    expect(key({ ...fly, groundX: 14.4 })).not.toBe(key(fly));
  });

  test('a flying body is shaded from its own height, not the height it is lifted to', () => {
    expect(casterShadeHeight({}, 28, 20, 8)).toBe(8);
    expect(casterShadeHeight({}, 28, 12, 16)).toBe(16);
    expect(casterShadeHeight({ groundX: 14 }, 28, 12, 8)).toBe(8);
  });

  test('a new frame, an art pixel of travel or a new cover in front gives a new key', () => {
    expect(key(view, 'wolf#1#0')).not.toBe(key());
    expect(key({ ...view, bx: 10.35 })).not.toBe(key());
    expect(key({ ...view, by: 20.35, footY: 28.25 })).not.toBe(key());
    expect(key(view, 'wolf#0#0', [{ key: 'her#3#0@12,30' }])).not.toBe(key());
  });
});

describe('nothing in the pool passes white, flat or mapped, before the grade or after it (#1204, 4b)', () => {
  const passes = PAINTED_POOL.passes;
  const lift = liftTable(passes);
  const base = [0.17315, 0.19546, 0.39625];
  const texel = (r: number, g: number, b: number) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  const bytes = (t: number) => [t & 0xff, (t >>> 8) & 0xff, (t >>> 16) & 0xff] as const;
  const shown = (t: number, c: ArrayLike<number>) => bytes(t).map((b, i) => c[i]! * base[i]! * lift[b]!);
  const pale = new Float32Array([0.95, 0.9, 0.85]);
  const fur = new Float32Array([0.47, 0.35, 0.21]);
  const evening = gradeAt((lightTables.worlds as unknown as Record<string, { rows: { minute: number }[] }>).river!.rows as never, 22 * 60);

  test('a dim pixel keeps its texel; a pale one at the fire\'s core rolls off under the top', () => {
    const low = texel(40, 40, 30);
    expect(kneeTexel(low, fur, 0, base, lift, passes)).toBe(low);
    const core = texel(255, 230, 120);
    expect(Math.max(...shown(core, pale))).toBeGreaterThan(1);
    const held = kneeTexel(core, pale, 0, base, lift, passes);
    expect(Math.max(...shown(held, pale))).toBeLessThanOrEqual(KNEE.top + 0.01);
    expect(Math.max(...shown(held, pale))).toBeGreaterThan(KNEE.from);
  });

  test('the hue holds: every channel\'s light is scaled by one factor, and no lift drops under 1', () => {
    const core = texel(255, 200, 90);
    const held = kneeTexel(core, pale, 0, base, lift, passes);
    const before = bytes(core).map((b) => lift[b]!);
    const after = bytes(held).map((b) => lift[b]!);
    const k = after.map((a, i) => a / before[i]!);
    for (const x of k) expect(x).toBeCloseTo(k[0]!, 1);
    for (const a of after) expect(a).toBeGreaterThanOrEqual(1);
  });

  test('with the evening\'s grade on, the graded pixel stays under the top too (where the grade darkens the light end, the knee lets more through)', () => {
    expect(evening.k).toBeGreaterThan(0);
    for (const c of [pale, fur, new Float32Array([0.8, 0.45, 0.2])]) {
      const core = texel(255, 255, 255);
      const held = kneeTexel(core, c, 0, base, lift, passes, gradeTopOf(evening, 1));
      const s = shown(held, c);
      expect(gradeTop(s[0]!, s[1]!, s[2]!, evening, 1)).toBeLessThanOrEqual(KNEE.top + 0.01);
      expect(gradeTop(s[0]!, s[1]!, s[2]!, evening, 1)).toBeGreaterThan(KNEE.from - 0.05);
    }
  });
});

describe('a texel the body covers only in part is the body\'s (#1204, 4b: the edge of a small animal by the fire)', () => {
  test('a body whose edge falls past a texel\'s middle still takes that texel, and a row it does not touch stays the ground\'s', () => {
    // three sheet pixels over four texels (a sprite pixel is four thirds of a texel), the body's left edge at 0.7 of texel 10
    const maps = sheet(3, 3, [0, 0, 1]);
    const v = { bx: 10.7 / 4, by: 20 / 4, bw: 4 / 4, bh: 3 / 4, cutX: 0, cutY: 0, cutW: 3, cutH: 3, flipX: false, footY: 23 / 4 };
    const r = rasterCaster(v, maps, 4, 0, 0);
    const col = (tx: number) => [0, 1, 2].some((ty) => r.mask[(ty + 20 - r.y) * r.w + (tx - r.x)] === 1);
    expect(r.x).toBe(10);
    expect(col(10)).toBe(true);
    expect(col(14)).toBe(true);
    // a row past its feet touches nothing
    expect(r.mask.subarray(3 * r.w, 4 * r.w).every((m) => m === 0)).toBe(true);
  });
});

describe('a fire stood in the pool shows its flame as drawn and turns its stones to it (#1204, 4b: the hearth stones)', () => {


  test('a glowing pixel ends at its drawn colour under the hour\'s light, at dusk and under rain too, and the knee leaves it', () => {
    const lift = liftTable(PAINTED_POOL.passes);
    const pale = [1, 0xf3 / 255, 0xa8 / 255];
    const glow = new Uint8Array(64).fill(1);
    const colours = { idx: new Uint16Array(64), pal: new Uint8Array([255, 0xf3, 0xa8]) };
    const maps: SheetMaps = { normal: new Uint8ClampedArray(64 * 4).fill(255), nw: 8, nh: 8, full: true, alpha: new Uint8Array(64).fill(255), aw: 8, ah: 8, colours, glow };
    const v = { bx: 0, by: 0, bw: 2, bh: 2, cutX: 0, cutY: 0, cutW: 8, cutH: 8, flipX: false, footY: 2 };
    const r = rasterCaster(v, maps, 4, 0, 0);
    const lights: CasterLight[] = [{ x: 4, y: 8, R: 160, held: false }];
    const body = lightBody(r, readyLights(r, lights));
    const luts = [casterLut([1, 0.7, 0.4], 512)];
    // night; 18:30, where a body facing the whole sun takes over twice the flat ground's light; 18:30 in the rain
    for (const [flat, whole, veil] of [
      [[0.173, 0.195, 0.396], [0.18, 0.2, 0.4], undefined],
      [[0.91, 0.69, 0.63], [2.1, 1.36, 0.96], undefined],
      [[0.91, 0.69, 0.63], [2.1, 1.36, 0.96], washVeil(1)],
    ] as const) {
      const out = new Uint32Array(r.w * r.h);
      const under = flameBase(flat, veil);
      bodyTexels(r, body, luts, 511 / 255, whole, whole, lift, PAINTED_POOL.passes, undefined, { flame: under }, out, r.w);
      const t = out[r.w * 4 + 4]!;
      const shown = [0, 1, 2].map((c) => pale[c]! * under[c]! * lift[(t >>> (8 * c)) & 0xff]!);
      for (let c = 0; c < 3; c++) expect(Math.abs(shown[c]! - pale[c]!)).toBeLessThan(0.02);
    }
  });

  test('a laid sheet marks its glowing texels, a sheet with none marks none', () => {
    const s = sheet(8, 8, [0, 0, 1]);
    const r0 = rasterCaster({ bx: 0, by: 0, bw: 2, bh: 2, cutX: 0, cutY: 0, cutW: 8, cutH: 8, flipX: false, footY: 2 }, s, 4, 0, 0);
    expect(r0.glow).toBeUndefined();
    const glow = new Uint8Array(64);
    glow[3 * 8 + 3] = 1;
    const r = rasterCaster({ bx: 0, by: 0, bw: 2, bh: 2, cutX: 0, cutY: 0, cutW: 8, cutH: 8, flipX: false, footY: 2 }, { ...s, glow }, 4, 0, 0);
    expect(r.glow![3 * r.w + 3]).toBe(1);
    expect(r.glow!.reduce((a, b) => a + b, 0)).toBe(1);
  });
});

describe('a caster keeps its texture while it is listed (#1204, 4b: the kit\'s standing pieces)', () => {
  test('a body that comes into the light before a standing tree leaves the tree its texture', () => {
    const held: string[] = [];
    expect(casterSlots(['tree', 'rock'], held)).toEqual([0, 1]);
    expect(casterSlots(['hare', 'tree', 'rock'], held)).toEqual([2, 0, 1]);
    // the hare goes; a moved hare (a new key) takes the free texture
    expect(casterSlots(['tree', 'hare@2', 'rock'], held)).toEqual([0, 2, 1]);
    expect(held).toEqual(['tree', 'rock', 'hare@2']);
  });
});

describe('a ring lying round its fire turns its inner faces to the flame (#1204, 4b: the hearth stones)', () => {
  // a ring of stones 48 art px across, each stone's inner half facing the middle and its outer half facing out; the fire in its middle
  const S = 48;
  const c = S / 2;
  const band = (x: number, y: number) => {
    const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
    return d >= 14 && d <= 22;
  };
  const maps = sheet(S, S, (mx, my) => {
    const dx = mx * 2 + 1 - c;
    const dy = my * 2 + 1 - c;
    const d = Math.hypot(dx, dy) || 1;
    const out = d > 18 ? 1 : -1;
    // right, up (the picture's up is -y), toward the viewer
    const nx = (out * dx) / d;
    const ny = (-out * dy) / d;
    const k = Math.hypot(nx, ny, 0.6);
    return [nx / k, ny / k, 0.6 / k];
  }, band);
  const fx = 100;
  const fy = 100;
  const light: CasterLight[] = [{ x: fx, y: fy, R: 125, held: false }];
  const split = (lying: boolean) => {
    const r = rasterCaster({ ...view(S, S, fx, fy + c), lying }, maps, 4, 0, 0);
    const body = lightBody(r, readyLights(r, light));
    const side = (north: boolean, inner: boolean) => {
      let sum = 0;
      let n = 0;
      for (let k = 0; k < r.w * r.h; k++) {
        if (!r.mask[k]) continue;
        const x = r.x + (k % r.w) + 0.5 - fx;
        const y = r.y + Math.floor(k / r.w) + 0.5 - fy;
        if (Math.abs(x) > 6 || y < 0 === !north) continue;
        if (Math.hypot(x, y) < 18 !== inner) continue;
        sum += body.share[k]!;
        n++;
      }
      return sum / n;
    };
    return { north: side(true, true) / side(true, false), south: side(false, true) / side(false, false) };
  };

  test('lying: the inner faces north and south of the flame take more light than the outer ones', () => {
    const s = split(true);
    expect(s.north).toBeGreaterThan(1.15);
    expect(s.south).toBeGreaterThan(1.15);
  });

  test('lying, north and south of the flame turn alike; read as a card standing at its feet they did not (3.1 against 1.8)', () => {
    const s = split(true);
    expect(Math.abs(s.north / s.south - 1)).toBeLessThan(0.05);
    const t = split(false);
    expect(Math.abs(t.north / t.south - 1)).toBeGreaterThan(0.3);
  });
});

describe('the knee under a steep grade with one channel lifted far more than the others (code review of #1259)', () => {
  test('a warm lift on a pale pixel ends at or under the roll-off top once graded, not over it', () => {
    const passes = PAINTED_POOL.passes;
    const lift = liftTable(passes);
    // a grade that lifts the light end steeply (x1.6), so even the weakest channel's lift taken back leaves the red over the roll-off
    const top = Object.assign((r: number, g: number, b: number) => 1.6 * Math.max(r, g, b), { below: (x: number) => x / 1.6 });
    const pale = new Float32Array([0.9, 0.9, 0.9]);
    const base = [0.15, 0.15, 0.15];
    // red lifted as far as the passes go, green and blue barely
    const texel = (0xff000000 | (10 << 16) | (10 << 8) | 255) >>> 0;
    const held = kneeTexel(texel, pale, 0, base, lift, passes, top);
    const shown = top(0.9 * 0.15 * lift[held & 0xff]!, 0.9 * 0.15 * lift[(held >>> 8) & 0xff]!, 0.9 * 0.15 * lift[(held >>> 16) & 0xff]!);
    expect(shown).toBeLessThanOrEqual(KNEE.top + 0.01);
  });
});

describe("a sheet's colours kept as an index a pixel (code review of #1259: memory)", () => {
  test('the camp fire sheet comes back pixel for pixel, a byte a pixel', () => {
    const png = readPng(join(CONTENT_DIR, 'kit/core/props/campfire_lit.png'));
    const n = png.width * png.height;
    const col = coloursOf(png.data, n)!;
    expect(col.idx).toBeInstanceOf(Uint8Array);
    for (let i = 0; i < n; i++) for (let ch = 0; ch < 3; ch++) expect(col.pal[col.idx[i]! * 3 + ch]).toBe(png.data[i * 4 + ch]);
  });

  test('past 256 colours it takes two bytes a pixel and still comes back', () => {
    const n = 300;
    const rgba = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) rgba.set([i & 0xff, i >> 8, 7, 255], i * 4);
    const col = coloursOf(rgba, n)!;
    expect(col.idx).toBeInstanceOf(Uint16Array);
    expect([col.pal[col.idx[299]! * 3], col.pal[col.idx[299]! * 3 + 1]]).toEqual([299 & 0xff, 1]);
  });
});

describe("a painted land's pieces as casters (#1204 step 4c)", () => {
  test("a relief at the sheet's own size is read a normal a pixel, not at half", () => {
    // 8 x 8 pixels, the left half turned left and the right half right, at full size
    const w = 8;
    const normal = new Uint8ClampedArray(w * w * 4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) normal.set([x < w / 2 ? 40 : 215, 128, 200, 255], (y * w + x) * 4);
    const maps: SheetMaps = { normal, nw: w, nh: w, alpha: new Uint8Array(w * w).fill(255), aw: w, ah: w, full: true };
    // one texel a pixel: the land's art grid at the sheet's own pixels
    const r = rasterCaster({ bx: 0, by: 0, bw: w, bh: w, cutX: 0, cutY: 0, cutW: w, cutH: w, flipX: false, footY: w }, maps, 1, 0, 0);
    expect(r.n[(3 * r.w + 3) * 3]!).toBeLessThan(-0.5);
    expect(r.n[(3 * r.w + 4) * 3]!).toBeGreaterThan(0.5);
  });

  test('the colours read in slices are the colours read whole, and the slices are bounded (the held torch spreads a sheet over frames)', () => {
    const n = 300000;
    const rgba = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) rgba.set([(i * 7) & 255, (i >> 4) & 63, (i >> 9) & 31, 255], i * 4);
    const whole = coloursOf(rgba, n)!;
    const steps = coloursSteps(rgba, n, 65536);
    let slices = 0;
    let got;
    for (;;) {
      const r = steps.next();
      if (r.done) {
        got = r.value!;
        break;
      }
      slices++;
    }
    expect(slices).toBe(4);
    expect(Array.from(got.idx)).toEqual(Array.from(whole.idx));
    expect(Array.from(got.pal)).toEqual(Array.from(whole.pal));
  });

  test('a painted picture with more colours than a palette holds keeps each one within 4 levels', () => {
    const n = 70000;
    const rgba = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) rgba.set([i & 255, (i >> 8) & 255, (i >> 16) * 90, 255], i * 4);
    expect(coloursOf(rgba, n)).toBeUndefined();
    const c = coloursNear(rgba, n);
    for (const i of [0, 1, 12345, 69999]) {
      for (let ch = 0; ch < 3; ch++) expect(Math.abs(c.pal[c.idx[i]! * 3 + ch]! - rgba[i * 4 + ch]!)).toBeLessThanOrEqual(4);
    }
    // a picture that fits keeps its own colours exactly
    expect(coloursNear(rgba, 100)).toEqual(coloursOf(rgba, 100));
  });
});

describe('a steady piece reads its lights at their steady level (#1204 step 4c, the cost of the plate pieces)', () => {
  const base = [0.18, 0.2, 0.3];
  const fire = { kind: 'fire' as const, x: 400, y: 300 };
  test('a flame that flickers moves the pool, never the steady key: fifteen seconds of flicker at the camp light no piece again', () => {
    const row = PAINTED_LIGHTS.fire;
    const levels = new Set<number>();
    const keys = new Set<string>();
    for (let ms = 0; ms <= 15_000; ms += 50) {
      levels.add(lightNow(row, flameLevel(row, ms, 3)).radius);
      // the inputs a frame hands over: the lights' places, burn stage and the hour; the flame's level is not one of them
      keys.add(steadyLights([fire, { kind: 'torch', x: 420, y: 310, held: true }], base, 1, 'g').key);
    }
    expect(levels.size).toBeGreaterThan(1);
    expect(keys.size).toBe(1);
    const s = steadyLights([fire], base, 1, 'g');
    expect(s.all[0]!.R).toBe(lightNow(row, 0).radius);
  });
  test('it changes when a light comes, moves an art pixel, burns down a stage, or the hour steps the gain', () => {
    const k = (ls: Parameters<typeof steadyLights>[0], night = 1) => steadyLights(ls, base, night, 'g').key;
    const at = k([fire]);
    expect(k([fire, { kind: 'lamp', x: 10, y: 10 }])).not.toBe(at);
    expect(k([{ ...fire, x: 401 }])).not.toBe(at);
    expect(k([{ ...fire, share: 0.5 }])).not.toBe(at);
    // the night's depth moves the lights she holds; a fire keeps its own hours (its share: world.ts fireLights, light.ts lightDepth)
    const torch = { kind: 'torch' as const, x: 420, y: 310, held: true };
    expect(k([torch], 0.5)).not.toBe(k([torch]));
    expect(k([torch], 0.9999)).toBe(k([torch]));
    const lit = { ...fire, share: 1 };
    expect(k([lit], 0.5)).toBe(k([lit]));
    expect(k([lit], 0)).toBe(k([lit]));
    // a fire that carries no hours of its own follows the night (lightDepth)
    expect(k([fire], 0.5)).not.toBe(at);
  });
  test('a lamp lights its pieces by its own hours, before the night is down, and never past noon on the ground (the owner\'s evening pair, 20.12)', () => {
    const lamp = { kind: 'lamp' as const, x: 10, y: 10, share: 0.8 };
    const s = steadyLights([lamp], base, 0, 'g');
    expect(Math.max(...s.gains[0]!)).toBeGreaterThan(0);
    const bound = steadyLights([lamp], [0.6, 0.58, 0.55], 0, 'g', [0.62, 0.6, 0.57]);
    for (const [c, g] of bound.gains[0]!.entries()) expect([0.6, 0.58, 0.55][c]! * (1 + g) ** PAINTED_POOL.passes).toBeLessThanOrEqual([0.62, 0.6, 0.57][c]! + 1e-9);
  });
});

describe('a steady piece is keyed by the lights that can reach it (#1204, F: the torch walking through a wood)', () => {
  const base = [0.18, 0.2, 0.3];
  const lamp = { kind: 'lamp' as const, x: 400, y: 300 };
  /** a piece 20 art px wide and 60 high standing at x 100..120, its feet on row 200 */
  const near = { x0: 100, x1: 120, y0: 140, y1: 201, foot: 200 };
  const keyOf = (torchX: number, torchY = 200) => {
    const s = steadyLights([lamp, { kind: 'torch', x: torchX, y: torchY, held: true }], base, 1, 'g');
    return steadyKeyFor(s, near);
  };
  test('a torch far from the piece, at any place, gives it the one key; the whole-list key moves with the torch', () => {
    expect(keyOf(900)).toBe(keyOf(901));
    expect(keyOf(900)).toBe(keyOf(1200, 500));
    const whole = (x: number) => steadyLights([lamp, { kind: 'torch', x, y: 200, held: true }], base, 1, 'g').key;
    expect(whole(900)).not.toBe(whole(901));
  });
  test('a torch within its reach moves the key at each art pixel, and one that comes into reach changes it', () => {
    const r = PAINTED_LIGHTS.torch ? lightNow(PAINTED_LIGHTS.torch, 0).radius : 0;
    expect(keyOf(130)).not.toBe(keyOf(131));
    expect(keyOf(110 + Math.floor(r) + 30 + 2 * 9)).toBe(keyOf(900));
    expect(keyOf(110 + Math.floor(r) - 40)).not.toBe(keyOf(900));
  });
  test('a held light is read from its pool\'s place: `ahead` turns the shade, it does not move the level, so a piece past R is out of its key (parity below)', () => {
    const at = (held: boolean) => {
      const L = { kind: 'torch', R: 100, x: 110, y: 0, ...(held ? { held: true, hand: { high: 20, ahead: 9 } } : { high: 20 }) } as unknown as CasterLight;
      // a piece lying 117 + ahead art px down the ground: past R + 1 for a held light, within R + 16 + 1 for a lamp (its own light on a post)
      const y0 = (117 + 9) * SQUASH;
      return steadyKeyFor({ all: [L], parts: ['P'], tail: 'g' }, { x0: 100, x1: 120, y0, y1: y0 + 10, foot: y0 + 10 }, true);
    };
    expect(at(true)).toBe('|g');
    expect(at(false)).toBe('|g');
    const near = (held: boolean) => {
      const L = { kind: 'torch', R: 100, x: 110, y: 0, ...(held ? { held: true, hand: { high: 20, ahead: 9 } } : { high: 20 }) } as unknown as CasterLight;
      const y0 = 108 * SQUASH;
      return steadyKeyFor({ all: [L], parts: ['P'], tail: 'g' }, { x0: 100, x1: 120, y0, y1: y0 + 10, foot: y0 + 10 }, true);
    };
    expect(near(true)).toBe('|g');
    expect(near(false)).toBe('P|g');
  });
  test('a window\'s own light is always in the key of its house, and the tail stays', () => {
    const s = (x: number) => steadyLights([{ kind: 'window', x, y: 900, of: 7 }], base, 1, 'g');
    expect(steadyKeyFor(s(5000), near)).not.toBe(steadyKeyFor(s(5001), near));
    expect(steadyKeyFor(s(5000), near).endsWith('|g')).toBe(true);
  });
});

describe('a light the key of a piece leaves out changes no texel of its fill (#1204, the held torch at the edge)', () => {
  const W = 96;
  const H = 48;
  const dome = (mx: number, my: number): [number, number, number] => {
    const u = ((mx + 0.5) / (W / 2)) - 1;
    const v = ((my + 0.5) / (H / 2)) - 1;
    const z = Math.sqrt(Math.max(0.05, 1 - u * u - v * v));
    const l = Math.hypot(u, -v, z);
    return [u / l, -v / l, z / l];
  };
  const inside = (x: number, y: number) => ((x + 0.5) / (W / 2) - 1) ** 2 + ((y + 0.5) / (H / 2) - 1) ** 2 <= 1;
  const R = poolRadiusArt();
  const light = (x: number, y: number, extra: Partial<CasterLight> = {}): CasterLight => ({ x, y, R, held: false, ...extra });
  const fill = (r: ReturnType<typeof rasterCaster>, lights: CasterLight[]) => lightBody(r, readyLights(r, lights)).share;
  const bounds = (r: ReturnType<typeof rasterCaster>) => ({ x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h, foot: r.foot });
  for (const lying of [false, true]) {
    test(`${lying ? 'a lying' : 'a standing'} body: a held torch the key leaves out gives the texels of the fill without it, at every place round the edge`, () => {
      const r = rasterCaster(view(W, H, 200, 200), sheet(W, H, dome, inside), 4, 0, 0);
      if (lying) (r as { lying: boolean }).lying = true;
      const fire = light(150, 250);
      let left = 0;
      let kept = 0;
      for (let dist = 0; dist <= R + 40; dist += 3) {
        for (const ang of [0, 0.7, 1.6, 2.4, 3.1, 4, 5]) {
          const torch = light(Math.round(r.cx + Math.cos(ang) * dist), Math.round(r.foot + Math.sin(ang) * dist), { held: true, hand: { high: 22, ahead: 9 } });
          const key = steadyKeyFor({ all: [fire, torch], parts: ['F', 'L'], tail: 'g' }, bounds(r), lying);
          const withIt = fill(r, [fire, torch]);
          const without = fill(r, [fire]);
          if (!key.split('|')[0]!.split(';').includes('L')) {
            left++;
            for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) expect(withIt[k]).toBe(without[k]);
          } else kept++;
        }
      }
      expect(left).toBeGreaterThan(20);
      expect(kept).toBeGreaterThan(20);
    });
  }
  test('a lamp with a head on a post (own light, post = true) the key leaves out changes no texel either', () => {
    const r = rasterCaster(view(W, H, 200, 200), sheet(W, H, dome, inside), 4, 0, 0);
    const fire = light(150, 250);
    let left = 0;
    for (let dist = 0; dist <= R + 60; dist += 4) {
      for (const ang of [0, 1.1, 2.3, 3.14, 4.2, 5.5]) {
        const lamp = light(Math.round(r.cx + Math.cos(ang) * dist), Math.round(r.foot + Math.sin(ang) * dist), { high: 20 });
        const key = steadyKeyFor({ all: [fire, lamp], parts: ['F', 'L'], tail: 'g' }, bounds(r));
        if (key.split('|')[0]!.split(';').includes('L')) continue;
        left++;
        const withIt = lightBody(r, readyLights(r, [fire, lamp], true)).share;
        const without = lightBody(r, readyLights(r, [fire], true)).share;
        for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) expect(withIt[k]).toBe(without[k]);
      }
    }
    expect(left).toBeGreaterThan(10);
  });
  test('a lamp with a head keeps its own light on its post: in the key within a quarter tile past its radius', () => {
    const r = rasterCaster(view(W, H, 200, 200), sheet(W, H, dome, inside), 4, 0, 0);
    const lamp = light(r.x + r.w + 1 + R + 8, r.foot, { high: 20 });
    expect(steadyKeyFor({ all: [lamp], parts: ['L'], tail: 'g' }, bounds(r))).toBe('L|g');
    const held = light(r.x + r.w + 1 + R + 8, r.foot, { held: true });
    expect(steadyKeyFor({ all: [held], parts: ['L'], tail: 'g' }, bounds(r))).toBe('|g');
  });
});

describe('a light whose pool reaches no pixel of a body is not read for its fill (#1204, the lights in reach)', () => {
  const W = 96;
  const H = 48;
  const dome = (mx: number, my: number): [number, number, number] => {
    const u = ((mx + 0.5) / (W / 2)) - 1;
    const v = ((my + 0.5) / (H / 2)) - 1;
    const z = Math.sqrt(Math.max(0.05, 1 - u * u - v * v));
    const l = Math.hypot(u, -v, z);
    return [u / l, -v / l, z / l];
  };
  const inside = (x: number, y: number) => ((x + 0.5) / (W / 2) - 1) ** 2 + ((y + 0.5) / (H / 2) - 1) ** 2 <= 1;
  const R = poolRadiusArt();
  test('400 random scenes (held lights, ground lights, lamps, standing and lying bodies): the shares and every light\'s level are those of the fill that reads every light', () => {
    let seed = 20261219;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    let lights = 0;
    let skipped = 0;
    let own = 0;
    let differing = 0;
    for (let scene = 0; scene < 400; scene++) {
      const r = rasterCaster(view(W, H, 200, 200), sheet(W, H, dome, inside), 4, 0, 0);
      if (rnd() < 0.25) (r as { lying: boolean }).lying = true;
      const list: CasterLight[] = [];
      const n = 2 + Math.floor(rnd() * 8);
      for (let i = 0; i < n; i++) {
        const held = rnd() < 0.3;
        list.push({ x: Math.round(rnd() * 600 - 200), y: Math.round(rnd() * 500 - 150), R: R * (0.7 + rnd() * 0.6), held, ...(held ? { hand: { high: 22, ahead: 9 } } : {}), ...(rnd() < 0.4 ? { high: 10 + Math.round(rnd() * 30) } : {}) });
      }
      // a lamp on its post: the body's own light, always read
      if (rnd() < 0.3) list.push({ x: Math.round(r.cx + rnd() * 10 - 5), y: Math.round(r.foot + rnd() * 10 - 5), R, held: false, high: 20 });
      const post = rnd() < 0.5;
      const ready = readyLights(r, list, post);
      // the reference reads every light: the flag is cleared and a mean stands in (a light that reaches nothing gives level 0 whatever its mean)
      const every = ready.map((L) => (L.out ? { ...L, out: undefined, mean: 1 } : L));
      const a = lightBody(r, ready);
      const b = lightBody(r, every);
      for (let k = 0; k < r.w * r.h; k++) {
        if (!r.mask[k]) continue;
        if (a.share[k] !== b.share[k]) differing++;
        for (let i = 0; i < list.length; i++) if (a.levels[k * list.length + i] !== b.levels[k * list.length + i]) differing++;
      }
      for (let i = 0; i < list.length; i++) {
        lights++;
        if (ready[i]!.out) {
          skipped++;
          expect(outOfReach(r, list[i]!)).toBe(true);
          // no opaque pixel of the body takes a level from it in the fill that reads it
          for (let k = 0; k < r.w * r.h; k++) if (r.mask[k] && b.levels[k * list.length + i] !== 0) differing++;
        } else if (ready[i]!.own) own++;
      }
    }
    expect(differing).toBe(0);
    // the test means something: most lights are out, and some lamps are read as the body's own
    expect(skipped / lights).toBeGreaterThan(0.4);
    expect(own).toBeGreaterThan(20);
  }, 60000);
  for (const lying of [false, true]) {
    test(`${lying ? 'a lying' : 'a standing'} body: on a grid round it, every place a light is flagged out gives no pixel a level, up to the pool's edge`, () => {
      const r = rasterCaster(view(W, H, 200, 200), sheet(W, H, dome, inside), 4, 0, 0);
      if (lying) (r as { lying: boolean }).lying = true;
      let out = 0;
      let read = 0;
      let wrong = 0;
      for (let x = r.x - R - 6; x <= r.x + r.w + R + 6; x += 5) {
        for (let y = r.y - R - 6; y <= r.y + r.h + R + 6; y += 3) {
          const ready = readyLights(r, [{ x, y, R, held: false }]);
          if (!ready[0]!.out) {
            read++;
            continue;
          }
          out++;
          const b = lightBody(r, [{ ...ready[0]!, out: undefined, mean: 1 }]);
          for (let k = 0; k < r.w * r.h; k++) if (r.mask[k] && b.levels[k] !== 0) wrong++;
        }
      }
      expect(wrong).toBe(0);
      expect(out).toBeGreaterThan(100);
      expect(read).toBeGreaterThan(100);
    });
  }
  test('the body\'s own lamp on its post is read even where its pool does not reach the body; a light inside the pool is read', () => {
    const r = rasterCaster(view(W, H, 200, 200), sheet(W, H, dome, inside), 4, 0, 0);
    const lamp: CasterLight = { x: Math.round(r.cx), y: Math.round(r.foot), R: 6, held: false, high: 20 };
    expect(outOfReach(r, { ...lamp, x: r.x + r.w + 40 })).toBe(true);
    expect(readyLights(r, [lamp], true)[0]!.out).toBeUndefined();
    const far = { ...lamp, x: r.x + r.w + 400 };
    expect(readyLights(r, [far], true)[0]!.out).toBe(true);
    expect(readyLights(r, [{ ...lamp, R }], false)[0]!.out).toBeUndefined();
  });
});

describe("a steady piece's covers", () => {
  test("a blade's or a leaning piece's lean is left out of its key; its kind and its place stay", () => {
    expect(steadyCoverKey('painted:blades:4:-1:cT67:122#__BASE#1@854,835,30,20')).toBe(steadyCoverKey('painted:blades:4:0:cT67:122#__BASE#1@854,835,30,20'));
    expect(steadyCoverKey('painted:blades:4:0#__BASE#1@844,833,30,20')).not.toBe(steadyCoverKey('painted:blades:2:0#__BASE#1@844,833,30,20'));
    expect(steadyCoverKey('painted:blades:4:0#__BASE#1@844,833,30,20')).not.toBe(steadyCoverKey('painted:blades:4:0#__BASE#1@845,833,30,20'));
    expect(steadyCoverKey('painted:blades:2:0:cT68:122#__BASE#0@869,837,30,16')).toBe(steadyCoverKey('painted:blades:2:0#__BASE#0@869,837,30,16'));
    // a bush or tree leaning on the wind sheet: its lean is left out too, its piece and place stay
    expect(steadyCoverKey('painted:wind@0,0#248:2#0@838,754,76,92')).toBe(steadyCoverKey('painted:wind@0,0#248:0#0@838,754,76,92'));
    expect(steadyCoverKey('painted:wind@0,0#248:0#0@838,754,76,92')).not.toBe(steadyCoverKey('painted:wind@0,0#249:0#0@838,754,76,92'));
  });
});

describe('the pieces lit as lying (#1204)', () => {
  test('every camp fire sheet and the six bridge pieces, and no other kit sprite or any normal map', () => {
    const lying: string[] = [];
    for (const kitDir of ['core', 'ceosisrael']) {
      const kit = JSON.parse(readFileSync(join(CONTENT_DIR, 'kit', kitDir, 'kit.json'), 'utf8')) as { id: string; kit?: { sprites: Record<string, unknown> }; sprites?: Record<string, unknown> };
      const sprites = kit.kit?.sprites ?? kit.sprites ?? {};
      for (const name of Object.keys(sprites)) {
        if (LYING_PIECES.test(`${kit.id}:${name}`)) lying.push(name);
        expect(LYING_PIECES.test(`${kit.id}:${name}_n`), `${name}_n`).toBe(false);
      }
    }
    expect(lying.sort()).toEqual(['props/campfire_lit', 'props/campfire_lit_b', 'props/campfire_lit_c', 'props/campfire_unlit', 'tiles/bridge', 'tiles/bridge_broken', 'tiles/bridge_broken_north', 'tiles/bridge_broken_south', 'tiles/bridge_north', 'tiles/bridge_south']);
    // a later camp fire is lying by its name alone
    expect(LYING_PIECES.test('core/base-kit:props/campfire_embers_2')).toBe(true);
  });
});

describe('a lamp lights its own post, bounded (#1204, the owner 13.12 23:0x)', () => {
  const flat = (): [number, number, number] => [0, 0, 1];
  // a body 16 x 64 art px standing at (200, 200), a lamp's pool centre at its foot with the light at its glass 60 art px up
  const W = 16, H = 64;
  const maps = (): SheetMaps => {
    const m = sheet(W, H, flat);
    const rgba = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) rgba.set(i % W === 0 ? [30, 25, 20, 255] : [200, 190, 170, 255], i * 4);
    return { ...m, colours: coloursOf(rgba, W * H) };
  };
  const body = rasterCaster(view(W, H, 200, 200), maps(), 4, 0, 0);
  const lamp = (x: number, high: number | undefined): CasterLight => ({ x, y: 200, R: poolRadiusArt(), held: false, ...(high === undefined ? {} : { high }) });
  const shares = (l: CasterLight, post: boolean) => lightBody(body, readyLights(body, [l], post)).share;
  const at = (s: Float32Array, i: number, j: number) => s[j * body.w + i]!;
  const row = (s: Float32Array, j: number) => {
    let sum = 0;
    let n = 0;
    for (let i = 1; i < body.w; i++) {
      if (!body.mask[j * body.w + i]) continue;
      sum += at(s, i, j);
      n++;
    }
    expect(n).toBeGreaterThan(0);
    return sum / n;
  };
  // the body's lowest drawn row, its foot
  const footRow = (() => {
    for (let j = body.h - 1; j >= 0; j--) for (let i = 1; i < body.w; i++) if (body.mask[j * body.w + i]) return j;
    return 0;
  })();
  test('its own light falls off from the flame: the head is lit, the foot takes none of it', () => {
    const s = shares(lamp(200, 60), true);
    const head = body.foot - 60 - body.y;
    expect(row(s, head)).toBeGreaterThan(0);
    expect(row(s, head)).toBeGreaterThan(row(s, head + 20));
    expect(row(s, head + 20)).toBeGreaterThan(row(s, footRow));
    expect(row(s, footRow)).toBe(0);
  });
  test('a lit window lights its own house the same way, from its glass: only the house it names, never by where it stands (queue 413)', () => {
    // a window 30 art px up the wall, its pool 16 art px in front of the foot (window-glow.ts POOL_AHEAD) and a tile to the side: no lamp's post test would take it
    const win = (of: number | undefined): CasterLight => ({ x: 230, y: body.foot + 16, R: poolRadiusArt(), held: false, high: 46, ...(of === undefined ? {} : { of }) });
    const mine = lightBody(body, readyLights(body, [win(7)], false, 7)).share;
    const glass = body.foot + 16 - 46 - body.y;
    expect(readyLights(body, [win(7)], false, 7)[0]!.own).toBe(true);
    expect(row(mine, glass)).toBeGreaterThan(row(mine, glass + 12));
    expect(row(mine, footRow)).toBeLessThan(row(mine, glass));
    // another house's window, a window light with no house, or a house with no windows: as the pool lights the ground
    for (const [l, piece] of [[win(8), 7], [win(undefined), 7], [win(7), undefined]] as const) expect(readyLights(body, [l], false, piece)[0]!.own).toBeUndefined();
    // a lamp at a house's foot is not the house's own: a house is no post
    expect(readyLights(body, [lamp(200, 60)], false, 7)[0]!.own).toBeUndefined();
  });
  test('a lit window lights no roof above or beside its glass, and its frame keeps the ground\'s light (queue 413, second pair)', () => {
    // a window over the body's middle (its raster starts at 192), its glass 8 x 6 art px (half 4 x 3), 30 art px up from its pool
    const win = (of: number | undefined, glass?: readonly [number, number]): CasterLight => ({ x: 200, y: body.foot + 16, R: poolRadiusArt(), held: false, high: 46, ...(of === undefined ? {} : { of }), ...(glass ? { glass: [glass[0], glass[1], 0, 0] as const } : {}) });
    const ready = readyLights(body, [win(7, [4, 3])], false, 7);
    const plain = readyLights(body, [win(undefined)], false, 7);
    const level = (L: typeof ready, i: number, j: number) => {
      const lv = new Float32Array(1);
      lightRaw(body, j * body.w + i, L, lv);
      return lv[0]!;
    };
    const mid = Math.round(ready[0]!.fy! - body.y - 0.5);
    // over the glass's top (the frame's ring, one row over the glass): as develop's pool lights a body, to the bit
    for (let j = 0; j < mid - 4; j++) for (const i of [2, 8, 13]) expect(level(ready, i, j)).toBe(level(plain, i, j));
    // never less than develop's pool gave the house, and past OWN_LIGHT.side x the glass's half width to its side, the same (a narrow glass, half 1 art px wide)
    const narrow = readyLights(body, [win(7, [1, 3])], false, 7);
    for (let j = 0; j < body.h; j++) {
      for (const i of [0, 3, 8]) {
        if (!body.mask[j * body.w + i]) continue;
        expect(level(ready, i, j)).toBeGreaterThanOrEqual(level(plain, i, j));
        if (i < 3) expect(level(narrow, i, j)).toBe(level(plain, i, j));
      }
    }
    // a lamp beside the house is no part of its own light: with the window's own light on, every pixel out of the window's reach is lit by both as develop lit it, to the bit
    const both = (piece: number | undefined) => lightBody(body, readyLights(body, [lamp(196, 60), win(7, [1, 3])], false, piece)).share;
    const mineBoth = both(7);
    const plainBoth = both(undefined);
    for (let j = 0; j < body.h; j++) for (const i of [0, 1, 2, 14, 15, 16]) if (body.mask[j * body.w + i]) expect(mineBoth[j * body.w + i]).toBe(plainBoth[j * body.w + i]);
    expect(mineBoth[(mid + 6) * body.w + 8]).toBeGreaterThan(plainBoth[(mid + 6) * body.w + 8]!);
    // the glass and its frame's ring (one art px outside it) keep the ground's light; right outside the ring the window lights the wall, and falls off down it
    for (const [i, j] of [[8, mid - 3], [8, mid + 3], [3, mid], [11, mid + 1], [8, mid - 4], [12, mid + 3]] as const) expect(level(ready, i, j)).toBe(level(plain, i, j));
    expect(level(ready, 8, mid + 6)).toBeGreaterThan(level(plain, 8, mid + 6));
    expect(level(ready, 8, mid + 6)).toBeGreaterThan(level(ready, 8, mid + 24));
    // a neighbour window's glass and frame keep the ground's light from this window too (the review of #1333): a second window 12 art px lower, half 2 x 2
    const levelOf = (L: typeof ready, n: number, i: number, j: number) => {
      const lv = new Float32Array(L.length);
      lightRaw(body, j * body.w + i, L, lv);
      return lv[n]!;
    };
    const two = readyLights(body, [win(7, [4, 3]), { ...win(7, [2, 2]), high: 34 }], false, 7);
    const plainTwo = readyLights(body, [win(undefined), { ...win(undefined), high: 34 }], false, 7);
    const midB = Math.round(two[1]!.fy! - body.y - 0.5);
    expect(level(ready, 8, midB)).toBeGreaterThan(level(plain, 8, midB));
    for (const [i, j] of [[8, midB], [8, midB - 2], [8, midB + 2], [10, midB], [6, midB]] as const) expect(levelOf(two, 0, i, j)).toBe(levelOf(plainTwo, 0, i, j));
    // the fade starts at the frame's exact top when the glass's middle falls between art rows (its fraction carried, as the ring's)
    const frac = readyLights(body, [{ ...win(7), glass: [4, 3, 0.4, 0.4] as const }], false, 7);
    const topRow = frac[0]!.mid! - 3 - 1 - body.y;
    expect(frac[0]!.top! - body.y).toBeCloseTo(topRow, 6);
    for (let j = 0; j + 0.5 < topRow; j++) for (const i of [2, 8, 13]) expect(level(frac, i, j)).toBe(level(plain, i, j));
  });

  test('a painted piece\'s rim, the painting\'s ground the cut kept round it, is every opaque texel with a side on a clear one', () => {
    const rim = rimOf(body, undefined, 1);
    let inner = 0;
    for (let j = 0; j < body.h; j++) {
      for (let i = 0; i < body.w; i++) {
        const k = j * body.w + i;
        if (!body.mask[k]) expect(rim[k]).toBe(0);
        else {
          const side = i === 0 || j === 0 || i === body.w - 1 || j === body.h - 1 || !body.mask[k - 1] || !body.mask[k + 1] || !body.mask[k - body.w] || !body.mask[k + body.w];
          expect(rim[k]).toBe(side ? 1 : 0);
          if (side) expect(rimOf(body, undefined, 2)[k]).toBe(1);
          if (!side) inner++;
        }
      }
    }
    expect(inner).toBeGreaterThan(0);
  });
  test('the same lamp a tile away, a flame at its foot or a body that is not a post take the light as the pool gives it', () => {
    const s = shares(lamp(264, 60), true);
    const far = shares(lamp(200, 60), false);
    expect(row(s, 30)).toBeGreaterThan(0);
    expect(row(shares(lamp(200, undefined), true), footRow)).toBeGreaterThan(0);
    // not a post: the pool's light, by the ground's distance from its centre at the foot, so the foot is lit
    expect(row(far, footRow)).toBeGreaterThan(0);
    expect(at(far, 0, 10)).toBeCloseTo(at(far, 1, 10), 3);
  });
});

describe('the night contact under a standing body (track #1204 contact step 1)', () => {
  // a body 6 art px wide and 10 high, its feet on land row 109, standing at land x 100..105
  const body = (lying = false): CasterRaster => {
    const w = 6, h = 10;
    const mask = new Uint8Array(w * h).fill(1);
    return { x: 100, y: 100, w, h, foot: 110, mask, n: new Float32Array(w * h * 3), cx: 103, cy: 105, count: w * h, lying };
  };
  const lamp = (x: number, y: number, R = 120): CasterLight => ({ x, y, R, held: false });
  const keepAt = (s: ContactShade, gx: number, gy: number) => s.keep[(gy - s.y) * s.w + (gx - s.x)]!;

  test('a foot in the air leans as the foot on the ground does: the light and the lean are read at the ground\'s row', () => {
    const [stands, flies] = [body(), { ...body(), y: 86 }];
    // a light level with the ground, and one whose pool ends between the ground's row and the lifted foot
    for (const light of [lamp(125, 109), lamp(103, 160, 115)]) {
      const ground = contactFeet(stands, [light])!;
      expect(ground).toBeDefined();
      expect(contactFeet(flies, [light])?.turn).not.toBe(ground.turn);
      expect(contactFeet(flies, [light], undefined, undefined, 14)!.turn).toBe(ground.turn);
    }
  });

  test('the feet kept from the mask read the same as the feet read in the call (a cover moving over the body changes neither)', () => {
    const b = body();
    // a mask with a notch in its lowest row, so the columns' lowest pixels differ
    b.mask[9 * b.w + 2] = 0;
    const pre = contactFoot(b, b.mask)!;
    expect(pre).toBeDefined();
    for (const lights of [[lamp(103, 160)], [lamp(140, 109)], [{ ...lamp(103, 125), held: true }], [lamp(103, 400)], []]) {
      expect(contactFeet(b, lights, b.mask, pre)).toEqual(contactFeet(b, lights, b.mask));
    }
    // none kept (null) is none: a lying body, an empty mask
    expect(contactFoot(body(true), body(true).mask)).toBeUndefined();
    expect(contactFeet(body(true), [lamp(103, 160)], undefined, null)).toBeUndefined();
  });

  test('a lying body casts none, nor a body no light reaches', () => {
    expect(contactShade(body(true), [lamp(103, 140)])).toBeUndefined();
    expect(contactShade(body(), [lamp(103, 400)])).toBeUndefined();
    expect(contactShade(body(), [])).toBeUndefined();
  });

  test('the ground keeps least of the lift at the feet, all of it past the reach', () => {
    const s = contactShade(body(), [lamp(103, 160)])!;
    const lean = s.turn >= 0 ? CONTACT.lean : 0;
    expect(s).toBeDefined();
    // the light is straight below: the shade leans up, away from it
    expect(s.turn).toBe(6);
    const at = keepAt(s, 103, 109 - lean);
    expect(at).toBe(Math.round(255 * (1 - CONTACT.share)));
    expect(keepAt(s, 105 + CONTACT.reach + 1, 109 - lean)).toBe(255);
    // fading outward
    expect(keepAt(s, 107, 109 - lean)).toBeGreaterThan(at);
  });

  test('it leans away from the light that holds the feet', () => {
    const right = contactShade(body(), [lamp(140, 109)])!;
    const left = contactShade(body(), [lamp(60, 109)])!;
    // a light on the right pushes the darkest column left of the body's own right edge, and the other way round
    expect(keepAt(right, 101, 109)).toBeLessThan(keepAt(left, 101, 109));
    expect(keepAt(left, 106, 109)).toBeLessThan(keepAt(right, 106, 109));
  });
});

describe('the lit bodies and the contact read the pool at the camera\'s slant (track #1204)', () => {
  const flat = sheet(6, 10, [0, 0, 1]);
  const footLevel = (fx: number, fy: number, L: CasterLight): number => {
    const r = rasterCaster(view(6, 10, fx, fy), flat, 4, 0, 0);
    const levels = new Float32Array(1);
    lightCaster(r, (r.h - 1) * r.w + 3, [L], levels);
    return levels[0]!;
  };

  test('a body drawn r x SQUASH above the light is lit as one r to its side', () => {
    const L: CasterLight = { x: 100, y: 200, R: 120, held: false };
    for (const r of [20, 40, 70]) {
      const above = footLevel(100, 200 - r * SQUASH, L);
      const side = footLevel(100 + r, 200, L);
      expect(side).toBeGreaterThan(0);
      expect(Math.abs(above - side)).toBeLessThan(0.03);
    }
  });

  test('the contact\'s reach is the pool\'s: in at 0.9 of the radius down x SQUASH, out at 1.1, and across at the full radius', () => {
    const body: CasterRaster = { x: 100, y: 100, w: 6, h: 10, foot: 110, mask: new Uint8Array(60).fill(1), n: new Float32Array(180), cx: 103, cy: 105, count: 60 };
    const lamp = (x: number, y: number): CasterLight => ({ x, y, R: 120, held: false });
    expect(contactShade(body, [lamp(103, 109 + 0.9 * 120 * SQUASH)])).toBeDefined();
    expect(contactShade(body, [lamp(103, 109 + 1.1 * 120 * SQUASH)])).toBeUndefined();
    expect(contactShade(body, [lamp(103 + 0.9 * 120, 109)])).toBeDefined();
  });
});

describe('a lamp\'s lit glass by night (#1204, the manager\'s glass bars 14.12)', () => {
  const passes = PAINTED_POOL.passes;
  const lift = liftTable(passes);
  const base = [0.32, 0.34, 0.45];
  const tint = [1, 0.744, 0.385];
  // what the pixel shows: its drawn colour under the night's light times the texel's lift, per channel
  const shown = (c: Float32Array, t: number) => [0, 1, 2].map((k) => c[k]! * base[k]! * lift[(t >>> (8 * k)) & 0xff]!);
  const pale = Float32Array.from([248, 237, 200].map((v) => v / 255));
  const amber = Float32Array.from([236, 214, 136].map((v) => v / 255));
  const bar = Float32Array.from([70, 60, 50].map((v) => v / 255));

  test('out (burn 0) it is the night\'s colour as any surface: no lift', () => {
    expect(glassTexel(pale, 0, base, tint, 0, passes) & 0xffffff).toBe(0);
  });

  test('lit, a glass painted near white and one painted amber show one colour, the light\'s, within 15 of red less blue', () => {
    const a = shown(pale, glassTexel(pale, 0, base, tint, 1, passes)).map((v) => Math.min(255, v * 255));
    const b = shown(amber, glassTexel(amber, 0, base, tint, 1, passes)).map((v) => Math.min(255, v * 255));
    expect(Math.abs(a[0]! - a[2]! - (b[0]! - b[2]!))).toBeLessThanOrEqual(15);
    for (const s of [a, b]) {
      expect(s[0]).toBeGreaterThan(s[1]!);
      expect(s[1]).toBeGreaterThan(s[2]!);
    }
  });

  test('a tint, never a flat fill: a dark bar across the glass stays dark, a pane stays bright', () => {
    const p = shown(pale, glassTexel(pale, 0, base, tint, 1, passes));
    const d = shown(bar, glassTexel(bar, 0, base, tint, 1, passes));
    expect(d[0]!).toBeLessThan(p[0]! * 0.5);
  });

  test('half lit (the hour\'s fade) lies between out and lit on every channel', () => {
    const out = shown(pale, glassTexel(pale, 0, base, tint, 0, passes));
    const half = shown(pale, glassTexel(pale, 0, base, tint, 0.5, passes));
    const lit = shown(pale, glassTexel(pale, 0, base, tint, 1, passes));
    for (const k of [0, 1]) {
      expect(half[k]!).toBeGreaterThan(out[k]!);
      expect(half[k]!).toBeLessThan(lit[k]!);
    }
  });
});

describe('the flame\'s heart in a lit glass keeps its painted colour (#1204, the 14.12 probe)', () => {
  test('lit, a heart pixel shows as drawn; out, it is the night\'s as any surface', () => {
    const passes = PAINTED_POOL.passes;
    const lift = liftTable(passes);
    const base = [0.32, 0.34, 0.45];
    const white = Float32Array.from([250, 245, 225].map((v) => v / 255));
    const t = glassTexel(white, 0, base, [1, 0.744, 0.385], 1, passes, true);
    const s = [0, 1, 2].map((k) => white[k]! * base[k]! * lift[(t >>> (8 * k)) & 0xff]!);
    for (const k of [0, 1, 2]) expect(Math.abs(s[k]! - white[k]!)).toBeLessThan(0.02);
    expect(glassTexel(white, 0, base, [1, 0.744, 0.385], 0, passes, true) & 0xffffff).toBe(0);
  });
});

describe('a lit glass takes the light\'s colour only as far as its painting falls short (#1204, the 14.12 probe)', () => {
  test('of two texels, the one that shows the colour warmer', () => {
    const lift = liftTable(PAINTED_POOL.passes);
    const base = [0.32, 0.34, 0.45];
    const c = Float32Array.from([0.9, 0.6, 0.3]);
    const cool = 0xff000000 | (200 << 16) | (40 << 8) | 40;
    const warm = 0xff000000 | (10 << 16) | (40 << 8) | 200;
    expect(warmerTexel(cool, warm, c, 0, base, lift)).toBe(warm);
    expect(warmerTexel(warm, cool, c, 0, base, lift)).toBe(warm);
  });
});

describe('how much the night pool lights a person standing in it (poolLevelAt: his twin\'s lift fades out by it)', () => {
  const lamp = { x: 100, y: 100, kind: 'lamp' as const, share: 1 };
  test('1 at the lamp\'s foot, 0 past its reach and with no light, between them a slope without a step', () => {
    expect(poolLevelAt(100, 100, [lamp], 1, 4)).toBeCloseTo(0.9, 6);
    expect(poolLevelAt(100, 100, [], 1, 4)).toBe(0);
    expect(poolLevelAt(400, 100, [lamp], 1, 4)).toBe(0);
    let prev = Infinity;
    let worst = 0;
    for (let x = 100; x < 200; x += 0.25) {
      const v = poolLevelAt(x, 100, [lamp], 1, 4);
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      if (prev !== Infinity) worst = Math.max(worst, prev - v);
      prev = v;
    }
    expect(worst).toBeLessThan(0.04);
  });
  test('the strongest of several counts; the pool lies at the camera\'s slant: a step down the screen counts more than one across', () => {
    expect(poolLevelAt(100, 100, [lamp], 0, 4)).toBeGreaterThanOrEqual(0.9);
    expect(poolLevelAt(100, 100, [{ ...lamp, share: 0 }], 1, 4)).toBe(0);
    const near = poolLevelAt(100, 100, [lamp, { ...lamp, x: 300 }], 1, 4);
    expect(near).toBeCloseTo(poolLevelAt(100, 100, [lamp], 1, 4), 9);
    expect(poolLevelAt(100, 100 + 6, [lamp], 1, 4)).toBeLessThan(poolLevelAt(100 + 6, 100, [lamp], 1, 4));
  });
});

describe('a piece whose parts stand on rows of their own is lit from each part\'s own row (painted-stand.ts lightRows)', () => {
  const W = 120;
  const H = 160;
  const up = (): [number, number, number] => [0, 0, 1];
  const full = () => true;
  // a wall on row 40, a bed on row 90 before it, baked ground at the right, the picture's one foot row 159: the garden piece of tile 28,9
  const st: PieceStand = { base: [[0, 40], [119, 40]], parts: [{ box: [0, 60, 50, 90], ground: 90 }], flat: [[[60, 50], [119, 50], [119, 159], [60, 159]]] };
  const whole = { ...sheet(W, H, up, full), full: true };
  const maps = () => ({ ...whole, rows: lightRows(st, H - 1, W, H)! });
  const at = view(W, H, 200, 200);
  const lamp = (x: number, y: number, extra: Partial<CasterLight> = {}): CasterLight => ({ x, y, R: 125, held: false, high: 60, ...extra });
  const sameShares = (a: Float32Array, b: Float32Array) => a.every((v, k) => v === b[k]);
  test('every pixel has a row: the first reading that holds it, its own on baked ground, never none', () => {
    const { d } = maps().rows;
    const row = (x: number, y: number) => d[y * W + x]! + H - 1;
    expect([row(5, 10), row(5, 70), row(80, 100), row(80, 140)]).toEqual([40, 90, 100, 140]);
  });
  test('a piece read as standing on its one foot row is not given rows, so it is lit as a piece the file does not name', () => {
    expect(lightRows(undefined, H - 1, W, H)).toBeUndefined();
    expect(lightRows({ base: [[0, H - 1], [W - 1, H - 1]] }, H - 1, W, H)).toBeUndefined();
  });
  test('one body standing on the foot, given rows, is lit as it is with none: the rows add no light of their own', () => {
    const whole1 = { x0: 0, y0: 0, x1: W - 1, y1: H - 1, g0: 0, g1: 0 };
    const zero = rasterCaster(at, { ...whole, rows: { d: new Int16Array(W * H), body: new Uint8Array(W * H).fill(1), bodies: 2, all: whole1, reach: [whole1] } }, 4, 0, 0);
    const none = rasterCaster(at, whole, 4, 0, 0);
    const L = [lamp(none.cx, none.foot - 20), lamp(none.cx + 70, none.foot + 10, { held: true })];
    const a = lightBody(zero, readyLights(zero, L)).share;
    const b = lightBody(none, readyLights(none, L)).share;
    let most = 0;
    for (let k = 0; k < none.w * none.h; k++) if (none.mask[k]) most = Math.max(most, Math.abs(a[k]! - b[k]!));
    expect(most).toBeLessThan(1e-6);
  });
  test('a body without rows is lit by the sum it always was, to the bit: its height added onto the ground\'s distance', () => {
    const r = rasterCaster(at, whole, 4, 0, 0);
    let wrong = 0;
    let lit = 0;
    for (const [dx, dy] of [[0, -50], [40, -10], [-70, 20], [10, 45]] as const) {
      const L = lamp(r.x + 60 + dx, r.foot + dy);
      const got = lightBody(r, readyLights(r, [L])).levels;
      for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) {
        const px = r.x + (k % r.w) + 0.5 - L.x;
        const ground = (r.foot - L.y) / SQUASH + (r.y + Math.floor(k / r.w) + 0.5 - r.foot);
        const want = Math.fround(poolSmoothLevel(Math.round(Math.sqrt(px * px + ground * ground) * 4) / 4, L.R));
        if (want > 0) lit++;
        if (got[k] !== want) wrong++;
      }
    }
    expect(wrong).toBe(0);
    expect(lit).toBeGreaterThan(5000);
  });
  test('the reach of a piece on rows of its own never lies past its nearest texel, for random parts and lights', () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return Math.floor((seed / 0x7fffffff) * n);
    };
    let wrong = 0;
    let within = 0;
    let past = 0;
    for (let n = 0; n < 24; n++) {
      const box = (): NonNullable<PieceStand['parts']>[number] => {
        const x = rnd(90);
        const y = rnd(110);
        const y1 = y + 5 + rnd(40);
        return { box: [x, y, x + 5 + rnd(24), y1], ground: y1 + rnd(20) - 5 };
      };
      const rows = lightRows({ base: [[0, 30 + rnd(60)], [119, 30 + rnd(60)]], parts: [box(), box()], flat: [[[60, 100], [119, 100], [119, 159], [60, 159]]] }, H - 1, W, H)!;
      // drawn in patches, so the nearest texel is not always a box's corner
      const holes = sheet(W, H, up, (x, y) => (x * 7 + y * 13 + n) % 17 < 5);
      const r = rasterCaster(at, { ...holes, rows }, 4, 0, 0);
      const b = { x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h, foot: r.foot, rows: r.rows };
      for (let m = 0; m < 12; m++) {
        const L = { x: r.x - 150 + rnd(W + 300), y: r.y - 100 + rnd(H + 200) };
        let near = Infinity;
        for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) {
          const foot = r.feet![k]!;
          near = Math.min(near, Math.hypot(r.x + (k % r.w) + 0.5 - L.x, (foot - L.y) / SQUASH + (r.y + Math.floor(k / r.w) + 0.5 - foot)));
        }
        if (!withinReach(L, b, false, near + 0.01)) wrong++;
        if (withinReach(L, b, false, 125)) within++;
        else past++;
      }
    }
    expect(wrong).toBe(0);
    expect(Math.min(within, past)).toBeGreaterThan(20);
  });
  test('each part is a body of its own: the part a lamp stands by takes the ground\'s light there on the whole, whatever the wall behind it takes, and baked ground takes the level straight', () => {
    const r = rasterCaster(at, maps(), 4, 0, 0);
    const L = [lamp(r.x + 25, r.y + 100)];
    const ready = readyLights(r, L);
    const got = lightBody(r, ready, undefined, 1, true);
    let turned = 0;
    const of = [0, 0, 0].map(() => ({ share: 0, level: 0 }));
    for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) {
      const b = r.body![k]!;
      of[b]!.share += got.share[k]!;
      of[b]!.level += got.levels[k]!;
      if (b === 0 && got.share[k] !== got.levels[k]) turned++;
    }
    expect(turned).toBe(0);
    expect(of[2]!.level).toBeGreaterThan(500);
    for (const b of [1, 2]) expect(of[b]!.share / of[b]!.level).toBeCloseTo(1, 5);
  });
  test('the lowest row a piece stands on is read over its parts and its walls', () => {
    expect([lowestRow(st), lowestRow({ parts: [{ box: [0, 0, 9, 9], ground: 98 }] }), lowestRow({ flat: [] }), lowestRow(undefined)]).toEqual([90, 98, -1, -1]);
  });
  test('parts that touch on one row are one body, one that stands off is its own', () => {
    const { body, bodies } = lightRows({ parts: [{ box: [0, 0, 9, 20], ground: 20 }, { box: [10, 0, 19, 20], ground: 22 }, { box: [40, 0, 49, 20], ground: 21 }, { box: [20, 0, 29, 20], ground: 60 }] }, H - 1, W, H)!;
    expect([body[5], body[15], body[45], body[25], body[60], bodies]).toEqual([2, 2, 3, 4, 1, 5]);
    // a part between two others joins both, whatever their order in the file
    const row = (x: number): NonNullable<PieceStand['parts']>[number] => ({ box: [x, 0, x + 9, 20], ground: 20 });
    const three = lightRows({ parts: [row(0), row(20), row(10)] }, H - 1, W, H)!.body;
    expect([three[5], three[15], three[25]]).toEqual([2, 2, 2]);
    // one that carries the walls on along their row is the walls'
    const wall = lightRows({ base: [[0, 40], [49, 40]], parts: [{ box: [50, 0, 70, 42], ground: 42 }, { box: [50, 60, 70, 90], ground: 90 }] }, H - 1, W, H)!.body;
    expect([wall[20], wall[60], wall[70 * W + 60]]).toEqual([1, 1, 2]);
    // where no foot line runs beside a part, the walls there stand on the one foot row: a part on that row is the walls', one that stands off it is its own
    const foot = lightRows({ parts: [{ box: [50, 0, 70, H - 1], ground: H - 2 }, { box: [90, 0, 99, 50], ground: 50 }] }, H - 1, W, H)!.body;
    expect([foot[20], foot[60], foot[95]]).toEqual([1, 1, 2]);
    const past = lightRows({ base: [[0, 40], [20, 40]], parts: [{ box: [50, 0, 70, H - 1], ground: H - 2 }] }, H - 1, W, H)!.body;
    expect([past[30], past[60]]).toEqual([1, 1]);
    // past the picture's edge, and on baked ground, there is no wall to join: the walls here stand on row 40
    const edge = lightRows({ base: [[0, 40], [W - 1, 40]], parts: [{ box: [W - 20, 60, W - 1, H - 1], ground: H - 2 }] }, H - 1, W, H)!.body;
    expect([edge[20], edge[(H - 2) * W + W - 5]]).toEqual([1, 2]);
    const baked = lightRows({ base: [[0, 40], [49, 40]], parts: [{ box: [50, 60, 70, H - 1], ground: H - 2 }], flat: [[[71, 0], [W, 0], [W, H], [71, H]]] }, H - 1, W, H)!.body;
    expect([baked[20], baked[(H - 2) * W + 60]]).toEqual([1, 2]);
  });
  test('a raster used again for a body without rows reads its one foot', () => {
    const r = rasterCaster(at, maps(), 4, 0, 0);
    expect(r.feet).toBeDefined();
    rasterCaster(at, whole, 4, 0, 0, r);
    expect([r.feet, r.rows, r.body, r.bodies]).toEqual([undefined, undefined, undefined, undefined]);
  });
  test('a lamp on the wall\'s own row lights the wall as the ground at its foot, and one by the picture\'s lowest row no longer does', () => {
    const r = rasterCaster(at, maps(), 4, 0, 0);
    const old = rasterCaster(at, whole, 4, 0, 0);
    const k = 30 * r.w + 60;
    const lev = (q: typeof r, L: CasterLight) => {
      const out = new Float32Array(1);
      lightRaw(q, k, readyLights(q, [L]), out);
      return out[0]!;
    };
    const byWall = lamp(r.x + 60, r.y + 41);
    const byFoot = lamp(r.x + 60, r.foot - 60);
    expect(lev(r, byWall)).toBeGreaterThan(0.9);
    expect(lev(old, byFoot)).toBeGreaterThan(0.9);
    expect(lev(r, byFoot)).toBeLessThan(0.1);
  });
  test('a light its key leaves out, or the fill skips, changes no texel, at every place round it', () => {
    const r = rasterCaster(at, maps(), 4, 0, 0);
    const b = { x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h, foot: r.foot, rows: r.rows };
    const fire = lamp(r.x + 40, r.y + 100);
    const without = lightBody(r, readyLights(r, [fire])).share;
    let left = 0;
    let kept = 0;
    let nearer = 0;
    let wrong = 0;
    for (let y = r.y - 140; y <= r.foot + 140; y += 23) {
      for (let x = r.x - 140; x <= r.x + r.w + 140; x += 23) {
        const L = lamp(x, y, { held: true, high: undefined });
        // the whole's bounds read first say no more than the walk over every part does
        const walk = r.rows!.reach.some((p) => withinReach(L, { ...b, rows: { all: p, reach: [p] } }, false, L.R + 1));
        const inKey = steadyKeyFor({ all: [fire, L], parts: ['F', 'L'], tail: 'g' }, b).startsWith('F;L');
        if (withinReach(L, b, false, L.R + 1) !== walk || outOfReach(r, L) !== !inKey || inKey !== walk) wrong++;
        if (inKey !== steadyKeyFor({ all: [fire, L], parts: ['F', 'L'], tail: 'g' }, { ...b, rows: undefined }).startsWith('F;L')) nearer++;
        if (inKey) {
          kept++;
          continue;
        }
        // read without the skip: each texel's own level is 0
        const lv = new Float32Array(1);
        const ready = readyLights(r, [L]).map((l) => ({ ...l, out: undefined }));
        for (let k = 0; k < r.w * r.h; k += 13) if (r.mask[k] && (lightRaw(r, k, ready, lv), lv[0] !== 0)) wrong++;
        if (left++ % 40 === 0 && !sameShares(lightBody(r, readyLights(r, [fire, L])).share, without)) wrong++;
      }
    }
    expect(wrong).toBe(0);
    expect(Math.min(left, kept, nearer)).toBeGreaterThan(20);
  });
});

test('swaps a worker copy of the shared colour table for the one of this thread, and leaves an own palette alone', () => {
  const many = Uint8ClampedArray.from({ length: 70000 * 4 }, (_, i) => (i % 4 === 3 ? 255 : Math.floor(Math.floor(i / 4) / 256 ** (i % 4)) % 256));
  const here = coloursNear(many, 70000);
  const sent = { idx: here.idx, pal: here.pal.slice() };
  expect(sharedTable(sent).pal).toBe(here.pal);
  expect(sharedTable(sent).idx).toBe(here.idx);
  const own = coloursNear(Uint8ClampedArray.of(1, 2, 3, 255), 1);
  expect(sharedTable(own)).toBe(own);
});
