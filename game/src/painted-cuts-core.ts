/**
 * The painting's own things in place of the kit's, the pure part (no Phaser, no browser): which drawing a placed kit piece wears on a painted land, and the frame a cut is set in.
 * A kit piece came from another hand: a near-black ring, flat steps, a coarser grid. On a land
 * whose painting holds the same thing, the piece wears that drawing, cut from the painting pixel for pixel (docs/art/reuse/kit-hand/pack.py). It is a picture only: the name, the place,
 * the foot, the work and every rule stay the kit's.
 */
import type { Bundle } from '@game/kernel';
import { T } from './config';
import { firstRow } from './map-shift';
import { drawingAt, familyOf, pickDrawings, TWIN_TILES2, type Place, type Spot } from './nodedrawing';

export const OAK_CUT = 'props/tree_oak';

/** One cut on the sheet; `fx` is its foot's column, `from` where that foot stands in the painting (scene px), `also` where the painted woods set the same tree again. */
export interface CutPiece {
  kind: string;
  id: string;
  sx: number;
  sy: number;
  w: number;
  h: number;
  fx: number;
  source?: string;
  from?: [number, number];
  also?: [number, number][];
  /** a stage of a thing (a picked bush): the cut the thing itself wears, so the two keep one outline */
  of?: string;
  /** where its left top corner lies in the painting (scene px) when the painting's own thing there wears it too: its berry bushes, which nobody can pick, stand picked (DECISIONS 2026-10-10, no dead props) */
  over?: [number, number];
  /** the map tiles whose thing wears this cut and no other; a cut with places of its own is never picked for another place, but an oak's drawing still is */
  at?: [number, number][];
  /** it has a crown of leaves, so the ground under it takes a crown's shade */
  crown?: true;
}

/** Measured trunk center from the plate foot, then root reach to either side, in art pixels. */
export type OakFoot = readonly [shift: number, left: number, right: number];

interface OakStump {
  ref: string;
  /** Center of the cut and the ground edge under the roots, in the kit frame. */
  x: number;
  y: number;
  left: number;
  right: number;
}

