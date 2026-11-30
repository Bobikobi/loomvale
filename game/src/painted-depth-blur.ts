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

/** One standing thing for the buffer: its image, the world y of its foot, and whether it is the figure. */
export interface DepthItem {
  readonly img: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  readonly foot: number;
  readonly figure?: boolean;
  readonly cls?: number;
}

const FIGURE_RIM: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [0, 0]];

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
    // a second world scene in one game finds the first one's texture under this key: addDynamicTexture would return null, so the old one goes first
    if (scene.textures.exists(key)) scene.textures.remove(key);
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
   * Draws the frame's buffer. `items` is every standing thing that may reach the band, in any order; the camera's view gives the rows. Returns the number of things drawn (0 when none touches the band;
   * then the buffer is cleared once and left alone).
   */
  update(cam: Phaser.Cameras.Scene2D.Camera, items: Iterable<DepthItem>): number {
    const v = nextView(cam);
    this.view = { x: v.x, y: v.y, width: v.width, height: v.height };
    const kx = this.rt.width / v.width;
    const ky = this.rt.height / v.height;
    const list: DepthItem[] = [];
    for (const it of items) {
      const o = it.img;
      if (!o.visible || o.alpha === 0 || !o.frame || !o.texture) continue;
      const h = o.displayHeight;
      const w = o.displayWidth;
      const top = o.y - o.originY * h;
      const left = o.x - o.originX * w;
      if (left > v.x + v.width || left + w < v.x) continue;
      if (!touchesBand((top - v.y) / v.height, (top + h - v.y) / v.height)) continue;
      list.push(it);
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
    list.sort((a, b) => a.foot - b.foot);
    this.used = 0;
    this.rt.clear();
    for (const it of list) {
      const o = it.img;
      const tint = it.figure ? 0 : depthTint((it.foot - v.y) / v.height, it.cls);
      // the figure is drawn a half-resolution pixel wider each way, corners too (nine copies), so the ground's rule never reaches her rim
      const offsets: [number, number][] = it.figure ? FIGURE_RIM : [[0, 0]];
      for (const [dx, dy] of offsets) {
        const p = this.proxy();
        p.setTexture(o.texture.key, o.frame.name)
          .setOrigin(o.originX, o.originY)
          .setPosition((o.x - v.x) * kx + dx, (o.y - v.y) * ky + dy)
          .setScale(o.scaleX * kx, o.scaleY * ky)
          .setFlip(o.flipX, o.flipY)
          .setRotation(o.rotation)
          .setTint(tint);
        this.rt.draw(p);
      }
    }
    this.rt.render();
    this.dirty = true;
    this.drawn = list.length;
    return list.length;
  }
}

export { DEPTH_BAND };
