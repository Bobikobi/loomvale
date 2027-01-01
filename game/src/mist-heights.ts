/**
 * How high over the ground a tree's pixel is, for the valley's mist (mist-form.ts): the mist lies on the ground and thins with the height, so a crown stands out of it while its foot is in it. Before
 * this, a bank drawn over the picture lay on a crown and left the trunk under it clean (the fault named on the owner's card of 22.12.2026, public #1307).
 *
 * Pure: pieces in, bytes out, a tile at a time, so a change (a unit streamed in, a tree felled or grown) makes again only the tiles it touches and nothing is done in a frame where nothing changed.
 */

/** A piece that stands on the painted land: its box in scene px, the row under its lowest pixel, its own alpha (0 to 255, row by row). */
export interface StandingPiece {
  x: number;
  y: number;
  w: number;
  h: number;
  /** the row of the ground it stands on; a part of a tree takes its trunk's (groundLines) */
  foot: number;
  /** a plant takes a height; anything else in front of one (a house, a rock) covers it and lies in the plain mist */
  plant: boolean;
  /** a plant that is, or stands on the foot of, one TALL px high or more */
  tall: boolean;
  alpha: Uint8Array;
  /** a picture that holds two trees stands twice, each time with only its own px: those inside `boxes` (piece px, inclusive), or those outside them */
  part?: { boxes: readonly (readonly [number, number, number, number])[]; inside: boolean };
}

/** The kinds of the painted land that are plants (scene.json `kind`). A rock given a height looked cut out of the mist, so stones stay out. */
export const PLANTS: ReadonlySet<string> = new Set(['oak', 'pine', 'bush', 'dead-tree', 'snag']);
/** a tree is this tall, scene px; lower growth keeps the plain mist */
export const TALL = 80;
/**
 * A tree's parts are pieces of their own (the sheet's split): a part hangs on the one below it when that one is this tall, is not further down than this, and covers this share of the part's width.
 * The growth on a slice's own floor, whose middle lies inside a tall piece's box, hangs on that one as well where a tree stands behind that slice: left on its own foot it was a pit in the wood, full
 * of mist to a sharp rim. Before low growth alone it keeps its own foot, or it stands up out of the mist by itself in a hard arc.
 */
const TRUNK = 90;
const REACH = 110;
const COVER = 0.6;

/** What groundLines needs of a piece. */
export type PlantBox = { x: number; y: number; w: number; h: number };

/**
 * The ground row of each plant and whether it is tall, in the order given: a part of a tree stands on the tree's foot, not in the air. A plant TALL px high is a tree of its own and stands on its own
 * foot, however close the one in front is: a wood whose trees hung on one another stood whole on its lowest one.
 * `under`: for a crown the painting's cut parted from its tree on a level row (painted-stand.ts CUT_CROWNS), the place in the list of the piece it was cut from. The two boxes only touch, so nothing
 * above tells it from a tree behind: left on its own last row the crown lay in the full mist and the half under it stood out, a level line across the leaves.
 */
export function groundLines(plants: readonly PlantBox[], under: readonly (number | undefined)[] = []): { foot: number; tall: boolean }[] {
  const own = plants.map((p) => p.y + p.h);
  const over = (p: PlantBox, q: PlantBox): number => Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
  const backed = plants.map((q, j) => q.h >= TALL && plants.some((r, k) => r.h >= TALL && own[k]! < own[j]! && own[k]! > q.y && over(q, r) > 0));
  // a cut crown stands where the piece under it stands, which may itself hang on a lower one: the lower piece's ground is worked out first
  const footOf = (i: number): number => {
    const p = plants[i]!;
    const tree = under[i];
    if (tree !== undefined) return footOf(tree);
    if (p.h >= TALL) return own[i]!;
    let near = Infinity;
    let on = own[i]!;
    plants.forEach((q, j) => {
      if ((q.h > TRUNK || (backed[j] && q.y <= p.y + p.h / 2)) && own[j]! > own[i]! && own[j]! <= own[i]! + REACH && over(p, q) > COVER * p.w && q.y < p.y + p.h - 4 && own[j]! < near) {
        near = own[j]!;
        // a part that hangs on a cut crown goes with it to its tree's foot
        on = under[j] === undefined ? near : footOf(j);
      }
    });
    return on;
  };
  const foot = plants.map((_, i) => footOf(i));
  return plants.map((p, i) => ({ foot: foot[i]!, tall: plants.some((q, j) => foot[j] === foot[i] && foot[j]! - q.y >= TALL && over(p, q) > 0) }));
}

function within(boxes: readonly (readonly [number, number, number, number])[], x: number, y: number): boolean {
  return boxes.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
}

/** The side of a tile, and how far past it the easing of the ground lines reads, scene px. */
export const TILE = 96;
const RADII = [5, 6, 5] as const;
export const MARGIN = RADII.reduce((s, r) => s + r, 0);
/** how much of the eased ground must be a tall plant's for a low one beside it to stand on the same ground */
const TOUCH = 0.12;

