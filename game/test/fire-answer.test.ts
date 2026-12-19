import { describe, expect, it } from 'vitest';
import { fireAnswer, newFireAnswer } from '../src/fire-answer';
import type { FireStage } from '../src/fires';

function at(stage: FireStage, wind = 0, rain = 0, sinceFeed = Infinity) {
  const answer = newFireAnswer();
  fireAnswer(answer, stage, wind, rain, sinceFeed, Infinity);
  return answer;
}

describe('the visible fire’s answer', () => {
  it('shows four decreasing stages and dwindles to a glow in the last embers', () => {
    const full = at('full');
    const steady = at('steady');
    const low = at('low');
    const embers = at('embers');
    expect(full.flameHeight).toBeGreaterThan(steady.flameHeight);
    expect(steady.flameHeight).toBeGreaterThan(low.flameHeight);
    expect(low.flameHeight).toBeGreaterThan(embers.flameHeight);
    expect(embers.flameHeight).toBeGreaterThan(0);
    for (const burning of [full, steady, low]) {
      expect(burning.smokeAmount).toBeGreaterThan(0);
      expect(burning.embers).toBeGreaterThan(0);
      expect(burning.lightStrength).toBeGreaterThan(0);
    }
    expect(embers.smokeAmount).toBe(0);
    expect(embers.embers).toBe(0);
    expect(embers.lightStrength).toBeGreaterThan(0);
  });

  it('leans smoke and flame together, in either direction, within the strong wind limit', () => {
    const calm = at('full');
    const east = at('full', 1);
    const west = at('full', -1);
    expect(calm.flameLean).toBe(0);
    expect(calm.smokeLean).toBe(0);
    expect(east.flameLean).toBeGreaterThan(0);
    expect(east.smokeLean).toBeGreaterThan(0);
    expect(west.flameLean).toBe(-east.flameLean);
    expect(west.smokeLean).toBe(-east.smokeLean);
    expect(at('full', 2)).toEqual(east);
  });

  it('shortens the flame and turns the plume to steam as dry gives way to light and heavy rain', () => {
    const dry = at('steady');
    const light = at('steady', 0, 0.25);
    const heavy = at('steady', 0, 1);
    expect(dry.steam).toBe(0);
    expect(light.steam).toBeGreaterThan(0);
    expect(heavy.steam).toBeGreaterThan(light.steam);
    for (const field of ['flameHeight', 'smokeAmount', 'embers', 'lightStrength'] as const) {
      expect(light[field]).toBeLessThan(dry[field]);
      expect(heavy[field]).toBeLessThan(light[field]);
    }
    expect(at('steady', 0, 1.5)).toEqual(heavy);
  });

  it('begins at the dry look on the feed tick, flares, and settles back to it', () => {
    const normal = at('full');
    const justFed = at('full', 0, 0, 0);
    const peak = at('full', 0, 0, 200);
    const fading = at('full', 0, 0, 700);
    expect(justFed).toEqual(normal);
    for (const field of ['flameHeight', 'smokeAmount', 'embers', 'lightStrength'] as const) {
      expect(peak[field]).toBeGreaterThan(fading[field]);
      expect(fading[field]).toBeGreaterThan(normal[field]);
    }
    expect(at('full', 0, 0, 2000)).toEqual(normal);
  });

  it('zeros every field when a fire goes out, including in rain and just after a log', () => {
    const answer = at('full', 1, 1, 200);
    fireAnswer(answer, 'out', 1, 1, 201, 1);
    expect(answer).toEqual(newFireAnswer());
  });

  it('limits a one-ms step to 0.003 in relative units and radians, and 0.03 world px/s in smoke drift', () => {
    const answer = at('low', -1);
    for (let tick = 0; tick < 2200; tick++) {
      const before = { ...answer };
      const fed = tick >= 750 ? tick - 750 : tick;
      fireAnswer(answer, 'full', tick < 500 ? 1 : -1, tick < 1000 ? 1 : 0, fed, 1);
      for (const field of Object.keys(answer) as (keyof typeof answer)[]) {
        expect(Math.abs(answer[field] - before[field])).toBeLessThanOrEqual(field === 'smokeLean' ? 0.03 : 0.003);
      }
    }
    expect(answer).toEqual(at('full', -1));
  });
});
