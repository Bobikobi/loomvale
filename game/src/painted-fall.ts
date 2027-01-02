/**
 * The painting's own trees that can be felled (trees step 1): which piece of the painting is which node's tree, and what of the painted land has to be worked out again when one goes
 * and when it is grown again. A tree that falls takes four things with it: its picture (its shadow and its night-light body follow the picture), its part of the lamps' mask of standing
 * things, its part of the forest floor's shade, and, for a few, a soft ellipse under the crown. Only the tree's own box of each is worked out again, never the land.
 *
 * The join is `painted/<scene>.trees.json`, written by hand: a node's tile to the id of the piece (painted-pieces.ts: an object's number moves at every cut of the land, its picture's id
 * does not). By tile and not by node id, so a new tree in the list renumbers nothing. The land is not cut a tree to a piece: a crown's tip often lies in a piece of its own, whatever that
 * piece is called, so a line names the piece with the trunk and beside it the others that go with it. Pure: no scene, no canvas, so tests hold every rule.
 */
import { coverMaskSteps, type CoverMasks } from './painted-cover';
import { pieceOf, type Pieces } from './painted-pieces';
import type { Rect } from './standing';
import { FALL_LEAVES } from './tree-fall';

export interface TreesFile {
  format: 'loomvale-painted-trees/1';
  scene: string;
  /** a node's tile on the map, the 12-hex id of the painted piece that is its tree (the one with the trunk), and the pieces that hold the rest of it */
  trees: { x: number; y: number; piece: string; parts?: string[] }[];
  /** the nodes whose painted tree was taken out of the land (blocks.json `gone`): the node stands as the kit's oak does, in the cut that names its tile (cuts.json `at`) */
  redrawn?: { x: number; y: number }[];
}

/** The land's file from its parsed json, or undefined when it is not the file (wrong format, not this land's, a row that is no tile and pieces). */
export function parseTrees(raw: unknown, scene: string): TreesFile | undefined {
  const f = raw as Partial<TreesFile> | null | undefined;
  if (!f || f.format !== 'loomvale-painted-trees/1' || f.scene !== scene || !Array.isArray(f.trees)) return undefined;
  const id = (v: unknown): boolean => typeof v === 'string' && /^[0-9a-f]{12}$/.test(v);
  const good = f.trees.every((t) => Number.isInteger(t?.x) && Number.isInteger(t?.y) && id(t.piece) && (t.parts === undefined || (Array.isArray(t.parts) && t.parts.every(id))));
  const redrawn = f.redrawn === undefined || (Array.isArray(f.redrawn) && f.redrawn.every((t) => Number.isInteger(t?.x) && Number.isInteger(t?.y)));
  return good && redrawn ? (f as TreesFile) : undefined;
}

/** What is read of a painted object: its number, its box and its foot in scene px. */
export interface TreePiece {
  i: number;
  kind: string;
  x0: number;
  y0: number;
  w: number;
  h: number;
  fx: number;
  fy: number;
}

export const tileKey = (x: number, y: number): string => `${x},${y}`;

/** A tree of the painting: the piece with its trunk, every piece of it (that one first), and the box round them all. */
export interface PaintedTree<O extends TreePiece = TreePiece> {
  trunk: O;
  parts: O[];
  box: Box;
}

