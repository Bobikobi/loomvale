import { afterEach, expect, test, vi } from 'vitest';

import { sound } from '../src/audio';
import { NEAREST, type ThunderStrike, nextThunderStrike } from '../src/audio/nature-schedule';

// A sixth argument is harmless on the old audio API, so this file also runs before the mend.
function storm(seed: number, tick: number, indoors: boolean, heard?: (strike: ThunderStrike) => void): void {
  Reflect.apply(sound.storm, sound, [seed, tick, 1, indoors, undefined, heard]);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test.each([false, true])('the sound edge delivers the held strike once, nearest and indoors %s', (indoors) => {
  const [seed, strike] = Array.from({ length: 100 }, (_, i) => [i + 1, nextThunderStrike(i + 1, 1, 0)!] as const)
    .find(([, s]) => (s.distanceMetres <= NEAREST.metres) === indoors)!;
  const clock = vi.spyOn(performance, 'now');
  const heard = vi.fn();
  const frame = (tick: number) => {
    clock.mockReturnValue(tick);
    storm(seed, tick, indoors, heard);
  };
  frame(strike.atMs - 1);
  frame(strike.atMs);
  expect(heard).not.toHaveBeenCalled();
  for (let ms = strike.atMs + 500; ms < strike.soundAtMs - 1; ms += 500) frame(ms);
  frame(strike.soundAtMs - 1);
  expect(heard).not.toHaveBeenCalled();
  frame(strike.soundAtMs);
  frame(strike.soundAtMs + 50);
  expect(heard.mock.calls).toEqual([[strike]]);
});

test('a hidden strike does not arrive on return and a paused callback is not queued', () => {
  const seed = 3;
  const strike = nextThunderStrike(seed, 1, 0)!;
  const clock = vi.spyOn(performance, 'now');
  const page = { hidden: false };
  vi.stubGlobal('document', page);
  const heard = vi.fn();
  function frame(tick: number, now = tick, paused = false): void {
    clock.mockReturnValue(now);
    storm(seed, tick, false, paused ? undefined : heard);
  }
  frame(strike.atMs - 1);
  frame(strike.atMs);
  page.hidden = true;
  frame(strike.soundAtMs);
  page.hidden = false;
  frame(strike.soundAtMs + 1);
  expect(heard).not.toHaveBeenCalled();

  const next = nextThunderStrike(seed, 1, strike.atMs)!;
  frame(next.atMs - 1);
  frame(next.atMs);
  frame(next.atMs, next.soundAtMs, true);
  frame(next.atMs + 1, next.soundAtMs + 1);
  expect(heard).not.toHaveBeenCalled();
});
