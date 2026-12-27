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
/** Looks of SETTLE_FRAMES frames for room in the work before giving up: a land still loading fills the first ones. */
export const LOOKS = 5;
/** A reading judges at least this many frames, so one long freeze is not a whole reading. */
const READ_FRAMES = 60;
/** A reading is late when more than this share of its frames are. */
const LATE_SHARE = 0.05;

export class ScreenRate {
  state: 'watch' | 'trial' | 'held' | 'done' = 'watch';
  private work = new FrameTimer(SETTLE_FRAMES);
  private looks = 0;
  private frames = 0;
  private lates = 0;
  private skip = 0;
  private ms = 0;
  private bad = 0;

  /** One frame of play: the time since the last one and the frame's own work. True when `device.fast` changed, so the cap is to be applied again. */
  frame(device: Device, interval: number, work: number): boolean {
    if (this.state === 'done') return false;
    if (this.state === 'watch') {
      this.work.push(work);
      if (this.work.count < SETTLE_FRAMES || device.refreshHz <= 0) return false;
      if (device.refreshHz <= TRIAL_ABOVE_HZ) {
        this.state = 'done';
        return false;
      }
      if (!(this.work.p95 < HIGH_P95_MS)) {
        if (++this.looks >= LOOKS) this.state = 'done';
        this.work = new FrameTimer(SETTLE_FRAMES);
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
    this.frames++;
    if (interval > (LATE * 1000) / device.refreshHz) this.lates++;
    this.ms += interval;
    if (this.ms < (this.state === 'trial' ? TRIAL_MS : HEAT_MS) || this.frames < READ_FRAMES) return false;
    const late = this.lates > this.frames * LATE_SHARE;
    this.bad = late ? this.bad + 1 : 0;
    const drop = this.state === 'trial' ? late : this.bad >= BAD_READINGS;
    this.ms = 0;
    this.frames = 0;
    this.lates = 0;
    this.state = drop ? 'done' : 'held';
    if (this.state === 'held' && !late) this.bad = 0;
    if (drop) device.fast = false;
    return drop;
  }
}
