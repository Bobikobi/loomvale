/**
 * The pure parts of the Gear window's bag (bagwin.ts). No DOM here, so a test can hold them: where a picture sits in its space,
 * which picture an empty slot shows, the check that no box of the window overlaps another or leaves its frame, and the maths of
 * a drag or a tap that moves a thing to a spot.
 */

/** The opaque part of a picture's first frame and the frame itself, in art pixels. */
export interface ContentBox { x: number; y: number; w: number; h: number; fw: number; fh: number }

export interface Placement {
  /** Screen pixels to an art pixel: a whole number from 1 up, a fraction only when the picture cannot fit at 1. */
  k: number;
  /** A quarter turn (no resampling) so a long thing fills an upright (or a lying) space. */
  turn: boolean;
  /** Where the content's centre sits against the frame's centre, in screen pixels, before any turn. */
  dx: number;
  dy: number;
  /** The content as drawn, in screen pixels, after the turn. */
  width: number;
  height: number;
  /** The air left round the content inside the inner box, the smallest side. */
  air: number;
}

/**
 * Where a picture goes in a box of `innerW` x `innerH` screen pixels: centred by its opaque box (not its frame), as large as a
 * whole number of screen pixels per art pixel allows, with `air` pixels clear on every side.
 */
export function fitSprite(box: ContentBox, innerW: number, innerH: number, air = 2): Placement {
  const sw = Math.max(1, innerW - 2 * air);
  const sh = Math.max(1, innerH - 2 * air);
  const long = Math.max(box.w, box.h) / Math.max(1e-6, Math.min(box.w, box.h));
  const turn = Math.abs(sw - sh) > 1 && box.w !== box.h && (box.w > box.h) !== (sw > sh) && long > 1.25;
  const cw = turn ? box.h : box.w;
  const ch = turn ? box.w : box.h;
  const fit = Math.min(sw / cw, sh / ch);
  const k = fit >= 1 ? Math.floor(fit) : fit;
  const dx = (box.x + box.w / 2 - box.fw / 2) * k;
  const dy = (box.y + box.h / 2 - box.fh / 2) * k;
  const width = cw * k;
  const height = ch * k;
  return { k, turn, dx, dy, width, height, air: Math.min((innerW - width) / 2, (innerH - height) / 2) };
}

/**
 * The CSS transform that puts a frame's content on the box's centre. The frame is positioned with its own corner at the box's
 * centre (`left:50%; top:50%`), never left to the grid's alignment: a frame larger than its box (a small thing in a big frame at
 * a large scale) is aligned to the start by the browser and would sit low and right. The percent translate moves the frame's
 * centre onto the box's centre; the last translate moves the content's centre there (and comes before a turn, so a turn keeps it).
 */
export function placementTransform(p: Placement): string {
  return `translate(-50%,-50%) ${p.turn ? 'rotate(90deg) ' : ''}translate(${-p.dx}px,${-p.dy}px)`;
}

/** The wear slot an outfit slot of the window holds: both jewels are the jewelry slot. */
export function wearSlotOf(slot: string): string {
  return slot.startsWith('jewelry') ? 'jewelry' : slot;
}

interface GhostItem { sprite: string; wear?: { slot: string; look?: boolean } }

/**
 * The picture an empty slot shows dim: an item that really goes in the slot and has a picture of its own (one no other item
 * shares, so a stand-in patch never stands for a head, a body and a foot at once). Undefined when there is none: the slot then
 * shows its name only.
 */
export function ghostItemFor(items: Record<string, GhostItem>, slot: string, look: boolean): string | undefined {
  const wear = wearSlotOf(slot);
  const uses = new Map<string, number>();
  for (const it of Object.values(items)) uses.set(it.sprite, (uses.get(it.sprite) ?? 0) + 1);
  for (const id of Object.keys(items).sort()) {
    const it = items[id]!;
    if (it.wear?.slot !== wear || !!it.wear.look !== look) continue;
    if (uses.get(it.sprite) === 1) return id;
  }
  return undefined;
}

export interface Rect { x: number; y: number; w: number; h: number }
export interface Named { name: string; rect: Rect }

/** Two boxes overlap when they share more than half a pixel each way. */
export function overlaps(a: Rect, b: Rect): boolean {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
}