export interface CutsData {
  format: 1;
  scene: string;
  sheet: { w: number; h: number };
  /**
   * by kit name: `pad`, the empty rows the kit's own sheet leaves under its foot, so a cut stands on the kit's own row; `keep`, where a thing of this kind keeps the kit's drawing (its foot, scene px):
   * the ground under it is not whole and the kit's covers more of it
   */
  kinds: Record<string, { pad: number; keep?: [number, number][]; stageOf?: string }>;
  pieces: CutPiece[];
  oakFeet?: Record<string, OakFoot>;
  oakStumps?: OakStump[];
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

/** Every thing the map places that the land has a cut of, at the tile it stands on. */
export function cutSpots(b: Pick<Bundle, 'map' | 'instances' | 'resources'>, data: CutsData): CutSpot[] {
  const out: CutSpot[] = [];
  const add = (ref: string | undefined, x: number, y: number): void => {
    const kind = ref === undefined ? undefined : cutKindOf(data, familyOf(b, ref));
    if (kind !== undefined) out.push({ kind, x, y });
  };
  for (const p of b.map.props) add(p.sprite, Math.floor(p.x + p.w / 2), p.y + p.h - 1);
  for (const [id, i] of Object.entries(b.instances)) {
    // a tree of the painting is its own drawing, until a cut names its tile: the painted one was taken out then
    if (i.kind === 'resource' && b.resources[i.source]?.painted && !data.pieces.some((p) => p.at?.some(([x, y]) => x === i.x && y === i.y))) continue;
    add(drawingAt(b, id), i.x, i.y);
  }
  return out;
}

/** a pick that is no cut: the thing keeps the kit's drawing */
const KEPT = -1;

const spotKey = (kind: string, x: number, y: number): string => `${kind}@${x},${y}`;

const tileOf = ([px, py]: [number, number], x0: number, y0: number, art: number): Spot =>
  ({ x: Math.floor(px / art) + x0, y: Math.floor((py - 1) / art) + y0 });

export function cutSources(p: CutPiece, x0: number, y0: number, art: number): Spot[] {
  return [...(p.from ? [p.from] : []), ...(p.also ?? [])].map((pt) => tileOf(pt, x0, y0, art));
}

interface OakDrawing { cut: number; flip: boolean }
export const oakDrawingAt = (picks: ReadonlyMap<string, OakDrawing>, x: number, y: number): OakDrawing | undefined =>
  picks.get(spotKey(OAK_CUT, x, y));
const apart2 = (p: Spot, q: Spot): number => (p.x - q.x) ** 2 + (p.y - q.y) ** 2;

/** Drawings and foot shifts used by both the valley build and its live textures. */
export function placedCuts(bundle: Bundle, data: CutsData, x0: number, y0: number, art: number) {
  const spots = cutSpots(bundle, data);
  const oaks = oakDrawings(data, spots, x0, y0, art);
  const picks = cutPicks(data, spots, x0, y0, art, firstRow(bundle.map), oaks);
  const stumpPicks = new Map<string, ReturnType<typeof oakStumpOf>>();
  const oakAt = (x: number, y: number) => oakDrawingAt(oaks, Math.floor(x / T), Math.ceil(y / T) - 1);
  return {
    oakAt,
    oakCenter(x: number, y: number): number {
      const drawing = oakAt(x, y);
      if (!drawing) return x;
      const shift = oakCutFoot(data, data.pieces[drawing.cut]!)?.[0] ?? 0;
      return x + (drawing.flip ? -shift : shift) * T / art;
    },
    oakStage(key: string, x: number, y: number, piece?: string) {
      const drawing = piece === undefined ? oakAt(x, y) : undefined;
      const foot = drawing ? oakCutFoot(data, data.pieces[drawing.cut]!) : oakFootOf(data, piece);
      const family = familyOf(bundle, key);
      const kind = cutKindOf(data, family);
      if (!foot || !kind) return undefined;
      const flip = drawing?.flip ?? false;
      if (kind === 'props/oak_stump') {
        const at = `${piece ?? drawing?.cut}:${flip}`;
        if (!stumpPicks.has(at)) stumpPicks.set(at, oakStumpOf(data, flip ? [-foot[0], foot[2], foot[1]] : foot, flip));
        const fit = stumpPicks.get(at);
        const info = fit && bundle.sprites[fit.stump.ref];
        if (!fit || !info) return undefined;
        const { stump } = fit;
        return { ref: stump.ref, flip: fit.flip, x: fit.flip ? 1 - stump.x / info.w : stump.x / info.w, y: stump.y / info.h };
      }
      if (kind !== OAK_CUT && data.kinds[kind]?.stageOf !== OAK_CUT) return undefined;
      const index = drawing
        ? cutAt(data, picks, kind, Math.floor(x / T), Math.ceil(y / T) - 1)
        : data.pieces.findIndex((p) => p.kind === kind);
      if (index === undefined || index < 0) return undefined;
      return { ref: `cut${index}:${family}`, cut: { family, index }, flip, x: 0.5, y: 1 };
    },
    skin(key: string, x: number, y: number) {
      const family = familyOf(bundle, key);
      const kind = cutKindOf(data, family);
      const index = kind === undefined ? undefined : cutAt(data, picks, kind, Math.floor(x / T), Math.ceil(y / T) - 1);
      return index === undefined ? undefined : { family, index };
    },
  };
}

export function placedCutFrame(data: CutsData, index: number) {
  const p = data.pieces[index]!;
  return cutFrame(p, data.kinds[p.kind]!.pad, oakCutFoot(data, p)?.[0]);
}

/** The two facings are distinct for the twin rule. Even a reversed copy keeps away from its source's immediate neighbours. */
export function oakDrawings(data: CutsData, spots: readonly CutSpot[], x0: number, y0: number, art: number): Map<string, OakDrawing> {
  // by place, so the list's order never changes a tree's drawing
  const here = spots.filter((s) => s.kind === OAK_CUT).sort((p, q) => p.y - q.y || p.x - q.x);
  const copies = data.pieces.flatMap((p, cut) => p.kind === OAK_CUT ? [false, true].map((flip) =>
    ({ cut, flip, sources: cutSources(p, x0, y0, art), at: p.at })) : []);
  if (here.length === 0 || copies.length === 0) return new Map();
  const choices = here.map((s) => {
    const own = copies.filter((c) => c.at?.some(([x, y]) => x === s.x && y === s.y));
    return (own.length > 0 ? own : copies).filter((c) => c.sources.every((p) => apart2(p, s) > (c.flip ? 4 : TWIN_TILES2)));
  });
  const near = here.map((s, i) => here.flatMap((p, j) => i !== j && apart2(p, s) <= TWIN_TILES2 ? [j] : []));
  const picked = new Map<number, (typeof copies)[number]>();
  const distinct = Math.min(here.length, copies.length / 2);
  // Fill the place with the fewest remaining choices first.
  const assign = (): boolean => {
    const used = new Set([...picked.values()].map((p) => p.cut));
    if (used.size + here.length - picked.size < distinct) return false;
    if (picked.size === here.length) return true;
    const open = choices.flatMap((opts, i) => picked.has(i) ? [] : [{
      i, opts: opts.filter((c) => near[i]!.every((j) => picked.get(j) !== c)),
    }]).sort((a, b) => a.opts.length - b.opts.length);
    const { i, opts } = open[0]!;
    for (const c of opts.sort((a, b) => Number(used.has(a.cut)) - Number(used.has(b.cut)))) {
      picked.set(i, c);
      if (assign()) return true;
      picked.delete(i);
    }
    return false;
  };
  return assign()
    ? new Map(here.map(({ x, y }, i) => [spotKey(OAK_CUT, x, y), { cut: picked.get(i)!.cut, flip: picked.get(i)!.flip }]))
    : new Map();
}

/**
 * Which cut (its index in `pieces`) each placed thing wears. A kind with several takes them the way the nodes take their drawings (`pickDrawings`): no copy in sight while another drawing is free, and
 * the thing in the painting that a cut was taken from counts as a copy standing there. `x0`, `y0`: the map tile at the painting's corner; `art`: art px to a tile; `first`: the row the picks are counted from (map-shift.ts `firstRow`).
 */
export function cutPicks(data: CutsData, spots: readonly CutSpot[], x0: number, y0: number, art: number, first = 0, oaks = oakDrawings(data, spots, x0, y0, art)): Map<string, number> {
  const out = new Map<string, number>();
  for (const kind of Object.keys(data.kinds)) {
    if (kind === OAK_CUT) {
      for (const [key, drawing] of oaks) out.set(key, drawing.cut);
      continue;
    }
    data.pieces.forEach((p, i) => p.kind === kind && p.at?.forEach(([x, y]) => out.set(spotKey(kind, x, y), i)));
    const own = data.pieces.flatMap((p, i) => (p.kind === kind && !p.at ? [i] : []));
    if (own.length === 0) continue;
    const here = spots.filter((s) => s.kind === kind && !out.has(spotKey(kind, s.x, s.y)));
    const drawings = own.map(String);
    const places: Place[] = here.map(({ x, y }) => ({ x, y, drawings }));
    for (const i of own) {
      const p = data.pieces[i]!;
      for (const tile of cutSources(p, x0, y0, art)) places.push({ ...tile, drawings: [String(i)] });
    }
    const picked = pickDrawings(places, first);
    here.forEach((s, k) => out.set(spotKey(kind, s.x, s.y), Number(picked[k])));
    for (const { x, y } of (data.kinds[kind]!.keep ?? []).map((pt) => tileOf(pt, x0, y0, art))) out.set(spotKey(kind, x, y), KEPT);
  }
  return out;
}

/**
 * The cut a thing of this kind wears on this tile. A stage goes with the cut its grown thing wears there (`of`); a thing that stands where nothing was placed (it was moved) wears the kind's first.
 */
export function cutAt(data: CutsData, picks: ReadonlyMap<string, number>, kind: string, x: number, y: number): number | undefined {
  const parent = data.kinds[kind]?.stageOf;
  if (parent && !picks.has(spotKey(parent, x, y))) return undefined;
  const had = picks.get(spotKey(kind, x, y));
  if (kind === OAK_CUT && had === undefined) return undefined;
  if (had !== undefined) return had === KEPT ? undefined : had;
  const stage = data.pieces.findIndex((p) => {
    const grown = p.kind === kind && p.of !== undefined ? data.pieces.findIndex((q) => q.id === p.of) : -1;
    return grown >= 0 && picks.get(spotKey(data.pieces[grown]!.kind, x, y)) === grown;
  });
  if (stage >= 0) return stage;
  const first = data.pieces.findIndex((p) => p.kind === kind);
  return first < 0 ? undefined : first;
}

export function oakFootOf(data: CutsData | undefined, piece: string | undefined): OakFoot | undefined {
  return piece === undefined ? undefined : data?.oakFeet?.[piece];
}

export function oakCutFoot(data: CutsData, p: CutPiece): OakFoot | undefined {
  return oakFootOf(data, p.kind === OAK_CUT ? p.source?.split('#')[1] : undefined);
}

/** A stump's root tips may pass the standing trunk's by this much on a side, in art pixels. */
export const STUMP_OVER = 4;

/** The stump whose root tips lie closest to the standing trunk's own: a wide oak leaves a wide stump. */
export function oakStumpOf(data: CutsData, [, left, right]: OakFoot, facing: boolean) {
  let best: { stump: OakStump; flip: boolean; gap: number } | undefined;
  for (const stump of data.oakStumps ?? []) {
    for (const flip of [facing, !facing]) {
      const l = flip ? stump.right : stump.left;
      const r = flip ? stump.left : stump.right;
      if (l > left + STUMP_OVER || r > right + STUMP_OVER) continue;
      const gap = Math.abs(left - l) + Math.abs(right - r);
      if (!best || gap < best.gap) best = { stump, flip, gap };
    }
  }
  return best;
}

/** The frame a cut is set in: its foot in the middle of the frame, the kit's empty rows under it. `x` is where the cut's left edge lies in the frame. */
export function cutFrame(p: Pick<CutPiece, 'w' | 'h' | 'fx'>, pad: number, shift = 0): { w: number; h: number; x: number } {
  const fx = p.fx + shift;
  const half = Math.max(fx, p.w - fx);
  return { w: half * 2, h: p.h + pad, x: half - fx };
}

/** A piece of the plate: its box in the painting (scene px). */
export interface PlateBox {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

/** A cut laid over a piece of the plate: the piece, the part of the cut that fits the piece's box, and where in the box that part lies. */
export interface PlateSwap {
  piece: number;
  cut: number;
  from: { x: number; y: number; w: number; h: number };
  at: { x: number; y: number };
}

/** How much of the two boxes together a cut and a piece must share to be the same thing: a plate cut again keeps the match, a neighbour's crown never makes one. */
const SAME = 0.5;

/** Which pieces of the plate wear a cut (`over`). A cut whose thing the plate has no piece of is left out. */
export function plateSwaps(data: CutsData, objects: readonly PlateBox[]): PlateSwap[] {
  return data.pieces.flatMap((p, cut) => {
    if (!p.over) return [];
    const [x, y] = p.over;
    let best: PlateSwap | undefined;
    let most = SAME;
    objects.forEach((o, piece) => {
      const l = Math.max(x, o.x0);
      const t = Math.max(y, o.y0);
      const w = Math.min(x + p.w, o.x0 + o.w) - l;
      const h = Math.min(y + p.h, o.y0 + o.h) - t;
      if (w <= 0 || h <= 0) return;
      const share = (w * h) / (p.w * p.h + o.w * o.h - w * h);
      if (share <= most) return;
      most = share;
      best = { piece, cut, from: { x: l - x, y: t - y, w, h }, at: { x: l - o.x0, y: t - o.y0 } };
    });
    return best ? [best] : [];
  });
}
