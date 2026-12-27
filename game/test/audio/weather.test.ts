import { afterEach, expect, test, vi } from 'vitest';

import { INDOOR_CUTOFF, INDOOR_SHARE, windBedOf } from '../../src/audio/beds';
import { FIRE_WAIT, ROOM_RUMBLE } from '../../src/audio/fire';
import { RAINS, RAIN_FEED_GLIDE } from '../../src/audio/rain';

// how each steady sound follows its cause, for the day a recording takes its place: here they all sound
vi.mock('../../src/audio/steady-on', () => ({ steadyOn: () => true }));

class FakeNode {
  readonly outputs: FakeNode[] = [];

  connect<T extends FakeNode>(node: T): T {
    this.outputs.push(node);
    return node;
  }
}

class FakeParam extends FakeNode {
  value = 0;
  readonly targets: { value: number; at: number; constant: number }[] = [];
  readonly setValueAtTime = vi.fn();
  readonly linearRampToValueAtTime = vi.fn();
  readonly exponentialRampToValueAtTime = vi.fn();
  readonly cancelScheduledValues = vi.fn();

  setTargetAtTime(value: number, at: number, constant: number): void {
    this.targets.push({ value, at, constant });
  }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
}

class FakeFilter extends FakeNode {
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
}

class FakeSource extends FakeNode {
  loop = false;
  readonly playbackRate = new FakeParam();
  readonly start = vi.fn();
  readonly stop = vi.fn();
}

class FakeContext {
  state = 'suspended';
  currentTime = 10;
  readonly sampleRate = 8_000;
  readonly destination = new FakeNode();
  readonly sources: FakeSource[] = [];
  readonly gains: FakeGain[] = [];
  readonly panners: FakeNode[] = [];

  async resume(): Promise<void> {
    this.state = 'running';
  }

  createGain(): FakeGain {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }

  createStereoPanner(): FakeNode {
    const panner = Object.assign(new FakeNode(), { pan: new FakeParam() });
    this.panners.push(panner);
    return panner;
  }

  createBiquadFilter(): FakeFilter {
    return new FakeFilter();
  }

  createBufferSource(): FakeSource {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }

  createBuffer(_channels: number, length: number): { getChannelData(): Float32Array } {
    const samples = new Float32Array(length);
    return { getChannelData: () => samples };
  }

  createOscillator(): FakeNode {
    return Object.assign(new FakeSource(), { frequency: new FakeParam(), setPeriodicWave: vi.fn() });
  }

  createPeriodicWave(): object {
    return {};
  }

  createDynamicsCompressor(): FakeNode {
    return Object.assign(new FakeNode(), { threshold: new FakeParam(), ratio: new FakeParam() });
  }

  createAnalyser(): FakeNode {
    return new FakeNode();
  }
}

async function startAudio(rainLevel = 0, windLevel = 0) {
  vi.useFakeTimers();
  vi.resetModules();
  const context = new FakeContext();
  vi.stubGlobal('AudioContext', function () { return context; });
  const { sound } = await import('../../src/audio');
  sound.weather(rainLevel, windLevel, false);
  expect(context.sources).toHaveLength(0);
  sound.unlock();
  await Promise.resolve();

  const wind = context.sources.at(-1)!;
  const windBand = wind.outputs[0] as FakeFilter;
  const windOut = windBand.outputs[0] as FakeGain;
  return { sound, context, wind, windBand, windOut };
}

