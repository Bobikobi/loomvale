import { describe, expect, test } from 'vitest';
import { tagAt } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import {
  BIRD_CALLS, DUSK, FROG_RANGE, GROVE_RANGE, NEAR_STRIKE_METRES, STRIKE_DISTANCE, SUNRISE, THUNDER_KINDS, THUNDER_CHARGE,
  birdSchedule, frogLevel, insectLevel, leafLevel, nextThunderStrike, owlAt, pickBird, thunderDelayMs, thunderKind,
  type BirdCall, type ThunderKind,
} from '../src/audio/nature-schedule';
import { NATURE_PEAK, THUNDER_SHAPES, renderNatureVoice, renderThunderVoice, type NatureVoice } from '../src/audio/nature-voices';
import { seeded } from '../src/flicker';
import { flashAt, lightningStrokes, LightningClock } from '../src/lightning';
import { AUTO_SETTINGS, motionReduced } from '../src/settings';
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
    const b = loadBundle();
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
      const strike = nextThunderStrike(seed, THUNDER_CHARGE, after)!;
      after = strike.atMs;
      return strike;
    });
  };

  test('only a charged storm can strike and both strike and arrival gaps are 20–90 seconds', () => {
    expect(nextThunderStrike(12, THUNDER_CHARGE - 0.01, 0)).toBeUndefined();
    const strikes = sequence(12);
    expect(strikes).toEqual(sequence(12));
    expect(strikes).not.toEqual(sequence(13));
    expect(nextThunderStrike(12, 1.2, 0)).toEqual(strikes[0]);
    let lastStrike = 0;
    let lastArrival = 0;
    for (const strike of strikes) {
      expect(nextThunderStrike(12, THUNDER_CHARGE, strike.atMs - 1)).toEqual(strike);
      const arrival = strike.soundAtMs;
      expect(strike.atMs - lastStrike).toBeGreaterThanOrEqual(20_000);
      expect(strike.atMs - lastStrike).toBeLessThanOrEqual(90_000);
      expect(arrival - lastArrival).toBeGreaterThanOrEqual(20_000);
      expect(arrival - lastArrival).toBeLessThanOrEqual(90_000);
      lastStrike = strike.atMs;
      lastArrival = arrival;
    }
  });

  test('the first stroke leads the sound by distance divided by 343 metres per second', () => {
    expect(thunderDelayMs(343)).toBe(1_000);
    expect(thunderDelayMs(2_000)).toBeGreaterThan(thunderDelayMs(500));
    for (const strike of sequence(12)) {
      expect(flashAt(strike, strike.atMs - 1)).toBe(0);
      expect(flashAt(strike, strike.atMs)).toBeGreaterThan(0);
      expect(strike.soundAtMs - strike.atMs).toBeCloseTo(strike.distanceMetres * 1_000 / 343);
      const last = lightningStrokes(strike).at(-1)!;
      expect(strike.atMs + last.offsetMs + last.durationMs).toBeLessThan(strike.soundAtMs);
    }
  });

  test('varies the sound kind and its seed without immediate repeats, even after skipping strikes', () => {
    let previous: ThunderKind | undefined;
    let previousSeed: number | undefined;
    const kinds = new Set<ThunderKind>();
    for (const strike of sequence(12).filter((_, i) => i % 3 !== 1)) {
      const kind = thunderKind(strike, previous);
      expect(kind).not.toBe(previous);
      expect(strike.seed).not.toBe(previousSeed);
      if (kind === 'crack-roll') expect(strike.distanceMetres).toBeLessThanOrEqual(NEAR_STRIKE_METRES);
      if (kind === 'distant-grumble') expect(strike.distanceMetres).toBeGreaterThan(NEAR_STRIKE_METRES);
      previous = kind;
      previousSeed = strike.seed;
      kinds.add(kind);
    }
    expect(kinds).toEqual(new Set(THUNDER_KINDS));
  });
});

