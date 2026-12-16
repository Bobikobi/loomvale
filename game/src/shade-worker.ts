/**
 * The grass's read of a shadows' sheet, off the main thread (track #1310). The sheet lives on the graphics card, and reading it back holds whoever asks until the card has
 * drawn all it was given: 9 ms and more for a map unit, on more than one frame in ten of a walk. The main thread hands over a bitmap of the sheet (createImageBitmap does
 * not wait), this worker reads it, and only the alpha goes back, which is all the grass reads. Nothing else is done here.
 */
export interface ShadeAsk {
  unit: string;
  /** the shadows' version the bitmap was taken at */
  drawn: number;
  bitmap: ImageBitmap;
}

export interface ShadeRead {
  unit: string;
  drawn: number;
  w: number;
  /** a byte a px */
  alpha: Uint8Array;
}

let ctx: OffscreenCanvasRenderingContext2D | null = null;

self.onmessage = (e: MessageEvent<ShadeAsk>): void => {
  const { unit, drawn, bitmap } = e.data;
  const { width: w, height: h } = bitmap;
  if (!ctx || ctx.canvas.width < w || ctx.canvas.height < h) ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const px = ctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4 + 3]!;
  self.postMessage({ unit, drawn, w, alpha } satisfies ShadeRead, { transfer: [alpha.buffer] });
};
