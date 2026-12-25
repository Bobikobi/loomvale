/**
 * The night effect of a race (DECISIONS 2026-11-12, notes 2 and 3; 2026-12-14): the elf carries a steady white light, the skeleton tight black smoke, the human nothing.
 * The numbers and the rules, with nothing drawn: race-smoke.ts draws the smoke and its pale twin about the elf, one mechanism with a row of numbers a race, and the elf's light is a row of the night pool's own table (light.ts PAINTED_LIGHTS `elf`).
 *
 * A trial: off unless the page's query asks for it (`racefx=`, RaceFx). With it on, the old oval (painted-halo.json) is not drawn.
 */

/** What the trial shows: 0 is the game as it is; 1 and 2 two strengths; a, b and c three ways for the elf (her light on the ground, a halo held to her body, both). */
export type RaceFx = 0 | 1 | 2 | 'a' | 'b' | 'c';

/** The trial's strength in a page query. */
export function raceFxOf(search: string): RaceFx {
  const v = new URLSearchParams(search).get('racefx');
  return v === '1' ? 1 : v === '2' ? 2 : v === 'a' || v === 'b' || v === 'c' ? v : 0;
}

/** The elf's light on the ground: the share of its row's strength at each trial strength, about a third of what a torch adds; version c lays the same light under the glow on the body. */
export const ELF_LIGHT: Readonly<Record<RaceFx, number>> = { 0: 0, 1: 0.28, 2: 0.46, a: 0.3, b: 0, c: 0.3 };

/** How far the elf's bare skin goes from the light it takes to its drawn colour while the elf's own light is whole, in sixteenths of a still's query (`elfskin=6`); 0, the skin takes the light alone. */
export function elfSkinOf(search: string, fx: RaceFx): number {
  const v = Number(new URLSearchParams(search).get('elfskin') ?? NaN);
  return ELF_LIGHT[fx] > 0 && v > 0 && v <= 16 ? v / 16 : 0;
}

/** Another share of the elf's light for a still (`elflight=0.45`), and the improved light (`elfgrown`). */
export function elfLightOf(search: string, fx: RaceFx): { share: number; kind: 'elf' | 'elf_grown' } {
  const q = new URLSearchParams(search);
  const v = Number(q.get('elflight') ?? NaN);
  return { share: ELF_LIGHT[fx] > 0 && v > 0 && v <= 1 ? v : ELF_LIGHT[fx], kind: q.has('elfgrown') ? 'elf_grown' : 'elf' };
}

/**
 * The elf's light where other lights lie on her at `level` (0 to 1, pool-casters.ts poolLevelAt): it goes out as they come up. Two pools keep the brighter of the two colour by colour,
 * so a white light left inside a lantern's or a lamp's gave it only blue, and the ground and her skin turned pink. At a lamp's edge (level 0.27, the wall at 11,6) a fade as slow
 * as the lamp's rise still did: hue 10 on stones that are 24 today. So hers is gone from `ELF_OUT` of a full light on.
 * It goes down in `ELF_STEPS` steps (each step fills its pool once), by the place alone; and once out it comes back only two steps up, so it does not come and go on one spot.
 */
export const ELF_OUT = 1 / 3;
export const ELF_STEPS = 16;
export function elfShare(own: number, level: number, wasOut = false): number {
  const step = Math.round(ELF_STEPS * (1 - Math.max(0, Math.min(1, level / ELF_OUT))));
  return step <= 0 || (wasOut && step < 2) ? 0 : (own * step) / ELF_STEPS;
}

