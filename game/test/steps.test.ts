import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { footfallsBetween, renderStep, RUN_STEP_GAIN, STEP_VOICE, STEP_VOICES, stepParams, stepVoiceAt, type StepGround } from '../src/audio/steps';

test('every valley ground tag has a voice or is explicitly silent', () => {
  const { map } = JSON.parse(readFileSync(new URL('../../content/core/map.json', import.meta.url), 'utf8')) as { map: StepGround['map'] };
  const { id, restore } = JSON.parse(readFileSync(new URL('../../content/core/restores/old-bridge.json', import.meta.url), 'utf8')) as {
    id: string;
    restore: StepGround['restores'][string];
  };
  const ground = { map, restores: { [id]: restore } };
  for (const { tag } of Object.values(map.legend)) {
    expect(Object.hasOwn(STEP_VOICE, tag)).toBe(true);
    expect(['none', ...Object.keys(STEP_VOICES)]).toContain(STEP_VOICE[tag]);
  }
  const bridge = map.slots.find((slot) => slot.id === restore.place.slot)!;
  expect(stepVoiceAt(ground, [], bridge.x, bridge.y)).toBe('none');
  expect(stepVoiceAt(ground, [id], bridge.x, bridge.y)).toBe('wood');
  expect(stepVoiceAt(ground, [id], bridge.x + 1, bridge.y)).toBe('wood');
});

test('footfalls land twice per stride and only when a contact distance is reached', () => {
  expect(footfallsBetween(0, 64, 64)).toEqual([32, 64]);
  expect(footfallsBetween(32, 32, 64)).toEqual([]);
  expect(footfallsBetween(30, 31.9, 64)).toEqual([]);
  expect(footfallsBetween(31.9, 32, 64)).toEqual([32]);
  expect(footfallsBetween(32, 139, 64)).toEqual([64, 96, 128]);
  expect(footfallsBetween(0, 48, 48)).toEqual([24, 48]);
});

test('seeded parameters vary between contacts and stay in their ranges', () => {
  const ranges = { pitch: [0.9, 1.1], level: [0.8, 1], filter: [0.8, 1.2] } as const;
  let previous = stepParams(-1); // Also exercise the transition through zero in the 32-bit sequence.
  for (let seed = 0; seed < 1024; seed += 1) {
    const draw = stepParams(seed);
    expect(draw).toEqual(stepParams(seed));
    for (const key of ['pitch', 'level', 'filter'] as const) {
      const [min, max] = ranges[key];
      expect(draw[key]).toBeGreaterThanOrEqual(min);
      expect(draw[key]).toBeLessThanOrEqual(max);
      expect(draw[key]).not.toBe(previous[key]);
    }
    previous = draw;
  }
});

test('every voice stays below -3 dBFS and starts and ends at zero', () => {
  const rate = 44_100;
  const peakLimit = 10 ** (-3 / 20);
  for (const voice of Object.keys(STEP_VOICES) as (keyof typeof STEP_VOICES)[]) {
    const { gain, seconds } = STEP_VOICES[voice];
    // The envelope, filter and blend are bounded by 1. Running at maximum draw is the loudest case.
    expect(gain * RUN_STEP_GAIN).toBeLessThanOrEqual(peakLimit);
    const samples = new Float32Array(Math.ceil(seconds * rate));
    for (const running of [false, true]) {
      for (let seed = 0; seed < 8; seed += 1) {
        renderStep(samples, rate, voice, seed, running);
        expect(Math.abs(samples[0]!)).toBe(0);
        expect(Math.abs(samples.at(-1)!)).toBe(0);
        const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
        expect(peak).toBeGreaterThan(0);
        expect(peak).toBeLessThanOrEqual(gain * (running ? RUN_STEP_GAIN : 1));
      }
    }
  }
});
