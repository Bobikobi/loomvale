/**
 * The leaves' flicker on the painted land (painted-shine-core.ts has the rule and the numbers): a few small ADD flecks on each crown in view, lit as the gust passes it. A crown's spots are read from its
 * own texels once, when it first comes into view, one crown a frame.
 */
import * as Phaser from 'phaser';
import { FLECK, LEAF_KINDS, afternoonLift, faceGain, fleckAt, glintColour, leafSpots } from './painted-shine-core';
import { leanSignal, type Wind } from './wind';

const ART = 4;
const TEX = 'painted:fleck';

interface Crown {
  o: { i: number; fx: number; fy: number };
  spr: Phaser.GameObjects.Sprite;
  /** the texture the spots were read from */
  read: string;
  spots: { x: number; y: number; room: number; seed: number; img?: Phaser.GameObjects.Image }[];
}

export class PaintedFlecks {
  private readonly crowns: Crown[] = [];
  /** how many flecks were lit at the last step, for a measurement */
  lit = 0;

  constructor(
    private readonly world: Phaser.Scene & { noCast: Set<Phaser.GameObjects.GameObject> },
    objects: readonly { i: number; kind: string; fx: number; fy: number; h: number }[],
    sprites: readonly (Phaser.GameObjects.Sprite | undefined)[],
  ) {
    for (const o of objects) {
      const spr = sprites[o.i];
      if (spr && LEAF_KINDS.has(o.kind) && o.h >= 30) this.crowns.push({ o, spr, read: '', spots: [] });
    }
    if (!world.textures.exists(TEX)) {
      // a leaf's worth of light: 5 x 3 art px, soft at its ends
      const c = document.createElement('canvas');
      c.width = 5;
      c.height = 3;
      const ctx = c.getContext('2d')!;
      for (const [x, y, w, h, a] of [[1, 0, 3, 3, 0.55], [0, 1, 5, 1, 0.55], [1, 1, 3, 1, 1]] as const) {
        ctx.clearRect(x, y, w, h);
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.fillRect(x, y, w, h);
      }
      world.textures.addCanvas(TEX, c)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
  }

  step(on: boolean, elev: number, sun: readonly number[], s: (x: number, y: number) => number, seconds: number, wind: Wind): void {
    const view = this.world.cameras.main.worldView;
    const gain = on ? faceGain(elev, sun) * afternoonLift(elev) * FLECK.add : 0;
    const colour = glintColour(sun);
    const tint = Phaser.Display.Color.GetColor(Math.round(colour[0] * 255), Math.round(colour[1] * 255), Math.round(colour[2] * 255));
    let reads = 1;
    this.lit = 0;
    for (const c of this.crowns) {
      const w = c.spr.displayWidth;
      const left = c.spr.x - w * c.spr.originX;
      const top = c.spr.y - c.spr.displayHeight * c.spr.originY;
      const seen = gain > 0 && c.spr.visible && left < view.right && left + w > view.x && top < view.bottom && top + c.spr.displayHeight > view.y;
      if (seen && c.read !== c.spr.texture.key && reads > 0) {
        reads -= 1;
        this.read(c);
      }
      const swing = seen && wind.k !== 0 ? leanSignal(c.o, seconds, wind) / wind.k : 0;
      for (const p of c.spots) {
        const x = left + (p.x + 0.5) / ART;
        const y = top + (p.y + 0.5) / ART;
        const a = seen ? Math.min(p.room, gain * fleckAt(swing, seconds, p.seed) * s(x, y)) : 0;
        if (a <= 0.02) {
          p.img?.setVisible(false);
          continue;
        }
        if (!p.img) {
          p.img = this.world.add.image(x, y, TEX).setScale(1 / ART).setBlendMode(Phaser.BlendModes.ADD);
          this.world.noCast.add(p.img);
        }
        p.img.setPosition(x, y).setVisible(true).setAlpha(a).setTint(tint).setDepth(c.spr.depth + 0.01);
        this.lit += 1;
      }
    }
  }

  private read(c: Crown): void {
    c.read = c.spr.texture.key;
    for (const p of c.spots) p.img?.destroy();
    c.spots = [];
    const f = c.spr.frame;
    const src = f.source?.image as CanvasImageSource | undefined;
    if (!src || c.read === '__DEFAULT' || f.cutWidth < 12 || f.cutHeight < 12) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = f.cutWidth;
      canvas.height = f.cutHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(src, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
      const px = ctx.getImageData(0, 0, f.cutWidth, f.cutHeight).data;
      c.spots = leafSpots(px, f.cutWidth, f.cutHeight, c.o.i).map((p, k) => ({ ...p, seed: (c.o.i * 0.618 + k * 0.377) % 1 }));
    } catch (err) {
      console.warn('painted: a crown could not be read for its leaves', err);
    }
  }
}
