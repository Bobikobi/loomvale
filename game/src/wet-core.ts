/**
 * The ground wets patch by patch in the rain and dries the same way, pure half (the owner, 07.12: "patches darken one by one as the rain goes on, by its strength, and it dries the same
 * way, gradually and at random, never all at once"). This file says how wet a patch is and how much water stands on it; nothing here draws.
 *
 * How it works. A patch is a tank that the rain fills and dry air empties. It stays pale until the tank is past the patch's own `start`, darkens over the kind's `ramp`, and then takes
 * some `spare` that has to dry off before it pales again. Start, spare and drying speed are three separate draws from the hash of its place, so the patches turn in a scattered order and
 * dry in another one. A low spot is a second tank over a small round of patches: it begins to fill when every ground under it is full, deepest patch first, and shrinks from its edge.
 *
 * Nothing is stored. The day's sky is one strength a game day (rain.ts `skyLook(...).rain`), so the state at a tick is worked out from the days before it: a reload gives the same picture.
 * The walk back is bounded: a dry day always empties every tank (`DRY_OUT` is under the shortest day the schema allows), so only the unbroken run of rain days up to now counts, and it
 * stops once `DOSE_FULL` has fallen, past which more rain changes nothing (`walkBound`: 3 days for a card at 0.7 and a 20 minute day).
 *
 * Amounts are ms of rain at strength 1; times are ms of the world's tick.
 */
import { hash } from './painted-blades-core';

/** patches along a tile's side: a patch is half a tile, so a screen of 30 x 17 tiles is 2040 of them */
export const PATCHES_PER_TILE = 2;
/** a value moves in this many steps between 0 and 255, so a patch is redrawn at most this often on its way */
export const WET_STEPS = 15;
export const WET_STEP = 255 / WET_STEPS;
/** the state is worked out at whole beats of the tick: at most two updates a second, whatever the frame rate */
export const BEAT_MS = 500;
/** the strongest rain that counts (rain-core.ts holds the same limit), and the faintest: any rain at all wets at least this fast */
export const STRONGEST = 1.5;
export const FAINTEST = 0.25;
/** a closed crown or a roof (cover 1) lets this share of the rain reach the ground, and the ground there gets this share as dark */
export const COVER_THROUGH = 0.2;
export const COVER_DARK = 0.4;

export type WetKind = 'stone' | 'earth' | 'grass' | 'sand' | 'water';

interface KindRow {
  /** the rain a patch takes before it begins to darken, lowest and highest draw */
  start: readonly [number, number];
  /** the rain from the first step of dark to the last */
  ramp: number;
  /** the rain it holds past full, which dries off before it begins to pale */
  spare: readonly [number, number];
  /** the ms of rain that one ms of dry air takes away */
  dry: readonly [number, number];
  /** whether water can stand on it (NATURE section 4: puddles on path and cobble; sand drinks) */
  puddles: boolean;
}

const S = 1000;
/** Stone and paving first and fast, earth and grass slower, sand last (it drinks). Water is never wetter than it is, so it has no row. */
export const WET_KINDS: Readonly<Record<Exclude<WetKind, 'water'>, KindRow>> = {
  stone: { start: [2 * S, 32 * S], ramp: 30 * S, spare: [5 * S, 65 * S], dry: [0.6, 1], puddles: true },
  earth: { start: [15 * S, 135 * S], ramp: 60 * S, spare: [10 * S, 110 * S], dry: [0.75, 1], puddles: true },
  grass: { start: [30 * S, 210 * S], ramp: 75 * S, spare: [10 * S, 170 * S], dry: [0.8, 1.1], puddles: false },
  sand: { start: [40 * S, 240 * S], ramp: 90 * S, spare: [0, 60 * S], dry: [0.9, 1.3], puddles: false },
};

/** The painted land's ground letters (`game/painted/<scene>.ground.json`: s stone and paving, e earth, g grass, w water). It has no letter for sand yet. */
export const WET_KIND_OF: Readonly<Record<string, WetKind>> = { s: 'stone', e: 'earth', g: 'grass', w: 'water' };

