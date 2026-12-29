/**
 * The painted page's rain, pure half (track #1307, "rain with scenery-only wetness", step 1). The classic door's emitters (world.ts `buildRain`) are 16 px particles and stay cut
 * on the painted page (idle-air.ts); the rain here is a medium like the rest of the painted air (DECISIONS 2026-12-12, 2026-12-13): fine streaks drawn at the screen's pixels,
 * and the marks the drops leave on the ground by its kind, in the classic's art pixels and counts (rain.ts). This file holds what a drop is, where it lands, when and where a mark
 * is made, and how the strength and the lean ease; painted-rain.ts puts it on the screen. Nothing here allocates in a frame: the drops and the marks are slots made once and reused.
 *
 * A drop falls along a line that leans with the wind to a landing point chosen at birth. Each drop has its own size (a truncated exponential, as real rain's), and the size sets its fall
 * speed (the Atlas fit to the Gunn-Kinzer measurements), its streak's length, width and strength and the mark it leaves; its fall height, lean and life are drawn per drop and the drops
 * are born as a Poisson stream, so nothing falls in step (the owner, 21.12: too fast, too coarse, no randomness in size, pace or hits). Distances in world px, times in ms. Numbers
 * written "ref" are screen px at the reference view (3 screen px an art px, `REF_ZOOM` screen px a world px, 86 px a metre) and grow with the camera's zoom, so rain reads the same
 * size against the world at any zoom. Its numbers are in `RAIN_LOOK`: the one place a look is moved.
 */
import { LANDINGS, type Landing } from './rain';
import { windSample, type WindAt } from './wind-field';

/** how fast the strength follows the day's (per ms): a rain comes in and goes out over about four seconds */
export const EASE_MS = 4000;
/** screen px a world px at the reference view (3 screen px an art px, 4 art px a world px) */
export const REF_ZOOM = 12;
/**
 * The lean, by the wind a blade of grass feels where the drop lands (wind-field.ts: about 0.1 between a calm day's gusts, 0.45 as a storm comes in, 0.75 in its middle and 1.05 in its gusts, as
 * read off a film of the valley). A drop goes with the wind it falls through: 6 degrees off the vertical in still air, 28 as the storm comes in, 47 in its middle and 58 in a gust, never past 61
 * (the owner, 29.12: the rain's slant and pace must be the grass's wind; it stood at 24 degrees over grass laid flat).
 */
export const LEAN = { slack: 0.95, taut: 0.6, most: 1.8 } as const;
/**
 * How much faster a drop comes down where the wind blows hard, by the strength a blade feels there: 1.1 times its own speed between a calm day's gusts, 1.45 as a storm comes in, 1.75 in its middle,
 * twice in a gust, never past `most` (the owner, 29.12: the fall did not quicken with the wind). The slant's longer way comes on top, so along its line a gust's drop goes nearly four times as fast.
 */
export const PACE = { gain: 1, most: 2.2 } as const;
/** how much thicker the rain falls where a gust passes, and thinner between two: a share of the count */
export const GUST_DENSITY = 0.55;
/** how fast the mean lean and the mean pace follow the drops born, a share a drop */
const LEAN_FOLLOW = 0.02;
/** the screen the count is told for, in screen px */
export const SCREEN_AREA = 1920 * 1080;

/**
 * The look, in one place (the lever the owner's side-by-side moves). Physical anchors: a 1.75 m figure is 150 screen px, so a metre of height is 86 px; fall speed is the Atlas fit
 * Vt = 9.65 - 10.3 exp(-0.6 D) (D in mm) to the Gunn-Kinzer data, read 1.25 times so it reads; drop sizes follow an exponential law with its large ones rare.
 */
