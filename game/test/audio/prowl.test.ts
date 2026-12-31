/** A wolf that is near breaks a recorded twig now and then: nothing made by code, no paw, nothing in a muted game, and nothing once it is gone. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BedPlayer } from '../../src/audio/beds';
import type { TakePlayer } from '../../src/audio/takes';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function rig(muted = false) {
  const started = vi.fn();
  const twig = { near: vi.fn(), play: vi.fn(() => true) };
  const param = () => ({ value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  const node = () => ({ gain: param(), pan: param(), frequency: param(), Q: param(), type: '', connect: (to: unknown) => to, disconnect: vi.fn(), start: started, stop: vi.fn() });
  const buffer = () => ({ getChannelData: () => new Float32Array(8) });
  const context = { state: 'running', currentTime: 0, sampleRate: 8, createGain: node, createStereoPanner: node, createBiquadFilter: node, createBufferSource: node, createOscillator: node, createBuffer: buffer };
  const beds = new BedPlayer(context as unknown as AudioContext, {} as AudioNode, undefined, () => (muted ? undefined : twig as unknown as TakePlayer));
  return { beds, started, twig };
}

test('a wolf near breaks a twig every 2.5 to 7.5 s, its file asked for as it comes near, and the made sounds stay out', () => {
  const { beds, started, twig } = rig();
  vi.advanceTimersByTime(60_000);
  expect(twig.near).not.toHaveBeenCalled();
  for (let i = 0; i < 100; i += 1) beds.set('prowl', 0.5);
  expect(twig.near).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(2_400);
  expect(twig.play).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  expect(twig.play.mock.calls.length).toBeGreaterThanOrEqual(8);
  expect(twig.play.mock.calls.length).toBeLessThanOrEqual(25);
  expect(started).not.toHaveBeenCalled();
});

test('no twig once the wolf is gone, and none in a muted game', () => {
  const { beds, twig } = rig();
  beds.set('prowl', 0.5);
  beds.set('prowl', 0.01);
  vi.advanceTimersByTime(60_000);
  expect(twig.play).not.toHaveBeenCalled();
  const muted = rig(true);
  muted.beds.set('prowl', 0.5);
  vi.advanceTimersByTime(60_000);
  expect(muted.twig.near).not.toHaveBeenCalled();
});
