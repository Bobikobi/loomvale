/**
 * The watch over every sound of the game (the owner, 26.12): each one is rendered by the game's own code and asked by `ear.ts` whether it hums, goes on as still noise or is harsh.
 * A sound that fails is refused, or stands in `OWED` with its reason until it is mended. That list only gets shorter.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { SteadySound } from '../../src/audio/steady-on';
import { listen, verdict, type Heard } from './ear';
import { Offline } from './offline';

const RATE = 44_100;
/** The buses a sound passes before the speaker: effects 0.8 or ambience 0.5, and the master 0.8. */
const [EFFECT, AMBIENT] = [0.8 * 0.8, 0.5 * 0.8];

/** Sounds that fail today, each with its reason. Take a name off when its sound is mended; never add one. */
const OWED: Readonly<Record<string, string>> = {
  'fire of the place': '58% of it in 2-5 kHz, where 26 recordings of a real fire have 0 to 34%: it goes when the recorded fire the owner picked on 26.12 comes',
};

let owed = 0;
const tick = (ms: number) => { owed += ms; const whole = Math.floor(owed); if (whole > 0) { vi.advanceTimersByTime(whole); owed -= whole; } };

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  let x = 7;
  vi.spyOn(Math, 'random').mockImplementation(() => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.doUnmock('../../src/audio/steady-on');
});

type Build = (context: AudioContext, out: AudioNode) => void;
type Sound = { name: string; seconds: number; gain: number; build: Build; skip?: number; steady?: SteadySound };

function render({ seconds, gain, build, skip = 0 }: Sound): Float32Array {
  const context = new Offline(RATE);
  const audio = context as unknown as AudioContext;
  const out = audio.createGain();
  out.gain.value = gain;
  out.connect(audio.destination);
  build(audio, out);
  if (skip) context.render(skip, tick);
  return context.render(seconds, tick);
}

const buffer = (samples: readonly Float32Array[]): Build => (context, out) => {
  const data = context.createBuffer(samples.length, samples[0]!.length, RATE);
  samples.forEach((s, i) => data.getChannelData(i).set(s));
  const source = context.createBufferSource();
  source.buffer = data;
  source.connect(out);
  source.start();
};

/** Every sound the game's code can make; the steady ones carry the switch they stand behind. */
async function sounds(): Promise<Sound[]> {
  const { SFX_IDS, playSfx, SignCreak } = await import('../../src/audio/sfx');
  const { NATURE_PEAK, THUNDER_SHAPES, renderNatureVoice, renderThunderVoice } = await import('../../src/audio/nature-voices');
  const { STEP_VOICES, STEP_BODIES, renderStep, stepSeconds } = await import('../../src/audio/steps');
  const { BedPlayer } = await import('../../src/audio/beds');
  const { AmbiencePlayer } = await import('../../src/audio/ambience');
  const { Crackle, hissBuffers } = await import('../../src/audio/crackle');
  const { MusicPlayer } = await import('../../src/audio/player');
  const { jingles } = await import('../../src/audio/songs');
  type StepVoice = Parameters<typeof renderStep>[2];
  const bed = (set: (beds: InstanceType<typeof BedPlayer>) => void): Build => (context, out) => set(new BedPlayer(context, out));
  const steady = (name: string, id: SteadySound, build: Build): Sound => ({ name, steady: id, seconds: 6, skip: 2, gain: AMBIENT, build });
  return [
    ...SFX_IDS.map((id): Sound => ({ name: `effect ${id}`, seconds: 4, gain: EFFECT, build: (context, out) => void playSfx(context, out, id, 0.05) })),
    ...(Object.keys(jingles) as (keyof typeof jingles)[]).map((id): Sound => ({ name: `jingle ${id}`, seconds: 4, gain: EFFECT, build: (context, out) => void new MusicPlayer(context, out, out).jingle(jingles[id]) })),
    ...(Object.keys(STEP_VOICES) as StepVoice[]).flatMap((voice) => Object.keys(STEP_BODIES).map((race): Sound => {
      const samples = new Float32Array(Math.ceil(stepSeconds(voice, race) * RATE));
      renderStep(samples, RATE, voice, 11, false, race);
      return { name: `step ${voice} ${race.slice(5)}`, seconds: 0.3, gain: EFFECT, build: buffer([samples]) };
    })),
    ...(Object.keys(NATURE_PEAK) as (keyof typeof NATURE_PEAK)[]).map((voice): Sound => (voice === 'leaves' || voice === 'insects'
      ? steady(`nature ${voice}`, voice, buffer([renderNatureVoice(voice, RATE)])) : { name: `nature ${voice}`, seconds: 3, gain: AMBIENT, build: buffer([renderNatureVoice(voice, RATE)]) })),
    ...(Object.keys(THUNDER_SHAPES) as (keyof typeof THUNDER_SHAPES)[]).map((kind): Sound => ({
      name: `thunder ${kind}`, seconds: 10, gain: AMBIENT, build: buffer(renderThunderVoice(kind, { atMs: 0, soundAtMs: 0, seed: 5, distanceMetres: kind === 'distant-grumble' ? 3_000 : 600, pan: 0 }, RATE)),
    })),
    { name: 'night crickets', seconds: 20, skip: 2, gain: AMBIENT, build: (context, out) => new AmbiencePlayer(context, out).play('night') },
    { name: 'sign creak', seconds: 1, gain: AMBIENT, build: (context, out) => new SignCreak(context, out).play(1, 0, 0) },
    { name: 'fire crackle', seconds: 8, skip: 2, gain: AMBIENT, build: (context, out) => new Crackle(context, out).set(1) },
    { name: 'fire of the place', seconds: 8, skip: 2, gain: AMBIENT, build: bed((b) => b.set('fire', 1)) },
    { name: 'wolf near: twigs and pads', seconds: 12, skip: 2, gain: AMBIENT, build: bed((b) => b.set('prowl', 1)) },
    steady('river', 'river', bed((b) => b.set('stream', 1))),
    steady('rain', 'rain', bed((b) => b.setWeather(1, 0, false))),
    steady('strong wind', 'wind', bed((b) => b.setWeather(0, 1, false, 1.2))),
    steady('rain on a fire', 'rainOnFire', (context, out) => new Crackle(context, out, hissBuffers, 0.5).set(1)),
    steady('hush under a fire', 'fireHush', bed((b) => b.set('fire', 1))),
    steady('breath of a wolf', 'wolfBreath', bed((b) => b.set('prowl', 1))),
  ];
}

