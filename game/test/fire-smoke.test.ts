import { expect, it } from 'vitest';
import { airRelations, flameBond, gustResponse, measureCases, weatherJump } from './fire-smoke-cases';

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
