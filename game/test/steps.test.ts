import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import {
  footfallsBetween, renderStep, RUN_STEP_GAIN, STEP_BODIES, STEP_VOICE, STEP_VOICES, stepParams, stepSeconds, stepVoiceAt, type StepGround,
} from '../src/audio/steps';

const voices = Object.keys(STEP_VOICES) as (keyof typeof STEP_VOICES)[];
const peak = (samples: Float32Array) => samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);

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
  // the bridge is whole from the wake: its deck sounds as wood before and after the stone's story
  expect(stepVoiceAt(ground, [], bridge.x, bridge.y)).toBe('wood');
  expect(stepVoiceAt(ground, [id], bridge.x, bridge.y)).toBe('wood');
  expect(stepVoiceAt(ground, [id], bridge.x + 1, bridge.y)).toBe('wood');
  const water = map.ground.flatMap((row, y) =>
    Array.from(row, (glyph, x) => ({ glyph, x, y }))).find(({ glyph }) => map.legend[glyph]?.tag === 'water')!;
  expect(stepVoiceAt(ground, [], water.x, water.y)).toBe('water');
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

test('every core race has its own body profile, and unknown races render as human', () => {
  const races = new URL('../../content/core/races/', import.meta.url);
  for (const file of readdirSync(races).filter((name) => name.endsWith('.json'))) {
    const { id } = JSON.parse(readFileSync(new URL(file, races), 'utf8')) as { id: string };
    expect(Object.hasOwn(STEP_BODIES, id), id).toBe(true);
  }
  const rate = 44_100;
  const human = new Float32Array(Math.ceil(stepSeconds('stone', 'core/human') * rate));
  renderStep(human, rate, 'stone', 42, false, 'core/human');
  for (const race of ['', 'core/unknown', 'toString']) {
    const samples = new Float32Array(Math.ceil(stepSeconds('stone', race) * rate));
    renderStep(samples, rate, 'stone', 42, false, race);
    expect(samples).toEqual(human);
  }
});

test('every race and voice stays below -3 dBFS and starts and ends at zero', () => {
  const rate = 44_100;
  const peakLimit = 10 ** (-3 / 20);
  for (const voice of voices) {
    for (const [race, body] of Object.entries(STEP_BODIES)) {
      // The envelopes, filter and blend are bounded by 1. Running at maximum draw is the loudest case.
      const cap = STEP_VOICES[voice].gain * Math.max(body.gain, body.softGain);
      expect(cap * RUN_STEP_GAIN).toBeLessThanOrEqual(peakLimit);
      const samples = new Float32Array(Math.ceil(stepSeconds(voice, race) * rate));
      for (const running of [false, true]) {
        for (let seed = 0; seed < 8; seed += 1) {
          renderStep(samples, rate, voice, seed, running, race);
          expect(Math.abs(samples[0]!)).toBe(0);
          expect(Math.abs(samples.at(-1)!)).toBe(0);
          expect(peak(samples)).toBeGreaterThan(0);
          expect(peak(samples)).toBeLessThanOrEqual(cap * (running ? RUN_STEP_GAIN : 1));
        }
      }
    }
  }
});

test('offline water contacts peak lower than grass for the same body and gait', () => {
  const rate = 44_100;
  let waterPeak = 0;
  for (const race of Object.keys(STEP_BODIES)) {
    const water = new Float32Array(Math.ceil(stepSeconds('water', race) * rate));
    const grass = new Float32Array(Math.ceil(stepSeconds('grass', race) * rate));
    for (const running of [false, true]) {
      let grassPeak = 0;
      let pairPeak = 0;
      for (let seed = 0; seed < 256; seed += 1) {
        renderStep(water, rate, 'water', seed, running, race);
        renderStep(grass, rate, 'grass', seed, running, race);
        pairPeak = Math.max(pairPeak, peak(water));
        grassPeak = Math.max(grassPeak, peak(grass));
      }
      expect(pairPeak).toBeLessThan(grassPeak);
      waterPeak = Math.max(waterPeak, pairPeak);
    }
  }
  console.info(`water step peak at the voice output: ${(20 * Math.log10(waterPeak)).toFixed(2)} dBFS`);
});

test('elf peaks are at least 6 dB quieter than matching human contacts on every voice and gait', () => {
  const rate = 44_100;
  const maxRatio = 10 ** (-6 / 20);
  for (const voice of voices) {
    const human = new Float32Array(Math.ceil(stepSeconds(voice, 'core/human') * rate));
    const elf = new Float32Array(Math.ceil(stepSeconds(voice, 'core/elf') * rate));
    for (const running of [false, true]) {
      for (let seed = 0; seed < 256; seed += 1) {
        renderStep(human, rate, voice, seed, running, 'core/human');
        renderStep(elf, rate, voice, seed, running, 'core/elf');
        expect(peak(elf), `${voice}, ${running ? 'run' : 'walk'}, seed ${seed}`).toBeLessThanOrEqual(peak(human) * maxRatio);
      }
    }
  }
});

test('a skeleton on stone has a distinct, quieter second onset 25–40 ms after contact', () => {
  const rate = 48_000;
  const race = 'core/skeleton';
  const samples = new Float32Array(Math.ceil(stepSeconds('stone', race) * rate));
  const samplesPerMs = rate / 1000;

  // Locate each pulse by the energy in 1 ms windows, independent of its waveform phase.
  function loudestWindow(fromMs: number, toMs: number): { ms: number; rms: number } {
    let best = { ms: fromMs, rms: 0 };
    for (let ms = fromMs; ms < toMs; ms += 1) {
      const start = ms * samplesPerMs;
      const rms = Math.hypot(...samples.subarray(start, start + samplesPerMs)) / Math.sqrt(samplesPerMs);
      if (rms > best.rms) best = { ms, rms };
    }
    return best;
  }

  for (const running of [false, true]) {
    for (let seed = 0; seed < 16; seed += 1) {
      renderStep(samples, rate, 'stone', seed, running, race);
      const first = loudestWindow(0, 12);
      const gap = loudestWindow(12, 25);
      const second = loudestWindow(25, 43);
      expect(second.ms - first.ms).toBeGreaterThanOrEqual(25);
      expect(second.ms - first.ms).toBeLessThanOrEqual(40);
      expect(second.rms).toBeGreaterThan(2 * gap.rms);
      expect(second.rms).toBeLessThan(0.5 * first.rms);
    }
  }
});
