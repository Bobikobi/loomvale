/** Pictures for a real-grass ground layer, before the stream can upload it. */
export interface GrassGroundInput {
  base: Blob | HTMLImageElement;
  patch?: Blob;
  mask?: Blob;
  w: number;
  h: number;
  normal: boolean;
  readMask: boolean;
  bands: boolean;
  seatUnit?: string;
}

export type GrassGroundPair = [ImageBitmap, ImageBitmap] & {
  mask?: Pick<ImageData, 'width' | 'data'>;
  cuts?: ImageBitmap[];
};
export type GrassStage = <T>(work: () => T | Promise<T>) => Promise<T>;
export type GrassGroundRequest = { request: number; groundPicture: GrassGroundInput };
export type GrassGroundReply =
  | { request: number; started: number }
  | { request: number; picture: GrassGroundPair | null };

/** The queue can wait freely. Only a picture already being made has a deadline. */
export function awaitGrassGround(request: number, maxMs: number, done: (picture: GrassGroundPair | null) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline = Infinity;
  const finish = (picture: GrassGroundPair | null): void => {
    clearTimeout(timer);
    done(picture);
  };
  return {
    request, stop: () => finish(null),
    receive: (reply: GrassGroundReply): void => {
      const now = performance.timeOrigin + performance.now();
      if ('started' in reply) {
        deadline = reply.started + maxMs;
        timer = setTimeout(() => finish(null), Math.max(0, deadline - now));
      } else if (now >= deadline) {
        if (reply.picture) discardGrassGround(reply.picture);
        finish(null);
      } else {
        finish(reply.picture);
      }
    },
  };
}

export const GRASS_BAND_ROWS = 256;
export const grassBandHeight = (h: number): number => Math.ceil(h / Math.ceil(h / GRASS_BAND_ROWS));

export async function prepareGrassGround(input: GrassGroundInput, offscreen: boolean, stage: GrassStage = async (work) => work(),
  seat?: (source: ImageBitmapSource) => Promise<ImageBitmapSource>): Promise<GrassGroundPair> {
  const { base, patch, mask, w, h, normal, readMask, bands } = input;
  const context = (bitmap: ImageBitmap) => {
    const { width, height } = bitmap;
    const canvas = offscreen ? new OffscreenCanvas(width, height) : document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new Error('no 2d context');
    return ctx;
  };
  let source: ImageBitmapSource = base;
  if (patch) {
    const cover = await createImageBitmap(patch);
    try {
      const bare = await createImageBitmap(base);
      try {
        source = await stage(() => {
          const ctx = context(bare);
          ctx.drawImage(cover, 0, 0);
          if (normal) {
            ctx.globalCompositeOperation = 'source-in';
            ctx.fillStyle = 'rgb(128, 128, 255)';
            ctx.fillRect(0, 0, bare.width, bare.height);
          }
          ctx.globalCompositeOperation = 'destination-over';
          ctx.drawImage(bare, 0, 0);
          return ctx.canvas;
        });
      } finally { bare.close(); }
    } finally { cover.close(); }
  }
  if (seat) source = await seat(source);
  const made: ImageBitmap[] = [];
  try {
    const flipped = await stage(() => createImageBitmap(source, 0, 0, w, h, { imageOrientation: 'flipY' }));
    made.push(flipped);
    const plain = await stage(() => createImageBitmap(source, 0, 0, w, h));
    made.push(plain);
    const pair: GrassGroundPair = [flipped, plain];
    if (readMask && mask) {
      const bitmap = await createImageBitmap(mask);
      try {
        pair.mask = await stage(() => {
          const ctx = context(bitmap);
          ctx.drawImage(bitmap, 0, 0);
          return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        }).then(({ width, data }) => ({ width, data }));
      } finally { bitmap.close(); }
    }
    if (bands && h > GRASS_BAND_ROWS) {
      pair.cuts = [];
      const bh = grassBandHeight(h);
      for (let y = 0; y < h; y += bh) {
        const cut = await stage(() => createImageBitmap(flipped, 0, y, w, Math.min(bh, h - y)));
        made.push(cut);
        pair.cuts.push(cut);
      }
    }
    return pair;
  } catch (error) {
    for (const bitmap of made) bitmap.close();
    throw error;
  }
}

export const discardGrassGround = (pair: GrassGroundPair): void => {
  for (const bitmap of [...pair, ...(pair.cuts ?? [])]) bitmap.close();
};
