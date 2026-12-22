/**
 * The painting's own things in place of the kit's, the pure part (no Phaser, no browser): which drawing a placed kit piece wears on a painted land, and the frame a cut is set in.
 * The owner, 22.12: "something is still not polished in how the objects are cut and pasted". A kit piece came from another hand: a near-black ring, flat steps, a coarser grid. On a land
 * whose painting holds the same thing, the piece wears that drawing, cut from the painting pixel for pixel (docs/art/reuse/kit-hand/pack.py). It is a picture only: the name, the place,
 * the foot, the work and every rule stay the kit's.
 */
import { pickDrawings, type Place, type Spot } from './nodedrawing';

/** One cut on the sheet; `fx` is its foot's column, `from` where that foot stands in the painting (scene px), `also` where the painted woods set the same tree again. */
export interface CutPiece {
  kind: string;
  id: string;
  sx: number;
  sy: number;
  w: number;
  h: number;
  fx: number;
  from?: [number, number];
  also?: [number, number][];
  /** a stage of a thing (a picked bush): the cut the thing itself wears, so the two keep one outline */
  of?: string;
}

export interface CutsData {
  format: 1;
  scene: string;
  sheet: { w: number; h: number };
  /** by kit name: `pad`, the empty rows the kit's own sheet leaves under its foot, so a cut stands on the kit's own row */
  kinds: Record<string, { pad: number }>;
  pieces: CutPiece[];
}

/** The painting's density: a cut is drawn one sheet px to one art px. */
export const CUT_DENSITY = 4;
/** What a cut's texture key wears before the kit's own ref: `cut<piece>:`. */
export const CUT_KEY = /^cut\d+:/;

const KIT = /^core\/base-kit:(props\/.+)$/;

/** The kind a kit ref names ("core/base-kit:props/tree_oak" is "props/tree_oak"), when the land has a cut of it. A creator's own piece keeps its own hand. */
export function cutKindOf(data: CutsData, family: string): string | undefined {
  const name = KIT.exec(family)?.[1];
  return name !== undefined && Object.prototype.hasOwnProperty.call(data.kinds, name) ? name : undefined;
}

/** A placed thing, by its kind and its tile. */
export interface CutSpot extends Spot {
  kind: string;
}

const spotKey = (kind: string, x: number, y: number): string => `${kind}@${x},${y}`;

/**
 * Which cut (its index in `pieces`) each placed thing wears. A kind with several takes them the way the nodes take their drawings (`pickDrawings`): no copy in sight while another drawing is free, and
 * the thing in the painting that a cut was taken from counts as a copy standing there. `x0`, `y0`: the map tile at the painting's corner; `art`: art px to a tile.
 */
export function cutPicks(data: CutsData, spots: readonly CutSpot[], x0: number, y0: number, art: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const kind of Object.keys(data.kinds)) {
    const own = data.pieces.flatMap((p, i) => (p.kind === kind ? [i] : []));
    if (own.length === 0) continue;
    const here = spots.filter((s) => s.kind === kind);
    const drawings = own.map(String);
    const places: Place[] = here.map(({ x, y }) => ({ x, y, drawings }));
    for (const i of own) {
      const p = data.pieces[i]!;
      for (const [px, py] of [...(p.from ? [p.from] : []), ...(p.also ?? [])]) places.push({ x: Math.floor(px / art) + x0, y: Math.floor((py - 1) / art) + y0, drawings: [String(i)] });
    }
    const picked = pickDrawings(places);
    here.forEach((s, k) => out.set(spotKey(kind, s.x, s.y), Number(picked[k])));
  }
  return out;
}

/**
 * The cut a thing of this kind wears on this tile. A stage goes with the cut its grown thing wears there (`of`); a thing that stands where nothing was placed (it was moved) wears the kind's first.
 */
export function cutAt(data: CutsData, picks: ReadonlyMap<string, number>, kind: string, x: number, y: number): number | undefined {
  const had = picks.get(spotKey(kind, x, y));
  if (had !== undefined) return had;
  const stage = data.pieces.findIndex((p) => {
    const grown = p.kind === kind && p.of !== undefined ? data.pieces.findIndex((q) => q.id === p.of) : -1;
    return grown >= 0 && picks.get(spotKey(data.pieces[grown]!.kind, x, y)) === grown;
  });
  if (stage >= 0) return stage;
  const first = data.pieces.findIndex((p) => p.kind === kind);
  return first < 0 ? undefined : first;
}

/** The frame a cut is set in: its foot in the middle of the frame, the kit's empty rows under it. `x` is where the cut's left edge lies in the frame. */
export function cutFrame(p: Pick<CutPiece, 'w' | 'h' | 'fx'>, pad: number): { w: number; h: number; x: number } {
  const half = Math.max(p.fx, p.w - p.fx);
  return { w: half * 2, h: p.h + pad, x: half - p.fx };
}
