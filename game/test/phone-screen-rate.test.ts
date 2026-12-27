/**
 * A strong phone with a fast screen gets that screen's rate under Auto. Driven through `watchPerf` with a made clock and a made screen: every frame's
 * work takes a set time, and the time between frames is the screen's interval, or the cap's where the cap is slower.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameTimer, type Device } from '../src/device';
import { watchPerf, type Perf } from '../src/perf';
import { AUTO_SETTINGS, resolve, type Settings } from '../src/settings';

/** Seconds of play: past the frames Auto watches first and past a trial of a few seconds. */
const PLAY_MS = 20_000;

vi.mock('../src/net/s1', () => ({ s1: { frames: () => undefined } }));

afterEach(() => vi.unstubAllGlobals());

/** `interval` overrides the time between frames from a moment of play on, for a screen that is missed. */
async function play(hz: number, workMs: number, settings: Settings = AUTO_SETTINGS, phone = true, opts: { playMs?: number; lateFrom?: number; lateMs?: number; slowFrames?: number; freezeAt?: number } = {}): Promise<{ rate: number; caps: number[]; inStep: number[] }> {
  let clock = 1000;
  const animation: ((t: number) => void)[] = [];
  vi.stubGlobal('performance', { now: () => clock });
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => animation.push(cb));
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => undefined });
  const device: Device = { tier: 'high', headless: false, phone, refreshHz: 0, p50: 0, p95: 0, gpuClass: 'unknown' };
  const perf: Perf = { settings, device, effective: resolve(settings, device), timer: new FrameTimer() };
  const heard = new Map<string, ((...args: number[]) => void)[]>();
  const emit = (name: string, ...args: number[]) => heard.get(name)?.forEach((f) => f(...args));
  const caps: number[] = [];
  /** caps set while the game's step was running: Phaser would then keep two chains of frames */
  const inStep: number[] = [];
  let stepping = false;
  let frames = 0;
  let frozen = false;
  const loop = {
    now: 1000,
    startTime: 0,
    raf: {},
    fpsLimit: 0,
    rawDelta: 0,
    delta: 0,
    setFPSLimit(n: number) {
      this.fpsLimit = n;
      caps.push(n);
      if (stepping) inStep.push(n);
    },
  };
  const events = {
    on: (name: string, f: (...args: number[]) => void) => heard.set(name, [...(heard.get(name) ?? []), f]),
    off: (name: string, f: (...args: number[]) => void) => heard.set(name, (heard.get(name) ?? []).filter((g) => g !== f)),
  };
  watchPerf({ loop, events, canvas: { width: 1280, height: 720 } } as never, perf, () => true);

  // the screen is measured first, on its own animation frames
  for (let t = 0; animation.length > 0; t += 1000 / hz) animation.shift()!(t);
  await Promise.resolve();

  const start = clock;
  while (clock - start < (opts.playMs ?? PLAY_MS)) {
    let interval = Math.max(1000 / hz, loop.fpsLimit ? 1000 / loop.fpsLimit : 0, workMs);
    if (opts.lateFrom !== undefined && clock - start >= opts.lateFrom && !loop.fpsLimit) interval = opts.lateMs!;
    if (opts.freezeAt !== undefined && !frozen && loop.fpsLimit === 0 && ++frames > opts.freezeAt) {
      frozen = true;
      interval = 2500;
    }
    const work = opts.slowFrames && opts.slowFrames-- > 0 ? 9 : workMs;
    const began = clock;
    stepping = true;
    loop.now = began;
    loop.delta = loop.rawDelta = interval;
    emit('prestep', began, interval);
    emit('step', began, interval);
    clock = began + work;
    emit('poststep', began, interval);
    emit('prerender');
    emit('postrender');
    clock = began + interval;
    stepping = false;
    await Promise.resolve();
  }
  return { rate: loop.fpsLimit || hz, caps, inStep };
}

describe('a strong phone under Auto gets its screen', () => {
  for (const hz of [90, 120, 144]) {
    it(`a ${hz} Hz screen with 4 ms of work a frame runs above 60, at a rate that divides the screen's`, async () => {
      const { rate } = await play(hz, 4);
      expect(rate, `the rate on a ${hz} Hz screen`).toBeGreaterThan(60);
      expect(hz % rate, `${rate} on a ${hz} Hz screen gives uneven steps`).toBe(0);
    });
  }

  it('a 144 Hz screen is never capped at 120, not even for a trial', async () => {
    expect((await play(144, 4)).caps).not.toContain(120);
  });
});

describe('the trial and the heat', () => {
  it('a screen whose frames come late on trial goes back to 60, once', async () => {
    const { rate, caps } = await play(120, 4, AUTO_SETTINGS, true, { lateFrom: 0, lateMs: 14 });
    expect(rate).toBe(60);
    expect(caps.filter((c) => c === 0)).toHaveLength(1);
  });
  it('a phone that warms after minutes goes back to 60 after two late readings, and is not tried again', async () => {
    const warm = { lateFrom: 100_000, lateMs: 14 };
    expect((await play(120, 4, AUTO_SETTINGS, true, { ...warm, playMs: 120_000 })).rate).toBe(120);
    const { rate, caps } = await play(120, 4, AUTO_SETTINGS, true, { ...warm, playMs: 220_000 });
    expect(rate).toBe(60);
    expect(caps.filter((c) => c === 0)).toHaveLength(1);
  });
});

describe('what one bad moment does', () => {
  it('slow frames while the land loads do not hold a strong phone at 60', async () => {
    expect((await play(120, 4, AUTO_SETTINGS, true, { slowFrames: 30 })).rate).toBe(120);
  });
  it('one long freeze on trial does not end it', async () => {
    expect((await play(120, 4, AUTO_SETTINGS, true, { freezeAt: 15 })).rate).toBe(120);
  });
  it("the cap is never changed inside the game's step", async () => {
    const { caps, inStep } = await play(120, 4, AUTO_SETTINGS, true, { lateFrom: 0, lateMs: 14 });
    expect(caps.length).toBeGreaterThan(1);
    expect(inStep).toEqual([]);
  });
});

describe('what stays as it is', () => {
  it('a phone whose work fills the frame stays at 60', async () => {
    expect((await play(120, 14)).rate).toBe(60);
  });
  it("a player's own 60 stands", async () => {
    expect((await play(120, 4, { ...AUTO_SETTINGS, frameCap: 60 })).rate).toBe(60);
  });
  it('a computer has no cap', async () => {
    expect((await play(144, 4, AUTO_SETTINGS, false)).caps.filter((c) => c !== 0)).toEqual([]);
  });
});