/** The fire's recording comes: a fire was heard for its wait, and the file answers. */
async function fireComes(context: FakeContext, heard: () => void) {
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
  Object.assign(context, { decodeAudioData: () => Promise.resolve({ duration: 40 }) });
  for (let s = 0; s <= FIRE_WAIT; s += 1, context.currentTime += 1) heard();
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('the music glides to a share of its level and back, and is asked for nothing while the share stands', async () => {
  const made = vi.spyOn(FakeContext.prototype, 'createGain');
  const { sound } = await startAudio();
  const music = made.mock.results.map((r) => r.value as FakeGain).find((g) => g.gain.value === 0.45)!;
  sound.musicLevel(1);
  expect(music.gain.targets).toHaveLength(0);
  sound.musicLevel(0.3);
  sound.musicLevel(0.3);
  expect(music.gain.targets.map((g) => g.value)).toEqual([0.45 * 0.3]);
  sound.musicLevel(1);
  expect(music.gain.targets.at(-1)!.value).toBe(0.45);
});

test('the wind gain and band rise with the gust and fade to calm', async () => {
  const { sound, context, windOut, windBand } = await startAudio();
  expect(windOut.gain.value).toBe(0);
  // the top third of a gust: a third of the way from the floor to a whole one
  sound.weather(0, 0.8, false);
  const soft = windOut.gain.targets.at(-1)!;
  const low = windBand.frequency.targets.at(-1)!.value;
  expect(soft.value).toBeGreaterThan(0);
  context.currentTime += 0.25;
  sound.weather(0, 1, false);
  expect(windOut.gain.targets.at(-1)!.value).toBeCloseTo(soft.value * 3);
  expect(windBand.frequency.targets.at(-1)!.value).toBeGreaterThan(low);
  sound.weather(0, 0, false);
  expect(windOut.gain.targets.at(-1)).toMatchObject({ value: 0, constant: soft.constant });
  expect(windBand.frequency.targets.at(-1)!.value).toBeLessThan(low);
});

test('the wind bed is silent under a passing gust, and on a calm or ordinary day under any gust', async () => {
  // under the floor nothing at all
  expect(windBedOf(0.7).gain).toBe(0);
  expect(windBedOf(0.5).gain).toBe(0);
  // above it the bed rises from nothing, with no step
  expect(windBedOf(0.701).gain).toBeCloseTo(0, 2);
  expect(windBedOf(1).gain).toBeCloseTo(0.32);
  // an ordinary day (air.ts: strength up to 0.9) is silent at the hardest gust; a windy one and a storm are heard
  expect(windBedOf(1, 0.9).gain).toBe(0);
  expect(windBedOf(1, 0.5).gain).toBe(0);
  expect(windBedOf(1, 1.05).gain).toBeCloseTo(0.16);
  expect(windBedOf(1, 1.2).gain).toBeCloseTo(0.32);
  expect(windBedOf(1, 2.5).gain).toBeCloseTo(0.32);
  const { sound, windOut } = await startAudio();
  sound.weather(0, 1, false, undefined, 0.9);
  expect(windOut.gain.targets.filter((t) => t.value !== 0)).toEqual([]);
  sound.weather(0, 1, false, undefined, 2.5);
  expect(windOut.gain.targets.at(-1)!.value).toBeCloseTo(0.32);
});

test('thunder comes into a house through its walls: quieter and dull, and whole again outside', async () => {
  const { NaturePlayer } = await import('../../src/audio/nature-player');
  const context = new FakeContext();
  const out = new FakeNode();
  const gains: FakeGain[] = [];
  const make = context.createGain.bind(context);
  context.createGain = () => { const g = make(); gains.push(g); return g; };
  const nature = new NaturePlayer(context as unknown as AudioContext, out as unknown as AudioNode);
  const thunder = gains.find((g) => g.outputs[0] instanceof FakeFilter)!;
  const walls = thunder.outputs[0] as FakeFilter;
  expect(walls.outputs).toEqual([out]);
  expect(walls.frequency.value).toBe(context.sampleRate / 2);
  nature.updateThunder(undefined, false);
  nature.updateThunder(undefined, true);
  expect(thunder.gain.targets.at(-1)!.value).toBeLessThan(0.5);
  expect(walls.frequency.targets.at(-1)!.value).toBe(INDOOR_CUTOFF);
  nature.updateThunder(undefined, false);
  expect(thunder.gain.targets.at(-1)!.value).toBe(1);
  expect(walls.frequency.targets.at(-1)!.value).toBe(context.sampleRate / 2);
});

test('the wind stays on the muted bus through weather, shelter and time-of-day changes', async () => {
  const { sound, context, wind, windOut } = await startAudio(0.4, 0.6);
  const sourceCount = context.sources.length;
  const ambience = windOut.outputs[0]!.outputs[0] as FakeGain;
  expect(ambience.gain.value).toBe(0.5);
  const master = ambience.outputs[0] as FakeGain;
  expect(master.outputs[0]!.outputs).toContain(context.destination);

  sound.setMuted(true);
  expect(master.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, context.currentTime + 0.05);
  sound.ambience('day');
  sound.weather(0.4, 0.7, true);
  sound.weather(0, 0, false);
  sound.weather(0.9, 0.2, false);
  sound.setMuted(false);
  expect(master.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0.8, context.currentTime + 0.05);
  expect(context.sources).toHaveLength(sourceCount);
  expect(wind.loop).toBe(true);
  expect(wind.start).toHaveBeenCalledTimes(1);
  expect(wind.stop).not.toHaveBeenCalled();
});

test('the rain is the recording for its strength, follows the drops, and is heard in a house through the walls', async () => {
  const { sound, context, windOut } = await startAudio();
  const files: string[] = [];
  vi.stubGlobal('fetch', (file: string) => { files.push(file); return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); });
  Object.assign(context, { decodeAudioData: () => Promise.resolve({ duration: 40.5 }) });
  sound.weather(0.5, 0, false);
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  expect(files).toEqual([RAINS[1].file]);
  sound.weather(0.5, 0, false);
  const voice = context.gains.at(-1)!;
  expect(context.sources.at(-1)!.loop).toBe(true);
  // first the way that gives way under a growl (threat.ts), then the one under a near blow (thunder.ts), then the walls
  const calls = ((voice.outputs[0] as FakeGain).outputs[0] as FakeGain).outputs[0] as FakeGain;
  expect((calls.outputs[0] as FakeFilter).outputs).toEqual(windOut.outputs[0]!.outputs);
  // the drops ease off: the day's level, asked every 250 ms, does not pull the sound back up
  context.currentTime += 5;
  sound.rain(0.4, false);
  const fed = voice.gain.targets.length;
  expect(voice.gain.targets.at(-1)!.constant).toBe(RAIN_FEED_GLIDE);
  context.currentTime += 0.25;
  sound.weather(0.5, 0, false);
  expect(voice.gain.targets).toHaveLength(fed);
  sound.rainOff(0.5);
  sound.weather(0.5, 0, true);
  expect(voice.gain.targets.length).toBeGreaterThan(fed);
  expect(calls.gain.targets.at(-1)!.value).toBe(INDOOR_SHARE);
  // muted, none plays; heard again, it is there at once
  sound.setMuted(true);
  sound.weather(0.5, 0, false);
  expect(voice.gain.targets.at(-1)!.value).toBe(0);
  sound.setMuted(false);
  sound.weather(0.5, 0, false);
  const again = context.gains.at(-1)!;
  expect(again.gain.targets.at(-1)!.value).toBeGreaterThan(0);
  // the world closes with the drops still falling
  sound.rain(0.5, false);
  sound.rainOff(0);
  sound.weather(0, 0, false);
  expect(again.gain.targets.at(-1)!.value).toBe(0);
});