export interface Box {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

/** The box round all of them. */
export function boxOf(all: readonly Box[]): Box {
  const x0 = Math.min(...all.map((s) => s.x0));
  const y0 = Math.min(...all.map((s) => s.y0));
  return { x0, y0, w: Math.max(...all.map((s) => s.x0 + s.w)) - x0, h: Math.max(...all.map((s) => s.y0 + s.h)) - y0 };
}

/** Each listed tile's own tree. A tree with a piece the land no longer has leaves its tile out: the kit's oak stands there then, as where there is no painting, and no half of a tree falls. */
export function joinTrees<O extends TreePiece>(file: TreesFile | undefined, pieces: Pieces | undefined, objects: readonly O[]): Map<string, PaintedTree<O>> {
  const out = new Map<string, PaintedTree<O>>();
  if (!file?.trees.length || !pieces) return out;
  const byId = new Map<string, O>();
  for (const o of objects) {
    const id = pieceOf(pieces, o.i);
    if (id !== undefined) byId.set(id, o);
  }
  for (const t of file.trees) {
    const trunk = byId.get(t.piece);
    if (trunk?.kind !== 'oak' && trunk?.kind !== 'pine') continue;
    const parts = [trunk, ...(t.parts ?? []).map((id) => byId.get(id))];
    if (parts.every((o) => o !== undefined)) out.set(tileKey(t.x, t.y), { trunk, parts, box: boxOf(parts) });
  }
  return out;
}

/** A piece's opaque pixels where it lies: its box in scene px and its alpha, row by row. */
export interface Shape extends Box {
  alpha: ArrayLike<number>;
}

/** Scale only this piece's alpha about the trunk's foot, taking samples at art-pixel centres. */
export function growthShape(shape: Shape, tree: PaintedTree, size: number): Shape {
  if (size === 1) return shape;
  const { fx, fy } = tree.trunk;
  const foot = fy + 1;
  const x0 = Math.ceil(fx + (shape.x0 - fx) * size - 0.5);
  const y0 = Math.ceil(foot + (shape.y0 - foot) * size - 0.5);
  const w = Math.ceil(fx + (shape.x0 + shape.w - fx) * size - 0.5) - x0;
  const h = Math.ceil(foot + (shape.y0 + shape.h - foot) * size - 0.5) - y0;
  const alpha = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.floor(foot + (y0 + y + 0.5 - foot) / size) - shape.y0;
    const row = Math.max(0, Math.min(shape.h - 1, sy)) * shape.w;
    for (let x = 0; x < w; x++) {
      const sx = Math.floor(fx + (x0 + x + 0.5 - fx) / size) - shape.x0;
      alpha[y * w + x] = shape.alpha[row + Math.max(0, Math.min(shape.w - 1, sx))]!;
    }
  }
  return { x0, y0, w, h, alpha };
}

/** Scale a point about the painted foot. Used for both the parts of a tree and its authored seats. */
export function treePoint(x: number, y: number, fx: number, fy: number, size: number): [number, number] {
  return [fx + (x - fx) * size, fy + (y - fy) * size];
}

const SOLID = 128;

/** Several shapes as one: opaque wherever one of them is. */
export function joinShapes(shapes: readonly Shape[]): Shape {
  if (shapes.length === 1) return shapes[0]!;
  const box = boxOf(shapes);
  const alpha = new Uint8Array(box.w * box.h);
  stampInto(alpha, box, shapes);
  for (let i = 0; i < alpha.length; i++) if (alpha[i]) alpha[i] = 255;
  return { ...box, alpha };
}

export const meets = (a: Box, b: Box): boolean =>
  a.x0 < b.x0 + b.w && b.x0 < a.x0 + a.w && a.y0 < b.y0 + b.h && b.y0 < a.y0 + a.h;

/** Writes a 1 into `out` (a picture of `box`, `box.w` across) wherever a shape is opaque. */
function stampInto(out: Uint8Array, box: Box, shapes: Iterable<Shape>): void {
  for (const s of shapes) {
    if (!meets(box, s)) continue;
    const [left, right] = [Math.max(box.x0, s.x0), Math.min(box.x0 + box.w, s.x0 + s.w)];
    for (let y = Math.max(box.y0, s.y0); y < Math.min(box.y0 + box.h, s.y0 + s.h); y++) {
      const row = (y - box.y0) * box.w - box.x0;
      const from = (y - s.y0) * s.w - s.x0;
      for (let x = left; x < right; x++) if (s.alpha[from + x]! >= SOLID) out[row + x] = 1;
    }
  }
}

