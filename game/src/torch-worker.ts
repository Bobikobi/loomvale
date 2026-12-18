/**
 * The torch copies off the main thread (#1204, held-torch.ts). Each copy is a sheet of hers with the hand-and-torch patch drawn into every frame, and its normal map the
 * same at half size; the night's pool then reads the map's pixels, the copy's alpha and its colours. Read on the main thread those reads held the page 10-32 ms a step
 * (7.8 s over a race's 23 sheets on the woods route at night, 18.12); here the worker fetches the six pictures itself, draws the copy and the map by the same steps
 * (torch-compose.ts), and sends back the bytes, which the main thread lays on a canvas a few rows at a time.
 */
import { type SheetColours, coloursOf } from './sheet-colours';
import { type TorchSheet, cleanCells, paint, whole } from './torch-compose';

export interface TorchAsk {
  /** the main thread's number for this job, sent back */
  id: number;
  /** the sheet's key in the bundle */
  key: string;
  s: TorchSheet;
  /** one frame's size, px */
  w: number;
  h: number;
  /** the sheet, the stand and the patch: their urls, the same the page loaded them by (the browser's cache serves them) */
  urls: readonly [string, string, string];
  /** their normal maps' urls, in the same order */
  maps: readonly [string, string, string];
}

export interface TorchMade {
  id: number;
  key: string;
  /** the copy's RGBA, `cw` x `ch`, and how many frames were drawn into it; none where its pictures could not be had whole */
  copy?: Uint8ClampedArray;
  cw: number;
  ch: number;
  count: number;
  /** the copy's alpha and colours (the pool's reads of the copy, as NormalMaps would make them) */
  alpha?: Uint8Array;
  colours?: SheetColours;
  /** the copy's normal map's RGBA, `nw` x `nh`; none where the maps could not be had whole (the copy is then lit as a flat card, as before) */
  map?: Uint8ClampedArray;
  nw: number;
  nh: number;
}

const bitmapOf = async (url: string): Promise<ImageBitmap | undefined> => {
  try {
    const r = await fetch(url);
    return r.ok ? await createImageBitmap(await r.blob()) : undefined;
  } catch {
    return undefined;
  }
};

/** Runs a generator to its end. */
function run<T>(steps: Generator<void, T>): T {
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

function context(w: number, h: number): OffscreenCanvasRenderingContext2D {
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  return ctx;
}

async function make(ask: TorchAsk): Promise<{ made: TorchMade; transfer: Transferable[] }> {
  const { id, key, s, w, h } = ask;
  const made: TorchMade = { id, key, cw: 0, ch: 0, count: 0, nw: 0, nh: 0 };
  const pictures = await Promise.all([...ask.urls, ...ask.maps].map(bitmapOf));
  const [sheet, stand, patch, a, b, c] = pictures;
  const transfer: Transferable[] = [];
  try {
    if (!sheet || !stand || !patch || ![sheet, stand, patch].every((p) => whole(p, w, h))) return { made, transfer };
    const ctx = context(sheet.width, sheet.height);
    const count = run(paint(ctx, sheet, stand, patch, s, w, h, 1));
    run(cleanCells(ctx, s, w, h, count));
    const copy = ctx.getImageData(0, 0, sheet.width, sheet.height).data;
    const n = sheet.width * sheet.height;
    const alpha = new Uint8Array(n);
    for (let i = 0; i < n; i++) alpha[i] = copy[i * 4 + 3]!;
    Object.assign(made, { copy, cw: sheet.width, ch: sheet.height, count, alpha, colours: coloursOf(copy, n) });
    transfer.push(copy.buffer, alpha.buffer);
    if (made.colours) transfer.push(made.colours.idx.buffer, made.colours.pal.buffer);
    // the map at the maps' half size, by the same guard: a map that is not whole leaves the copy lit as a flat card
    if (a && b && c && [a, b, c].every((m) => whole(m, w / 2, h / 2))) {
      const half = context(a.width, a.height);
      run(paint(half, a, b, c, s, w, h, 0.5));
      const map = half.getImageData(0, 0, a.width, a.height).data;
      Object.assign(made, { map, nw: a.width, nh: a.height });
      transfer.push(map.buffer);
    }
    return { made, transfer };
  } finally {
    for (const p of pictures) p?.close();
  }
}

self.onmessage = (e: MessageEvent<TorchAsk>): void => {
  void make(e.data).then(
    ({ made, transfer }) => self.postMessage(made, { transfer }),
    () => self.postMessage({ id: e.data.id, key: e.data.key, cw: 0, ch: 0, count: 0, nw: 0, nh: 0 } satisfies TorchMade),
  );
};
