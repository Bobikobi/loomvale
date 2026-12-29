/** A burning fire is one recording: asked for late, a quiet loop and snaps timed to the sparks, and nothing left running once it is quiet; and the rain's hiss on it. */
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { FIRE_BED, FIRE_FILE, FIRE_POPS, FIRE_TOP, FIRE_WAIT, FireFile, FireSound, nextPop, ROOM_RUMBLE } from '../../src/audio/fire';
import { FireSparks, type SparkFire } from '../../src/fire-sparks';
import { hissBuffers, RainHiss } from '../../src/audio/rain-hiss';

class FakeParam {
  value = 0;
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
    expect(context.sources).toHaveLength(1);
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

  test('loops the calm stretch from a place in it, rises from nothing, and a new level moves the same voice', async () => {
    const { context, bus, fire } = await burning();
    fire.set(0.5, -0.4);
    const [bed] = context.sources;
    const [gain] = context.gains;
    const [pan] = context.panners;
    expect(bed).toMatchObject({ loop: true, loopStart: FIRE_BED.from, loopEnd: FIRE_BED.to });
    expect(bed!.started!.offset).toBeGreaterThanOrEqual(FIRE_BED.from);
    expect(bed!.started!.offset).toBeLessThan(FIRE_BED.to);
    expect(FIRE_BED.to - FIRE_BED.from).toBeGreaterThanOrEqual(3);
    const [tone] = context.filters;
    expect([bed!.outputs, gain!.outputs, tone!.node.outputs, pan!.outputs]).toEqual([[gain], [tone!.node], [pan], [bus]]);
    // beside it nothing is taken off its top
    expect(tone!.frequency.value).toBe(context.sampleRate / 2);
    expect(gain!.gain.value).toBe(0);
    expect(gain!.gain.targets.at(-1)!.value).toBeCloseTo(0.5 * FIRE_TOP);
    fire.set(1, 2);
    expect(context.sources).toHaveLength(1);
    expect(gain!.gain.targets.at(-1)!.value).toBeCloseTo(FIRE_TOP);
    expect(pan!.pan.targets.at(-1)!.value).toBe(1);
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
    for (let node = context.gains[1]!.outputs[0]; node && node !== bus; node = node.outputs[0]) chain.push(node);
    const [first, second, iron] = context.filters.slice(3);
    expect(chain).toEqual([first!.node, second!.node, iron!.node, context.panners[1]]);
    expect(context.filters.slice(0, 2).map((f) => f.frequency.value)).toEqual([ROOM_RUMBLE, ROOM_RUMBLE]);
    expect([first, second, iron].map((f) => [(f!.node as unknown as { type: string }).type, f!.frequency.value])).toEqual([['highpass', ROOM_RUMBLE], ['highpass', ROOM_RUMBLE], ['lowpass', 700]]);
    // flat at the cut, so no crackle over it grows
    expect([first, second].map((f) => f!.Q.value)).toEqual([-3, -3]);
    fire.set(0);
    context.sources[1]!.end();
    expect(chain.every((node) => node.disconnected)).toBe(true);
  });

  test('200 cracks start on the spark frame, with no repeated cut or pitch beyond 4%', async () => {
    const { context, fire } = await burning();
    fire.set(1);
    const sparks = new FireSparks(124);
    const source: SparkFire = { x: 0, y: 0, ground: 0, strength: 1, heat: 0.7, wind: 0, rain: 0,
      tear: 0, tipX: 0, tipY: 0, fedAt: -Infinity, cap: 10 };
    sparks.onCrack = (strength) => fire.crack(strength);
    let previous = -1;
    let heard = 0;
    for (let frame = 0; frame < 200_000 && heard < 200; frame++) {
      const time = frame * (1000 / 60);
      context.currentTime = 20 + time / 1000;
      const strength = sparks.step(time, source);
      if (!strength) continue;
      expect(sparks.grains.some((spark) => spark.born === time)).toBe(true);
      const pop = context.sources.at(-1)!;
      expect(Math.abs((pop.started!.at - 20) * 1000 - time)).toBeLessThanOrEqual(17);
      expect(pop.started!.offset).not.toBe(previous);
      expect(pop.playbackRate.value).toBeGreaterThanOrEqual(0.96);
      expect(pop.playbackRate.value).toBeLessThanOrEqual(1.04);
      previous = pop.started!.offset;
      pop.end();
      heard++;
    }
    expect(heard).toBe(200);
    expect(context.sources).toHaveLength(201);
  });

  test('outdoor and room voices share three slots and cut history, and discard cracks while suspended', async () => {
    const { context, bus, file, fire } = await burning();
    const room = new FireSound(context as unknown as BaseAudioContext, bus as unknown as AudioNode, file);
    fire.set(1);
    room.set(1);
    fire.crack(0.2);
    room.crack(0.2);
    fire.crack(0.2);
    room.crack(0.2);
    expect(context.sources).toHaveLength(5);
    const pops = context.sources.slice(2);
    pops.forEach((pop, i) => { if (i) expect(pop.started!.offset).not.toBe(pops[i - 1]!.started!.offset); });
    file.stopCracks();
    context.state = 'suspended';
    fire.crack(1);
    expect(context.sources).toHaveLength(5);
    expect(pops.every((pop) => pop.stopped === context.currentTime)).toBe(true);
    context.state = 'running';
    vi.stubGlobal('document', { hidden: true });
    try {
      fire.crack(1);
      expect(context.sources).toHaveLength(5);
    } finally {
      vi.unstubAllGlobals();
    }
    fire.crack(1);
    expect(context.sources).toHaveLength(6);
  });

  test('the weakest and strongest cracks select different cuts after the bed', () => {
    expect(FIRE_POPS).toHaveLength(12);
    expect(nextPop(-1, 0.1, () => 0)).toBeLessThan(nextPop(-1, 1, () => 0));
    for (const [from] of FIRE_POPS) expect(from).toBeGreaterThan(FIRE_BED.to);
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

  test('its file is there, under 600 KB, with its licence line', () => {
    const home = fileURLToPath(new URL('../../public/', import.meta.url));
    expect(statSync(home + FIRE_FILE).size).toBeLessThan(600_000);
    expect(readFileSync(`${home}sounds/LICENSE.txt`, 'utf8')).toContain(FIRE_FILE.replace('sounds/', ''));
  });

  test('out of hearing it fades, and leaves no timer, no source and no node', async () => {
    vi.useFakeTimers();
    const { context, fire } = await burning();
    fire.set(0.6);
    expect(vi.getTimerCount()).toBe(0);
    context.currentTime = 50;
    fire.set(0);
    fire.set(0);
    const [bed] = context.sources;
    const [gain] = context.gains;
    expect(gain!.gain.targets.at(-1)).toMatchObject({ value: 0, at: 50 });
    expect(bed!.stopped).toBeCloseTo(50.6);
    expect(vi.getTimerCount()).toBe(0);
    bed!.end();
    expect([bed!, gain!, context.panners[0]!].every((n) => n.disconnected)).toBe(true);
    // heard again it is a new voice, and the file is not asked for again
    fire.set(0.3);
    expect(context.sources).toHaveLength(2);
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
