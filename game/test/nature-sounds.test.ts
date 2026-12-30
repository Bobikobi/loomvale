import { describe, expect, test } from 'vitest';
import { tagAt } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { DISTANCES } from '../src/audio/distance';
import {
  DUSK, GROVE_RANGE, STRIKE_DISTANCE, SUNRISE, THUNDER_CHARGE,
  birdSchedule, frogLevel, insectLevel, leafLevel, nextThunderStrike, owlAt, thunderDelayMs,
} from '../src/audio/nature-schedule';
import { NATURE_PEAK, renderNatureVoice, type NatureVoice } from '../src/audio/nature-voices';
import { flashAt, flashOnTint, lightningStrokes, LightningClock } from '../src/lightning';
import { AUTO_SETTINGS, motionReduced } from '../src/settings';
import { natureAt } from '../src/soundscape';

describe('birds', () => {
  test('the first hour after sunrise is the fullest, followed by an evening rise and no night calls', () => {
    const at = (minute: number) => birdSchedule(minute, SUNRISE, 0);
    const dawn = at(SUNRISE);
    const noon = at(12 * 60);
    const evening = at(18 * 60);
    const calls = ({ share, gap }: typeof dawn) => share / (gap[0] + gap[1]);
    expect(calls(dawn)).toBeGreaterThan(calls(evening));
    expect(calls(evening)).toBeGreaterThan(calls(at(9 * 60)));
    expect(calls(at(9 * 60))).toBeGreaterThan(calls(noon));
    expect(at(SUNRISE + 59)).toEqual(dawn);
    expect(at(SUNRISE + 60).gap[0]).toBeGreaterThan(dawn.gap[0]);
    expect(at(SUNRISE - 1).level).toBe(0);
    expect(at(20 * 60).level).toBe(0);
    expect(at(0).level).toBe(0);
    expect(birdSchedule(SUNRISE + 40, SUNRISE + 60, 0).level).toBe(0);
  });

  test('rain lowers the level and stretches the interval', () => {
    const dry = birdSchedule(SUNRISE, SUNRISE, 0);
    const wet = birdSchedule(SUNRISE, SUNRISE, 0.7);
    expect(wet.level).toBeLessThan(dry.level);
    expect(wet.gap[0]).toBeGreaterThan(dry.gap[0]);
  });
});

