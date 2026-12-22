/**
 * The upload of the woods' cover shade. The shade is baked at half the painting's size, so read nearest it shows as hard 2 art px steps: it is read linear. The game runs
 * without antialias, so a canvas's plain `refresh()` sets its filter back to nearest at every upload, and setting it again after would upload the whole canvas twice. This
 * is the one call `refresh()` ends in, with the filter named: one upload, and the texture remembers it (the next one, and a restored context).
 */

/** gl.LINEAR */
export const GL_LINEAR = 0x2601;

interface Upload {
  readonly flipY: boolean;
  readonly wrapS: number;
  readonly wrapT: number;
  readonly format: number;
  update(source: unknown, width: number, height: number, flipY: boolean, wrapS: number, wrapT: number, minFilter: number, magFilter: number, format: number): void;
}

export interface CoverCanvas {
  readonly canvas: unknown;
  readonly width: number;
  readonly height: number;
  readonly source: readonly { readonly glTexture?: unknown }[];
  refresh(): unknown;
}

export function uploadCover(tex: CoverCanvas): void {
  const g = tex.source[0]?.glTexture as Upload | null | undefined;
  // the canvas renderer has no texture of its own to filter
  if (!g) {
    tex.refresh();
    return;
  }
  g.update(tex.canvas, tex.width, tex.height, g.flipY, g.wrapS, g.wrapT, GL_LINEAR, GL_LINEAR, g.format);
}
