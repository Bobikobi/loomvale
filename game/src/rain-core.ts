/**
 * The painted page's rain, pure half (track #1307, "rain with scenery-only wetness", step 1). The classic door's emitters (world.ts `buildRain`) are 16 px particles and stay cut
 * on the painted page (idle-air.ts); the rain here is a medium like the rest of the painted air (DECISIONS 2026-12-12, 2026-12-13): fine streaks drawn at the screen's pixels,
 * and the marks the drops leave on the ground by its kind, in the classic's art pixels and counts (rain.ts). This file holds what a drop is, where it lands, when and where a mark
 * is made, and how the strength and the lean ease; painted-rain.ts puts it on the screen. Nothing here allocates in a frame: the drops and the marks are slots made once and reused.
 *
 * A drop falls along a line that leans with the wind to a landing point chosen at birth, on one of three depth bands (the screen's thirds: the camera looks down the valley, so
 * higher up is farther): the far band is denser, shorter, slower and fainter. Distances in world px, times in ms; `zoom` is screen px a world px, so lengths and speeds are
 * written in screen px and read the same at any camera.
 */
import { LANDINGS, LANDING_PER_DROP, RAIN_DENSITY, RAIN_LIFE, RAIN_SLANT, MARK_LIFE, type Landing } from './rain';
import { WIND_NONE } from './wind';

/** the lean at the valley's own wind: screen px it moves sideways for each one it falls (the classic's slant) */
export const BASE_LEAN = 1 / RAIN_SLANT;
/** how fast the lean follows the wind's turn (per ms): a turn from one side to the other passes the vertical in about two seconds, never all streaks at one frame */
export const LEAN_RATE = 0.00035;
/** how fast the strength follows the day's (per ms): a rain comes in and goes out over about four seconds */
export const EASE_MS = 4000;
/** the rain's drops landing inside a full 1920 x 1080 screen at full strength and the high preset (the classic's view of about 100, made finer and more of them: a streak is a quarter of the classic's size on this camera; the manager, 19.12: 450 to 500, the extra in the far band) */
export const SCREEN_DROPS = 480;
/** the screen the count is told for, in screen px */
export const SCREEN_AREA = 1920 * 1080;
/** the share of a landing that leaves a mark, so the marks a second keep the classic's count however many streaks are drawn (the classic's drops over its own view, against this screen's) */
export const MARK_CHANCE = (LANDING_PER_DROP * RAIN_DENSITY * 160 * 90) / SCREEN_DROPS;
/** the drops alive at most (the landings spread past the view hold more than the view's own count), the marks alive at most, and a drop's life spread: no two drops fall in step */
export const DROPS_MAX = 900;
export const MARKS_MAX = 260;
/** stone and earth take this many times the classic's marks (the manager, 19.12: hard to see at noon), and their mark is gone in under a third of a second; water and grass keep the classic's count and life */
export const WET_BOOST = 2;
export const WET_LIFE = 300;
export const LIFE_SPREAD = 0.15;
/** how far past the sides and the foot of the view a drop may land, as a share of the view's height */
const PAD = 0.15;
/** the share of its life a drop shows in, from nothing, so one born in the air does not pop */
export const FADE_IN = 0.2;

/** One depth band: the screen's third it lands in and what a drop of it looks like. Far is first. */
export interface Band {
  /** its share of the drops */
  share: number;
  /** opacity at its head, length and width as a share of the streak texture, and fall speed in screen px a second */
  alpha: number;
  length: number;
  width: number;
  speed: number;
}

export const BANDS: readonly [Band, Band, Band] = [
  { share: 0.56, alpha: 0.34, length: 0.32, width: 0.6, speed: 900 },
  { share: 0.28, alpha: 0.64, length: 0.62, width: 0.85, speed: 1300 },
  { share: 0.16, alpha: 0.92, length: 0.95, width: 1, speed: 1800 },
];

/** the texture's streak length in screen px (a drop of the near band is `length` of it) */
export const STREAK_PX = 64;

export interface Drop {
  live: boolean;
  born: number;
  life: number;
  /** its landing point, world px */
  x: number;
  y: number;
  band: number;
  /** the draw at birth that says whether it leaves a mark where it lands, once the ground is known: a mark if it is under the kind's chance (0 to 1) */
  roll: number;
  /** 0 to 1, its own share of the band's opacity */
  gain: number;
}

