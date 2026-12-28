import { alphaOfRgba, type SheetAlpha } from './sheet-alpha';

let ctx: OffscreenCanvasRenderingContext2D | null = null;

self.onmessage = ({ data: bitmap }: MessageEvent<ImageBitmap>): void => {
  try {
    const { width: w, height: h } = bitmap;
    if (!ctx || ctx.canvas.width < w || ctx.canvas.height < h) {
      ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    }
    if (!ctx) throw new Error('no 2d context');
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0);
    const alpha = alphaOfRgba(ctx.getImageData(0, 0, w, h).data, w * h);
    self.postMessage({ w, h, alpha } satisfies SheetAlpha, { transfer: [alpha.buffer as ArrayBuffer] });
  } catch {
    self.postMessage(null);
  } finally {
    bitmap.close();
  }
};
