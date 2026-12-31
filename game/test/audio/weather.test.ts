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

  disconnect(): void { this.outputs.length = 0; }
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
  expect(windBedOf(0.7, false).gain).toBe(0);
  expect(windBedOf(0.5, true).gain).toBe(0);
  // above it the bed rises from nothing, with no step
  expect(windBedOf(0.701, false).gain).toBeCloseTo(0, 2);
  expect(windBedOf(1, false).gain).toBeCloseTo(0.32);
  // an ordinary day (air.ts: strength up to 0.9) is silent at the hardest gust; a windy one and a storm are heard
  expect(windBedOf(1, false, 0.9).gain).toBe(0);
  expect(windBedOf(1, true, 0.5).gain).toBe(0);
  expect(windBedOf(1, false, 1.05).gain).toBeCloseTo(0.16);
  expect(windBedOf(1, false, 1.2).gain).toBeCloseTo(0.32);
  expect(windBedOf(1, false, 2.5).gain).toBeCloseTo(0.32);
  const { sound, windOut } = await startAudio();
  sound.weather(0, 1, false, undefined, 0.9);
  expect(windOut.gain.targets.filter((t) => t.value !== 0)).toEqual([]);
  sound.weather(0, 1, false, undefined, 2.5);
  expect(windOut.gain.targets.at(-1)!.value).toBeCloseTo(0.32);
});

test('a house takes the wind down and dulls it at once, though the gust stands still, and gives it back outside', async () => {
  const { sound, windOut, windBand } = await startAudio();
  sound.weather(0, 1, false);
  const open = { gain: windOut.gain.targets.at(-1)!.value, band: windBand.frequency.targets.at(-1)!.value };
  sound.weather(0, 1, true);
  const inside = { gain: windOut.gain.targets.at(-1)!.value, band: windBand.frequency.targets.at(-1)!.value };
  expect(inside.gain).toBeGreaterThan(0);
  expect(inside.gain).toBeLessThan(open.gain * 0.6);
  expect(inside.band).toBeLessThan(open.band / 1.5);
  sound.weather(0, 1, false);
  expect(windOut.gain.targets.at(-1)!.value).toBe(open.gain);
  expect(windBand.frequency.targets.at(-1)!.value).toBe(open.band);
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
  expect(thunder.gain.targets.at(-1)!.value).toBeLessThan(0.7);
  expect(walls.frequency.targets.at(-1)!.value).toBe(INDOOR_CUTOFF);
  // a near strike comes in louder and brighter, and still through a wall
  nature.updateThunder({ atMs: 0, soundAtMs: 0, seed: 1, distanceMetres: 60, leadMs: 0, pan: 0 }, true);
  expect(thunder.gain.targets.at(-1)!.value).toBeGreaterThan(0.8);
  expect(thunder.gain.targets.at(-1)!.value).toBeLessThan(1);
  expect(walls.frequency.targets.at(-1)!.value).toBeGreaterThan(2 * INDOOR_CUTOFF);
  nature.updateThunder(undefined, false);
  expect(thunder.gain.targets.at(-1)!.value).toBe(1);
  expect(walls.frequency.targets.at(-1)!.value).toBe(context.sampleRate / 2);
});

