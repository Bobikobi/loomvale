/** What a piece of the painting gives the foot shade: its foot, its left edge and its size, in art px. */
export interface FootPiece {
  x0: number;
  fx: number;
  fy: number;
  w: number;
  h: number;
}

/** How the feet are read: `points` of them a piece, side by side on its foot's row over the middle `across` of its width, so a piece half in shade is half dark. */
export const FOOT_POINTS = { points: 5, across: 0.6 } as const;

/**
 * Which pieces' feet stand in another piece's shadow, the standard's rule: a piece's silhouette laid down by the hour's shear, a foot shaded where it is solid. The feet never move, so they are
 * sorted by row once and each shadow asks only the feet its own rows hold: on the valley that is a small share of the 653 x 653 pairs a game minute cost (DECISIONS 2026-12-19). By row and not by
 * column, because a shadow is flat and wide and a foot's points lie side by side: however many they are, they share the row, and no more pairs are met.
 * With one point a piece it is that rule at the foot's own pixel; with more, each point is asked for itself.
 */
export class FootShade {
  /** the pieces by their foot's row */
  private readonly order: Int32Array;
  private readonly row: Float64Array;
  /** each piece's points, `points` columns a piece from the left */
  private readonly cols: Float64Array;
  private readonly all: number;
  private readonly out: Uint8Array;
  /** the pairs and the silhouette's pixels the last call looked at: the counters of the cost */
  pairs = 0;
  reads = 0;

  constructor(private readonly pieces: readonly FootPiece[], readonly points = 1, across: number = FOOT_POINTS.across) {
    const n = pieces.length;
    this.cols = new Float64Array(n * points);
    pieces.forEach((q, i) => {
      const span = points > 1 ? q.w * across : 0;
      for (let p = 0; p < points; p++) this.cols[i * points + p] = points > 1 ? q.fx + span * (p / (points - 1) - 0.5) : q.fx;
    });
    this.all = (1 << points) - 1;
    this.order = Int32Array.from(pieces.keys()).sort((a, b) => pieces[a]!.fy - pieces[b]!.fy);
    this.row = Float64Array.from(this.order, (i) => pieces[i]!.fy);
    this.out = new Uint8Array(n);
  }

  /**
   * A bit for every point in shade at the hour's shear, the leftmost the lowest: 0 for a piece in the light. `mass` pieces neither shade nor are shaded; `solid` reads piece j's silhouette at a
   * row and a column. The array is this object's own, written over by the next call.
   */
  at(l: { sq: number; sl: number }, mass: readonly boolean[], solid: (j: number, row: number, col: number) => boolean): Uint8Array {
    const { pieces, order, row, cols, points, all, out } = this;
    out.fill(0);
    this.pairs = 0;
    this.reads = 0;
    for (let j = 0; j < pieces.length; j++) {
      if (mass[j]) continue;
      const q = pieces[j]!;
      const sh = Math.max(1, Math.trunc(q.h * l.sq));
      const run = Math.trunc(sh * l.sl * 1.9);
      const py = q.fy - sh + 1 + Math.trunc(q.h * 0.03);
      const end = q.x0 + q.w + run + 2;
      for (let k = this.from(py); k < order.length && row[k]! < py + sh; k++) {
        const i = order[k]!;
        this.pairs++;
        if (i === j || out[i] === all || mass[i]) continue;
        const yy = row[k]! - py;
        const sy = Math.floor((yy * q.h) / sh);
        if (sy < 0 || sy >= q.h) continue;
        for (let p = 0; p < points; p++) {
          const x = cols[i * points + p]!;
          if (out[i]! & (1 << p) || x < q.x0 || x >= end) continue;
          const sx = Math.floor(x - q.x0 + (run * yy) / sh - run);
          if (sx < 0 || sx >= q.w) continue;
          this.reads++;
          if (solid(j, sy, sx)) out[i]! |= 1 << p;
        }
      }
    }
    return out;
  }

