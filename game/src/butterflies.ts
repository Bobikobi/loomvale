/**
 * The meadow's butterflies (track #1307; the owner, 28.12: flat, and not at the camera's angle). In the air one is seen from its side: a tall wing over a short body, and
 * with the wings open that wing and a part of the other. At rest it is seen from above, its wings slowly opening and closing, on a flower, on a thing, or on her when she has
 * stood still a while; it goes the moment she moves. Pure and seeded: no Phaser, nothing allocated in a frame. Places are world px, heights world px over the ground row.
 */
import { BUTTERFLY_REST_DARKNESS } from './air-core';

/** One butterfly's kinds on the two kit sheets: closed, half open and open for each kind in flight, one cell each at rest. */
export const BUTTERFLY = {
  side: { ref: 'core/base-kit:props/air_butterfly_side', cell: [9, 9], poses: 3 },
  rest: { ref: 'core/base-kit:props/air_butterfly', cell: [9, 8] },
  kinds: 3,
} as const;

export const BUTTERFLY_FLIGHT = {
  /** world px a second over the ground: it never holds one pace, it swings about `pace` by `swing` of it */
  pace: 11,
  swing: 0.5,
  /** the ground is seen from 30 degrees: a way up or down the screen is half as long as the same way across */
  slant: 0.5,
  /** how fast it turns, radians a second: its own wandering, and toward a perch */
  wander: 2.1,
  homing: 3.2,
  /** how high it flies, world px */
  high: [6, 18],
  /** Wing-beats a second, slowest and fastest. The open share includes a short half-open pose at each end. */
  beat: [5, 8],
  open: 0.55,
  half: 0.12,
  /** how much the body rises on each beat */
  lift: 0.45,
  /** within this of its perch it sinks to it and slows, world px */
  near: 14,
  touch: 0.25,
  /** how long it flies before it looks for a perch, how long it sits, and how long it stays in all, ms */
  roam: [4000, 9000],
  sit: [3500, 8000],
  stay: [22000, 40000],
  fade: 900,
  /** how far it looks for a perch, world px */
  sight: 90,
} as const;

/** Her as a perch: she has stood still this long, one butterfly at a time, no sooner than `apart` after the last, and then only by this chance at each look round. */
export const BUTTERFLY_HER = { still: 6000, apart: 60000, chance: 0.35, start: 900 } as const;

/** It sits out rain from this share of it on, and a wind that leans this hard (wind.ts `k`). */
export const BUTTERFLY_SHELTER = { wet: 0.08, wind: 2 } as const;

/** At rest: how often the wings open and close, and the narrowest they get, a share of their width. */
export const BUTTERFLY_FLUTTER = { hz: 0.55, min: 0.34 } as const;

/** Told on the scene's events when one comes to rest on her (its place), so a move of the body can answer it. */
export const BUTTERFLY_ON_HER = 'butterfly-rests-on-her';

/** Somewhere to sit: the point, and the ground row it stands on. */
export interface Perch {
  x: number;
  y: number;
  ground: number;
}

/** What the butterflies read of her: the point one sits at, her ground row, which way she faces, and since when she has stood still (ms): now, while she does anything. */
export interface HerPerch extends Perch {
  facing: string;
  stillSince: number;
}

export interface ButterflyNow {
  time: number;
  /** the ones in the air leave and none is born: dusk, the night, or a land with no meadow in view */
  day: boolean;
  /** a place over the meadow in view; undefined where there is none */
  spot: (() => readonly [number, number]) | undefined;
  perches: readonly Perch[];
  her: HerPerch | undefined;
  wet: number;
  wind: number;
  view: { x: number; y: number; width: number; height: number };
}

export interface Butterfly {
  live: boolean;
  kind: number;
  resting: boolean;
  /** the point of the ground under it, and how high over it */
  x: number;
  ground: number;
  high: number;
  /** where it is drawn, and the ground row it sorts by: whole px in flight, over its perch once it is near it */
  y: number;
  row: number;
  heading: number;
  left: boolean;
  /** phase of its wing-beat, then the flight pose (closed, half open, open); at rest, how wide the wings are */
  beat: number;
  pose: 0 | 1 | 2;
  wide: number;
  alpha: number;
  /** its own pace and turn of the wandering */
  own: number;
  hover: number;
  born: number;
  until: number;
  /** when it next looks for a perch, or leaves the one it sits on */
  next: number;
  leaving: number;
  startled: number;
  on: Perch | undefined;
  onHer: boolean;
}

/** just over what stands on the same row */
const OVER = 0.02;

