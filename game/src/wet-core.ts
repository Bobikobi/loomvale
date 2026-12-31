/**
 * The ground wets patch by patch in the rain and dries the same way, pure half (the owner, 07.12: "patches darken one by one as the rain goes on, by its strength, and it dries the same
 * way, gradually and at random, never all at once"). This file says how wet a patch is and how much water stands on it; nothing here draws.
 *
 * How it works. A patch is a tank that the rain fills and dry air empties. It stays pale until the tank is past the patch's own `start`, darkens over the kind's `ramp`, and then takes
 * some `spare` that has to dry off before it pales again. Start, spare and drying speed are three separate draws from the hash of its place, so the patches turn in a scattered order and
 * dry in another one. A low spot is a second tank over a small round of patches: it begins to fill when every ground under it is full, deepest patch first, and shrinks from its edge.
 *
 * Nothing is stored. The rain comes and goes inside its day, and a day's spells are known from its draw (air.ts `fallsOf`), so the state at a tick is played through from the days before
 * it: a reload gives the same picture. The walk back is bounded: a dry day always empties every tank (`DRY_OUT` is under the shortest day the schema allows), so only the unbroken run of
 * rain days up to now counts, and `runDays` of it at most.
 *
 * Amounts are ms of rain at strength 1, the rain the owner approved (air.ts `FULL_RAIN`); times are ms of the world's tick.
 */
import { hash } from './painted-blades-core';

/** patches along a tile's side: a patch is half a tile, so a screen of 30 x 17 tiles is 2040 of them */
export const PATCHES_PER_TILE = 2;
/** a value moves in this many steps between 0 and 255, so a patch is redrawn at most this often on its way */
export const WET_STEPS = 15;
export const WET_STEP = 255 / WET_STEPS;
/** and standing water in this many, so its edge creeps and never jumps: a full puddle sinks through all of them in 300 s of dry air */
export const PUDDLE_STEPS = 255;
export const PUDDLE_STEP = 255 / PUDDLE_STEPS;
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
  /** the same in a low spot, where the water runs to: it is full by PUDDLE_FROM. Only a kind water can stand on has it (NATURE section 4: path and cobble; sand drinks) */
  lowStart?: readonly [number, number];
  /** the rain from the first step of dark to the last */
  ramp: number;
  /** the rain it holds past full, which dries off before it begins to pale */
  spare: readonly [number, number];
  /** the ms of rain that one ms of dry air takes away */
  dry: readonly [number, number];
}

const S = 1000;
/** Stone and paving first and fast, earth and grass slower, sand last (it drinks). Water is never wetter than it is, so it has no row. */
export const WET_KINDS: Readonly<Record<Exclude<WetKind, 'water'>, KindRow>> = {
  stone: { start: [2 * S, 32 * S], lowStart: [2 * S, 32 * S], ramp: 30 * S, spare: [5 * S, 65 * S], dry: [0.6, 1] },
  earth: { start: [15 * S, 135 * S], lowStart: [5 * S, 30 * S], ramp: 60 * S, spare: [10 * S, 110 * S], dry: [0.75, 1] },
  grass: { start: [30 * S, 210 * S], ramp: 75 * S, spare: [10 * S, 170 * S], dry: [0.8, 1.1] },
  sand: { start: [40 * S, 240 * S], ramp: 90 * S, spare: [0, 60 * S], dry: [0.9, 1.3] },
};

/** The painted land's ground letters (`game/painted/<scene>.ground.json`: s stone and paving, e earth, g grass, w water). It has no letter for sand yet. */
export const WET_KIND_OF: Readonly<Record<string, WetKind>> = { s: 'stone', e: 'earth', g: 'grass', w: 'water' };

/** The rain after which a low spot begins to fill: by then the ground in it is full, stone and earth. */
export const PUDDLE_FROM = 90 * S;
/** the rain from there to a full puddle, and the ms of rain one ms of dry air takes off standing water: a full puddle is gone in 300 s, six hours of the game's day (the manager, 27.12) */
export const PUDDLE_FILL = 240 * S;
export const PUDDLE_DRY = 0.8;
/** the same once no water stands: faster than any ground that can hold a puddle dries, so water never comes back to ground that is not full again */
export const POOL_SINK = 1.5;
/** low spots: at most one in a square of this many patches, in this share of the squares, with a radius in patches between the two */
export const LOW_CELL = 8;
export const LOW_SHARE = 0.5;
export const LOW_RADIUS = [1.6, 3.2] as const;

/** The longest any patch takes to dry to nothing, its puddle first. */
export const DRY_OUT = Math.max(...Object.values(WET_KINDS).map((k) => Math.max(k.start[1] + k.ramp + k.spare[1], k.lowStart ? k.lowStart[1] + k.ramp + k.spare[1] + (k.dry[0] * PUDDLE_FILL) / PUDDLE_DRY : 0) / k.dry[0]));
/** The days of an unbroken run of rain that are read, today with them: 7,200 s of them, 6 of the game's days and 12 of the shortest, and never under 6. By then what fell before changes no patch (wet-core.test.ts). */
export const runDays = (dayMs: number): number => Math.max(6, Math.ceil(7_200_000 / dayMs));

