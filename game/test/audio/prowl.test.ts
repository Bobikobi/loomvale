/** What is heard of a wolf that is near: now and then a recorded twig, and between two of them, or with no recording, nothing at all. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BedPlayer } from '../../src/audio/beds';
import type { TakePlayer } from '../../src/audio/takes';

const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
function rig(state = 'running') {
  const started = vi.fn();
  const node = () => ({ gain: param(), pan: param(), frequency: param(), Q: param(), type: '', connect: (to: unknown) => to, disconnect: vi.fn(), start: started });
  const context = { state, currentTime: 0, sampleRate: 44_100, createGain: node, createStereoPanner: node, createBiquadFilter: node, createBufferSource: node, createOscillator: node };
  const play = vi.fn((_out: AudioNode) => true);
  const make = (twig?: Pick<TakePlayer, 'play'>) => new BedPlayer(context as unknown as AudioContext, {} as AudioNode, undefined, twig as TakePlayer | undefined);
  return { started, play, make };
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test('a wolf that is near breaks a twig every few seconds, and nothing made by code is started', () => {
  const { started, play, make } = rig();
  const beds = make({ play });
  beds.set('prowl', 0.5);
  vi.advanceTimersByTime(60_000);
  expect(play.mock.calls.length).toBeGreaterThanOrEqual(8);
  expect(play.mock.calls.length).toBeLessThanOrEqual(24);
  expect(started).not.toHaveBeenCalled();
  beds.dispose();
  play.mockClear();
  vi.advanceTimersByTime(60_000);
  expect(play).not.toHaveBeenCalled();
});

test('with no wolf near, or with the sound asleep, no twig is played or asked for', () => {
  for (const [state, level] of [['running', 0], ['running', 0.01], ['suspended', 1]] as const) {
    const { play, make } = rig(state);
    const beds = make({ play });
    beds.set('prowl', level);
    vi.advanceTimersByTime(60_000);
    expect(play).not.toHaveBeenCalled();
    beds.dispose();
  }
});

test('with no recording there is silence', () => {
  const { started, make } = rig();
  const beds = make();
  beds.set('prowl', 1);
  vi.advanceTimersByTime(30_000);
  expect(started).not.toHaveBeenCalled();
  beds.dispose();
});
