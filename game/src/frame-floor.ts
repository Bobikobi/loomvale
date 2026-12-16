/**
 * The steady-30 fallback ("a locked 30 beats an unstable 60", the owner 15.12, alignment crossing 16.12 row D41/G4). When the game cannot hold 60
 * - the p90 of the frame time over a rolling window of WINDOW_MS passes SLOW_P90_MS for SLOW_FOR_MS - it caps itself to a steady 30 and the dev overlay says so.
 * After a sustained calm (the 30 held, p90 within CALM_P90_MS, for the calm time) it tries 60 again; a try that fails again waits twice as long
 * (up to CALM_MAX_MS), so a device that cannot hold 60 does not flicker. A device that holds 60 never meets the cap: the governor only reads.
 * It touches no look: only how often a frame is drawn. Pure: the clock is the caller's (`now`, ms), so a test drives it with a fake one.
 *
 * `?fps=60` never caps, `?fps=30` is a steady 30 from the start, `?fps=auto` (the default) is the governor.
 */
import { percentile } from './device';

/** p90 of the frame time over the window above this means 60 is not held (a 16.7 ms frame with a margin of 3.3 ms). */
export const SLOW_P90_MS = 20;
/** How long the p90 must stay slow before the cap, and the rolling window it is read over (short, so a stutter of a second or two does not read slow for 5 s). */
export const SLOW_FOR_MS = 5000;
export const WINDOW_MS = 2000;
/** Under the 30 cap a frame is 33.3 ms: the 30 is held when the p90 stays within this. */
export const CALM_P90_MS = 36;
/** The first calm period before 60 is tried again, doubled after each try that fell back, up to CALM_MAX_MS. */
export const CALM_MS = 30_000;
export const CALM_MAX_MS = 240_000;
/** The p90 is recomputed once in this many frames. */
const READ_EVERY = 8;
/** 60 that has held this long after a try is a settled 60: the next fall back waits the first calm time again. */
const SETTLED_MS = 120_000;
/** A frame longer than this is a hidden tab or a stop, not the game's speed: it is not counted. */
export const STOP_MS = 250;

export type FpsMode = 'auto' | '60' | '30';

/** `?fps=60|30|auto` from a query string; anything else is auto. */
export function fpsMode(query: string): FpsMode {
  const v = new URLSearchParams(query).get('fps');
  return v === '60' || v === '30' ? v : 'auto';
}

export class FrameFloor {
  private frames: { at: number; ms: number }[] = [];
  private head = 0;
  private slowSince: number | undefined;
  private calmSince: number | undefined;
  private calmFor = CALM_MS;
  private triedAt: number | undefined;
  private on: boolean;

  constructor(readonly mode: FpsMode = 'auto') {
    this.on = mode === '30';
  }

  /** True while the game is held to a steady 30. */
  get capped(): boolean {
    return this.on;
  }

  private cached = 0;
  private since = 0;

  /** The p90 of the window as of the last read (it is recomputed every few frames, not every frame: the floor runs on the hot path of a device that is already struggling). */
  get p90(): number {
    return this.cached;
  }

  private read(): number {
    if (this.since++ % READ_EVERY === 0 || this.cached === 0) this.cached = percentile(this.frames.slice(this.head).map((f) => f.ms), 0.9);
    return this.cached;
  }

  /** What the overlay says about the floor. */
  get line(): string {
    if (this.mode === '60') return 'floor off (?fps=60)';
    if (this.mode === '30') return 'steady 30 (?fps=30)';
    return this.on ? `steady 30: 60 not held (p90 ${this.p90.toFixed(1)} ms), 60 tried again in ${Math.max(0, Math.ceil(this.untilRetry / 1000))} s` : `60 held (p90 ${this.p90.toFixed(1)} ms)`;
  }

  private untilRetry = 0;

  /** Feeds one frame time (ms) at the clock `now` (ms). Returns true when the cap changed (the caller then sets Phaser's limit). */
  push(ms: number, now: number): boolean {
    if (this.mode !== 'auto' || !Number.isFinite(ms) || ms <= 0) return false;
    if (ms > STOP_MS) {
      // a stop breaks the run: both timers start over
      this.slowSince = undefined;
      this.calmSince = undefined;
      return false;
    }
    this.frames.push({ at: now, ms });
    while (this.head < this.frames.length && this.frames[this.head]!.at < now - WINDOW_MS) this.head++;
    if (this.head > 512) {
      this.frames = this.frames.slice(this.head);
      this.head = 0;
    }
    const p90 = this.read();
    // the window is read only once it spans the whole period
    const full = this.frames.length - this.head > 0 && now - this.frames[this.head]!.at >= WINDOW_MS * 0.9;
    if (!this.on) {
      if (full && p90 > SLOW_P90_MS) {
        this.slowSince ??= now;
        if (now - this.slowSince >= SLOW_FOR_MS) return this.cap(now);
      } else this.slowSince = undefined;
      if (this.triedAt !== undefined && now - this.triedAt > SETTLED_MS && this.slowSince === undefined) this.calmFor = CALM_MS;
      return false;
    }
    this.untilRetry = this.calmSince === undefined ? this.calmFor : this.calmFor - (now - this.calmSince);
    if (full && p90 <= CALM_P90_MS) {
      this.calmSince ??= now;
      if (now - this.calmSince >= this.calmFor) return this.release(now);
    } else this.calmSince = undefined;
    return false;
  }

  private cap(now: number): boolean {
    // a 60 tried again that fell back within a minute doubles the wait
    if (this.triedAt !== undefined && now - this.triedAt < 60_000) this.calmFor = Math.min(CALM_MAX_MS, this.calmFor * 2);
    this.on = true;
    this.reset();
    return true;
  }

  private release(now: number): boolean {
    this.on = false;
    this.triedAt = now;
    this.reset();
    return true;
  }

  private reset(): void {
    this.frames = [];
    this.head = 0;
    this.slowSince = undefined;
    this.calmSince = undefined;
    this.cached = 0;
  }
}