/** The trails behind a body that goes, one a height: joined to the body, narrowing, bending slowly, gone when it stands. Each is a chain of `links` small drawings with a firm edge. */
export interface TrailRules {
  /** where each begins, as a share of the body's height above its soles */
  at: readonly number[];
  /** the same for a body that comes down the screen: lower, so its breastbone stays clear; as `at` when left out */
  toward?: readonly number[];
  links: number;
  /** ms of the body's move each is long, one a height (three alike read as a claw), */
  lag: readonly number[];
  /** of which this share up or down the screen (a trail that stood up over the shoulders read as a horn), */
  tall: number;
  /** and the art px its end hangs, being heavy, and leans out from the body when that goes up or down the screen */
  droop: number;
  lean: number;
  /** art px more its end hangs when the body goes up or down the screen: a trail behind it would lie over the body and hide */
  hang?: number;
  /** art px of it that lie inside the body's edge, so that it is never seen to begin beside it */
  root: number;
  /** art px across at the body and at its end */
  across: readonly [number, number];
  /** It begins in the gaps of the body (gapPoints) and is seen over the bones, going out from there; left out, at the body's edge and behind it. */
  gaps?: boolean;
  /** Going up or down the screen, or standing: the share of the way to the body's middle its end is drawn in, so it hangs under the pelvis and not beside a leg. */
  gather?: number;
  /** the share of its hang and its darkness it keeps on a body that stands; none when left out */
  rest?: number;
  /** the darkness of a link at the body and at the end, 0 to 1 */
  dark: readonly [number, number];
  /** the share of its darkness it keeps when the body goes up or down the screen and it lies along the body */
  upright: number;
  /** ms of one slow wave along it, how far its end goes to a side, art px, and how much of its length comes and goes with it */
  wave: number;
  bend: number;
  breath: number;
  /** ms in which its root follows the body's edge from one drawing to the next */
  root_ms: number;
}

/** What hangs between the legs of a body that goes up or down the screen, where its trails lie along it and are hard to see: the puffs behind it, laid end to end as wisps. */
export interface LegRules {
  /** each wisp's root and its end, art px to a side of the pelvis' middle, and its length as a share of the body's height */
  wisps: readonly (readonly [number, number, number])[];
  /** the same for a body that comes down the screen, whose legs hide more of them */
  toward: readonly (readonly [number, number, number])[];
  links: number;
  /** art px across at the root and at the end */
  across: readonly [number, number];
  /** the darkness at the root and at the end, 0 to 1 */
  dark: readonly [number, number];
  /** ms of one slow wave along it, how far its end goes to a side, art px, and how much of its length comes and goes */
  wave: number;
  bend: number;
  breath: number;
  /** ms in which the puffs give way to the wisps, and take over again */
  turn: number;
}

/** One race's air about its body. */
export interface AirRules {
  /** how many puffs a body gives */
  puffs: number;
  /** Light and not smoke: it is added to what is behind it, its puffs are the round glow (glowTexel) and come and go so evenly that their sum never changes, and it lies under the body's outline. */
  light?: boolean;
  /** their colour, and the most of it a puff lays */
  tint: number;
  alpha: number;
  /** ms a puff lives */
  life: number;
  /** art px a puff sinks over its life, slowly first; less than nothing and it rises */
  fall: number;
  /** art px a puff born on a side of the body moves out from it over its life: past the outline, which would hide it */
  out: number;
  /** art px a puff is across when it is born and when it goes */
  across: readonly [number, number];
  /** art px it leans to a side and back */
  sway: number;
  /** art px one side of it hangs lower than the other, the two changing places over `turns` ms: two sides alike read as a skirt */
  tilt: number;
  turns: number;
  /** the share of the night's strength it keeps by day */
  day: number;
  /** of this many puffs `fore` (one, when left out) stand in front of the body, the rest behind it */
  front: number;
  fore?: number;
  /** Puffs are born in the dark gaps inside the body, between the ribs and in the pelvis (gapPoints), and not at its edges. */
  gaps?: boolean;
  /** the share of its darkness a puff keeps while the body goes, and its trails tell the way; whole when left out */
  going?: number;
  /** the share of its darkness a puff in front keeps: the body stays readable */
  frontShare: number;
  /** Shares of the body's height above its soles: none is born under the second, and what lies lower thins from there to nothing at the first. */
  low: readonly [number, number];
  /** ms of the body's move a puff lies behind it, */
  lag: number;
  /** and the share of that it keeps when the body comes down the screen, where behind is over the head */
  over: number;
  /** ms in which a lag and a trail are drawn out, and in again after a stop (all but a seventh in twice as long) */
  draw: number;
  /** Going sideways, the share of its way off the body's middle a puff keeps: arms swing, and one born at the end of a stride hung in the clear as a spot. */
  close: number;
  trail?: TrailRules;
  legs?: LegRules;
}

