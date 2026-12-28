/**
 * The halos' pictures as textures (ground-halo.ts), each made once by a worker and kept: asked for as soon as a thing lies on the ground, near or not, and laid when it is back. Where no
 * worker can, it is made here.
 */
import type * as Phaser from 'phaser';
import { T } from './config';
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { handedOver, sendAway, sendNext } from './halo-away';
import { type HaloPicture, haloOfSolid, solidOf } from './halo-picture';
import { bandsLaid } from './tex-bands';
import { ART_PX } from './walking';

/** screen px a world px at the painted zoom: the halo's texel is one screen px */
export const HALO_PX = (PAINTED_SCREEN_PX_PER_ART_PX * ART_PX) / T;

/** The halo a thing wears: a key of its picture and the size it is drawn at. It names no kit folder, so no light map and no cast is looked for. */
export function haloKey(image: Phaser.GameObjects.Image): { key: string; w: number; h: number } {
  const w = Math.round(image.displayWidth * HALO_PX);
  const h = Math.round(image.displayHeight * HALO_PX);
  return { key: `halo:${`${image.texture.key}#${image.frame.name}`.replace(/[:/]/g, '.')}@${w}x${h}`, w, h };
}

/** Silhouettes that lie in memory, by the key of their picture (lain.ts bakes a start's tools): a halo as large as one is made from it, with no picture read. */
const silhouettes = new Map<string, { solid: Uint8Array; w: number; h: number }>();

export function keepSilhouette(key: string, solid: Uint8Array, w: number, h: number): void {
  silhouettes.set(key, { solid, w, h });
}

interface Wanted {
  frame: Phaser.Textures.Frame;
  solid?: Uint8Array;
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

  /** Asks for a thing's halo, unless it is here or asked for. */
  want(thing: Phaser.GameObjects.Image, { key, w, h }: { key: string; w: number; h: number }): void {
    if (this.wanted.has(key) || this.has(key)) return;
    const held = silhouettes.get(thing.texture.key);
    const solid = held && held.w === w && held.h === h ? held.solid : undefined;
    const q: Wanted = { frame: thing.frame, solid, w, h };
    this.wanted.set(key, q);
    sendAway(solid ? { job: 'halo', solid, w, h } : { job: 'halo', frame: thing.frame, w, h }, (made) => {
      q.picture = made?.halo;
      q.here = !q.picture;
    });
  }

  /** One frame's piece of the work: lays a picture that is back, or sends the next one out. True when it did either, or when a picture was handed over just before this frame. */
  step(): boolean {
    if (handedOver()) return true;
    for (const [key, q] of this.wanted) {
      if (!q.picture && !q.here) continue;
      this.wanted.delete(key);
      const picture = q.picture ?? makeHere(q);
      if (picture) this.lay(key, picture);
      return true;
    }
    return sendNext();
  }

  /** The last thing that wore it is gone. */
  drop(key: string): void {
    this.wanted.delete(key);
    if (this.has(key)) this.scene.textures.remove(key);
  }

  /** A canvas the page keeps in its own memory, so its upload waits for nothing. */
  private lay(key: string, { w, h, px }: HaloPicture): void {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.putImageData(new ImageData(px, w, h), 0, 0);
    this.scene.textures.addCanvas(key, canvas);
    // her sheets leave this frame to it (sheet-queue.ts)
    bandsLaid.n++;
  }
}

/** The halo made on the main thread: only where no worker can. */
function makeHere({ frame, solid, w, h }: Wanted): HaloPicture | undefined {
  if (solid) return haloOfSolid(solid, w, h);
  const { cutX, cutY, cutWidth: cw, cutHeight: ch } = frame;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // a taken thing's texture may be gone
  if (!ctx || !frame.source?.image) return undefined;
  ctx.drawImage(frame.source.image as CanvasImageSource, cutX, cutY, cw, ch, 0, 0, cw, ch);
  return haloOfSolid(solidOf(ctx.getImageData(0, 0, cw, ch).data, cw, ch, w, h), w, h);
}