export interface Mark {
  live: boolean;
  born: number;
  x: number;
  y: number;
  /** an index of LANDINGS */
  kind: number;
}

export interface RainFrame {
  /** ms on the scene's clock */
  now: number;
  /** the camera's view, world px, and its zoom (screen px a world px) */
  view: { x: number; y: number; width: number; height: number };
  zoom: number;
  /** the strength asked for, 0 (none, or in a room) to 1 (the card's full look; a card may ask for more, up to 1.5): the preset's share is in it */
  target: number;
  /** the wind field's x at this hour (wind.ts) */
  windX: number;
}

/** The lean a wind's x gives: the valley's own wind at the classic's slant, none in no wind, the other way against it, and never more than a lean of 1 to 3. Smooth in `windX`. */
export function leanOf(windX: number): number {
  return BASE_LEAN * Math.max(-1, Math.min(1, windX / WIND_NONE[0]));
}

/** `now` moved toward `goal` by at most `step`: passes every value between, so a turn of the wind is a swing of the lean through the vertical and not a flip. */
export function toward(now: number, goal: number, step: number): number {
  return Math.abs(goal - now) <= step ? goal : now + Math.sign(goal - now) * step;
}

/** Drops alive over a view of `area` screen px at strength `level`. */
export function dropsFor(area: number, level: number): number {
  return Math.min(DROPS_MAX, Math.round((area / SCREEN_AREA) * SCREEN_DROPS * Math.max(0, level)));
}

/** The band a share (0 to 1) of the drops falls in. */
export function bandOf(u: number): number {
  let acc = 0;
  for (let i = 0; i < BANDS.length; i++) {
    acc += BANDS[i]!.share;
    if (u < acc) return i;
  }
  return BANDS.length - 1;
}

/** Where a drop is at `now`, written into `out` (nothing allocated): its head, its opacity and its band's look. False once it has landed. */
export interface DropNow {
  x: number;
  y: number;
  alpha: number;
  band: number;
}

export const newDropNow = (): DropNow => ({ x: 0, y: 0, alpha: 0, band: 0 });

/** `lean`: screen px sideways for each one down. A drop falls along (lean, 1) / hypot to its landing point, its head is `remaining` of the way there. */
export function dropInto(out: DropNow, d: Drop, now: number, zoom: number, lean: number): boolean {
  const u = (now - d.born) / d.life;
  if (u < 0 || u >= 1) return false;
  const b = BANDS[d.band]!;
  const run = (b.speed * d.life) / 1000 / zoom;
  const k = run * (1 - u) / Math.hypot(lean, 1);
  out.x = d.x - lean * k;
  out.y = d.y - k;
  out.alpha = b.alpha * d.gain * Math.min(1, u / FADE_IN);
  out.band = d.band;
  return true;
}

/** Whether a kind is hard ground, which takes the wet mark (stone and earth). */
const wet = (kind: Landing): boolean => kind === 'ring' || kind === 'dimple';

/** The share of landings on this kind that leave a mark. */
export function markChance(kind: Landing): number {
  return MARK_CHANCE * (wet(kind) ? WET_BOOST : 1);
}

/** How long the mark of kind index `kind` (of LANDINGS) lasts, ms. */
export function markLife(kind: number): number {
  return wet(LANDINGS[kind]!) ? WET_LIFE : MARK_LIFE;
}

/** The ground kind at a world point, if a drop leaves a mark there. */
export type KindAt = (x: number, y: number) => Landing | undefined;

/**
 * The rain over a view: drops in reused slots, born at the rate that keeps the count the strength asks for, a mark made where a drop lands on a ground that takes one and that
 * nothing stands over (a roof, a wall face, a crown: `covered`), the strength and the lean easing toward the day's.
 */
export class RainField {
  readonly drops: Drop[] = Array.from({ length: DROPS_MAX }, () => ({ live: false, born: 0, life: 0, x: 0, y: 0, band: 0, roll: 1, gain: 1 }));
  readonly marks: Mark[] = Array.from({ length: MARKS_MAX }, () => ({ live: false, born: 0, x: 0, y: 0, kind: 0 }));
  /** the strength and the lean now */
  level = 0;
  lean = BASE_LEAN;
  private last = -1;
  private owed = 0;
  private markCursor = 0;
  /** the marks made since it began (the proof rigs count by it) */
  marksMade = 0;
  private leanSet = false;
  private seen: RainFrame['view'] = { x: 0, y: 0, width: 0, height: 0 };

