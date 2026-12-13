import { seeded } from '../flicker';
import type { BirdCall } from './nature-schedule';

export type NatureVoice = BirdCall | 'owl' | 'frog' | 'insects' | 'leaves' | 'thunder-near' | 'thunder-far';

/** Full-level caps before the shared ambience bus (0.5) and master (0.8). */
export const NATURE_PEAK: Record<NatureVoice, number> = {
  whistle: 0.09, trill: 0.078, chip: 0.072, coo: 0.065,
  owl: 0.065, frog: 0.085, insects: 0.045, leaves: 0.125,
  'thunder-near': 0.28, 'thunder-far': 0.11,
};

interface Note {
  start: number;
  duration: number;
  from: number;
  to: number;
}

interface Call {
  duration: number;
  notes: readonly Note[];
  overtone: number;
  flutter?: number;
}

type Animal = BirdCall | 'owl' | 'frog';
const CALLS: Record<Animal, Call> = {
  whistle: { duration: 0.52, overtone: 0.08, notes: [
    { start: 0, duration: 0.22, from: 1_650, to: 2_450 },
    { start: 0.26, duration: 0.26, from: 2_650, to: 1_900 },
  ] },
  trill: { duration: 0.43, overtone: 0.16, notes: Array.from({ length: 6 }, (_, i) => ({
    start: i * 0.072, duration: 0.063, from: 2_200 + i * 105, to: 2_850 + i * 62,
  })) },
  chip: { duration: 0.085, overtone: 0.38, notes: [{ start: 0, duration: 0.085, from: 3_650, to: 2_450 }] },
  coo: { duration: 0.81, overtone: 0.025, notes: [
    { start: 0, duration: 0.36, from: 565, to: 480 },
    { start: 0.41, duration: 0.4, from: 510, to: 405 },
  ] },
  owl: { duration: 1.78, overtone: 0.08, notes: [
    { start: 0, duration: 0.26, from: 430, to: 390 },
    { start: 0.35, duration: 0.27, from: 450, to: 415 },
    { start: 0.85, duration: 0.93, from: 494, to: 357 },
  ] },
  frog: { duration: 0.81, overtone: 0.46, flutter: 24, notes: [
    { start: 0, duration: 0.26, from: 165, to: 116 },
    { start: 0.35, duration: 0.42, from: 146, to: 99 },
  ] },
};

const CIRCLE = 2 * Math.PI;

function smooth(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

/** A zero-ended payload. The attack and release also have zero slope at their endpoints. */
function envelope(at: number, duration: number, attack: number, release: number): number {
  return smooth(at / attack) * smooth((duration - at) / release);
}

function animalSamples(call: Call, sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.ceil(call.duration * sampleRate) + 1);
  for (const note of call.notes) {
    const first = Math.ceil(note.start * sampleRate);
    const count = Math.floor(note.duration * sampleRate);
    for (let i = 1; i < count; i += 1) {
      const t = i / sampleRate;
      const phase = CIRCLE * (note.from + (note.to - note.from) * t / (2 * note.duration)) * t;
      const tone = Math.sin(phase) * (1 - call.overtone) + Math.sin(phase * 2) * call.overtone;
      const pulse = call.flutter === undefined ? 1 : 0.68 + 0.32 * Math.sin(CIRCLE * call.flutter * t);
      const shape = envelope(t, note.duration, note.duration * 0.22, note.duration * 0.55);
      samples[first + i] = tone * pulse * shape;
    }
  }
  return samples;
}

function insects(t: number): number {
  // Two quiet buzzes beat at different rates, with a few faster pulses like wings.
  const a = Math.sin(CIRCLE * 251 * t + 0.45 * Math.sin(CIRCLE * 28 * t));
  const b = Math.sin(CIRCLE * 273 * t + 0.35 * Math.sin(CIRCLE * 33 * t));
  const wings = 0.65 + 0.23 * Math.sin(CIRCLE * 3.5 * t) + 0.12 * Math.sin(CIRCLE * 7.75 * t);
  return (0.55 * a + 0.45 * b) * wings;
}

function noiseVoice(voice: 'leaves' | 'thunder-near' | 'thunder-far', sampleRate: number): (t: number) => number {
  const draw = seeded(voice === 'leaves' ? 0x9b4bf123 : 0x23af87eb);
  const pole = (hz: number) => 1 - Math.exp(-CIRCLE * hz / sampleRate);
  const bassRate = pole(voice === 'thunder-far' ? 65 : 105);
  const leafRate = pole(2_500);
  const crackRate = pole(1_450);
  let bass = 0;
  let leaf = 0;
  let crack = 0;
  return (t) => {
    const white = draw() * 2 - 1;
    bass += bassRate * (white - bass);
    if (voice === 'leaves') {
      leaf += leafRate * (white - leaf);
      const shivers = 0.73 + 0.15 * Math.sin(CIRCLE * 2.1 * t) + 0.12 * Math.sin(CIRCLE * 3.7 * t);
      return shivers * Math.tanh(3.8 * (leaf - bass));
    }
    const body = Math.tanh(14 * bass) * (0.65 + 0.35 * Math.sin(CIRCLE * 0.83 * t + 0.5));
    if (voice === 'thunder-far') return body;
    crack += crackRate * (white - crack);
    const attack = envelope(t, 0.23, 0.013, 0.19);
    const roll = smooth((t - 0.06) / 0.42);
    return 0.52 * attack * Math.tanh(3 * (crack - bass)) + 0.48 * roll * body;
  };
}

/** Render in memory, using bounded signals and the same envelopes in the mixer and tests. */
export function renderNatureVoice(voice: NatureVoice, sampleRate: number): Float32Array {
  let samples: Float32Array;
  if (voice === 'insects' || voice === 'leaves' || voice === 'thunder-near' || voice === 'thunder-far') {
    const loop = voice === 'insects' || voice === 'leaves';
    const duration = loop ? 4 : voice === 'thunder-near' ? 5.8 : 4.5;
    const signal = voice === 'insects' ? insects : noiseVoice(voice, sampleRate);
    const last = Math.ceil(duration * sampleRate);
    samples = new Float32Array(last + 1);
    for (let i = 1; i < last; i += 1) {
      const t = i / sampleRate;
      samples[i] = signal(t) * envelope(t, duration, loop ? 0.025 : voice === 'thunder-near' ? 0.01 : 0.7, loop ? 0.025 : 2.5);
    }
  } else {
    samples = animalSamples(CALLS[voice], sampleRate);
  }
  const peak = NATURE_PEAK[voice];
  for (let i = 1; i < samples.length - 1; i += 1) samples[i] = samples[i]! * peak;
  return samples;
}
