/**
 * The night effect of a race (DECISIONS 2026-11-12, notes 2 and 3; 2026-12-14): the elf carries a steady white light, the skeleton tight black smoke, the human nothing.
 * The numbers and the smoke's rules, with nothing drawn: race-smoke.ts draws the smoke, and the elf's light is a row of the night pool's own table (light.ts PAINTED_LIGHTS `elf`).
 *
 * A trial: off unless the page's query says `racefx=1` or `racefx=2` (two strengths). With it on, the old oval (painted-halo.json) is not drawn.
 */

/** The strength the trial shows: 0 is the game as it is. */
export type RaceFx = 0 | 1 | 2;

/** The trial's strength in a page query. */
export function raceFxOf(search: string): RaceFx {
  const v = new URLSearchParams(search).get('racefx');
  return v === '1' ? 1 : v === '2' ? 2 : 0;
}

/** The elf's light: the share of its row's strength at each trial strength (the lantern's is 1). */
export const ELF_LIGHT: Readonly<Record<RaceFx, number>> = { 0: 0, 1: 0.28, 2: 0.46 };

/**
 * The elf's light where other lights lie on her at `level` (0 to 1, pool-casters.ts poolLevelAt): it goes out as they come up. Two pools keep the brighter of the two colour by colour,
 * so a white light left inside a lantern's or a lamp's gave it only blue, and the ground and her skin turned pink. At a lamp's edge (level 0.27, the wall at 11,6) a fade as slow
 * as the lamp's rise still did: hue 10 on stones that are 24 today. So hers is gone from `ELF_OUT` of a full light on.
 */
export const ELF_OUT = 1 / 3;
export function elfShare(own: number, level: number): number {
  return own * (1 - Math.max(0, Math.min(1, level / ELF_OUT)));
}

/** The smoke at each trial strength: how many puffs a body gives, the darkest a puff gets, and whether the body holds its smoke as it goes (`SMOKE_RULES.lag`) or leaves it behind (`follow`). */
export const SMOKE: Readonly<Record<RaceFx, { puffs: number; alpha: number; held: boolean }>> = {
  0: { puffs: 0, alpha: 0, held: false },
  1: { puffs: 56, alpha: 0.33, held: false },
  2: { puffs: 56, alpha: 0.55, held: true },
};

export const SMOKE_RULES = {
  /** ms a puff lives */
  life: 600,
  /** the share of the body's move a puff goes along with: the rest leaves it behind, so the whole trails the body by about (1 - follow) x life / 2 */
  follow: 0.75,
  /** art px a puff rises over its life */
  rise: 7,
  /** art px a puff born on a side of the body moves out from it over its life: past the outline, which would hide it */
  out: 6,
  /** art px a puff is across when it is born and when it goes */
  across: [13, 20],
  /** the share of its life a puff takes to come in */
  come: 0.2,
  /** art px it leans to a side and back */
  sway: 1.5,
  /** the share of the night's strength it keeps by day */
  day: 0.35,
  /** one puff in this many stands in front of the body, the rest behind it */
  front: 3,
  /** the share of its darkness a puff in front keeps: the bones stay readable */
  frontShare: 0.35,
  /** Smoke that is `held` (the look lead, 24.12: puffs left behind read as marks on the ground): each puff lags by this many ms of the body's move, */
  lag: 78,
  /** reaches back to the body, this many times its lag longer than round, about a middle halfway to where it was born: one smoke, darkest at the body, */
  reach: 1.5,
  /** and pays for its length with this share of its darkness; it */
  thin: 0.5,
  /** gets there, and is drawn in again after a stop, over about this many ms (all but a seventh of it in twice as long), */
  draw: 140,
  /** and only from the hips up: none of the lag at the first share of the body's height above its soles, all of it at the second. */
  hips: [0.2, 0.42],
  /**
   * What is lower stays round the legs as a thin rim while the body goes, or the smoke read as a cape on the shoulders: these shares of its darkness, of its width and of its way out from
   * the body. None of it is born within a tenth of the body's height of the soles: nothing dark lies under them.
   */
  rim: [1.3, 0.95, 0.3],
  /** Going sideways, the share of its way off the body's middle a puff keeps: arms and legs swing, and one born at the end of a stride hung in the clear as a dark spot. */
  close: 0.6,
  /** Smoke that lags up over the head, as the body comes down the screen, gathers behind it: over this many art px of lag to this share of its way off the middle, and with this share of the lag. Else two plumes at the shoulders read as horns. */
  gather: [6, 0.55, 0.6],
  /** the speed, world px a second, from which a body counts as going */
  going: 24,
  /** a move longer than this in one frame (world px) is a jump, not a walk: the smoke starts over at the new place */
  jump: 32,
} as const;