/** A stretch of rain of one strength inside its day, in ms from the day's start. */
export interface Fall {
  from: number;
  to: number;
  strength: number;
}

/** The rain as the game gives it: the stretches of each game day of one region in their order (air.ts `fallsOf`), none on a dry day and on a day nobody knows. The same list for the same day. */
export interface RainDays {
  dayMs: number;
  falls: (day: number) => readonly Fall[];
}

const DRY: readonly Fall[] = [];
/** A day it rains through at one strength. */
export const wholeDay = (strength: number, dayMs: number): readonly Fall[] => (strength > 0 ? [{ from: 0, to: dayMs, strength }] : DRY);

/** What the days up to a tick have done, the same for every patch of the region. */
export interface WetWeather {
  tick: number;
  /** the run's stretches from its first drop to the end of the tick's day, rain and dry air (strength 0) in turn, each ending where the next begins; none on a day with no rain in its run */
  course: readonly Fall[];
  /** the tick the day ends */
  until: number;
}

/** The weather's course around `tick`: the days in a row it rained up to it, and its own day to the end. */
export function weatherAt(rain: RainDays, tick: number): WetWeather {
  const { dayMs } = rain;
  const day = Math.floor(tick / dayMs);
  const until = (day + 1) * dayMs;
  const course: Fall[] = [];
  const back = runDays(dayMs) - 1;
  let first = day;
  while (first > 0 && day - first < back && rain.falls(first - 1).length > 0) first--;
  let end = -1;
  for (let d = Math.max(0, first); d <= day; d++) {
    for (const f of rain.falls(d)) {
      const from = d * dayMs + f.from;
      if (end >= 0 && from > end) course.push({ from: end, to: from, strength: 0 });
      end = d * dayMs + f.to;
      course.push({ from, to: end, strength: Math.max(FAINTEST, Math.min(STRONGEST, f.strength)) });
    }
  }
  if (end >= 0 && end < until) course.push({ from: end, to: until, strength: 0 });
  return { tick, course, until };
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
  const steps = Math.round(WET_STEPS * (1 - (1 - COVER_DARK) * c));
  // water stands only where the ground gets fully wet, so never under a cover that keeps it paler
  const low = k.lowStart && steps === WET_STEPS ? lowAt(seed, x, y, set) : 0;
  const start = between(low > 0 ? k.lowStart! : k.start, hash(x, y, seed + 1));
  return {
    start,
    ramp: k.ramp,
    cap: start + k.ramp + between(k.spare, hash(x, y, seed + 2)),
    dry: between(k.dry, hash(x, y, seed + 3)),
    steps,
    through: 1 - (1 - COVER_THROUGH) * c,
    low,
  };
}

/** What a patch holds: the rain in its ground, and the rain in the low spot over it, of which what is past `PUDDLE_FROM` stands as water. */
export interface WetState {
  tank: number;
  pool: number;
}

/**
 * `ms` of one stretch pass over a patch. Water that stands on it dries off first, and its ground is held full meanwhile. With no water left the low spot's own tank empties faster than
 * any ground that can hold a puddle, so water never comes back to a patch that is not full again.
 */
function pass(p: WetPatch, st: WetState, strength: number, ms: number): void {
  if (strength > 0) {
    const fell = strength * p.through * ms;
    st.tank = Math.min(p.cap, st.tank + fell);
    st.pool = Math.min(PUDDLE_FROM + PUDDLE_FILL, st.pool + fell);
    return;
  }
  const held = waterFor(st.pool);
  st.tank = Math.max(0, st.tank - p.dry * Math.max(0, ms - (p.low > 0 ? held : 0)));
  st.pool = ms <= held ? st.pool - PUDDLE_DRY * ms : Math.max(0, Math.min(st.pool, PUDDLE_FROM) - POOL_SINK * (ms - held));
}

/** How long a low spot still holds water in dry air: its ground stays full as long. */
const waterFor = (pool: number): number => Math.max(0, pool - PUDDLE_FROM) / PUDDLE_DRY;

function stateAt(p: WetPatch, w: WetWeather): WetState {
  const st = { tank: 0, pool: 0 };
  for (const f of w.course) {
    if (f.from >= w.tick) break;
    pass(p, st, f.strength, Math.min(f.to, w.tick) - f.from);
  }
  return st;
}

const wetSteps = (p: WetPatch, tank: number): number => (tank >= p.start + p.ramp ? p.steps : Math.max(0, Math.floor(((tank - p.start) / p.ramp) * p.steps)));
const puddleSteps = (p: WetPatch, pool: number): number => (p.low > 0 ? Math.max(0, Math.floor(((pool - PUDDLE_FROM) / PUDDLE_FILL - (1 - p.low)) * PUDDLE_STEPS)) : 0);