export const RAIN_LOOK = {
  /** the drops whose landing is inside a full 1920 x 1080 screen at full strength (500 to 700) */
  screenDrops: 600,
  pxPerMetre: 86,
  /** the speed the eye is given for the physical one */
  speedRead: 1.25,
  /** the streak's length is the speed times this, ms (today's mean length of 32 px at a drop of about 1 mm) */
  streakMs: 75,
  /** the drop's size range in mm and the rate of its exponential (per mm) */
  sizeMin: 0.6,
  sizeMax: 1.8,
  sizeRate: 1.5,
  /** the height a drop is seen to fall from above its landing, metres: a roof, a crown */
  fallMin: 2.5,
  fallMax: 4.5,
  /** each drop's own lean is the wind's times 1 plus or minus this */
  leanSpread: 0.12,
  /** the streak's width scale on its 4 px texture, for the smallest and the largest drop (a 1 px core to a 1.4 px one) */
  widthMin: 0.45,
  widthMax: 0.5,
  /** the streak's opacity (a share of the texture's own) for the smallest and the largest drop, and the far edge's share of the near's */
  alphaMin: 0.45,
  alphaMax: 0.62,
  farAlpha: 0.8,
  /** by day the streak's colour is lifted this far toward white, a light core that holds over pale stone; at night not (the owner, 22.12). How dense, strong and wide the rain is stands in rain-scale.ts */
  dayLight: 0.8,
} as const;

/** the drop's own size, mm, from a draw (0 to 1): a truncated exponential, many small and few large */
export function sizeOf(u: number): number {
  const L = RAIN_LOOK;
  const top = 1 - Math.exp(-L.sizeRate * (L.sizeMax - L.sizeMin));
  return L.sizeMin - Math.log(1 - u * top) / L.sizeRate;
}

/** a drop's share of the size range, 0 (smallest) to 1 (largest) */
export const sizeShare = (mm: number): number => (mm - RAIN_LOOK.sizeMin) / (RAIN_LOOK.sizeMax - RAIN_LOOK.sizeMin);

/** the physical fall speed of a drop of `mm`, m/s (the Atlas fit to the Gunn-Kinzer data, valid 0.5 to 5 mm) */
export const fallMps = (mm: number): number => 9.65 - 10.3 * Math.exp(-0.6 * mm);

/** a drop's speed on the reference screen, px a second */
export const speedOf = (mm: number): number => fallMps(mm) * RAIN_LOOK.pxPerMetre * RAIN_LOOK.speedRead;

/** the mean time a drop is in the air, ms (over its size and its fall height): what the birth rate is told by */
function meanLife(): number {
  const L = RAIN_LOOK;
  let sum = 0;
  const N = 32;
  for (let i = 0; i < N; i++) {
    const mm = sizeOf((i + 0.5) / N);
    sum += (((L.fallMin + L.fallMax) / 2) * L.pxPerMetre * 1000) / speedOf(mm);
  }
  return sum / N;
}
export const MEAN_LIFE = meanLife();
/** how long the streak takes to run into its landing point after its head is there, ms */
export const TAIL_MS = RAIN_LOOK.streakMs;
/**
 * The drops the pool holds, the drops a view asks for at most (a little under it: a pool with no free slot loses births, and the rain would thin in pulses), and the marks alive at most.
 * A full screen's downpour asks for just under ALIVE_MAX, the landings spread past its sides with it.
 */
export const DROPS_MAX = 2300;
export const ALIVE_MAX = 2150;
export const MARKS_MAX = 450;
export const SCREEN_DROPS = RAIN_LOOK.screenDrops;
/** the landings a second inside a full screen at full strength */
export const LANDINGS_PER_S = (SCREEN_DROPS / (MEAN_LIFE + TAIL_MS)) * 1000;
/** how far past the sides of the view a drop may land, as a share of the view's height; the foot's is the longest fall (it is seen coming from above) */
const PAD = 0.15;
/** the share of its life a drop shows in, from nothing, so one born in the air does not pop */
export const FADE_IN = 0.2;

/**
 * Marks a second at full strength inside a full screen, per ground kind. Water keeps the classic's rate on the painted page, stone takes 0.7 of the stone-and-earth rate (its mark is a
 * small flick now), earth half, and grass almost none: the leaf takes the drop (the owner, 21.12: little or nothing on grass).
 */
