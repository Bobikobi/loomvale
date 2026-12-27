/** A wolf's warning stands over the rain: the rain gives way for its length, and the growl is louder the stronger the rain. */
import { expect, test, vi } from 'vitest';

import { RECORDED } from '../../src/audio/recorded';
import { giveWay, GROWL_LIFT, GROWL_UNDER, growlOver, isGrowl } from '../../src/audio/threat';

const dB = (gain: number) => 20 * Math.log10(gain);

test('beside the player each growl stands 3 dB over the rain between 200 and 2000 Hz, and in a dry night it is as approved', () => {
  // measured in that band at the speaker, dB, at a growl's own level: the warning, the leap growl, the weakest of the other snarls; and the two rains
  const growls = [-33.7, -34.1, -32.6];
  const rains = [{ at: 0.9, band: -26.2 }, { at: 0.5, band: -30.6 }];
  for (const { at, band } of rains) for (const growl of growls) expect(growl + dB(growlOver(at)) - (band + dB(GROWL_UNDER.left))).toBeGreaterThan(2.9);
  expect(growlOver(0)).toBe(1);
  expect(dB(growlOver(1))).toBeCloseTo(GROWL_LIFT);
  // without the two, the warning lay under the heavy rain
  expect(growls[0]! - rains[0]!.band).toBeLessThan(0);
  expect(RECORDED.growl.gain).toBe(0.2456);
});

test('the rain falls softly under a growl and comes back at its end, also when another came before', () => {
  const calls: unknown[][] = [];
  const param = { cancelScheduledValues: (at: number) => calls.push(['cancel', at]), setTargetAtTime: vi.fn((...to: number[]) => calls.push(to)) } as unknown as AudioParam;
  // a second growl inside the first: the rain comes back once, at the later of the two ends
  expect(giveWay(param, 11, 0.5, giveWay(param, 10, 2))).toBe(12);
  giveWay(param, 11, 1.5, 12);
  expect(calls).toEqual([
    ['cancel', 10], [GROWL_UNDER.left, 10, GROWL_UNDER.fall], [1, 12, GROWL_UNDER.back],
    ['cancel', 11], [GROWL_UNDER.left, 11, GROWL_UNDER.fall], [1, 12, GROWL_UNDER.back],
    ['cancel', 11], [GROWL_UNDER.left, 11, GROWL_UNDER.fall], [1, 12.5, GROWL_UNDER.back],
  ]);
});

test('only a growl and a snarl are warnings of this kind', () => {
  expect((['growl', 'snarl', 'howl', 'step', 'ui'] as const).filter(isGrowl)).toEqual(['growl', 'snarl']);
});
