import { describe, expect, it } from 'vitest';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke } from '../src/fire-smoke';
import { seeded } from '../src/flicker';
import { airRelations, flameBond, FRAME, gustResponse, measureCases, overTheTip, plumeOver, sampleSmoke, smokeCases, weatherJump, worstPlume } from './fire-smoke-cases';

/** of all the smoke that shows, the least part that stands in the first flame height over the tip */
const LEAST_OVER_TIP = 0.3;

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
      // the ring of stones is 50 art px wide: narrower than it at every moment (46.1 at the worst, in the calm between two fronts of the everyday wind)
      if (fuel <= 1) expect.soft(seen.thick.worst, `${name}, ${fuel} logs, thickness`).toBeLessThanOrEqual(47);
    }
  }, 60_000);

  it.each([
    ['calm', { wind: 0.3, gustiness: 0.35, rain: 0, storm: 0, direction: 0 }],
    ['the filmed wind', { wind: 1.53, gustiness: 0.88, rain: 0.05, storm: 0.9, direction: 0.965 }],
    ['the filmed rain', { wind: 2.25, gustiness: 0.88, rain: 0.92, storm: 0.9, direction: 0.965 }],
  ] as const)('stands over the tip of the flame, %s', (name, weather) => {
    for (const fuel of [0.5, 1, 3]) {
      const { aside, share, gap, climb } = overTheTip(fuel, weather);
      console.info('TIP', name, fuel, Object.entries({ aside, share, gap, climb }).map(([key, { middle, bad }]) => `${key} ${middle.toFixed(2)} bad ${bad.toFixed(2)}`).join(' | '));
      expect.soft(aside.bad, `${name}, ${fuel} logs, its middle from the tip, on the flame's width`).toBeLessThanOrEqual(0.5);
      expect.soft(share.middle, `${name}, ${fuel} logs, its share in the first flame height`).toBeGreaterThanOrEqual(LEAST_OVER_TIP);
      expect.soft(gap.bad, `${name}, ${fuel} logs, empty rows over the tip`).toBeLessThanOrEqual(4);
      expect.soft(climb.middle, `${name}, ${fuel} logs, climb on slide`).toBeGreaterThanOrEqual(1);
    }
  }, 60_000);
});
