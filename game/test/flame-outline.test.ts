import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { CAMPFIRE_SPLIT, EFFECTS } from '../src/effects';
import { FlameLife } from '../src/flame-life';
import { FLAME_COLOURS, FlameOutline, flameWood, LIVE_FLAME } from '../src/flame-outline';
import { easeStrength, fireStrength } from '../src/fire-strength';
import { FIRE_SPARK_KEY, FIRE_SPARK_TINTS, FireSparks, newSparkPlace, sparkLanding, sparkPlace, type SparkFire } from '../src/fire-sparks';
import { AIR_PREFIX } from '../src/idle-air';
import { HEARTH_FIELD, HearthFlame } from '../src/room-flames';
import { flameStills, sheetWood } from './helpers/flame-sheet';

const def = EFFECTS.campfire;
const [sheetWidth, sheetHeight] = def.frame;
const { width, height, centre, left, top, woodRow, split: { row: logs } } = LIVE_FLAME;
const stills = flameStills, wood = sheetWood;
const seed = 329;
const still = { wind: 0, rain: 0, flare: 0, strength: 1, burnt: 0 };
type Weather = Partial<typeof still>;
interface Step { pixels: Uint8ClampedArray; drawing: number; time: number; tall: number }

/** The steps of one fire over `seconds`, its heat and its wood from its own life. */
function take(seconds: number, weather: Weather = {}, from = seed): Step[] {
  const life = new FlameLife(from, CAMPFIRE_SPLIT.bands);
  const outline = new FlameOutline(from);
  const steps: Step[] = [];
  const air = { ...still, ...weather, heat: 0, wild: 1 };
  for (let time = 1000; time < 1000 + seconds * 1000; time += 1000 / 60) {
    life.step(time, air.wind, air.rain, air.flare, air.strength);
    air.heat = life.heat;
    outline.step(time, air, wood, life.frame, (pixels) => steps.push({ pixels: pixels.slice(), drawing: life.frame, time, tall: outline.seenTall }));
  }
  return steps;
}

const lit = (pixels: Uint8ClampedArray, x: number, y: number) => x >= 0 && x < width && y >= 0 && pixels[(y * width + x) * 4 + 3]! > 0;
const mean = (counts: number[]) => counts.reduce((sum, n) => sum + n, 0) / counts.length;

function mask(pixels: Uint8ClampedArray): string {
  const bits = Buffer.alloc(width * logs);
  for (let i = 0; i < bits.length; i++) bits[i] = Number(pixels[4 * i + 3] !== 0);
  return bits.toString('latin1');
}

/** How a row over the logs is wider than the row under it, px: 0 unless it is by more than 35% of that row (and 2 px, for a tip two px wide) where the two are one body. */
function shelf(pixels: Uint8ClampedArray): number {
  let worst = 0, under = 0;
  for (let y = logs; y > 0; y--) {
    let first = -1, last = -1;
    for (let x = 0; x < width; x++) if (lit(pixels, x, y)) {
      if (first < 0) first = x;
      last = x;
    }
    const span = first < 0 ? 0 : last - first + 1;
    if (y < logs && under && span - under > Math.max(2, under * 0.35)) worst = Math.max(worst, span - under);
    under = span;
  }
  return worst;
}

/** The longest level run of the outline higher than 4 px over the logs: lit pixels in a row with nothing over them, or nothing under. */
function level(pixels: Uint8ClampedArray): number {
  let worst = 0;
  for (let y = 0; y < logs - 4; y++) for (const side of [-1, 1]) {
    let run = 0;
    for (let x = 0; x < width; x++) {
      run = lit(pixels, x, y) && !lit(pixels, x, y + side) ? run + 1 : 0;
      worst = Math.max(worst, run);
    }
  }
  return worst;
}