const between = (rng: () => number, [lo, hi]: readonly [number, number]): number => lo + rng() * (hi - lo);
/** the shorter way round from one heading to another */
const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Butterflies {
  readonly all: Butterfly[] = [];
  private last = -1;
  private nextBirth = 0;
  private herNext = 0;
  private facing = '';
  private searched = false;

  constructor(
    readonly rate: { every: number; cap: number },
    private readonly rng: () => number,
    private readonly restsOnHer: (b: Butterfly) => void = () => {},
  ) {
    for (let i = 0; i < rate.cap; i++) {
      this.all.push({ live: false, kind: 0, resting: false, x: 0, ground: 0, high: 0, y: 0, row: 0, heading: 0, left: false, beat: 0, pose: 0, wide: 1, alpha: 0, own: 0, hover: 0, born: 0, until: 0, next: 0, leaving: 0, startled: -Infinity, on: undefined, onHer: false });
    }
  }

  step(now: ButterflyNow): void {
    const { time, her } = now;
    // a frame that came late moves them no further than a slow one, so none jumps
    const dt = this.last < 0 ? 0 : Math.min(50, Math.max(0, time - this.last)) / 1000;
    this.last = time;
    const turned = !!her && her.facing !== this.facing;
    if (her) this.facing = her.facing;
    const herStill = !!her && !turned && time - her.stillSince >= BUTTERFLY_HER.still;
    const shelter = now.wet >= BUTTERFLY_SHELTER.wet || now.wind >= BUTTERFLY_SHELTER.wind;
    this.searched = false;
    for (const b of this.all) if (b.live) this.move(b, now, dt, herStill, shelter);
    if (!now.day || !now.spot || shelter || time < this.nextBirth) return;
    const b = this.free();
    if (!b) return;
    this.nextBirth = time + this.rate.every;
    this.birth(b, now.spot(), time);
  }

  private free(): Butterfly | undefined {
    for (const b of this.all) if (!b.live) return b;
    return undefined;
  }

  /** whether one of them sits on this perch or is on its way there */
  private taken(p: Perch): boolean {
    for (const b of this.all) if (b.live && b.on === p) return true;
    return false;
  }

  private birth(b: Butterfly, [x, y]: readonly [number, number], time: number): void {
    const { rng } = this;
    b.live = true;
    b.kind = Math.floor(rng() * BUTTERFLY.kinds);
    b.resting = b.onHer = false;
    b.on = undefined;
    b.hover = b.high = between(rng, BUTTERFLY_FLIGHT.high);
    b.x = x;
    b.ground = y + b.high;
    b.y = y;
    b.row = Math.round(b.ground) + OVER;
    b.heading = rng() * Math.PI * 2;
    b.left = Math.cos(b.heading) < 0;
    b.beat = rng();
    b.own = rng() * 100;
    b.alpha = 0;
    b.born = time;
    b.until = time + between(rng, BUTTERFLY_FLIGHT.stay);
    b.next = time + between(rng, BUTTERFLY_FLIGHT.roam);
    b.leaving = 0;
    b.startled = -Infinity;
  }

  private move(b: Butterfly, now: ButterflyNow, dt: number, herStill: boolean, shelter: boolean): void {
    const { time, view } = now;
    if (!b.leaving && (!now.day || time >= b.until)) b.leaving = time;
    const out = b.x < view.x - 24 || b.x > view.x + view.width + 24 || b.y < view.y - 24 || b.ground > view.y + view.height + 48;
    const gone = b.leaving ? 1 - (time - b.leaving) / BUTTERFLY_FLIGHT.fade : 1;
    if (out || gone <= 0) {
      b.live = false;
      return;
    }
    b.alpha = Math.min(1, (time - b.born) / BUTTERFLY_FLIGHT.fade) * gone * (1 - now.wet);
    // she moved, turned or set to work: off her, or away from the way to her
    if (b.onHer && !herStill) this.off(b, time, b.resting);
    if (b.resting) {
      if (b.leaving || (time >= b.next && !shelter)) this.off(b, time, false);
      else return this.sit(b, time);
    }
    if (shelter && !b.on) b.next = Math.min(b.next, time + 1500);
    // Leave the other due butterflies' times as they are, so they can look on the following frames.
    if (!this.searched && !b.on && !b.leaving && time >= b.next) {
      this.searched = true;
      this.seek(b, now, herStill && !shelter);
    }
    this.fly(b, time, dt);
  }

  /** up from its perch, or no longer on its way to one */
  private off(b: Butterfly, time: number, startled: boolean): void {
    if (b.resting) {
      b.heading = -Math.PI / 2 + (this.rng() - 0.5) * 2.4;
      b.beat = 0;
    }
    if (startled) b.startled = time;
    b.resting = b.onHer = false;
    b.on = undefined;
    b.hover = between(this.rng, BUTTERFLY_FLIGHT.high);
    b.next = time + between(this.rng, BUTTERFLY_FLIGHT.roam);
  }

  /** looks round for somewhere to sit: her, seldom, else one of the perches in sight, or it flies on */
  private seek(b: Butterfly, { time, perches, her }: ButterflyNow, herStill: boolean): void {
    b.next = time + 1500;
    const sight = BUTTERFLY_FLIGHT.sight;
    if (her && herStill && time >= this.herNext && !this.taken(her) && Math.hypot(her.x - b.x, her.ground - b.ground) < sight && this.rng() < BUTTERFLY_HER.chance) {
      b.on = her;
      b.onHer = true;
      return;
    }
    // one of those in sight, each as likely, read once with no list made
    let seen = 0;
    for (const p of perches) {
      if (Math.hypot(p.x - b.x, p.ground - b.ground) >= sight || this.taken(p)) continue;
      if (this.rng() * ++seen < 1) b.on = p;
    }
  }

  private sit(b: Butterfly, time: number): void {
    b.wide = BUTTERFLY_FLUTTER.min + (1 - BUTTERFLY_FLUTTER.min) * (0.5 + 0.5 * Math.cos(((time / 1000) * BUTTERFLY_FLUTTER.hz + b.own) * Math.PI * 2));
  }

  private fly(b: Butterfly, time: number, dt: number): void {
    const F = BUTTERFLY_FLIGHT;
    const t = time / 1000 + b.own;
    const start = Math.max(0, 1 - (time - b.startled) / BUTTERFLY_HER.start);
    let near = 1;
    b.heading += (0.6 * Math.sin(t * 1.7) + 0.4 * Math.sin(t * 4.3 + b.own)) * F.wander * dt;
    if (b.on) {
      const dx = b.on.x - b.x;
      const dy = b.on.ground - b.ground;
      const far = Math.hypot(dx, dy);
      near = Math.min(1, far / F.near);
      // the nearer it is the straighter it goes, so it comes down and does not circle
      b.heading += turnTo(b.heading, Math.atan2(dy / F.slant, dx)) * Math.min(1, (F.homing + 12 * (1 - near)) * dt);
      if (far < F.touch && Math.abs(b.y - b.on.y) < F.touch) return this.land(b, time);
    }
    const pace = F.pace * (1 + F.swing * (0.6 * Math.sin(t * 2.3) + 0.4 * Math.sin(t * 5.9))) * (0.2 + 0.8 * near) * (1 + 1.6 * start);
    b.x += Math.cos(b.heading) * pace * dt;
    b.ground += Math.sin(b.heading) * pace * F.slant * dt;
    if (b.on) {
      // the last of the way is drawn in, so it comes down on the point and never beside it
      const pull = (1 - near) * Math.min(1, 4 * dt);
      b.x += (b.on.x - b.x) * pull;
      b.ground += (b.on.ground - b.ground) * pull;
    }
    const perched = b.on ? b.on.ground - b.on.y : 0;
    const want = perched + (b.hover - perched) * (b.on ? near : 1);
    b.high += (want - b.high) * Math.min(1, (b.on ? 5 : 1.6 + 3 * start) * dt);
    b.beat += (F.beat[0] + (F.beat[1] - F.beat[0]) * (0.5 + 0.5 * Math.sin(t * 0.9)) + 3 * start) * dt;
    const wrapped = b.beat >= 1;
    if (wrapped) b.beat %= 1;
    const closed = 1 - F.open;
    if (b.beat <= closed) b.pose = 0;
    else if (b.beat < closed + F.half || b.beat >= 1 - F.half) b.pose = 1;
    else b.pose = 2;
    // It turns over at the start of a beat with wings closed, while flying across the screen.
    if (wrapped && b.pose === 0 && Math.abs(Math.cos(b.heading)) > 0.2) b.left = Math.cos(b.heading) < 0;
    b.row = b.on && near < 1 ? Math.max(Math.round(b.ground), b.on.ground) + OVER : Math.round(b.ground) + OVER;
    b.y = b.ground - b.high - F.lift * near * Math.sin(b.beat * Math.PI * 2);
  }

  private land(b: Butterfly, time: number): void {
    const p = b.on!;
    b.x = p.x;
    b.y = p.y;
    b.ground = p.ground;
    b.high = p.ground - p.y;
    b.row = p.ground + OVER;
    b.resting = true;
    b.next = time + between(this.rng, BUTTERFLY_FLIGHT.sit);
    this.sit(b, time);
    if (!b.onHer) return;
    this.herNext = time + BUTTERFLY_HER.apart;
    this.restsOnHer(b);
  }
}

/** Whether the hour gives butterflies: they are gone before dusk, long before the first firefly. */
export const butterflyHour = (darkness: number): boolean => darkness < BUTTERFLY_REST_DARKNESS;
