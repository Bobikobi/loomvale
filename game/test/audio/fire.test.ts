/** The recorded fire voices, their timing and teardown, and the rain’s hiss. */
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { FIRE_FILE, FIRE_TOP, FIRE_VOICES, FIRE_WAIT, FireFile, FireSound, ROAR_JOIN, ROAR_TAKE, ROOM_RUMBLE } from '../../src/audio/fire';
import { FIRE_RATE, FIRE_ROAR, ROAR_PACE } from '../../src/audio/fire-cuts';
import { FireSparks, type SparkFire } from '../../src/fire-sparks';
import { hissBuffers, RainHiss } from '../../src/audio/rain-hiss';

class FakeParam {
  value = 0;
  readonly envelope: { value: number; at: number }[] = [];
  setValueAtTime(value: number, at: number): this { this.envelope.push({ value, at }); return this; }
  linearRampToValueAtTime(value: number, at: number): this { this.envelope.push({ value, at }); return this; }
  readonly targets: { value: number; at: number; constant: number }[] = [];

  setTargetAtTime(value: number, at: number, constant: number): this {
    this.targets.push({ value, at, constant });
    return this;
  }
}

class FakeNode {
  readonly outputs: FakeNode[] = [];
  disconnected = false;

  connect<T extends FakeNode>(node: T): T {
    this.outputs.push(node);
    return node;
  }

  disconnect(): void {
    this.disconnected = true;
    this.outputs.length = 0;
  }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam();
}

class FakePanner extends FakeNode {
  readonly pan = new FakeParam();
}

class FakeBuffer {
  private readonly data: Float32Array;

  constructor(
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.data = new Float32Array(length);
  }

  get duration(): number {
    return this.length / this.sampleRate;
  }

  getChannelData(): Float32Array {
    return this.data;
  }
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  readonly playbackRate = new FakeParam();
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  onended: (() => void) | null = null;
  started: { at: number; offset: number; seconds?: number } | undefined;
  stopped: number | undefined;

  start(at: number, offset: number, seconds?: number): void {
    this.started = { at, offset, seconds };
  }

  stop(at: number): void {
    this.stopped = at;
  }

  /** What the audio clock does once a stopped source has played to its stop. */
  end(): void {
    this.onended?.();
  }
}

class FakeContext {
  state = 'running';
  currentTime = 10;
  readonly filters: { type: string; frequency: FakeParam; Q: FakeParam; node: FakeNode }[] = [];
  readonly recording = new FakeBuffer(8000 * 40, 8000);
  readonly sampleRate = 8000;
  readonly gains: FakeGain[] = [];
  readonly panners: FakePanner[] = [];
  readonly sources: FakeSource[] = [];
  buffersMade = 0;

  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }

  createStereoPanner(): FakePanner {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }

  createBufferSource(): FakeSource {
    const node = new FakeSource();
    this.sources.push(node);
    return node;
  }

  createBiquadFilter(): FakeNode {
    const node = Object.assign(new FakeNode(), { type: '', frequency: new FakeParam(), Q: new FakeParam() });
    this.filters.push({ type: 'lowpass', frequency: node.frequency, Q: node.Q, node });
    return node;
  }

  decodeAudioData(): Promise<FakeBuffer> {
    return Promise.resolve(this.recording);
  }

  createBuffer(_channels: number, length: number, rate: number): FakeBuffer {
    this.buffersMade += 1;
    return new FakeBuffer(length, rate);
  }
}

const settled = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

function fireOn(answer: () => Promise<{ ok: boolean; status: number; arrayBuffer: () => Promise<ArrayBuffer> }> = () => Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }), rumble?: number) {
  const context = new FakeContext();
  const bus = new FakeNode();
  const fetcher = vi.fn(answer);
  const file = new FireFile(context as unknown as BaseAudioContext, fetcher as unknown as typeof fetch);
  let x = 0.37;
  const draw = () => (x = (x * 9301 + 0.2113) % 1);
  const fire = new FireSound(context as unknown as BaseAudioContext, bus as unknown as AudioNode, file, draw, rumble);
  return { context, bus, fetcher, file, fire };
}

/** A fire heard for this long, a look a second. */
function listenFor({ context, fire }: Pick<ReturnType<typeof fireOn>, 'context' | 'fire'>, seconds: number, level = 0.5) {
  fire.set(level);
  for (let s = 0; s < seconds; s += 1) { context.currentTime += 1; fire.set(level); }
}

