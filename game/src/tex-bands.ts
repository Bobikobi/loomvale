/**
 * A texture laid into its own storage a band of rows at a time, from bitmaps made off the main thread (#1204, the torch copies). A canvas texture goes up twice in the
 * frame it is added (`addCanvas` uploads it, and a pixel-art game's filter call uploads it again): 11.6 ms for a 2048 x 384 sheet in the game, 18.12. Here the storage
 * is made empty, each band is one texSubImage2D (about a millisecond for 2048 x 128), and the texture joins the manager only once it is whole, with no second upload.
 * The calls are the renderer's own, as painted.ts's bandStorage and laidByBands make them.
 */
import type * as Phaser from 'phaser';

/** The part of the engine's texture wrapper a band reaches. */
export type BandStorage = { flipY: boolean; pma: boolean; width: number; height: number; pixels: unknown; minFilter?: number; magFilter?: number; update(...a: unknown[]): void; generateMipmap(): void; destroy(): void };

/** What the renderer offers for laying pixels into a texture's own storage. */
type BandRenderer = {
  gl?: WebGLRenderingContext;
  glTextureUnits?: { bind(t: unknown, u: number): void };
  glWrapper?: { updateTexturing(o: unknown): void };
  createTextureFromSource?(source: null, w: number, h: number, scaleMode: number, forceClamp?: boolean, flipY?: boolean): BandStorage;
};

/** One band: its rows as a bitmap made flipped (a bitmap's upload ignores the flip flag, WebGL 1.0 5.14.8) and premultiplied, and the storage's row it starts at. */
export interface Band {
  /** the band's first row in the storage, counted from the top as the storage holds the picture: flipped, so the picture's rows from the bottom */
  y: number;
  bitmap: ImageBitmap;
}

/** How many times a picture's pixels were laid on the graphics card in play, by the land, the torch copies and her sheets: whoever can wait (sheet-queue.ts) looks whether another has laid in this frame. */
export const bandsLaid = { n: 0 };

/** The renderer of `textures`, where it can lay bands (WebGL); undefined elsewhere (the canvas renderer, tests). */
export function bandRenderer(textures: Phaser.Textures.TextureManager): BandRenderer | undefined {
  const r = (textures as unknown as { game?: { renderer?: BandRenderer } }).game?.renderer;
  return r?.gl && r.glTextureUnits && r.glWrapper && r.createTextureFromSource ? r : undefined;
}

/** An empty w x h storage, made by the renderer's own call with the filter and flip a texture from an image gets in this game (NEAREST, flipped). */
export function bandStorage(r: BandRenderer, w: number, h: number): BandStorage {
  return r.createTextureFromSource!(null, w, h, 0, false, true);
}

/** Lays one band into the storage and closes its bitmap. */
export function layBand(r: BandRenderer, store: BandStorage, band: Band): void {
  const gl = r.gl!;
  r.glTextureUnits!.bind(store, 0);
  r.glWrapper!.updateTexturing({ texturing: { flipY: store.flipY, premultiplyAlpha: store.pma } });
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, band.y, gl.RGBA, gl.UNSIGNED_BYTE, band.bitmap);
  bandsLaid.n++;
  band.bitmap.close();
}

/**
 * The whole storage added to the manager under `key`, with `image` as the picture the CPU readers draw from. A new source in a pixel-art game sets its filter, and the
 * filter call uploads the storage again from its pixels (none: it would be emptied); the storage was made with that filter, so the call is skipped for the join. Its
 * pixels are then a closed bitmap, as painted.ts leaves a laid storage: a later filter call uploads nothing. Null where the manager refuses the key.
 */
export function adoptStorage(textures: Phaser.Textures.TextureManager, key: string, store: BandStorage, image: ImageBitmap | HTMLImageElement, closed: ImageBitmap): Phaser.Textures.Texture | null {
  store.generateMipmap();
  const up = store.update;
  store.update = () => undefined;
  let t: Phaser.Textures.Texture | null;
  try {
    t = textures.addGLTexture(key, store as unknown as Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper);
  } finally {
    store.update = up;
  }
  if (!t) return null;
  t.source[0]!.image = image as unknown as HTMLImageElement;
  store.pixels = closed;
  return t;
}

/** The storage's sampling set by its parameters alone, smooth or nearest; the engine's own filter call uploads the picture again. */
export function filterStorage(r: BandRenderer, store: BandStorage, smooth: boolean): void {
  const gl = r.gl!;
  const filter = smooth ? gl.LINEAR : gl.NEAREST;
  r.glTextureUnits!.bind(store, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  store.minFilter = store.magFilter = filter;
}
