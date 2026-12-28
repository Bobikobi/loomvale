/**
 * Her sheets made ready off the main thread (sheet-queue.ts): a sheet is fetched and decoded here and cut into bands, flipped and premultiplied as the texture's storage holds them
 * (tex-bands.ts). The file goes back beside them, for the picture the page's own readers draw from.
 */
import type { Band } from './tex-bands';

export interface SheetAsk {
  id: number;
  url: string;
  /** the most rows a band has */
  rows: number;
}

/** The ask with this id is not wanted any more. */
export interface SheetDrop {
  drop: number;
}

export interface SheetMade {
  id: number;
  /** none of the rest where the file could not be had or cut */
  bands?: Band[];
  file?: Blob;
  w: number;
  h: number;
}

/** The fetches under way, by the ask's id: one the page gives up on is stopped, so the page's loader does not fetch the same file beside it. */
const under = new Map<number, AbortController>();

async function make({ id, url, rows }: SheetAsk): Promise<SheetMade> {
  const none: SheetMade = { id, w: 0, h: 0 };
  const bands: Band[] = [];
  let whole: ImageBitmap | undefined;
  const stop = new AbortController();
  under.set(id, stop);
  try {
    const r = await fetch(url, { signal: stop.signal });
    if (!r.ok) return none;
    const file = await r.blob();
    whole = await createImageBitmap(file);
    const { width: w, height: h } = whole;
    for (let y = 0; y < h; y += rows) {
      const bh = Math.min(rows, h - y);
      // flipped, the band's rows land from the storage's row that holds the picture's row y + bh - 1
      bands.push({ y: h - y - bh, bitmap: await createImageBitmap(whole, 0, y, w, bh, { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' }) });
    }
    return { id, bands, file, w, h };
  } catch {
    for (const b of bands) b.bitmap.close();
    return none;
  } finally {
    under.delete(id);
    whole?.close();
  }
}

self.onmessage = (e: MessageEvent<SheetAsk | SheetDrop>): void => {
  if ('drop' in e.data) return under.get(e.data.drop)?.abort();
  void make(e.data).then((made) => self.postMessage(made, { transfer: (made.bands ?? []).map((b) => b.bitmap) }));
};
