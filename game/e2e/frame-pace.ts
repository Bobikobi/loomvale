/**
 * The pace of the valley walk, judged against the walk's own median so a slow runner is not read as a fault
 * (DECISIONS 2026-12-06 "The big tree's pan is judged in whole frames on a runner that draws in software" and
 * "A browser test does not read a slow runner as a fault"). The owner's bar for a real device (charter B2/B3):
 * p95 at most 1.5x the median, and no frame over 50 ms. A software renderer inflates every ordinary frame, so the
 * test holds the walk to the share and the hitch count against its own median, never to absolute milliseconds.
 *
 * A hitch is a drawn frame over twice the run's own median (the issue's "a frame over 2x the median"). The first
 * second of the recorded window is the warm-up and is dropped before the pace is read, so the frame the figure
 * starts on and the stream's first units do not fail a walk that is steady after.
 */

/** A frame over this many times the walk's own median is a hitch. */
export const HITCH_MULTIPLE = 2;
/** p95 may be at most this share of the median (charter B2: 1.5 refreshes of a 60 Hz screen). */
export const P95_SHARE = 1.5;

export interface Pace {
  /** the median drawn frame, ms */
  median: number;
  /** the 95th and 99th percentile drawn frame, ms */
  p95: number;
  p99: number;
  /** frames over twice the median: the hitches */
  hitches: number;
  /** p95 as a share of the median, 2 places */
  p95Share: number;
  /** the walk holds the bars: no hitch and p95 within 1.5x the median */
  ok: boolean;
}

const round = (v: number, places = 1): number => Number(v.toFixed(places));

/** The median of a sorted list: the mean of the two middle values when the count is even. */
export function median(sorted: readonly number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
}

/**
 * The pace of one walk's drawn frames: `times` are the requestAnimationFrame intervals (the recorder's first interval is
 * dropped by the caller, as `frame-stats.summarize` does), and `at` the time each frame was drawn since the window opened,
 * for the warm-up cut. The median, the 95th and 99th percentile, the hitches and the p95 share are all read from the run's
 * own frames, so a slower runner is held to the same share, not the same milliseconds.
 */
export function paceOf(times: readonly number[], at?: readonly number[], warmupMs = 1000): Pace {
  const kept: number[] = [];
  for (let i = 0; i < times.length; i++) {
    if (at && (at[i] ?? 0) < warmupMs) continue;
    kept.push(times[i]!);
  }
  const sorted = [...kept].sort((a, b) => a - b);
  const m = median(sorted);
  const pct = (p: number): number => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
  const p95 = pct(95);
  const hitches = m > 0 ? kept.filter((t) => t > m * HITCH_MULTIPLE).length : 0;
  const p95Share = m > 0 ? p95 / m : 1;
  return { median: round(m), p95: round(p95), p99: round(pct(99)), hitches, p95Share: round(p95Share, 2), ok: hitches === 0 && p95Share <= P95_SHARE };
}

/** One line naming the pace, for a run's summary: the hitches and the p95 share against the median, and whether the bars hold. */
export function paceText(p: Pace): string {
  return `pace p99=${p.p99} hitches=${p.hitches} p95=${p.p95Share}x median ${p.ok ? 'ok' : 'over'}`;
}