/**
 * The standing mask (1 where something stands, `W` x `H` art px) made right again over one tree's box, from `shapes`, the pieces that stand now. The box is made aside and written in this one
 * call, so a reader never sees it half done, and what is returned is the rectangle of the pixels that changed, those that went as much as those that came; undefined when none did.
 */
export function restampBox(mask: Uint8Array, W: number, H: number, tree: Box, shapes: Iterable<Shape>): Rect | undefined {
  const x0 = Math.max(0, tree.x0);
  const y0 = Math.max(0, tree.y0);
  const box = { x0, y0, w: Math.min(W, tree.x0 + tree.w) - x0, h: Math.min(H, tree.y0 + tree.h) - y0 };
  if (box.w <= 0 || box.h <= 0) return undefined;
  const aside = new Uint8Array(box.w * box.h);
  stampInto(aside, box, shapes);
  const r: Rect = { x0: W, y0: H, x1: 0, y1: 0 };
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const at = (box.y0 + y) * W + box.x0 + x;
      const v = aside[y * box.w + x]!;
      if ((mask[at] ? 1 : 0) === v) continue;
      mask[at] = v;
      r.x0 = Math.min(r.x0, box.x0 + x);
      r.y0 = Math.min(r.y0, box.y0 + y);
      r.x1 = Math.max(r.x1, box.x0 + x + 1);
      r.y1 = Math.max(r.y1, box.y0 + y + 1);
    }
  }
  return r.x1 > 0 ? r : undefined;
}

/**
 * The forest floor's masks with the `fallen` trees out of them. They are worked out from the land's own (`whole`, every tree standing), never from the last ones, so when the last tree is
 * grown again the land's own come back, the same object. A cell changes only where the rule (painted-cover.ts `coverMasks`) gives another answer without the fallen than with them, so the
 * exporter's reading is kept everywhere else. `standing` is every canopy piece that stands now. It yields after each crown and all through the two readings of each tree's box, less than a millisecond apart (painted-cover.ts `STEP_CELLS`), so the caller fills its own share of a frame; the result is a new object, never
 * `whole` written into, because the figure goes on reading the old masks until the new shade is laid.
 */
export function* fallenCover(whole: CoverMasks, W: number, H: number, fallen: readonly Shape[], standing: readonly Shape[], growing: readonly Shape[] = []): Generator<void, CoverMasks, void> {
  if (!fallen.length) return whole;
  const { cfg } = whole;
  const k = cfg.half;
  const out: CoverMasks = { ...whole, wood: whole.wood.slice(), ray: whole.ray.slice() };
  // what a crown reaches: a side looks `span` px along a fan that opens by one cell in `fan`; the ray's stop is grown by `grow` cells
  const reach = cfg.span + (cfg.grow + 2) * k;
  for (const t of fallen) {
    const even = (v: number): number => Math.floor(v / k) * k;
    // the cells that can change, and round them the ground whose canopy those cells look at
    const [ix0, iy0] = [Math.max(0, even(t.x0 - reach)), Math.max(0, even(t.y0 - reach))];
    const [ix1, iy1] = [Math.min(W, even(t.x0 + t.w + reach) + k), Math.min(H, even(t.y0 + t.h + reach) + k)];
    const x0 = Math.max(0, ix0 - even(reach) - k);
    const y0 = Math.max(0, iy0 - even(reach) - k);
    const box = { x0, y0, w: Math.min(W, ix1 + even(reach) + k) - x0, h: Math.min(H, iy1 + even(reach) + k) - y0 };
    const cover = new Uint8Array(box.w * box.h);
    for (const s of standing) {
      if (!meets(box, s)) continue;
      stampInto(cover, box, [s]);
      yield;
    }
    const original = growing.length ? cover.slice() : cover;
    if (growing.length) stampInto(cover, box, growing);
    const without = yield* coverMaskSteps(cover, box.w, box.h, cfg);
    yield;
    stampInto(original, box, fallen);
    const withThem = yield* coverMaskSteps(original, box.w, box.h, cfg);
    for (let cy = iy0 / k; cy < Math.ceil(iy1 / k); cy++) {
      for (let cx = ix0 / k; cx < Math.ceil(ix1 / k); cx++) {
        const from = (cy - y0 / k) * without.w + cx - x0 / k;
        const at = cy * whole.w + cx;
        if (without.wood[from] !== withThem.wood[from]) out.wood[at] = without.wood[from]!;
        if (without.ray[from] !== withThem.ray[from]) out.ray[at] = without.ray[from]!;
      }
    }
    yield;
  }
  return out;
}

