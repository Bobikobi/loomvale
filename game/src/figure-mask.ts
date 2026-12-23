/**
 * The figure's drawn body less what stands in front of her (a trunk, a fence, a wall), for the grade's pass: it keeps her own skin's colour where she is drawn, and a warm trunk over her leg is not her
 * (grade-shader.ts FIGURE_KEEP). A mask in her own frame's pixels, so the camera never touches it: one byte a pixel in one small texture that is made once and written in place, and only when her frame, her
 * place in whole art pixels or a cover changed. While nothing covers her there is no mask, and the pass reads her sheet.
 */
import type Phaser from 'phaser';

import type { FigurePart } from './grade-shader';
import type { CasterCover } from './pool-casters';

/** The texture's side: the kit's figures stand in frames of 128 px at most (a larger frame takes no mask). A multiple of four, so its rows upload as they lie. */
export const MASK_SIDE = 128;

export type FigureCover = CasterCover & { key: string };

/** The part of the sheet the figure shows: her frame, or its crop while a fall or a footing cuts her. */
export function figurePart(spr: Phaser.GameObjects.Sprite): FigurePart {
  const crop = (spr as unknown as { _crop?: FigurePart })._crop;
  return spr.isCropped && crop ? crop : (spr.frame as unknown as FigurePart);
}

/**
 * Lays the mask into `out` (rows of `stride`): the figure's alpha, 0 where a cover's pixel under the texel's centre is opaque (128 and up). `alpha` is her frame's, `aw` wide, read from (`ax`, `ay`)
 * for `w` x `h` texels; texel (i, j) stands at world (x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy), `dx` negative when she is flipped. Returns how many of her opaque texels the covers took.
 */
export function layFigureMask(out: Uint8Array, stride: number, alpha: ArrayLike<number>, aw: number, ax: number, ay: number, w: number, h: number, x0: number, y0: number, dx: number, dy: number, covers: readonly CasterCover[]): number {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * stride + i] = alpha[(ay + j) * aw + ax + i]!;
  let taken = 0;
  for (const c of covers) {
    const v = c.view;
    const step = c.step ?? 1;
    const j0 = Math.max(0, Math.floor((v.by - y0) / dy));
    const j1 = Math.min(h, Math.ceil((v.by + v.bh - y0) / dy));
    const ia = (v.bx - x0) / dx;
    const ib = (v.bx + v.bw - x0) / dx;
    const i0 = Math.max(0, Math.floor(Math.min(ia, ib)));
    const i1 = Math.min(w, Math.ceil(Math.max(ia, ib)));
    for (let j = j0; j < j1; j++) {
      const fv = (y0 + (j + 0.5) * dy - v.by) / v.bh;
      if (fv < 0 || fv >= 1) continue;
      const py = Math.floor(v.cutY + fv * v.cutH);
      if (py < 0 || py >= c.ah) continue;
      for (let i = i0; i < i1; i++) {
        const k = j * stride + i;
        if (!out[k]) continue;
        let fu = (x0 + (i + 0.5) * dx - v.bx) / v.bw;
        if (fu < 0 || fu >= 1) continue;
        if (v.flipX) fu = 1 - fu;
        const px = Math.floor(v.cutX + fu * v.cutW);
        if (px < 0 || px >= c.aw || c.alpha[(py * c.aw + px) * step + step - 1]! < 128) continue;
        out[k] = 0;
        taken++;
      }
    }
  }
  return taken;
}

type Wrapper = Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper;
type Renderer = Phaser.Renderer.WebGL.WebGLRenderer;

export class FigureMask {
  /** the pass reads the mask: a cover takes some of her now */
  shown = false;
  texture: Wrapper | undefined;
  /** what it did, for a measure */
  readonly counts = { laid: 0, uploads: 0 };
  private readonly px = new Uint8Array(MASK_SIDE * MASK_SIDE);
  /** what the mask was laid from: her frame, her place and part, and each cover's name */
  private frame: unknown;
  private readonly at = [NaN, NaN, NaN, NaN, NaN, NaN, NaN];
  private readonly names: string[] = [];
  private taken = 0;
  /** the GL texture the pixels went into (a lost context gives the wrapper a new, empty one) */
  private held: unknown;