/**
 * A wood is painted in slices, and a slice may end in a straight upright cut through its own floor. Where nothing goes on beside the cut the height falls to the ground's over FADE px, or the mist
 * stops there in a ruled line. A cut is an outline that keeps its column: for CUT rows on a piece TALL px high (the valley's cut slices have 23 or more, a crown's own outline 19 at the most), for
 * LOW_CUT on a lower one (18 or more, and 17). FADE is under MARGIN, so the tiles on both sides of a seam read the same cut. The land's own two sides are no cut: the view ends there.
 */
const CUT = 21;
const LOW_CUT = 18;
const FADE = 14;
/** where two slices meet, one may stand out over the other by a row or two: fewer open rows than this are a joint of the wood and no cut */
const OPEN = 8;

/** how far from a cut's own px its fade is read: one more than FADE, still under MARGIN, for the soft end of what lies past the cut */
const SPAN = FADE + 1;
const ACROSS = 2 * SPAN + 1;
const round = (of: (dx: number, dy: number) => number): Float32Array => Float32Array.from({ length: ACROSS ** 2 }, (_, k) => of(Math.abs((k % ACROSS) - SPAN), Math.abs(Math.floor(k / ACROSS) - SPAN)));
/** What is left of the height at each px round a cut's own, 0 at the cut and 1 from FADE px on. */
const NEAR = round((dx, dy) => Math.min(1, Math.hypot(dx, dy) / FADE));
/** The same for low growth past the cut: nothing over FADE px, where the slice's eased ground has all but run out, then back in two steps. */
const PAST = round((dx, dy) => Math.max(0, Math.max(dx, dy) - FADE) / 2);

/** Writes, a row, the column where a piece's outline is a straight cut on its left (`dir` 1) or its right (-1), or -1. */
export function cutColumns(p: Pick<StandingPiece, 'w' | 'h' | 'alpha'>, dir: 1 | -1, out: Int16Array): void {
  const least = p.h >= TALL ? CUT : LOW_CUT;
  let from = 0;
  let col = -1;
  for (let y = 0; y <= p.h; y++) {
    let c = -1;
    if (y < p.h) {
      c = dir === 1 ? 0 : p.w - 1;
      while (c >= 0 && c < p.w && p.alpha[y * p.w + c]! < 128) c += dir;
      if (c >= p.w) c = -1;
      if (y === 0) col = c;
    }
    if (y < p.h && c === col) continue;
    out.fill(y - from >= least ? col : -1, from, y);
    from = y;
    col = c;
  }
}

/** The arrays a tile is made in, kept between tiles. */
export class HeightScratch {
  readonly side = TILE + 2 * MARGIN;
  readonly line = new Float32Array(this.side * this.side);
  readonly on = new Float32Array(this.side * this.side);
  readonly plant = new Uint8Array(this.side * this.side);
  readonly tmp = new Float32Array(this.side * this.side);
  /** 1 or 2: the pixel is the last before a cut on its left or its right */
  readonly cut = new Uint8Array(this.side * this.side);
  /** which piece's pixel it is, by its place in the list (a cut fades what stands on its own ground, not a crown that stands before it) */
  readonly who = new Int16Array(this.side * this.side);
  /** what is left of the height near a cut, 0 to 1 */
  readonly keep = new Float32Array(this.side * this.side);
  /** a piece's cuts, left and right, a row each (`cutColumns`); longer when a higher piece comes */
  rows: [Int16Array, Int16Array] = [new Int16Array(256), new Int16Array(256)];
}

/** One running mean of radius r along the rows (`step` 1, lines `side` apart) or the columns; past the edge counts as nothing. */
function mean(from: Float32Array, to: Float32Array, side: number, r: number, step: number, line: number): void {
  const k = 1 / (2 * r + 1);
  for (let j = 0; j < side; j++) {
    const at = j * line;
    let sum = 0;
    for (let i = 0; i < r; i++) sum += from[at + i * step]!;
    for (let i = 0; i < side; i++) {
      if (i + r < side) sum += from[at + (i + r) * step]!;
      if (i - r - 1 >= 0) sum -= from[at + (i - r - 1) * step]!;
      to[at + i * step] = sum * k;
    }
  }
}

function* ease(a: Float32Array, tmp: Float32Array, side: number): Generator<undefined, void> {
  for (const r of RADII) {
    mean(a, tmp, side, r, 1, side);
    yield;
    mean(tmp, a, side, r, side, 1);
    yield;
  }
}

/**
 * The heights of one tile, TILE x TILE bytes from (x0, y0), or undefined where no tall plant reaches it (all zero). `pieces` in any order: the nearer one, by its ground row, covers.
 * The ground row is eased over the plants that touch, so two parts side by side read the mist from one ground and not from two rows with a cut between them.
 * `wide` is the land's width. It stops between its parts (a piece drawn in, a pass of the easing), so a frame gives it as much time as it has; `s` is this tile's alone until it ends.
 */
