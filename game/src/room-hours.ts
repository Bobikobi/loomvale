import type { RoomBox, Share } from './room-shade';

type Point = readonly [number, number];
type Window = Readonly<{ x: number; y: number }>;

const MORNING = { minute: 390, tint: [0.80, 0.83, 1.02], colour: [0.9, 0.85, 0.7], power: 0.55, slide: 27, down: 28, height: 16, lean: 25 };
const NOON = { minute: 780, tint: [1, 1, 1], colour: [0.9, 0.85, 0.65], power: 0.5, slide: 1.5, down: 23, height: 12, lean: 1.2 };
const EVENING = { minute: 1080, tint: [0.96, 0.83, 0.70], colour: [1, 0.68, 0.35], power: 0.6, slide: -6, down: 28, height: 15, lean: -20 };
const WIDTH = 18;
const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const smooth = (n: number): number => n * n * (3 - 2 * n);
const mix = (a: number, b: number, t: number): number => a * (1 - t) + b * t;

export interface HourLight {
  tint: Share;
  colour: Share;
  power: number;
  day: number;
  corners: readonly [Point, Point, Point, Point];
}

export function roomHour(minute: number, floor: RoomBox, window: Window | undefined, sun: number, night: number, cellar = false): HourLight | undefined {
  const day = sun * (1 - night);
  if (!window || cellar || day <= 0) return undefined;
  const [a, b] = minute <= NOON.minute ? [MORNING, NOON] : [NOON, EVENING];
  const t = smooth(clamp((minute - a.minute) / (b.minute - a.minute), 0, 1));
  const colour = (i: number): number => mix(a.colour[i]!, b.colour[i]!, t);
  const tint = (i: number): number => mix(1, mix(a.tint[i]!, b.tint[i]!, t), day);
  // Fit the whole sweep by moving its anchor inward at side windows.
  const x = clamp(window.x, floor.x + WIDTH / 2 - EVENING.slide - EVENING.lean / 2,
    floor.x + floor.w - WIDTH / 2 - MORNING.slide - MORNING.lean / 2);
  const lean = mix(a.lean, b.lean, t);
  const h = mix(a.height, b.height, t);
  const left = x + mix(a.slide, b.slide, t) - (WIDTH + lean) / 2;
  const top = clamp(window.y + mix(a.down, b.down, t), floor.y, floor.y + floor.h - h);
  return {
    tint: [tint(0), tint(1), tint(2)], colour: [colour(0), colour(1), colour(2)],
    power: mix(a.power, b.power, t) * day, day,
    corners: [[left, top], [left + WIDTH, top], [left + WIDTH + lean, top + h], [left + lean, top + h]],
  };
}

/** Keep the approved channel proportions within the multiply blend's white. */
export function roomTint(tint: Share): Share {
  const max = Math.max(1, ...tint);
  return [tint[0] / max, tint[1] / max, tint[2] / max];
}

/** The same feathered four panes for the floor picture and the person's soles. */
export function paneMask(u: number, v: number): number {
  const edge = (n: number): number => smooth(clamp((Math.min(n, 0.5 - n) - 0.024) / 0.07, 0, 1));
  return Math.max(edge(u), edge(u - 0.5)) * Math.max(edge(v), edge(v - 0.5));
}

export function personDay(look: HourLight | undefined, x: number, y: number): number {
  if (!look) return 1;
  const [[left, top], [right], , [bottom, low]] = look.corners;
  const v = (y - top) / (low - top);
  const u = (x - mix(left, bottom, v)) / (right - left);
  // Reserve a little daylight headroom for the patch within the existing skin cap.
  return 1 - 0.12 * look.day * (1 - paneMask(u, v) * Math.min(1, look.power / look.day / 0.6));
}

export class RoomHour {
  look?: HourLight;
  private minute = -1;
  private day = 0;

  constructor(private readonly floor: RoomBox, private readonly window: Window) {}

  /** Return true only when the draws need new values. */
  step(minute: number, sun: number, night: number): boolean {
    const day = Math.round(sun * (1 - night) * 256) / 256;
    const at = clamp(minute, MORNING.minute, EVENING.minute);
    if (this.day === day && (!day || this.minute === at)) return false;
    this.day = day;
    this.minute = at;
    this.look = roomHour(at, this.floor, this.window, day, 0);
    return true;
  }
}