describe('lightning', () => {
  const strike = nextThunderStrike(1318, THUNDER_CHARGE, 0)!;

  test('the same stroke falls monotonically with distance and is a quarter as bright indoors', () => {
    const [near, far] = STRIKE_DISTANCE;
    const t = strike.atMs + 12;
    let previous = Infinity;
    for (let distanceMetres = near; distanceMetres <= far; distanceMetres++) {
      const lift = flashAt({ ...strike, distanceMetres }, t);
      expect(lift).toBeLessThan(previous);
      previous = lift;
    }
    const nearStrike = { ...strike, distanceMetres: near };
    expect(flashAt(nearStrike, t)).toBeGreaterThan(flashAt({ ...strike, distanceMetres: far }, t) * 10);
    expect(flashAt(nearStrike, t, true)).toBe(flashAt(nearStrike, t) / 4);
  });

  test('seeded strikes use 1–4 strokes with 50–400 ms gaps and at most three in any sliding second', () => {
    const counts = new Set<number>();
    for (let seed = 0; seed < 512; seed++) {
      let after = 0;
      const pulses: { start: number; end: number }[] = [];
      for (let index = 0; index < 8; index++) {
        const next = nextThunderStrike(seed, THUNDER_CHARGE, after)!;
        const strokes = lightningStrokes(next);
        counts.add(strokes.length);
        let previous: number | undefined;
        for (const { offsetMs, durationMs } of strokes) {
          if (previous !== undefined) {
            const gap = offsetMs - previous;
            expect(gap).toBeGreaterThanOrEqual(50);
            expect(gap).toBeLessThanOrEqual(400);
          }
          const start = next.atMs + offsetMs;
          expect(flashAt(next, start + durationMs / 2, false, false, strokes)).toBeGreaterThan(0);
          expect(flashAt(next, start + durationMs + 0.001, false, false, strokes)).toBe(0);
          pulses.push({ start, end: start + durationMs });
          previous = offsetMs;
        }
        after = next.atMs;
      }
      for (let i = 3; i < pulses.length; i++) {
        expect(pulses[i]!.start - pulses[i - 3]!.end).toBeGreaterThan(1_000);
      }
    }
    expect(counts).toEqual(new Set([1, 2, 3, 4]));
  });

  test.each([
    motionReduced({ ...AUTO_SETTINGS, reducedMotion: true }, false),
    motionReduced(AUTO_SETTINGS, true),
  ])('either reduced-motion preference removes the flash while the shared strike still arrives', (reduced) => {
    const clock = new LightningClock();
    const frame = (delta: number, now: number, charge = THUNDER_CHARGE) =>
      clock.update(1318, strike.atMs + delta, charge, now, false, reduced, true);
    expect(flashAt(strike, strike.atMs + 12, false, reduced)).toBe(0);
    frame(-1, 0);
    frame(0, 1);
    expect(frame(12, 13).lift).toBe(0);
    const delay = strike.soundAtMs - strike.atMs;
    expect(frame(12, delay).thunder).toBeUndefined();
    expect(frame(12, delay + 1, 0).thunder).toEqual(strike);
    expect(frame(12, delay + 2, 0).thunder).toBeUndefined();
  });

  test('clock resets cannot fit a second strike inside the same flash window', () => {
    const clock = new LightningClock();
    const frame = (delta: number, now: number) =>
      clock.update(1318, strike.atMs + delta, THUNDER_CHARGE, now, false, false, false).lift;
    frame(-1, 0);
    frame(0, 1);
    expect(frame(12, 13)).toBeGreaterThan(0);
    clock.reset();
    frame(-1, 14);
    frame(0, 15);
    expect(frame(12, 27)).toBe(0);
  });

  test('silencing pending thunder leaves its flash independent of audio', () => {
    const clock = new LightningClock();
    const frame = (delta: number, now: number) =>
      clock.update(1318, strike.atMs + delta, THUNDER_CHARGE, now, false, false, true);
    frame(-1, 0);
    frame(0, 1);
    clock.silence();
    expect(frame(12, 13).lift).toBeGreaterThan(0);
    expect(clock.rolls).toBe(0);
    expect(frame(12, 2 + strike.soundAtMs - strike.atMs).thunder).toBeUndefined();
    // the thunder came all the same: whoever stands outside answers it once
    expect(clock.rolls).toBe(1);
    frame(12, 3 + strike.soundAtMs - strike.atMs);
    expect(clock.rolls).toBe(1);
  });
});

function checkVoice(samples: Float32Array, cap: number): void {
  expect(samples[0]).toBe(0);
  expect(samples.at(-1)).toBe(0);
  expect(Math.abs(samples[1]!)).toBeLessThan(0.0001);
  expect(Math.abs(samples.at(-2)!)).toBeLessThan(0.0001);
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  expect(peak).toBeGreaterThan(0);
  expect(peak).toBeLessThanOrEqual(cap);
  expect(cap).toBeLessThan(10 ** (-3 / 20));
}

test.each(Object.keys(NATURE_PEAK) as NatureVoice[])('%s starts and ends at zero and stays below -3 dBFS', (voice) => {
  checkVoice(renderNatureVoice(voice, 48_000), NATURE_PEAK[voice]);
});

test.each(THUNDER_KINDS)('%s varies by seed, has zero ends and stays below -3 dBFS on both channels', (kind) => {
  const strike = nextThunderStrike(1318, THUNDER_CHARGE, 0)!;
  const [left, right] = renderThunderVoice(kind, strike, 48_000);
  checkVoice(left, THUNDER_SHAPES[kind].peak);
  checkVoice(right, THUNDER_SHAPES[kind].peak);
  const [other] = renderThunderVoice(kind, { ...strike, seed: strike.seed ^ 1 }, 48_000);
  checkVoice(other, THUNDER_SHAPES[kind].peak);
  expect(left[200]).not.toBe(other[200]);
  expect(left[200]).not.toBe(right[200]);
});
