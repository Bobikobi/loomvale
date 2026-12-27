/**
 * The music's files and fades, on a stand-in audio context: nothing is asked for before play begins, each file
 * comes the first time its state does, a file that will not play falls back to the synth, a change crossfades
 * within two seconds, and the player's switch flips the source at once and is kept on the device.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { PIECES_GAIN, PiecePlayer } from '../../src/audio/pieces-player';
import { MUSIC_PREF_NAME } from '../../src/audio/source';
import type { MusicState } from '../../src/audio/state';
import { stepSeconds, type StepGround } from '../../src/audio/steps';

// the music's machinery is tested whole, with its switch on; the switch off is tested at the end of the file
const switched = vi.hoisted(() => ({ on: true }));
vi.mock('../../src/audio/music-on', () => ({ get MUSIC_ON() { return switched.on; } }));

/** Every value an AudioParam was sent to, with the time it gets there. */
class FakeParam {
  value = 0;
  readonly ramps: { value: number; at: number }[] = [];
  setValueAtTime(value: number, at: number): this { return this.ramp(value, at); }
  linearRampToValueAtTime(value: number, at: number): this { return this.ramp(value, at); }
  exponentialRampToValueAtTime(value: number, at: number): this { return this.ramp(value, at); }
  setTargetAtTime(value: number, at: number): this { return this.ramp(value, at); }
  cancelScheduledValues(): this { return this; }
  private ramp(value: number, at: number): this {
    this.ramps.push({ value, at });
    return this;
  }
}

/** Any node: every parameter any of them has, and the calls that start and join them. */
class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly detune = new FakeParam();
  readonly Q = new FakeParam();
  readonly pan = new FakeParam();
  readonly threshold = new FakeParam();
  readonly ratio = new FakeParam();
  readonly playbackRate = new FakeParam();
  fftSize = 32;
  readonly into: unknown[] = [];
  connect<T>(node: T): T {
    this.into.push(node);
    return node;
  }
  disconnect(): void {}
  start(): void {}
  stop(): void {}
  addEventListener(): void {}
  getFloatTimeDomainData(): void {}
  setPeriodicWave(): void {}
}

/** A context that runs and never moves its clock; every `create*` gives a node. */
function fakeContext(decode: () => Promise<unknown> = () => Promise.resolve({})) {
  const gains: FakeNode[] = [];
  const base = {
    state: 'running',
    currentTime: 0,
    sampleRate: 100,
    destination: new FakeNode(),
    createBuffer: (_channels: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }),
    createGain: () => {
      const node = new FakeNode();
      gains.push(node);
      return node;
    },
    decodeAudioData: decode,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
  };
  const context = new Proxy(base, {
    get: (target, key) => (key in target ? target[key as keyof typeof target] : String(key).startsWith('create') ? () => new FakeNode() : undefined),
  });
  return { context: context as unknown as AudioContext, gains };
}

/** The routine's media element, as the strictest browser has it: it loads only once it is played. */
class FakeAudio {
  static made: FakeAudio[] = [];
  static failing = false;
  static refusing = false;
  preload = '';
  loop = false;
  playing = false;
  private readonly listeners = new Map<string, (() => void)[]>();
  private address = '';
  private loading = false;
  constructor() { FakeAudio.made.push(this); }
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  set src(address: string) { this.address = address; }
  get src(): string { return this.address; }
  emit(type: string): void { for (const listener of this.listeners.get(type) ?? []) listener(); }
  play(): Promise<void> {
    if (FakeAudio.refusing) return Promise.reject(Object.assign(new Error('not allowed'), { name: 'NotAllowedError' }));
    this.playing = true;
    if (!this.loading) {
      this.loading = true;
      setTimeout(() => this.emit(FakeAudio.failing ? 'error' : 'canplay'), 0);
    }
    return Promise.resolve();
  }
  pause(): void { this.playing = false; }
}

const answer = (ok = true) => ({ ok, status: ok ? 200 : 404, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }) as unknown as Response;
/** Lets every resolved promise and due timer run. */
const settle = (ms = 1) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudio.made = [];
  FakeAudio.failing = false;
  FakeAudio.refusing = false;
  vi.stubGlobal('Audio', FakeAudio);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** The whole sound system as a page has it: stand-ins for the context, the fetch and the device's store. */