/** How wet the patch is, 0 (dry) to 255, in steps of WET_STEP. */
export const wetnessOf = (p: WetPatch, w: WetWeather): number => wetSteps(p, stateAt(p, w).tank) * WET_STEP;
/** How much water stands on it, 0 to 255 (the middle of the deepest spot), in steps of PUDDLE_STEP; above 0 only where the wetness is 255. */
export const puddleOf = (p: WetPatch, w: WetWeather): number => puddleSteps(p, stateAt(p, w).pool) * PUDDLE_STEP;

/** The ms into a stretch of this strength at which the patch, holding `st` at its start, shows another step; Infinity when none comes of it. */
function changeIn(p: WetPatch, st: WetState, strength: number): number {
  const n = wetSteps(p, st.tank);
  const m = puddleSteps(p, st.pool);
  let at = Infinity;
  if (strength > 0) {
    const rate = strength * p.through;
    if (n < p.steps) at = (p.start + (p.ramp * (n + 1)) / p.steps - st.tank) / rate;
    const goal = 1 - p.low + (m + 1) / PUDDLE_STEPS;
    if (p.low > 0 && goal <= 1) at = Math.min(at, (PUDDLE_FROM + PUDDLE_FILL * goal - st.pool) / rate);
    return at;
  }
  if (n > 0) at = (p.low > 0 ? waterFor(st.pool) : 0) + (st.tank - p.start - (p.ramp * n) / p.steps) / p.dry;
  if (m > 0) at = Math.min(at, (st.pool - PUDDLE_FROM - PUDDLE_FILL * (1 - p.low + m / PUDDLE_STEPS)) / PUDDLE_DRY);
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
  /** what each patch held at the start of the stretch it was last worked out in, and that stretch's place in the course */
  private readonly tank: Float64Array;
  private readonly pool: Float64Array;
  private readonly stretch: Uint16Array;
  private readonly st: WetState = { tank: 0, pool: 0 };
  private weather?: WetWeather;
  private at = -1;
  private due = 0;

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
    this.tank = new Float64Array(n);
    this.pool = new Float64Array(n);
    this.stretch = new Uint16Array(n);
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
    const all = back || !this.weather || beat >= this.weather.until;
    if (all) {
      this.weather = weatherAt(this.rain, beat);
      this.tank.fill(0);
      this.pool.fill(0);
      this.stretch.fill(0);
    }
    const w = this.weather!;
    let count = 0;
    let due = w.until;
    for (let i = 0; i < this.patches.length; i++) {
      const p = this.patches[i];
      if (!p) continue;
      if (all || this.next[i]! <= beat) {
        this.visits++;
        const next = this.work(i, p, w, beat);
        const wet = wetSteps(p, this.st.tank) * WET_STEP;
        const pud = puddleSteps(p, this.st.pool) * PUDDLE_STEP;
        if (wet !== this.wetness[i] || pud !== this.puddle[i]) {
          this.wetness[i] = wet;
          this.puddle[i] = pud;
          this.changed[i] = this.revision + 1;
          count++;
        }
        // a ms early, so a rounded number never makes a change late; a beat that finds nothing asks again at the next
        this.next[i] = Math.max(beat + BEAT_MS, Math.ceil((next - 1) / BEAT_MS) * BEAT_MS);
      }
      due = Math.min(due, this.next[i]!);
    }
    if (count > 0) this.revision++;
    this.at = beat;
    this.due = due;
    return count;
  }

  /** Leaves in `st` what patch `i` holds at `beat`; the tick of its next change in the weather to come, or the day's end. */
  private work(i: number, p: WetPatch, w: WetWeather, beat: number): number {
    const { st } = this;
    const { course } = w;
    let k = this.stretch[i]!;
    st.tank = this.tank[i]!;
    st.pool = this.pool[i]!;
    while (k < course.length && course[k]!.to <= beat) {
      const f = course[k++]!;
      pass(p, st, f.strength, f.to - f.from);
    }
    // kept at the start of a stretch, so the same sums are done whatever beats a field was asked at, and two fields hold equal values
    this.tank[i] = st.tank;
    this.pool[i] = st.pool;
    this.stretch[i] = k;
    if (k >= course.length) return w.until;
    if (course[k]!.from < beat) pass(p, st, course[k]!.strength, beat - course[k]!.from);
    const [tank, pool] = [st.tank, st.pool];
    let at = beat;
    let next = w.until;
    for (; k < course.length; k++) {
      const f = course[k]!;
      const from = Math.max(at, f.from);
      const change = from + changeIn(p, st, f.strength);
      if (change <= f.to) {
        next = change;
        break;
      }
      pass(p, st, f.strength, f.to - from);
      at = f.to;
    }
    st.tank = tank;
    st.pool = pool;
    return next;
  }

  /** The patches (index into the arrays) changed after `revision`, written into `out`; from 0, every patch that was ever wet. */
  changedSince(revision: number, out: number[] = []): number[] {
    out.length = 0;
    if (revision >= this.revision) return out;
    for (let i = 0; i < this.changed.length; i++) if (this.changed[i]! > revision) out.push(i);
    return out;
  }
}