describe('nature by place and hour', () => {
  test('frogs follow mapped water and grow louder toward it between dusk and 03:00', () => {
    const b = loadBundle();
    const waterColumn = (row: string, y: number) => [...row].findIndex((_, x) => tagAt(b.map, x, y) === 'water');
    const y = b.map.ground.findIndex((row, rowIndex) => waterColumn(row, rowIndex) >= 0);
    const x = waterColumn(b.map.ground[y]!, y);
    const centre = natureAt(b, 0, x + 0.5, y + 0.5, 0);
    expect(centre.water).toEqual({ distance: 0, pan: 0, spot: { x, y } });
    const { whole: near, gone: far } = DISTANCES.frogs;
    const loud = frogLevel(DUSK, centre.water.distance);
    const closer = frogLevel(DUSK, near + 2);
    const quieter = frogLevel(DUSK, far - 2);
    expect(loud).toBe(1);
    expect(loud).toBeGreaterThan(closer);
    expect(closer).toBeGreaterThan(quieter);
    expect(quieter).toBeGreaterThan(0);
    expect(frogLevel(DUSK, far)).toBe(0);
    expect(frogLevel(DUSK, Infinity)).toBe(0);
    expect(frogLevel(DUSK - 1, 0)).toBe(0);
    expect(frogLevel(2 * 60 + 59, 0)).toBe(1);
    expect(frogLevel(3 * 60, 0)).toBe(0);
  });

  test('the owl is nocturnal and the insect hum needs dry clear midday meadow', () => {
    expect(owlAt(0, SUNRISE)).toBe(true);
    expect(owlAt(SUNRISE, SUNRISE)).toBe(false);
    expect(owlAt(20 * 60, SUNRISE)).toBe(true);
    expect(insectLevel(12 * 60, 0, 0, 0)).toBeGreaterThan(0);
    expect(insectLevel(16 * 60, 0, 0, 0)).toBe(0);
    expect(insectLevel(12 * 60, 0, 0.2, 0)).toBe(0);
    expect(insectLevel(12 * 60, 0, 0, 0.3)).toBe(0);
    // out of the grass it fades, with no step at its edge
    let was = insectLevel(12 * 60, 0, 0, 0);
    for (let tiles = 0; tiles <= DISTANCES.insects.gone; tiles += 0.1) {
      const now = insectLevel(12 * 60, tiles, 0, 0);
      expect(was - now).toBeGreaterThanOrEqual(0);
      expect(was - now).toBeLessThan(0.1);
      was = now;
    }
    expect(was).toBeLessThan(0.01);
  });

  test('leaves grow louder with gust and proximity to the grove', () => {
    expect(leafLevel(1, 0)).toBeGreaterThan(leafLevel(0.5, 0));
    expect(leafLevel(1, 0)).toBeGreaterThan(leafLevel(1, 3));
    expect(leafLevel(1, GROVE_RANGE[1])).toBe(0);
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
      expect(strike.soundAtMs - strike.atMs - strike.leadMs).toBeCloseTo(strike.distanceMetres * 1_000 / 343);
      if (strike.leadMs > 0) continue;
      const last = lightningStrokes(strike).at(-1)!;
      expect(strike.atMs + last.offsetMs + last.durationMs).toBeLessThan(strike.soundAtMs);
    }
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
          if (next.leadMs > 0 && offsetMs <= next.leadMs) previous = undefined;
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

  test('the nearest strike, 50 m off: two faint flickers, the bright stroke, then its thunder at once, and no flash limit broken', () => {
    let seen = 0;
    for (let seed = 0; seed < 400; seed++) {
      const drawn = nextThunderStrike(seed, THUNDER_CHARGE, 0)!;
      if (drawn.leadMs === 0) continue;
      seen++;
      const at = { ...drawn, distanceMetres: 50, soundAtMs: drawn.atMs + drawn.leadMs + thunderDelayMs(50) };
      const strokes = lightningStrokes(at);
      for (const { durationMs } of strokes) expect(durationMs).toBeGreaterThan(20);
      const [first, second, bright] = strokes;
      expect([first!.offsetMs, bright!.offsetMs]).toEqual([0, at.leadMs]);
      expect(second!.lift).toBeLessThan(bright!.lift / 4);
      const blow = at.soundAtMs - at.atMs - bright!.offsetMs;
      expect(blow).toBeGreaterThan(0);
      expect(blow).toBeLessThan(200);
      strokes.forEach((s, i) => { if (i >= 3) expect(s.offsetMs - strokes[i - 3]!.offsetMs - strokes[i - 3]!.durationMs).toBeGreaterThan(1_000); });
      expect(flashAt(at, at.atMs + 12, false, true)).toBe(0);
      expect(flashAt(at, at.atMs + at.leadMs + 12, false, true)).toBe(0);
    }
    expect(seen).toBeGreaterThan(400 / 14 / 2);
  });

  test.each([
    motionReduced({ ...AUTO_SETTINGS, reducedMotion: true }, false),
    motionReduced(AUTO_SETTINGS, true),
  ])('either reduced-motion preference removes the flash while the shared strike still arrives', (reduced) => {
    const clock = new LightningClock();
    const frame = (delta: number, now: number, charge = THUNDER_CHARGE) =>
      clock.update(1318, strike.atMs + delta, charge, now, false, reduced);
    expect(flashAt(strike, strike.atMs + 12, false, reduced)).toBe(0);
    frame(-1, 0);
    expect(frame(0, 1).struck).toEqual(strike);
    expect(frame(12, 13)).toEqual({ lift: 0 });
    const delay = strike.soundAtMs - strike.atMs;
    frame(12, delay);
    expect(clock.rolls).toBe(0);
    frame(12, delay + 1, 0);
    expect(clock.rolls).toBe(1);
    frame(12, delay + 2, 0);
    expect(clock.rolls).toBe(1);
  });

  test('a jump of the clock says that the strike under way is cut, so its thunder does not come', () => {
    const clock = new LightningClock();
    const frame = (delta: number, now: number) => clock.update(1318, strike.atMs + delta, THUNDER_CHARGE, now, false, false);
    expect(frame(-1, 0).cut).toBeFalsy();
    expect(frame(0, 1).cut).toBeFalsy();
    expect(frame(3_600_000, 2).cut).toBe(true);
    expect(frame(7_200_000, 3).cut).toBeFalsy();
  });

  test('clock resets cannot fit a second strike inside the same flash window', () => {
    const clock = new LightningClock();
    const frame = (delta: number, now: number) =>
      clock.update(1318, strike.atMs + delta, THUNDER_CHARGE, now, false, false).lift;
    frame(-1, 0);
    frame(0, 1);
    expect(frame(12, 13)).toBeGreaterThan(0);
    clock.reset();
    frame(-1, 14);
    frame(0, 15);
    expect(frame(12, 27)).toBe(0);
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

test('a strike is seen by day and by night where no grade pass draws it', () => {
  // noon under the light layer: no hour tint to thin, so the flash is the whole tint
  expect(flashOnTint(0, 0.4)).toEqual({ alpha: 0.4, white: 1 });
  expect(flashOnTint(0, 0)).toEqual({ alpha: 0, white: 0 });
  const night = flashOnTint(0.5, 0.4);
  expect(night.alpha).toBeCloseTo(0.7);
  expect(night.white).toBeCloseTo(0.4 / 0.7);
});
