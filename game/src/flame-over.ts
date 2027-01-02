import Phaser from 'phaser';
import { type FlameBands, bandRows } from './flame-bend';
import { FLAME_COVER_PIXELS, FlameCard } from './flame-card';
import { flameFrame, flameSheet } from './flame-sheets';
import { type CasterCover, type CasterRaster, coverCaster } from './pool-casters';

/**
 * A painted night's camp-fire flame: drawn over the night's pool at its drawn colours, cut where a thing stands before it. The pool is not asked to draw it, so the loop's
 * frames do not draw the whole pool again (track #1307: as a caster it did on almost every frame, and the night frame at the hearth went from 17 ms to 47).
 */

/** What stands before the logs alone, from a row of the frame down: a painted fire ring's stones, whose back ones the flame stands before. */
export interface LogCovers {
  row: number;
  covers: readonly (CasterCover & { key: string })[];
}

const liveMask = new Uint8Array(FLAME_COVER_PIXELS);

function cutMask(mask: Uint8Array, w: number, h: number, covers: readonly CasterCover[], x: number, y: number, art: number, low?: { row: number; covers: readonly CasterCover[] }): void {
  const r = { x, y, w, h, mask: mask.fill(1) };
  coverCaster(r as CasterRaster, covers, art, 0, 0);
  // the rows from the logs down, on the same mask
  if (low) coverCaster({ x, y: y + low.row, w, h: h - low.row, mask: r.mask.subarray(low.row * w) } as CasterRaster, low.covers, art, 0, 0);
}

/** A frame's pixels (`w` x `h`, on the art grid at `x`,`y`) with every pixel a cover stands before made clear; `low` holds the covers of the rows from `low.row` down. */
export function cutFrame(rgba: Uint8ClampedArray, w: number, h: number, covers: readonly CasterCover[], x: number, y: number, art: number, low?: { row: number; covers: readonly CasterCover[] }): Uint8ClampedArray<ArrayBuffer> {
  const mask = new Uint8Array(w * h);
  cutMask(mask, w, h, covers, x, y, art, low);
  const out = new Uint8ClampedArray(rgba);
  for (let k = 0; k < w * h; k++) if (!mask[k]) out[k * 4 + 3] = 0;
  return out;
}

/** Where a frame is split into its flame and its logs (effects.ts CAMPFIRE_SPLIT): the flame part is drawn down to `row` + `seam` and turned about `row`; the logs from `row`, about `foot`, unanswered. All in the frame's own rows. */
export interface FlameSplit extends FlameBands {
  foot: number;
}

/** The colours a part of the flame burns in now (flame-life.ts), on its copy. */
function wear(copy: Phaser.GameObjects.Image, own: Phaser.GameObjects.Sprite): void {
  if (copy.tintMode !== own.tintMode) copy.setTintMode(own.tintMode);
  if (copy.tintTopLeft !== own.tintTopLeft || copy.tintBottomLeft !== own.tintBottomLeft) copy.setTint(own.tintTopLeft, own.tintTopRight, own.tintBottomLeft, own.tintBottomRight);
}

