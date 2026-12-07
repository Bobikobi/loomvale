import { describe, expect, test } from 'vitest';

import { PAINTED_POOL, paintedPoolTexel, poolRadiusArt, poolSmoothLevel } from '../src/light';
import { type CasterLight, type SheetMaps, casterTexel, coverCaster, lightCaster as lightRaw, rasterCaster, readyLights } from '../src/pool-casters';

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

  test('it keeps the rings\' light: across each ring its mean is within 0.05 of the stepped pool\'s along the same line', () => {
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
        // the stepped pool along the row to the right of the centre (its wander and dither average out over many rows; one row is a fair read of the level)
        let row = 0;
        for (let y = -8; y < 8; y++) row += paintedPoolTexel(Math.floor(c + d), Math.floor(c + y), c, R);
        stepped += row / 16;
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

  test('on the whole the body keeps the pool\'s light: its mean share is within a tenth of the mean smooth level a body with no map takes over the same pixels', () => {
    const r = rasterCaster(view(20, 50, 100, 200), sheet(20, 50, [0.4, 0.3, 0.866]), 4, 0, 0);
    for (const fire of [[light(140, 200)], [light(100, 240)], [light(70, 150)], [light(100, 160, true)]]) {
      const ready = readyLights(r, fire);
      let sum = 0;
      let flat = 0;
      for (let k = 0; k < r.w * r.h; k++) {
        if (!r.mask[k]) continue;
        sum += lightRaw(r, k, ready, levels);
        flat += levels[0]!;
      }
      expect(Math.abs(sum - flat) / flat).toBeLessThan(0.1);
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

  test('a figure-sized body under three lights is lit in under 3 ms even on a slow machine (the trial refilled every box: +6 ms)', () => {
    const r = rasterCaster(view(40, 80, 100, 200), sheet(40, 80, [0.3, 0.2, 0.93]), 4, 0, 0);
    const lights = [light(100, 160, true), light(150, 205), light(60, 190)];
    const ready = readyLights(r, lights);
    for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) lightRaw(r, k, ready, levels);
    // the best of 20: a machine busy with other work stretches a run, never shortens one
    let ms = Infinity;
    for (let rep = 0; rep < 20; rep++) {
      const t0 = performance.now();
      const now = readyLights(r, lights);
      for (let k = 0; k < r.w * r.h; k++) if (r.mask[k]) lightRaw(r, k, now, levels);
      ms = Math.min(ms, performance.now() - t0);
    }
    expect(ms).toBeLessThan(3);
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
