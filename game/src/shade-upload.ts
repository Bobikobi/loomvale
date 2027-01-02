/**
 * The upload of a unit's copy of the shadows for the still water. The canvas is drawn whole, since the blades and the covers read its pixels wherever they stand; on the
 * card only the water reads it, and only inside its own rectangles, at the centre of each effect cell (waterstill.ts). So the card needs the box round those rectangles and
 * no more: a plain `refresh()` sends the whole canvas at every step of the shadows, and this sends the box's pixels into their place in the same texture. The texture was made
 * whole with the canvas (empty), and nothing reads it outside the box.
 */
import type { PxRect } from './water-rects';

/**
 * The box round a unit's water rectangles, in the unit's own pixels with the rows counted from the top, grown by `pad` (the shader reads a cell's centre, which lies within a
 * cell of the pixel drawn) and kept inside the unit. Undefined: no rectangles are named, so the water may read the whole unit.
 */
export function shadeBox(u: PxRect, rects: readonly PxRect[] | undefined, pad: number): PxRect | undefined {
  if (!rects?.length) return undefined;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const r of rects) {
    x0 = Math.min(x0, r.x - u.x);
    y0 = Math.min(y0, r.y - u.y);
    x1 = Math.max(x1, r.x - u.x + r.w);
    y1 = Math.max(y1, r.y - u.y + r.h);
  }
  x0 = Math.max(0, Math.floor(x0) - pad);
  y0 = Math.max(0, Math.floor(y0) - pad);
  x1 = Math.min(u.w, Math.ceil(x1) + pad);
  y1 = Math.min(u.h, Math.ceil(y1) + pad);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : undefined;
}

/** The engine's own texture under a canvas, as far as an upload needs it. */
interface Card {
  readonly flipY: boolean;
  readonly pma: boolean;
  readonly format: number;
  readonly renderer?: {
    readonly gl: WebGL2RenderingContext;
    readonly glTextureUnits: { bind(texture: unknown, unit: number): void };
    readonly glWrapper: { updateTexturing(state: { texturing: { flipY: boolean; premultiplyAlpha: boolean } }): void };
  };
}

export interface ShadeCanvas {
  readonly canvas: unknown;
  readonly width: number;
  readonly height: number;
  readonly source: readonly { readonly glTexture?: unknown }[];
  refresh(): unknown;
}

/**
 * A canvas's `box` sent into its place in the canvas's texture, through the engine's own binding and unpack state, as `refresh()` does it for the whole canvas. With the
 * flip on, the browser turns the whole canvas over before it takes the part, so the part's rows are counted from the canvas's bottom on both sides (the part taken and
 * the place it goes to). No box, or a card that cannot take a part of a canvas (WebGL 1, the canvas renderer): the plain `refresh()`.
 */
export function uploadShadeBox(tex: ShadeCanvas, box: PxRect | undefined): void {
  const g = tex.source[0]?.glTexture as Card | null | undefined;
  const gl = g?.renderer?.gl;
  if (!box || !g?.renderer || !gl || gl.UNPACK_SKIP_ROWS === undefined) {
    tex.refresh();
    return;
  }
  const row = g.flipY ? tex.height - box.y - box.h : box.y;
  g.renderer.glTextureUnits.bind(g, 0);
  g.renderer.glWrapper.updateTexturing({ texturing: { flipY: g.flipY, premultiplyAlpha: g.pma } });
  gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, box.x);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, row);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, box.x, row, box.w, box.h, g.format, gl.UNSIGNED_BYTE, tex.canvas as HTMLCanvasElement);
  gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
}