  constructor(
    private readonly rng: () => number,
    private readonly kindAt: KindAt,
    /** whether a piece stands over the world point (painted.ts `standsOver`, with a ground row of 0: anything drawn over the ground) */
    private readonly covered: (x: number, y: number) => boolean,
  ) {}

  /** Whether any drop or mark is still on the screen. */
  get busy(): boolean {
    if (this.level > 0) return true;
    for (const d of this.drops) if (d.live) return true;
    for (const m of this.marks) if (m.live) return true;
    return false;
  }

  step(f: RainFrame): void {
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(100, f.now - this.last));
    this.last = f.now;
    this.seen = f.view;
    const goal = leanOf(f.windX);
    // the first frame takes the wind as it is: only a turn eases
    if (!this.leanSet) {
      this.lean = goal;
      this.leanSet = true;
    } else this.lean = toward(this.lean, goal, LEAN_RATE * dt);
    this.level = toward(this.level, Math.max(0, Math.min(1.5, f.target)), dt / EASE_MS);
    for (const d of this.drops) if (d.live && f.now - d.born >= d.life) this.land(d);
    for (const m of this.marks) if (m.live && f.now - m.born >= markLife(m.kind)) m.live = false;
    // a camera with no view yet (the first frame of a scene) holds nothing
    if (!(f.view.width > 0 && f.view.height > 0 && f.zoom > 0)) return;
    // the landings are spread past the sides and the foot (see `born`), so more are born than the view holds: the count is told for the landings inside it
    const pad = f.view.height * PAD;
    const inside = (f.view.width / (f.view.width + 2 * pad)) * (1 - (BANDS[2].share * pad) / (f.view.height / 3 + pad));
    const alive = dropsFor((f.view.width * f.view.height * f.zoom * f.zoom) / inside, this.level);
    this.owed = Math.min(this.owed + (dt * alive) / RAIN_LIFE, alive + 1);
    while (this.owed >= 1) {
      this.owed -= 1;
      if (!this.born(f)) {
        this.owed = 0;
        break;
      }
    }
  }

  private born(f: RainFrame): boolean {
    // the first free slot, so the pool of images stays as small as the most drops that were ever in the air together
    let slot: Drop | undefined;
    for (let i = 0; i < this.drops.length; i++) {
      if (!this.drops[i]!.live) {
        slot = this.drops[i];
        break;
      }
    }
    if (!slot) return false;
    const rng = this.rng;
    const { view } = f;
    const band = bandOf(rng());
    // the screen's thirds, far (up) first; the landing is spread past the sides and the foot so a leaning streak crosses the corners as thickly as the middle
    const pad = view.height * PAD;
    const top = view.y + (view.height * band) / 3;
    slot.live = true;
    slot.born = f.now;
    slot.life = RAIN_LIFE * (1 - LIFE_SPREAD + rng() * 2 * LIFE_SPREAD);
    slot.x = view.x - pad + rng() * (view.width + 2 * pad);
    slot.y = top + rng() * (view.height / 3 + (band === 2 ? pad : 0));
    slot.band = band;
    slot.gain = 0.75 + rng() * 0.25;
    slot.roll = rng();
    return true;
  }

  private inView(x: number, y: number): boolean {
    const v = this.seen;
    return x >= v.x && y >= v.y && x < v.x + v.width && y < v.y + v.height;
  }

  /** The drop's end: a mark where the ground takes one and nothing stands over it, inside the view. */
  private land(d: Drop): void {
    d.live = false;
    if (d.roll >= MARK_CHANCE * WET_BOOST || !this.inView(d.x, d.y)) return;
    const kind = this.kindAt(d.x, d.y);
    if (!kind || d.roll >= markChance(kind) || this.covered(d.x, d.y)) return;
    // the first free slot, or the oldest's when all are taken
    let at = this.markCursor;
    for (let i = 0; i < this.marks.length; i++) {
      if (!this.marks[i]!.live) {
        at = i;
        break;
      }
    }
    const m = this.marks[at]!;
    this.markCursor = (at + 1) % this.marks.length;
    this.marksMade++;
    m.live = true;
    m.born = d.born + d.life;
    m.x = d.x;
    m.y = d.y;
    m.kind = LANDINGS.indexOf(kind);
  }
}
