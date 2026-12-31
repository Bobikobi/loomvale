import { seeded } from './flicker';
import { fireBurn } from './fire-strength';
import { FLAME_LEVELS, PAINTED_LIGHTS } from './light';

/** How fast a camp fire moves, on the pace it was first set at: its shapes, how long each stays and its light's flicker all go by it, so a step is no larger than it was. The wind hurries it further. */
const PACE = 1.2;

/**
 * What makes a camp fire's flame a living one: no two seconds of it are the same. Every fire has one `heat` that wanders by its own seed, quicker and wider in the wind the fire stands in, lower in
 * the rain, up with a fed log. Everything else follows it: which of the sheet's drawings comes next and how long it stays, how tall and how broad the flame is, the swells that climb it, its own sway and
 * the colour of every part (a strong flame is golden and pale, a weak one red). Its smoke reads the same `heat` (fire-smoke.ts). Pure: no scene, no clock of its own.
 */
export const FLAME_LIFE_LOOK = {
  pace: PACE,
  /** how long one drawing stays, ms, drawn anew each time; a gale takes up to `hurry` off it */
  hold: [58 / PACE, 118 / PACE] as readonly [number, number],
  hurry: 0.22,
  /** how many times a second the heat turns: in still air, and what a full gale adds */
  turns: 0.42,
  gustTurns: 1.1,
  /** how far the heat wanders to either side of its middle, and what a gale adds */
  reach: 0.44,
  gustReach: 0.12,
  middle: 0.5,
  gustHeat: 0.12,
  rainHeat: 0.3,
  feedHeat: 0.35,
  /** the flame's height and width by the heat: cool to hot, a share of the stage's own */
  height: [0.7, 1.26] as readonly [number, number],
  width: [1.1, 0.95] as readonly [number, number],
  /**
   * The pulse of a wood fire: the flame stretches up and lets its tip go, one and a half to two times a second for a fire of half a metre to a metre (f = 1.5 / the square root of its width), no two beats the same
   * length or strength. `puffHeight` of its height at the strongest; the climb takes `puffRise` of the beat, the fall is the quicker part. The drawings follow it: the tall ones at its top.
   */
  puff: [1.3, 2.1] as readonly [number, number],
  puffHeight: 0.24,
  puffRise: 0.62,
  puffDrawing: 0.45,
  /** how often a low drawing is followed by one on the other side */
  over: 0.4,
  /** the swells that climb the flame: how much they change a band's heat and width, how fast they climb */
  swell: 0.3,
  swellWidth: 0.13,
  climb: 1.9,
  /** ms between two looks of its light at the heat (PAINTED_LIGHTS.fire's own) */
  lightEvery: PAINTED_LIGHTS.fire.flicker.every / PACE,
  /** the steps its light's strength stands at (fireBurn), and how far off it may stand between two of the flicker's steps, which lay the pool anew: a change this large does not wait for one */
  burnStep: 0.05,
  burnWait: 0.1,
  /** ms after which any change of strength or lean is laid without a step of the flicker */
  lightWait: 1000,
  /** the pool's middle goes with the flame's lean, art px of the ground in a storm: with it a pool at its widest (124 lit px, light.ts) still ends inside its box of 133. It follows over `leanMs` */
  lean: 8,
  leanMs: 900,
  /** its own sway, radians on the lean, and how far a band strays from the bend, in the flame's art px at the tip */
  sway: 0.13,
  stray: 1.7,
  /** how much cooler than its foot the tip burns */
  tip: 0.2,
  /** the weak flame's colour, multiplied: red, or amber; the strong flame's, screened: gold, or pale. The fire drifts between the two slowly */
  weak: [[255, 118, 72], [255, 168, 96]] as const,
  strong: [[52, 58, 6], [58, 66, 46]] as const,
} as const;

/**
 * Which of the sheet's twelve drawings may follow which: only pairs whose pixels are near enough to read as one flame moving (each was measured against each: about 140 changed art pixels or fewer). A tip that breaks
 * off (7 to 8) breaks off one way only. The first of the 12 rows is drawing 0.
 */
export const FLAME_NEXT: readonly (readonly number[])[] = [
  [1, 2, 9, 10, 11], [0, 2, 3, 9, 10, 11], [0, 1, 3], [1, 2, 4, 5, 6, 7], [3, 5, 6], [3, 4, 6], [3, 4, 5, 7], [3, 6, 8], [1, 9], [0, 1, 2, 10], [0, 1, 11], [0, 1, 10],
];
/**
 * Every drawing also stands in the sheet mirrored (`campfireSheet`, the flame alone, never its wood), so the tall tongue of one beat leans over the other shoulder in the next. The way over is only between the low drawings,
 * the only ones near enough to their mirror (143 to 154 changed art pixels): from which, to which.
 */
const OVER: Readonly<Record<number, number>> = { 0: 11, 10: 0, 11: 0 };

/** how tall each drawing's flame stands, 0 low to 1 high: a hot fire goes for the tall ones */
const TALL = [0.1, 0.2, 0.35, 0.7, 0.8, 0.9, 1, 1, 0.55, 0.15, 0, 0.05];

