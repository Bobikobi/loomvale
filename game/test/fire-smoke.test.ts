import { describe, expect, it } from 'vitest';
import { newFireSmoke, SMOKE_FULL, stepFireSmoke } from '../src/fire-smoke';
import { seeded } from '../src/flicker';
import { airRelations, flameBond, FRAME, gustResponse, measureCases, plumeOver, sampleSmoke, smokeCases, weatherJump } from './fire-smoke-cases';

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
});