export function* heightSteps(pieces: readonly StandingPiece[], x0: number, y0: number, s: HeightScratch, wide = Infinity): Generator<undefined, Uint8Array | undefined> {
  const { side, line, on, plant, tmp, cut, who, keep } = s;
  const left = x0 - MARGIN;
  const top = y0 - MARGIN;
  const here = pieces.filter((p) => p.x < left + side && p.x + p.w > left && p.y < top + side && p.y + p.h > top);
  if (!here.some((p) => p.plant && p.tall)) return undefined;
  here.sort((a, b) => a.foot - b.foot);
  line.fill(0);
  on.fill(0);
  plant.fill(0);
  cut.fill(0);
  keep.fill(1);
  for (const [n, p] of here.entries()) {
    const tall = p.plant && p.tall;
    // counted from the tile's own top, so the running sums keep their exactness; the row above the tile is still over 0
    const row = p.foot - top;
    if (p.plant) {
      if (s.rows[0].length < p.h) s.rows = [new Int16Array(p.h), new Int16Array(p.h)];
      cutColumns(p, 1, s.rows[0]);
      cutColumns(p, -1, s.rows[1]);
    }
    for (let y = Math.max(p.y, top); y < Math.min(p.y + p.h, top + side); y++) {
      for (let x = Math.max(p.x, left); x < Math.min(p.x + p.w, left + side); x++) {
        if (p.alpha[(y - p.y) * p.w + x - p.x]! < 128 || (p.part && within(p.part.boxes, x - p.x, y - p.y) !== p.part.inside)) continue;
        const i = (y - top) * side + x - left;
        who[i] = n;
        cut[i] = !p.plant ? 0 : x - p.x === s.rows[0][y - p.y] ? 1 : x - p.x === s.rows[1][y - p.y] ? 2 : 0;
        if (tall) {
          line[i] = row;
          on[i] = 1;
        } else if (!p.plant) {
          line[i] = 0;
          on[i] = 0;
        }
        plant[i] = p.plant ? 1 : 0;
      }
    }
    yield;
  }
  // a cut is open where the wood does not go on beside it: past a tall plant's no tall one, past a low one's no plant at all
  for (let x = 0; x < side; x++) {
    const rim = x === 0 || x === side - 1 || x + left < FADE || x + left >= wide - FADE;
    for (let y = 0, from = 0; y <= side; y++) {
      const i = y * side + x;
      const next = cut[i] === 1 ? i - 1 : i + 1;
      if (y < side && !rim && cut[i] && !(on[i] ? on[next] : plant[next])) continue;
      // a run at the window's own end goes on past it
      if (y - from < OPEN && from > 0 && y < side) for (let v = from; v < y; v++) cut[v * side + x] = 0;
      if (y < side) cut[i] = 0;
      from = y + 1;
    }
  }
  yield;
  for (let y = 0; y < side; y++) {
    for (let x = 1; x < side - 1; x++) {
      const i = y * side + x;
      if (!cut[i]) continue;
      const out = cut[i] === 1 ? -1 : 1;
      const foot = here[who[i]!]!.foot;
      for (let v = Math.max(0, y - SPAN); v <= Math.min(side - 1, y + SPAN); v++) {
        for (let u = Math.max(0, x - SPAN); u <= Math.min(side - 1, x + SPAN); u++) {
          const k = v * side + u;
          const at = (v - y + SPAN) * ACROSS + u - x + SPAN;
          const q = plant[k] ? here[who[k]!]! : undefined;
          // what begins under the cut goes on from it: at its full height it would start in a level line under wood that has gone down
          if (who[k] === who[i] || (q && (Math.abs(q.foot - foot) <= FADE || q.y >= top + y))) keep[k] = Math.min(keep[k]!, NEAR[at]!);
          // low growth past the cut would take the slice's ground (TOUCH) and stand up where the slice has gone down
          else if (!on[k] && (u - x) * out > 0) keep[k] = Math.min(keep[k]!, PAST[at]!);
        }
      }
    }
    if (y % 32 === 31) yield;
  }
  yield* ease(line, tmp, side);
  yield* ease(on, tmp, side);
  const out = new Uint8Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = (y + MARGIN) * side + x + MARGIN;
      if (!plant[i] || on[i]! < 1e-3) continue;
      out[y * TILE + x] = Math.min(255, Math.round(Math.max(0, line[i]! / on[i]! - (y + MARGIN)) * Math.min(1, on[i]! / TOUCH) * keep[i]!));
    }
  }
  return out;
}

/** The same tile in one go. */
export function heightTile(pieces: readonly StandingPiece[], x0: number, y0: number, s: HeightScratch, wide?: number): Uint8Array | undefined {
  const steps = heightSteps(pieces, x0, y0, s, wide);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