/** The widest square shoulder: columns side by side whose tops, over 5 px from the logs, stand within 2 px of each other. */
function shoulder(pixels: Uint8ClampedArray): number {
  const tops = Array.from({ length: width }, (_, x) => {
    let y = 0;
    while (y < logs && !lit(pixels, x, y)) y++;
    return y < logs - 5 ? y : Infinity;
  });
  let worst = 0;
  for (let from = 0; from < width; from++) {
    let high = Infinity, low = -Infinity;
    for (let x = from; x < width && tops[x]! < Infinity; x++) {
      high = Math.min(high, tops[x]!);
      low = Math.max(low, tops[x]!);
      if (low - high > 2) break;
      worst = Math.max(worst, x - from + 1);
    }
  }
  return worst;
}

const WEATHERS = { calm: {}, gusty: { wind: 1.25 }, storm: { wind: 2.5 }, rain: { wind: 1, rain: 0.9 } } as const;

describe('the open flame as one field of heat', () => {
  it.each(Object.entries(WEATHERS))('has no shelf, no level edge and no square shoulder in 600 steps, %s', (name, weather) => {
    const steps = take(56, weather).slice(0, 600);
    expect(steps).toHaveLength(600);
    const shelves = steps.map(({ pixels }) => shelf(pixels)).filter(Boolean);
    const levels = steps.map(({ pixels }) => level(pixels));
    const shoulders = steps.map(({ pixels }) => shoulder(pixels));
    console.info({ name, square: shoulders.filter((n) => n >= 8).length, widestShoulder: Math.max(...shoulders), shelves: shelves.length, widest: Math.max(0, ...shelves), levelRuns: levels.filter((n) => n >= 6).length, longest: Math.max(...levels) });
    expect(shelves).toHaveLength(0);
    expect(Math.max(...shoulders)).toBeLessThan(8);
    expect(Math.max(...levels)).toBeLessThan(6);
  });

  it('has at least 300 outlines a minute and at most 5% repeats at any lag up to 10 s', () => {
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

  it('changes at most 30% of the lit outline between calm steps', () => {
    const masks = take(60).map(({ pixels }) => mask(pixels));
    let worst = 0;
    for (let i = 1; i < masks.length; i++) {
      const a = masks[i - 1]!, b = masks[i]!;
      let changed = 0, either = 0;
      for (let p = 0; p < a.length; p++) {
        changed += Number(a[p] !== b[p]);
        either += Number(a.charCodeAt(p) || b.charCodeAt(p));
      }
      worst = Math.max(worst, changed / either);
    }
    console.info({ worstCalmChange: worst });
    expect(worst).toBeLessThanOrEqual(0.30);
  });

  it('grows with its wood, with no jump', () => {
    const size = (strength: number) => {
      const masks = take(20, { strength }).map(({ pixels }) => mask(pixels));
      return [mean(masks.map((m) => logs - Math.floor(m.indexOf('\x01') / width))), mean(masks.map((m) => m.replaceAll('\x00', '').length))];
    };
    const anchors = [0.5, 1, 2, 3].map((fuel) => size(fireStrength(fuel)));
    // a log fed to half a log, read at every step of the longest usual hold
    let strength = fireStrength(0.5), maxJump = 0, steps = 0;
    let before = size(strength);
    for (; strength < fireStrength(1.5) - 0.01; steps++) {
      strength = easeStrength(strength, fireStrength(1.5), 118);
      const now = size(strength);
      for (let j = 0; j < 2; j++) maxJump = Math.max(maxJump, Math.abs(now[j]! / before[j]! - 1));
      before = now;
    }
    console.info({ fuelHeightAndArea: anchors, maxJump, fedMs: steps * 118 });
    for (let i = 1; i < anchors.length; i++) for (let j = 0; j < 2; j++) expect(anchors[i]![j]! / anchors[i - 1]![j]!).toBeGreaterThanOrEqual(1.1);
    expect(maxJump).toBeLessThanOrEqual(0.06);
  });

  it('leans to the side the wind blows, further in a harder one, 35 to 45 degrees in a storm', () => {
    const lean = (wind: number) => mean(take(40, { wind }).slice(20).map(({ pixels }) => {
      const y = Math.floor(mask(pixels).indexOf('\x01') / width);
      const row = Array.from({ length: width }, (_, x) => x).filter((x) => lit(pixels, x, y));
      return Math.atan2(mean(row) + 0.5 - centre, woodRow - y) * 180 / Math.PI;
    }));
    const right = [0, 0.6, 1.25, 1.9, 2.5].map(lean), storm = lean(-2.5);
    console.info({ right, storm });
    expect(Math.abs(right[0]!)).toBeLessThan(4);
    for (let i = 1; i < right.length; i++) expect(right[i]!).toBeGreaterThan(right[i - 1]! + 4);
    for (const angle of [right.at(-1)!, -storm]) {
      expect(angle).toBeGreaterThanOrEqual(35);
      expect(angle).toBeLessThanOrEqual(45);
    }
  });

  it('stands at least two thirds of its dry height in a full rain', () => {
    const tall = (rain: number) => mean(take(40, { rain }).map(({ pixels }) => logs - Math.floor(mask(pixels).indexOf('\x01') / width)));
    const dry = tall(0), wet = tall(1);
    console.info({ dry, wet });
    expect(wet / dry).toBeGreaterThanOrEqual(0.66);
    expect(wet / dry).toBeLessThanOrEqual(0.85);
  });

  it('is never cut by the edge of its picture', () => {
    let nearest = Infinity;
    for (const from of [seed, 7, 90210]) for (const wind of [-2.5, 0, 2.5]) for (const { pixels } of take(60, { wind, strength: 1.5, flare: 1 }, from)) {
      for (let y = 0; y < logs; y++) for (let x = 0; x < width; x++) if (lit(pixels, x, y)) nearest = Math.min(nearest, x, y, width - 1 - x);
    }
    console.info({ nearestToTheEdge: nearest });
    expect(nearest).toBeGreaterThan(0);
  });

  it('wears the sheet\'s colours alone, over the sheet\'s own wood', () => {
    const colours = new Set<number>(FLAME_COLOURS);
    for (const { pixels, drawing } of [...take(5), ...take(5, { wind: 2.5, rain: 0.8 }), ...take(5, { strength: 1.5, flare: 1 })]) {
      const source = stills[drawing]!;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        const own = x >= left && x < left + sheetWidth && y >= top ? ((y - top) * sheetWidth + x - left) * 4 : -1;
        const same = own >= 0 && [0, 1, 2, 3].every((c) => pixels[at + c] === source[own + c]);
        if (y >= woodRow && own < 0) expect(pixels[at + 3]).toBe(0);
        else if (pixels[at + 3] && !same) expect(colours.has((pixels[at]! << 16) | (pixels[at + 1]! << 8) | pixels[at + 2]!)).toBe(true);
      }
    }
  });

  // any drawing of burning logs, not the sheet's alone: one log on the slant, the sheet's two crossed, and a stack
  const pile = (rows: (x: number) => number) => {
    const data = new Uint8ClampedArray(sheetWidth * sheetHeight * 4);
    for (let x = 4; x < 36; x++) for (let y = rows(x); y < rows(x) + 6; y++) data.set([0x5a, 0x32, 0x21, 255], (y * sheetWidth + x) * 4);
    return flameWood([data]);
  };
  const piles = { slant: pile((x) => 42 + Math.floor(x / 6)), sheet: wood, stack: pile((x) => 40 + Math.floor(Math.abs(x - 20) / 3)) };

  it.each(Object.entries(piles))('stands on the wood that is drawn, with no level foot: %s', (name, logsOf) => {
    let flat = 0, burning = 0, over = 0, before = 0, steps = 0;
    const outline = new FlameOutline(seed);
    const colours = new Set<number>(FLAME_COLOURS);
    for (let time = 1000; time < 21_000; time += 1000 / 60) outline.step(time, { ...still, heat: 0.5, wild: 1 }, logsOf, 0, (pixels) => {
      steps++;
      const hot = (x: number, y: number): boolean => {
        const at = ((y + top) * width + x + left) * 4;
        return pixels[at + 3]! > 0 && colours.has((pixels[at]! << 16) | (pixels[at + 1]! << 8) | pixels[at + 2]!);
      };
      let run = 0, last = -1;
      for (let x = 12; x < 28; x++) {
        const line = logsOf.crest[x]!;
        // the flame reaches the wood in every column of its middle
        if (!hot(x, line - 1)) continue;
        burning++;
        let y = line;
        while (hot(x, y)) y++;
        if (y > line) before++;
        const at = ((line - 2 + top) * width + x + left) * 4;
        if (hot(x, line - 1) && ((pixels[at]! << 16) | (pixels[at + 1]! << 8) | pixels[at + 2]!) !== FLAME_COLOURS[4]) over++;
        run = y === last ? run + 1 : 1;
        last = y;
        flat = Math.max(flat, run);
      }
    });
    console.info({ name, reached: burning / (16 * steps), before: before / burning, dimRoot: over / burning, flat });
    expect(burning / (16 * steps)).toBeGreaterThan(0.97);
    // some tongues lick down before a log, and most do not
    expect(before / burning).toBeGreaterThan(0.1);
    expect(before / burning).toBeLessThan(0.6);
    // the level run of its lower edge: it was 26 px on every fire
    expect(flat).toBeLessThan(12);
  });

  it('has more sparks with fuel and wind, fewer in rain, and bounded cooling bursts', () => {
    const counts = (strength: number, wind: number, rain: number, cap = 24) => {
      const sparks = new FireSparks(seed);
      const fire: SparkFire = { x: 0, y: -2, ground: 0, strength, wind, rain, heat: 0.6, fedAt: -Infinity, tear: 0, tipX: 2, tipY: -5, cap };
      const counts: number[] = [], bursts: number[] = [], cracks: number[] = [];
      for (let t = 0; t < 61_000; t += 50) {
        if (t === 1500) fire.fedAt = t;
        fire.sinceFeed = t - fire.fedAt!;
        if (t === 3000) fire.tear = 1;
        if (sparks.step(t, fire)) cracks.push(t);
        const alive = sparks.grains.filter((p) => p && t - p.born < p.life);
        expect(alive.length).toBeLessThanOrEqual(cap);
        counts.push(alive.length);
        bursts.push(alive.filter((p) => p?.born === t).length);
      }
      if (strength > 0) {
        const p = sparks.grains.find((p) => Number.isFinite(p.born) && !p.up)!;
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
    expect(high.bursts[60]).toBeGreaterThanOrEqual(2);
    expect(high.cracks.some((time) => time >= 1500 && time <= 1600)).toBe(true);
    expect(high.cracks.length).toBeGreaterThan(one.cracks.length);
    expect(rain.cracks.length).toBeLessThan(high.cracks.length);
    expect(counts(0, 0, 0).cracks).toHaveLength(0);
  });

  it('sends embers from its tip up on the heat and along the wind: over the flame in calm and wind, out in the air, none from a dead fire', () => {
    const fly = (strength: number, wind: number, rain: number, fed = false) => {
      const sparks = new FireSparks(seed), out = newSparkPlace();
      const fire: SparkFire = { x: 0, y: -2, ground: 0, strength, wind, rain, heat: 0.6, fedAt: -Infinity, tear: 0, tipX: 1, tipY: -18, cap: 24 };
      const born = new Set<string>(), over = new Set<string>();
      let lowest = -Infinity, aside = 0, n = 0;
      for (let t = 0; t < 60_000; t += 33) {
        if (fed) fire.sinceFeed = t % 2600;
        sparks.step(t, fire);
        for (const [i, p] of sparks.grains.entries()) {
          if (!p.up || t - p.born >= p.life) continue;
          sparkPlace(out, p, t, (_x, _y, at) => Object.assign(at, { x: wind, y: 0, strength: Math.abs(wind) }));
          born.add(`${i},${p.born}`);
          if (out.y < fire.tipY - 4) over.add(`${i},${p.born}`);
          lowest = Math.max(lowest, out.y);
          if (t - p.born > p.life / 2) { aside += out.x - p.x; n++; }
          sparkPlace(out, p, p.born + p.life);
          expect(out.alpha).toBe(0);
        }
      }
      return { born: born.size, over: over.size / Math.max(1, born.size), lowest, aside: aside / Math.max(1, n) };
    };
    const calm = fly(1, 0, 0), storm = fly(1, 2.5, 0), back = fly(1, -2.5, 0), rain = fly(1, 2.5, 0.9), fed = fly(1, 0, 0, true);
    console.info({ calm, storm, rain, fed });
    for (const f of [calm, storm]) {
      expect(f.over).toBeGreaterThan(0.9);
      // from the tip up, never under it
      expect(f.lowest).toBeLessThanOrEqual(-18);
    }
    expect(storm.born).toBeGreaterThan(2 * calm.born);
    expect(fed.born).toBeGreaterThan(1.4 * calm.born);
    expect(rain.born).toBeLessThan(0.4 * storm.born);
    expect(Math.abs(calm.aside)).toBeLessThan(2);
    expect(storm.aside).toBeGreaterThan(8);
    expect(back.aside).toBeLessThan(-8);
    expect(fly(0, 2.5, 0).born).toBe(0);
  });

  it('is drawn once a step, in well under a millisecond', () => {
    const times: number[] = [];
    const uploads: number[] = [];
    const outline = new FlameOutline(seed);
    const air = { ...still, heat: 0.5, wild: 1 };
    const upload = (pixels: Uint8ClampedArray) => uploads.push(pixels.byteLength);
    for (let i = 1; i <= 2000; i++) {
      const start = performance.now();
      outline.step(i * 200, air, wood, 0, upload);
      outline.step(i * 200, air, wood, 0, upload);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    console.info({ medianMs: times[1000], worstMs: times.at(-1), uploads: uploads.length });
    expect(times[1000]).toBeLessThan(0.6);
    expect(uploads).toHaveLength(2000);
    expect(uploads.every((size) => size === width * height * 4)).toBe(true);
    const replay = new FlameOutline(seed);
    replay.step(400_000, air, wood, 0, () => {});
    expect(replay.bytes).toEqual(outline.bytes);
    outline.step(500_000, { ...air, wild: 0 }, wood, 0, upload);
    expect(uploads).toHaveLength(2000);
  });
});

it('a spark covers nothing from a light: it wears a key of the air', () => {
  const world = readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8');
  expect(FIRE_SPARK_KEY.startsWith(AIR_PREFIX)).toBe(true);
  expect(world).toContain('wild.images[i] = this.add.image(0, 0, FIRE_SPARK_KEY)');
  expect(world).toContain('make(FIRE_SPARK_KEY, 1, 1');
});

it('stands as high as its light is strong: over a burn, in the rain and with a fed log the two go the same way', () => {
  // the flame's mean height over its logs and its mean light over twelve seconds of each state
  const at = (weather: Weather): [number, number] => {
    const life = new FlameLife(seed, CAMPFIRE_SPLIT.bands);
    const outline = new FlameOutline(seed);
    const air = { ...still, ...weather, heat: 0, wild: 1 };
    const tall: number[] = [], light: number[] = [];
    for (let time = 1000; time < 13_000; time += 1000 / 60) {
      life.step(time, air.wind, air.rain, air.flare, air.strength);
      air.heat = life.heat;
      outline.step(time, air, wood, life.frame, () => {});
      if (time < 3000) continue;
      tall.push(outline.seenTall);
      light.push(life.burn);
    }
    return [mean(tall), mean(light)];
  };
  const burn = [4, 3, 2, 1, 0.6, 0.3, 0.1].map((fuel) => at({ strength: fireStrength(fuel) }));
  for (let i = 1; i < burn.length; i++) {
    expect(burn[i]![0]).toBeLessThan(burn[i - 1]![0]);
    expect(burn[i]![1]).toBeLessThan(burn[i - 1]![1]);
  }
  const dry = burn[3]!, rain = at({ rain: 1 }), fed = at({ flare: 1 });
  for (const k of [0, 1] as const) {
    expect(rain[k]).toBeLessThan(dry[k]);
    expect(fed[k]).toBeGreaterThan(dry[k]);
  }
});

it('holds the foot while a gust moves the tip', () => {
  const left = new FlameOutline(seed), right = new FlameOutline(seed);
  for (const [outline, wind] of [[left, -1.25], [right, 1.25]] as const) {
    const air = { ...still, wind, heat: 0.5, wild: 1 };
    outline.draw(1000, air, wood, 0);
    outline.draw(1800, air, wood, 0);
  }
  const rowMiddle = (outline: FlameOutline, y: number) => {
    const xs = Array.from({ length: width }, (_, x) => x).filter(x => lit(outline.bytes, x, y));
    return (xs[0]! + xs.at(-1)!) / 2;
  };
  for (let up = 1; up <= Math.floor(Math.min(left.seenTall, right.seenTall) / 4); up++) {
    expect.soft(Math.abs(rowMiddle(left, logs - up) - rowMiddle(right, logs - up))).toBeLessThan(1);
  }
  expect(Math.abs(right.seenX - left.seenX)).toBeGreaterThanOrEqual(5);
});

it('keeps windblown tongues joined to the flame and colours their tips red or hotter', () => {
  let loose = 0, purple = 0;
  const rim = FLAME_COLOURS[0];
  for (const wind of [-2.5, -1.25, 1.25, 2.5]) {
    for (const { pixels, tall } of take(8, { wind })) {
      const joined = new Uint8Array(width * logs);
      const queue: number[] = [];
      for (let x = 0; x < width; x++) if (lit(pixels, x, logs - 1)) {
        const i = (logs - 1) * width + x;
        joined[i] = 1;
        queue.push(i);
      }
      for (let i = 0; i < queue.length; i++) {
        const y = Math.floor(queue[i]! / width), x = queue[i]! % width;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(logs - 1, y + 1); yy++) {
          for (let xx = Math.max(0, x - 1); xx <= Math.min(width - 1, x + 1); xx++) {
            const next = yy * width + xx;
            if (joined[next] || !lit(pixels, xx, yy)) continue;
            joined[next] = 1;
            queue.push(next);
          }
        }
      }
      for (let y = logs - tall; y < logs - 2; y++) for (let x = 0; x < width; x++) {
        if (!lit(pixels, x, y)) continue;
        const at = (y * width + x) * 4;
        if (!joined[y * width + x]) loose++;
        if (y < logs - tall / 2 && ((pixels[at]! << 16) | (pixels[at + 1]! << 8) | pixels[at + 2]!) === rim) purple++;
      }
    }
  }
  expect.soft(loose).toBe(0);
  expect.soft(purple).toBe(0);
});

it('keeps at least four fifths of its height from one storm drawing to the next', () => {
  let shortest = 1;
  for (const wind of [-2.5, 2.5]) {
    const steps = take(12, { wind });
    for (let i = 1; i < steps.length; i++) {
      shortest = Math.min(shortest, steps[i]!.tall / steps[i - 1]!.tall);
    }
  }
  console.info({ stormHeightRetained: shortest });
  expect(shortest).toBeGreaterThanOrEqual(0.8);
});

it('breaks long outline runs without adding single-step pixels', () => {
  let long = 0, runs = 0, blink = 0, ink = 0;
  for (const weather of Object.values(WEATHERS)) {
    const steps = take(12, weather);
    for (let i = 1; i < steps.length - 1; i++) {
      const { pixels, tall } = steps[i]!;
      const upperEnd = logs - Math.ceil(tall / 2);
      for (const [dx, dy] of [[1, 0], [0, 1]] as const) for (const side of [-1, 1]) {
        const edge = (x: number, y: number) => y >= 0 && y <= upperEnd && lit(pixels, x, y)
          && !lit(pixels, x + side * dy, y + side * dx);
        for (let y = logs - tall; y <= upperEnd; y++) for (let x = 0; x < width; x++) {
          if (!edge(x, y) || edge(x - dx, y - dy)) continue;
          runs++;
          if (edge(x + dx, y + dy) && edge(x + 2 * dx, y + 2 * dy) && edge(x + 3 * dx, y + 3 * dy)) long++;
        }
      }
      for (let y = logs - tall; y <= upperEnd; y++) for (let x = 0; x < width; x++) {
        if (!lit(pixels, x, y)) continue;
        ink++;
        if (!lit(steps[i - 1]!.pixels, x, y) && !lit(steps[i + 1]!.pixels, x, y)) blink++;
      }
    }
  }
  console.info({ longRuns: long / runs, blink: blink / ink });
  // The same seeds, weather and outline sampler on the previous renderer.
  expect.soft(long / runs).toBeLessThan(0.03963869510867374);
  expect.soft(blink / ink).toBeLessThanOrEqual(0.009039866461445077);
});

it('times two thousand draws of the open flame', () => {
  const outline = new FlameOutline(seed);
  const air = { ...still, heat: 0.5, wild: 1 };
  for (let i = 0; i < 200; i++) outline.draw(i * 74, air, wood, i);
  const start = performance.now();
  for (let i = 200; i < 2200; i++) {
    air.wind = 2 * Math.sin(i / 23);
    outline.draw(i * 74, air, wood, i);
  }
  console.info({ draws: 2000, totalMs: performance.now() - start });
});

it('keeps every camp fire pixel across changes of wind, rain, fuel and wood', () => {
  const flame = new FlameOutline(seed);
  const hash = createHash('sha256');
  for (let i = 0; i < 90; i++) {
    flame.draw(i * 79, { wind: i < 20 ? 0 : i < 55 ? 2.5 : -1.4, rain: i / 90, flare: i % 7 / 12,
      strength: 0.45 + i / 110, burnt: i / 100, heat: (i % 11) / 10, wild: 1 }, wood, i % 12);
    hash.update(flame.bytes);
  }
  expect(hash.digest('hex')).toBe('3ca5647f29c22febfa10800be974080213ddbaff0abc3c2d8a2ee78485d132b4');
});

it('moves the hearth tips through at least nine columns and four rows without a round', () => {
  const hearth = new HearthFlame();
  const x: number[] = [], y: number[] = [], frames: string[] = [];
  let split = 0;
  for (let ms = 0; ms < 60_000; ms += 100) {
    expect(hearth.step(ms, true, true)).toBe(true);
    x.push(hearth.outline.seenX);
    y.push(hearth.outline.seenTall);
    const { bytes } = hearth.outline;
    frames.push(Buffer.from(bytes).toString('base64'));
    const { width } = HEARTH_FIELD;
    for (let row = 0; row < 12; row++) {
      let tongues = 0;
      for (let col = 0; col < width; col++) {
        const at = 4 * (row * width + col) + 3;
        if (bytes[at] && (col === 0 || !bytes[at - 4])) tongues++;
      }
      if (tongues < 2) continue;
      split++;
      break;
    }
  }
  expect(Math.max(...x) - Math.min(...x)).toBeGreaterThanOrEqual(9);
  expect(Math.max(...y) - Math.min(...y)).toBeGreaterThanOrEqual(4);
  expect(split).toBeGreaterThan(300);
  expect(new Set(frames).size).toBe(600);
});
