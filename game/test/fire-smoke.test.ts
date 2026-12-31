import { describe, expect, it } from 'vitest';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke } from '../src/fire-smoke';
import { seeded } from '../src/flicker';
import { WindDrift, WindField, WindGrid, windAtHeight, windSample } from '../src/wind-field';
import { airRelations, flameBond, flightProfile, flightRateDifference, flightSmoke, flightStep, FRAME, gustResponse, measureCases, overTheTip, plumeOver, sampleSmoke, smokeCases, smokeProfile, weatherJump, worstPlume } from './fire-smoke-cases';

/** of all the smoke that shows, the least part that stands in the first flame height over the tip */
const LEAST_OVER_TIP = 0.3;

describe('a plume in flight', () => {
  it('moves a high puff forward by its speed through a wind step', () => {
    const step = flightStep();
    console.info(step);
    expect.soft(step.instant).toBeCloseTo(0, 8);
    expect(step.moved).toBeLessThanOrEqual(step.speed / 60 + 0.005);
    expect(step.survived).toBe(true);
    expect(step.longMove).toBeLessThanOrEqual(step.longSpeed * 0.064 + 0.005);
  });

  it('slows as it climbs and opens in calm air', () => {
    const calm = flightProfile(0);
    console.info({ calm });
    expect.soft(calm.rise).toBeLessThanOrEqual(0.55);
    expect(calm.width).toBeGreaterThanOrEqual(2);
  });

  it('leans in wind while its upper strands travel at distinct speeds', () => {
    const wind = flightProfile(1.45);
    console.info({ wind });
    expect.soft(wind.spread).toBeGreaterThanOrEqual(1 / 3);
    expect.soft(wind.lean).toBeGreaterThanOrEqual(40);
    expect(wind.lean).toBeLessThanOrEqual(60);
  });

  it('agrees at 60 and 120 steps per second', () => {
    const rms = flightRateDifference();
    console.info({ rms60vs120: rms });
    expect(rms).toBeLessThan(0.1);
  });

  it('lets a strand leave its parent and hang lower', () => {
    const smoke = flightSmoke(1.45);
    let apart = 0;
    for (let frame = 0; frame < 540; frame++) {
      stepFireSmoke(smoke, frame * 1000 / 60, SMOKE_FULL);
      for (const strand of smoke.wisps) {
        if (!strand.fragment || strand.alpha <= 0.003) continue;
        const parent = smoke.wisps.find(p => !p.fragment && p.at === strand.at);
        if (parent && strand.y > parent.y) apart = Math.max(apart, Math.abs(strand.x - parent.x));
      }
    }
    expect(apart).toBeGreaterThan(0.75);
  });
});

it('changes what smoke the air can make and narrows the chance in a still night', () => {
  for (const [name, passes] of airRelations(measureCases())) expect(passes, name).toBe(true);
});

it('leans the foot with a travelling gust on either side', () => {
  for (const side of [1, -1]) {
    const { lagMs, sameSide } = gustResponse(side);
    expect(sameSide).toBe(true);
    expect(lagMs).toBeLessThan(250);
  }
});

it('keeps the summed ink continuous through a dry to storm jump', () => {
  const { jump, seed } = weatherJump();
  expect(jump, `seed ${seed}`).toBeLessThanOrEqual(0.08);
});

it('leaves less smoke on a hot flame and lets go a puff when the flame sinks', () => {
  const { correlation, sinkRatio } = flameBond();
  expect(correlation).toBeLessThanOrEqual(-0.4);
  expect(sinkRatio).toBeGreaterThanOrEqual(1.5);
});