async function page(kept: Record<string, string> = {}) {
  const store = new Map(Object.entries(kept));
  const fetched = vi.fn((_url: string) => Promise.resolve(answer()));
  const { context, gains } = fakeContext();
  vi.stubGlobal('AudioContext', function AudioContextStandIn() { return context; });
  vi.stubGlobal('fetch', fetched);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  const { sound } = await import('../../src/audio');
  return { sound, store, fetched, gains, context };
}

test.each(['pointerdown', 'pointerup', 'keydown'])('a cue stays silent until %s unlocks the context', async (gesture) => {
  const { sound } = await page();
  const target = new EventTarget();
  sound.installUnlock(target);
  sound.sfx('ui');
  expect(sound.state().counts.ui).toBeUndefined();
  target.dispatchEvent(new Event(gesture));
  sound.sfx('ui');
  expect(sound.state().counts.ui).toBe(1);
});

test('volume adjusts the master and survives a mute change, including an explicit zero', async () => {
  const { sound, store, gains } = await page({ 'openfold.sound.1': '{"muted":true}' });
  expect(sound.volume).toBe(1);
  sound.unlock();
  expect(gains[0]!.gain.value).toBe(0);
  sound.setVolume(0.25);
  expect(gains[0]!.gain.ramps.at(-1)?.value).toBe(0);
  expect(JSON.parse(store.get('openfold.sound.1')!)).toEqual({ muted: true, volume: 0.25 });
  sound.setMuted(false);
  expect(gains[0]!.gain.ramps.at(-1)?.value).toBeCloseTo(0.2);
  sound.setVolume(0);
  expect(gains[0]!.gain.ramps.at(-1)?.value).toBe(0);
  expect(JSON.parse(store.get('openfold.sound.1')!)).toEqual({ muted: false, volume: 0 });
});

test('a footfall entering water starts a water contact', async () => {
  const { sound, context } = await page();
  sound.unlock();
  const makeBuffer = vi.spyOn(context, 'createBuffer');
  const ground = { map: { ground: ['.w'], legend: { '.': { tag: 'meadow' }, w: { tag: 'water' } } }, restores: {} } as unknown as StepGround;
  sound.footsteps(ground, [], { x: 58, y: 32, walked: 26 }, { x: 72, y: 32, walked: 40 }, 64, false, { id: 'player', race: 'core/human' });
  expect(makeBuffer).toHaveBeenCalledExactlyOnceWith(1, Math.ceil(stepSeconds('water') * context.sampleRate), context.sampleRate);
  // laid by the round of the walk on screen: a foot at 50 of 100, none in the next 14
  sound.footsteps(ground, [], { x: 72, y: 32, walked: 40 }, { x: 86, y: 32, walked: 54 }, 64, false, { id: 'player', race: 'core/human' }, 100);
  expect(makeBuffer).toHaveBeenCalledTimes(2);
  sound.footsteps(ground, [], { x: 86, y: 32, walked: 54 }, { x: 100, y: 32, walked: 68 }, 64, false, { id: 'player', race: 'core/human' }, 100);
  expect(makeBuffer).toHaveBeenCalledTimes(2);
});