/** Heavy smoke (the owner, 24.12): it sinks along the body, close to it and slowly, to nothing about the knee, and small trails with a readable edge hang behind a body that goes. */
export const SMOKE: AirRules = {
  puffs: 49,
  tint: 0x000000,
  alpha: 0.62,
  life: 1400,
  gaps: true,
  going: 0.6,
  fall: 14,
  out: -2,
  across: [4, 6],
  sway: 1,
  tilt: 1,
  turns: 5200,
  day: 0.35,
  front: 3,
  fore: 2,
  frontShare: 0.5,
  low: [0.14, 0.32],
  lag: 25,
  over: 0.25,
  draw: 140,
  close: 0.7,
  // four between the ribs, from the collar down, and one from the pelvis
  trail: { at: [0.72, 0.66, 0.55, 0.5, 0.41], toward: [0.54, 0.51, 0.48, 0.45, 0.42], links: 5, gaps: true, lag: [68, 124, 84, 108, 60], tall: 0.3, droop: 5, lean: 2, hang: 5, gather: 0.8, rest: 0.8, root: 4, across: [2.6, 1.4], dark: [0.68, 0], upright: 0.75, wave: 1500, bend: 1.8, breath: 0.2, root_ms: 90 },
  // three behind the legs, from the pelvis to about the knee, of three lengths: one length read as a skirt
  legs: { wisps: [[-3.4, -4.6, 0.33], [0.3, -0.6, 0.27], [3.2, 4.2, 0.22]], toward: [[-3.8, -6, 0.36], [0.3, -0.6, 0.27], [3.7, 5.6, 0.31]], links: 5, across: [5.4, 2], dark: [1, 0.12], wave: 1300, bend: 1.8, breath: 0.15, turn: 70 },
};

/** The elf's halo is the light itself, glowing a little (the owner, 24.12): brightest at her body and falling off evenly, moving slowly and always, with no puff to be seen; nothing of it by day. */
export const HALO: AirRules = {
  puffs: 30,
  light: true,
  tint: 0xbed4ff,
  alpha: 0.1,
  life: 4200,
  fall: -3,
  out: -4,
  across: [28, 28],
  sway: 2,
  tilt: 0,
  turns: 5200,
  day: 0,
  front: 5,
  frontShare: 0.25,
  // her feet too
  low: [-0.05, 0],
  lag: 20,
  over: 1,
  draw: 220,
  close: 0.8,
};

/** The air a race has in the trial, if any. */
export function airOf(race: string, fx: RaceFx): AirRules | undefined {
  if (fx === 0) return undefined;
  if (race === 'core/skeleton') return SMOKE;
  return race === 'core/elf' && (fx === 'b' || fx === 'c') ? HALO : undefined;
}

/** the share of its life a puff takes to come in */
const COME = 0.2;
/** the speed, world px a second, from which a body counts as going */
const GOING = 24;
/** a move longer than this in one frame (world px) is a jump, not a walk: the smoke starts over at the new place */
export const AIR_JUMP = 32;

/** The three drawings an air is made of, as a darkness 0 to 1 at `r` of the half width: a soft round puff, */
export function puffTexel(r: number): number {
  const q = Math.max(0, Math.min(1, (1 - r) / 0.8));
  return q * q * (3 - 2 * q);
}
/** and a trail's link, whose edge can be read. */
export function linkTexel(r: number): number {
  return Math.max(0, Math.min(1, (1 - r) / 0.35));
}

