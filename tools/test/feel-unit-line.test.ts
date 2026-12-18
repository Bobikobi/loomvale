import { describe, expect, it } from 'vitest';
import { unitLine } from '../src/feel-record';

describe('the unit budget line of a feel run', () => {
  it('says so when the build has no counters', () => {
    expect(unitLine({ budget: null, log: null })).toBe('unit budget: not in this build');
  });

  it('reads the cut frames, the wind per unit from its start to its end, and the shades landed', () => {
    const line = unitLine({
      budget: { frames: 3600, cut: 40, cutWalk: 31 },
      log: [
        [1000, 'wind-start', '1,0'],
        [1030, 'wind-done', '1,0'],
        [2000, 'wind-start', '2,0'],
        [2090, 'wind-done', '2,0'],
        [2100, 'shade-done', '1,0'],
        [2200, 'wind-done', '9,9'],
      ],
    });
    expect(line).toBe('unit budget: frames 3600, cut 40 (walking 31); wind 2 units, start to end median 90 ms, slowest 90 ms; shades landed 1');
  });

  it('adds the cost of the budget items when the build has them', () => {
    const line = unitLine({ budget: { frames: 10, cut: 0, cutWalk: 0 }, log: [], cost: { shade: { n: 4, max: 6.04, sum: 16 }, wind: { n: 2, max: 3, sum: 5 } } });
    expect(line).toContain('cost ms: shade 4x mean 4.00 max 6.0, wind 2x mean 2.50 max 3.0');
  });

  it('reads an empty log without a number', () => {
    expect(unitLine({ budget: { frames: 10, cut: 0, cutWalk: 0 }, log: [] })).toContain('wind 0 units, start to end median - ms');
  });
});
