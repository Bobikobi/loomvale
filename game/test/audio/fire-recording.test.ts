import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

import { FIRE_FILE, FireFile, FireSound } from '../../src/audio/fire';
import { FIRE_POP, FIRE_ROAR, FIRE_SNAP, FIRE_TICK } from '../../src/audio/fire-cuts';
import { RAIN_LOOP, RAIN_TOP } from '../../src/audio/rain';
import { FireCracks, fireVoice, type FireAir } from '../../src/fire-cracks';
import { WindField, windSample } from '../../src/wind-field';
import { FireSparks, type SparkFire } from '../../src/fire-sparks';
import { fireStrength } from '../../src/fire-strength';
import { FireFlicker, seeded } from '../../src/flicker';
import { decibels, Offline } from './offline';

const rate = 44_100;
const frameMs = 1000 / 60;
const asset = (name: string) => fileURLToPath(new URL(`../../public/${name}`, import.meta.url));
const sheet = readFileSync(asset(FIRE_FILE));
const bank = Float32Array.from({ length: (sheet.length - 44) / 2 }, (_, i) => sheet.readInt16LE(44 + i * 2) / 32768);
const index = (seconds: number) => Math.round(seconds * rate);
const power = (samples: Float32Array) => samples.reduce((sum, value) => sum + value * value, 0) / samples.length;

function buffer(context: Offline, samples: Float32Array) {
  const recording = context.createBuffer(1, samples.length, rate);
  recording.copyToChannel(samples, 0);
  return recording;
}

type Scene = 'calm' | 'wind' | 'dying' | 'rain';

interface Hearing { cracks?: boolean; seed?: number; downpour?: Float32Array }

function render(seconds: number, scene: Scene, { cracks = true, seed = 124, downpour }: Hearing = {}): Float32Array {
  const context = new Offline(rate);
  const master = context.createGain();
  const ambience = context.createGain();
  const compressor = context.createDynamicsCompressor();
  master.gain.value = 0.8;
  ambience.gain.value = 0.5;
  compressor.threshold.value = -10;
  compressor.ratio.value = 4;
  ambience.connect(master).connect(compressor).connect(context.destination);
  const draw = seeded(seed);
  const native = context as unknown as BaseAudioContext;
  const destination = ambience as unknown as AudioNode;
  const file = new FireFile(native);
  file.buffer = buffer(context, bank) as unknown as AudioBuffer;
  const current = new FireSound(native, destination, file, draw);
  const sparks = new FireSparks(seed);
  if (cracks) sparks.onCrack = (event) => current.crack(event);
  const fire: SparkFire = { x: 0, y: 0, ground: 0, strength: 1, heat: 0.7, wind: 0, rain: 0,
    tear: 0, tipX: 0, tipY: 0, fedAt: -Infinity, cap: 24 };
  const flicker = new FireFlicker(seed, { band_pct: 8, step_min_ms: 100, step_max_ms: 200, frame_jitter_pct: 20, start_spread_ms: 360, ember_per_s: 3, spark_gap_min_s: 2, spark_gap_max_s: 6 });
  const wind = new WindField();
  const gust = windSample();
  if (scene === 'rain' && downpour) {
    const rain = context.createBufferSource();
    const level = context.createGain();
    rain.buffer = buffer(context, downpour);
    rain.loop = true;
    rain.loopStart = RAIN_LOOP.from;
    rain.loopEnd = RAIN_LOOP.to;
    level.gain.value = RAIN_TOP;
    rain.connect(level).connect(ambience);
    rain.start(0, RAIN_LOOP.from + 5);
  }
  let frame = 0;
  const update = () => {
    while (frame * frameMs <= context.currentTime * 1000) {
      const now = frame * frameMs;
      if (scene === 'wind') {
        wind.set(now / 1000, { strength: 2.5, direction: 0.6, gustiness: 1 }, 0, 0);
        fire.wind = wind.at(0, 0, gust).strength;
      }
      fire.rain = scene === 'rain' ? 1 : 0;
      fire.stage = scene === 'dying' ? now < 12_000 ? 'low' : 'embers' : 'full';
      fire.strength = fireStrength(scene === 'wind' ? 3 : scene === 'dying' ? 0.72 - now / (seconds * 1000) * 0.54 : 1);
      if (frame++ % 3 === 0) {
        const level = flicker.at(now).gain;
        current.set(level, 0, undefined, fire);
      }
      sparks.step(now, fire);
    }
  };
  update();
  return context.render(seconds, update).subarray(0, index(seconds));
}

function rainRecording(): Float32Array {
  // ffmpeg -i game/public/sounds/rain-heavy.mp3 -ac 1 -ar 44100 -f f32le .scratch/fire-rain.f32
  const decoded = readFileSync('.scratch/fire-rain.f32');
  return Float32Array.from({ length: decoded.length / 4 }, (_, i) => decoded.readFloatLE(i * 4));
}

