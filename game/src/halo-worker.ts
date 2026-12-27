/**
 * The halo of a dropped thing, made off the main thread (halo-pictures.ts asks). Reading a sprite's picture back waits for the graphics card, 8 to 30 ms whatever its size:
 * here the wait holds no frame.
 */
import { type HaloPicture, haloOfRgba } from './halo-picture';

/** A thing's own cut of its sheet, and the size it is drawn at in screen px. */
export interface HaloAsk {
  key: string;
  bitmap: ImageBitmap;
  w: number;
  h: number;
}
/** Its halo; none where the picture could not be read. */
export interface HaloMade {
  key: string;
  picture?: HaloPicture;
}

function make({ bitmap, w, h }: HaloAsk): HaloPicture | undefined {
  try {
    const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bitmap, 0, 0, w, h);
    return haloOfRgba(ctx.getImageData(0, 0, w, h).data, w, h);
  } catch {
    return undefined;
  } finally {
    bitmap.close();
  }
}

self.onmessage = ({ data }: MessageEvent<HaloAsk>): void => {
  const picture = make(data);
  self.postMessage({ key: data.key, picture } satisfies HaloMade, { transfer: picture ? [picture.px.buffer] : [] });
};