describe('the column fits the flame that is seen', () => {
  it.each([['calm', {}], ['storm wind', { wind: 1.3 }], ['rain', { rain: 0.92 }]] as const)('grows and shrinks with its wood, %s', (name, weather) => {
    const small = plumeOver(0.5, weather), one = plumeOver(1, weather), big = plumeOver(3, weather);
    console.info(name, { small, one, big });
    for (const key of ['tall', 'girth', 'ink'] as const) {
      expect(one[key] / small[key], `${key}, half a log to one`).toBeGreaterThanOrEqual(1.25);
      expect(big[key] / one[key], `${key}, one log to three`).toBeGreaterThanOrEqual(1.25);
    }
  });

  it('is small over a flame the rain beats down, and see-through', () => {
    for (const fuel of [0.5, 1, 3]) {
      const dry = plumeOver(fuel), wet = plumeOver(fuel, { rain: 0.92 });
      expect(wet.tall / dry.tall).toBeLessThanOrEqual(0.7);
      expect(wet.ink / dry.ink).toBeLessThanOrEqual(0.8);
      expect(wet.alpha).toBeLessThanOrEqual(0.4);
    }
  });

  it('shrinks and grows on one fire as its flame does, with no jump', () => {
    const smoke = newFireSmoke(seeded(5));
    smoke.air = smokeCases[1]!.air;
    const inks: number[] = [];
    for (let frame = 0; frame < 900; frame++) {
      const small = frame >= 300 && frame < 600;
      [smoke.seenTall, smoke.seenWide] = small ? [2.5, 3.5] : [8, 8];
      stepFireSmoke(smoke, frame * FRAME, SMOKE_FULL);
      inks.push(sampleSmoke(smoke).ink);
    }
    const mean = (from: number, to: number) => inks.slice(from, to).reduce((sum, n) => sum + n, 0) / (to - from);
    const before = mean(150, 300), least = mean(480, 600), after = mean(780, 900);
    expect(least).toBeLessThan(before / 3);
    expect(after).toBeGreaterThan(least * 3);
    expect(Math.max(...inks.slice(1).map((n, i) => Math.abs(n - inks[i]!))) / Math.max(...inks)).toBeLessThanOrEqual(0.08);
  });

  it.each([
    ['calm', { wind: 0.3, gustiness: 0.35, rain: 0, storm: 0 }],
    ['dry storm wind', { wind: 1.5, gustiness: 0.62, rain: 0.05, storm: 0.9 }],
    ['rain', { wind: 2.25, gustiness: 0.78, rain: 0.92, storm: 0.9 }],
  ] as const)('is never a solid cloud at its worst moment of a minute, %s', (name, weather) => {
    for (const fuel of [0.5, 1, 3]) {
      const seen = worstPlume(fuel, weather);
      console.info(name, fuel, Object.entries(seen).map(([key, { middle, worst }]) => `${key} ${middle.toFixed(2)} worst ${worst.toFixed(2)}`).join(' | '));
      expect.soft(seen.densest.worst, `${name}, ${fuel} logs, densest`).toBeLessThanOrEqual(weather.rain > 0.5 ? 0.5 : 0.62);
      expect.soft(seen.beside.worst, `${name}, ${fuel} logs, thickness on the flame's width`).toBeLessThanOrEqual(1.9);
      // the ring of stones is 50 art px wide
      if (fuel <= 1) expect.soft(seen.thick.worst, `${name}, ${fuel} logs, thickness`).toBeLessThanOrEqual(45);
    }
  }, 60_000);

  it.each([
    ['calm', { wind: 0.3, gustiness: 0.35, rain: 0, storm: 0, direction: 0 }],
    ['the filmed wind', { wind: 1.53, gustiness: 0.88, rain: 0.05, storm: 0.9, direction: 0.965 }],
    ['the filmed rain', { wind: 2.25, gustiness: 0.88, rain: 0.92, storm: 0.9, direction: 0.965 }],
  ] as const)('stands over the tip of the flame, %s', (name, weather) => {
    for (const fuel of [0.5, 1, 3]) {
      const { aside, share, gap, climb, join } = overTheTip(fuel, weather);
      console.info('TIP', name, fuel, 'join', join, Object.entries({ aside, share, gap, climb }).map(([key, { middle, bad }]) => `${key} ${middle.toFixed(2)} bad ${bad.toFixed(2)}`).join(' | '));
      expect.soft(aside.bad, `${name}, ${fuel} logs, its middle from the tip, on the flame's width`).toBeLessThanOrEqual(0.5);
      expect.soft(share.middle, `${name}, ${fuel} logs, its share in the first flame height`).toBeGreaterThanOrEqual(LEAST_OVER_TIP);
      // smoke leaves in pulses: still air keeps it on the tip, a gust may carry one puff off before the next
      expect.soft(gap.bad, `${name}, ${fuel} logs, empty rows over the tip`).toBeLessThanOrEqual(weather.wind < 1 ? 4 : 12);
      expect.soft(climb.middle, `${name}, ${fuel} logs, climb on slide`).toBeGreaterThanOrEqual(1);
    }
  }, 60_000);
});

