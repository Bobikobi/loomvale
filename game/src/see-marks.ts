/**
 * What the see-through window's question "is she hidden" (see-hidden.ts) is asked about: the points of her silhouette where she is DRAWN, and every thing drawn over them.
 * The points hang from her drawn sole. The row she sorts by will not do: beside a trunk it is lifted to the trunk's foot (world.ts sortCap), and points hung from it lie up to 15 art px over her,
 * so a crown right over her face read as covering her chest and the window stayed shut (small oak, 25.69,15.5: 0.24 of her head for 0.94 as drawn).
 * A kit tree has no window of its own, but it hides her as any crown does: it marks her, so the painted pieces over the rest of her open.
 */
import { boxReaches, type PointBox } from './see-box';

export type Points = readonly (readonly [number, number])[];

/** Her silhouette's points ([across, height over her soles], art px) in world units, over the sole at (x, sole); `flip` -1 for a mirrored sheet, `art` px to the unit, `up` the share of their height she is drawn at now (`drawnShare`). */
export function figurePoints(points: Points, x: number, sole: number, flip: number, art: number, up = 1): [number, number][] {
  return points.map(([dx, dy]) => [x + (dx * flip) / art, sole - (dy * up) / art]);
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

/** What takes the marks (HiddenBody): point `k` lies under the picture `s`. */
export interface Marks<S> {
  mark(k: number, s: S): void;
  marked(k: number): boolean;
}

/**
 * Marks the points that lie under a drawn pixel of the pictures standing before her (`depth` hers), in one walk over the list. `read` gives a frame's mask and is asked only for a picture whose
 * frame the box of her points reaches; a point marked already is not read again. `but` leaves pictures out, and is asked only of those the box reaches.
 */
export function markStanding<F, S extends Stood<F>>(body: Marks<S>, pts: Points, box: PointBox, depth: number, standing: Iterable<S>, read: (frame: F) => Mask | null | undefined, but?: (s: S) => boolean): void {
  for (const s of standing) {
    if (!(s.depth > depth) || !s.visible || s.alpha < COVERS) continue;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w * s.originX;
    const top = s.y - h * s.originY;
    if (!boxReaches(box, left, top, w, h, 1) || but?.(s)) continue;
    const mask = read(s.frame);
    if (!mask) continue;
    for (let k = 0; k < pts.length; k++) {
      if (body.marked(k)) continue;
      const x = Math.floor(((pts[k]![0] - left) / w) * mask.w);
      const y = Math.floor(((pts[k]![1] - top) / h) * mask.h);
      if (x < 0 || y < 0 || x >= mask.w || y >= mask.h) continue;
      if (mask.d[y * mask.w + (s.flipX ? mask.w - 1 - x : x)]) body.mark(k, s);
    }
  }
}
