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

/** The smoke at each trial strength: how many puffs a body gives and the darkest a puff gets. */
export const SMOKE: Readonly<Record<RaceFx, { puffs: number; alpha: number }>> = {
  0: { puffs: 0, alpha: 0 },
  1: { puffs: 56, alpha: 0.5 },
  2: { puffs: 56, alpha: 0.62 },
};

/** Heavy smoke (the owner, 24.12): it sinks along the body, close to it and slowly, and small trails with a readable edge hang behind a body that goes. */
export const SMOKE_RULES = {
  /** ms a puff lives */
  life: 1400,
  /** art px a puff sinks over its life, slowly first */
  fall: 9,
  /** art px a puff born on a side of the body moves out from it over its life: past the outline, which would hide it */
  out: 3.5,
  /** art px a puff is across when it is born and when it goes */
  across: [9, 13],
  /** the share of its life a puff takes to come in */
  come: 0.2,
  /** art px it leans to a side and back */
  sway: 1.5,
  /** the share of the night's strength it keeps by day */
  day: 0.35,
  /** one puff in this many stands in front of the body, the rest behind it */
  front: 3,
  /** the share of its darkness a puff in front keeps: the bones stay readable */
  frontShare: 0.3,
  /** Shares of the body's height above its soles: none is born under the second, and what sinks thins from there to nothing at the first, about the knee. */
  knee: [0.2, 0.42],
  /** ms of the body's move a puff lies behind it: hardly any, the smoke stays on the body */
  lag: 25,
  /** ms in which a lag and a trail are drawn out, and in again after a stop (all but a seventh in twice as long) */
  draw: 140,
  /** Going sideways, the share of its way off the body's middle a puff keeps: arms swing, and one born at the end of a stride hung in the clear as a dark spot. */
  close: 0.7,
  /** the speed, world px a second, from which a body counts as going */
  going: 24,
  /** a move longer than this in one frame (world px) is a jump, not a walk: the smoke starts over at the new place */
  jump: 32,
} as const;

/** The trails behind a body that goes, one a height: joined to the body, narrowing, bending slowly, gone when it stands. Each is a chain of `links` small drawings with a firm edge. */
export const TRAIL_RULES = {
  /** where each begins, as a share of the body's height above its soles: shoulder, elbow, hip */
  at: [0.76, 0.58, 0.42],
  links: 6,
  /** ms of the body's move each is long, */
  lag: 95,
  /** of which this share up or down the screen (a trail that stood up over the shoulders read as a horn), */
  tall: 0.5,
  /** and the art px its end hangs, being heavy, and leans out from the body when that goes up or down the screen */
  droop: 6,
  lean: 2,
  /** art px of it that lie inside the body's edge, so that it is never seen to begin beside it */
  root: 4,
  /** art px across at the body and at its end */
  across: [6.5, 2],
  /** the darkness of a link at the body and at the end, 0 to 1 */
  dark: [0.55, 0.14],
  /** the share of its darkness it keeps when the body goes up or down the screen and it lies along the body */
  upright: 0.6,
  /** ms of one slow wave along it, how far its end goes to a side, art px, and how much of its length comes and goes with it */
  wave: 1500,
  bend: 2.5,
  breath: 0.15,
  /** ms in which its root follows the body's edge from one drawing to the next */
  root_ms: 90,
} as const;

