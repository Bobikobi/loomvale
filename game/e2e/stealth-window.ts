import { LONGEST_FRAME_MS } from '../src/session';
import { RAMP_UP_MS } from '../src/walkfeel';

export function moonreedCrossingWindow(stepMs: number, gatherMs: number): { approachMs: number; from: number; to: number } {
  const stepFromRest = stepMs + RAMP_UP_MS;
  // Allow two capped frames each for dispatch, Enter, work completion and retreat.
  const margin = 8 * LONGEST_FRAME_MS;
  return {
    approachMs: stepFromRest + 2 * LONGEST_FRAME_MS,
    from: 0,
    to: 2 * stepFromRest + gatherMs + margin,
  };
}
