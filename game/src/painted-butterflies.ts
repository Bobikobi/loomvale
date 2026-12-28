/** The butterflies (butterflies.ts) on the painted page: their one sheet, baked from the two kit sprites as the land loads, and a body and a ground shadow for each. */
import * as Phaser from 'phaser';
import { AIR_PREFIX } from './idle-air';
import { Butterflies, BUTTERFLY, BUTTERFLY_ON_HER, BUTTERFLY_SHELTER, type ButterflyNow } from './butterflies';
import { MARK_DEPTH } from './painted-rain';

/** art px to a world px */
const ART = 4;
const KEY = `${AIR_PREFIX}butterfly`;
const [CELL_W, CELL_H] = BUTTERFLY.side.cell;
/** the sheet's cells: three flight poses per kind, then each kind at rest, then the shadow */
const REST = BUTTERFLY.kinds * BUTTERFLY.side.poses;
const SHADOW = REST + BUTTERFLY.kinds;
/** the shadow: its rows' widths in art px, and how dark it is on the ground and as high as one flies */
const SHADOW_ROWS = [5, 7, 5] as const;
const SHADOW_ALPHA = { low: 0.34, high: 0.16, at: 18 } as const;

export class PaintedButterflies {
  private readonly flight: Butterflies;
  private readonly bodies: Phaser.GameObjects.Image[] = [];
  private readonly shadows: Phaser.GameObjects.Image[] = [];
  private ready: boolean;

  constructor(private readonly scene: Phaser.Scene, rate: { every: number; cap: number }, rng: () => number) {
    this.flight = new Butterflies(rate, rng, (b) => scene.events.emit(BUTTERFLY_ON_HER, b));
    this.ready = this.make();
  }

  /** the sheet and every image, made together and before any flies: false while the kit has not loaded them */
  private make(): boolean {
    const { textures, add } = this.scene;
    if (!textures.exists(KEY)) {
      if (!textures.exists(BUTTERFLY.side.ref) || !textures.exists(BUTTERFLY.rest.ref)) return false;
      const tex = textures.createCanvas(KEY, CELL_W * (SHADOW + 1), CELL_H);
      if (!tex) return false;
      const g = tex.getContext();
      g.drawImage(textures.get(BUTTERFLY.side.ref).getSourceImage() as CanvasImageSource, 0, 0);
      g.drawImage(textures.get(BUTTERFLY.rest.ref).getSourceImage() as CanvasImageSource, REST * CELL_W, 0);
      g.fillStyle = '#1b1a2e';
      SHADOW_ROWS.forEach((w, j) => g.fillRect(SHADOW * CELL_W + (CELL_W - w) / 2, (CELL_H - SHADOW_ROWS.length) / 2 + j, w, 1));
      tex.refresh();
      for (let i = 0; i <= SHADOW; i++) tex.add(i, 0, i * CELL_W, 0, CELL_W, CELL_H);
      // drawn in art px: each a hard square on the screen
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    for (let i = 0; i < this.flight.all.length; i++) {
      // every shadow lies at one depth with the ground's other marks, so all of them share one draw (the speed guard, 28.12)
      this.shadows.push(add.image(0, 0, KEY, SHADOW).setScale(1 / ART).setDepth(MARK_DEPTH).setVisible(false));
      this.bodies.push(add.image(0, 0, KEY, 0).setScale(1 / ART).setVisible(false));
    }
    return true;
  }

  hide(): void {
    for (const img of this.bodies) img.setVisible(false);
    for (const img of this.shadows) img.setVisible(false);
  }

  step(now: ButterflyNow): void {
    // The loading build makes the sheet and images. Retry only while the kit art is late.
    if (!this.ready) {
      this.ready = this.make();
      if (!this.ready) return;
    }
    this.flight.step(now);
    // no sun, no shadow: it goes as the rain comes, before the butterfly has sat down
    const sun = Math.max(0, 1 - now.wet / BUTTERFLY_SHELTER.wet);
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.flight.all[i]!;
      const img = this.bodies[i]!;
      const shadow = this.shadows[i]!;
      const shown = b.live && b.alpha > 0;
      img.setVisible(shown);
      shadow.setVisible(shown && !b.resting && sun > 0);
      if (!shown) continue;
      // at rest a wing-beat narrows it to whole art px, never to a fraction of one
      const wide = b.resting ? Math.max(1, Math.round(b.wide * CELL_W)) / CELL_W : 1;
      img
        .setFrame(b.resting ? REST + b.kind : b.kind * BUTTERFLY.side.poses + b.pose)
        .setFlipX(!b.resting && b.left)
        // free of the art grid, as every body's place is (the owner, 15.12)
        .setPosition(b.x, b.y)
        .setScale(wide / ART, 1 / ART)
        .setAlpha(b.alpha);
      // a depth written sorts the scene's list, so it is written only when it changes
      if (img.depth !== b.row) img.setDepth(b.row);
      if (shadow.visible) shadow.setPosition(b.x, b.ground).setAlpha(b.alpha * sun * (SHADOW_ALPHA.low + (SHADOW_ALPHA.high - SHADOW_ALPHA.low) * Math.min(1, b.high / SHADOW_ALPHA.at)));
    }
  }
}
