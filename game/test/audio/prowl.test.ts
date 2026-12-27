/** A wolf that is near makes no sound of its feet: nothing made by code stands in for a recording that is not there. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BedPlayer } from '../../src/audio/beds';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test('with a wolf near, nothing is started in a minute', () => {
  const started = vi.fn();
  const param = () => ({ value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  const node = () => ({ gain: param(), pan: param(), frequency: param(), Q: param(), type: '', connect: (to: unknown) => to, disconnect: vi.fn(), start: started, stop: vi.fn() });
  const buffer = () => ({ getChannelData: () => new Float32Array(8) });
  const context = { state: 'running', currentTime: 0, sampleRate: 8, createGain: node, createStereoPanner: node, createBiquadFilter: node, createBufferSource: node, createOscillator: node, createBuffer: buffer };
  const beds = new BedPlayer(context as unknown as AudioContext, {} as AudioNode);
  beds.set('prowl', 1);
  vi.advanceTimersByTime(60_000);
  expect(started).not.toHaveBeenCalled();
});