/** The two drawings the smoke is made of, as a darkness 0 to 1 at `r` of the half width: a soft round puff, */
export function puffTexel(r: number): number {
  const q = Math.max(0, Math.min(1, (1 - r) / 0.8));
  return q * q * (3 - 2 * q);
}
/** and a trail's link, whose edge can be read. */
export function linkTexel(r: number): number {
  return Math.max(0, Math.min(1, (1 - r) / 0.35));
}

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
  private readonly rootX = new Float32Array(TRAIL_RULES.at.length);
  private readonly rootY = new Float32Array(TRAIL_RULES.at.length);
  /** the body's speed, world px a ms, eased */
  private vx = 0;
  private vy = 0;
  private at = NaN;
  private atX = NaN;
  private atY = NaN;

  constructor(readonly puffs: number, private readonly seed = 0) {
    this.count = puffs + TRAIL_RULES.at.length * TRAIL_RULES.links;
    this.x = new Float32Array(this.count);
    this.y = new Float32Array(this.count);
    this.long = new Float32Array(this.count);
    this.wide = new Float32Array(this.count);
    this.turn = new Float32Array(this.count);
    this.shade = new Float32Array(this.count);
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
    const R = SMOKE_RULES;
    let mx = bx - this.atX;
    let my = by - this.atY;
    const fresh = !(Math.hypot(mx, my) <= R.jump);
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
    const aside = Math.min(1, (Math.abs(this.vx) * 1000) / R.going);
    const pace = Math.min(1, (Math.hypot(this.vx, this.vy) * 1000) / R.going);
    const rows = points.rows.length - 1;
    if (rows <= 0) {
      this.shade.fill(0);
      return;
    }
    const top = (points.ys[0]! + 0.5 - oy) * sy;
    const soles = (points.ys[points.rows[rows]! - 1]! + 0.5 - oy) * sy;
    const tall = Math.max(1e-6, soles - top);
    this.stepPuffs(now, points, ox, oy, sx, sy, art, soles, tall, 1 - aside * (1 - R.close));
    this.stepTrails(now, points, ox, oy, sx, sy, art, fresh ? 1 : 1 - Math.exp(-dt / TRAIL_RULES.root_ms), aside, pace);
  }

  private stepPuffs(now: number, points: BirthPoints, ox: number, oy: number, sx: number, sy: number, art: number, soles: number, tall: number, close: number): void {
    const R = SMOKE_RULES;
    const born = Math.max(1, Math.ceil((points.rows.length - 1) * (1 - R.knee[1])));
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
        const side = i % R.front === 0 ? 0 : (((nth % 2) + 2) % 2) * 2 - 1;
        const spot = points.xs[k]! + (side === 0 ? draw(i + this.seed * 977, cycle) : (side + 1) / 2) * (points.xs[last]! - points.xs[k]!);
        while (k < last && Math.abs(points.xs[k + 1]! - spot) <= Math.abs(points.xs[k]! - spot)) k++;
        this.bornX[i] = (points.xs[k]! + 0.5 - ox) * sx;
        this.bornY[i] = (points.ys[k]! + 0.5 - oy) * sy;
        this.side[i] = side * Math.sign(sx);
      }
      this.age[i] = age;
      const sway = (Math.sin((age + i * 0.37) * Math.PI * 2) - Math.sin(i * 0.37 * Math.PI * 2)) * (R.sway / 2 / art);
      this.x[i] = (this.bornX[i]! + (this.side[i]! * R.out * age) / art) * close - this.vx * R.lag + sway;
      this.y[i] = this.bornY[i]! - this.vy * R.lag + (R.fall / art) * age * (0.4 + 0.6 * age);
      this.long[i] = this.wide[i] = (R.across[0] + (R.across[1] - R.across[0]) * age) / art;
      const up = (soles - this.y[i]!) / tall;
      this.shade[i] = puffFade(age) * Math.max(0, Math.min(1, (up - R.knee[0]) / (R.knee[1] - R.knee[0]))) * (i % R.front === 0 ? R.frontShare : 1);
    }
  }

  private stepTrails(now: number, points: BirthPoints, ox: number, oy: number, sx: number, sy: number, art: number, follow: number, aside: number, pace: number): void {
    const T = TRAIL_RULES;
    const rows = points.rows.length - 1;
    for (let j = 0; j < T.at.length; j++) {
      // behind a body that goes sideways; on its two sides in turn when it goes up or down the screen
      const side = aside > 0.5 ? -Math.sign(this.vx) : j % 2 ? 1 : -1;
      const row = Math.min(rows - 1, Math.floor(rows * (1 - T.at[j]!)));
      const end = side * Math.sign(sx) < 0 ? points.rows[row]! : points.rows[row + 1]! - 1;
      this.rootX[j] = this.rootX[j]! + ((points.xs[end]! + 0.5 - ox) * sx - this.rootX[j]!) * follow;
      this.rootY[j] = this.rootY[j]! + ((points.ys[end]! + 0.5 - oy) * sy - this.rootY[j]!) * follow;
      const wave = now / T.wave + j * 0.37;
      const breath = 1 - T.breath + T.breath * Math.sin(wave * Math.PI * 2);
      const lx = (-this.vx * T.lag + ((side * T.lean) / art) * pace * (1 - aside)) * breath;
      const ly = -this.vy * T.lag * T.tall * breath;
      const hang = (T.droop / art) * pace;
      const flat = Math.max(1e-6, Math.hypot(lx, ly + hang));
      const px = -(ly + hang) / flat;
      const py = lx / flat;
      // its first art px lie inside the body
      const inside = (-side * T.root) / art;
      // the place at `u` of the way: straight behind, hanging more the further out, and a wave that runs to its end
      let fromX = 0;
      let fromY = 0;
      for (let k = 0; k <= T.links; k++) {
        const u = k / T.links;
        const off = (T.bend / art) * pace * u * Math.sin((wave - u * 0.7) * Math.PI * 2);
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
          this.shade[i] = (T.dark[0] + (T.dark[1] - T.dark[0]) * mid) * Math.min(1, (flat * art) / T.root) * pace * (1 - (1 - T.upright) * (1 - aside));
        }
        fromX = x;
        fromY = y;
      }
    }
  }
}
