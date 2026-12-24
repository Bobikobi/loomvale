import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { JUMP_SHARE, SMALL, changes, checkOnePlace, checkSeen, sharesOf } from '../src/clip-gate-seen.js';

const FRAMES = 300;
const moments = (...shares: number[]) => shares.map((share, i) => ({ frame: Math.floor(((i + 0.5) * FRAMES) / shares.length), share }));

describe('the figure of a clip is seen', () => {
  test('a clip in which a crown covers her fails, one in which she stands free passes', () => {
    // the readings of the two oak clips of 24.12: behind the crown, and in front of the tree
    expect(checkSeen({ figure_seen: moments(0.067, 0.067, 0.067, 0.009, 0.009, 0.008, 0.006, 0.006, 0.006, 0.006, 0.006) }, 'none', FRAMES)).toMatchObject([{ id: 'figure-seen', pass: false, value: { lowest: 0.01 } }]);
    expect(checkSeen({ figure_seen: moments(0.975, 0.976, 0.973, 0.985, 0.981, 0.982, 0.961, 0.96, 0.961, 0.961, 0.962) }, 'none', FRAMES)).toMatchObject([{ pass: true, value: { moments: 11, lowest: 0.96 } }]);
  });

  test('one hidden moment is enough to fail', () => {
    expect(checkSeen({ figure_seen: moments(0.98, 0.59, 0.95) }, 'none', FRAMES)).toMatchObject([{ pass: false, value: { lowest: 0.59, at_frame: 150 } }]);
  });

  test('a clip that says it has no body owes the measure or the reason', () => {
    expect(checkSeen({}, 'none', FRAMES)).toMatchObject([{ pass: false }]);
    expect(checkSeen(undefined, 'none', FRAMES)).toMatchObject([{ pass: false }]);
    expect(checkSeen({ no_figure: ' ' }, 'none', FRAMES)).toMatchObject([{ pass: false }]);
    expect(checkSeen({ no_figure: 'a fire at night, nobody by it' }, 'none', FRAMES)).toMatchObject([{ pass: true }]);
    expect(checkSeen({ no_figure: 'none', figure_seen: moments(1, 1, 1) }, 'none', FRAMES)).toMatchObject([{ pass: false }]);
  });

  test('a walking body without the measure is reported; with it, it is judged', () => {
    expect(checkSeen({}, 'figure-walk', FRAMES)).toMatchObject([{ pass: true, info: true }]);
    expect(checkSeen({ figure_seen: moments(0.1, 0.9, 0.9) }, 'figure-walk', FRAMES)).toMatchObject([{ pass: false }]);
  });

  test('the moments cover the clip and are frames of it', () => {
    expect(checkSeen({ figure_seen: [{ frame: 1, share: 1 }, { frame: 2, share: 1 }, { frame: 3, share: 1 }] }, 'none', FRAMES)).toMatchObject([{ pass: false }]);
    expect(checkSeen({ figure_seen: [...moments(1, 1), { frame: FRAMES, share: 1 }] }, 'none', FRAMES)).toMatchObject([{ pass: false }]);
    // a percentage, or a count of pixels, is no share
    expect(checkSeen({ figure_seen: moments(6.7, 6.7, 6.7) }, 'none', FRAMES)).toMatchObject([{ pass: false }]);
    expect(checkSeen({ figure_seen: [] }, 'none', FRAMES)).toMatchObject([{ pass: false }]);
    expect(checkSeen({ figure_seen: 'all' } as never, 'none', FRAMES)).toMatchObject([{ pass: false }]);
  });
});

const ffmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('the clip stays in one place', () => {
  test('a jump fails until the meta names it with a reason', () => {
    const shares = [0.02, 0.77, 0.03];
    expect(checkOnePlace({}, shares)).toMatchObject({ id: 'one-place', pass: false, value: { jumps: [{ frame: 2, share: 0.77 }] } });
    expect(checkOnePlace({ cuts: [{ frame: 2, why: 'noon, then night' }] }, shares).pass).toBe(true);
    expect(checkOnePlace({ cuts: [{ frame: 2, why: '' }] }, shares).pass).toBe(false);
    expect(checkOnePlace({ cuts: [{ frame: 40, why: 'noon, then night' }] }, shares).pass).toBe(false);
    expect(checkOnePlace({}, [0.47, 0.3]).pass).toBe(true);
  });

  test('a jump is read by night as by day, and a still picture is none', () => {
    const size = SMALL.width * SMALL.height;
    const place = (seed: number, bright: number) => Uint8Array.from({ length: size }, (_, i) => Math.round((((i * 73 + seed * 131 + ((i * i) % 251) * seed) % 160) + 40) * bright));
    const film = (bright: number) => Buffer.concat([place(1, bright), place(1, bright), place(5, bright)]);
    for (const bright of [1, 0.4, 0.25]) {
      const [still, jump] = sharesOf(film(bright)) as [number, number];
      expect(still).toBe(0);
      expect(jump, `at ${bright} of the day's light`).toBeGreaterThan(JUMP_SHARE);
    }
  });

  // one second of each real take, small: the refused one jumps from the bridge to the oak, the approved one has its largest change in it
  test.skipIf(!ffmpeg)('reads the jump out of the refused take, and none out of the good one', () => {
    const read = (name: string) => changes(join(import.meta.dirname, 'fixtures/clip-seen', name));
    expect(Math.max(...read('jump.mp4'))).toBeGreaterThan(JUMP_SHARE + 0.1);
    expect(checkOnePlace({}, read('jump.mp4'))).toMatchObject({ pass: false, value: { jumps: [{ frame: 15 }] } });
    expect(checkOnePlace({}, read('one-place.mp4')).pass).toBe(true);
  });
});
