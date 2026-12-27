/**
 * Whether a phone under Auto may have its screen's own rate. The time between frames under a cap says nothing about what the phone can do, and a phone
 * has no timer for its graphics chip: so where the frame's own work leaves room, the cap is lifted once on trial and the frames are watched coming.
 */
import { FrameTimer, type Device } from './device';
import { HIGH_P95_MS, SETTLE_FRAMES, TRIAL_ABOVE_HZ } from './settings';

/** How long the trial watches the screen's own rate, in ms of play. */
export const TRIAL_MS = 2000;
/** A frame is on time within this many of the screen's intervals. */
export const LATE = 1.25;
/** How often a held rate is read again, for a phone that warms, and how many bad readings in a row end it. */
export const HEAT_MS = 30_000;
export const BAD_READINGS = 2;
/** Frames left out after the cap changes: the loop starts over. */
const SKIPPED = 10;

export class ScreenRate {
  state: 'watch' | 'trial' | 'held' | 'done' = 'watch';
  private readonly work = new FrameTimer(SETTLE_FRAMES);
  private intervals = new FrameTimer(400);
  private skip = 0;
  private ms = 0;
  private bad = 0;

  /** One frame of play: the time since the last one and the frame's own work. True when `device.fast` changed, so the cap is to be applied again. */
  frame(device: Device, interval: number, work: number): boolean {
    if (this.state === 'done') return false;
    if (this.state === 'watch') {
      this.work.push(work);
      if (this.work.count < SETTLE_FRAMES || device.refreshHz <= 0) return false;
      if (device.refreshHz <= TRIAL_ABOVE_HZ || !(this.work.p95 < HIGH_P95_MS)) {
        this.state = 'done';
        return false;
      }
      this.state = 'trial';
      this.skip = SKIPPED;
      device.fast = true;
      return true;
    }
    if (this.skip > 0) {
      this.skip--;
      return false;
    }
    this.intervals.push(interval);
    this.ms += interval;
    if (this.ms < (this.state === 'trial' ? TRIAL_MS : HEAT_MS)) return false;
    const late = this.intervals.p95 > (LATE * 1000) / device.refreshHz;
    this.bad = late ? this.bad + 1 : 0;
    const drop = this.state === 'trial' ? late : this.bad >= BAD_READINGS;
    this.ms = 0;
    this.intervals = new FrameTimer(400);
    this.state = drop ? 'done' : 'held';
    if (this.state === 'held' && !late) this.bad = 0;
    if (drop) device.fast = false;
    return drop;
  }
}
