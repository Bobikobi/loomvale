/**
 * What the halos need read off a picture (halo-away.ts asks), off the main thread: reading a sprite's picture back waits for the graphics card, 8 to 40 ms whatever its size, and here
 * the wait holds no frame. It also reads frame masks, painted piece maps and flame sheets.
 */
import { type HaloPicture, haloOfSolid, solidOf } from './halo-picture';
import { piecePixels, type PiecePixels } from './piece-pixels';
import { drawnMask } from './sheet-alpha';

export type AwayAsk =
  /** `w` x `h`: the size the thing is drawn at, screen px */
  | { id: number; job: 'halo'; bitmap: ImageBitmap; w: number; h: number }
  | { id: number; job: 'halo'; solid: Uint8Array; w: number; h: number }
  | { id: number; job: 'mask'; bitmap: ImageBitmap; over: number }
  | { id: number; job: 'piece'; bitmap: ImageBitmap; relief: ImageBitmap }
  | { id: number; job: 'sheet'; bitmap: ImageBitmap };

/** Only the id where the picture could not be read. */
export interface AwayMade {
  id: number;
  halo?: HaloPicture;
  mask?: Uint8Array;
  piece?: PiecePixels;
  sheet?: ReturnType<typeof pixelsOf>;
}

/** The pixels of a bitmap at its own size. */
function pixelsOf(bitmap: ImageBitmap): { px: Uint8ClampedArray; cw: number; ch: number } {
  const { width: cw, height: ch } = bitmap;
  const ctx = new OffscreenCanvas(cw, ch).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  return { px: ctx.getImageData(0, 0, cw, ch).data, cw, ch };
}

export function makeAway(ask: AwayAsk): AwayMade {
  const { id } = ask;
  try {
    if ('solid' in ask) return { id, halo: haloOfSolid(ask.solid, ask.w, ask.h) };
    const picture = pixelsOf(ask.bitmap);
    if (ask.job === 'sheet') return { id, sheet: picture };
    if (ask.job === 'piece') {
      const piece = piecePixels(picture.px, pixelsOf(ask.relief).px);
      // Transfer the palette without detaching the shared lookup table coloursNear may have returned.
      if (piece.colours) piece.colours.pal = piece.colours.pal.slice();
      return { id, piece };
    }
    const { px, cw, ch } = picture;
    return ask.job === 'mask' ? { id, mask: drawnMask(px, ask.over) } : { id, halo: haloOfSolid(solidOf(px, cw, ch, ask.w, ask.h), ask.w, ask.h) };
  } catch {
    return { id };
  } finally {
    if ('bitmap' in ask) ask.bitmap.close();
    if (ask.job === 'piece') ask.relief.close();
  }
}

self.onmessage = ({ data }: MessageEvent<AwayAsk>): void => {
  const made = makeAway(data);
  const transfer: Transferable[] = [];
  if (made.halo) transfer.push(made.halo.px.buffer);
  if (made.mask) transfer.push(made.mask.buffer as ArrayBuffer);
  if (made.sheet) transfer.push(made.sheet.px.buffer as ArrayBuffer);
  if (made.piece) {
    const { colour, normal, alpha, colours } = made.piece;
    transfer.push(colour.buffer as ArrayBuffer, normal.buffer as ArrayBuffer, alpha.buffer as ArrayBuffer);
    if (colours) transfer.push(colours.idx.buffer as ArrayBuffer, colours.pal.buffer as ArrayBuffer);
  }
  self.postMessage(made, { transfer });
};
