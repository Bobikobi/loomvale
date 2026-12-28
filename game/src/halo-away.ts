/**
 * The halos' errands to their worker (halo-worker.ts), one out at a time: the next goes only when a frame says so (`sendNext`), so a frame that lays a picture sends none. The worker is made
 * at the first errand and kept for the page's life.
 */
import type * as Phaser from 'phaser';
import type { AwayAsk, AwayMade } from './halo-worker';

/** What an errand reads: a frame's own cut of its sheet, or a silhouette in memory. */
export type Errand =
  | { job: 'halo'; frame: Phaser.Textures.Frame; w: number; h: number }
  | { job: 'halo'; solid: Uint8Array; w: number; h: number }
  | { job: 'mask'; frame: Phaser.Textures.Frame; over: number };

/** `made` undefined: no worker could do it. */
type Done = (made: AwayMade | undefined) => void;

const line: { errand: Errand; done: Done }[] = [];
let out: { id: number; done: Done } | undefined;
let ids = 0;
/** a cut picture went to the worker since the last frame */
let handed = false;
/** undefined until the first errand, null where there is none or it failed */
let worker: Worker | null | undefined;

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
    maker.postMessage({ id, ...errand } satisfies AwayAsk);
    return true;
  }
  const { frame, ...what } = errand;
  cutOf(frame).then(
    (bitmap) => {
      // the worker may have been lost since
      if (out?.id !== id) return bitmap.close();
      handed = true;
      maker.postMessage({ id, ...what, bitmap } as AwayAsk, [bitmap]);
    },
    () => back({ id }),
  );
  return true;
}

/** Rejects where the texture is gone or its picture cannot be cut. */
async function cutOf({ source, cutX, cutY, cutWidth, cutHeight }: Phaser.Textures.Frame): Promise<ImageBitmap> {
  return createImageBitmap(source.image as ImageBitmapSource, cutX, cutY, cutWidth, cutHeight);
}

function back(made: AwayMade): void {
  if (out?.id !== made.id) return;
  const { done } = out;
  out = undefined;
  done(made.halo || made.mask ? made : undefined);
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
  worker.onerror = () => {
    worker?.terminate();
    worker = null;
    if (out) back({ id: out.id });
  };
  return worker;
}