describe('the files and play', () => {
  test('no music file is asked for before play begins, and the synth plays the routine until then', async () => {
    const { sound, fetched } = await page();
    sound.music('valley', 1500);
    sound.unlock();
    await settle(5_000);
    expect(sound.state().playing).toEqual({ state: 'routine', source: 'synth' });
    expect(sound.state().fetched).toEqual([]);
    expect(FakeAudio.made).toHaveLength(0);
    expect(fetched).not.toHaveBeenCalled();

    sound.playBegan();
    await settle();
    expect(sound.state().playing).toEqual({ state: 'routine', source: 'real' });
    expect(sound.state().fetched).toEqual(['music/routine.ogg']);
    expect(FakeAudio.made[0]!.playing).toBe(true);
  });

  test('a save that wakes into the night asks for the night\'s file, not the routine\'s', async () => {
    const { sound } = await page();
    sound.music('valley', 1500);
    sound.unlock();
    sound.music('night', 2000);
    sound.playBegan();
    await settle();
    expect(sound.state().fetched).toEqual(['music/night.ogg']);
  });

  test('each state\'s file is asked for the first time its state comes, and only once', async () => {
    const fetcher = vi.fn((_url: string) => Promise.resolve(answer()));
    const player = new PiecePlayer(fakeContext().context, new FakeNode() as unknown as AudioNode, { fetcher: fetcher as unknown as typeof fetch });
    player.play('routine', 'real', 2_000);
    await settle(3_000);
    expect(player.fetched).toEqual(['music/routine.ogg']);
    for (const state of ['night', 'combat', 'routine', 'night', 'combat', 'near-death', 'hunting'] as MusicState[]) {
      player.play(state, 'real', 500);
      await settle(3_000);
      expect(player.now()).toEqual({ state, source: 'real' });
    }
    expect(player.fetched).toEqual(['music/routine.ogg', 'music/night.ogg', 'music/combat.ogg', 'music/near-death.ogg', 'music/hunting.ogg']);
    expect(FakeAudio.made).toHaveLength(1);
  });

  test.each([
    ['the server has no such file', () => Promise.resolve(answer(false)), () => Promise.resolve({})],
    ['the line fails', () => Promise.reject(new Error('offline')), () => Promise.resolve({})],
    ['the browser cannot decode it', () => Promise.resolve(answer()), () => Promise.reject(new Error('EncodingError'))],
  ])('a loop falls back to the synth when %s', async (_why, fetcher, decode) => {
    const player = new PiecePlayer(fakeContext(decode).context, new FakeNode() as unknown as AudioNode, { fetcher: fetcher as unknown as typeof fetch });
    player.play('night', 'real', 2_000);
    await settle();
    expect(player.now()).toEqual({ state: 'night', source: 'synth' });
  });

  test('the routine falls back to the synth when its element cannot play it, and when its line drops later', async () => {
    FakeAudio.failing = true;
    const early = new PiecePlayer(fakeContext().context, new FakeNode() as unknown as AudioNode);
    early.play('routine', 'real', 2_000);
    await settle();
    expect(early.now()).toEqual({ state: 'routine', source: 'synth' });

    FakeAudio.failing = false;
    const late = new PiecePlayer(fakeContext().context, new FakeNode() as unknown as AudioNode);
    late.play('routine', 'real', 2_000);
    await settle();
    expect(late.now()).toEqual({ state: 'routine', source: 'real' });
    FakeAudio.made.at(-1)!.emit('error');
    await settle();
    expect(late.now()).toEqual({ state: 'routine', source: 'synth' });
    // a change of state does not try the file again; the player's switch does, with a new element
    late.play('routine', 'real', 2_000);
    await settle();
    expect(late.now()).toEqual({ state: 'routine', source: 'synth' });
    late.play('routine', 'synth', 2_000);
    late.play('routine', 'real', 2_000);
    await settle();
    expect(late.now()).toEqual({ state: 'routine', source: 'real' });
    expect(FakeAudio.made).toHaveLength(3);
  });

  test('a muted game fetches no file, and unmuting it asks for the piece of the moment', async () => {
    const { sound, fetched } = await page({ 'openfold.sound.1': '{"muted":true}' });
    sound.music('valley', 1500);
    sound.unlock();
    sound.playBegan();
    await settle(3_000);
    expect(sound.state().playing).toBeNull();
    expect(sound.state().fetched).toEqual([]);
    expect(fetched).not.toHaveBeenCalled();
    sound.setMuted(false);
    await settle();
    expect(sound.state().playing).toEqual({ state: 'routine', source: 'real' });
    sound.setMuted(true);
    await settle(3_000);
    expect(sound.state().playing).toBeNull();
    expect(FakeAudio.made[0]!.playing).toBe(false);
  });

  test('a muted game on the synth plays no piece either', async () => {
    const { sound, fetched } = await page({ [MUSIC_PREF_NAME]: '{"source":"synth"}' });
    sound.music('valley', 1500);
    sound.unlock();
    sound.playBegan();
    await settle(3_000);
    sound.setMuted(true);
    await settle(3_000);
    expect(sound.state().playing).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });

  test('a tab in the background asks for no new file, and asks once it is back in front', async () => {
    const seen: (() => void)[] = [];
    const tab = { hidden: false, addEventListener: (type: string, listener: () => void) => void (type === 'visibilitychange' && seen.push(listener)) };
    vi.stubGlobal('document', tab);
    const { sound, fetched } = await page();
    sound.music('valley', 1500);
    sound.unlock();
    sound.playBegan();
    await settle(3_000);
    tab.hidden = true;
    for (const listener of seen) listener();
    sound.music('night', 2000);
    await settle(3_000);
    expect(sound.state().fetched).toEqual(['music/routine.ogg']);
    expect(fetched).not.toHaveBeenCalled();
    tab.hidden = false;
    for (const listener of seen) listener();
    await settle(3_000);
    expect(sound.state().fetched).toEqual(['music/routine.ogg', 'music/night.ogg']);
  });

  test('a browser that refuses the element outside a tap gets the synth, and the next tap the file', async () => {
    const taps: (() => void)[] = [];
    vi.stubGlobal('document', { addEventListener: (_type: string, listener: () => void) => taps.push(listener) });
    FakeAudio.refusing = true;
    const player = new PiecePlayer(fakeContext().context, new FakeNode() as unknown as AudioNode);
    player.play('routine', 'real', 2_000);
    await settle();
    expect(player.now()).toEqual({ state: 'routine', source: 'synth' });
    FakeAudio.refusing = false;
    for (const tap of taps.splice(0)) tap();
    await settle();
    expect(player.now()).toEqual({ state: 'routine', source: 'real' });
  });

  test('a routine whose line drops while the next piece loads is not taken for one that still sounds', async () => {
    const player = new PiecePlayer(fakeContext().context, new FakeNode() as unknown as AudioNode, { fetcher: (() => new Promise(() => undefined)) as unknown as typeof fetch });
    player.play('routine', 'real', 2_000);
    await settle();
    player.play('night', 'real', 2_000);
    FakeAudio.made[0]!.emit('error');
    player.play('routine', 'real', 2_000);
    await settle();
    expect(player.now()).toEqual({ state: 'routine', source: 'synth' });
  });

  test('the routine asked for while the sound still sleeps plays once it wakes, in a browser that loads only what it plays', async () => {
    const { context } = fakeContext();
    const woken = new Set<() => void>();
    Object.assign(context, {
      state: 'suspended',
      addEventListener: (_type: string, listener: () => void) => woken.add(listener),
      removeEventListener: (_type: string, listener: () => void) => woken.delete(listener),
    });
    const player = new PiecePlayer(context, new FakeNode() as unknown as AudioNode);
    player.play('routine', 'real', 2_000);
    await settle();
    expect(FakeAudio.made[0]!.playing).toBe(false);
    Object.assign(context, { state: 'running' });
    for (const listener of woken) listener();
    await settle();
    expect(FakeAudio.made[0]!.playing).toBe(true);
    // and a routine that is over listens no more
    player.play(null, 'real', 500);
    await settle(3_000);
    expect(woken.size).toBe(0);
  });
});