/** The rain after which a low spot begins to fill: by then every ground that can hold a puddle is full. */
export const PUDDLE_FROM = Math.max(...Object.values(WET_KINDS).map((k) => (k.puddles ? k.start[1] + k.ramp : 0)));
/** the rain from there to a full puddle, and how fast one goes: no slower than the ground under it dries */
export const PUDDLE_FILL = 240 * S;
export const PUDDLE_DRY = 1.5;
/** low spots: at most one in a square of this many patches, in this share of the squares, with a radius in patches between the two */
export const LOW_CELL = 8;
export const LOW_SHARE = 0.5;
export const LOW_RADIUS = [1.6, 3.2] as const;

/** The longest any patch takes to dry to nothing, its puddle first. */
export const DRY_OUT = Math.max(...Object.values(WET_KINDS).map((k) => (k.start[1] + k.ramp + k.spare[1]) / k.dry[0] + (k.puddles ? PUDDLE_FILL / PUDDLE_DRY : 0)));
/** The rain past which more changes nothing anywhere, under the thickest cover too. */
export const DOSE_FULL = Math.max(PUDDLE_FROM + PUDDLE_FILL, ...Object.values(WET_KINDS).map((k) => k.start[1] + k.ramp + k.spare[1])) / COVER_THROUGH;

/** The rain as the game gives it: a strength for each game day of one region (`skyLook(weatherOf(...), card).rain`), 0 on a dry day and on a day nobody knows. */
export interface RainDays {
  dayMs: number;
  strength: (day: number) => number;
}

/** What the days up to a tick have done, the same for every patch of the region. */
export interface WetWeather {
  /** the rain fallen in the run of rain days that reaches this tick or ended before it */
  dose: number;
  /** how hard it rains now, 0 when it does not */
  strength: number;
  /** how long it has been dry since the run ended */
  dryFor: number;
  /** the tick the day ends, when the strength may change */
  until: number;
}

const strengthOn = (rain: RainDays, day: number): number => {
  const s = day < 0 ? 0 : rain.strength(day);
  return s > 0 ? Math.max(FAINTEST, Math.min(STRONGEST, s)) : 0;
};

/** The most days `weatherAt` reads for a rain never fainter than `least`: today, and the days it takes for `DOSE_FULL` to fall. */
export function walkBound(dayMs: number, least = FAINTEST): number {
  return 1 + Math.ceil(DOSE_FULL / (dayMs * Math.max(FAINTEST, least)));
}

/** The weather's work up to `tick`. Reads back over the days in a row it rained, `walkBound` of them at most. */
export function weatherAt(rain: RainDays, tick: number): WetWeather {
  const { dayMs } = rain;
  const day = Math.floor(tick / dayMs);
  const into = tick - day * dayMs;
  const strength = strengthOn(rain, day);
  let dose = strength * into;
  for (let d = day - 1; dose < DOSE_FULL; d--) {
    const s = strengthOn(rain, d);
    if (s === 0) break;
    dose += s * dayMs;
  }
  return { dose: Math.min(dose, DOSE_FULL), strength, dryFor: strength > 0 ? 0 : into, until: (day + 1) * dayMs };
}

/** One patch's own numbers, fixed by its place, its kind and what stands over it. */
export interface WetPatch {
  start: number;
  ramp: number;
  /** the most its tank holds */
  cap: number;
  dry: number;
  /** the steps it can reach: all of them under the open sky */
  steps: number;
  /** the share of the rain that reaches it */
  through: number;
  /** how deep it lies in a low spot, 0 (holds no water) to 1 */
  low: number;
}

const between = ([a, b]: readonly [number, number], u: number): number => a + (b - a) * u;

/** A low spot set by hand, beside those drawn from the seed: its middle and its radius in patches, and why it lies there. */
export interface SetSpot {
  x: number;
  y: number;
  r: number;
  why: string;
}