export const MARK_RATE: Readonly<Record<Landing, number>> = { ripple: 168, ring: 235, dimple: 168, drop: 25 };
/** the share of landings on a kind that leaves a mark: the rate over the landing rate, so the marks a second hold however long a drop is in the air */
export const markChance = (kind: Landing): number => MARK_RATE[kind] / LANDINGS_PER_S;
const MAX_CHANCE = Math.max(...Object.values(MARK_RATE)) / LANDINGS_PER_S;

/** a mark's size class from the drop's size share: 0 small, 1 middling, 2 large */
export const sizeClass = (share: number): number => (share < 0.34 ? 0 : share < 0.67 ? 1 : 2);

/** a mark's life by kind (an index of LANDINGS) and size class, ms: a ring on water grows over about 0.5 to 0.9 s, a flick on stone is gone in 0.2 s and its damp spot in 0.5, and so on */
const MARK_MS: Readonly<Record<Landing, readonly [number, number, number]>> = {
  ripple: [560, 700, 820],
  ring: [380, 450, 500],
  dimple: [320, 400, 480],
  drop: [100, 110, 120],
};
/** each mark's own life is its base times 1 plus or minus this */
export const SPAN_SPREAD = 0.15;
/** a mark begins this long after its streak's head reaches the ground, at most (ms) */
export const PHASE_MS = 40;
export const markBase = (kind: number, size: number): number => MARK_MS[LANDINGS[kind]!][size]!;

export interface Drop {
  live: boolean;
  born: number;
  /** ms from birth to the head's landing */
  life: number;
  /** its landing point, world px */
  x: number;
  y: number;
  /** the size in mm; its share of the range */
  size: number;
  /** reference px a second, the whole fall seen in reference px, the streak's length in reference px */
  speed: number;
  run: number;
  length: number;
  /** the streak's width scale and its opacity at the head (the drop's strength with the depth's share in it) */
  width: number;
  alpha: number;
  /** the wind's lean when it was born, and its own share of it (a drop keeps the lean it was born with) */
  lean: number;
  leanK: number;
  /** ms its streak takes to run in once the head is down: its length at its own speed */
  tail: number;
  /** the draw at birth that says whether it leaves a mark where it lands, once the ground is known: a mark if it is under the kind's chance (0 to 1) */
  roll: number;
  /** whether its mark has been decided */
  landed: boolean;
}

export interface Mark {
  live: boolean;
  born: number;
  x: number;
  y: number;
  /** an index of LANDINGS, the size class, the pixel variant, whether it is mirrored, and its life, ms */
  kind: number;
  size: number;
  variant: number;
  flip: boolean;
  life: number;
  /** it lies on a step's narrow top: the smallest class, and it never grows with the rain, so it hangs over no edge */
  tight: boolean;
}

export interface RainFrame {
  /** ms on the scene's clock */
  now: number;
  /** the camera's view, world px, and its zoom (screen px a world px) */
  view: { x: number; y: number; width: number; height: number };
  zoom: number;
  /** the strength asked for, 0 (none, or in a room) to 1 (the card's full look; a card may ask for more, up to 1.5): the preset's share is in it */
  target: number;
  wind?: WindAt;
  /** Mean and span of local strengths, for redistributing births at the same total rate. */
  windMean?: number;
  windSpan?: number;
  /** the drops over the count the strength alone asks for (rain-scale.ts `drops`, by the rain and the hour; 1 when left out): not part of the strength, so the rain's sound and the air's wetness do not follow it */
  more?: number;
}

/** Screen pixels travelled sideways per pixel of fall. */
export function leanOf(windX: number): number {
  const k = Math.abs(windX);
  return Math.sign(windX) * Math.min(LEAN.most, k * (LEAN.slack + LEAN.taut * Math.min(1, k)));
}

/** How many times its own speed a drop falls in a wind of `strength`. */
export const paceOf = (strength: number): number => Math.min(PACE.most, 1 + PACE.gain * Math.max(0, strength));

/** `now` moved toward `goal` by at most `step`: passes every value between, so a turn of the wind is a swing of the lean through the vertical and not a flip. */
export function toward(now: number, goal: number, step: number): number {
  return Math.abs(goal - now) <= step ? goal : now + Math.sign(goal - now) * step;
}