test.each(['real', 'synth'] as const)('a jingle ducks the music from the %s source', async (source) => {
  const { sound, gains } = await page({ [MUSIC_PREF_NAME]: JSON.stringify({ source }) });
  sound.music('valley', 1500);
  sound.unlock();
  sound.playBegan();
  await settle(3_000);
  sound.jingle('quest');
  const duck = gains.find((g) => g.gain.ramps.some((r) => r.value === 0.3));
  // the pieces' own level (2.4) goes into the ducked gain, whichever source plays under it
  expect(gains.find((g) => g.gain.value === PIECES_GAIN)!.into).toContain(duck);
});

describe('a change of music', () => {
  /** The gains the player made for a track are the ones it ramps between 0 and 1. */
  const fades = (gains: FakeNode[]) => gains.flatMap((g) => g.gain.ramps).filter((r) => r.value === 0 || r.value === 1);

  test('crossfades: the old one goes on until the new one can sound, and both are done within two seconds', async () => {
    let arrive: (r: Response) => void = () => undefined;
    const { context, gains } = fakeContext();
    const player = new PiecePlayer(context, new FakeNode() as unknown as AudioNode, {
      fetcher: (() => new Promise<Response>((ok) => { arrive = ok; })) as unknown as typeof fetch,
    });
    player.play('routine', 'real', 2_000);
    await settle();
    const before = fades(gains).length;
    player.play('night', 'real', 2_000);
    await settle(10_000);
    // the night's file has not come: nothing fades and the routine plays on
    expect(fades(gains)).toHaveLength(before);
    expect(FakeAudio.made[0]!.playing).toBe(true);
    arrive(answer());
    await settle();
    const after = fades(gains).slice(before);
    expect(after).toContainEqual({ value: 1, at: 2 });
    expect(after).toContainEqual({ value: 0, at: 2 });
    expect(Math.max(...after.map((r) => r.at))).toBeLessThanOrEqual(2);
    await settle(2_500);
    expect(FakeAudio.made[0]!.playing).toBe(false);
  });

  test('a state that ends before its file came leaves what played, and nothing plays on under the next one', async () => {
    const late: ((r: Response) => void)[] = [];
    const player = new PiecePlayer(fakeContext().context, new FakeNode() as unknown as AudioNode, {
      fetcher: (() => new Promise<Response>((ok) => { late.push(ok); })) as unknown as typeof fetch,
    });
    player.play('routine', 'real', 2_000);
    await settle();
    player.play('combat', 'real', 500);
    player.play('routine', 'real', 2_000);
    for (const arrive of late) arrive(answer());
    await settle(3_000);
    expect(player.now()).toEqual({ state: 'routine', source: 'real' });
    expect(FakeAudio.made[0]!.playing).toBe(true);
    // and on to a third piece while a second still loads: the routine is the one that fades out
    player.play('night', 'real', 2_000);
    player.play('near-death', 'synth', 2_000);
    await settle(3_000);
    expect(FakeAudio.made[0]!.playing).toBe(false);
    expect(player.now()).toEqual({ state: 'near-death', source: 'synth' });
  });

  test('the player\'s switch flips the source at once, without a new page, and is kept on the device', async () => {
    const { sound, store } = await page();
    sound.music('valley', 1500);
    sound.unlock();
    sound.playBegan();
    await settle();
    expect(sound.source).toBe('real');
    sound.setSource('synth');
    await settle(3_000);
    expect(sound.state().playing).toEqual({ state: 'routine', source: 'synth' });
    expect(JSON.parse(store.get(MUSIC_PREF_NAME)!)).toEqual({ source: 'synth' });
    sound.setSource('real');
    await settle();
    expect(sound.state().playing).toEqual({ state: 'routine', source: 'real' });
    // the same element plays on: the routine is not asked for twice
    expect(sound.state().fetched).toEqual(['music/routine.ogg']);
  });

  test('a device that kept the synth fetches nothing at all', async () => {
    const { sound, fetched } = await page({ [MUSIC_PREF_NAME]: '{"source":"synth"}' });
    sound.music('valley', 1500);
    sound.unlock();
    sound.playBegan();
    await settle(3_000);
    expect(sound.state().playing).toEqual({ state: 'routine', source: 'synth' });
    expect(sound.state().fetched).toEqual([]);
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('the music switched off', () => {
  afterEach(() => { switched.on = true; });

  test('no piece plays, on the title or in play, and no file is fetched', async () => {
    switched.on = false;
    const { sound, fetched } = await page();
    sound.music('valley', 1500);
    sound.unlock();
    await settle(5_000);
    sound.playBegan();
    sound.music('night', 2000);
    await settle(5_000);
    expect(sound.state().playing).toBeNull();
    expect(sound.state().fetched).toEqual([]);
    expect(FakeAudio.made).toHaveLength(0);
    expect(fetched).not.toHaveBeenCalled();
  });
});