function writeWav(path: string, samples: Float32Array): void {
  const wav = Buffer.alloc(44 + samples.length * 2);
  sheet.copy(wav, 0, 0, 44);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.writeUInt32LE(wav.length - 44, 40);
  samples.forEach((sample, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2));
  writeFileSync(path, wav);
}

function envelopeCorrelation(samples: Float32Array): number {
  const size = index(0.01);
  const envelope = Array.from({ length: Math.floor(samples.length / size) }, (_, i) =>
    Math.sqrt(power(samples.subarray(i * size, (i + 1) * size))));
  const mean = envelope.reduce((sum, rms) => sum + rms, 0) / envelope.length;
  const centered = envelope.map((rms) => rms - mean);
  let peak = 0;
  for (let lag = 50; lag <= 2000; lag++) {
    let cross = 0, first = 0, second = 0;
    for (let i = lag; i < centered.length; i++) {
      const a = centered[i - lag]!, b = centered[i]!;
      cross += a * b;
      first += a * a;
      second += b * b;
    }
    peak = Math.max(peak, Math.abs(cross / Math.sqrt(first * second)));
  }
  return peak;
}

test('bar 1: a fire has no recurring loudness envelope or repeated second', () => {
  const samples = render(60, 'calm');
  const correlation = envelopeCorrelation(samples);
  const seconds = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const second = Buffer.from(samples.buffer, samples.byteOffset + i * rate * 4, rate * 4);
    seconds.add(createHash('sha256').update(second).digest('hex'));
  }
  console.info(`60 s envelope correlation ${correlation.toFixed(4)}, unique seconds ${seconds.size}/60`);
  expect(correlation).toBeLessThan(0.25);
  expect(seconds.size).toBe(60);
}, 30_000);

test('bar 2: the recorded event rate follows the fire and its surroundings', () => {
  const count = (air: FireAir, ms = 600_000) => {
    const cracks = new FireCracks(124);
    let events = 0;
    for (let frame = 0; frame * frameMs < ms; frame++) if (cracks.step(frame * frameMs, air)) events++;
    return events;
  };
  const calm: FireAir = { strength: 1, wind: 0, rain: 0, stage: 'full' };
  const still = count(calm);
  const wind = count({ ...calm, wind: 2.5 });
  const low = count({ ...calm, stage: 'low', strength: fireStrength(0.62) });
  const embers = count({ ...calm, stage: 'embers', strength: fireStrength(0.25) });
  const rain = count({ ...calm, rain: 1 });
  const three = count({ ...calm, strength: fireStrength(3) });
  const perMinute = { wind: wind / 10, still: still / 10, low: low / 10, embers: embers / 10, rain: rain / 10, three: three / 10 };
  console.info('Events per minute', perMinute);
  expect(wind / still).toBeGreaterThanOrEqual(1.4);
  expect(still).toBeGreaterThan(low);
  expect(low).toBeGreaterThan(embers);
  expect(embers).toBeGreaterThan(0);
  expect(wind / embers).toBeGreaterThanOrEqual(5);
  expect(rain / still).toBeLessThanOrEqual(0.6);
  expect(three).toBeGreaterThan(still);
  expect(count({ ...calm, stage: 'out' })).toBe(0);
  const fresh = fireVoice({ ...calm, sinceLit: 0 });
  expect(fresh.rate).toBeGreaterThan(fireVoice(calm).rate);
  expect(fresh.snap + fresh.pop).toBeLessThan(0.1);
  expect(fireVoice({ ...calm, sinceFeed: 100 }).rate).toBeGreaterThan(fresh.rate);
  const shelter = { ...calm, sheltered: true };
  expect(fireVoice({ ...shelter, wind: 2.5, rain: 1 })).toEqual(fireVoice(shelter));
  expect(fireVoice(shelter).gain).toBeLessThan(fireVoice(calm).gain);
});

/** In place, `re` and `im` a power of two long. */
function fourier(re: Float64Array, im: Float64Array, back = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j]!, re[i]!, im[j]!, im[i]!];
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2, turn = (back ? 2 : -2) * Math.PI / size;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(turn * k), s = Math.sin(turn * k);
      for (let i = k; i < n; i += size) {
        const j = i + half;
        const x = re[j]! * c - im[j]! * s, y = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - x; im[j] = im[i]! - y;
        re[i]! += x; im[i]! += y;
      }
    }
  }
  if (back) for (let i = 0; i < n; i++) { re[i]! /= n; im[i]! /= n; }
}

/** The samples between two pitches, Hz, with soft edges. */
function band(samples: Float32Array, low: number, high: number): Float64Array {
  const n = 2 ** Math.ceil(Math.log2(samples.length));
  const re = new Float64Array(n), im = new Float64Array(n);
  re.set(samples);
  fourier(re, im);
  for (let i = 0; i < n; i++) {
    const hz = Math.max(1e-3, Math.min(i, n - i) * rate / n);
    const share = 1 / Math.sqrt((1 + (low / hz) ** 8) * (1 + (hz / high) ** 8));
    re[i]! *= share; im[i]! *= share;
  }
  fourier(re, im, true);
  return re.subarray(0, samples.length);
}

