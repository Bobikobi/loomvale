/**
 * The day's weather as the valley shows it (issue 581): the look a sky gives, and the rain's pixels as the owner
 * picked them on 21.10 (DECISIONS "Rain: the drops fall and land, and the wet world shines").
 */
import { describe, expect, test } from 'vitest';
import { FULL_RAIN, newSteadyAir, rainAnswer, steadyAir, steadyCard } from '../src/air';
import { OVERCAST } from '../src/painted-sun';
import { CLOUD_BUCKETS, cloudBucket, cloudCover } from '../src/sky';
import type { RegionCardDef, WeatherName } from '@game/schema';
import {
  FOG_DAY_FLOOR,
  LANDING,
  RAIN_HEAD,
  RAIN_LENGTH,
  RAIN_MAX,
  RAIN_RGB,
  RAIN_TAIL,
  bankFog,
  dropsAlive,
  landingsPerSecond,
  markPixels,
  streakPixels,
  washRgb,
  washShare,
} from '../src/rain';

const card = (rain: number, fog: number): RegionCardDef => ({
  id: 'bay-coast',
  title: 'The bay + south coast',
  weather: { rain: 3500, fog: 2500 },
  look: { rain, fog },
  ambience: { day: 'day', night: 'night' },
});

describe('the steady air of a day', () => {
  const air = (sky: WeatherName | undefined, own?: RegionCardDef, held?: number) => ({ ...steadyAir(sky, 0, steadyCard(own), newSteadyAir(), held) });

  test('a clear day and no sky at all leave the valley as it was, under the day\'s own cloud', () => {
    for (const [sky, own] of [['clear', card(1200, 1400)], [undefined, undefined]] as const) {
      expect(air(sky, own)).toEqual({ cloud: CLOUD_BUCKETS[cloudBucket(cloudCover(0))], rain: 0, charge: 0, gloom: 0, light: 1, mist: 0 });
      for (const fog of [0, 0.3, 1]) expect(bankFog(fog, 0, 1)).toBe(fog);
    }
  });

  test('rain is the whole sky\'s cloud, at the card\'s share of the decided drops', () => {
    expect(air('rain', card(1200, 1000))).toEqual({ cloud: CLOUD_BUCKETS.at(-1), rain: 1.2 * FULL_RAIN, charge: 1, gloom: 0, light: OVERCAST, mist: 0 });
    expect(air('rain')).toMatchObject({ rain: FULL_RAIN, charge: 1 });
    expect(air('rain', card(600, 1000)).charge).toBe(0);
  });

  test('a fog day keeps the banks all day, at the card\'s weight, and has no rain', () => {
    const fog = air('fog', card(1000, 1300));
    expect(fog).toMatchObject({ rain: 0, light: OVERCAST });
    expect(bankFog(0, fog.mist, 1.3)).toBeCloseTo(FOG_DAY_FLOOR * 1.3);
    expect(bankFog(1, fog.mist, 1.3)).toBe(1);
  });

  test('what answers the rain is whole from the approved rain on, and a downpour takes nothing from it', () => {
    expect([0, FULL_RAIN / 2, FULL_RAIN, 1].map(rainAnswer)).toEqual([0, 0.5, 1, 1]);
    expect(rainAnswer(-1)).toBe(0);
  });

  test('a cloud a still holds moves the cloud alone', () => {
    expect(air('rain', undefined, 0)).toEqual({ ...air('rain'), cloud: 0 });
  });
});

describe('the rain of 21.10', () => {
  test('about 140 drops over a phone\'s view at the full look, at a card\'s share, and a wide screen is capped', () => {
    // a phone at four screen pixels to the world's: about 97 by 211 world units
    expect(dropsAlive(97 * 211, 1)).toBe(143);
    expect(dropsAlive(97 * 211, 0.5)).toBe(72);
    expect(dropsAlive(97 * 211, 0)).toBe(0);
    expect(dropsAlive(960 * 540, 1)).toBe(RAIN_MAX);
  });

  test('marks land on a surface in proportion to its share of the view', () => {
    expect(landingsPerSecond(256, 0, 100)).toBe(0);
    expect(landingsPerSecond(256, 50, 100)).toBeCloseTo(landingsPerSecond(256, 100, 100) / 2);
  });

  test('the streak is long and one pixel thin, leans with the wind, and fades from its head to its tail', () => {
    const s = streakPixels();
    expect(s.h).toBe(RAIN_LENGTH);
    expect(s.px).toHaveLength(RAIN_LENGTH);
    expect(new Set(s.px.map((p) => p.y)).size).toBe(RAIN_LENGTH);
    expect(s.px.at(-1)!.x).toBeGreaterThan(s.px[0]!.x);
    expect(s.px[0]!.a).toBeCloseTo(RAIN_TAIL);
    expect(s.px.at(-1)!.a).toBeCloseTo(RAIN_HEAD);
    // cooler than the sky is white: blue leads red
    expect(RAIN_RGB & 0xff).toBeGreaterThan(RAIN_RGB >> 16);
  });

  test('each surface answers its own way: stone a ring, a crown and a dark centre; water a ripple and no crown; sand no shine', () => {
    const ring = markPixels('ring');
    expect(ring.px.filter((p) => p.y === 0)).toEqual([{ x: 2, y: 0, rgb: RAIN_RGB, a: RAIN_HEAD }]);
    expect(ring.px.some((p) => p.rgb !== RAIN_RGB && p.x === 2 && p.y === 2)).toBe(true);
    expect(ring.px.filter((p) => p.a === 0.6).length).toBeGreaterThan(6);
    const ripple = markPixels('ripple');
    expect(ripple.px.every((p) => p.rgb === RAIN_RGB && p.a === 0.6)).toBe(true);
    expect(markPixels('dimple').px.some((p) => p.rgb === RAIN_RGB)).toBe(false);
    expect(LANDING.grove).toBeUndefined();
    expect(LANDING.interior).toBeUndefined();
  });

  test('the rain\'s light is the day minus 30%, leaning cool', () => {
    const rgb = washRgb();
    const r = rgb >> 16;
    const g = (rgb >> 8) & 0xff;
    const b = rgb & 0xff;
    expect(b).toBeGreaterThan(r);
    expect((0.299 * r + 0.587 * g + 0.114 * b) / 255).toBeCloseTo(0.7, 2);
  });
});

describe('the wash is held with the drops', () => {
  test('`hold=air` takes the rain\'s light off too, so a picture without drops is not a dark one', () => {
    expect(washShare('rain', false, 0.8)).toBe(0.8);
    expect(washShare('rain', true, 0.8)).toBe(0);
    expect(washShare('clear', false, 0.8)).toBe(0);
    expect(washShare('fog', false, 0.8)).toBe(0);
  });
});