/** Drops whose landing is inside a view of `area` screen px at strength `level`. */
export function dropsFor(area: number, level: number): number {
  return Math.min(ALIVE_MAX, Math.round((area / SCREEN_AREA) * SCREEN_DROPS * Math.max(0, level)));
}

/** Where a drop is at `now`, written into `out` (nothing allocated): its head, its opacity, its streak's length (screen px) and width scale, and what is left of the streak as it runs into the ground. False once it is gone. */
export interface DropNow {
  x: number;
  y: number;
  alpha: number;
  /** the streak's length in screen px at this zoom */
  length: number;
  width: number;
  /** 0 to 1, the share of the streak still above the ground: 1 while falling, shrinking to 0 over its `tail` once the head is down */
  cut: number;
}

export const newDropNow = (): DropNow => ({ x: 0, y: 0, alpha: 0, length: 0, width: 0, cut: 1 });

/** the lean a drop falls by, fixed at its birth */
export const ownLean = (d: Pick<Drop, 'lean' | 'leanK'>): number => d.lean * d.leanK;

/**
 * A drop falls along (its own lean, 1) / hypot to its landing point, its head is `remaining` of the way there; the head stays on the landing point while the tail runs in. Its lean is
 * the wind's at its birth (`d.lean`, the wind's screen px sideways for each one down, times its own `leanK`): a gust reaches the drops born after it and does not swing those in the air.
 */
export function dropInto(out: DropNow, d: Drop, now: number, zoom: number): boolean {
  const age = now - d.born;
  if (age < 0 || age >= d.life + d.tail) return false;
  const k = zoom / REF_ZOOM;
  const own = ownLean(d);
  const u = Math.min(1, age / d.life);
  // the run in world px does not depend on the zoom: it is the reference run over the reference zoom
  const left = (d.run * (1 - u)) / REF_ZOOM / Math.hypot(own, 1);
  out.x = d.x - own * left;
  out.y = d.y - left;
  out.alpha = d.alpha * Math.min(1, u / FADE_IN);
  out.length = d.length * k;
  out.width = d.width;
  out.cut = age < d.life ? 1 : 1 - (age - d.life) / d.tail;
  return true;
}

/** The ground kind at a world point, if a drop leaves a mark there. */
export type KindAt = (x: number, y: number) => Landing | undefined;

/**
 * The rain over a view: drops in reused slots, born as a Poisson stream at the rate that keeps the count the strength asks for, a mark made where a drop lands on a ground that takes one
 * and that nothing stands over (a roof, a wall face, a crown: `covered`), the strength and the lean easing toward the day's.
 */
export class RainField {
  readonly drops: Drop[] = Array.from({ length: DROPS_MAX }, () => ({ live: false, born: 0, life: 0, tail: TAIL_MS, x: 0, y: 0, size: 1, speed: 1, run: 1, length: 1, width: 1, alpha: 1, lean: 0, leanK: 1, roll: 1, landed: false }));
  readonly marks: Mark[] = Array.from({ length: MARKS_MAX }, () => ({ live: false, born: 0, x: 0, y: 0, kind: 0, size: 0, variant: 0, flip: false, life: 1, tight: false }));
  /** the strength and the lean now */
  level = 0;
  private last = -1;
  /** when the next drop is born, ms on the scene's clock; negative while none is due */
  private nextBirth = -1;
  private markCursor = 0;
  /** where the next free slot is looked for: after the last one taken, so a birth near a full pool does not pass over every live drop */
  private dropCursor = 0;
  /** the marks made since it began (the proof rigs count by it), and the drops born */
  marksMade = 0;
  dropsBorn = 0;
  private readonly windSample = windSample();
  private seen: RainFrame['view'] = { x: 0, y: 0, width: 0, height: 0 };

