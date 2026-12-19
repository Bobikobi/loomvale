/**
 * The page labels that stand at fixed places of the world (a creator's signature over its sign, a whisper over a spot) ride one layer: every label has its place in the layer
 * written when it joins and when the zoom changes, and the camera's scroll moves the layer, one transform a frame. Before, every label's own transform was written every frame
 * and each lit sign's size was read to place it, which made the page recalculate style inside the frame (speed sweep #1397, 0.6 ms script + 0.6 ms style a frame walking in town).
 *
 * The layer's shift and every label's place are whole page pixels, so the labels move rigidly with the camera; a label sits within one page pixel of where `worldToPage` rounded it
 * on its own.
 */

/** What a label needs of its element. */
export interface LabelEl {
  style: { transform: string };
  remove(): void;
}

/** What the layer needs of its own element. */
export interface LayerEl<E> extends LabelEl {
  append(...nodes: E[]): void;
}

/** CSS pixels per world pixel: the camera's zoom is in canvas pixels. */
export function pageScale(zoom: number, canvasPerCss: number): number {
  return zoom / canvasPerCss;
}

/** A label's place in the layer: the world point at the scale, in whole page pixels. */
export function placeIn(wx: number, wy: number, k: number): { x: number; y: number } {
  return { x: Math.round(wx * k), y: Math.round(wy * k) };
}

/** The layer's shift for the camera's view corner: whole page pixels, so the labels' places add to it without a fraction. */
export function layerShift(view: { x: number; y: number }, k: number): { x: number; y: number } {
  return { x: Math.round(-view.x * k), y: Math.round(-view.y * k) };
}

export class LabelLayer<E extends LabelEl> {
  private readonly items = new Map<E, { wx: number; wy: number }>();
  private k = Number.NaN;
  private sx = Number.NaN;
  private sy = Number.NaN;
  /** how many transforms were written (the layer's and the labels'), for the counters */
  writes = 0;

  constructor(readonly el: LayerEl<E>) {}

  /** Puts a label at a world point; it is placed at the scale of the last `place`, or at the next one. */
  add(label: E, wx: number, wy: number): void {
    this.items.set(label, { wx, wy });
    this.el.append(label);
    this.write(label, wx, wy);
  }

  remove(label: E): void {
    this.items.delete(label);
    label.remove();
  }

  /** The label's place on the page for this view (the layer's shift plus its own place), in whole page pixels; undefined for a label the layer does not hold. */
  pageOf(label: E, view: { x: number; y: number }, k: number): { x: number; y: number } | undefined {
    const it = this.items.get(label);
    if (!it) return undefined;
    const at = placeIn(it.wx, it.wy, k);
    const s = layerShift(view, k);
    return { x: at.x + s.x, y: at.y + s.y };
  }

  /** The camera moved or zoomed: the layer's shift is written when it changed, and every label's place when the scale did. */
  place(view: { x: number; y: number }, k: number): void {
    if (k !== this.k) {
      this.k = k;
      for (const [label, it] of this.items) this.write(label, it.wx, it.wy);
    }
    const s = layerShift(view, k);
    if (s.x !== this.sx || s.y !== this.sy) {
      this.sx = s.x;
      this.sy = s.y;
      this.el.style.transform = `translate(${s.x}px, ${s.y}px)`;
      this.writes++;
    }
  }

  private write(label: E, wx: number, wy: number): void {
    if (Number.isNaN(this.k)) return;
    const at = placeIn(wx, wy, this.k);
    label.style.transform = `translate(${at.x}px, ${at.y}px)`;
    this.writes++;
  }
}