/** How deep a patch lies in the low spot it is part of, 1 at the middle to 0 at the edge and outside. No height map exists: the spots are drawn from the seed. */
export function lowAt(seed: number, x: number, y: number, set: readonly SetSpot[] = []): number {
  const cx = Math.floor(x / LOW_CELL);
  const cy = Math.floor(y / LOW_CELL);
  let low = 0;
  for (const s of set) low = Math.max(low, 1 - Math.hypot(x + 0.5 - s.x, y + 0.5 - s.y) / s.r);
  for (let j = cy - 1; j <= cy + 1; j++) {
    for (let i = cx - 1; i <= cx + 1; i++) {
      if (hash(i, j, seed + 11) >= LOW_SHARE) continue;
      const mx = (i + hash(i, j, seed + 12)) * LOW_CELL;
      const my = (j + hash(i, j, seed + 13)) * LOW_CELL;
      low = Math.max(low, 1 - Math.hypot(x + 0.5 - mx, y + 0.5 - my) / between(LOW_RADIUS, hash(i, j, seed + 14)));
    }
  }
  return low;
}

/** The patch at patch column `x`, row `y` (tiles x PATCHES_PER_TILE). `cover`: 0 under the open sky to 1 under a closed crown or a roof. Undefined on water. */
export function patchAt(seed: number, kind: WetKind, x: number, y: number, cover = 0, set: readonly SetSpot[] = []): WetPatch | undefined {
  if (kind === 'water') return undefined;
  const k = WET_KINDS[kind];
  const c = Math.max(0, Math.min(1, cover));
  const start = between(k.start, hash(x, y, seed + 1));
  const steps = Math.round(WET_STEPS * (1 - (1 - COVER_DARK) * c));
  return {
    start,
    ramp: k.ramp,
    cap: start + k.ramp + between(k.spare, hash(x, y, seed + 2)),
    dry: between(k.dry, hash(x, y, seed + 3)),
    steps,
    through: 1 - (1 - COVER_THROUGH) * c,
    // water stands only where the ground gets fully wet, so never under a cover that keeps it paler
    low: k.puddles && steps === WET_STEPS ? lowAt(seed, x, y, set) : 0,
  };
}

/** How long a patch in a low spot stays full after the rain, while the spot still holds water. */
const heldFor = (p: WetPatch, fell: number): number => (p.low > 0 ? Math.max(0, Math.min(PUDDLE_FILL, fell - PUDDLE_FROM)) / PUDDLE_DRY : 0);

function wetSteps(p: WetPatch, w: WetWeather): number {
  const fell = w.dose * p.through;
  const tank = Math.min(p.cap, fell) - p.dry * Math.max(0, w.dryFor - heldFor(p, fell));
  if (tank >= p.start + p.ramp) return p.steps;
  return Math.max(0, Math.floor(((tank - p.start) / p.ramp) * p.steps));
}

function puddleSteps(p: WetPatch, w: WetWeather): number {
  if (p.low <= 0) return 0;
  const water = Math.min(PUDDLE_FILL, w.dose * p.through - PUDDLE_FROM) - PUDDLE_DRY * w.dryFor;
  return Math.max(0, Math.floor((water / PUDDLE_FILL - (1 - p.low)) * WET_STEPS));
}

/** How wet the patch is, 0 (dry) to 255, in steps of WET_STEP. */
export const wetnessOf = (p: WetPatch, w: WetWeather): number => wetSteps(p, w) * WET_STEP;
/** How much water stands on it, 0 to 255 (the middle of the deepest spot), in steps of WET_STEP; above 0 only where the wetness is 255. */
export const puddleOf = (p: WetPatch, w: WetWeather): number => puddleSteps(p, w) * WET_STEP;