/** Rows from a stump's highest drawn row down into its pale face, where the falling trunk ends. */
export const STUMP_FACE = 4;

/**
 * How many rows of a falling tree's picture stand over the axe's cut: 0 for a piece that lies wholly under it (a root, a stone at the foot), which does not fall;
 * undefined where the cut is under the whole picture, which then falls whole.
 * `top` is the picture's upper edge and `cut` the height of the cut, both in world units; `scale` is world units to a row.
 */
export function rowsOverCut(top: number, scale: number, rows: number, cut: number): number | undefined {
  const over = Math.max(0, Math.round((cut - top) / scale));
  return over < rows ? over : undefined;
}

interface BreakWindow {
  part: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Leafy windows at the crown's edge, in the original frames. Shapes are relative to the foot, in art pixels. */
export function breakWindows(shapes: readonly Shape[]): BreakWindow[] {
  if (!shapes.length) return [];
  const top = Math.min(...shapes.map((s) => s.y0));
  const high = -top;
  if (high <= 0) return [];
  const candidates: { window: BreakWindow; box: Box; score: number }[] = [];
  shapes.forEach(({ x0, y0, w, h, alpha }, part) => {
    const solid = (x: number, y: number): boolean => alpha[y * w + x]! >= SOLID;
    const offer = (cx: number, cy: number, width: number, height: number): void => {
      const x = Math.max(0, Math.min(w - width, Math.round(cx - width / 2)));
      const y = Math.max(0, Math.min(h - height, Math.round(cy - height / 2)));
      let ink = 0;
      let edge = false;
      for (let row = y; row < y + height; row++) {
        for (let col = x; col < x + width; col++) {
          if (!solid(col, row)) continue;
          ink++;
          edge ||= (col > x && !solid(col - 1, row)) || (col + 1 < x + width && !solid(col + 1, row));
        }
      }
      const fill = ink / (width * height);
      const right = x + width - 1;
      const bottom = y + height - 1;
      const corners = Number(solid(x, y)) + Number(solid(right, y)) + Number(solid(x, bottom)) + Number(solid(right, bottom));
      if (!edge || fill < 0.35 || fill > 0.76 || corners > 1) return;
      const box = { x0: x0 + x, y0: y0 + y, w: width, h: height };
      candidates.push({ window: { part, x, y, width, height }, box, score: Math.abs(fill - 0.53) + corners * 0.12 });
    };
    for (let y = 0; y < h; y += Math.max(1, Math.round(high / 34))) {
      const down = (y0 + y - top) / high;
      if (down >= 0.66) break;
      let left = 0;
      while (left < w && !solid(left, y)) left++;
      if (left === w) continue;
      let right = w - 1;
      while (!solid(right, y)) right--;
      const span = right - left + 1;
      const leafWidth = Math.min(w, 40, Math.max(5, Math.round(high * 0.13)));
      if (span >= leafWidth) {
        const height = Math.min(h, 32, Math.max(5, Math.round(high * 0.11)));
        offer(left, y, leafWidth, height);
        offer(right, y, leafWidth, height);
      }
    }
  });
  candidates.sort((a, b) => a.score - b.score);
  const picked: typeof candidates = [];
  for (const c of candidates) {
    if (picked.some((p) => meets(p.box, c.box))) continue;
    picked.push(c);
    if (picked.length === FALL_LEAVES) break;
  }
  return picked.map((p) => p.window);
}