/** A fire whose recording has come. */
async function burning(rumble?: number) {
  const all = fireOn(undefined, rumble);
  listenFor(all, FIRE_WAIT);
  await settled();
  return all;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('a fire', () => {
  test('asks for its file once, only after it was heard for a while, and never when no fire is near', async () => {
    const { context, fetcher, fire } = fireOn();
    fire.set(0);
    context.currentTime += 100;
    fire.set(0);
    expect(fetcher).not.toHaveBeenCalled();
    // brushed past, and another fire met later: the wait is that fire's own
    listenFor({ context, fire }, 1);
    context.currentTime += FIRE_WAIT;
    listenFor({ context, fire }, FIRE_WAIT - 1);
    expect(fetcher).not.toHaveBeenCalled();
    context.currentTime += 1;
    fire.set(0.4);
    fire.set(0.4);
    await settled();
    fire.set(0.4);
    expect(fetcher.mock.calls).toEqual([[FIRE_FILE]]);
    expect(context.sources.length).toBeGreaterThan(0);
  });

  test('is silent while the file will not come, and asks again a minute later', async () => {
    const { context, fetcher, fire } = fireOn(() => Promise.resolve({ ok: false, status: 404, arrayBuffer: () => Promise.reject(new Error('none')) }));
    listenFor({ context, fire }, FIRE_WAIT);
    await settled();
    listenFor({ context, fire }, 50);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(context.sources).toHaveLength(0);
    listenFor({ context, fire }, 11);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  test('the roar is long takes of the recording laid one into the next, never one place twice running', async () => {
    const { context, bus, fire } = await burning();
    const life = (take: FakeSource) => take.started!.seconds! / take.playbackRate.value;
    for (let frame = 0; frame < 6000; frame++) {
      context.currentTime = 20 + frame * 0.05;
      for (const take of context.sources) if (take.started!.at + life(take) <= context.currentTime) take.end();
      fire.set(0.5, -0.4);
    }
    const takes = context.sources;
    // five minutes, a take every 2.5 to 5.5 s
    expect(takes.length).toBeGreaterThan(50);
    expect(takes.length).toBeLessThan(120);
    const starts = takes.map((take) => take.started!.offset / ROAR_PACE);
    takes.forEach((take, i) => {
      const { at, offset, seconds } = take.started!;
      expect(take.playbackRate.value).toBe(ROAR_PACE);
      expect(life(take)).toBeGreaterThanOrEqual(ROAR_TAKE[0] - 1e-8);
      expect(life(take)).toBeLessThanOrEqual(ROAR_TAKE[1] + 1e-8);
      expect(offset).toBeGreaterThanOrEqual(FIRE_ROAR[0] / FIRE_RATE);
      expect(offset + seconds!).toBeLessThanOrEqual((FIRE_ROAR[0] + FIRE_ROAR[1]) / FIRE_RATE + 1e-8);
      expect(take.loop).toBe(false);
      if (i === 0) return;
      const before = takes[i - 1]!;
      expect(before.started!.at + life(before) - at).toBeCloseTo(ROAR_JOIN, 6);
      expect(Math.abs(starts[i]! - starts[i - 1]!)).toBeGreaterThanOrEqual(5);
    });
    // the fades of a join are of equal power: the squares of the two add up to one
    const [one, two] = context.gains.filter((gain) => gain.gain.envelope.length > 0).map((gain) => gain.gain.envelope);
    const at = (envelope: FakeParam['envelope'], time: number) => {
      const next = envelope.findIndex((point) => point.at >= time - 1e-9);
      const [a, b] = [envelope[Math.max(0, next - 1)]!, envelope[next]!];
      return b.at === a.at ? b.value : a.value + (b.value - a.value) * (time - a.at) / (b.at - a.at);
    };
    for (let share = 0; share <= 1; share += 0.05) {
      const time = two![0]!.at + share * ROAR_JOIN;
      expect(at(one!, time) ** 2 + at(two!, time) ** 2).toBeCloseTo(1, 1);
    }
    const tone = context.filters[0]!.node;
    const [pan] = context.panners;
    const [gain, roar] = context.gains.filter((node) => node.outputs[0] === tone);
    expect([tone.outputs, pan!.outputs]).toEqual([[pan], [bus]]);
    expect(context.filters[0]!.frequency.value).toBe(context.sampleRate / 2);
    expect(gain!.gain.targets.at(-1)!.value).toBeCloseTo(0.5 * FIRE_TOP);
    fire.set(1, 2);
    expect(gain!.gain.targets.at(-1)!.value).toBeCloseTo(FIRE_TOP);
    expect(pan!.pan.targets.at(-1)!.value).toBe(1);
    // the roar goes by the flame's heat, over about a second
    const heard = (heat: number) => {
      fire.set(1, 0, undefined, { strength: 1, wind: 0, rain: 0, heat });
      return roar!.gain.targets.at(-1)!;
    };
    expect(heard(1).value).toBeGreaterThan(1.5 * heard(0).value);
    expect(heard(1).constant).toBe(1);
  });

  test('behind iron it loses its highs', async () => {
    const { context, fire } = await burning();
    fire.set(0.5, 0, 900);
    expect(context.gains[0]!.outputs).toEqual([context.filters[0]!.node]);
    expect(context.filters[0]!.frequency.value).toBe(900);
  });

  test('in a room its rumble is cut twice over, before the iron takes the highs, and the filters go with the voice', async () => {
    const { context, bus, fire } = await burning(ROOM_RUMBLE);
    // the first voice is an open hearth's, the second a stove's
    fire.set(0.5);
    fire.set(0);
    fire.set(0.5, 0, 700);
    const chain: FakeNode[] = [];
    const [first, second, iron] = context.filters.slice(3);
    chain.push(first!.node, second!.node, iron!.node, context.panners[1]!);
    expect(chain.map((node) => node.outputs[0])).toEqual([...chain.slice(1), bus]);
    expect(context.filters.slice(0, 2).map((f) => f.frequency.value)).toEqual([ROOM_RUMBLE, ROOM_RUMBLE]);
    expect([first, second, iron].map((f) => [(f!.node as unknown as { type: string }).type, f!.frequency.value])).toEqual([['highpass', ROOM_RUMBLE], ['highpass', ROOM_RUMBLE], ['lowpass', 700]]);
    // flat at the cut, so no crackle over it grows
    expect([first, second].map((f) => f!.Q.value)).toEqual([-3, -3]);
    fire.set(0);
    expect(chain.every((node) => node.disconnected)).toBe(true);
  });

  test('bar 3: 200 snaps and pops start on their spark frames without repeating a cut', async () => {
    const { context, fire } = await burning();
    fire.set(1);
    const sparks = new FireSparks(124);
    const source: SparkFire = { x: 0, y: 0, ground: 0, strength: 1, heat: 0.7, wind: 2.5, rain: 0,
      tear: 0, tipX: 0, tipY: 0, fedAt: -Infinity, cap: 24 };
    sparks.onCrack = (event) => fire.crack(event);
    let previous = -1;
    let paired = 0;
    let maxDelay = 0;
    for (let frame = 0; frame < 200_000 && paired < 200; frame++) {
      const time = frame * (1000 / 60);
      context.currentTime = 20 + time / 1000;
      const before = context.sources.length;
      const event = sparks.step(time, source);
      if (!event) {
        expect(context.sources).toHaveLength(before);
        continue;
      }
      expect(context.sources).toHaveLength(before + 1);
      const cut = context.sources.at(-1)!;
      const { at, offset, seconds } = cut.started!;
      if (event.kind !== 'tick') {
        expect(sparks.grains.some((spark) => spark.born === time)).toBe(true);
        maxDelay = Math.max(maxDelay, Math.abs((at - 20) * 1000 - time));
        paired++;
      }
      expect(offset).not.toBe(previous);
      const pitch = cut.playbackRate.value;
      expect(pitch).toBeGreaterThanOrEqual(0.96);
      expect(pitch).toBeLessThanOrEqual(1.04);
      const level = cut.outputs[0] as FakeGain;
      expect(level.gain.envelope[0]).toEqual({ value: 0, at });
      expect(level.gain.envelope.at(-1)).toEqual({ value: 0, at: at + seconds! / pitch });
      previous = offset;
      cut.end();
    }
    console.info(`Paired ${paired} snaps/pops, max frame gap ${maxDelay.toFixed(3)} ms`);
    expect(paired).toBe(200);
    expect(maxDelay).toBeLessThanOrEqual(17);
  });

  test('bar 5: a shared limit of 12, then zero takes when out, muted or hidden', async () => {
    const { context, bus, file, fire } = await burning();
    const room = new FireSound(context as unknown as BaseAudioContext, bus as unknown as AudioNode, file);
    fire.set(1);
    room.set(1);
    const pop = { kind: 'pop', gain: 1, sparks: 9 } as const;
    const firstCut = context.sources.length;
    for (let i = 0; i < 20; i++) (i % 2 ? fire : room).crack(pop);
    // four of the twelve are kept for the roar and its joins, so no crack can stop it
    expect(context.sources).toHaveLength(firstCut + FIRE_VOICES - 4);
    const cuts = context.sources.slice(firstCut);
    cuts.forEach((cut, i) => { if (i) expect(cut.started!.offset).not.toBe(cuts[i - 1]!.started!.offset); });
    fire.set(1, 0, undefined, { strength: 0, wind: 0, rain: 0, stage: 'out' });
    room.set(0);
    expect(context.sources.every((source) => source.stopped === context.currentTime && source.disconnected)).toBe(true);
    fire.set(1);
    const open = context.sources.length;
    vi.stubGlobal('document', { hidden: true });
    try {
      fire.set(1);
      fire.crack(pop);
      expect(context.sources).toHaveLength(open);
      expect(context.sources.every((source) => source.stopped === context.currentTime && source.disconnected)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
    context.state = 'suspended';
    fire.set(1);
    fire.crack(pop);
    expect(context.sources).toHaveLength(open);
  });

  test('it rises slowly though it is set again every moment, and then follows its level closely', async () => {
    const { context, fire } = await burning();
    fire.set(0.5);
    const slow = context.gains[0]!.gain.targets.at(-1)!.constant;
    context.currentTime += 0.05;
    fire.set(0.6);
    expect(context.gains[0]!.gain.targets.at(-1)!.constant).toBe(slow);
    context.currentTime += 5;
    fire.set(0.7);
    expect(context.gains[0]!.gain.targets.at(-1)!.constant).toBeLessThan(slow / 2);
  });

  test('its file is there, under 900 KB, with its licence line', () => {
    const home = fileURLToPath(new URL('../../public/', import.meta.url));
    expect(statSync(home + FIRE_FILE).size).toBeLessThan(900_000);
    expect(readFileSync(`${home}sounds/LICENSE.txt`, 'utf8')).toContain(FIRE_FILE.replace('sounds/', ''));
  });

  test('out of hearing it leaves no timer, source or node', async () => {
    vi.useFakeTimers();
    const { context, fire } = await burning();
    fire.set(0.6);
    expect(vi.getTimerCount()).toBe(0);
    context.currentTime = 50;
    fire.set(0);
    fire.set(0);
    const count = context.sources.length;
    expect(context.sources.every((source) => source.stopped === 50 && source.disconnected)).toBe(true);
    expect([context.gains[0]!, context.panners[0]!].every((node) => node.disconnected)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    fire.set(0.3);
    expect(context.sources.length).toBeGreaterThan(count);
  });
});

describe('the rain\'s hiss', () => {
  test('is rendered once for a context, in two loops of its own, bounded and never silent', () => {
    const context = new FakeContext();
    const asContext = context as unknown as BaseAudioContext;
    const hiss = hissBuffers(asContext);
    expect(hissBuffers(asContext)).toBe(hiss);
    expect(context.buffersMade).toBe(2);
    expect(hiss.map((buffer) => buffer.duration)).toEqual([2.3, 3.1]);
    for (const buffer of hiss) {
      let peak = 0;
      for (const sample of buffer.getChannelData(0)) peak = Math.max(peak, Math.abs(sample));
      expect(peak).toBeGreaterThan(0.05);
      expect(peak).toBeLessThanOrEqual(1);
    }
  });

  test('silent holds no node, a level starts two looping sources', () => {
    const context = new FakeContext();
    const hiss = new RainHiss(context as unknown as BaseAudioContext, new FakeNode() as unknown as AudioNode, hissBuffers, 0.2);
    hiss.set(0);
    expect(context.sources).toHaveLength(0);
    hiss.set(0.5);
    expect(context.sources).toHaveLength(2);
    expect(context.sources.map((s) => s.buffer!.duration)).toEqual([2.3, 3.1]);
    expect(context.gains[0]!.gain.targets.at(-1)!.value).toBeCloseTo(0.1, 6);
    // out: it fades, its sources stop on the audio clock, and the last one lets go of the rest
    context.currentTime = 12;
    hiss.set(0);
    for (const source of context.sources) expect(source.stopped).toBeCloseTo(12.6);
    context.sources[0]!.end();
    expect(context.gains[0]!.disconnected).toBe(false);
    context.sources[1]!.end();
    expect(context.gains[0]!.disconnected).toBe(true);
    expect(context.panners[0]!.disconnected).toBe(true);
  });
});
