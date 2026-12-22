/**
 * The grass's read of a shadows' sheet, off the main thread (track #1310). The sheet lives on the graphics card, and reading it back holds whoever asks until the card has
 * drawn all it was given: 9 ms and more for a map unit, on more than one frame in ten of a walk. The main thread hands over a bitmap of the sheet (createImageBitmap does
 * not wait), this worker reads it, and only the alpha goes back, which is all the grass reads.
 *
 * It also bakes the cover's shade (painted-cover.ts `CoverBaker`): the masks once per land, then one sun at a time, and the picture goes back as an ImageBitmap. The bake was a 3-6 ms slice of the main thread's
 * frame, one in about every 30 frames; here it is the same function on the same bytes (the main thread's own sliced bake stays as the fallback when there is no worker).
 */
import { CoverBaker, type CoverMasks } from './painted-cover';
import { bakeGrassGround, type GrassGroundAsk, type GrassGroundBaked } from './grass-ground-bake';

export interface CoverMasksAsk extends CoverMasks {
  t: 'cover-masks';
}

export interface CoverBakeAsk {
  t: 'cover-bake';
  /** the main thread's number for this job, sent back */
  id: number;
  sx: number;
  sy: number;
}

export interface CoverBaked {
  t: 'cover';
  id: number;
  /** none when the worker held no masks for the ask: the job is over all the same */
  bitmap?: ImageBitmap;
}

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
const baker = new CoverBaker();
let coverCanvas: OffscreenCanvas | null = null;

function bakeCover(ask: CoverBakeAsk): void {
  const px = baker.bake(ask.sx, ask.sy);
  if (!px || !coverCanvas) {
    self.postMessage({ t: 'cover', id: ask.id } satisfies CoverBaked);
    return;
  }
  const c = coverCanvas.getContext('2d');
  if (!c) throw new Error('no 2d context');
  c.putImageData(new ImageData(px as unknown as Uint8ClampedArray<ArrayBuffer>, coverCanvas.width, coverCanvas.height), 0, 0);
  const bitmap = coverCanvas.transferToImageBitmap();
  self.postMessage({ t: 'cover', id: ask.id, bitmap } satisfies CoverBaked, { transfer: [bitmap] });
}

self.onmessage = (e: MessageEvent<ShadeAsk | CoverMasksAsk | CoverBakeAsk | GrassGroundAsk>): void => {
  if ('t' in e.data) {
    if (e.data.t === 'grass-ground') {
      const { unit } = e.data;
      void bakeGrassGround(e.data).then(
        (out) => self.postMessage(out, { transfer: out.bitmap ? [out.bitmap] : [] }),
        (err: unknown) => {
          console.warn(`painted: the grass's ground shade of ${unit} was not baked (${String(err)})`);
          self.postMessage({ t: 'grass-ground', unit, ms: 0 } satisfies GrassGroundBaked);
        },
      );
      return;
    }
    if (e.data.t === 'cover-masks') {
      baker.set(e.data);
      coverCanvas = new OffscreenCanvas(e.data.w, e.data.h);
    } else bakeCover(e.data);
    return;
  }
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