test('the wind stays on the muted bus through weather, shelter and time-of-day changes', async () => {
  const { sound, context, wind, windOut } = await startAudio(0.4, 0.6);
  const sourceCount = context.sources.length;
  const ambience = windOut.outputs[0] as FakeGain;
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
  expect((calls.outputs[0] as FakeFilter).outputs).toEqual(windOut.outputs);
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

test('what lies steadily outside is shut out of a house: the crickets, the stream, a prowl and a fire; what happens there comes in dull', async () => {
  const { sound, context, windOut } = await startAudio();
  const bus = windOut.outputs[0] as FakeGain;
  // what the place's own beds play into
  const beds = context.panners.slice(0, 2);
  sound.ambience('night');
  const night = context.gains.find((g) => g.gain.linearRampToValueAtTime.mock.calls.some(([v]) => v === 1))!;
  await fireComes(context, () => sound.crackle(0.8));
  sound.crackle(0.8);
  sound.hiss(0.3);
  const fires = context.panners.slice(2);
  expect(fires).toHaveLength(2);
  const steady = beds[0]!.outputs[0] as FakeGain;
  for (const voice of [...beds, night, ...fires]) expect(voice.outputs).toEqual([steady]);
  expect(steady.outputs).toEqual([bus]);
  const calls = context.gains.find((g) => g.outputs[0] instanceof FakeFilter && g.outputs[0].outputs[0] === bus)!;
  const tone = calls.outputs[0] as FakeFilter;
  // outside the walls are not there
  expect(steady.gain.value).toBe(1);
  expect(calls.gain.value).toBe(1);
  expect(tone.frequency.value).toBe(context.sampleRate / 2);

  sound.weather(0, 0, true);
  expect(steady.gain.targets.at(-1)!.value).toBe(0);
  expect(calls.gain.targets.at(-1)!.value).toBe(INDOOR_SHARE);
  expect(tone.frequency.targets.at(-1)!.value).toBe(INDOOR_CUTOFF);
  // asked again and again while she is in, nothing is set anew
  sound.weather(0, 0, true);
  sound.rain(0.4, true);
  expect(steady.gain.targets).toHaveLength(1);
  sound.weather(0, 0, false);
  expect(steady.gain.targets.at(-1)!.value).toBe(1);
  expect(calls.gain.targets.at(-1)!.value).toBe(1);
  expect(tone.frequency.targets.at(-1)!.value).toBe(context.sampleRate / 2);
});

test('of the camp fire and a burning one near it the louder is heard, as one voice', async () => {
  const { sound, context } = await startAudio();
  await fireComes(context, () => sound.bed('fire', 0.4, -0.5));
  const before = context.sources.length;
  sound.bed('fire', 0.4, -0.5);
  sound.crackle(0.9, 0.3);
  expect(context.sources.length).toBeGreaterThan(before);
  expect((context.panners.at(-1) as unknown as { pan: FakeParam }).pan.targets.at(-1)!.value).toBeCloseTo(0.3);
  sound.crackle(0);
  expect((context.panners.at(-1) as unknown as { pan: FakeParam }).pan.targets.at(-1)!.value).toBeCloseTo(-0.5);
  const last = context.sources.at(-1)!;
  sound.bed('fire', 0);
  expect(last.stop).toHaveBeenCalledWith(context.currentTime);
});

test('muting or setting volume to zero cancels the fire’s scheduled grains', async () => {
  const { sound, context } = await startAudio();
  await fireComes(context, () => sound.crackle(0.8));
  sound.crackle(0.8);
  const grains = context.sources.filter((source) => !source.loop);
  expect(grains.length).toBeGreaterThan(0);
  sound.setMuted(true);
  for (const grain of grains) expect(grain.stop).toHaveBeenCalledWith(context.currentTime);
  sound.setMuted(false);
  const last = context.sources.at(-1)!;
  expect(last).not.toBe(grains.at(-1));
  sound.setVolume(0);
  expect(last.stop).toHaveBeenCalledWith(context.currentTime);
});

test('of two fires about as near the one heard stays, however its flame flickers, until the other is clearly louder', async () => {
  const { sound, context } = await startAudio();
  await fireComes(context, () => sound.crackle(0.9, 0.6));
  sound.crackle(0.9, 0.6);
  const side = () => (context.panners.at(-1) as unknown as { pan: FakeParam }).pan.targets.at(-1)!.value;
  for (const level of [1, 0.8, 0.95, 0.78]) {
    sound.bed('fire', 1, -0.6);
    sound.crackle(level, 0.6);
    expect(side()).toBeCloseTo(0.6);
  }
  sound.crackle(0.5, 0.6);
  expect(side()).toBeCloseTo(-0.6);
});

test("the room's own fire comes through no wall: an open hearth is bright, one behind iron has no highs", async () => {
  const { sound, context, windOut } = await startAudio();
  const bus = windOut.outputs[0] as FakeGain;
  sound.weather(0, 0, true);
  await fireComes(context, () => sound.hearth(0.6, 0.2));
  sound.hearth(0.6, 0.2);
  expect(context.panners.at(-1)!.outputs).toEqual([bus]);
  const spatialGain = () => context.gains.filter((gain) => gain.outputs[0] instanceof FakeFilter).at(-1)!;
  const open = spatialGain();
  // without the recording's rumble, by two filters in a row; the fire outside keeps it
  const [first, second] = [open.outputs[0] as FakeFilter, open.outputs[0]!.outputs[0] as FakeFilter];
  expect([first, second].map((f) => [(f as unknown as { type: string }).type, f.frequency.value])).toEqual([['highpass', ROOM_RUMBLE], ['highpass', ROOM_RUMBLE]]);
  const bright = second.outputs[0] as FakeFilter;
  expect(bright.outputs).toEqual([context.panners.at(-1)]);
  expect(bright.frequency.value).toBe(context.sampleRate / 2);
  const roomVoices = context.sources.length;
  sound.crackle(0.5);
  expect(context.sources).toHaveLength(roomVoices);
  expect(spatialGain()).toBe(open);
  expect(sound.state().hearth).toBe(0.6);
  sound.hearth(0);
  sound.hearth(0.6, 0.2, 700);
  const tone = spatialGain().outputs[0]!.outputs[0]!.outputs[0] as FakeFilter;
  expect(tone).toBeInstanceOf(FakeFilter);
  expect(tone.frequency.value).toBe(700);
  expect(tone.outputs).toEqual([context.panners.at(-1)]);
});

test('steps on boards are silent until their recording has come, then one voice a contact, and a softer one is quieter', async () => {
  const { sound, context } = await startAudio();
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
  Object.assign(context, { decodeAudioData: () => Promise.resolve({ duration: 4 }) });
  const player = { id: 'player', race: 'core/human' };
  const level = () => (context.sources.at(-1)!.outputs[0] as FakeGain).gain.value;
  const before = context.sources.length;
  sound.boards([{ contact: 4, level: 1 }], player);
  expect(context.sources).toHaveLength(before);
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
  sound.boards([{ contact: 5, level: 1 }], player);
  expect(context.sources).toHaveLength(before + 1);
  const loud = level();
  expect(loud).toBeGreaterThan(0);
  sound.boards([{ contact: 5, level: 0.5 }], player);
  expect(level()).toBeCloseTo(loud / 2);
  sound.boards([], player);
  sound.setMuted(true);
  sound.boards([{ contact: 6, level: 1 }], player);
  expect(context.sources).toHaveLength(before + 2);
  sound.setMuted(false);
});
