import { describe, expect, test } from 'vitest';

import { newSteadyAir, steadyAir, steadyCard } from '../src/air';
import { bankFog } from '../src/rain';
import { fogStrength } from '../src/sky';
import { nightAt } from '../src/light';
import { lightRowsOf } from '../src/painted-table';
import { LIFT } from '../src/painted-sun';
import { mistDensity } from '../src/mist';
import { DROPS, MOTES, type Outside, type Pane, dropAt, hazeOutside, moteAt, sunPatch, windowLook } from '../src/room-window';

const airOf = (sky: 'clear' | 'rain' | 'fog') => steadyAir(sky, 0, steadyCard(undefined), newSteadyAir());

/** The valley at an hour under a day's sky, by the valley's own functions. */
function valley(hour: number, sky: 'clear' | 'rain' | 'fog' = 'clear', mist = 0): Outside {
  const minute = hour * 60;
  const air = airOf(sky);
  return { minute, night: nightAt(minute), light: air.light, rain: air.rain, fog: bankFog(fogStrength(minute), air.mist, 1), mist };
}
const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;
const luma = (c: number) => 0.299 * rgb(c)[0] + 0.587 * rgb(c)[1] + 0.114 * rgb(c)[2];
const rows = lightRowsOf({ id: '' });

describe("a room's window is live", () => {
  test('the hours pass in it: bright at noon, warm at sunset, dark at night', () => {
    const noon = windowLook(valley(13)).glass;
    const sunset = rgb(windowLook(valley(19.5)).glass);
    const night = windowLook(valley(23)).glass;
    expect(luma(noon)).toBeGreaterThan(245);
    expect(sunset[0] / sunset[2]).toBeGreaterThan(rgb(noon)[0] / rgb(noon)[2]);
    expect(luma(night)).toBeLessThan(luma(noon) * 0.5);
    expect(luma(night)).toBeGreaterThan(10);
  });

  test('no jump: from one minute to the next no channel of the glass moves by more than 12 of 255, round the clock', () => {
    let worst = 0;
    for (let m = 0; m < 1440; m++) {
      const a = rgb(windowLook(valley(m / 60)).glass);
      const b = rgb(windowLook(valley(((m + 1) % 1440) / 60)).glass);
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(a[c]! - b[c]!));
    }
    expect(worst).toBeLessThanOrEqual(12);
  });

  test('a cloud over the house dims the sun on the floor as it dims the shadows outside, step by step, and leaves the glass', () => {
    const at = (cloud?: number) => windowLook({ ...valley(12), cloud });
    expect(at(0)).toEqual(at());
    expect(at().sun).toBeGreaterThan(0.5);
    expect(at(1).sun).toBeCloseTo(at().sun * (1 - LIFT), 1);
    expect(at(1).glass).toBe(at().glass);
    for (let c = 0; c < 100; c++) {
      const step = at(c / 100).sun - at((c + 1) / 100).sun;
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThanOrEqual(0.02 + 1e-9);
    }
  });

  test('is darker in a storm by day, as the land outside is', () => {
    const light = (g?: number) => rgb(windowLook({ ...valley(15.5, 'rain'), gloom: g }).glass).reduce((n, v) => n + v, 0);
    expect(light(0)).toBe(light());
    expect(light(1)).toBeLessThan(light() * 0.85);
  });

  test('the weather outside is the weather in it: streaks only in rain, a veil in fog and in the valley\'s mist', () => {
    expect(windowLook(valley(12)).drops).toBe(0);
    expect(windowLook(valley(12, 'rain')).drops).toBe(DROPS);
    expect(windowLook(valley(12)).veil).toBe(0);
    expect(windowLook(valley(12, 'fog')).veil).toBeGreaterThan(0.3);
    expect(windowLook(valley(12, 'clear', 1)).veil).toBeGreaterThan(0.8);
  });

  test('painted haze veils the panes and shares the fog ceiling', () => {
    const clear = { ...valley(7), fog: 0 };
    expect(windowLook({ ...clear, haze: 0 }).veil).toBe(0);
    expect(windowLook({ ...clear, haze: 0.4 }).veil).toBeGreaterThan(0);
    expect(windowLook({ ...clear, fog: 0.9, haze: 0.4 }).veil).toBe(0.86);
  });

  test('the floor light goes with the window: a patch in the sun, none in rain, fog, thick mist or at night', () => {
    expect(windowLook(valley(12)).sun).toBeGreaterThan(0.7);
    for (const o of [valley(12, 'rain'), valley(12, 'fog'), valley(12, 'clear', 1), valley(22), valley(3)]) expect(windowLook(o).sun).toBe(0);
  });

  test('on a land that draws no mist the panes are clear at noon and the sun reaches the floor, also in the house at the edge of the map', () => {
    const at = (hour: number, sky: 'clear' | 'fog', drawn: number | undefined) => windowLook({ ...valley(hour, sky), ...hazeOutside(hour * 60, airOf(sky), 1, drawn) });
    // the bad case, as it stood in Maru's room at every hour: his back wall looks past the map's edge, where the mist is always solid
    const edge = mistDensity([], 60, 60, 13.5, 1.5 - 9);
    expect(edge).toBe(1);
    expect(at(12, 'clear', edge).veil).toBeGreaterThan(0.8);
    expect(at(12, 'clear', edge).sun).toBe(0);
    for (const hour of [6.5, 12, 22]) expect(at(hour, 'clear', undefined).veil).toBe(0);
    expect(at(12, 'clear', undefined).sun).toBeGreaterThan(0.7);
    // a day of fog is still seen in them
    expect(at(12, 'fog', undefined).veil).toBeGreaterThan(0.3);
  });

  test('the bad case: rain outside and a sun patch on the floor is what a patch that knows only the hour gives', () => {
    const rain = valley(12, 'rain');
    expect(sunPatch(rows, { ...rain, light: 1 })).toBeGreaterThan(0.7);
    expect(sunPatch(rows, rain)).toBe(0);
  });

  test('the room\'s night darkens the panes once: what the shade will take is given back, never over the day', () => {
    const o = valley(23);
    const bare = rgb(windowLook(o, [1, 1, 1]).glass);
    const under = rgb(windowLook(o, [0.4, 0.4, 0.52]).glass);
    for (let c = 0; c < 3; c++) expect(under[c]! * [0.4, 0.4, 0.52][c]!).toBeCloseTo(bare[c]!, -1);
    expect(windowLook(valley(12), [0.4, 0.4, 0.52]).glass).toBe(windowLook(valley(12)).glass);
  });

  test('by a room lit at night the view is colder and dimmer than outside; a room that lays no night leaves it as it is', () => {
    const [warm, cold] = [undefined, [1, 1, 1] as const].map((shade) => rgb(windowLook(valley(23), shade).glass));
    expect(cold![0] / cold![2]).toBeLessThan(warm![0] / warm![2]);
    expect(windowLook(valley(13), [1, 1, 1]).glass).toBe(windowLook(valley(13)).glass);
  });

  test('a streak never leaves its pane', () => {
    const panes: Pane[] = [[0, 0, 14, 14], [18, 0, 14, 14], [0, 18, 14, 13], [18, 18, 14, 13]];
    const at = { x: 0, y: 0, h: 0 };
    for (let i = 0; i < DROPS; i++) {
      for (let ms = 0; ms < 4000; ms += 7) {
        dropAt(panes, i, ms, at);
        const [x, y, w, h] = panes[i % 4]!;
        expect(at.x).toBeGreaterThanOrEqual(x);
        expect(at.x + 1).toBeLessThanOrEqual(x + w);
        expect(at.y).toBeGreaterThanOrEqual(y);
        expect(at.y + at.h).toBeLessThanOrEqual(y + h);
      }
    }
  });
});

