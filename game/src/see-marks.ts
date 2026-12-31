/**
 * What the see-through window's question "is she hidden" (see-hidden.ts) is asked about: the points of her silhouette where she is DRAWN, and every thing drawn over them.
 * The points hang from her drawn sole. The row she sorts by will not do: beside a trunk it is lifted to the trunk's foot (world.ts sortCap), and points hung from it lie up to 15 art px over her,
 * so a crown right over her face read as covering her chest and the window stayed shut (small oak, 25.69,15.5: 0.24 of her head for 0.94 as drawn).
 * The kit's standing things hide her as any crown does: they mark her, so the painted pieces over the rest of her open. A tree one can fell opens too (`pointsUnder`); a bush or a stone of the kit does not.
 */
import { boxReaches, type PointBox } from './see-box';
import type { HiddenBody } from './see-hidden';

export type Points = readonly (readonly [number, number])[];

/** Her silhouette's points ([across, height over her soles], art px) in world units, over the sole at (x, sole); `flip` -1 for a mirrored sheet, `art` px to the unit, `up` the share of their height she is drawn at now (`drawnShare`). */
export function figurePoints(points: Points, x: number, sole: number, flip: number, art: number, up = 1, into: [number, number][] = []): [number, number][] {
  for (let i = 0; i < points.length; i++) {
    const from = points[i]!;
    const to = into[i] ?? (into[i] = [0, 0]);
    to[0] = x + (from[0] * flip) / art;
    to[1] = sole - (from[1] * up) / art;
  }
  into.length = points.length;
  return into;
}

/**
 * How tall she is drawn against her points, which are read once from her race's walking sheet and reach 54 art px up; idle she is drawn 50 tall, so the points of her head lay over her hair and a crown right
 * over her face counted 0.48 of it (tile 19.7,19.8). `drawn` and `points` are the heights in art px. Never over 1: what a sheet draws over her head (a load, a raised axe) is not her head.
 */
export function drawnShare(drawn: number, points: number): number {
  return drawn > 0 && points > 0 ? Math.min(1, drawn / points) : 1;
}

/** What is read of a standing sprite: Phaser's own fields. */
export interface Stood<F> {
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly visible: boolean;
  readonly alpha: number;
  readonly flipX: boolean;
  readonly originX: number;
  readonly originY: number;
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly frame: F;
}
/** From this opacity up a picture hides what is behind it. A plant out of its hours stands at 0.55 (world.ts refreshNodes): the figure is seen through it, so it is no cover. */
export const COVERS = 0.75;

export interface Mask { w: number; h: number; d: ArrayLike<number> }

/**
 * Marks the points that lie under a drawn pixel of the pictures standing before her (`depth` hers), in one walk over the list. `read` gives a frame's mask and is asked only for a picture whose
 * frame the box of her points reaches; a point marked already is not read again.
 */
export function markStanding<F>(body: Pick<HiddenBody, 'mark' | 'marked'>, pts: Points, box: PointBox, depth: number, standing: Iterable<Stood<F>>, read: (frame: F) => Mask | null | undefined): void {
  for (const s of standing) {
    if (!(s.depth > depth) || !s.visible || s.alpha < COVERS) continue;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w * s.originX;
    const top = s.y - h * s.originY;
    if (!boxReaches(box, left, top, w, h, 1)) continue;
    const mask = read(s.frame);
    if (!mask) continue;
    for (let k = 0; k < pts.length; k++) {
      if (body.marked(k)) continue;
      const x = Math.floor(((pts[k]![0] - left) / w) * mask.w);
      const y = Math.floor(((pts[k]![1] - top) / h) * mask.h);
      if (x < 0 || y < 0 || x >= mask.w || y >= mask.h) continue;
      if (mask.d[y * mask.w + (s.flipX ? mask.w - 1 - x : x)]) body.mark(k);
    }
  }
}

/**
 * How many of her points lie under a drawn pixel of one picture standing before her, whoever has marked them already: a tree one can fell opens its own window by it. 0 for a picture behind her, one
 * she is seen through already, or one her box does not reach; its mask is read only past those.
 */
export function pointsUnder<F>(s: Stood<F>, pts: Points, box: PointBox, depth: number, read: (frame: F) => Mask | null | undefined): number {
  if (!(s.depth > depth) || !s.visible || s.alpha < 0.5) return 0;
  const w = s.displayWidth;
  const h = s.displayHeight;
  const left = s.x - w * s.originX;
  const top = s.y - h * s.originY;
  if (!boxReaches(box, left, top, w, h, 1)) return 0;
  const mask = read(s.frame);
  if (!mask) return 0;
  let n = 0;
  for (const [px, py] of pts) {
    const x = Math.floor(((px - left) / w) * mask.w);
    const y = Math.floor(((py - top) / h) * mask.h);
    if (x < 0 || y < 0 || x >= mask.w || y >= mask.h) continue;
    if (mask.d[y * mask.w + (s.flipX ? mask.w - 1 - x : x)]) n++;
  }
  return n;
}

/** Where a world point lies in a standing picture's own frame, and the frame px a land art px takes there: the see-through mask is drawn in the frame, which a mirrored picture shows the other way round and a blow leans about its foot. */
export function inFrame(s: Omit<Stood<unknown>, 'frame'> & { readonly width: number; readonly height: number; readonly rotation: number }, x: number, y: number, art: number): { x: number; y: number; scale: number } {
  const perX = s.width / s.displayWidth;
  const [cos, sin] = [Math.cos(s.rotation), Math.sin(s.rotation)];
  // from the origin, turned back by the lean
  const [dx, dy] = [x - s.x, y - s.y];
  const fx = (dx * cos + dy * sin + s.displayWidth * s.originX) * perX;
  const fy = (dy * cos - dx * sin + s.displayHeight * s.originY) * (s.height / s.displayHeight);
  return { x: s.flipX ? s.width - fx : fx, y: fy, scale: perX / art };
}
