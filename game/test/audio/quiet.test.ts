/** Nothing lies under the sounds (the owner, 26.12): the game's own sound code is rendered, and the samples are asked for a steady tone and, in a room at rest, for anything at all. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { FireCracks, HEARTH_AIR } from '../../src/fire-cracks';
import { BED_IDS } from '../../src/audio/beds';
import { DISTANCES } from '../../src/audio/distance';
import { type NatureFrame, OWL_CALLS } from '../../src/audio/nature-schedule';
import { OWLS, Singers, spellAt } from '../../src/audio/singers';
import { decibels, loudest, Offline, steadyTones } from './offline';

const RATE = 24_000;
/** Under this nothing is heard, dB of a full scale. */
const SILENT = -60;

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** What was asked for is fetched and decoded. */
const fileComes = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

/** The game's sound on the renderer, unlocked; chance is a fixed draw. */
async function game() {
  vi.useFakeTimers();
  vi.resetModules();
  let x = 7;
  vi.spyOn(Math, 'random').mockImplementation(() => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296);
  const context = new Offline(RATE);
  // every file is the fire's own sheet: its roar and its cracks lie at their real levels, so a fire that comes through a wall is heard
  const sheet = readFileSync(new URL('../../public/sounds/fire-synced.wav', import.meta.url));
  Object.assign(context, { decodeAudioData: () => {
    const file = context.createBuffer(1, (sheet.length - 44) / 2, 44_100);
    const samples = file.getChannelData(0);
    for (let i = 0; i < samples.length; i += 1) samples[i] = sheet.readInt16LE(44 + i * 2) / 32768;
    return Promise.resolve(file);
  } });
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
  vi.stubGlobal('AudioContext', function () { return context; });
  const { sound } = await import('../../src/audio');
  sound.unlock();
  await Promise.resolve();
  let owed = 0;
  const hear = (seconds: number, refresh?: () => void) => context.render(seconds, (ms) => {
    owed += ms;
    const whole = Math.floor(owed);
    if (whole > 0) { vi.advanceTimersByTime(whole); owed -= whole; }
    refresh?.();
  });
  return { sound, context, hear };
}

/** A look at a clear night, `minute` of the day, far from the water. */
/** The same list every time, as the game hands it. */
const TREES = [{ x: 7, y: 5, area: 'wood' as const }];
const night = (tick: number, minute = 22 * 60): NatureFrame => ({
  seed: 7, tick, minute, sunrise: 330, cover: 0, meadow: { distance: 0, pan: 0 }, trees: TREES, water: { distance: Infinity, pan: 0 }, grove: { distance: Infinity, pan: 0 }, at: [5, 5], hunter: Infinity,
});

describe('the ear itself', () => {
  test('finds the hum the night had until 26.12, two tones a hair apart that beat, and none in noise as loud as the stream', async () => {
    const { context, hear } = await game();
    const { wavePeriodic, noiseBuffer } = await import('../../src/audio/synth');
    const audio = context as unknown as AudioContext;
    const hum = audio.createGain();
    hum.gain.value = 0.25 * 0.5 * 0.8;
    hum.connect(audio.destination);
    for (const f of [55, 55.4]) {
      const o = audio.createOscillator();
      o.setPeriodicWave(wavePeriodic(audio));
      o.frequency.value = f;
      o.connect(hum);
      o.start();
    }
    const heard = hear(6);
    // the hum was at -20 dB in the owner's files
    expect(loudest(heard, RATE)).toBeGreaterThan(-25);
    expect(Math.abs(steadyTones(heard, RATE)[0]! - 55)).toBeLessThan(2);
    hum.disconnect();
    const band = audio.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 800;
    band.Q.value = 0.5;
    const level = audio.createGain();
    // the shop of the owner's file: the stream of that build through the walls
    level.gain.value = 0.55 * 0.7 * 0.5 * 0.5 * 0.8;
    const source = audio.createBufferSource();
    source.buffer = noiseBuffer(audio);
    source.loop = true;
    source.connect(band).connect(level).connect(audio.destination);
    source.start();
    const shop = hear(6);
    expect(steadyTones(shop, RATE)).toEqual([]);
    expect(loudest(shop, RATE)).toBeGreaterThan(SILENT + 15);
  });
});

test('a night has no steady tone under it, and its crickets are heard', async () => {
  const { sound, hear } = await game();
  sound.ambience('night');
  sound.weather(0, 0.6, false, night(0), 0.8);
  hear(3);
  const heard = hear(20);
  expect(steadyTones(heard, RATE)).toEqual([]);
  expect(loudest(heard, RATE)).toBeGreaterThan(SILENT);
});

test('by the river, a fire and a wolf, in a strong wind and rain, no steady tone lies under the night either', async () => {
  const { sound, hear } = await game();
  sound.ambience('night');
  for (const id of [...BED_IDS, 'fire'] as const) sound.bed(id, 1);
  sound.crackle(1);
  sound.weather(0, 1, false, night(0), 1.2);
  hear(3);
  expect(steadyTones(hear(8), RATE)).toEqual([]);
});

