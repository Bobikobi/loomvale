/**
 * The painted page's air that is light or gas, not a thing (a medium, DECISIONS 2026-12-12): motes by day, the sun shaft's dust and fireflies
 * at night. Each is drawn smooth at the screen's pixels in the shared ramps, never on the art grid. This half is pure: what a piece is, where it
 * is at a moment and when the next one is born; painted-air.ts puts it on the screen. Where and when each kind shows, how long it lives, how it
 * moves and how many there are follow the classic door's emitters (world.ts `buildAtmosphere` and `buildAir`, counts in ambient.ts).
 *
 * A piece flies over one point of the ground, chosen at birth: its ground row, which it sorts by under the one depth rule (what stands on a
 * nearer row covers it). Distances in world px, times in ms, speeds in world px a second.
 */
import { AIR_PREFIX } from './idle-air';
import type { Rate } from './ambient';
import { across } from './drift';
import { RAMPS } from './light';

type Range = readonly [number, number];

/** A soft round light: a small full core fading through its halo to nothing. */
export interface Glow {
  /** across, in art px */
  across: number;
  /** the share of the radius the full core takes */
  core: number;
  /** the core's and the halo's colours, both steps of a shared ramp */
  ink: readonly [number, number];
  /** added light (a firefly), or laid over */
  add: boolean;
  /** a hot point in the middle, so it reads as a light and not as a blur: across in art px, a step of a shared ramp */
  heart?: { across: number; ink: number };
}

export interface AirSpec {
  key: `${typeof AIR_PREFIX}${string}`;
  glow: Glow;
  life: Range;
  vx: Range;
  /** down is positive, as on the screen */
  vy: Range;
  /** how high over its ground point a piece is born */
  lift: Range;
  /** opacity through the life, evenly spaced keys */
  alpha: readonly number[];
  /** it gives light of its own: it is drawn over the night's pool, and hidden where a nearer piece covers it */
  lit: boolean;
  /** how many times the classic door's count and birth rate this kind keeps (1 when unsaid) */
  crowd?: number;
  /** it sorts by its ground's tile row, not its own ground row: many small pieces then share a few depths and draw together */
  byRow?: boolean;
}

const PAPER = RAMPS[0]![5]!;
const CREAM = RAMPS[2]![4]!;
const YELLOW = RAMPS[5]![2]!;
const LEAF_LIGHT = RAMPS[1]![4]!;

export const MOTE: AirSpec = {
  key: 'fx-air-mote',
  glow: { across: 8, core: 0.35, ink: [PAPER, YELLOW], add: true },
  life: [4000, 7000],
  vx: [-3, 3],
  vy: [-6, -2],
  lift: [4, 28],
  alpha: [0, 0.9, 0],
  lit: false,
};

export const DUST: AirSpec = {
  key: 'fx-air-dust',
  // a speck and no halo, laid over so the ground under it cannot turn it green: never to be taken for a firefly
  // (eight screen px across: at six it was lost in the painted ground's own speckle)
  glow: { across: 8 / 3, core: 0.67, ink: [PAPER, CREAM], add: false },
  life: [2500, 4500],
  vx: [0.3, 1],
  vy: [-0.6, 0.2],
  lift: [6, 24],
  alpha: [0, 1, 1, 0],
  lit: false,
  crowd: 6,
  byRow: true,
};

export const FLY: AirSpec = {
  key: 'fx-air-fly',
  glow: { across: 12, core: 0.2, ink: [YELLOW, LEAF_LIGHT], add: true, heart: { across: 1, ink: PAPER } },
  life: [3000, 5000],
  vx: [-5, 5],
  vy: [-5, 5],
  lift: [6, 22],
  alpha: [0, 1, 0.2, 1, 0],
  lit: true,
};

export interface AirPiece {
  born: number;
  life: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** the ground row under it, fixed at birth */
  ground: number;
}

const between = (rng: () => number, [lo, hi]: Range): number => lo + rng() * (hi - lo);

/** A piece that shows first at (x, y), born at `now`. */
export function birth(rng: () => number, spec: AirSpec, x: number, y: number, now: number): AirPiece {
  return { born: now, life: between(rng, spec.life), x, y, vx: between(rng, spec.vx), vy: between(rng, spec.vy), ground: y + between(rng, spec.lift) };
}

/** Where a piece is at `now`, or undefined once its life is over. Never snapped to a grid: a medium moves by the screen's pixels. */
export function pieceAt(p: AirPiece, spec: AirSpec, now: number): { x: number; y: number; alpha: number } | undefined {
  const u = (now - p.born) / p.life;
  if (u < 0 || u >= 1) return undefined;
  const t = (now - p.born) / 1000;
  return { x: p.x + p.vx * t, y: p.y + p.vy * t, alpha: across(spec.alpha, u) };
}

/**
 * The column of a painted piece's own picture under column `lx` of the frame drawn: a swaying frame is padded alike on both sides of the piece.
 * Undefined in the padding. (Its rows also shear by a few art px, which a soft light does not show.)
 */
export function pieceColumn(lx: number, frameWide: number, wide: number, flip: boolean): number | undefined {
  const c = (flip ? frameWide - 1 - lx : lx) - ((frameWide - wide) >> 1);
  return c >= 0 && c < wide ? c : undefined;
}

/** the share of the sun shaft's width a speck is born in, so its drift keeps it in the light */
const IN_SHAFT = 0.65;

/** A point inside the sun shaft: somewhere along its centre line (x1, y1)-(x2, y2), and to either side within `width`. */
export function shaftSpot(rng: () => number, [x1, y1, x2, y2]: readonly [number, number, number, number], width: number): [number, number] {
  const along = rng();
  const aside = (rng() - 0.5) * width * IN_SHAFT;
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  return [x1 + (x2 - x1) * along - ((y2 - y1) / len) * aside, y1 + (y2 - y1) * along + ((x2 - x1) / len) * aside];
}

/** One kind's live pieces, in slots that are reused: one birth each `every` ms while it emits, never more than `cap` alive. */
export class AirFlight {
  readonly slots: (AirPiece | undefined)[] = [];
  private next = 0;

  constructor(
    private readonly spec: AirSpec,
    private readonly rate: Rate,
    private readonly rng: () => number,
  ) {}

  /** `spot` says where the next piece shows first. A kind that stops emitting lets its pieces live out. */
  step(now: number, emitting: boolean, spot: () => readonly [number, number]): void {
    let free = -1;
    let alive = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const p = this.slots[i];
      if (p && now - p.born < p.life) alive++;
      else {
        this.slots[i] = undefined;
        if (free < 0) free = i;
      }
    }
    if (!emitting || now < this.next || alive >= this.rate.cap) return;
    this.next = now + this.rate.every;
    const [x, y] = spot();
    this.slots[free < 0 ? this.slots.length : free] = birth(this.rng, this.spec, x, y, now);
  }
}
