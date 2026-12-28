/**
 * The mist's heights, made off the main thread (public #1307). It reads the pieces' alpha from the land's own files (71 KB for the valley's four units), so the trees have their heights as soon as
 * the land opens, however slow its frames are, and makes a tile of heights when the page asks for one: ten to twenty passes over 128 x 128 px, 1 to 3 ms, a hundred of them for a unit.
 * The page hands over only what is not in those files (the kit's trees, the wood's own), and falls back to slices of its own when there is no worker (mist-map.ts).
 */
import { inflateBlob } from './baked';
import { HeightMaker, type MapAsk, type PictureAsk, type UnitFile, alphaCut } from './mist-map';

const maker = new HeightMaker();

async function read(u: number, file: UnitFile): Promise<void> {
  let ok = false;
  try {
    // behind the land's pictures: those are what the first frame waits for
    const got = await fetch(file.url, { priority: 'low' });
    ok = got.ok && maker.unit(file, await inflateBlob(await got.blob()));
  } catch {
    // the page hands these pieces over itself
  }
  self.postMessage({ u, ok });
}

function picture({ key, bitmap, w, h, flip }: PictureAsk): void {
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no 2d context');
  const cut = alphaCut(ctx, w, h, flip, () => ctx.drawImage(bitmap, 0, 0, w, h));
  bitmap.close();
  self.postMessage({ key, cut }, { transfer: [cut.a.buffer] });
}

self.onmessage = ({ data }: MessageEvent<MapAsk | PictureAsk>): void => {
  if (data.t === 'unit') void read(data.u, data.file);
  else if (data.t === 'piece') maker.piece(data.id, data.piece);
  else if (data.t === 'picture') picture(data);
  else {
    const made = maker.tile(data.k, data.x, data.y, data.wide);
    self.postMessage(made, { transfer: made.px ? [made.px.buffer] : [] });
  }
};