/** The elf's round glow: no flat middle and no edge, so many of them add up to one light. */
export function glowTexel(r: number): number {
  const q = Math.max(0, 1 - r * r);
  return q * q;
}

/** The share of its strength an air has at a night of `night` (0 by day to 1): its row's by day, whole in the dark. */
export function airHour(air: AirRules, night: number): number {
  return air.day + (1 - air.day) * Math.max(0, Math.min(1, night));
}

/** The pixels a puff may be born on in one frame of a sheet, in the frame's own pixels, top row first. */
export interface BirthPoints {
  xs: Uint16Array;
  ys: Uint16Array;
  /** where each row that has any begins in the two lists, and their whole length last */
  rows: Uint32Array;
  /** the body's own first and last row, where the points are not the whole body's (gapPoints) */
  top?: number;
  soles?: number;
}

/** The body's pixels that touch a clear one: the edges of the bones, the gaps between them included, so the smoke comes from between them and always starts on the body. */
export function birthPoints(alpha: ArrayLike<number>, w: number, h: number): BirthPoints {
  const xs: number[] = [];
  const ys: number[] = [];
  const rows: number[] = [];
  const at = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && alpha[y * w + x]! >= 128;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (at(x, y) && !(at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1))) {
        if (ys[ys.length - 1] !== y) rows.push(xs.length);
        xs.push(x);
        ys.push(y);
      }
    }
  }
  rows.push(xs.length);
  return { xs: Uint16Array.from(xs), ys: Uint16Array.from(ys), rows: Uint32Array.from(rows) };
}

/** The part of a body whose gaps smoke comes from, as shares of its height above its soles (the hips to the collar), and how far from its middle, as a share of its height: arms and hands stay out. */
const TRUNK = [0.38, 0.74] as const;
const TRUNK_HALF = 0.115;
/** a painted pixel darker than this (0 to 255) is a gap between the bones and no bone */
const GAP_LUMA = 60;

/**
 * The gaps inside the body of one frame: the pixels of its trunk that are clear or painted dark, two or more in from its edge, so neither its outline nor an arm is one of them.
 * `luma` is each pixel's painted lightness; without it every pixel inside the trunk counts, which is still the middle of the body.
 */
export function gapPoints(alpha: ArrayLike<number>, luma: ArrayLike<number> | undefined, w: number, h: number): BirthPoints {
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && alpha[y * w + x]! >= 128;
  let top = -1;
  let soles = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      if (top < 0) top = y;
      soles = y;
      break;
    }
  }
  const tall = soles - top + 1;
  const y0 = Math.floor(soles - TRUNK[1] * tall);
  const y1 = Math.floor(soles - TRUNK[0] * tall);
  const across: number[] = [];
  if (top >= 0) for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) if (solid(x, y)) across.push(x);
  across.sort((a, b) => a - b);
  const mid = across[across.length >> 1] ?? 0;
  const xs: number[] = [];
  const ys: number[] = [];
  const rows: number[] = [];
  const inside = (x: number, y: number): boolean => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dy) <= 2 && !solid(x + dx, y + dy)) return false;
    return true;
  };
  if (across.length) {
    for (let y = y0; y < y1; y++) {
      for (let x = Math.ceil(mid - TRUNK_HALF * tall); x <= mid + TRUNK_HALF * tall; x++) {
        if (!inside(x, y) || (luma && luma[y * w + x]! >= GAP_LUMA)) continue;
        if (ys[ys.length - 1] !== y) rows.push(xs.length);
        xs.push(x);
        ys.push(y);
      }
    }
  }
  rows.push(xs.length);
  return { xs: Uint16Array.from(xs), ys: Uint16Array.from(ys), rows: Uint32Array.from(rows), top, soles };
}

/** Whether drawing `i` of an air stands in front of the body: its share of the puffs, and the trails that begin in its gaps. */
export function inFront(air: AirRules, i: number): boolean {
  return i < air.puffs ? i % air.front < (air.fore ?? 1) : air.trail?.gaps === true;
}