describe('the dust in a shaft of sun', () => {
  const beam = { x0: 38, x1: 70, y0: 95, y1: 276, lean: 0.16 };
  const at = { x: 0, y: 0, a: 0 };
  test('never leaves the shaft, and every mote comes out of the air and goes back into it', () => {
    for (let i = 0; i < MOTES; i++) {
      for (let ms = 0; ms < 60_000; ms += 70) {
        moteAt(beam, i, ms, at);
        const off = beam.lean * (at.y - beam.y0);
        expect(at.x).toBeGreaterThanOrEqual(beam.x0 + off);
        expect(at.x).toBeLessThanOrEqual(beam.x1 + off);
        expect(at.y).toBeGreaterThanOrEqual(beam.y0);
        expect(at.y).toBeLessThanOrEqual(beam.y1);
        expect(at.a).toBeGreaterThanOrEqual(0);
        expect(at.a).toBeLessThanOrEqual(1);
        if (at.y < beam.y0 + 2 || at.y > beam.y1 - 2) expect(at.a).toBeLessThan(0.05);
      }
    }
  });
  test('is slow: no mote moves more than a third of an art pixel in a frame, but where it is unseen', () => {
    const was = { x: 0, y: 0, a: 0 };
    for (let i = 0; i < MOTES; i++) {
      for (let ms = 0; ms < 60_000; ms += 16) {
        moteAt(beam, i, ms, was);
        moteAt(beam, i, ms + 16, at);
        if (was.a > 0.02 && at.a > 0.02) expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(1 / 3);
      }
    }
  });
});