it('lets the lower smoke follow a turn while the high smoke holds its own course', () => {
  const make = () => Object.assign(newFireSmoke(seeded(5), true), { tipRise: 2, windAtHeight: () => 0 });
  const still = make(), turning = make();
  let time = 0;
  for (; time < 6000; time += FRAME) {
    stepFireSmoke(still, time, SMOKE_FULL);
    stepFireSmoke(turning, time, SMOKE_FULL);
    if (time > 2000 && still.wisps.some(p => !p.released && p.alpha >= 0.01)
      && still.wisps.some(p => p.released && -p.y > 7 && p.alpha >= 0.01)) break;
  }
  turning.lean = 2;
  turning.x = 2;
  stepFireSmoke(still, time + FRAME, SMOKE_FULL);
  stepFireSmoke(turning, time + FRAME, SMOKE_FULL);
  let low = 0, high = 0;
  for (const [i, puff] of still.wisps.entries()) {
    if (puff.alpha < 0.01) continue;
    const shifted = turning.wisps[i]!;
    const dx = Math.abs(turning.rootX + shifted.x - still.rootX - puff.x);
    if (-puff.y * 4 > 28) {
      high++;
      expect(dx).toBeLessThan(0.025);
    } else if (-puff.y * 4 < 8) {
      low++;
      expect(dx).toBeGreaterThan(0.1);
    }
  }
  expect(low).toBeGreaterThan(0);
  expect(high).toBeGreaterThan(0);
});

it('makes a fed root thicker than a dying fire in still air, and a steady fire thinnest', () => {
  const fed = smokeProfile('fed'), dying = smokeProfile('dying'), steady = smokeProfile('steady');
  console.info({ fed: fed.root, dying: dying.root, steady: steady.root, peaks: [fed.densest, dying.densest, steady.densest] });
  expect(fed.root).toBeGreaterThan(dying.root);
  expect(dying.root).toBeGreaterThan(steady.root);
  expect(fed.bands[fed.peak]!.opacity).toBeGreaterThan(dying.bands[dying.peak]!.opacity);
  expect(dying.bands[dying.peak]!.opacity).toBeGreaterThan(steady.bands[steady.peak]!.opacity);
  expect(fed.densest).toBeGreaterThan(dying.densest);
  expect(dying.densest).toBeGreaterThan(steady.densest);
  expect(fed.densest).toBeLessThanOrEqual(0.78);
  expect(dying.densest).toBeLessThanOrEqual(0.78);
  expect(steady.densest).toBeLessThanOrEqual(0.62);
  expect(smokeProfile('rain').densest).toBeLessThanOrEqual(0.5);
});

it.each(['fed', 'dying', 'steady', 'wind', 'storm', 'rain', 'mist'] as const)('thins up the column and dissolves before the end, %s', (condition) => {
  const { bands, peak, bandHeight, height, end } = smokeProfile(condition, condition === 'rain' ? 4 : 8);
  console.info(condition, { height, peak: (peak + 0.5) * bandHeight, 'bands (sum/strongest/overlap)': bands.map(({ opacity, single, overlap }) =>
    [opacity, single, overlap].map(n => n.toFixed(3)).join('/')).join(' ') });
  expect.soft((peak + 0.5) * bandHeight).toBeLessThanOrEqual(height / 4);
  for (let i = peak + 1; i < bands.length; i++) {
    expect.soft(bands[i]!.opacity, `band at ${i * bandHeight} art px`).toBeLessThan(bands[i - 1]!.opacity);
  }
  expect.soft(bands.at(-1)!.opacity).toBe(0);
  expect.soft(end).toBeLessThan(0.01);
});

it('feels a travelling gust at 10, 30 and 50 art px in order', () => {
  const field = new WindField(), grid = new WindGrid(field), drift = new WindDrift(), out = windSample();
  const weather = { strength: 1.35, gustiness: 0.8, direction: 0 };
  const heights = [0, 10, 30, 50];
  const traces = heights.map(() => [] as number[]);
  for (let i = 0; i < 200; i++) {
    const time = 5 + i / 40;
    drift.at(time, weather);
    field.set(time, weather, drift.x, drift.y, undefined, 0, drift.breath);
    grid.build(1390, 860, 1770, 930);
    for (const [j, height] of heights.entries()) traces[j]!.push(windAtHeight(grid, 1536, 896, height, 0, out));
  }
  const peaks = traces.map(trace => trace.indexOf(Math.max(...trace)));
  console.info({ gustPeaks: peaks.map(i => 5 + i / 40) });
  for (let i = 1; i < peaks.length; i++) expect(peaks[i]!).toBeGreaterThan(peaks[i - 1]!);
});