/** where the pulse stands on the whole: half of a beat of middling strength */
const PUFF_MEAN = 0.34;

const clamp = (n: number): number => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (n: number): number => n * n * (3 - 2 * n);

/** Smooth seeded noise, -1 to 1: a value for every whole number, eased between. */
function wander(seed: number, at: number): number {
  const i = Math.floor(at);
  return mix(point(seed, i), point(seed, i + 1), smooth(at - i));
}
function point(seed: number, i: number): number {
  let n = Math.imul(seed ^ Math.imul(i, 0x9e3779b1), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
}

export class FlameLife {
  /** which of the twelve drawings it is at */
  frame: number;
  /** whether it burns the other way round: `drawing` is what to show */
  mirrored = false;
  /** 0 a weak flame, 1 a strong one */
  heat = 0.5;
  /** how much of its strength it has just lost, 0 to 1: what the smoke answers with a puff */
  sink = 0;
  /** the step its light stands at (light.ts FLAME_LEVELS), read off the heat on the light's own slow beat, so the pool is drawn no more often than before */
  level = 0;
  fuelLevel = 0;
  /** how strongly it lights the ground (fireBurn), and how far the wind has laid that light over, whole art px: both change with a step of the light alone */
  burn = 0;
  lean = 0;
  private laid = 0;
  private litAt = -Infinity;
  /** on the stage's own size */
  height = 1;
  width = 1;
  /** on the wind's lean, radians */
  sway = 0;
  /** for every band, top first: its width on the flame's, its stray from the bend in art px of the flame */
  readonly widths: Float32Array;
  readonly strays: Float32Array;
  /** the heat at every edge between bands, the top's first: one more than there are bands */
  readonly heats: Float32Array;
  /** 0 red and gold, 1 amber and pale */
  hue = 0.5;
  private readonly rng: () => number;
  private last = -Infinity;
  private next = 0;
  private before = -1;
  private turn = 0;
  private climb = 0;
  private slow = 0;
  private wind = 0;
  private wet = 0;
  private beat = -1;
  /** the pulse: how far into this beat (0 to 1), its beats a second, its strength, and where it stands now (0 low to 1 stretched) */
  private puffAt = 0;
  private puffHz = 1.7;
  private puffSize = 0.6;
  private puff = 0;

  constructor(private readonly seed: number, private readonly bands: number) {
    this.rng = seeded(seed);
    this.frame = Math.floor(this.rng() * FLAME_NEXT.length);
    this.widths = new Float32Array(bands).fill(1);
    this.strays = new Float32Array(bands);
    this.heats = new Float32Array(bands + 1).fill(0.5);
  }

  /** the frame of the sheet to show: the twelve drawings, then the twelve mirrored */
  get drawing(): number {
    return this.frame + (this.mirrored ? FLAME_NEXT.length : 0);
  }

  /** On to `time` (ms). `wind`: how hard it blows at the fire (0 still, 1 the valley's gust, 2.5 a storm); `rain` 0 to 1; `flare`: a fed log's, 0 to 1. */
  step(time: number, wind: number, rain: number, flare: number, strength = 1): void {
    const look = FLAME_LIFE_LOOK;
    // a clock that stood still or was set back (a visit indoors, a held page) goes on from here
    const gap = time < this.last || time - this.last > 1000 ? 16 : time - this.last;
    if (time === this.last) return;
    this.last = time;
    const s = (gap / 1000) * look.pace;
    const ease = 1 - Math.exp(-gap / 260);
    this.wind = mix(this.wind, clamp(Math.abs(wind) / 2), ease);
    this.laid = mix(this.laid, Math.max(-1, Math.min(1, wind / 2.5)), 1 - Math.exp(-gap / look.leanMs));
    this.wet = mix(this.wet, clamp(rain), ease);
    const { seed } = this;
    this.turn += s * (look.turns + look.gustTurns * this.wind);
    this.climb += s * look.climb * (1 + this.wind);
    this.slow += s * 0.11;
    const wave = 0.95 * wander(seed, this.turn) + 0.5 * wander(seed + 1, this.turn * 2.7);
    const heat = clamp(look.middle + look.gustHeat * this.wind - look.rainHeat * this.wet + look.feedHeat * flare + (look.reach + look.gustReach * this.wind) * wave);
    const lost = Math.max(0, this.heat - heat) / Math.max(0.001, s);
    // the first look at a fire is not a change of it
    this.heat = this.next === 0 ? heat : mix(this.heat, heat, 1 - Math.exp(-gap / 70));
    this.sink = mix(this.sink, clamp(lost), 1 - Math.exp(-gap / 350));
    if (Math.floor(time / look.lightEvery) !== this.beat) {
      this.beat = Math.floor(time / look.lightEvery);
      this.fuelLevel = Math.round((strength - 1) * FLAME_LEVELS);
      const level = Math.max(-FLAME_LEVELS, Math.min(FLAME_LEVELS, Math.round((2 * this.heat - 1) * 1.2 * FLAME_LEVELS)));
      const burn = Math.round(fireBurn(strength, flare, this.wet) / look.burnStep) * look.burnStep;
      const lean = Math.round(look.lean * Math.sign(this.laid) * Math.abs(this.laid) ** 0.65);
      if (level !== this.level || Math.abs(burn - this.burn) >= look.burnWait - 1e-6 || ((burn !== this.burn || lean !== this.lean) && Math.abs(time - this.litAt) >= look.lightWait)) {
        this.level = level;
        this.burn = burn;
        this.lean = lean;
        this.litAt = time;
      }
    }
    this.hue = 0.5 + 0.5 * wander(seed + 2, this.slow);
    this.stepPuff(s);
    this.height = mix(look.height[0], look.height[1], this.heat) * (1 + look.puffHeight * (this.puff - PUFF_MEAN));
    this.width = mix(look.width[0], look.width[1], this.heat);
    this.sway = look.sway * (0.7 * wander(seed + 3, this.turn * 1.6) + 0.5 * wander(seed + 4, this.climb * 0.9));
    const { bands } = this;
    for (let i = 0; i <= bands; i++) {
      const up = 1 - i / bands;
      const swell = wander(seed + 5, this.climb - up * 1.7);
      this.heats[i] = clamp(this.heat + look.swell * swell - look.tip * (up - 0.35));
      if (i === bands) break;
      // the foot stays on its wood
      const free = smooth(clamp(up * 1.6));
      this.widths[i] = 1 + look.swellWidth * swell * free;
      this.strays[i] = look.stray * wander(seed + 6, this.climb * 1.2 - up * 2.1) * free * up;
    }
    if (this.next === 0 || time - this.next > 500 || this.next - time > 500) this.next = time + mix(look.hold[0], look.hold[1], this.rng());
    if (time < this.next) return;
    this.next = Math.max(time, this.next + this.hold());
    const from = this.frame;
    this.frame = this.pick();
    this.before = from;
  }

  private stepPuff(s: number): void {
    const { puff, puffRise } = FLAME_LIFE_LOOK;
    this.puffAt += s * this.puffHz * (1 + 0.25 * this.wind);
    if (this.puffAt >= 1) {
      this.puffAt %= 1;
      this.puffHz = mix(puff[0], puff[1], this.rng());
      this.puffSize = mix(0.35, 1, this.rng());
    }
    const up = this.puffAt < puffRise ? this.puffAt / puffRise : (1 - this.puffAt) / (1 - puffRise);
    this.puff = this.puffSize * smooth(up);
  }

  private hold(): number {
    const { hold, hurry } = FLAME_LIFE_LOOK;
    return mix(hold[0], hold[1], this.rng()) * (1 - hurry * this.wind);
  }

  /** A strong fire goes for the tall drawings, a weak one for the low; straight back to the drawing it came from only seldom. */
  private pick(): number {
    const over = OVER[this.frame];
    if (over !== undefined && this.rng() < FLAME_LIFE_LOOK.over) {
      this.mirrored = !this.mirrored;
      return over;
    }
    const ways = FLAME_NEXT[this.frame]!;
    let sum = 0;
    for (const to of ways) sum += this.want(to);
    let at = this.rng() * sum;
    for (const to of ways) if ((at -= this.want(to)) < 0) return to;
    return ways[ways.length - 1]!;
  }

  private want(to: number): number {
    const off = TALL[to]! - clamp(this.heat + FLAME_LIFE_LOOK.puffDrawing * (this.puff - PUFF_MEAN));
    return (0.06 + Math.exp(-5 * off * off)) * (to === this.before ? 0.15 : 1);
  }
}

export interface FlameTint {
  /** the colours at the band's top and foot */
  top: number;
  foot: number;
  /** true: screened over the drawing (a strong flame); false: multiplied into it (a weak one) */
  strong: boolean;
}

const pack = (r: number, g: number, b: number): number => (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);

function colourAt(heat: number, hue: number, strong: boolean, under: number): number {
  const { weak, strong: hot } = FLAME_LIFE_LOOK;
  if (strong) {
    const t = clamp((heat - 0.5) * 2);
    return pack(mix(hot[0][0], hot[1][0], hue) * t, mix(hot[0][1], hot[1][1], hue) * t, mix(hot[0][2], hot[1][2], hue) * t);
  }
  const t = clamp((0.5 - heat) * 2);
  const share = (c: number, i: 0 | 1 | 2): number => c * mix(1, mix(weak[0][i], weak[1][i], hue) / 255, t);
  return pack(share((under >> 16) & 255, 0), share((under >> 8) & 255, 1), share(under & 255, 2));
}

/**
 * The colour of band `i` into `out`. At a heat of a half the drawing is as it was drawn, on both sides of it, so a band changes from one way to the other with no step. `under`: the stage's own tint (a low fire's), which a band
 * wears at every heat; it is multiplied, so a fire that has one is never screened.
 */
export function flameTint(life: FlameLife, i: number, out: FlameTint, under = 0xffffff): FlameTint {
  const top = life.heats[i]!;
  const foot = life.heats[i + 1]!;
  out.strong = under === 0xffffff && top + foot > 1;
  out.top = colourAt(top, life.hue, out.strong, under);
  out.foot = colourAt(foot, life.hue, out.strong, under);
  return out;
}
