/**
 * The check's picture for the owner (`pnpm shadows:check --mark`): a frame at 10:00 and at 16:00 side by side, the pieces that fail outlined on both:
 * magenta round the dark that stays (L12, a painted shadow left on the ground) and cyan round the shadow that does not move (L10, dark at the same pixels at both hours).
 */
import { dilate, erode } from './image';
import type { Rgba } from './image';
import { PNG } from 'pngjs';

export const MAGENTA: readonly [number, number, number] = [255, 0, 255];
export const CYAN: readonly [number, number, number] = [0, 255, 255];

/** The ring round a mask: its edge pixels, three pixels thick, so it reads on a full frame at any size. */
export function outline(mask: Uint8Array, w: number, h: number): Uint8Array {
  const inner = erode(mask, w, h, 1);
  const edge = new Uint8Array(w * h);
  for (let i = 0; i < edge.length; i++) edge[i] = mask[i] && !inner[i] ? 1 : 0;
  return dilate(edge, w, h, 1);
}

function paint(img: Rgba & { data: Uint8Array }, ring: Uint8Array, rgb: readonly [number, number, number]): void {
  for (let i = 0; i < ring.length; i++) {
    if (!ring[i]) continue;
    img.data[i * 4] = rgb[0];
    img.data[i * 4 + 1] = rgb[1];
    img.data[i * 4 + 2] = rgb[2];
    img.data[i * 4 + 3] = 255;
  }
}

/** Two frames of one size, side by side (the earlier hour left), each with the rings drawn on a copy. */
export function markedPair(left: PNG, right: PNG, stay: Uint8Array, still: Uint8Array): PNG {
  const w = left.width;
  const h = left.height;
  const out = new PNG({ width: w * 2, height: h });
  const cyan = outline(still, w, h);
  const magenta = outline(stay, w, h);
  [left, right].forEach((src, k) => {
    const copy = new PNG({ width: w, height: h });
    copy.data = Buffer.from(src.data);
    paint(copy, cyan, CYAN);
    paint(copy, magenta, MAGENTA);
    PNG.bitblt(copy, out, 0, 0, w, h, k * w, 0);
  });
  return out;
}
