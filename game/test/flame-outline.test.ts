import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { AirFlight, EMBER } from '../src/air-core';
import { CAMPFIRE_SPLIT, EFFECTS, cellOf } from '../src/effects';
import { mirrorFlame, shapeColdFlame } from '../src/flame-bend';
import { FlameLife } from '../src/flame-life';
import { FlameOutline, flameDrawing } from '../src/flame-outline';
import { fireStrength } from '../src/fire-strength';
import { FIRE_SPARK_TINTS, FireSparks, newSparkPlace, sparkLanding, sparkPlace, type SparkFire } from '../src/fire-sparks';

const requireTools = createRequire(new URL('../../tools/package.json', import.meta.url));
const { PNG } = requireTools('pngjs') as typeof import('../../tools/node_modules/@types/pngjs');
const sheet = PNG.sync.read(readFileSync(new URL('../public/fx/pvfx/campfire.png', import.meta.url)));
const def = EFFECTS.campfire;
const [width, height] = def.frame;
const { row: foot, bands } = CAMPFIRE_SPLIT;
const stills = Array.from({ length: def.frames }, (_, i) => {
  const [col, row] = cellOf(def, i);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const at = ((row * height + y) * sheet.width + col * width) * 4;
    pixels.set(sheet.data.subarray(at, at + width * 4), y * width * 4);
  }
  return pixels;
});
const warm = [...stills, ...stills.map((pixels) => mirrorFlame(pixels, width, height, foot, def.pivot[0]))];
const cold = warm.map((pixels) => shapeColdFlame(pixels, width, height, foot, def.pivot[0]));

const baseline = process.env.FLAME_BASELINE === '1';
const seed = 329;
const warmDrawings = warm.map(flameDrawing), coldDrawings = cold.map(flameDrawing);

function take(seconds: number, wind = 0, rain = 0, useCold = false, fuel = 1, old = baseline) {
  const life = new FlameLife(seed, bands);
  const outline = new FlameOutline(seed);
  const steps: { source: Uint8ClampedArray; pixels: Uint8ClampedArray; time: number }[] = [];
  const air = { wind, rain, heat: 0, flare: 0, strength: fireStrength(fuel), cold: useCold ? 0.6 : 0, wild: 1 };
  for (let time = 1000; time < 1000 + seconds * 1000; time += 1000 / 60) {
    life.step(time, wind, rain, 0);
    air.heat = life.heat;
    const source = (useCold ? cold : warm)[life.drawing]!;
    const drawing = (useCold ? coldDrawings : warmDrawings)[life.drawing]!;
    if (old) {
      if (steps.at(-1)?.source !== source) steps.push({ source, pixels: source, time });
    } else {
      outline.step(time, air, drawing, (pixels) => steps.push({ source, pixels: pixels.slice(), time }));
    }
  }
  return steps;
}

function mask(pixels: Uint8ClampedArray): string {
  const bits = Buffer.alloc(width * foot);
  for (let i = 0; i < bits.length; i++) bits[i] = Number(pixels[4 * i + 3] !== 0);
  return bits.toString('latin1');
}

const mean = (counts: number[]) => counts.reduce((sum, n) => sum + n, 0) / counts.length;

function tongues(pixels: Uint8ClampedArray) {
  let top = 0;
  const lit = (x: number, y: number) => pixels[(y * width + x) * 4 + 3]! > 0;
  while (top < foot - 1 && !Array.from({ length: width }, (_, x) => lit(x, top)).some(Boolean)) top++;
  const half = Math.floor((top + foot) / 2);
  let count = 0;
  for (let x = 0; x < width; x++) if (lit(x, half) && (x === 0 || !lit(x - 1, half))) count++;
  return count;
}

