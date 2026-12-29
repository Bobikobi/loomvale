/**
 * When a tree to fell gets its coloured copy (painted-bark.ts) on a painted land. With many kinds of roots nearly every oak needs a copy of its own, and all of them at once are a long task.
 * So the trees of the first view get theirs during the load, and the rest wait in line, one slice a frame at the most. This is the line's order, pure and tested; painted.ts makes the copies.
 */

export interface Sides {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** What waits for a copy: the tree's place (world units, its foot) and the box it is drawn in. */
export interface Waits {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly box: Sides;
}

/** ms between two copies of the line, while nothing asks for one sooner */
export const COPY_BEAT_MS = 500;
/** How far outside the view a tree goes ahead of the line, world units: four tiles of 16, 0.7 s at her run (182 ms a tile). */
export const SOON = 64;

export const meets = (a: Sides, b: Sides, pad = 0): boolean => a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;

export function nearest<W extends { readonly x: number; readonly y: number }>(all: Iterable<W>, x: number, y: number): W | undefined {
  let best: W | undefined;
  let least = Infinity;
  for (const w of all) {
    const d = (w.x - x) ** 2 + (w.y - y) ** 2;
    if (d < least) [best, least] = [w, d];
  }
  return best;
}

export interface Line<W extends Waits> {
  /** trees whose own drawing has no copy */
  standing: Iterable<W>;
  /** Optional spatial subset covering the view and its approach. */
  nearby?: Iterable<W>;
  /** trees whose stump has none, or not all it needs */
  stumps: Iterable<W>;
  /** the tree the axe works on now */
  felling?: string | undefined;
  view: Sides;
  /** where she stands */
  x: number;
  y: number;
  /** the line's own beat has come */
  beat: boolean;
}

/**
 * The one copy to make in this frame, if any: a tree that is on the screen without its own (`need`: it should never happen, and it is counted), one that is about to be, the stump of the tree
 * under the axe, so the felling's frame finds it made; and on the beat the nearest standing tree, then the nearest stump.
 */
export function nextCopy<W extends Waits>(q: Line<W>): { of: W; stump: boolean; need: boolean } | undefined {
  let seen: W | undefined;
  let soon: W | undefined;
  let toSeen = Infinity;
  let toSoon = Infinity;
  for (const w of q.nearby ?? q.standing) {
    const d = (w.x - q.x) ** 2 + (w.y - q.y) ** 2;
    if (d < toSoon && meets(w.box, q.view, SOON)) [soon, toSoon] = [w, d];
    if (d < toSeen && meets(w.box, q.view)) [seen, toSeen] = [w, d];
  }
  if (seen) return { of: seen, stump: false, need: true };
  if (q.felling !== undefined) for (const w of q.stumps) if (w.id === q.felling) return { of: w, stump: true, need: true };
  if (soon) return { of: soon, stump: false, need: false };
  if (!q.beat) return undefined;
  const next = nearest(q.standing, q.x, q.y);
  if (next) return { of: next, stump: false, need: false };
  const stump = nearest(q.stumps, q.x, q.y);
  return stump && { of: stump, stump: true, need: false };
}

/** Why a copy was made: during the load, on its turn, for a tree already on the screen, or for any other piece at the moment it is first shown (a pack, a stone, a sapling). */
export type Why = 'load' | 'beat' | 'need' | 'other';

export interface CopyCount {
  n: number;
  ms: number;
  longest: number;
  /** Longest completed copy, summing its slices. */
  whole: number;
  /** the texture the longest one made */
  of: string;
}

export class CopyCounts {
  readonly load: CopyCount = { n: 0, ms: 0, longest: 0, whole: 0, of: '' };
  readonly beat: CopyCount = { n: 0, ms: 0, longest: 0, whole: 0, of: '' };
  readonly need: CopyCount = { n: 0, ms: 0, longest: 0, whole: 0, of: '' };
  readonly other: CopyCount = { n: 0, ms: 0, longest: 0, whole: 0, of: '' };

  add(why: Why, of: string, ms: number): void {
    this.slice(why, of, ms);
    this.finish(why, ms);
  }

  finish(why: Why, ms: number): void {
    const c = this[why];
    c.n++;
    c.whole = Math.max(c.whole, ms);
  }

  slice(why: Why, of: string, ms: number): void {
    const c = this[why];
    c.ms += ms;
    if (ms > c.longest) [c.longest, c.of] = [ms, of];
  }
}

export const copyPaused = (now: number, swinging: boolean, felledAt: number): boolean =>
  swinging || now - felledAt < 1000;

/** A checkpoint lets the clock stop the work. A frame boundary keeps indivisible operations apart. */
export class CopySlice<T> {
  constructor(private readonly steps: Generator<void | 'frame', T, boolean>, private readonly now = () => performance.now()) {}

  step(immediate = false): IteratorResult<void | 'frame', T> {
    const start = this.now();
    for (;;) {
      const step = this.steps.next(immediate);
      if (step.done || (!immediate && (step.value === 'frame' || this.now() - start >= 4))) return step;
    }
  }

  drop(): void {
    // A cancelled generator runs its cleanup, then releases its working arrays.
    this.steps.return(undefined as T);
  }
}