const loudness = (samples: Float64Array) => decibels(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

/** How much of a sound's rise and fall, 0.3 to 50 a second, comes 3 to 12 times a second: a gas flame's beat. */
function beating(samples: Float64Array): number {
  const size = index(0.01), looks = Math.floor(samples.length / size);
  const level = Array.from({ length: looks }, (_, i) => {
    let sum = 0;
    for (let k = i * size; k < (i + 1) * size; k++) sum += samples[k]! ** 2;
    return Math.sqrt(sum / size);
  });
  const mean = level.reduce((sum, v) => sum + v, 0) / looks;
  const re = new Float64Array(2 ** Math.ceil(Math.log2(looks))), im = new Float64Array(re.length);
  level.forEach((v, i) => { re[i] = (v - mean) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (looks - 1))); });
  fourier(re, im);
  let quick = 0, all = 0;
  for (let i = 1; i < re.length / 2; i++) {
    const hz = i * 100 / re.length, energy = re[i]! ** 2 + im[i]! ** 2;
    if (hz > 0.3 && hz < 50) all += energy;
    if (hz > 3 && hz < 12) quick += energy;
  }
  return quick / all;
}

/** Read the same way off the first 25 s of fire.mp3: its roar (30 to 180 Hz) over its crackle (1 to 6 kHz), dB, and the roar's beat. */
const RECORDING = { roarOverCrackle: 18.9, beating: 0.28 };

test('the roar stands over the crackle as in the recording, and does not beat', () => {
  const balance = [124, 31].map((seed) => {
    const calm = render(60, 'calm', { seed });
    return loudness(band(calm, 30, 180)) - loudness(band(calm, 1000, 6000));
  });
  // which takes come moves it by 0.02 either way, so it is read over several fires; the last is the quickest of eight
  const beats = [124, 31, 1].map((seed) => beating(band(render(60, 'calm', { seed, cracks: false }).subarray(index(4)), 30, 180)));
  console.info('Roar over crackle, dB', balance, 'beating', beats);
  const mean = beats.reduce((sum, v) => sum + v, 0) / beats.length;
  for (const each of balance) expect(Math.abs(each - RECORDING.roarOverCrackle)).toBeLessThanOrEqual(3);
  expect(mean).toBeLessThanOrEqual(RECORDING.beating);
}, 120_000);

test('the cracks are the approved ones: the same list for the same seed, whatever the flame does to the roar', () => {
  const list = (heat?: number) => {
    const cracks = new FireCracks(124), hash = createHash('sha256');
    for (let frame = 0; frame < 36_000; frame++) {
      const time = frame * frameMs;
      const event = cracks.step(time, { strength: 1, wind: time > 300_000 ? 2.5 : 0, rain: time > 450_000 ? 1 : 0, heat });
      if (event) hash.update(`${frame} ${event.kind} ${event.gain.toFixed(6)} ${event.sparks};`);
    }
    return hash.digest('hex');
  };
  expect(list()).toBe('1dd46e0a963e3da432e450c5270d4703404bcbfabcf56da0aea7dab4499608a7');
  expect(list(1)).toBe(list(0));
  expect(list(1)).toBe(list());
});

test('bar 4: the sheet has clean endpoints and the game mix has headroom', () => {
  expect(sheet.length).toBeLessThan(900_000);
  expect([FIRE_TICK.length, FIRE_SNAP.length, FIRE_POP.length]).toEqual([25, 12, 6]);
  expect(bank[FIRE_ROAR[0] + FIRE_ROAR[1] - 1]).toBe(0);
  for (const [from, frames] of [...FIRE_TICK, ...FIRE_SNAP, ...FIRE_POP]) {
    expect(bank[from]).toBe(0);
    expect(bank[from + frames - 1]).toBe(0);
  }
  const calm = render(30, 'calm');
  const peak = (samples: Float32Array) => samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  const ears = ['calm', 'wind', 'dying', 'rain'] as const;
  const proving = process.env.FIRE_PROOF === '1';
  const downpour = proving ? rainRecording() : undefined;
  const previews = ears.map((scene) => scene === 'calm' ? calm.subarray(0, index(25)) : render(25, scene, { downpour }));
  console.info('Peak sample levels', previews.map(peak), '30 s calm RMS', decibels(power(calm)).toFixed(3));
  for (const samples of [calm, ...previews]) expect(peak(samples)).toBeLessThan(1);
  if (!proving) return;
  mkdirSync('.scratch', { recursive: true });
  previews.forEach((samples, i) => writeWav(`.scratch/ear-${i + 1}-${ears[i]}.wav`, samples));
}, 30_000);