  constructor(private readonly renderer: Renderer, private readonly art: number) {}

  hide(): void {
    this.shown = false;
  }

  /** The mask for this frame: her sprite, her frame's own alpha, and what stands in front of her. */
  update(spr: Phaser.GameObjects.Sprite, alpha: { alpha: ArrayLike<number>; w: number; h: number }, covers: readonly FigureCover[]): void {
    const part = figurePart(spr);
    const w = part.width;
    const h = part.height;
    this.shown = false;
    if (covers.length === 0 || w > MASK_SIDE || h > MASK_SIDE || w <= 0 || h <= 0) return;
    if (this.changed(spr, part, covers)) {
      const f = spr.frame as unknown as FigurePart;
      const dx = spr.flipX ? -spr.scaleX : spr.scaleX;
      // the same sums as figureRect's, in the world
      const left = part.x - spr.displayOriginX + (spr.flipX ? 2 * spr.displayOriginX - spr.frame.realWidth : 0);
      const top = spr.y + spr.scaleY * (part.y - spr.displayOriginY);
      this.taken = layFigureMask(this.px, MASK_SIDE, alpha.alpha, alpha.w, part.x - f.x, part.y - f.y, w, h, spr.x + dx * left, top, dx, spr.scaleY, covers);
      this.counts.laid++;
      this.held = undefined;
    }
    if (this.taken === 0) return;
    this.shown = (this.held !== undefined && this.held === this.texture?.webGLTexture) || this.upload(h);
  }

  /** Whether anything the mask is laid from changed since the last time; keeps the new values. */
  private changed(spr: Phaser.GameObjects.Sprite, part: FigurePart, covers: readonly FigureCover[]): boolean {
    const n = this.names;
    let is = this.frame !== spr.frame || n.length !== covers.length;
    this.frame = spr.frame;
    is = this.put(0, Math.round(spr.x * this.art)) || is;
    is = this.put(1, Math.round(spr.y * this.art)) || is;
    is = this.put(2, spr.flipX ? 1 : 0) || is;
    is = this.put(3, part.x) || is;
    is = this.put(4, part.y) || is;
    is = this.put(5, part.width) || is;
    is = this.put(6, part.height) || is;
    n.length = covers.length;
    for (let i = 0; i < n.length; i++) {
      const { key: name } = covers[i]!;
      if (n[i] !== name) is = true;
      n[i] = name;
    }
    return is;
  }

  private put(i: number, v: number): boolean {
    if (this.at[i] === v) return false;
    this.at[i] = v;
    return true;
  }

  /** The rows in use straight into the texture's own storage, no canvas (painted-front.ts uploadDirect). */
  private upload(rows: number): boolean {
    const r = this.renderer as unknown as { gl: WebGLRenderingContext; glTextureUnits: { bind(t: unknown, u: number): void }; glWrapper: { updateTexturing(o: unknown): void } };
    const gl = r.gl;
    if (gl.isContextLost()) return false;
    this.texture ??= this.renderer.createTexture2D(0, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.ALPHA, null as unknown as object, MASK_SIDE, MASK_SIDE, false, true, false);
    r.glTextureUnits.bind(this.texture, 0);
    r.glWrapper.updateTexturing({ texturing: { flipY: false, premultiplyAlpha: false } });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MASK_SIDE, rows, gl.ALPHA, gl.UNSIGNED_BYTE, this.px);
    this.held = this.texture.webGLTexture;
    this.counts.uploads++;
    return true;
  }

  destroy(): void {
    if (this.texture) this.renderer.deleteTexture(this.texture);
    this.texture = undefined;
    this.shown = false;
  }
}
