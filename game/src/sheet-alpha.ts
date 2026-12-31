/**
 * One alpha read per texture source, shared by every pass that needs a sheet's pixels on the CPU: the shadow pass's solid masks (cast-layer.ts) and the walls' strips'
 * opaque boxes (painted.ts). A read is a readback of the source that stalls the frame it runs in (12 to 80 ms on the laptop GPU for a 128 px sheet, #1163); before, the
 * two passes each read the same sheets, so most kit sheets paid it twice. Now the second pass finds the first one's read.
 */

/**
 * A texture source of at most this many pixels is read whole, once, and every frame is cut from it. A frame read on a canvas of its own costs a flush of the source each
 * time (3 to 5 ms for a 128 px frame on a throttled core, 450 frames in a 40 s walk); the whole sheet costs about one frame's read for all its frames (public #976).
 * A larger source is read by the frame, as before.
 */
export const SHEET_PX = 2_000_000;
/** A small sheet: a read of one band or one frame of it costs what the whole does (1 to 2 ms in the first seconds of a game, issue #1019), so it is read in one piece. */
export const WHOLE_PX = 262_144;

/** A source's alpha, one byte a pixel, rows `w` wide. */
export interface SheetAlpha {
  w: number;
  h: number;
  alpha: Uint8Array;
}

const store = new WeakMap<object, SheetAlpha | null>();

/** The alpha bytes of an RGBA array of `pixels` pixels. */
export function alphaOfRgba(data: ArrayLike<number>, pixels: number): Uint8Array {
  const out = new Uint8Array(pixels);
  for (let i = 0; i < pixels; i++) out[i] = data[i * 4 + 3] ?? 0;
  return out;
}

/** Solid bits (1 where alpha >= 128, the shadow pass's rule) of an alpha array. */
export function solidOfAlpha(alpha: Uint8Array): Uint8Array {
  const out = new Uint8Array(alpha.length);
  for (let i = 0; i < alpha.length; i++) out[i] = alpha[i]! >= 128 ? 1 : 0;
  return out;
}

/** A picture's drawn pixels as a mask, 1 where its alpha is over `over`. */
export function drawnMask(data: ArrayLike<number>, over: number): Uint8Array {
  const out = new Uint8Array(data.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3]! > over ? 1 : 0;
  return out;
}

/** Whether the source is small enough to be read whole (SHEET_PX). */
export function readsWhole(source: CanvasImageSource): boolean {
  const s = source as unknown as { width: number; height: number };
  return s.width > 0 && s.height > 0 && s.width * s.height <= SHEET_PX;
}

/** Whether the source's alpha is already read (so asking for it costs nothing). */
export function alphaKnown(source: CanvasImageSource): boolean {
  return store.has(source as object);
}

/** The source's alpha, read once and kept for as long as the source lives; null when it cannot be read. Only for a source that `readsWhole`. */
export function sheetAlpha(source: CanvasImageSource): SheetAlpha | null {
  const known = store.get(source as object);
  if (known !== undefined) return known;
  let out: SheetAlpha | null = null;
  try {
    const { width: w, height: h } = source as unknown as { width: number; height: number };
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(source, 0, 0);
      out = { w, h, alpha: alphaOfRgba(ctx.getImageData(0, 0, w, h).data, w * h) };
    }
  } catch {
    out = null;
  }
  store.set(source as object, out);
  return out;
}

/** Another reader's whole read of the source, kept for everyone. A canvas is cached only when the caller publishes it as immutable. */
export function keepAlpha(source: CanvasImageSource, read: SheetAlpha, immutable = false): void {
  if ((immutable || !('getContext' in source)) && readsWhole(source) && !store.get(source as object)) store.set(source as object, read);
}

/** A frame cut out of a sheet's alpha as a mask, 1 where the alpha is over `over`; null when the frame does not lie whole in the sheet. */
export function maskOfSheet(sheet: SheetAlpha, x: number, y: number, w: number, h: number, over: number): Uint8Array | null {
  if (x < 0 || y < 0 || x + w > sheet.w || y + h > sheet.h) return null;
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * w + i] = sheet.alpha[(y + j) * sheet.w + x + i]! > over ? 1 : 0;
  return out;
}

/**
 * A frame's pixels for a reader that asks only their alpha (the colours are 0 where the frame is cut from the sheet's read). A read of one frame costs what a read of its whole
 * small sheet costs: 330 frames of the animals were read in the first seconds of a game, about 3 ms each. A large sheet nobody has read yet is read by the frame, as before.
 */
export function frameRgba(source: CanvasImageSource, f: { cutX: number; cutY: number; cutWidth: number; cutHeight: number }): Uint8ClampedArray | undefined {
  const { cutX, cutY, cutWidth: w, cutHeight: h } = f;
  const { width, height } = source as unknown as { width: number; height: number };
  const sheet = alphaKnown(source) || (readsWhole(source) && width * height <= WHOLE_PX) ? sheetAlpha(source) : null;
  if (sheet && cutX >= 0 && cutY >= 0 && cutX + w <= sheet.w && cutY + h <= sheet.h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[(y * w + x) * 4 + 3] = sheet.alpha[(cutY + y) * sheet.w + cutX + x]!;
    return out;
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return undefined;
  x.drawImage(source, cutX, cutY, w, h, 0, 0, w, h);
  return x.getImageData(0, 0, w, h).data;
}