/** Every pair of boxes that overlap, as "a x b" lines. */
export function overlapProblems(boxes: Named[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (overlaps(boxes[i]!.rect, boxes[j]!.rect)) out.push(`${boxes[i]!.name} overlaps ${boxes[j]!.name}`);
  return out;
}

/** Every box that leaves the box it must sit inside (a pixel of slack), as "name leaves frame" lines. */
export function clipProblems(boxes: Named[], inside: Rect, what = 'the frame'): string[] {
  const out: string[] = [];
  for (const { name, rect: r } of boxes) {
    if (r.x < inside.x - 1 || r.y < inside.y - 1 || r.x + r.w > inside.x + inside.w + 1 || r.y + r.h > inside.y + inside.h + 1) out.push(`${name} leaves ${what}`);
  }
  return out;
}

/**
 * A slot's name drawn inside its box keeps `margin` pixels to the box on both sides. (A name that hangs under its slot, as on a
 * desktop, lies outside the box and is judged by the overlap check instead.)
 */
export function labelProblems(slots: { name: string; slot: Rect; label: Rect }[], margin = 4): string[] {
  const out: string[] = [];
  for (const { name, slot, label } of slots) {
    const inside = label.y >= slot.y - 1 && label.y + label.h <= slot.y + slot.h + 1;
    if (!inside) continue;
    const left = label.x - slot.x;
    const right = slot.x + slot.w - (label.x + label.w);
    if (left < margin - 0.01 || right < margin - 0.01) out.push(`label ${name} has ${Math.round(left * 10) / 10}px left and ${Math.round(right * 10) / 10}px right of ${margin}`);
  }
  return out;
}

export type Spot = [number, number];
type Pair = readonly [number, number];

/** The cell of a thing that a pointer holds: which of its own cells lies under the pointer at the start of a drag (0 .. size - 1 each way). */
export function heldCell(at: Pair, size: Pair, cell: Pair): Spot {
  return [Math.max(0, Math.min(size[0] - 1, cell[0] - at[0])), Math.max(0, Math.min(size[1] - 1, cell[1] - at[1]))];
}

/** The top left cell a drop puts a thing on: the cell under the pointer less the cell held. It may lie off the grid; the kernel refuses it. */
export function dropSpot(cell: Pair, held: Pair): Spot {
  return [cell[0] - held[0], cell[1] - held[1]];
}

/** A tap on a cell puts a lifted thing down with its top left there, pulled back inside the grid when it would hang over an edge. */
export function tapSpot(cell: Pair, size: Pair, grid: Pair): Spot {
  return [Math.max(0, Math.min(cell[0], grid[0] - size[0])), Math.max(0, Math.min(cell[1], grid[1] - size[1]))];
}

/** The cell a point lies in, for a grid of `cols` by `rows` laid over `rect`; undefined outside it. */
export function cellOf(x: number, y: number, rect: Rect, cols: number, rows: number): Spot | undefined {
  if (x < rect.x || y < rect.y || x >= rect.x + rect.w || y >= rect.y + rect.h) return undefined;
  return [Math.floor(((x - rect.x) / rect.w) * cols), Math.floor(((y - rect.y) / rect.h) * rows)];
}

/**
 * How far from a thing's edge a tap on an empty cell still takes it, in screen pixels (DECISIONS 2026-12-19). A small cell is about 31 px on a phone
 * (844 x 390, a satchel), under a fingertip; a tap that lands in the air beside a thing meant the thing. OPEN: the owner judges the number on a recording.
 */
export const REACH_PX = 24;

/** The distance in pixels from a point to a rectangle: 0 inside it. */
export function distToRect(x: number, y: number, r: Rect): number {
  const dx = Math.max(r.x - x, 0, x - (r.x + r.w));
  const dy = Math.max(r.y - y, 0, y - (r.y + r.h));
  return Math.hypot(dx, dy);
}

/** The thing a tap on an empty cell takes: the nearest of `rects` whose edge lies within `reach` of the point (the first of two alike), or undefined when none does. */
export function nearestThing(x: number, y: number, rects: readonly Rect[], reach = REACH_PX): number | undefined {
  let best: number | undefined;
  let bestD = Infinity;
  rects.forEach((r, i) => {
    const d = distToRect(x, y, r);
    if (d <= reach && d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/**
 * The spot shown for a lifted thing under a finger: of every top left cell where `legal` says the kernel would take it, the one whose footprint's centre
 * is nearest the finger (the first of two alike, rows top to bottom). `grid` is `[columns, rows]`; `at` is the grid's top left corner and `cell` a cell's side, in screen pixels.
 * Undefined when there is no legal spot at all.
 */
export function nearestSpot(x: number, y: number, size: Pair, grid: Pair, at: { x: number; y: number }, cell: number, legal: (to: Spot) => boolean): Spot | undefined {
  let best: Spot | undefined;
  let bestD = Infinity;
  for (let row = 0; row + size[1] <= grid[1]; row++) {
    for (let col = 0; col + size[0] <= grid[0]; col++) {
      const cx = at.x + (col + size[0] / 2) * cell;
      const cy = at.y + (row + size[1] / 2) * cell;
      const d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
      if (d < bestD && legal([col, row])) {
        best = [col, row];
        bestD = d;
      }
    }
  }
  return best;
}
