import { seeded } from '../flicker';
import { STRIKE_DISTANCE, type BirdCall, type ThunderKind, type ThunderStrike } from './nature-schedule';
import { falloff } from './spatial';

export type NatureVoice = BirdCall | 'owl' | 'frog' | 'insects' | 'leaves';

/** Full-level caps before the shared ambience bus (0.5) and master (0.8). */
export const NATURE_PEAK: Record<NatureVoice, number> = {
  whistle: 0.09, trill: 0.078, chip: 0.072, coo: 0.065,
  owl: 0.065, frog: 0.085, insects: 0.045, leaves: 0.125,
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

const pole = (hz: number, sampleRate: number): number => 1 - Math.exp(-CIRCLE * hz / sampleRate);

function leafVoice(sampleRate: number): (t: number) => number {
  const draw = seeded(0x9b4bf123);
  const bassRate = pole(105, sampleRate);
  const leafRate = pole(2_500, sampleRate);
  let bass = 0;
  let leaf = 0;
  return (t) => {
    const white = draw() * 2 - 1;
    bass += bassRate * (white - bass);
    leaf += leafRate * (white - leaf);
    const shivers = 0.73 + 0.15 * Math.sin(CIRCLE * 2.1 * t) + 0.12 * Math.sin(CIRCLE * 3.7 * t);
    return shivers * Math.tanh(3.8 * (leaf - bass));
  };
}

/** Render in memory, using bounded signals and the same envelopes in the mixer and tests. */
export function renderNatureVoice(voice: NatureVoice, sampleRate: number): Float32Array {
  let samples: Float32Array;
  if (voice === 'insects' || voice === 'leaves') {
    const duration = 4;
    const signal = voice === 'insects' ? insects : leafVoice(sampleRate);
    const last = Math.ceil(duration * sampleRate);
    samples = new Float32Array(last + 1);
    for (let i = 1; i < last; i += 1) {
      const t = i / sampleRate;
      samples[i] = signal(t) * envelope(t, duration, 0.025, 0.025);
    }
  } else {
    samples = animalSamples(CALLS[voice], sampleRate);
  }
  const peak = NATURE_PEAK[voice];
  for (let i = 1; i < samples.length - 1; i += 1) samples[i] = samples[i]! * peak;
  return samples;
}

/** The sum of crack and roll weights is one. Peak is the hard per-channel cap before the shared gains. */
export const THUNDER_SHAPES = {
  'crack-roll': { peak: 0.28, duration: 5.6, attack: 0.32, bass: 102, crack: 0.56, peals: [1, 2] },
  peals: { peak: 0.22, duration: 5.1, attack: 0.25, bass: 86, crack: 0.40, peals: [3, 5] },
  'rolling-rumble': { peak: 0.18, duration: 7.1, attack: 0.57, bass: 76, crack: 0.14, peals: [2, 4] },
  'distant-grumble': { peak: 0.11, duration: 4.7, attack: 0.82, bass: 53, crack: 0.06, peals: [1, 3] },
} as const satisfies Record<ThunderKind, { peak: number; duration: number; attack: number; bass: number; crack: number; peals: readonly [number, number] }>;

export function renderThunderVoice(kind: ThunderKind, strike: ThunderStrike, sampleRate: number): readonly [Float32Array, Float32Array] {
  const shape = THUNDER_SHAPES[kind];
  const draw = seeded(strike.seed ^ 0x3fd158b5);
  const near = falloff(strike.distanceMetres, ...STRIKE_DISTANCE);
  const duration = shape.duration * (0.8 + 0.4 * draw());
  const attack = shape.attack * (0.8 + 0.4 * draw());
  const bassRate = pole(shape.bass * (0.9 + 0.2 * draw()), sampleRate);
  const crackRate = pole((320 + 1_600 * near) * (0.75 + 0.5 * draw()), sampleRate);
  const crackLength = (0.12 + 0.2 * draw()) * (1.5 - near / 2);
  const crackRise = 0.008 + 0.024 * draw();
  const echo = 0.1 + 0.14 * draw();
  const echoSamples = Math.round((0.17 + 0.42 * draw()) * sampleRate);
  const [few, many] = shape.peals;
  const pealCount = few + Math.floor(draw() * (many - few + 1));
  const peals = Array.from({ length: pealCount }, (_, i) => ({
    at: i === 0 ? 0 : (i - 0.25 + 0.5 * draw()) * duration * 0.56 / pealCount,
    strength: i === 0 ? 1 : 0.45 + 0.50 * draw(),
  }));
  const rollRate = 0.55 + 0.65 * draw();
  const dry = new Float32Array(Math.ceil(duration * sampleRate) + 1);
  let bass = 0;
  let crack = 0;
  let peal = 0;
  for (let i = 1; i < dry.length - 1; i++) {
    const t = i / sampleRate;
    if (peal + 1 < peals.length && t >= peals[peal + 1]!.at) peal++;
    const { at, strength } = peals[peal]!;
    const age = t - at;
    const noise = draw() * 2 - 1;
    bass += bassRate * (noise - bass);
    crack += crackRate * (noise - crack);
    const hitLength = Math.min(crackLength, (peals[peal + 1]?.at ?? Infinity) - at);
    const hit = strength * envelope(age, hitLength, crackRise, hitLength - crackRise) * Math.tanh(3 * (crack - bass));
    const swell = 0.66 + 0.34 * Math.sin(CIRCLE * rollRate * t + 0.5);
    const body = envelope(t, duration, attack, duration * 0.43) * swell * Math.tanh(15 * bass);
    dry[i] = shape.crack * hit + (1 - shape.crack) * body;
  }
  const left = new Float32Array(dry.length + echoSamples);
  const right = new Float32Array(left.length);
  const angle = (1 + strike.pan) * Math.PI / 4;
  const leftGain = Math.cos(angle);
  const rightGain = Math.sin(angle);
  const level = shape.peak * (0.64 + 0.36 * near) / (1 + echo);
  for (let i = 1; i < left.length - 1; i++) {
    const direct = dry[i] ?? 0;
    const reflected = echo * (dry[i - echoSamples] ?? 0);
    left[i] = level * (leftGain * direct + rightGain * reflected);
    right[i] = level * (rightGain * direct + leftGain * reflected);
  }
  return [left, right];
}