  /** The first place in the sorted feet at or under a row. */
  private from(y: number): number {
    let lo = 0;
    let hi = this.row.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.row[mid]! < y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

/** Whether one point of the ground (art px) lies in a piece's shadow: FootShade's own shear for a point that belongs to no piece, on the west side too, where a shadow lies in the morning. One pass over the pieces, for something asked now and then, not each frame. */
export function pointInShade(pieces: readonly FootPiece[], l: { sq: number; sl: number }, mass: readonly boolean[], solid: (j: number, row: number, col: number) => boolean, x: number, y: number): boolean {
  const yy0 = Math.floor(y);
  for (let j = 0; j < pieces.length; j++) {
    const q = pieces[j]!;
    if (mass[j]) continue;
    const sh = Math.max(1, Math.trunc(q.h * l.sq));
    const yy = yy0 - (q.fy - sh + 1 + Math.trunc(q.h * 0.03));
    if (yy < 0 || yy >= sh) continue;
    const run = Math.trunc(sh * l.sl * 1.9);
    const sx = Math.floor(x - q.x0 + (run * yy) / sh - run);
    if (sx >= 0 && sx < q.w && solid(j, Math.floor((yy * q.h) / sh), sx)) return true;
  }
  return false;
}

/** The game minutes a piece's shade is the mean of, the minute itself in the middle: a point that goes dark moves it by a ninth of a fifth. The day's 1,440 divide by it, so a minute's place in the ring is its rest. */
export const SHADE_MINUTES = 9;
const DAY = 1440;
const HALF = SHADE_MINUTES >> 1;

/** How many minutes lie between two minutes of the day, round the clock. */
const apart = (a: number, b: number): number => {
  const d = Math.abs(a - b) % DAY;
  return Math.min(d, DAY - d);
};

const BITS = Uint8Array.from({ length: 256 }, (_, m) => [...m.toString(2)].filter((c) => c === '1').length);

/**
 * How much of each piece's foot lies in shade (`shown`, 0 to 1), the mean over the minutes round this one, so no piece goes dark or light in one jump. Each minute's shade is worked out once and
 * kept in a ring, with the sum of them: a new game minute works out one, the last of its window. After a jump of the clock the minute itself is worked out and shown at once, the others one a call of
 * `next`, and their mean is shown when the last is in (`waiting` 0). When only the pieces changed (`state`: a picture read, a unit gone), what was shown stays until then.
 */
export class ShadeShare {
  readonly shown: Float32Array;
  /** the minutes of the window still to be worked out */
  waiting = 0;
  /** minutes worked out so far: the counter of the cost */
  made = 0;
  private readonly ring: Uint8Array[];
  private readonly minuteOf = new Int16Array(SHADE_MINUTES).fill(-1);
  private readonly sum: Uint16Array;
  private minute = -1;
  private state = -1;

  constructor(readonly foot: FootShade, count: number, private readonly work: (minute: number) => Uint8Array) {
    this.shown = new Float32Array(count);
    this.sum = new Uint16Array(count);
    this.ring = Array.from({ length: SHADE_MINUTES }, () => new Uint8Array(count));
  }

  /**
   * The clock is at `minute` (whole, 0 to 1,439) and the pieces are as `state` says (any number that moves when a silhouette comes or goes). Pieces that change while minutes are still waiting do not
   * void them: that round is finished and shown first, then a new one begins, so a land that streams in piece by piece cannot hold the shade back.
   */
  set(minute: number, state: number): void {
    if (minute === this.minute && state === this.state && this.waiting === 0) return;
    const moved = this.minute < 0 ? DAY : apart(minute, this.minute);
    const jumped = moved > HALF;
    const anew = state !== this.state && (jumped || this.waiting === 0);
    if (anew) this.state = state;
    this.minute = minute;
    this.waiting = 0;
    for (let k = 0; k < SHADE_MINUTES; k++) {
      const m = this.minuteOf[k]!;
      if (m >= 0 && !anew && apart(m, minute) <= HALF) continue;
      if (m >= 0) this.drop(k);
      this.waiting++;
    }
    if (jumped) {
      this.make(minute);
      const own = this.ring[minute % SHADE_MINUTES]!;
      for (let i = 0; i < own.length; i++) this.shown[i] = own[i]! / this.foot.points;
    } else if (!anew) {
      this.next();
      // a clock that runs over minutes loses them faster than one a call makes them: the mean of those it holds, so what is shown does not stand still
      if (this.waiting > 0 && moved > 1) this.lay();
      // that was the old pieces' last minute: the round for these begins, one a call of `next`
      if (this.waiting === 0 && state !== this.state) {
        this.state = state;
        for (let k = 0; k < SHADE_MINUTES; k++) this.drop(k);
        this.waiting = SHADE_MINUTES;
      }
    }
  }

  /** Works out one minute that is waiting, the clock's own first and then outwards; true when it was the last and `shown` is the mean again (call `set` then: the pieces may have changed on the way). */
  next(): boolean {
    if (this.waiting === 0) return false;
    for (let k = 0; k < SHADE_MINUTES; k++) {
      const m = (this.minute + (k % 2 ? (k + 1) >> 1 : -(k >> 1)) + DAY) % DAY;
      if (this.minuteOf[m % SHADE_MINUTES] === m) continue;
      this.make(m);
      break;
    }
    if (this.waiting > 0) return false;
    this.lay();
    return true;
  }

  private make(minute: number): void {
    const k = minute % SHADE_MINUTES;
    const to = this.ring[k]!;
    const bits = this.work(minute);
    for (let i = 0; i < to.length; i++) this.sum[i]! += to[i] = BITS[bits[i]!]!;
    this.minuteOf[k] = minute;
    this.waiting--;
    this.made++;
  }

  private drop(k: number): void {
    const from = this.ring[k]!;
    for (let i = 0; i < from.length; i++) this.sum[i]! -= from[i]!;
    this.minuteOf[k] = -1;
  }

  /** Shows the mean of the minutes held. */
  private lay(): void {
    const most = (SHADE_MINUTES - this.waiting) * this.foot.points;
    for (let i = 0; i < this.sum.length; i++) this.shown[i] = this.sum[i]! / most;
  }
}

/** One value kept for as long as everything it was made from is the same. */
export class Kept<T> {
  private key?: readonly unknown[];
  private value?: T;

  get(key: readonly unknown[], make: () => T): T {
    const was = this.key;
    if (was && was.length === key.length && key.every((k, i) => Object.is(k, was[i]))) return this.value as T;
    this.value = make();
    this.key = key;
    return this.value;
  }
}
