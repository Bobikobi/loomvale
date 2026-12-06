/** The arithmetic of the frame-time walks (game/e2e/frame-stats.ts): a measuring tool is only as good as its sums. */
import { describe, expect, it } from 'vitest';
import { bestOf, bootBytes, countersText, gameClock, median, presetTable, stopsOf, summarize, type CountersRead, type FrameLog } from '../e2e/frame-stats';

const DAY = 1_200_000;

/** A log from intervals alone: frame k is at the sum of the intervals up to it, on tile (k, 0), at game tick 1000 k. */
function logOf(t: number[], long: [number, number][] = []): FrameLog {
  let at = 0;
  return {
    t,
    at: t.map((v) => (at += v)),
    tile: t.map((_, k) => [k, 0] as [number, number]),
    game: t.map((_, k) => 1000 * k),
    long,
  };
}

describe('summarize', () => {
  it('drops the first interval, which is the wait for the first frame', () => {
    const s = summarize(logOf([900, 16, 16, 16]), DAY);
    expect(s.n).toBe(3);
    expect(s.max).toBe(16);
    expect(s.over50).toBe(0);
  });

  it('counts frames strictly over 20 and over 50 ms', () => {
    const s = summarize(logOf([0, 20, 20.1, 50, 50.1, 300, 16]), DAY);
    expect(s.over20).toBe(4);
    expect(s.over50).toBe(2);
    expect(s.max).toBe(300);
  });

  it('reports the mean and the 95th percentile of the intervals kept', () => {
    // twenty intervals: nineteen of 10 ms and one of 210 ms, after the dropped first
    const t = [5, ...Array.from({ length: 19 }, () => 10), 210];
    const s = summarize(logOf(t), DAY);
    expect(s.n).toBe(20);
    expect(s.mean).toBe(20);
    // sorted, index floor(20 * 0.95) = 19 is the largest
    expect(s.p95).toBe(210);
  });

  it('names the longest freeze with the time into the window, the tile and the game clock', () => {
    const s = summarize(logOf([0, 16, 16, 250, 16]), DAY);
    expect(s.freeze).toEqual({ ms: 250, at_s: 0.3, tile: [3, 0], game: 'd1 12:03' });
    expect(s.worst[0]).toEqual(s.freeze);
    expect(s.worst.map((w) => w.ms)).toEqual([250, 16, 16, 16]);
  });

  it('keeps the earlier frame when two freezes tie', () => {
    const s = summarize(logOf([0, 100, 100]), DAY);
    expect(s.freeze?.tile).toEqual([1, 0]);
  });

  it('sums the long tasks and keeps the longest', () => {
    const s = summarize(logOf([0, 16], [[10, 60], [500, 130], [900, 51]]), DAY);
    expect(s.longtasks).toEqual({ n: 3, total_ms: 241, max_ms: 130 });
  });

  it('is empty-safe: no frames, no freeze, no NaN', () => {
    const s = summarize({ t: [], at: [], tile: [], game: [], long: [] }, DAY);
    expect(s).toMatchObject({ n: 0, mean: 0, p95: 0, p99: 0, max: 0, over20: 0, over50: 0, freeze: null, secs: 0 });
    expect(s.longtasks).toEqual({ n: 0, total_ms: 0, max_ms: 0 });
  });
});

describe('gameClock', () => {
  it('starts the day at noon, tick 0', () => {
    expect(gameClock(0, DAY)).toBe('d1 12:00');
  });
  it('reads a quarter of the day as 18:00 and a half as midnight', () => {
    expect(gameClock(DAY / 4, DAY)).toBe('d1 18:00');
    expect(gameClock(DAY / 2, DAY)).toBe('d1 00:00');
  });
  it('turns to the next day at the next noon', () => {
    expect(gameClock(DAY, DAY)).toBe('d2 12:00');
    expect(gameClock(DAY + DAY / 48, DAY)).toBe('d2 12:30');
  });
});

describe('bootBytes', () => {
  it('adds the fetches in both senses and counts them', () => {
    expect(bootBytes([{ transfer: 100, decoded: 400 }, { transfer: 0, decoded: 50 }])).toEqual({ requests: 2, transfer: 100, decoded: 450 });
    expect(bootBytes([])).toEqual({ requests: 0, transfer: 0, decoded: 0 });
  });
});

describe('stopsOf', () => {
  it('holds once along a straight run and stops where it turns', () => {
    expect(stopsOf([0, 0], ['right', 'right', 'right', 'down', 'down', 'left'])).toEqual([[3, 0], [3, 2], [2, 2]]);
  });
  it('is one stop for one step, and none for no steps', () => {
    expect(stopsOf([5, 5], ['up'])).toEqual([[5, 4]]);
    expect(stopsOf([5, 5], [])).toEqual([]);
  });
});

describe('bestOf', () => {
  const r = (max: number, over50: number, over20: number) => ({ max, over50, over20 });
  it('prefers the shortest freeze, then the fewest over 50 ms, then the fewest over 20 ms', () => {
    // a run with fewer slow frames but a long stall is not the better run
    expect(bestOf([r(900, 2, 10), r(300, 40, 90)])).toBe(1);
    expect(bestOf([r(300, 5, 10), r(300, 3, 90)])).toBe(1);
    expect(bestOf([r(300, 3, 50), r(300, 3, 40)])).toBe(1);
  });
  it('takes the first on a tie and answers -1 for no runs', () => {
    expect(bestOf([r(1, 1, 1), r(1, 1, 1)])).toBe(0);
    expect(bestOf([])).toBe(-1);
  });
});

describe('p50', () => {
  it('is the median interval of the window, the first interval dropped', () => {
    expect(summarize(logOf([900, 10, 12, 14, 16, 100]), DAY).p50).toBe(14);
    expect(summarize({ t: [], at: [], tile: [], game: [], long: [] }, DAY).p50).toBe(0);
  });
});

describe('the counters line and the per-preset table', () => {
  const read: CountersRead = {
    lights: { mean: 1.5, max: 3 },
    particles: { mean: 20, max: 31 },
    particlesInView: { mean: 12.25, max: 18 },
    layers: { mean: 3, max: 4 },
    cover: { mean: 2.345, max: 3.1 },
    self: { mean: 0.0123, max: 0.4 },
  };

  it('prints the mean and the most of each counter and the counters\' own cost', () => {
    expect(countersText(read)).toBe('lights 1.5/3 particles-in-view 12.3/18 (alive 20.0/31) layers 3.0/4 cover 2.35/3.10 screens self 0.012ms');
  });

  it('puts one row a preset, and n/a where the counters were off', () => {
    const frames = { n: 900, p50: 33.4, p95: 50.1, max: 120.5, over20: 800, over50: 40 };
    const t = presetTable([
      { preset: 'medium', viewport: 'phone', frames, counters: read, load: 5.8 },
      { preset: 'high', viewport: 'phone', frames, counters: null },
    ]).split('\n');
    expect(t).toHaveLength(4);
    expect(t[2]).toContain('| medium | phone | 900 | 33.4 | 50.1 | 120.5 | 40 | 1.5 / 3.0 | 12.3 / 18.0 | 3.0 / 4.0 | 2.35 / 3.10 | 5.80 |');
    expect(t[3]).toContain('n/a');
  });
});

describe('median', () => {
  it('is the middle value for an odd count and the mean of the two middle ones for an even count', () => {
    expect(median([])).toBe(0);
    expect(median([5])).toBe(5);
    expect(median([1, 2, 9])).toBe(2);
    expect(median([10, 12, 30, 32])).toBe(21);
  });
});
