import { describe, expect, test } from 'vitest';
import { tagAt, type Bundle } from '@game/kernel';
import mapDocument from '../../content/core/map.json';
import {
  BIRD_CALLS, DUSK, FROG_RANGE, GROVE_RANGE, NEAR_STRIKE_METRES, SUNRISE, THUNDER_RAIN,
  birdSchedule, frogLevel, insectLevel, leafLevel, nextThunderStrike, owlAt, pickBird, thunderDelayMs, thunderVoice,
  type BirdCall,
} from '../src/audio/nature-schedule';
import { NATURE_PEAK, renderNatureVoice, type NatureVoice } from '../src/audio/nature-voices';
import { seeded } from '../src/flicker';
import { natureAt } from '../src/soundscape';

describe('birds', () => {
  test('the first hour after sunrise is the fullest, followed by an evening rise and no night calls', () => {
    const at = (minute: number) => birdSchedule(minute, SUNRISE, 0, false);
    const dawn = at(SUNRISE);
    const noon = at(12 * 60);
    const evening = at(18 * 60);
    expect(dawn.gap).toBeLessThan(evening.gap);
    expect(evening.gap).toBeLessThan(noon.gap);
    expect(at(SUNRISE + 59)).toEqual(dawn);
    expect(at(SUNRISE + 60).gap).toBeGreaterThan(dawn.gap);
    expect(at(SUNRISE - 1).level).toBe(0);
    expect(at(20 * 60).level).toBe(0);
    expect(at(0).level).toBe(0);
    expect(birdSchedule(SUNRISE + 40, SUNRISE + 60, 0, false).level).toBe(0);
  });

  test('rain lowers the level and stretches the interval, and shelter silences calls', () => {
    const dry = birdSchedule(SUNRISE, SUNRISE, 0, false);
    const wet = birdSchedule(SUNRISE, SUNRISE, 0.7, false);
    expect(wet.level).toBeLessThan(dry.level);
    expect(wet.gap).toBeGreaterThan(dry.gap);
    expect(birdSchedule(SUNRISE, SUNRISE, 0, true)).toEqual({ gap: Infinity, level: 0 });
  });

  test('a seed plays all four calls without an immediate repeat', () => {
    const sequence = (seed: number) => {
      const draw = seeded(seed);
      let last: BirdCall | undefined;
      return Array.from({ length: 32 }, () => (last = pickBird(draw(), last)));
    };
    const calls = sequence(1318);
    expect(calls).toEqual(sequence(1318));
    expect(calls).not.toEqual(sequence(1319));
    expect(new Set(calls)).toEqual(new Set(BIRD_CALLS));
    expect(calls.slice(1).every((call, i) => call !== calls[i])).toBe(true);
  });
});

describe('nature by place and hour', () => {
  test('frogs follow mapped water and grow louder toward it between dusk and 03:00', () => {
    const b = { map: { ...mapDocument.map, id: mapDocument.id }, params: { day_length_ms: 1_200_000 } } as Bundle;
    const waterColumn = (row: string, y: number) => [...row].findIndex((_, x) => tagAt(b.map, x, y) === 'water');
    const y = b.map.ground.findIndex((row, rowIndex) => waterColumn(row, rowIndex) >= 0);
    const x = waterColumn(b.map.ground[y]!, y);
    const centre = natureAt(b, 0, x + 0.5, y + 0.5, 0);
    expect(centre.water).toEqual({ distance: 0, pan: 0 });
    const [near, far] = FROG_RANGE;
    const loud = frogLevel(DUSK, centre.water.distance, false);
    const closer = frogLevel(DUSK, near + 2, false);
    const quieter = frogLevel(DUSK, far - 2, false);
    expect(loud).toBe(1);
    expect(loud).toBeGreaterThan(closer);
    expect(closer).toBeGreaterThan(quieter);
    expect(quieter).toBeGreaterThan(0);
    expect(frogLevel(DUSK, far, false)).toBe(0);
    expect(frogLevel(DUSK, Infinity, false)).toBe(0);
    expect(frogLevel(DUSK - 1, 0, false)).toBe(0);
    expect(frogLevel(2 * 60 + 59, 0, false)).toBe(1);
    expect(frogLevel(3 * 60, 0, false)).toBe(0);
    expect(frogLevel(DUSK, 0, true)).toBe(0);
  });

  test('the owl is nocturnal and the insect hum needs dry clear midday meadow', () => {
    expect(owlAt(0, SUNRISE)).toBe(true);
    expect(owlAt(SUNRISE, SUNRISE)).toBe(false);
    expect(owlAt(20 * 60, SUNRISE)).toBe(true);
    expect(insectLevel(12 * 60, true, 0, 0, false)).toBeGreaterThan(0);
    expect(insectLevel(16 * 60, true, 0, 0, false)).toBe(0);
    expect(insectLevel(12 * 60, false, 0, 0, false)).toBe(0);
    expect(insectLevel(12 * 60, true, 0.2, 0, false)).toBe(0);
    expect(insectLevel(12 * 60, true, 0, 0.3, false)).toBe(0);
    expect(insectLevel(12 * 60, true, 0, 0, true)).toBe(0);
  });

  test('leaves grow louder with gust and proximity to the grove', () => {
    expect(leafLevel(1, 0, false)).toBeGreaterThan(leafLevel(0.5, 0, false));
    expect(leafLevel(1, 0, false)).toBeGreaterThan(leafLevel(1, 3, false));
    expect(leafLevel(1, GROVE_RANGE[1], false)).toBe(0);
    expect(leafLevel(1, 0, true)).toBe(0);
  });
});