/** How dark the smoke is at a night of `night` (0 by day to 1): some by day, whole in the dark. */
export function smokeHour(night: number): number {
  return SMOKE_RULES.day + (1 - SMOKE_RULES.day) * Math.max(0, Math.min(1, night));
}

/** The pixels a puff may be born on in one frame of a sheet, in the frame's own pixels, top row first. */
export interface BirthPoints {
  xs: Uint16Array;
  ys: Uint16Array;
  /** where each row that has any begins in the two lists, and their whole length last */
  rows: Uint32Array;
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
  return age < SMOKE_RULES.come ? age / SMOKE_RULES.come : (1 - age) / (1 - SMOKE_RULES.come);
}

/**
 * One body's smoke. Each puff lives `life` ms at its own phase and is born again on a pixel of the frame the body shows then; its place is kept from the body's own, so it is carried
 * along at the share `follow` of the body's move. Made once at its size: a step allocates nothing.
 */
export class SmokeFlight {
  /** each puff's place from the body's, world px (its rise and sway included), its age 0 to 1, as of the last step */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly age: Float32Array;
  /** where each was born, from the body's place then, world px */
  readonly bornX: Float32Array;
  readonly bornY: Float32Array;
  /** how far each lies behind its place on the body, world px */
  readonly left: Float32Array;
  readonly down: Float32Array;
  /** the share of its darkness and of its width each keeps, 0 to 1 */
  readonly keep: Float32Array;
  readonly wide: Float32Array;
  /** 0 for a puff born below the hips, 1 for one above them */
  private readonly high: Float32Array;
  /** 0 for a puff born at the soles, 1 for one two tenths of the body's height above them */
  private readonly clear: Float32Array;
  /** how much the body goes, 0 to 1, eased */
  private going = 0;
  /** the same, sideways only */
  private aside = 0;
  private at = NaN;
  /** the way it moves out: -1 left, 1 right, 0 for one from between the bones */
  private readonly side: Int8Array;
  private readonly cycle: Int32Array;
  private atX = NaN;
  private atY = NaN;

