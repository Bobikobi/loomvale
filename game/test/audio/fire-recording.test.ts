import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

import { FIRE_BED, FIRE_FILE, FIRE_POPS, FireFile, FireSound } from '../../src/audio/fire';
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

function windowPower(samples: Float32Array, width: number, wrap = false): number[] {
  const result: number[] = [];
  let sum = power(samples.subarray(0, width)) * width;
  const length = wrap ? samples.length : samples.length - width + 1;
  for (let i = 0; i < length; i++) {
    result.push(sum / width);
    sum += samples[(i + width) % samples.length]! ** 2 - samples[i]! ** 2;
  }
  return result;
}

test('the recorded fire bed has no hot window or seam, and the twelve cracks start cleanly', () => {
  expect(sheet.readUInt32LE(24)).toBe(rate);
  expect(sheet.readUInt16LE(22)).toBe(1);
  expect(sheet.readUInt16LE(34)).toBe(16);
  const bed = bank.subarray(index(FIRE_BED.from), index(FIRE_BED.to));
  const width = index(0.005);
  const windows = windowPower(bed, width);
  const median = [...windows].sort((a, b) => a - b)[Math.floor(windows.length / 2)]!;
  const peak = windows.reduce((largest, value) => Math.max(largest, value));
  const seam = windowPower(bed, width, true).slice(-width + 1);
  expect(decibels(peak) - decibels(median)).toBeLessThanOrEqual(6);
  expect(decibels(Math.max(...seam)) - decibels(median)).toBeLessThanOrEqual(0);
  expect(FIRE_POPS).toHaveLength(12);
  for (const [from, length] of FIRE_POPS) {
    expect(length).toBeGreaterThanOrEqual(0.04);
    expect(length).toBeLessThanOrEqual(0.25);
    const cut = bank.subarray(index(from), index(from + length));
    const envelope = windowPower(cut, index(0.001));
    const top = Math.max(...envelope);
    expect(envelope.findIndex((value) => value >= top / 4)).toBeLessThanOrEqual(index(0.003));
    expect(Math.max(...cut.map(Math.abs))).toBeLessThan(32767 / 32768);
    expect(Math.abs(cut[0]!)).toBeLessThanOrEqual(1 / 32768);
    expect(Math.abs(cut.at(-1)!)).toBeLessThanOrEqual(1 / 32768);
  }
});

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

function render(samples: Float32Array, previous: boolean): Float32Array {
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
  const file = new FireFile(native);
  file.buffer = buffer(context, samples) as unknown as AudioBuffer;
  const current = new FireSound(native, ambience as unknown as AudioNode, file, draw);
  const old = previous ? previousVoice(context, ambience, samples, draw) : undefined;
  const sparks = new FireSparks(124);
  sparks.onCrack = (strength) => current.crack(strength);
  const fire: SparkFire = { x: 0, y: 0, ground: 0, strength: 1, heat: 0.7, wind: 0, rain: 0,
    tear: 0, tipX: 0, tipY: 0, fedAt: -Infinity, cap: 24 };
  const breath = new FireFlicker(124, { band_pct: 8, step_min_ms: 100, step_max_ms: 200, frame_jitter_pct: 20, start_spread_ms: 360, ember_per_s: 3, spark_gap_min_s: 2, spark_gap_max_s: 6 });
  let frame = 0;
  let nextBed = 0;
  let wood = 1;
  const update = () => {
    while (frame * frameMs <= context.currentTime * 1000) {
      const now = frame++ * frameMs;
      const fed = now >= 15_000;
      const target = fireStrength(fed ? 3 : 1);
      wood += (target - wood) * (1 - Math.exp(-frameMs / 500));
      const level = breath.at(now).gain;
      if (now >= nextBed) {
        nextBed = now + 50;
        if (old) old.set(level);
        else current.set(level, 0, undefined, target);
      }
      if (old) continue;
      fire.strength = wood;
      fire.fedAt = fed ? 15_000 : -Infinity;
      sparks.step(now, fire);
    }
    old?.tick();
  };
  update();
  return context.render(30, update).subarray(0, 30 * rate);
}

function writeWav(path: string, samples: Float32Array): void {
  const wav = Buffer.alloc(44 + samples.length * 2);
  sheet.copy(wav, 0, 0, 44);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.writeUInt32LE(wav.length - 44, 40);
  samples.forEach((sample, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + i * 2));
  writeFileSync(path, wav);
}

test.runIf(process.env.FIRE_PROOF === '1')('the 30-second fire mix stays within 1 dB of the former voice', () => {
  // ffmpeg -i game/public/sounds/fire.mp3 -f f32le .scratch/fire-source.f32
  const decoded = readFileSync('.scratch/fire-source.f32');
  const original = Float32Array.from({ length: decoded.length / 4 }, (_, i) => decoded.readFloatLE(i * 4));
  const today = render(original, true);
  const revised = render(bank, false);
  const change = decibels(power(revised)) - decibels(power(today));
  expect(Math.abs(change), `fire RMS change: ${change.toFixed(3)} dB`).toBeLessThanOrEqual(1);
  mkdirSync('.scratch', { recursive: true });
  writeWav('.scratch/fire-today.wav', today);
  writeWav('.scratch/fire-new.wav', revised);
  console.info(`Fire mix RMS change: ${change.toFixed(3)} dB`);
});
