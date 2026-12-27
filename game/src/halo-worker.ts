/**
 * What the halos need read off a picture (halo-away.ts asks), off the main thread: reading a sprite's picture back waits for the graphics card, 8 to 40 ms whatever its size, and here
 * the wait holds no frame. Two jobs: the halo of a thing, from its picture or from a silhouette in memory, and the mask of a frame (frame-masks.ts).
 */
import { type HaloPicture, haloOfSolid, solidOf } from './halo-picture';
import { drawnMask } from './sheet-alpha';

export type AwayAsk =
  /** `w` x `h`: the size the thing is drawn at, screen px */
  | { id: number; job: 'halo'; bitmap: ImageBitmap; w: number; h: number }
  | { id: number; job: 'halo'; solid: Uint8Array; w: number; h: number }
  | { id: number; job: 'mask'; bitmap: ImageBitmap; over: number };

/** Neither where the picture could not be read. */
export interface AwayMade {
  id: number;
  halo?: HaloPicture;
  mask?: Uint8Array;
}

/** The pixels of a bitmap at its own size. */
function pixelsOf(bitmap: ImageBitmap): { px: Uint8ClampedArray; cw: number; ch: number } {
  const { width: cw, height: ch } = bitmap;
  const ctx = new OffscreenCanvas(cw, ch).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { px: ctx.getImageData(0, 0, cw, ch).data, cw, ch };
}

export function makeAway(ask: AwayAsk): AwayMade {
  const { id } = ask;
  try {
    if ('solid' in ask) return { id, halo: haloOfSolid(ask.solid, ask.w, ask.h) };
    const { px, cw, ch } = pixelsOf(ask.bitmap);
    return ask.job === 'mask' ? { id, mask: drawnMask(px, ask.over) } : { id, halo: haloOfSolid(solidOf(px, cw, ch, ask.w, ask.h), ask.w, ask.h) };
  } catch {
    return { id };
  }
}

self.onmessage = ({ data }: MessageEvent<AwayAsk>): void => {
  const made = makeAway(data);
  self.postMessage(made, { transfer: made.halo ? [made.halo.px.buffer] : [] });
};
