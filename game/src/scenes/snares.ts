/**
 * The snares the player has set (`player.snares`), each lying on its tile as the kit's own snare picture: the noose with its peg, at a find's
 * size on the ground and flat, so it is under whoever walks by. Drawn when the state changes and never a frame between. Display only.
 */
import type * as Phaser from 'phaser';
import type { PublicState } from '@game/kernel';
import { T } from '../config';
import { kitImage, layOnGround } from '../kitart';

export const SNARE_REF = 'core/base-kit:items/snare';

export class SnareLayer {
  private readonly shown = new Map<string, Phaser.GameObjects.Image>();

  /** `depth` is the ground's own marks'; `noCast` holds each picture while it lies: it casts no shadow of a standing thing. */
  constructor(private readonly scene: Phaser.Scene, private readonly depth: number, private readonly noCast: Set<Phaser.GameObjects.GameObject>) {}

  refresh(state: PublicState): void {
    const lying = new Map<string, readonly [number, number]>((state.player.snares ?? []).map((s) => [`${s.at[0]},${s.at[1]}`, s.at] as const));
    for (const [key, img] of this.shown) {
      if (!lying.has(key)) this.lift(key, img);
    }
    if (lying.size === 0 || !this.scene.textures.exists(SNARE_REF)) return;
    for (const [key, at] of lying) {
      if (this.shown.has(key)) continue;
      const img = layOnGround(kitImage(this.scene, (at[0] + 0.5) * T, (at[1] + 0.5) * T, SNARE_REF)).setOrigin(0.5).setDepth(this.depth);
      this.shown.set(key, img);
      this.noCast.add(img);
    }
  }

  destroy(): void {
    for (const [key, img] of this.shown) this.lift(key, img);
  }

  private lift(key: string, img: Phaser.GameObjects.Image): void {
    this.noCast.delete(img);
    img.destroy();
    this.shown.delete(key);
  }
}