test('by the river in rain and a strong wind nothing made of noise goes on: between two calls it is silent', async () => {
  const { sound, hear } = await game();
  sound.ambience('day');
  sound.bed('stream', 1);
  sound.weather(1, 1, false, { ...night(0, 12 * 60), grove: { distance: 1, pan: 0 } }, 1.2);
  hear(3);
  const heard = hear(6);
  const span = RATE / 5;
  const looks = Array.from({ length: Math.floor(heard.length / span) }, (_, i) => loudest(heard.subarray(i * span, (i + 1) * span), RATE)).sort((a, b) => a - b);
  // most looks: a bird may sing in the others
  expect(looks[looks.length >> 1]!).toBeLessThan(SILENT);
});

test("a room at rest is silent, whatever lies outside its door: the crickets, the stream, a fire, a wolf's breath, a light wind", async () => {
  const { sound, hear } = await game();
  const outside = (sheltered: boolean) => {
    for (const id of [...BED_IDS, 'fire'] as const) sound.bed(id, 1);
    sound.crackle(1);
    sound.weather(0, 1, sheltered, night(0), 0.9);
  };
  sound.ambience('night');
  // the game says what is heard several times a second; the file is asked for after a while beside a fire
  for (let s = 0; s < 10; s += 1) { outside(false); hear(1); }
  await fileComes();
  const fireOutside = () => sound.crackle(1);
  fireOutside();
  hear(2, fireOutside);
  expect(loudest(hear(3, fireOutside), RATE)).toBeGreaterThan(-40);
  outside(true);
  hear(4);
  const room = hear(12);
  console.info(`a room at rest: ${loudest(room, RATE).toFixed(1)} dB at its loudest`);
  expect(loudest(room, RATE)).toBeLessThan(SILENT);
});

test("what burns in the room is heard in it, and what happens outside comes in quieter: the owl", async () => {
  const { sound, hear } = await game();
  const listen = (sheltered: boolean) => {
    let top = -Infinity;
    // an owl calls every 20 to 45 s
    for (let i = 0; i < 320; i += 1) { tick += 250; sound.weather(0, 0, sheltered, night(tick), 0); top = Math.max(top, loudest(hear(0.25), RATE)); }
    return top;
  };
  // an owl keeps its tree for a spell and sings in some of them only: from a minute of the clock it is heard in, right through both halves
  const calls = (from: number) => {
    const owls = new Singers(OWLS, () => 0.5);
    return Array.from({ length: 640 }, (_, i) => owls.look({ trees: TREES, at: [5, 5], seed: 7, tick: from + i * 250, row: DISTANCES.owl, ...OWL_CALLS, seconds: 0.25 }).length);
  };
  const heardAt = Array.from({ length: 60 }, (_, i) => i * 60_000).find((from) => {
    const told = calls(from);
    return spellAt(7, 0, from, OWLS.spell) === spellAt(7, 0, from + 160_000, OWLS.spell) && told.some((n) => n > 0);
  });
  expect(heardAt).toBeDefined();
  let tick = heardAt!;
  const open = listen(false);
  const inside = listen(true);
  console.info(`the owl: ${open.toFixed(1)} dB outside, ${inside.toFixed(1)} dB in a room`);
  expect(inside).toBeGreaterThan(SILENT);
  expect(inside).toBeLessThan(open - 4);
  for (let s = 0; s < 10; s += 1) { sound.hearth(0.9); hear(1); }
  await fileComes();
  // as the room plays it (room-sound.ts): the roar under it is low, its cracks are what is heard
  const cracks = new FireCracks(124);
  let now = 0;
  const fireInside = () => {
    sound.hearth(0.9);
    const event = cracks.step(now += 128_000 / RATE, HEARTH_AIR);
    if (event) sound.fireCrack('hearth', event);
  };
  fireInside();
  expect(loudest(hear(15, fireInside), RATE)).toBeGreaterThan(-55);
});

test('the renderer agrees with what Web Audio promises: a sine at half gain, a filter and a ramp', () => {
  const c = new Offline(RATE);
  const o = c.createOscillator();
  o.frequency.value = 1_000;
  const g = c.createGain();
  g.gain.setValueAtTime(0, 0);
  g.gain.linearRampToValueAtTime(0.5, 0.5);
  o.connect(g).connect(c.destination);
  o.start();
  c.render(0.6, () => undefined);
  const rms = (x: Float32Array) => decibels(x.reduce((s, v) => s + v * v, 0) / x.length);
  expect(rms(c.render(0.5, () => undefined))).toBeCloseTo(-9.03, 1);
  const low = c.createBiquadFilter();
  low.frequency.value = 250;
  g.disconnect();
  g.connect(low).connect(c.destination);
  c.render(0.2, () => undefined);
  // two octaves over the corner, 12 dB an octave
  expect(rms(c.render(0.5, () => undefined))).toBeLessThan(-9 - 22);
});
