/**
 * The frame a pan may take in the big-tree test (`tree.ts`), judged against the runner's own clock at rest.
 *
 * A runner that draws in software can hold only a few frames a second even when nothing moves (CI runs of 06.12: a median frame of 83, 100, 150 and 316 ms at
 * rest), and a pan is dearer than rest by whole frames, not by a share: the drag's pointer events and the moved layer's paint come on top of the frame, and a frame
 * lasts a whole number of 60 Hz ticks. Four pull requests went red on `pans at a median frame of 166.7 ms, 83.4 ms at rest` (one frame of 5 ticks at rest, 10
 * panning) while the draw itself took 3 to 5 ms (the held limit is 30 ms, and only the nodes on screen are drawn, both still checked by the test).
 *
 * A clock that holds 20 frames a second or better keeps the old limit (a share of the rest frame, 50 ms at least). A slower one is judged in frames: the pan may
 * cost its rest frame twice and two ticks more, and never more than eight ticks (133 ms) over the rest frame, so that the slowest, noisiest runner cannot excuse a
 * pan of any length. The step at 50 ms is deliberate: under 20 frames a second the runner is in software and is judged as such.
 */
export const TICK_MS = 1000 / 60;

/** The rest frame, in ms, from which a runner counts as slow: under 20 frames a second. */
export const SLOW_REST_MS = 50;

/** The longest median frame, in ms, a pan may show against the median frame at rest. */
export function panBudget(atRestMs: number): number {
  if (atRestMs > SLOW_REST_MS) return Math.min(atRestMs * 2 + TICK_MS * 2, atRestMs + TICK_MS * 8);
  return Math.max(50, atRestMs * 1.5);
}