  constructor(readonly puffs: number, private readonly seed = 0, private readonly held = false) {
    this.x = new Float32Array(puffs);
    this.y = new Float32Array(puffs);
    this.age = new Float32Array(puffs);
    this.bornX = new Float32Array(puffs);
    this.bornY = new Float32Array(puffs);
    this.left = new Float32Array(puffs);
    this.down = new Float32Array(puffs);
    this.keep = new Float32Array(puffs).fill(1);
    this.wide = new Float32Array(puffs).fill(1);
    this.high = new Float32Array(puffs);
    this.clear = new Float32Array(puffs);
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
    const R = SMOKE_RULES;
    let mx = bx - this.atX;
    let my = by - this.atY;
    if (!(Math.hypot(mx, my) <= R.jump)) {
      this.cycle.fill(-1);
      mx = my = this.going = this.aside = 0;
    }
    const dt = Math.max(0, now - this.at) || 0;
    this.at = now;
    // what is left of a lag after this step, and what a move of this step adds to it: the same lag at any frame rate
    const stay = Math.exp(-dt / R.draw);
    const add = dt > 0 ? ((1 - stay) * R.lag) / dt : 0;
    if (dt > 0) {
      const pace = 1000 / dt / R.going;
      this.going = this.going * stay + Math.min(1, Math.hypot(mx, my) * pace) * (1 - stay);
      this.aside = this.aside * stay + Math.min(1, Math.abs(mx) * pace) * (1 - stay);
    }
    this.atX = bx;
    this.atY = by;
    const rows = points.rows.length - 1;
    for (let i = 0; i < this.puffs; i++) {
      const t = now / R.life + i / this.puffs;
      const cycle = Math.floor(t);
      const age = t - cycle;
      if (cycle !== this.cycle[i] && rows > 0) {
        this.cycle[i] = cycle;
        // The births of a life step over the body's height by the golden ratio, one after the other in time, so at every moment the smoke stands round the whole of it; by its height and
        // not by its edges, or the ribs would take most of them and the legs none. The puffs in front rise from between the bones: the edge nearest a spot drawn evenly across the row.
        // The ones behind start on the row's two ends in turn and move out, so both sides carry the same smoke and it clings to the legs as to the head.
        const nth = i - cycle * this.puffs;
        const row = Math.min(rows - 1, Math.floor(((((nth % GOLDEN_TURN) * 0.6180339887) % 1) + 1) % 1 * rows));
        const last = points.rows[row + 1]! - 1;
        let k = points.rows[row]!;
        const side = i % R.front === 0 ? 0 : (((nth % 2) + 2) % 2) * 2 - 1;
        const spot = points.xs[k]! + (side === 0 ? draw(i + this.seed * 977, cycle) : (side + 1) / 2) * (points.xs[last]! - points.xs[k]!);
        while (k < last && Math.abs(points.xs[k + 1]! - spot) <= Math.abs(points.xs[k]! - spot)) k++;
        this.bornX[i] = (points.xs[k]! + 0.5 - ox) * sx;
        this.bornY[i] = (points.ys[k]! + 0.5 - oy) * sy;
        this.side[i] = side * Math.sign(sx);
        this.left[i] = 0;
        this.down[i] = 0;
        const up = (points.ys[points.rows[rows]! - 1]! - points.ys[k]!) / Math.max(1, points.ys[points.rows[rows]! - 1]! - points.ys[0]!);
        this.high[i] = Math.max(0, Math.min(1, (up - R.hips[0]) / (R.hips[1] - R.hips[0])));
        this.clear[i] = Math.max(0, Math.min(1, (up - 0.1) * 10));
      } else if (this.held) {
        this.left[i] = this.left[i]! * stay - mx * add * this.high[i]!;
        this.down[i] = this.down[i]! * stay - my * (my > 0 ? R.gather[2] : 1) * add * this.high[i]!;
      } else {
        this.left[i] = this.left[i]! - mx * (1 - R.follow);
        this.down[i] = this.down[i]! - my * (1 - R.follow);
      }
      let out = 1;
      let close = 1;
      if (this.held) {
        const low = this.going * (1 - this.high[i]!);
        this.keep[i] = 1 - low * (1 - R.rim[0] * this.clear[i]!);
        this.wide[i] = 1 - low * (1 - R.rim[1]);
        out = 1 - low * (1 - R.rim[2]);
        close = 1 - this.aside * (1 - R.close);
      }
      this.age[i] = age;
      const middle = this.held && this.down[i]! < 0 ? 1 - (1 - R.gather[1]) * Math.min(1, (-this.down[i]! * art) / R.gather[0]) : close;
      this.x[i] = (this.bornX[i]! + (this.side[i]! * R.out * age * out) / art) * middle + this.left[i]! + (Math.sin((age + i * 0.37) * Math.PI * 2) - Math.sin(i * 0.37 * Math.PI * 2)) * (R.sway / 2 / art);
      this.y[i] = this.bornY[i]! + this.down[i]! - (R.rise / art) * age;
    }
  }
}
