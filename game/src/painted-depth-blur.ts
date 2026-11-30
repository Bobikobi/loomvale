/**
 * The side buffer of the foot blur (public #1030 round 2; the numbers and the shader text are in depth-blur.ts).
 *
 * Once a frame, in the world's update after everything has moved, every standing thing that touches the top band of the screen is drawn FLAT into a half-resolution texture: its own shape (its
 * frame's alpha), one colour per piece, R = its blur share from its foot's screen row, G = its material class, A = its coverage. The grade's pass reads it as a second texture
 * (painted-grade.ts `setupTextures`, the shape of painted-grass.ts). Pieces are drawn far to near, so the nearer one lies over the farther where they overlap. The figure is a piece with R 0, drawn a
 * pixel wider on every side, so her rim is never softened by the ground's rule. Nothing standing below the band is drawn at all (a foot below the band is sharp, and the ground below it is out of the
 * pass's reach), and with no piece in the band the buffer is not touched.
 */
import * as Phaser from 'phaser';

import { DEPTH_BAND, DEPTH_SCALE, depthTint, nextView, touchesBand, type View } from './depth-blur';
import { glintRect, type Rect } from './shine';

/** One standing thing for the buffer: its image, the world y of its foot, and whether it is the figure. */
export interface DepthItem {
  readonly img: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  readonly foot: number;
  readonly figure?: boolean;
  readonly cls?: number;
}

const FIGURE_RIM: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [0, 0]];

/** The hour's sun for the shine: the table's shear, its height, and whether it is up. */
export interface SunNow {
  sl: number;
  elev: number;
  up: boolean;
}

export class DepthBlur {
  readonly rt: Phaser.Textures.DynamicTexture;
  private pool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  /** how many pieces the last frame drew, for a measure */
  drawn = 0;
  /** the view the last buffer was drawn for (a test reads it against the camera after the frame) */
  view: View = { x: 0, y: 0, width: 1, height: 1 };
  private dirty = false;

  constructor(private readonly scene: Phaser.Scene, key: string, w: number, h: number) {
    this.rt = scene.textures.addDynamicTexture(key, Math.max(2, Math.round(w * DEPTH_SCALE)), Math.max(2, Math.round(h * DEPTH_SCALE)))!;
  }

  /** The glTexture the grade's pass binds. */
  get glTexture(): unknown {
    return this.rt.source[0]?.glTexture;
  }

  get width(): number {
    return this.rt.width;
  }

  get height(): number {
    return this.rt.height;
  }

  /** Follows the canvas: the buffer is half its size. */
  fit(w: number, h: number): void {
    const bw = Math.max(2, Math.round(w * DEPTH_SCALE));
    const bh = Math.max(2, Math.round(h * DEPTH_SCALE));
    if (bw !== this.rt.width || bh !== this.rt.height) this.rt.setSize(bw, bh);
  }

  private proxy(): Phaser.GameObjects.Image {
    let p = this.pool[this.used];
    if (!p) {
      p = new Phaser.GameObjects.Image(this.scene, 0, 0, '__DEFAULT').setTintMode(Phaser.TintModes.FILL);
      this.pool.push(p);
    }
    this.used++;
    return p;
  }

  /**
   * Draws the frame's buffer. `items` is every standing thing that may matter: one that touches the band (its blur) or one that reflects (its glint, anywhere in the view); the camera's view gives the
   * rows. `sun` is the hour's sun for the shine (shine.ts); without it, or under the horizon, nothing is marked. Returns the number of things drawn (0 when nothing is to be drawn; then the buffer is
   * cleared once and left alone).
   */
  update(cam: Phaser.Cameras.Scene2D.Camera, items: Iterable<DepthItem>, sun?: SunNow): number {
    const v = nextView(cam);
    this.view = { x: v.x, y: v.y, width: v.width, height: v.height };
    const kx = this.rt.width / v.width;
    const ky = this.rt.height / v.height;
    interface Entry {
      it: DepthItem;
      band: boolean;
      glint: Rect | null;
      left: number;
      top: number;
      w: number;
      h: number;
    }
    const seen: Entry[] = [];
    const glints: { e: Entry; x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const it of items) {
      const o = it.img;
      if (!o.visible || o.alpha === 0 || !o.frame || !o.texture) continue;
      const h = o.displayHeight;
      const w = o.displayWidth;
      const top = o.y - o.originY * h;
      const left = o.x - o.originX * w;
      if (left > v.x + v.width || left + w < v.x) continue;
      if (top > v.y + v.height || top + h < v.y) continue;
      const band = touchesBand((top - v.y) / v.height, (top + h - v.y) / v.height);
      let glint: Rect | null = null;
      if (it.cls && sun) {
        glint = glintRect(it.cls, o.frame.width, o.frame.height, sun.sl, sun.elev, sun.up);
        if (glint && o.flipX) glint.x = o.frame.width - glint.x - glint.w;
      }
      const e: Entry = { it, band, glint, left, top, w, h };
      seen.push(e);
      if (glint) {
        const kx2 = w / o.frame.width;
        const ky2 = h / o.frame.height;
        glints.push({ e, x0: left + glint.x * kx2, y0: top + glint.y * ky2, x1: left + (glint.x + glint.w) * kx2, y1: top + (glint.y + glint.h) * ky2 });
      }
    }
    // what is drawn: what touches the band, what has a glint, and what stands in front of a glint (a nearer piece, the figure among them, covers it in the frame and so in the buffer)
    const list: Entry[] = [];
    for (const e of seen) {
      let occludes = false;
      if (!e.band && !e.glint)
        for (const g of glints) if (e.it.foot > g.e.it.foot && e.left < g.x1 && e.left + e.w > g.x0 && e.top < g.y1 && e.top + e.h > g.y0) { occludes = true; break; }
      if (e.band || e.glint || occludes) list.push(e);
    }
    if (!list.length) {
      if (this.dirty) {
        this.rt.clear();
        this.rt.render();
        this.dirty = false;
      }
      this.drawn = 0;
      return 0;
    }
    list.sort((a, b) => a.it.foot - b.it.foot);
    this.used = 0;
    this.rt.clear();
    for (const { it, band, glint } of list) {
      const o = it.img;
      const share = it.figure ? 0 : (it.foot - v.y) / v.height;
      // the figure is drawn a half-resolution pixel wider each way, corners too (nine copies), so the ground's rule never reaches her rim
      const offsets: [number, number][] = it.figure ? FIGURE_RIM : [[0, 0]];
      const draw = (tint: number, crop: Rect | null, dx: number, dy: number): void => {
        const p = this.proxy();
        p.setTexture(o.texture.key, o.frame.name)
          .setOrigin(o.originX, o.originY)
          .setPosition((o.x - v.x) * kx + dx, (o.y - v.y) * ky + dy)
          .setScale(o.scaleX * kx, o.scaleY * ky)
          .setFlip(o.flipX, o.flipY)
          .setRotation(o.rotation)
          .setTint(tint);
        if (crop) p.setCrop(crop.x, crop.y, crop.w, crop.h);
        else p.setCrop();
        this.rt.draw(p);
      };
      // a piece below the band is drawn whole only to cover a glint behind it (its foot is sharp, so R 0); a reflector below the band draws only its glint
      if (band || !glint) for (const [dx, dy] of offsets) draw(it.figure ? 0 : depthTint(share, it.cls), null, dx, dy);
      if (glint) draw(depthTint(share, it.cls, true), glint, 0, 0);
    }
    this.rt.render();
    this.dirty = true;
    this.drawn = list.length;
    return list.length;
  }
}

export { DEPTH_BAND };