export class FlameOver {
  private img: Phaser.GameObjects.Image | undefined;
  /** the logs' own image of the same canvas, when the frame is split: the answer (a flare, a lean) never reaches it */
  private logs: Phaser.GameObjects.Image | undefined;
  /** the flame part's upper bands (flame-bend.ts): `img` is the lowest band, on the logs, and these are the ones above it, top band first */
  private bands: Phaser.GameObjects.Image[] = [];
  private tex: Phaser.Textures.CanvasTexture | undefined;
  private shown = '';
  private cardShown = '';
  /** local reads where there is no sheet from the worker */
  private readonly frames = new Map<string, Uint8ClampedArray>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly key: string,
    private readonly depth: number,
  ) {}

  /**
   * The copy of `spr`'s frame where it stands, without what `covers` stand before; redrawn only when the frame, its place or a cover changes.
   * `spr` may be answered (scaled `sx` x `sy` against its own frame, and turned about its origin: a fire's flare, lean and breath): the cut is keyed to the
   * unanswered frame, so a changed size or lean cuts and uploads nothing, and the copy is drawn with the same scale and turn on the image. It is as clear as `spr` is, times `share`.
   * `bands`: the sprites the flame part's upper bands are drawn with, whose own widths and colours the copy wears.
   */
  show(spr: Phaser.GameObjects.Sprite, covers: readonly (CasterCover & { key: string })[], art: number, sx = 1, sy = 1, split?: FlameSplit, shifts?: readonly number[], low?: LogCovers, wood = true, bands?: readonly Phaser.GameObjects.Sprite[], share = 1, revision = 0, card?: FlameCard): void {
    const dw = spr.displayWidth / sx;
    const dh = spr.displayHeight / sy;
    const x = Math.round((spr.x - spr.originX * dw) * art);
    const y = Math.round((spr.y - spr.originY * dh) * art);
    const w = Math.round(dw * art);
    const h = Math.round(dh * art);
    const fr = spr.frame;
    if (card) {
      const key = fr.texture.key;
      const cut = covers.length || low?.covers.length
        ? `${x},${y},${w},${h}|${covers.map(c => c.key).join('+')}|${low?.covers.map(c => c.key).join('+') ?? ''}`
        : '';
      const shown = `${key}|${cut}`;
      if (shown !== this.cardShown) {
        if (cut) {
          const mask = liveMask.subarray(0, w * h);
          cutMask(mask, w, h, covers, x, y, art, low && { row: Math.round((low.row * h) / fr.cutHeight), covers: low.covers });
          card.setCover(mask, w, h);
        } else card.clearCover();
        this.cardShown = shown;
      }
      this.img ??= this.scene.add.image(0, 0, key);
      this.place(spr, x, y, w, h, art, sx, sy, split, shifts, wood, bands, share, key, cut ? h : undefined);
      card.use(this.img, true);
      if (this.logs?.visible) card.use(this.logs, true);
      this.shown = '';
      return;
    }
    if (this.cardShown) {
      if (this.img) FlameCard.clear(this.img);
      if (this.logs) FlameCard.clear(this.logs);
      this.cardShown = '';
    }
    const direct = revision && !covers.length && !low?.covers.length;
    const sourceFrame = direct ? '' : `${fr.texture?.key}:${fr.name}`;
    const shown = direct ? '' : `${sourceFrame}:${revision}|${x},${y},${w},${h}|${covers.map((c) => c.key).join('+')}${low ? `|${low.covers.map((c) => c.key).join('+')}` : ''}`;
    if (shown && shown === this.shown && this.img) {
      this.place(spr, x, y, w, h, art, sx, sy, split, shifts, wood, bands, share);
      return;
    }
    const sheet = revision ? undefined : flameSheet(fr);
    if (direct || (sheet && sheet.pixels === undefined)) {
      const key = fr.texture.key;
      this.img ??= this.scene.add.image(0, 0, key);
      this.shown = '';
      this.place(spr, x, y, w, h, art, sx, sy, split, shifts, wood, bands, share, key);
      return;
    }
    if (!this.tex || this.tex.width !== w || this.tex.height !== h) {
      if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
      this.tex = this.scene.textures.createCanvas(this.key, w, h) ?? undefined;
      if (!this.tex) return;
      this.tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.img?.setTexture(this.key);
      this.logs?.setTexture(this.key);
      for (const band of this.bands) band.setTexture(this.key);
    }
    const ctx = this.tex.getContext();
    const frame = `${sourceFrame}|${w}x${h}`;
    let rgba = revision ? undefined : sheet?.pixels ? flameFrame(sheet, frame, fr, w, h) : this.frames.get(frame);
    if (!rgba) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(fr.source.image as CanvasImageSource, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, 0, 0, w, h);
      rgba = ctx.getImageData(0, 0, w, h).data;
      if (!revision) this.frames.set(frame, rgba);
    }
    ctx.putImageData(new ImageData(cutFrame(rgba, w, h, covers, x, y, art, low && { row: Math.round((low.row * h) / fr.cutHeight), covers: low.covers }), w, h), 0, 0);
    this.tex.refresh();
    this.img ??= this.scene.add.image(0, 0, this.key);
    this.place(spr, x, y, w, h, art, sx, sy, split, shifts, wood, bands, share);
    this.shown = shown;
  }

  /** The image on the art grid at the unanswered frame's place, then the answer on it: its origin is the sprite's, so the scale and the turn are about the same foot. */
  private place(spr: Phaser.GameObjects.Sprite, x: number, y: number, w: number, h: number, art: number, sx: number, sy: number, split: FlameSplit | undefined, shifts: readonly number[] | undefined, wood: boolean, bands: readonly Phaser.GameObjects.Sprite[] | undefined, share: number, key = this.key, cutHeight?: number): void {
    const img = this.img!;
    const sourceWidth = key === this.key ? w : spr.frame.cutWidth;
    const sourceHeight = key === this.key ? h : spr.frame.cutHeight;
    const unitX = w / sourceWidth / art, unitY = h / sourceHeight / art;
    this.useFrame(img, spr, key);
    img.setOrigin(spr.originX, spr.originY)
      .setPosition((x + spr.originX * w) / art, (y + spr.originY * h) / art)
      .setScale(sx * unitX, sy * unitY)
      .setRotation(spr.rotation)
      .setDepth(this.depth)
      .setAlpha(spr.alpha * share)
      .setVisible(true);
    if (split) wear(img, spr);
    if (!split) {
      img.setCrop();
      this.logs?.setVisible(false);
      for (const band of this.bands) band.setVisible(false);
      return;
    }
    // the same canvas drawn in pieces: the flame part in level bands, each moved sideways by its own shift (flame-bend.ts; the lowest, on the logs, stays), and the logs
    // from the cut line at the frame's own size and level
    const fh = spr.frame.cutHeight;
    const rasterHeight = cutHeight ?? sourceHeight;
    const rowAt = (frameRow: number): number => Math.min(sourceHeight, Math.round((frameRow * rasterHeight) / fh) * sourceHeight / rasterHeight);
    const cut = rowAt(split.row);
    const low = split.bands - 1;
    const [lowFrom, lowTo] = bandRows(split, low);
    img.setRotation(0).setCrop(0, rowAt(lowFrom), sourceWidth, Math.max(1, rowAt(lowTo) - rowAt(lowFrom)));
    img.setPosition((x + spr.originX * w) / art + (shifts?.[low] ?? 0), img.y);
    while (this.bands.length < low) this.bands.push(this.scene.add.image(0, 0, key));
    for (let i = 0; i < low; i++) {
      const [from, to] = bandRows(split, i);
      const band = this.bands[i]!;
      const own = bands?.[i];
      wear(band, own ?? spr);
      this.useFrame(band, spr, key);
      band.setOrigin(spr.originX, spr.originY)
        .setPosition((x + spr.originX * w) / art + (shifts?.[i] ?? 0), (y + spr.originY * h) / art)
        .setScale((own ? (sx * own.scaleX) / spr.scaleX : sx) * unitX, sy * unitY)
        .setRotation(0)
        .setCrop(0, rowAt(from), sourceWidth, Math.max(1, rowAt(to) - rowAt(from)))
        .setDepth(this.depth)
        .setAlpha(spr.alpha * share)
        .setVisible(true);
    }
    if (!wood) {
      this.logs?.setVisible(false);
      return;
    }
    const logs = (this.logs ??= this.scene.add.image(0, 0, key));
    this.useFrame(logs, spr, key);
    logs.setOrigin(spr.originX, split.foot / fh)
      .setPosition((x + spr.originX * w) / art, (y + (split.foot / fh) * h) / art)
      .setScale(unitX, unitY)
      .setRotation(0)
      .setCrop(0, cut, sourceWidth, sourceHeight - cut)
      .setDepth(this.depth + 0.01)
      .setAlpha(spr.alpha * share)
      .setVisible(true);
  }

  private useFrame(img: Phaser.GameObjects.Image, spr: Phaser.GameObjects.Sprite, key: string): void {
    const frame = key === this.key ? undefined : spr.frame.name;
    if (img.texture?.key !== key) img.setTexture(key, frame);
    else if (frame !== undefined && img.frame.name !== frame) img.setFrame(frame);
  }

  hide(): void {
    this.img?.setVisible(false);
    this.logs?.setVisible(false);
    for (const band of this.bands) band.setVisible(false);
  }
}