/** The ms from now to the patch's next change if the weather holds; Infinity when it has none left. */
export function nextChange(p: WetPatch, w: WetWeather): number {
  const n = wetSteps(p, w);
  const m = puddleSteps(p, w);
  const fell = w.dose * p.through;
  let at = Infinity;
  if (w.strength > 0) {
    const rate = w.strength * p.through;
    if (n < p.steps) at = (p.start + (p.ramp * (n + 1)) / p.steps - fell) / rate;
    const goal = 1 - p.low + (m + 1) / WET_STEPS;
    if (p.low > 0 && goal <= 1) at = Math.min(at, (PUDDLE_FROM + PUDDLE_FILL * goal - fell) / rate);
    return at;
  }
  if (n > 0) at = heldFor(p, fell) + (Math.min(p.cap, fell) - p.start - (p.ramp * n) / p.steps) / p.dry - w.dryFor;
  if (m > 0) at = Math.min(at, (Math.min(PUDDLE_FILL, fell - PUDDLE_FROM) - PUDDLE_FILL * (1 - p.low + m / WET_STEPS)) / PUDDLE_DRY - w.dryFor);
  return at;
}

export interface WetRect {
  /** in patches */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A rectangle of patches (a ground page's, say) kept up to date for a drawer: `advance` each frame, and `changedSince` the revision last drawn says which patches to redraw. The values are
 * the pure functions' own at the tick's beat; this only knows when each patch changes next, so a frame before that is one comparison.
 */
export class WetField {
  /** 0 to 255 a patch, row by row */
  readonly wetness: Uint8Array;
  readonly puddle: Uint8Array;
  /** grows by one with each update that changed a patch */
  revision = 0;
  /** the patches worked out since it was made (the cost, for a test and a proof rig) */
  visits = 0;
  private readonly patches: (WetPatch | undefined)[] = [];
  /** the revision of each patch's last change, and the tick of its next */
  private readonly changed: Uint32Array;
  private readonly next: Float64Array;
  private at = -1;
  private due = 0;
  private until = 0;

  constructor(
    seed: number,
    readonly rect: WetRect,
    kindAt: (x: number, y: number) => WetKind,
    coverAt: (x: number, y: number) => number,
    private readonly rain: RainDays,
    set: readonly SetSpot[] = [],
  ) {
    const n = rect.w * rect.h;
    for (let i = 0; i < n; i++) {
      const x = rect.x + (i % rect.w);
      const y = rect.y + Math.floor(i / rect.w);
      this.patches.push(patchAt(seed, kindAt(x, y), x, y, coverAt(x, y), set));
    }
    this.wetness = new Uint8Array(n);
    this.puddle = new Uint8Array(n);
    this.changed = new Uint32Array(n);
    this.next = new Float64Array(n);
  }

  /** The days' rain is known better than before (a server's first answer, a forced sky): the next `advance` works every patch out again. */
  refresh(): void {
    this.at = -1;
  }

  /** Brings the patches to `tick`; the number that changed. */
  advance(tick: number): number {
    const beat = Math.floor(tick / BEAT_MS) * BEAT_MS;
    const back = this.at < 0 || beat < this.at;
    if (!back && beat < this.due) return 0;
    const all = back || beat >= this.until;
    const w = weatherAt(this.rain, beat);
    let count = 0;
    let due = w.until;
    for (let i = 0; i < this.patches.length; i++) {
      const p = this.patches[i];
      if (!p) continue;
      if (all || this.next[i]! <= beat) {
        this.visits++;
        const wet = wetnessOf(p, w);
        const pud = puddleOf(p, w);
        if (wet !== this.wetness[i] || pud !== this.puddle[i]) {
          this.wetness[i] = wet;
          this.puddle[i] = pud;
          this.changed[i] = this.revision + 1;
          count++;
        }
        // a ms early, so a rounded number never makes a change late; a beat that finds nothing asks again at the next
        this.next[i] = Math.max(beat + BEAT_MS, Math.ceil((beat + nextChange(p, w) - 1) / BEAT_MS) * BEAT_MS);
      }
      due = Math.min(due, this.next[i]!);
    }
    if (count > 0) this.revision++;
    this.at = beat;
    this.due = due;
    this.until = w.until;
    return count;
  }

  /** The patches (index into the arrays) changed after `revision`, written into `out`; from 0, every patch that was ever wet. */
  changedSince(revision: number, out: number[] = []): number[] {
    out.length = 0;
    if (revision >= this.revision) return out;
    for (let i = 0; i < this.changed.length; i++) if (this.changed[i]! > revision) out.push(i);
    return out;
  }
}