  constructor(
    private readonly rng: () => number,
    private readonly kindAt: KindAt,
    /** whether a piece stands over the world point (painted.ts `standsOver`, with a ground row of 0: anything drawn over the ground) */
    private readonly covered: (x: number, y: number) => boolean,
    /** the row a drop comes to rest on when it would end at a world point: its own, or the top below the front of a step (painted-kinds.ts `restOn`) */
    private readonly rest: (x: number, y: number) => number = (_, y) => y,
    /** whether a world point lies on a flight of steps, whose tops are too narrow for a large mark */
    private readonly onSteps: (x: number, y: number) => boolean = () => false,
  ) {}

  /** Whether any drop or mark is still on the screen. */
  get busy(): boolean {
    if (this.level > 0) return true;
    for (const d of this.drops) if (d.live) return true;
    for (const m of this.marks) if (m.live) return true;
    return false;
  }

  /** the gap to the next birth, ms, at `rate` births a ms: the gaps of a Poisson stream are exponential */
  private gap(rate: number): number {
    return -Math.log(1 - this.rng()) / rate;
  }

  step(f: RainFrame): void {
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(100, f.now - this.last));
    this.last = f.now;
    this.seen = f.view;
    this.level = toward(this.level, Math.max(0, Math.min(1.5, f.target)), dt / EASE_MS);
    for (const d of this.drops) {
      if (!d.live) continue;
      const age = f.now - d.born;
      if (!d.landed && age >= d.life) this.land(d);
      if (age >= d.life + d.tail) d.live = false;
    }
    for (const m of this.marks) if (m.live && f.now - m.born >= m.life) m.live = false;
    // a camera with no view yet (the first frame of a scene) holds nothing
    if (!(f.view.width > 0 && f.view.height > 0 && f.zoom > 0)) return;
    // the landings are spread past the sides and the foot (see `born`), so more are born than the view holds: the count is told for the landings inside it
    this.padSide = f.view.height * PAD;
    this.padFoot = Math.max(this.padSide, (RAIN_LOOK.fallMax * RAIN_LOOK.pxPerMetre) / REF_ZOOM);
    // drops that come in on the wind cross the view and land past its far side: that side's margin is as wide as the longest of them travels
    this.padWind = (this.leanMean * RAIN_LOOK.fallMax * RAIN_LOOK.pxPerMetre) / REF_ZOOM;
    const inside = (f.view.width / (f.view.width + 2 * this.padSide + Math.abs(this.padWind))) * (f.view.height / (f.view.height + this.padFoot));
    const alive = dropsFor((f.view.width * f.view.height * f.zoom * f.zoom) / inside, this.level * (f.more ?? 1));
    if (alive <= 0) {
      this.nextBirth = -1;
      this.stay = 1;
      return;
    }
    // drops that fall faster are gone sooner: more are born, so the air holds the count the strength asks for and a gust does not thin the rain
    const rate = alive / (MEAN_LIFE * this.stay + TAIL_MS * Math.sqrt(this.stay));
    // a drop is born at the moment its turn comes, not at the frame's: births do not come in step with the frames
    // a long frame is a debt of births, paid at the guard's cap: the debt is held to 200 ms, not thrown away (a frame of 200 ms or more still births)
    if (this.nextBirth < 0) this.nextBirth = f.now + this.gap(rate);
    else this.nextBirth = Math.max(this.nextBirth, f.now - 200);
    let guard = 0;
    while (this.nextBirth <= f.now && guard++ < alive + 10) {
      if (!this.born(f, this.nextBirth)) {
        this.nextBirth = f.now + this.gap(rate);
        break;
      }
      this.nextBirth += this.gap(rate);
    }
  }

  /** the margins the landings are spread over past the view's sides and foot, set once a step (a birth reads them, nothing is made for it) */
  private padSide = 0;
  /** the margin more on the side the wind blows to, world px; its sign is the side */
  private padWind = 0;
  /** the mean lean of the drops born lately */
  private leanMean = 0;
  /** the mean pace of the drops born lately */
  /** how long the drops born of late stay in the air, a share of still air's */
  private stay = 1;
  private padFoot = 0;

  private born(f: RainFrame, at: number): boolean {
    let slot: Drop | undefined;
    const slots = this.drops.length;
    for (let i = 0; i < slots; i++) {
      const at = (this.dropCursor + i) % slots;
      if (this.drops[at]!.live) continue;
      slot = this.drops[at];
      this.dropCursor = (at + 1) % slots;
      break;
    }
    if (!slot) return false;
    const rng = this.rng;
    const L = RAIN_LOOK;
    const { view } = f;
    const pad = this.padSide;
    const padFoot = this.padFoot;
    const mm = sizeOf(rng());
    const share = sizeShare(mm);
    const speed = speedOf(mm);
    const run = (L.fallMin + rng() * (L.fallMax - L.fallMin)) * L.pxPerMetre;
    slot.live = true;
    slot.landed = false;
    slot.born = at;
    slot.size = mm;
    slot.speed = speed;
    slot.run = run;
    slot.life = (run / speed) * 1000;
    slot.length = (speed * L.streakMs) / 1000;
    slot.width = L.widthMin + (L.widthMax - L.widthMin) * share;
    let x: number, y: number;
    let wind: ReturnType<WindAt> | undefined;
    for (let tries = 0; ; tries++) {
      x = view.x - pad + Math.min(0, this.padWind) + rng() * (view.width + 2 * pad + Math.abs(this.padWind));
      y = view.y + rng() * (view.height + padFoot);
      wind = f.wind?.(x, y, this.windSample);
      if (!wind || !f.windSpan || tries === 5) break;
      const difference = (wind.strength - (f.windMean ?? 0)) / f.windSpan;
      const density = 1 + GUST_DENSITY * Math.max(-1, Math.min(1, difference));
      if (rng() * (1 + GUST_DENSITY) <= density) break;
    }
    slot.x = x;
    slot.y = this.rest(x, y);
    // the depth cue that stays: higher up the view is farther and fainter
    const row = Math.max(0, Math.min(1, (slot.y - view.y) / view.height));
    slot.alpha = (L.alphaMin + (L.alphaMax - L.alphaMin) * share) * (L.farAlpha + (1 - L.farAlpha) * row);
    slot.leanK = 1 + (rng() * 2 - 1) * L.leanSpread;
    slot.lean = leanOf(wind?.x ?? 0);
    this.leanMean += (slot.lean - this.leanMean) * LEAN_FOLLOW;
    // the wind adds its own speed to the fall's: the drop comes down in the same time along a longer line, faster, and its streak is longer by as much
    const along = Math.hypot(ownLean(slot), 1);
    // and a hard wind drives it down faster: it is there sooner, and its streak grows by less than its speed, so a gust's rain is quick lines and not long bars
    const pace = paceOf(wind?.strength ?? 0);
    this.stay += (1 / pace - this.stay) * LEAN_FOLLOW;
    slot.life /= pace;
    slot.speed *= along * pace;
    slot.run *= along;
    slot.length *= along * Math.sqrt(pace);
    slot.tail = TAIL_MS / Math.sqrt(pace);
    slot.roll = rng();
    this.dropsBorn++;
    return true;
  }

  private inView(x: number, y: number): boolean {
    const v = this.seen;
    return x >= v.x && y >= v.y && x < v.x + v.width && y < v.y + v.height;
  }

  /** The drop's end: a mark where the ground takes one and nothing stands over it, inside the view. */
  private land(d: Drop): void {
    d.landed = true;
    if (d.roll >= MAX_CHANCE || !this.inView(d.x, d.y)) return;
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
    const rng = this.rng;
    const k = LANDINGS.indexOf(kind);
    m.live = true;
    m.kind = k;
    m.tight = this.onSteps(d.x, d.y);
    m.size = m.tight ? 0 : sizeClass(sizeShare(d.size));
    m.born = d.born + d.life + rng() * PHASE_MS;
    m.x = d.x;
    m.y = d.y;
    m.variant = rng() < 0.5 ? 0 : 1;
    m.flip = rng() < 0.5;
    m.life = markBase(k, m.size) * (1 - SPAN_SPREAD + rng() * 2 * SPAN_SPREAD);
  }
}
