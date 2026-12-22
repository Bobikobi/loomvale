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
  alpha: { readonly [k: number]: number };
}

/** The kinds of the painted land that are plants (scene.json `kind`). A rock given a height looked cut out of the mist, so stones stay out. */
export const PLANTS: ReadonlySet<string> = new Set(['oak', 'pine', 'bush', 'dead-tree', 'snag']);
/** a tree is this tall, scene px; lower growth keeps the plain mist */
export const TALL = 80;
/** a tree's parts are pieces of their own (the sheet's split): a part hangs on the one below it when that one is this tall, is not further down than this, and covers this share of the part's width */
const TRUNK = 90;
const REACH = 110;
const COVER = 0.6;

/** What groundLines needs of a piece. */
export type PlantBox = { x: number; y: number; w: number; h: number };

/**
 * The ground row of each plant and whether it is tall, in the order given: a part of a tree stands on the tree's foot, not in the air. A plant TALL px high is a tree of its own and stands on its own
 * foot, however close the one in front is: a wood whose trees hung on one another stood whole on its lowest one.
 */
export function groundLines(plants: readonly PlantBox[]): { foot: number; tall: boolean }[] {
  const own = plants.map((p) => p.y + p.h);
  const over = (p: PlantBox, q: PlantBox): number => Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
  const foot = plants.map((p, i) => {
    if (p.h >= TALL) return own[i]!;
    let near = Infinity;
    plants.forEach((q, j) => {
      if (q.h > TRUNK && own[j]! > own[i]! && own[j]! <= own[i]! + REACH && over(p, q) > COVER * p.w && q.y < p.y + p.h - 4) near = Math.min(near, own[j]!);
    });
    return near < Infinity ? near : own[i]!;
  });
  return plants.map((p, i) => ({ foot: foot[i]!, tall: plants.some((q, j) => foot[j] === foot[i] && foot[j]! - q.y >= TALL && over(p, q) > 0) }));
}

/** The side of a tile, and how far past it the easing of the ground lines reads, scene px. */
export const TILE = 96;
const RADII = [5, 6, 5] as const;
export const MARGIN = RADII.reduce((s, r) => s + r, 0);
/** how much of the eased ground must be a tall plant's for a low one beside it to stand on the same ground */
const TOUCH = 0.12;

/** The arrays a tile is made in, kept between tiles. */
export class HeightScratch {
  readonly side = TILE + 2 * MARGIN;
  readonly line = new Float32Array(this.side * this.side);
  readonly on = new Float32Array(this.side * this.side);
  readonly plant = new Uint8Array(this.side * this.side);
  readonly tmp = new Float32Array(this.side * this.side);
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
 * It stops between its parts (a piece drawn in, a pass of the easing), so a frame gives it as much time as it has; `s` is this tile's alone until it ends.
 */
export function* heightSteps(pieces: readonly StandingPiece[], x0: number, y0: number, s: HeightScratch): Generator<undefined, Uint8Array | undefined> {
  const { side, line, on, plant, tmp } = s;
  const left = x0 - MARGIN;
  const top = y0 - MARGIN;
  const here = pieces.filter((p) => p.x < left + side && p.x + p.w > left && p.y < top + side && p.y + p.h > top);
  if (!here.some((p) => p.plant && p.tall)) return undefined;
  here.sort((a, b) => a.foot - b.foot);
  line.fill(0);
  on.fill(0);
  plant.fill(0);
  for (const p of here) {
    const tall = p.plant && p.tall;
    // counted from the tile's own top, so the running sums keep their exactness; the row above the tile is still over 0
    const row = p.foot - top;
    for (let y = Math.max(p.y, top); y < Math.min(p.y + p.h, top + side); y++) {
      for (let x = Math.max(p.x, left); x < Math.min(p.x + p.w, left + side); x++) {
        if (p.alpha[(y - p.y) * p.w + x - p.x]! < 128) continue;
        const i = (y - top) * side + x - left;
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
  yield* ease(line, tmp, side);
  yield* ease(on, tmp, side);
  const out = new Uint8Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = (y + MARGIN) * side + x + MARGIN;
      if (!plant[i] || on[i]! < 1e-3) continue;
      out[y * TILE + x] = Math.min(255, Math.round(Math.max(0, line[i]! / on[i]! - (y + MARGIN)) * Math.min(1, on[i]! / TOUCH)));
    }
  }
  return out;
}

/** The same tile in one go. */
export function heightTile(pieces: readonly StandingPiece[], x0: number, y0: number, s: HeightScratch): Uint8Array | undefined {
  const steps = heightSteps(pieces, x0, y0, s);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
