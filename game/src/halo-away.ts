/**
 * The halos' errands to their worker (halo-worker.ts), one out at a time: the next goes only when a frame says so (`sendNext`), so a frame that lays a picture sends none. The worker is made
 * at the first errand and kept for the page's life.
 */
import type * as Phaser from 'phaser';
import type { AwayAsk, AwayMade } from './halo-worker';

interface PictureCut {
  source: ImageBitmapSource;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What an errand reads from a picture or from a silhouette in memory. */
export type Errand =
  | { job: 'halo'; frame: Phaser.Textures.Frame; w: number; h: number }
  | { job: 'halo'; solid: Uint8Array; w: number; h: number }
  | { job: 'mask'; frame: Phaser.Textures.Frame; over: number }
  | { job: 'piece'; cut: PictureCut; relief: ImageBitmapSource }
  | { job: 'sheet'; cut: PictureCut };

/** `made` undefined: no worker could do it. */
type Done = (made: AwayMade | undefined) => void;

const line: { errand: Errand; done: Done }[] = [];
let out: { id: number; done: Done } | undefined;
let ids = 0;
/** a cut picture went to the worker since the last frame */
let handed = false;
/** undefined until the first errand, null where there is none or it failed */
let worker: Worker | null | undefined;

export function canSendAway(): boolean {
  return worker !== null && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined';
}

export function sendAway(errand: Errand, done: Done): void {
  line.push({ errand, done });
}

/** True once after a cut picture went to the worker: that is between two frames, when the browser has cut it, and up to 1.3 ms the next frame has already spent. */
export function handedOver(): boolean {
  const was = handed;
  handed = false;
  return was;
}

/** Sends the next errand, unless one is out; true when it sent one. */
export function sendNext(): boolean {
  if (out || line.length === 0) return false;
  const { errand, done } = line.shift()!;
  const maker = workerOf();
  if (!maker) {
    done(undefined);
    return true;
  }
  const id = ++ids;
  out = { id, done };
  if ('solid' in errand) {
    post(maker, { id, ...errand });
  } else {
    void sendPicture(maker, id, errand);
  }
  return true;
}

async function sendPicture(maker: Worker, id: number, errand: Exclude<Errand, { solid: Uint8Array }>): Promise<void> {
  let bitmap: ImageBitmap | undefined;
  let relief: ImageBitmap | undefined;
  try {
    const cut = 'cut' in errand ? errand.cut : {
      source: errand.frame.source.image as ImageBitmapSource,
      x: errand.frame.cutX, y: errand.frame.cutY, w: errand.frame.cutWidth, h: errand.frame.cutHeight,
    };
    bitmap = await cutOf(cut);
    if (out?.id !== id) return;
    if (errand.job === 'piece') relief = await cutOf({ ...cut, source: errand.relief });
    if (out?.id !== id) return;
    handed = true;
    const ask = errand.job === 'piece' ? { id, job: errand.job, bitmap, relief: relief! } as const
      : errand.job === 'halo' ? { id, job: errand.job, bitmap, w: errand.w, h: errand.h } as const
      : errand.job === 'mask' ? { id, job: errand.job, bitmap, over: errand.over } as const
      : { id, job: errand.job, bitmap } as const;
    if (post(maker, ask, relief ? [bitmap, relief] : [bitmap])) bitmap = relief = undefined;
  } catch {
    back({ id });
  } finally {
    bitmap?.close();
    relief?.close();
  }
}

async function cutOf({ source, x, y, w, h }: PictureCut): Promise<ImageBitmap> {
  return createImageBitmap(source, x, y, w, h);
}

function post(maker: Worker, ask: AwayAsk, transfer: Transferable[] = []): boolean {
  try {
    maker.postMessage(ask, transfer);
    return true;
  } catch {
    back({ id: ask.id });
    return false;
  }
}

function back(made: AwayMade): void {
  if (out?.id !== made.id) return;
  const { done } = out;
  out = undefined;
  done(made.halo || made.mask || made.piece || made.sheet ? made : undefined);
}

function workerOf(): Worker | null {
  if (worker !== undefined) return worker;
  worker = null;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  try {
    worker = new Worker(new URL('./halo-worker.ts', import.meta.url), { type: 'module' });
  } catch (e) {
    console.warn(`halo-away: no worker for the halos, they are made here (${String(e)})`);
    return null;
  }
  worker.onmessage = ({ data }: MessageEvent<AwayMade>) => back(data);
  worker.onerror = worker.onmessageerror = () => {
    worker?.terminate();
    worker = null;
    if (out) back({ id: out.id });
  };
  return worker;
}
