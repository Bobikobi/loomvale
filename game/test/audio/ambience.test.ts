/** The night bed on a stand-in audio context: its crickets and its bell while the page is hidden, and over a long night. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { AmbiencePlayer } from '../../src/audio/ambience';

/** A context whose nodes only count: how many oscillators were started, and how many of them are still held. */
function audio() {
  let started = 0;
  const node = (): unknown => new Proxy({}, {
    get: (_t, key) => (key === 'connect' ? (to: unknown) => to : key === 'start' ? () => { started++; } : ['gain', 'pan', 'frequency', 'detune', 'Q', 'playbackRate'].includes(String(key)) ? param : () => undefined),
    set: () => true,
  });
  const param = new Proxy({}, { get: () => () => undefined, set: () => true });
  const base = { state: 'running', currentTime: 0, sampleRate: 100, createBuffer: () => ({ getChannelData: () => new Float32Array(100) }) };
  const context = new Proxy(base, { get: (t, key) => (key in t ? t[key as keyof typeof t] : node) });
  return { context: context as unknown as AudioContext, base, node: node() as AudioNode, started: () => started };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test('while the page is hidden the night makes no sound to fall all at once when it is shown again', () => {
  const a = audio();
  new AmbiencePlayer(a.context, a.node).play('night');
  vi.advanceTimersByTime(20_000);
  const heard = a.started();
  expect(heard).toBeGreaterThan(2);
  a.base.state = 'suspended';
  vi.advanceTimersByTime(600_000);
  expect(a.started()).toBe(heard);
  a.base.state = 'running';
  vi.advanceTimersByTime(20_000);
  expect(a.started()).toBeGreaterThan(heard);
});

test('a long night does not hold on to every cricket that ever sang', () => {
  const a = audio();
  const player = new AmbiencePlayer(a.context, a.node);
  player.play('night');
  const held = () => (player as unknown as { active: { timers: unknown[] } }).active.timers.length;
  const atFirst = held();
  expect(atFirst).toBeGreaterThan(0);
  vi.advanceTimersByTime(3_600_000);
  expect(a.started()).toBeGreaterThan(1_000);
  expect(held()).toBe(atFirst);
});
