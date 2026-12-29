import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

import { FIRE_FILE, FireFile, FireSound } from '../../src/audio/fire';
import { FIRE_GRAIN, FIRE_POP, FIRE_SNAP, FIRE_TICK } from '../../src/audio/fire-cuts';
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

/** The prior outdoor fire voice, including its independent snap timer. */
function previousVoice(context: Offline, output: ReturnType<Offline['createGain']>, samples: Float32Array, draw: () => number) {
  const recording = buffer(context, samples);
  const bed = context.createBufferSource();
  const gain = context.createGain();
  const tone = context.createBiquadFilter();
  const pan = context.createStereoPanner();
  bed.buffer = recording;
  bed.loop = true;
  bed.loopStart = 0.25;
  bed.loopEnd = 32.25;
  gain.gain.value = 0;
  tone.frequency.value = rate / 2;
  bed.connect(gain).connect(tone).connect(pan).connect(output);
  bed.start(0, 0.25 + draw() * 32);
  let due = 6 + 19 * draw();
  let last = -1;
  const set = (level: number) => {
    const now = context.currentTime;
    gain.gain.setTargetAtTime(Math.min(1, level) * 2.5, now, now < 2.1 ? 0.7 : 0.25);
  };
  const tick = () => {
    const now = context.currentTime;
    if (now < due) return;
    const cut = last < 0 ? Math.floor(draw() * 10) : (last + 1 + Math.floor(draw() * 9)) % 10;
    last = cut;
    const snap = context.createBufferSource();
    const volume = context.createGain();
    const side = context.createStereoPanner();
    snap.buffer = recording;
    volume.gain.value = 2 * (0.7 + 0.6 * draw());
    side.pan.value = (draw() * 2 - 1) * 0.25;
    snap.connect(volume).connect(side).connect(gain);
    snap.onended = () => { snap.disconnect(); volume.disconnect(); side.disconnect(); };
    snap.start(now, 33 + cut / 2, 0.4);
    due = now + 6 + 19 * draw();
  };
  return { set, tick };
}

type Scene = 'calm' | 'wind' | 'dying' | 'rain';

function render(seconds: number, scene: Scene, previous?: Float32Array, downpour?: Float32Array): Float32Array {
  const context = new Offline(rate);
  const master = context.createGain();
  const ambience = context.createGain();
  const compressor = context.createDynamicsCompressor();
  master.gain.value = 0.8;
  ambience.gain.value = 0.5;
  compressor.threshold.value = -10;
  compressor.ratio.value = 4;
  ambience.connect(master).connect(compressor).connect(context.destination);
  const draw = seeded(124);
  const native = context as unknown as BaseAudioContext;
  const destination = ambience as unknown as AudioNode;
  const file = new FireFile(native);
  file.buffer = buffer(context, bank) as unknown as AudioBuffer;
  const current = new FireSound(native, destination, file, draw);
  const old = previous && previousVoice(context, ambience, previous, draw);
  const sparks = new FireSparks(124);
  sparks.onCrack = (event) => current.crack(event);
  const fire: SparkFire = { x: 0, y: 0, ground: 0, strength: 1, heat: 0.7, wind: 0, rain: 0,
    tear: 0, tipX: 0, tipY: 0, fedAt: -Infinity, cap: 24 };
  const flicker = new FireFlicker(124, { band_pct: 8, step_min_ms: 100, step_max_ms: 200, frame_jitter_pct: 20, start_spread_ms: 360, ember_per_s: 3, spark_gap_min_s: 2, spark_gap_max_s: 6 });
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
        if (old) old.set(level);
        else current.set(level, 0, undefined, fire);
      }
      if (!old) sparks.step(now, fire);
    }
    old?.tick();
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

test('bar 4: the sheet has clean endpoints and the game mix has headroom', () => {
  expect(sheet.length).toBeLessThanOrEqual(900_000);
  expect([FIRE_TICK.length, FIRE_SNAP.length, FIRE_POP.length]).toEqual([25, 12, 6]);
  expect(FIRE_GRAIN.length).toBeGreaterThan(1);
  for (const [from, frames] of [...FIRE_TICK, ...FIRE_SNAP, ...FIRE_POP]) {
    expect(bank[from]).toBe(0);
    expect(bank[from + frames - 1]).toBe(0);
  }
  const calm = render(30, 'calm');
  const peak = (samples: Float32Array) => samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  const ears = ['calm', 'wind', 'dying', 'rain'] as const;
  const proving = process.env.FIRE_PROOF === '1';
  const downpour = proving ? rainRecording() : undefined;
  const previews = ears.map((scene) => scene === 'calm' ? calm.subarray(0, index(25)) : render(25, scene, undefined, downpour));
  console.info('Peak sample levels', previews.map(peak), '30 s calm RMS', decibels(power(calm)).toFixed(3));
  for (const samples of [calm, ...previews]) expect(peak(samples)).toBeLessThan(1);
  if (!proving) return;
  // ffmpeg -i game/public/sounds/fire.mp3 -f f32le .scratch/fire-source.f32
  const decoded = readFileSync('.scratch/fire-source.f32');
  const original = Float32Array.from({ length: decoded.length / 4 }, (_, i) => decoded.readFloatLE(i * 4));
  const baseline = decibels(power(render(30, 'calm', original)));
  const change = decibels(power(calm)) - baseline;
  console.info(`30 s develop RMS ${baseline.toFixed(3)} dBFS, change ${change.toFixed(3)} dB`);
  expect(Math.abs(change)).toBeLessThanOrEqual(1.5);
  mkdirSync('.scratch', { recursive: true });
  previews.forEach((samples, i) => writeWav(`.scratch/ear-${i + 1}-${ears[i]}.wav`, samples));
}, 30_000);
