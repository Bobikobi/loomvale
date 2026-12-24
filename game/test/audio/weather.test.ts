import { afterEach, expect, test, vi } from 'vitest';

import { INDOOR_CUTOFF } from '../../src/audio/beds';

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
  readonly start = vi.fn();
  readonly stop = vi.fn();
}

class FakeContext {
  state = 'suspended';
  currentTime = 10;
  readonly sampleRate = 8_000;
  readonly destination = new FakeNode();
  readonly sources: FakeSource[] = [];

  async resume(): Promise<void> {
    this.state = 'running';
  }

  createGain(): FakeGain {
    return new FakeGain();
  }

  createStereoPanner(): FakeNode {
    return Object.assign(new FakeNode(), { pan: new FakeParam() });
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

  const [rain, wind] = context.sources.slice(-2) as [FakeSource, FakeSource];
  const rainCutoff = rain.outputs[0]!.outputs[0] as FakeFilter;
  const drip = rain.outputs[1]!.outputs[0] as FakeGain;
  const windBand = wind.outputs[0] as FakeFilter;
  const rainOut = rainCutoff.outputs[0] as FakeGain;
  const windOut = windBand.outputs[0] as FakeGain;
  return { sound, context, rain, wind, rainCutoff, drip, windBand, rainOut, windOut };
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('rain follows the visible rain level and gets quieter and duller inside', async () => {
  const { sound, context, rainOut, rainCutoff } = await startAudio(0.5);
  const outside = rainOut.gain.targets.at(-1)!;
  expect(rainOut.gain.value).toBe(0);
  expect(outside.value).toBeGreaterThan(0);
  expect(outside.at).toBe(context.currentTime);
  expect(outside.constant * 3).toBeGreaterThanOrEqual(1);
  // outside, the filter stands where it was made: a change of the level alone asks it for nothing
  const bright = rainCutoff.frequency.value;

  context.currentTime += 0.25;
  sound.weather(1, 0, false);
  expect(rainCutoff.frequency.targets).toHaveLength(0);
  expect(rainOut.gain.targets.at(-1)!.value).toBeCloseTo(outside.value * 2);
  sound.weather(1, 0, true);
  expect(rainOut.gain.targets.at(-1)!.value).toBeLessThan(outside.value * 2 * 0.6);
  expect(rainCutoff.frequency.targets.at(-1)!.value).toBeLessThan(bright);
  sound.weather(1, 0, false);
  expect(rainCutoff.frequency.targets.at(-1)!.value).toBe(bright);
  sound.weather(0, 0, false);
  expect(rainOut.gain.targets.at(-1)).toMatchObject({ value: 0, constant: outside.constant });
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
  const { sound, context, windOut, windBand, rainOut } = await startAudio();
  expect(windOut.gain.value).toBe(0);
  expect(rainOut.gain.value).toBe(0);
  sound.weather(0, 0.3, false);
  const soft = windOut.gain.targets.at(-1)!;
  const low = windBand.frequency.targets.at(-1)!.value;
  expect(soft.value).toBeGreaterThan(0);
  context.currentTime += 0.25;
  sound.weather(0, 0.9, false);
  expect(windOut.gain.targets.at(-1)!.value).toBeCloseTo(soft.value * 3);
  expect(windBand.frequency.targets.at(-1)!.value).toBeGreaterThan(low);
  sound.weather(0, 0, false);
  expect(windOut.gain.targets.at(-1)).toMatchObject({ value: 0, constant: soft.constant });
  expect(windBand.frequency.targets.at(-1)!.value).toBeLessThan(low);
  expect(rainOut.gain.targets).toEqual([]);
});

test('a house takes the wind down and dulls it at once, though the gust stands still, and gives it back outside', async () => {
  const { sound, windOut, windBand } = await startAudio();
  sound.weather(0, 0.8, false);
  const open = { gain: windOut.gain.targets.at(-1)!.value, band: windBand.frequency.targets.at(-1)!.value };
  sound.weather(0, 0.8, true);
  const inside = { gain: windOut.gain.targets.at(-1)!.value, band: windBand.frequency.targets.at(-1)!.value };
  expect(inside.gain).toBeGreaterThan(0);
  expect(inside.gain).toBeLessThan(open.gain * 0.6);
  expect(inside.band).toBeLessThan(open.band / 1.5);
  sound.weather(0, 0.8, false);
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
  expect(thunder.gain.targets.at(-1)!.value).toBeLessThan(0.5);
  expect(walls.frequency.targets.at(-1)!.value).toBe(INDOOR_CUTOFF);
  nature.updateThunder(undefined, false);
  expect(thunder.gain.targets.at(-1)!.value).toBe(1);
  expect(walls.frequency.targets.at(-1)!.value).toBe(context.sampleRate / 2);
});

test('both loops stay on the muted bus through weather, shelter and time-of-day changes', async () => {
  const { sound, context, rain, wind, rainOut, windOut } = await startAudio(0.4, 0.6);
  const sourceCount = context.sources.length;
  const ambience = rainOut.outputs[0] as FakeGain;
  expect(windOut.outputs).toEqual([ambience]);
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
  for (const source of [rain, wind]) {
    expect(source.loop).toBe(true);
    expect(source.start).toHaveBeenCalledTimes(1);
    expect(source.stop).not.toHaveBeenCalled();
  }
});

test('drips use the running rain loop at spaced gaps and stop when dry', async () => {
  const { sound, context, drip, rainCutoff } = await startAudio();
  expect(drip.outputs).toEqual([rainCutoff]);
  vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.99);
  sound.weather(1, 0, false);
  context.currentTime = 10.5;
  sound.weather(1, 0, false);
  expect(drip.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
  context.currentTime = 10.75;
  sound.weather(1, 0, false);
  expect(drip.gain.linearRampToValueAtTime).toHaveBeenCalledTimes(1);
  context.currentTime = 11.5;
  sound.weather(1, 0, false);
  expect(drip.gain.linearRampToValueAtTime).toHaveBeenCalledTimes(1);
  context.currentTime = 13;
  sound.weather(1, 0, false);
  expect(drip.gain.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
  context.currentTime = 16;
  sound.weather(0, 0, false);
  expect(drip.gain.linearRampToValueAtTime).toHaveBeenCalledTimes(2);
});

test('a rain level fed every frame sets the gain at once and the 250 ms weather call does not pull it back', async () => {
  const { sound, context, rainOut } = await startAudio();
  const before = rainOut.gain.targets.length;
  // the drops ease in: the bed's gain follows each frame's level, with about a frame's glide
  for (const level of [0.01, 0.2, 0.5, 0.9]) {
    context.currentTime += 0.016;
    sound.rain(level, false);
    const last = rainOut.gain.targets.at(-1)!;
    expect(last.value).toBeCloseTo(level * 0.34);
    expect(last.constant).toBeLessThanOrEqual(0.05);
  }
  const fed = rainOut.gain.targets.length;
  expect(fed).toBe(before + 4);
  // the day's level, asked every 250 ms, is the target and not the live level: while the feed is live it leaves the gain alone
  context.currentTime += 0.25;
  sound.weather(1, 0, false);
  expect(rainOut.gain.targets).toHaveLength(fed);
  // and the feed stopping ends it: the weather call drives the rain again
  context.currentTime += 1;
  sound.weather(0, 0, false);
  expect(rainOut.gain.targets.at(-1)).toMatchObject({ value: 0 });
  // the stop of the drops is heard within a frame
  context.currentTime += 0.016;
  sound.rain(0.3, false);
  context.currentTime += 0.016;
  sound.rain(0, false);
  expect(rainOut.gain.targets.at(-1)).toMatchObject({ value: 0 });
});

test('a feed that ends (rainOff) hands the bed back to the day\'s level at the next weather call', async () => {
  const { sound, context, rainOut } = await startAudio();
  context.currentTime += 0.016;
  sound.rain(0.8, false);
  const fed = rainOut.gain.targets.length;
  sound.rainOff(0);
  context.currentTime += 0.016;
  sound.weather(0, 0, false);
  expect(rainOut.gain.targets.length).toBe(fed + 1);
  expect(rainOut.gain.targets.at(-1)).toMatchObject({ value: 0 });
});

test('a bed built after the feed ended starts at the day\'s level, not the last level the drops had', async () => {
  vi.useFakeTimers();
  vi.resetModules();
  const context = new FakeContext();
  vi.stubGlobal('AudioContext', function () { return context; });
  const { sound } = await import('../../src/audio');
  sound.rain(0.9, false);
  sound.rainOff(0.2);
  sound.unlock();
  await Promise.resolve();
  const [rain] = context.sources.slice(-2) as [FakeSource, FakeSource];
  const rainOut = (rain.outputs[0]!.outputs[0] as FakeFilter).outputs[0] as FakeGain;
  expect(rainOut.gain.targets.at(-1)!.value).toBeCloseTo(0.2 * 0.34);
});