const line = (name: string, h: Heard) => {
  const { mark, why } = verdict(h);
  return `${mark.padEnd(5)} | ${name.padEnd(26)} | ${h.seconds.toFixed(2).padStart(5)} s | ${h.loud.toFixed(0).padStart(4)} dB | noise ${h.noise.toFixed(2)} | 2-5k ${(h.harsh * 100).toFixed(0).padStart(3)}% | <200 ${(h.low * 100).toFixed(0).padStart(3)}% | steady ${h.steady.toFixed(2).padStart(5)} s | life ${h.life.toFixed(1)} | end ${h.end.toFixed(0)} dB | ${why}`;
};

test('no sound of the game hums, goes on as still noise or is harsh, but the ones owed by name', { timeout: 120_000 }, async () => {
  const { steadyOn } = await import('../../src/audio/steady-on');
  const rows: string[] = [];
  const failing: string[] = [];
  const names: string[] = [];
  for (const sound of await sounds()) {
    names.push(sound.name);
    if (sound.steady && !steadyOn(sound.steady)) { rows.push(`OFF   | ${sound.name}`); continue; }
    const h = listen(render(sound), RATE);
    rows.push(line(sound.name, h));
    expect(h.loud, `${sound.name} is heard`).toBeGreaterThan(-90);
    if (verdict(h).mark !== 'GOOD') failing.push(sound.name);
  }
  console.info(rows.join('\n'));
  expect(failing.filter((name) => !(name in OWED)), 'a new sound fails the ear: mend it, or bring a recording').toEqual([]);
  expect(Object.keys(OWED).filter((name) => !failing.includes(name)), 'mended: take it off OWED').toEqual([]);
  expect(Object.keys(OWED).filter((name) => !names.includes(name))).toEqual([]);
});

test('it fails on what the owner heard: the river, the rain, the wind, the hum of the night and the hum of the ruins', { timeout: 120_000 }, async () => {
  vi.doMock('../../src/audio/steady-on', () => ({ steadyOn: () => true }));
  const { wavePeriodic, noiseBuffer } = await import('../../src/audio/synth');
  const tones = (context: AudioContext, out: AudioNode, hz: readonly number[], gain: number) => {
    const level = context.createGain();
    level.gain.value = gain;
    level.connect(out);
    for (const f of hz) { const o = context.createOscillator(); o.setPeriodicWave(wavePeriodic(context)); o.frequency.value = f; o.connect(level); o.start(); }
  };
  const old: Sound[] = [
    { name: 'hum of the night, to 26.12', seconds: 6, gain: AMBIENT, build: (context, out) => tones(context, out, [55, 55.4], 0.25) },
    { name: 'hum of the ruins, to 26.12', seconds: 6, gain: AMBIENT, build: (context, out) => {
      tones(context, out, [41, 43.5], 0.3);
      const band = context.createBiquadFilter();
      band.type = 'bandpass'; band.frequency.value = 300;
      const source = context.createBufferSource();
      source.buffer = noiseBuffer(context); source.loop = true; source.connect(band).connect(out); source.start();
    } },
  ];
  const rows: string[] = [];
  const passed: string[] = [];
  for (const sound of [...(await sounds()).filter((s) => s.steady), ...old]) {
    const h = listen(render(sound), RATE);
    rows.push(line(sound.name, h));
    if (verdict(h).mark === 'GOOD') passed.push(sound.name);
  }
  console.info(rows.join('\n'));
  // a wolf's breath swells and sinks, so it is not still: it is off as noise by the owner's word, not by these numbers
  expect(passed).toEqual(['breath of a wolf']);
});

/** The files of game/src that start a sound of their own; what each makes is in `sounds()` above, but the music's, which is off (music-on.ts). */
const MAKERS = ['ambience.ts', 'beds.ts', 'crackle.ts', 'nature-player.ts', 'pieces-player.ts', 'sfx.ts', 'steps.ts', 'synth.ts', 'voices.ts'];

test('every place bed is in the list above', async () => {
  const { BED_IDS } = await import('../../src/audio/beds');
  expect([...BED_IDS]).toEqual(['fire', 'stream', 'prowl']);
});

test('a sound made in a new file is not missed: it comes into the list above first', () => {
  const root = fileURLToPath(new URL('../../src/', import.meta.url));
  const makers = (readdirSync(root, { recursive: true }) as string[])
    .filter((file) => file.endsWith('.ts') && !file.startsWith('play3d') && /createOscillator|createBufferSource/.test(readFileSync(root + file, 'utf8')))
    .map((file) => file.replace(/^audio\//, '')).sort();
  expect(makers).toEqual(MAKERS);
});