/** births after which the golden steps are counted anew (a Fibonacci number: the steps close on themselves there), so the count stays small however long the page is open */
const GOLDEN_TURN = 6765;

/** 0 to 1 from two whole numbers, always the same for the same two. */
function draw(a: number, b: number): number {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

/** A puff's darkness over its life, 0 to 1: in over `come`, then out in a straight line. */
export function puffFade(age: number): number {
  return age < COME ? age / COME : (1 - age) / (1 - COME);
}

/** A glow's strength over its life: evenly spaced ones always add up to the same. */
export function glowFade(age: number): number {
  return Math.sin(Math.PI * age) ** 2;
}

/**
 * One body's smoke: the puffs first, then its trails. Each puff lives `life` ms at its own phase and is born again on a pixel of the frame the body shows then; a trail lasts,
 * and is drawn by its links. Places are kept from the body's own. Made once at its size: a step allocates nothing.
 */
export class SmokeFlight {
  /** how many drawings: the puffs, then the trails */
  readonly count: number;
  /** Each drawing as of the last step: its place from the body's (its middle), its length and width, world px; its turn; its darkness, 0 to 1 of the strength's. */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly long: Float32Array;
  readonly wide: Float32Array;
  readonly turn: Float32Array;
  readonly shade: Float32Array;
  /** 1 where the drawing is a trail's link and not a soft puff */
  readonly link: Uint8Array;
  /** the puffs behind the body, which hang between its legs when it goes up or down the screen, and how far they do so now, 0 to 1 */
  private readonly behind: Uint8Array;
  private low = 0;
  /** and how far they hang as they do on a body that comes down the screen, 0 to 1 */
  private coming = 0;
  /** each puff's age, 0 to 1, and where it was born, from the body's place then, world px */
  readonly age: Float32Array;
  readonly bornX: Float32Array;
  readonly bornY: Float32Array;
  /** how far each puff lies behind its place on the body, world px */
  private readonly left: Float32Array;
  private readonly down: Float32Array;
  /** the way it moves out: -1 left, 1 right, 0 for one from between the bones */
  private readonly side: Int8Array;
  private readonly cycle: Int32Array;
  /** each trail's root on the body, eased */
  private readonly rootX: Float32Array;
  private readonly rootY: Float32Array;
  /** how many puffs come before the trails' links */
  readonly puffs: number;
  /** the body's speed, world px a ms, eased */
  private vx = 0;
  private vy = 0;
  private at = NaN;
  private atX = NaN;
  private atY = NaN;

  constructor(readonly air: AirRules, private readonly seed = 0) {
    const puffs = (this.puffs = air.puffs);
    const trails = air.trail?.at.length ?? 0;
    this.count = puffs + trails * (air.trail?.links ?? 0);
    this.rootX = new Float32Array(trails);
    this.rootY = new Float32Array(trails);
    this.x = new Float32Array(this.count);
    this.y = new Float32Array(this.count);
    this.long = new Float32Array(this.count);
    this.wide = new Float32Array(this.count);
    this.turn = new Float32Array(this.count);
    this.shade = new Float32Array(this.count);
    this.link = new Uint8Array(this.count).fill(1, puffs);
    this.behind = Uint8Array.from(Array.from({ length: puffs }, (_, i) => i).filter((i) => !inFront(air, i)));
    this.age = new Float32Array(puffs);
    this.bornX = new Float32Array(puffs);
    this.bornY = new Float32Array(puffs);
    this.left = new Float32Array(puffs);
    this.down = new Float32Array(puffs);
    this.side = new Int8Array(puffs);
    this.cycle = new Int32Array(puffs).fill(-1);
  }

  /** Every puff is born again at the next step. */
  reset(): void {
    this.cycle.fill(-1);
    this.atX = NaN;
  }

  /**
   * One frame at `now` ms with the body at (`bx`, `by`) world px. `points` are its frame's birth pixels; pixel (px, py) lies at ((px + 0.5 - ox) x sx, (py + 0.5 - oy) x sy) from the
   * body's place (`ox`, `oy` its origin in the frame's pixels, `sx` negative when it is mirrored). `art` the art px of a world px.
   */
  step(now: number, bx: number, by: number, points: BirthPoints, ox: number, oy: number, sx: number, sy: number, art: number): void {
    const R = this.air;
    let mx = bx - this.atX;
    let my = by - this.atY;
    const fresh = !(Math.hypot(mx, my) <= AIR_JUMP);
    if (fresh) {
      this.cycle.fill(-1);
      mx = my = this.vx = this.vy = 0;
    }
    const dt = Math.max(0, now - this.at) || 0;
    this.at = now;
    this.atX = bx;
    this.atY = by;
    // what is left of a lag after this step: the same lag at any frame rate
    const stay = Math.exp(-dt / R.draw);
    if (dt > 0) {
      this.vx = this.vx * stay + (mx / dt) * (1 - stay);
      this.vy = this.vy * stay + (my / dt) * (1 - stay);
    }
    const aside = Math.min(1, (Math.abs(this.vx) * 1000) / GOING);
    const pace = Math.min(1, (Math.hypot(this.vx, this.vy) * 1000) / GOING);
    const rows = points.rows.length - 1;
    if (rows <= 0) {
      this.shade.fill(0);
      return;
    }
    const top = ((points.top ?? points.ys[0]!) + 0.5 - oy) * sy;
    const soles = ((points.soles ?? points.ys[points.rows[rows]! - 1]!) + 0.5 - oy) * sy;
    const tall = Math.max(1e-6, soles - top);
    this.stepPuffs(now, points, ox, oy, sx, sy, art, soles, tall, 1 - aside * (1 - R.close), 1 - pace * (1 - (R.going ?? 1)));
    if (R.trail) this.stepTrails(R.trail, now, points, ox, oy, sx, sy, art, fresh ? 1 : 1 - Math.exp(-dt / R.trail.root_ms), aside, pace);
    if (R.trail && R.legs) {
      const want = aside < 0.5 ? pace : 0;
      const kept = fresh ? 0 : Math.exp(-dt / R.legs.turn);
      this.low = want + (this.low - want) * kept;
      const down = this.vy > 0 ? 1 : 0;
      this.coming = down + (this.coming - down) * kept;
      this.stepLegs(R.legs, now, tall, art);
    }
  }

  /** The puffs behind the body thin out, then the same drawings come back as wisps from the pelvis (the lowest trail's root), and the other way about: none is seen to jump. */
  private stepLegs(L: LegRules, now: number, tall: number, art: number): void {
    const wisps = this.low > 0.5;
    const seen = Math.abs(this.low * 2 - 1);
    const rx = this.rootX[this.rootX.length - 1]!;
    const ry = this.rootY[this.rootY.length - 1]!;
    for (let n = 0; n < this.behind.length; n++) {
      const i = this.behind[n]!;
      this.link[i] = wisps ? 1 : 0;
      const j = Math.floor(n / L.links);
      if (!wisps || j >= L.wisps.length) {
        this.shade[i] = this.shade[i]! * (wisps ? 0 : seen);
        continue;
      }
      const from = L.wisps[j]!;
      const to = L.toward[j]!;
      const side = from[0] + (to[0] - from[0]) * this.coming;
      const end = from[1] + (to[1] - from[1]) * this.coming;
      const share = from[2] + (to[2] - from[2]) * this.coming;
      const wave = now / L.wave + j * 0.37;
      const long = share * tall * (1 - L.breath + L.breath * Math.sin(wave * Math.PI * 2));
      const k = n % L.links;
      const at = (u: number): number => (side + (end - side) * u) / art + ((L.bend * u) / art) * Math.sin((wave - u * 0.6) * Math.PI * 2);
      const mid = (k + 0.5) / L.links;
      const dx = at((k + 1) / L.links) - at(k / L.links);
      const dy = long / L.links;
      this.x[i] = rx + at(mid);
      this.y[i] = ry + long * mid;
      this.wide[i] = (L.across[0] + (L.across[1] - L.across[0]) * mid) / art;
      this.long[i] = Math.hypot(dx, dy) * 2 + this.wide[i]! * 0.5;
      this.turn[i] = Math.atan2(dy, dx);
      this.shade[i] = (L.dark[0] + (L.dark[1] - L.dark[0]) * mid) * seen;
    }
  }

  private stepPuffs(now: number, points: BirthPoints, ox: number, oy: number, sx: number, sy: number, art: number, soles: number, tall: number, close: number, going: number): void {
    const R = this.air;
    const born = Math.max(1, Math.ceil((points.rows.length - 1) * (R.gaps ? 1 : 1 - R.low[1])));
    const tilt = (Math.sin((now / R.turns) * Math.PI * 2) * R.tilt) / art;
    const behind = this.vy * R.lag * (this.vy > 0 ? R.over : 1);
    for (let i = 0; i < this.puffs; i++) {
      const t = now / R.life + i / this.puffs;
      const cycle = Math.floor(t);
      const age = t - cycle;
      if (cycle !== this.cycle[i]) {
        this.cycle[i] = cycle;
        // The births of a life step down the body by the golden ratio, one after the other in time, so at every moment the smoke stands round the whole of its upper part; by its height and
        // not by its edges, or the ribs would take most of them. The puffs in front come from between the bones: the edge nearest a spot drawn evenly across the row.
        // The ones behind start on the row's two ends in turn and move out, so both sides carry the same smoke.
        const nth = i - cycle * this.puffs;
        const row = Math.floor(((((nth % GOLDEN_TURN) * 0.6180339887) % 1) + 1) % 1 * born);
        const last = points.rows[row + 1]! - 1;
        let k = points.rows[row]!;
        // Out of the gaps each in turn is born left and right of the row's middle, and goes that way.
        const turn = (((nth % 2) + 2) % 2) * 2 - 1;
        const side = !R.gaps && inFront(R, i) ? 0 : turn;
        const spot = points.xs[k]! + (R.gaps ? (draw(i + this.seed * 977, cycle) + (side + 1) / 2) / 2 : side === 0 ? draw(i + this.seed * 977, cycle) : (side + 1) / 2) * (points.xs[last]! - points.xs[k]!);
        while (k < last && Math.abs(points.xs[k + 1]! - spot) <= Math.abs(points.xs[k]! - spot)) k++;
        this.bornX[i] = (points.xs[k]! + 0.5 - ox) * sx;
        this.bornY[i] = (points.ys[k]! + 0.5 - oy) * sy;
        this.side[i] = side * Math.sign(sx);
      }
      this.age[i] = age;
      const sway = (Math.sin((age + i * 0.37) * Math.PI * 2) - Math.sin(i * 0.37 * Math.PI * 2)) * (R.sway / 2 / art);
      this.x[i] = (this.bornX[i]! + (this.side[i]! * R.out * age) / art) * close - this.vx * R.lag + sway;
      this.y[i] = this.bornY[i]! - behind + (R.fall / art) * age * (0.4 + 0.6 * age);
      this.long[i] = this.wide[i] = (R.across[0] + (R.across[1] - R.across[0]) * age) / art;
      const up = (soles - this.y[i]!) / tall;
      // the thinning goes by the height before the tilt, so a side that hangs lower also ends lower
      this.y[i] = this.y[i]! + Math.max(0, this.side[i]! * tilt);
      this.shade[i] = (R.light ? glowFade(age) : puffFade(age)) * Math.max(0, Math.min(1, (up - R.low[0]) / (R.low[1] - R.low[0]))) * (inFront(R, i) ? R.frontShare : 1) * going;
    }
  }

  private stepTrails(T: TrailRules, now: number, points: BirthPoints, ox: number, oy: number, sx: number, sy: number, art: number, follow: number, aside: number, pace: number): void {
    const rows = points.rows.length - 1;
    const at = T.toward && this.vy * 1000 > GOING / 2 && aside < 0.5 ? T.toward : T.at;
    for (let j = 0; j < T.at.length; j++) {
      // behind a body that goes sideways; on its two sides in turn when it goes up or down the screen
      const side = aside > 0.5 ? -Math.sign(this.vx) : j % 2 ? 1 : -1;
      let row = Math.min(rows - 1, Math.floor(rows * (1 - at[j]!)));
      if (T.gaps) {
        // the row of gaps nearest its height on the body
        const want = points.soles! - at[j]! * (points.soles! - points.top! + 1);
        row = 0;
        while (row < rows - 1 && Math.abs(points.ys[points.rows[row + 1]!]! - want) <= Math.abs(points.ys[points.rows[row]!]! - want)) row++;
      }
      const end = T.gaps ? (points.rows[row]! + points.rows[row + 1]!) >> 1 : side * Math.sign(sx) < 0 ? points.rows[row]! : points.rows[row + 1]! - 1;
      this.rootX[j] = this.rootX[j]! + ((points.xs[end]! + 0.5 - ox) * sx - this.rootX[j]!) * follow;
      this.rootY[j] = this.rootY[j]! + ((points.ys[end]! + 0.5 - oy) * sy - this.rootY[j]!) * follow;
      // a third of a wave apart, so they never all reach out at once
      const wave = now / T.wave + j / T.at.length;
      const breath = 1 - T.breath + T.breath * Math.sin(wave * Math.PI * 2);
      const live = (T.rest ?? 0) + (1 - (T.rest ?? 0)) * pace;
      const lx = (-this.vx * T.lag[j]! + ((side * T.lean) / art) * live * (1 - aside)) * breath - this.rootX[j]! * (T.gather ?? 0) * (1 - aside);
      // out of the gaps it hangs down the body both ways: behind one that comes down the screen is over its ribs and head
      const ly = (T.gaps ? Math.abs(this.vy) : -this.vy) * T.lag[j]! * T.tall * breath;
      const hang = ((T.droop + (T.hang ?? 0) * (1 - aside)) / art) * live;
      const flat = Math.max(1e-6, Math.hypot(lx, ly + hang));
      const px = -(ly + hang) / flat;
      const py = lx / flat;
      // its first art px lie inside the body
      const inside = T.gaps ? 0 : (-side * T.root) / art;
      // the place at `u` of the way: straight behind, hanging more the further out, and a wave that runs to its end
      let fromX = 0;
      let fromY = 0;
      for (let k = 0; k <= T.links; k++) {
        const u = k / T.links;
        const off = (T.bend / art) * live * u * Math.sin((wave - u * 0.7) * Math.PI * 2);
        const x = lx * u + px * off + inside * (1 - u);
        const y = ly * u + hang * u * u + py * off;
        if (k > 0) {
          const i = this.puffs + j * T.links + k - 1;
          const mid = (k - 0.5) / T.links;
          const run = Math.hypot(x - fromX, y - fromY);
          this.x[i] = this.rootX[j]! + (x + fromX) / 2;
          this.y[i] = this.rootY[j]! + (y + fromY) / 2;
          this.wide[i] = (T.across[0] + (T.across[1] - T.across[0]) * mid) / art;
          // twice its own stretch, so that two links lie over every point and no gap shows
          this.long[i] = run * 2 + this.wide[i]! * 0.5;
          this.turn[i] = Math.atan2(y - fromY, x - fromX);
          this.shade[i] = (T.dark[0] + (T.dark[1] - T.dark[0]) * mid) * Math.min(1, (flat * art) / T.root) * live * (1 - (1 - T.upright) * (1 - aside) * pace);
        }
        fromX = x;
        fromY = y;
      }
    }
  }
}
