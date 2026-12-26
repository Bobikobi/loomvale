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

afterEach(() => vi.unstubAllGlobals());

async function play(hz: number, workMs: number, settings: Settings = AUTO_SETTINGS, phone = true): Promise<{ rate: number; caps: number[] }> {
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
  const loop = {
    fpsLimit: 0,
    rawDelta: 0,
    delta: 0,
    setFPSLimit(n: number) {
      this.fpsLimit = n;
      caps.push(n);
    },
  };
  const events = { on: (name: string, f: (...args: number[]) => void) => heard.set(name, [...(heard.get(name) ?? []), f]) };
  watchPerf({ loop, events, canvas: { width: 1280, height: 720 } } as never, perf, () => false);

  // the screen is measured first, on its own animation frames
  for (let t = 0; animation.length > 0; t += 1000 / hz) animation.shift()!(t);
  await Promise.resolve();

  const start = clock;
  while (clock - start < PLAY_MS) {
    const interval = Math.max(1000 / hz, loop.fpsLimit ? 1000 / loop.fpsLimit : 0, workMs);
    const began = clock;
    loop.delta = loop.rawDelta = interval;
    emit('prestep', began, interval);
    emit('step', began, interval);
    clock = began + workMs;
    emit('poststep', began, interval);
    emit('prerender');
    emit('postrender');
    clock = began + interval;
  }
  return { rate: loop.fpsLimit || hz, caps };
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