test('a house shuts out what sounds outside, beds, calls and effects alike, and the street what sounds in a house: the weather alone comes through', async () => {
  const { sound, context, windOut } = await startAudio();
  const steady = windOut.outputs[0] as FakeGain;
  const bus = steady.outputs[0] as FakeGain;
  // what the place's own beds play into
  const beds = context.panners.slice(0, 2);
  sound.ambience('night');
  const night = context.gains.find((g) => g.gain.linearRampToValueAtTime.mock.calls.some(([v]) => v === 1))!;
  await fireComes(context, () => sound.crackle(0.8));
  sound.crackle(0.8);
  sound.hiss(0.3);
  const fires = context.panners.slice(2);
  expect(fires).toHaveLength(2);
  for (const voice of [...beds, night, ...fires]) expect(voice.outputs).toEqual([steady]);
  const weather = context.gains.find((g) => g.outputs[0] instanceof FakeFilter && g.outputs[0].outputs[0] === bus)!;
  const tone = weather.outputs[0] as FakeFilter;
  sound.weather(0, 0, true);
  // every gate that moved with the door, by where it is let to
  const moved = context.gains.filter((g) => g !== weather && g.gain.targets.length === 1 && [0, 1].includes(g.gain.targets[0]!.value) && g.gain.targets[0]!.constant < 0.2);
  const shut = moved.filter((g) => g.gain.value === 1 && g.gain.targets[0]!.value === 0);
  const open = moved.filter((g) => g.gain.value === 0 && g.gain.targets[0]!.value === 1);
  expect(shut).toContain(steady);
  // the beds and the effects outside; the fire and the cat inside
  expect(shut).toHaveLength(2);
  expect(open).toHaveLength(2);
  expect(weather.gain.targets.at(-1)!.value).toBe(INDOOR_SHARE);
  expect(tone.frequency.targets.at(-1)!.value).toBe(INDOOR_CUTOFF);
  // asked again and again while she is in, nothing is set anew
  sound.weather(0, 0, true);
  sound.rain(0.4, true);
  expect(steady.gain.targets).toHaveLength(1);
  sound.weather(0, 0, false);
  for (const g of shut) expect(g.gain.targets.at(-1)!.value).toBe(1);
  for (const g of open) expect(g.gain.targets.at(-1)!.value).toBe(0);
  expect(weather.gain.targets.at(-1)!.value).toBe(1);
  expect(tone.frequency.targets.at(-1)!.value).toBe(context.sampleRate / 2);
});