describe('thunder', () => {
  const sequence = (seed: number) => {
    let after = 0;
    return Array.from({ length: 40 }, () => {
      const strike = nextThunderStrike(seed, THUNDER_RAIN, after)!;
      after = strike.atMs;
      return strike;
    });
  };

  test('only full rain can strike and both strike and arrival gaps are 20–90 seconds', () => {
    expect(nextThunderStrike(12, THUNDER_RAIN - 0.01, 0)).toBeUndefined();
    const strikes = sequence(12);
    expect(strikes).toEqual(sequence(12));
    expect(strikes).not.toEqual(sequence(13));
    expect(nextThunderStrike(12, 1.2, 0)).toEqual(strikes[0]);
    let lastStrike = 0;
    let lastArrival = 0;
    for (const strike of strikes) {
      expect(nextThunderStrike(12, THUNDER_RAIN, strike.atMs - 1)).toEqual(strike);
      const arrival = strike.atMs + thunderDelayMs(strike.distanceMetres);
      expect(strike.atMs - lastStrike).toBeGreaterThanOrEqual(20_000);
      expect(strike.atMs - lastStrike).toBeLessThanOrEqual(90_000);
      expect(arrival - lastArrival).toBeGreaterThanOrEqual(20_000);
      expect(arrival - lastArrival).toBeLessThanOrEqual(90_000);
      lastStrike = strike.atMs;
      lastArrival = arrival;
    }
  });

  test('near strikes crack and roll, while far strikes arrive later with a low roll only', () => {
    expect(thunderVoice(NEAR_STRIKE_METRES)).toBe('thunder-near');
    expect(thunderVoice(NEAR_STRIKE_METRES + 1)).toBe('thunder-far');
    expect(thunderDelayMs(343)).toBe(1_000);
    expect(thunderDelayMs(2_000)).toBeGreaterThan(thunderDelayMs(500));
    expect(new Set(sequence(12).map((strike) => thunderVoice(strike.distanceMetres))).size).toBe(2);
  });
});

test.each(Object.keys(NATURE_PEAK) as NatureVoice[])('%s starts and ends at zero and stays below -3 dBFS', (voice) => {
  const ceiling = 10 ** (-3 / 20);
  const samples = renderNatureVoice(voice, 48_000);
  expect(samples[0]).toBe(0);
  expect(samples.at(-1)).toBe(0);
  expect(Math.abs(samples[1]!)).toBeLessThan(0.0001);
  expect(Math.abs(samples.at(-2)!)).toBeLessThan(0.0001);
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  expect(peak).toBeGreaterThan(0);
  expect(peak).toBeLessThanOrEqual(NATURE_PEAK[voice]);
  expect(NATURE_PEAK[voice]).toBeLessThanOrEqual(ceiling);
});
