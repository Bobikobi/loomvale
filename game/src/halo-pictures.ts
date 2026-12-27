/**
 * The halos' pictures as textures (ground-halo.ts), each made once and kept: a start's tool's at the land's load from its silhouette in memory (lain.ts), a dropped thing's by
 * a worker, asked as soon as the drop lies on the ground and laid when it is back. Without a worker it is made here.
 */
import type * as Phaser from 'phaser';
import { T } from './config';
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { type HaloPicture, haloOfRgba } from './halo-picture';
import type { HaloAsk, HaloMade } from './halo-worker';
import { ART_PX } from './walking';

/** screen px a world px at the painted zoom: the halo's texel is one screen px */
export const HALO_PX = (PAINTED_SCREEN_PX_PER_ART_PX * ART_PX) / T;

/** The halo a thing wears: a key of its picture and the size it is drawn at. It names no kit folder, so no light map and no cast is looked for. */
export function haloKey(image: Phaser.GameObjects.Image): { key: string; w: number; h: number } {
  const w = Math.round(image.displayWidth * HALO_PX);
  const h = Math.round(image.displayHeight * HALO_PX);
  return { key: `halo:${`${image.texture.key}#${image.frame.name}`.replace(/[:/]/g, '.')}@${w}x${h}`, w, h };
}

/** Lays a halo's picture as the texture under `key`: a canvas the page keeps in its own memory, so its upload waits for nothing. */
export function putHalo(textures: Phaser.Textures.TextureManager, key: string, { w, h, px }: HaloPicture): void {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.putImageData(new ImageData(px, w, h), 0, 0);
  textures.addCanvas(key, canvas);
}

/** the worker: undefined until the first ask, null where there is none or it failed */
let worker: Worker | null | undefined;

interface Wanted {
  frame: Phaser.Textures.Frame;
  w: number;
  h: number;
  picture?: HaloPicture;
  /** no worker can make it */
  here?: boolean;
}

export class HaloPictures {
  /** the pictures asked for and not laid yet */
  private readonly wanted = new Map<string, Wanted>();

  constructor(private readonly scene: Phaser.Scene) {}

  has(key: string): boolean {
    return this.scene.textures.exists(key);
  }

  /** Asks for a thing's halo, unless it is here or asked for; true when this call did the asking. */
  want(image: Phaser.GameObjects.Image, { key, w, h }: { key: string; w: number; h: number }): boolean {
    if (this.wanted.has(key) || this.has(key)) return false;
    const { frame } = image;
    const q: Wanted = { frame, w, h };
    this.wanted.set(key, q);
    const maker = this.workerOf();
    if (!maker) {
      q.here = true;
      return true;
    }
    createImageBitmap(frame.source.image as ImageBitmapSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight).then(
      (bitmap) => maker.postMessage({ key, bitmap, w, h } satisfies HaloAsk, [bitmap]),
      () => (q.here = true),
    );
    return true;
  }

  /** Lays one picture that is back, if any is: at most one a frame, as each is an upload. */
  step(): boolean {
    for (const [key, q] of this.wanted) {
      if (!q.picture && !q.here) continue;
      this.wanted.delete(key);
      const picture = q.picture ?? readHere(q);
      if (picture) putHalo(this.scene.textures, key, picture);
      return true;
    }
    return false;
  }

  /** The last thing that wore it is gone. */
  drop(key: string): void {
    this.wanted.delete(key);
    if (this.has(key)) this.scene.textures.remove(key);
  }

  private workerOf(): Worker | undefined {
    if (worker === undefined) {
      worker = null;
      if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return undefined;
      try {
        worker = new Worker(new URL('./halo-worker.ts', import.meta.url), { type: 'module' });
      } catch (e) {
        console.warn(`ground-halo: no worker for the halos, they are made here (${String(e)})`);
        return undefined;
      }
    }
    if (!worker) return undefined;
    worker.onmessage = ({ data }: MessageEvent<HaloMade>) => {
      const q = this.wanted.get(data.key);
      if (!q) return;
      q.picture = data.picture;
      q.here = !data.picture;
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      for (const q of this.wanted.values()) q.here = !q.picture;
    };
    return worker;
  }
}

/** The halo read off the thing's own picture on the main thread: only where no worker can. */
function readHere({ frame, w, h }: Wanted): HaloPicture | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight, 0, 0, w, h);
  return haloOfRgba(ctx.getImageData(0, 0, w, h).data, w, h);
}
