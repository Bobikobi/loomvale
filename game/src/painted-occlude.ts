/**
 * Walls and fences cover what stands behind them (public #1047, part of #1028).
 *
 * A painted land's walls plate is drawn under everything (depth 0.55). The land's occluders (`painted/<scene>.occluders.json`, generated from the plate; see DECISIONS) cut the plate's
 * pixels into rectangles, each with the foot row (land art px) of the ground it stands on. At draw time a rectangle is the plate's OWN pixels, drawn again at the depth of its foot: over every
 * actor whose foot is behind it (smaller row), under every actor in front of it. No repaint, no new picture. This file is the rule; painted.ts lays the crops.
 */

import type { CasterCover } from './pool-casters';

/** One rectangle: land art px (x, y, w, h) and the foot row of the pixels in it (the smallest, so an error is toward "in front", which is the picture as it was). */
export type OccRect = readonly [x: number, y: number, w: number, h: number, foot: number];

export interface Occluders {
  format: 1;
  scene: string;
  rects: OccRect[];
}

/** A rectangle is wholly inside one plate unit (the generator cuts at the unit's edge); the unit owns it by its top left corner. */
export function stripsOf(data: Occluders, unit: { x: number; y: number; w: number; h: number }): OccRect[] {
  return data.rects.filter((r) => r[0] >= unit.x && r[0] < unit.x + unit.w && r[1] >= unit.y && r[1] < unit.y + unit.h);
}

/** Depth of an actor that stands on land art row `foot`, in world px (the land's origin y added): the rule every piece, prop and figure already sorts by. */
export function footDepth(originY: number, foot: number, art: number): number {
  return originY + (foot + 1) / art;
}

/** Depth of a strip: a hair under its foot's depth, so an actor whose foot is on the strip's own row is drawn in front of it (the tie goes to the actor, as it does between two actors). */
export function stripDepth(originY: number, foot: number, art: number): number {
  return footDepth(originY, foot, art) - 0.001;
}

/** What a strip covers of a body the night lights (pool-casters.ts CasterCover): its own rectangle in the world and the plate's alpha in it. */
export function stripCover(id: number, r: OccRect, alpha: Uint8Array, originX: number, originY: number, art: number): CasterCover & { key: string } {
  const [x, y, w, h] = r;
  return { key: `strip#${id}`, view: { bx: originX + x / art, by: originY + y / art, bw: w / art, bh: h / art, cutX: 0, cutY: 0, cutW: w, cutH: h, flipX: false }, alpha, aw: w, ah: h };
}

/** Whether the plate pixel (x, y) is drawn over an actor whose foot is on land art row `actorFoot`: it lies in a strip and the strip's depth is above the actor's. */
export function coversPixel(rects: readonly OccRect[], x: number, y: number, actorFoot: number, art = 4): boolean {
  const a = footDepth(0, actorFoot, art);
  for (const [rx, ry, rw, rh, f] of rects) if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) return stripDepth(0, f, art) > a;
  return false;
}

/**
 * A footing: the stretch of a wall whose base is ragged, so the lowest rows of the figure drawn behind it showed below the wall (the owner's card note wall-line-0512). No plate pixel is
 * there to cover them, so the figure itself is not drawn from land art row `row` down while its middle is on columns `x` (ends included) and its foot is on row `foot` or behind.
 * Written by hand beside the generated occluders (`painted/<scene>.footings.json`), one entry a stretch, only where a whole-width cut takes nothing that stands clear of the wall.
 */
export interface Footing {
  x: readonly [number, number];
  foot: number;
  row: number;
  why?: string;
}

export interface Footings {
  format: 1;
  scene: string;
  cuts: Footing[];
}

/** The land art row from which an actor whose middle is on column `x` and whose foot is on row `foot` is not drawn; undefined: drawn whole. */
export function footingRow(data: Footings, x: number, foot: number): number | undefined {
  for (const c of data.cuts) if (x >= c.x[0] && x <= c.x[1] && foot <= c.foot) return c.row;
  return undefined;
}

/** How many rows of a frame, counted from its top, are drawn when the frame's top is on land art row `top`, one frame row is `step` art rows and nothing is drawn from row `row` down. */
export function rowsAbove(top: number, step: number, frameHeight: number, row: number): number {
  return Math.max(0, Math.min(frameHeight, Math.round((row - top) / step)));
}

/** The cell of the grid index: land art px. */
const CELL = 128;

/**
 * The rectangles of a land, indexed by a grid of 128 art px cells, and which plate unit owns each (the rectangles are cut inside units; a unit owns the ones whose corner lies in it).
 * `query` is what an actor asks: which rectangles lie over my box and have a foot below mine.
 */
export class OccIndex<U extends { x: number; y: number; w: number; h: number }> {
  readonly rects: readonly OccRect[];
  private readonly cells = new Map<number, number[]>();
  private readonly owner: number[] = [];
  private cols = 0;
  /** reused per query, so a frame makes no garbage per actor */
  private seen = new Set<number>();

  constructor(data: Occluders, private readonly units: readonly U[]) {
    this.rects = data.rects;
    for (const u of units) this.cols = Math.max(this.cols, Math.ceil((u.x + u.w) / CELL) + 1);
    data.rects.forEach((r, id) => {
      this.owner[id] = Math.max(0, units.findIndex((u) => r[0] >= u.x && r[0] < u.x + u.w && r[1] >= u.y && r[1] < u.y + u.h));
      for (let cy = Math.floor(r[1] / CELL); cy <= Math.floor((r[1] + r[3] - 1) / CELL); cy++) {
        for (let cx = Math.floor(r[0] / CELL); cx <= Math.floor((r[0] + r[2] - 1) / CELL); cx++) {
          const k = cy * this.cols + cx;
          const list = this.cells.get(k);
          if (list) list.push(id); else this.cells.set(k, [id]);
        }
      }
    });
  }

  /** The unit that owns rectangle `id`. */
  unitOf(id: number): U {
    return this.units[this.owner[id]!]!;
  }

  /**
   * Adds to `out` the ids of the rectangles that overlap the box (land art px, `right`/`bottom` exclusive) and whose strip is drawn over an actor of world depth `depth` (the actor's
   * y with the land's origin taken off: `depth - originY` is its foot's world row): strip depth above the actor's. `art` is art px to a world px.
   */
  query(left: number, top: number, right: number, bottom: number, depth: number, art: number, out: Set<number>): void {
    const cx0 = Math.max(0, Math.floor(left / CELL)), cx1 = Math.floor((right - 1) / CELL);
    const cy0 = Math.max(0, Math.floor(top / CELL)), cy1 = Math.floor((bottom - 1) / CELL);
    // a rectangle's foot must be below the actor's foot row: foot row (art) > depth * art - 1, from stripDepth(0, f, art) > footDepth(0, row, art)
    const minFoot = depth * art - 1;
    this.seen.clear();
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.cells.get(cy * this.cols + cx);
        if (!list) continue;
        for (const id of list) {
          if (this.seen.has(id)) continue;
          this.seen.add(id);
          const r = this.rects[id]!;
          if (r[4] > minFoot && r[0] < right && r[0] + r[2] > left && r[1] < bottom && r[1] + r[3] > top) out.add(id);
        }
      }
    }
  }
}
