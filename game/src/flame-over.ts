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

/** Where a frame is split into its flame and its logs (effects.ts CAMPFIRE_SPLIT): the flame part is drawn down to `row` + `seam` and turned about `row`; the logs from `row`, about `foot`, unanswered. All in the frame's own rows. */
export interface FlameSplit {
  row: number;
  seam: number;
  foot: number;
}

export class FlameOver {
  private img: Phaser.GameObjects.Image | undefined;
  /** the logs' own image of the same canvas, when the frame is split: the answer (a flare, a lean) never reaches it */
  private logs: Phaser.GameObjects.Image | undefined;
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
  show(spr: Phaser.GameObjects.Sprite, covers: readonly (CasterCover & { key: string })[], art: number, sx = 1, sy = 1, split?: FlameSplit): void {
    const dw = spr.displayWidth / sx;
    const dh = spr.displayHeight / sy;
    const x = Math.round((spr.x - spr.originX * dw) * art);
    const y = Math.round((spr.y - spr.originY * dh) * art);
    const w = Math.round(dw * art);
    const h = Math.round(dh * art);
    const fr = spr.frame;
    const shown = `${fr.name}|${x},${y},${w},${h}|${covers.map((c) => c.key).join('+')}`;
    if (shown === this.shown && this.img) {
      this.place(spr, x, y, w, h, art, sx, sy, split);
      return;
    }
    if (!this.tex || this.tex.width !== w || this.tex.height !== h) {
      if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
      this.tex = this.scene.textures.createCanvas(this.key, w, h) ?? undefined;
      if (!this.tex) return;
      this.tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.img?.setTexture(this.key);
      this.logs?.setTexture(this.key);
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
    this.place(spr, x, y, w, h, art, sx, sy, split);
    this.shown = shown;
  }

  /** The image on the art grid at the unanswered frame's place, then the answer on it: its origin is the sprite's, so the scale and the turn are about the same foot. */
  private place(spr: Phaser.GameObjects.Sprite, x: number, y: number, w: number, h: number, art: number, sx: number, sy: number, split?: FlameSplit): void {
    const img = this.img!;
    img.setOrigin(spr.originX, spr.originY)
      .setPosition((x + spr.originX * w) / art, (y + spr.originY * h) / art)
      .setScale(sx / art, sy / art)
      .setRotation(spr.rotation)
      .setDepth(this.depth)
      .setVisible(true);
    if (!split) {
      img.setCrop();
      this.logs?.setVisible(false);
      return;
    }
    // the same canvas twice: the flame part down to the cut line (turned and scaled about it, as the sprite's origin is), the logs from it, at the frame's own size and level
    const fh = spr.frame.cutHeight;
    const cut = Math.round((split.row * h) / fh);
    const seam = Math.max(1, Math.round((split.seam * h) / fh));
    img.setCrop(0, 0, w, Math.min(h, cut + seam));
    const logs = (this.logs ??= this.scene.add.image(0, 0, this.key));
    logs.setTexture(this.key);
    logs.setOrigin(spr.originX, split.foot / fh)
      .setPosition((x + spr.originX * w) / art, (y + (split.foot / fh) * h) / art)
      .setScale(1 / art, 1 / art)
      .setRotation(0)
      .setCrop(0, cut, w, h - cut)
      .setDepth(this.depth + 0.01)
      .setVisible(true);
  }

  hide(): void {
    this.img?.setVisible(false);
    this.logs?.setVisible(false);
  }
}