describe('live campfire outlines', () => {
  it('has at least 300 outlines and at most 5% repeats at any lag up to 10 s', () => {
    const steps = take(60);
    const masks = steps.map(({ pixels }) => mask(pixels));
    let worst = 0;
    for (let lag = 1; lag < masks.length && steps[lag]!.time - steps[0]!.time <= 10_000; lag++) {
      let repeats = 0;
      for (let i = lag; i < masks.length; i++) if (masks[i] === masks[i - lag]) repeats++;
      worst = Math.max(worst, repeats / (masks.length - lag));
    }
    const unique = new Set(masks).size;
    console.info({ unique, steps: steps.length, worst });
    expect(unique).toBeGreaterThanOrEqual(300);
    expect(worst).toBeLessThanOrEqual(0.05);
  });

  it('varies the number of standing parts and has more in wind', () => {
    const calm = take(30).map(({ pixels }) => tongues(pixels));
    const storm = take(30, 2.5).map(({ pixels }) => tongues(pixels));
    const share = (counts: number[]) => Math.max(...[...new Set(counts)].map((n) => counts.filter((c) => c === n).length / counts.length));
    console.info({ calm: mean(calm), storm: mean(storm), calmMode: share(calm), stormMode: share(storm) });
    expect(share(calm)).toBeLessThanOrEqual(0.5);
    expect(share(storm)).toBeLessThanOrEqual(0.5);
    expect(mean(storm)).toBeGreaterThan(mean(calm));
  });

  it('changes at most 30% of the lit outline between calm steps', () => {
    const masks = take(60).map(({ pixels }) => mask(pixels));
    let worst = 0;
    for (let i = 1; i < masks.length; i++) {
      const a = masks[i - 1]!, b = masks[i]!;
      let changed = 0, lit = 0;
      for (let p = 0; p < a.length; p++) {
        changed += Number(a[p] !== b[p]);
        lit += Number(a.charCodeAt(p) || b.charCodeAt(p));
      }
      worst = Math.max(worst, changed / lit);
    }
    console.info({ worstCalmChange: worst });
    expect(worst).toBeLessThanOrEqual(0.30);
  });

  it('reshapes approved pixels and preserves rows 40 down byte for byte', () => {
    const steps = [...take(5), ...take(5, 1, 0.8, true)];
    let changed = false;
    for (const { source, pixels } of steps) {
      const set = new Set(new Uint32Array(source.buffer));
      for (const colour of new Uint32Array(pixels.buffer)) if ((colour >>> 24) !== 0) expect(set.has(colour)).toBe(true);
      expect(pixels.slice(width * foot * 4)).toEqual(source.slice(width * foot * 4));
      changed ||= mask(pixels) !== mask(source);
    }
    expect(changed).toBe(true);
  });

  it('grows smoothly with wood', () => {
    const measurements = Array.from({ length: 51 }, (_, i) => {
      const masks = take(6, 0, 0, false, 0.5 + i * 0.05).map(({ pixels }) => mask(pixels));
      return [
        mean(masks.map((m) => foot - Math.floor(m.indexOf('\x01') / width))),
        mean(masks.map((m) => m.replaceAll('\x00', '').length)),
      ];
    });
    const anchors = [0, 10, 30, 50].map((i) => measurements[i]!);
    const maxJump = Math.max(...measurements.slice(1).flatMap((pair, i) => pair.map((n, j) => Math.abs(n / measurements[i]![j]! - 1))));
    console.info({ fuelHeightAndArea: anchors, maxJump });
    for (let i = 1; i < anchors.length; i++) for (let j = 0; j < 2; j++) {
      expect(anchors[i]![j]! / anchors[i - 1]![j]!).toBeGreaterThanOrEqual(1.1);
    }
    expect(maxJump).toBeLessThanOrEqual(0.06);
  });

  it('has more sparks with fuel and wind, fewer in rain, and bounded cooling bursts', () => {
    const counts = (strength: number, wind: number, rain: number, cap = 24) => {
      const sparks = new FireSparks(seed);
      let state = seed;
      const former = new AirFlight(EMBER, { every: 550, cap }, () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
      });
      const fire: SparkFire = { x: 0, y: -2, ground: 0, strength, wind, rain, heat: 0.6, fedAt: -Infinity, tear: 0, tipX: 2, tipY: -5, cap };
      const counts: number[] = [], bursts: number[] = [], cracks: number[] = [];
      for (let t = 0; t < 61_000; t += 50) {
        if (t === 1500) fire.fedAt = t;
        if (t === 3000) fire.tear = 1;
        if (baseline) former.step(t, true, () => [0, -2], wind);
        else if (sparks.step(t, fire)) cracks.push(t);
        const alive = (baseline ? former.slots : sparks.grains).filter((p) => p && t - p.born < p.life);
        expect(alive.length).toBeLessThanOrEqual(cap);
        counts.push(alive.length);
        bursts.push(alive.filter((p) => p?.born === t).length);
      }
      if (!baseline && strength > 0) {
        const p = sparks.grains.find((p) => Number.isFinite(p.born))!;
        const out = newSparkPlace();
        const palette = Array.from({ length: 20 }, (_, i) => {
          sparkPlace(out, p, p.born + p.life * i / 20);
          return FIRE_SPARK_TINTS.indexOf(out.tint as (typeof FIRE_SPARK_TINTS)[number]);
        });
        expect(palette).toEqual([...palette].sort((a, b) => a - b));
        expect(sparkLanding(p).y).toBe(fire.ground);
        sparks.clear();
        expect(sparks.grains.every((p) => p.born === -Infinity)).toBe(true);
      }
      return { mean: mean(counts.slice(100)), bursts, cracks };
    };
    const low = counts(0.6, 0, 0), one = counts(1, 0, 0), high = counts(1.5, 0, 0);
    const storm = counts(1.5, 2.5, 0), rain = counts(1.5, 2.5, 0.9, 10);
    console.info({ low: low.mean, one: one.mean, high: high.mean, storm: storm.mean, rain: rain.mean });
    expect(low.mean).toBeLessThan(one.mean);
    expect(one.mean).toBeLessThan(high.mean);
    expect(high.mean).toBeLessThan(storm.mean);
    expect(rain.mean).toBeLessThan(low.mean);
    expect(high.bursts[30]).toBeGreaterThanOrEqual(8);
    expect(high.bursts[60]).toBeGreaterThanOrEqual(2);
    expect(high.cracks.filter((time) => time >= 1500 && time < 2000)).toHaveLength(3);
    expect(high.cracks.length).toBeGreaterThan(one.cracks.length);
    expect(rain.cracks.length).toBeLessThan(high.cracks.length);
    expect(counts(0, 0, 0).cracks).toHaveLength(0);
    const cracks = high.cracks.filter((time) => time > 3000);
    for (let i = 1; i < cracks.length; i++) {
      expect(cracks[i]! - cracks[i - 1]!).toBeGreaterThanOrEqual(1750);
      expect(cracks[i]! - cracks[i - 1]!).toBeLessThanOrEqual(6750);
    }
  });

  it('rewrites on a due step with a single 40 × 56 upload', () => {
    const times: number[] = [];
    const uploads: number[] = [];
    const outline = new FlameOutline(seed);
    const air = { heat: 0.5, wind: 0, rain: 0, flare: 0, strength: 1, wild: 1, cold: 0 };
    const upload = (pixels: Uint8ClampedArray) => uploads.push(pixels.byteLength);
    const drawing = warmDrawings[0]!;
    for (let i = 1; i <= 2000; i++) {
      const start = performance.now();
      if (!baseline) {
        outline.step(i * 200, air, drawing, upload);
        outline.step(i * 200, air, drawing, upload);
      }
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    console.info({ medianMs: times[1000], worstMs: times.at(-1), uploads: uploads.length });
    expect(uploads).toHaveLength(2000);
    expect(uploads.every((size) => size === 40 * 56 * 4)).toBe(true);
    const replay = new FlameOutline(seed);
    replay.step(400_000, air, drawing, () => {});
    expect(replay.bytes).toEqual(outline.bytes);
    outline.step(500_000, { ...air, wild: 0 }, drawing, upload);
    expect(uploads).toHaveLength(2000);
  });
});

if (process.env.FLAME_STILLS === '1') {
  for (const [name, wind, rain] of [['calm', 0, 0], ['storm', 2.5, 0], ['rain', 0.65, 0.94]] as const) {
    const scale = 3, gap = 12;
    const w = width * scale + gap, h = height * scale + gap;
    const png = new PNG({ width: w * 8 + gap, height: h * 4 + gap });
    for (let i = 0; i < png.data.length; i += 4) png.data.set([25, 43, 29, 255], i);
    const frames = [...take(3, wind, rain, false, 1, true).slice(0, 8), ...take(5, wind, rain, false, 1, false).slice(0, 24)];
    frames.forEach(({ pixels }, i) => {
      const ox = gap + i % 8 * w, oy = gap + Math.floor(i / 8) * h;
      for (let y = 0; y < height * scale; y++) for (let x = 0; x < width * scale; x++) {
        const src = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4;
        if (pixels[src + 3]) png.data.set(pixels.subarray(src, src + 4), ((oy + y) * png.width + ox + x) * 4);
      }
    });
    writeFileSync(`.scratch/LIVE-${name}.png`, PNG.sync.write(png));
  }
}
