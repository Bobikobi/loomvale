import Phaser from 'phaser';
import { type CasterCover, type CasterRaster, coverCaster } from './pool-casters';

/**
 * A painted night's camp-fire flame: drawn over the night's pool at its drawn colours, cut where a thing stands before it. The pool is not asked to draw it, so the loop's
 * frames do not draw the whole pool again (track #1307: as a caster it did on almost every frame, and the night frame at the hearth went from 17 ms to 47).
 */

/** A frame's pixels (`w` x `h`, on the art grid at `x`,`y`) with every pixel a cover stands before made clear. */
export function cutFrame(rgba: Uint8ClampedArray, w: number, h: number, covers: readonly CasterCover[], x: number, y: number, art: number): Uint8ClampedArray<ArrayBuffer> {
  const r = { x, y, w, h, mask: new Uint8Array(w * h).fill(1) };
  coverCaster(r as CasterRaster, covers, art, 0, 0);
  const out = new Uint8ClampedArray(rgba);
  for (let k = 0; k < w * h; k++) if (!r.mask[k]) out[k * 4 + 3] = 0;
  return out;
}

export class FlameOver {
  private img: Phaser.GameObjects.Image | undefined;
  private tex: Phaser.Textures.CanvasTexture | undefined;
  private shown = '';
  /** the loop's frames as read from its sheet, one each */
  private readonly frames = new Map<string, Uint8ClampedArray>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly key: string,
    private readonly depth: number,
  ) {}

  /**
   * The copy of `spr`'s frame where it stands, without what `covers` stand before; redrawn only when the frame, its place or a cover changes.
   * `spr` may be answered (scaled `sx` x `sy` against its own frame, and turned about its origin: a fire's flare, lean and breath): the cut is keyed to the
   * unanswered frame, so a changed size or lean cuts and uploads nothing, and the copy is drawn with the same scale and turn on the image.
   */
  show(spr: Phaser.GameObjects.Sprite, covers: readonly (CasterCover & { key: string })[], art: number, sx = 1, sy = 1): void {
    const dw = spr.displayWidth / sx;
    const dh = spr.displayHeight / sy;
    const x = Math.round((spr.x - spr.originX * dw) * art);
    const y = Math.round((spr.y - spr.originY * dh) * art);
    const w = Math.round(dw * art);
    const h = Math.round(dh * art);
    const fr = spr.frame;
    const shown = `${fr.name}|${x},${y},${w},${h}|${covers.map((c) => c.key).join('+')}`;
    if (shown === this.shown && this.img) {
      this.place(spr, x, y, w, h, art, sx, sy);
      return;
    }
    if (!this.tex || this.tex.width !== w || this.tex.height !== h) {
      if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
      this.tex = this.scene.textures.createCanvas(this.key, w, h) ?? undefined;
      if (!this.tex) return;
      this.tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.img?.setTexture(this.key);
    }
    const ctx = this.tex.getContext();
    const frame = `${fr.name}|${w}x${h}`;
    let rgba = this.frames.get(frame);
    if (!rgba) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(fr.source.image as CanvasImageSource, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, 0, 0, w, h);
      rgba = ctx.getImageData(0, 0, w, h).data;
      this.frames.set(frame, rgba);
    }
    ctx.putImageData(new ImageData(cutFrame(rgba, w, h, covers, x, y, art), w, h), 0, 0);
    this.tex.refresh();
    this.img ??= this.scene.add.image(0, 0, this.key);
    this.place(spr, x, y, w, h, art, sx, sy);
    this.shown = shown;
  }

  /** The image on the art grid at the unanswered frame's place, then the answer on it: its origin is the sprite's, so the scale and the turn are about the same foot. */
  private place(spr: Phaser.GameObjects.Sprite, x: number, y: number, w: number, h: number, art: number, sx: number, sy: number): void {
    this.img!.setOrigin(spr.originX, spr.originY)
      .setPosition((x + spr.originX * w) / art, (y + spr.originY * h) / art)
      .setScale(sx / art, sy / art)
      .setRotation(spr.rotation)
      .setDepth(this.depth)
      .setVisible(true);
  }

  hide(): void {
    this.img?.setVisible(false);
  }
}
