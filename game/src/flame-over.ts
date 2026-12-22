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

  /** The copy of `spr`'s frame where it stands, without what `covers` stand before, as clear as `spr` is; redrawn only when the frame, its place or a cover changes. */
  show(spr: Phaser.GameObjects.Sprite, covers: readonly (CasterCover & { key: string })[], art: number): void {
    const x = Math.round((spr.x - spr.originX * spr.displayWidth) * art);
    const y = Math.round((spr.y - spr.originY * spr.displayHeight) * art);
    const w = Math.round(spr.displayWidth * art);
    const h = Math.round(spr.displayHeight * art);
    const fr = spr.frame;
    const shown = `${fr.name}|${x},${y},${w},${h}|${covers.map((c) => c.key).join('+')}`;
    if (shown === this.shown && this.img) {
      this.img.setVisible(true).setAlpha(spr.alpha);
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
    this.img ??= this.scene.add.image(0, 0, this.key).setOrigin(0);
    this.img.setPosition(x / art, y / art).setScale(1 / art).setDepth(this.depth).setAlpha(spr.alpha).setVisible(true);
    this.shown = shown;
  }

  hide(): void {
    this.img?.setVisible(false);
  }
}
