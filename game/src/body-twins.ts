/**
 * A person's night lift (BODY_NIGHT, light.ts `twinLift`; the manager's ruling of 21.12, #1618): a twin of the figure and of each of the town's people, the same sprite drawn
 * once more over it, lit by the renderer as it is and added at `lift - 1` of its light (ADD blend), so the person shows its night light `lift` times, hue kept, never past the
 * lit sprite times `lift` (and, by `twinLift`, never past the noon light). The renderer has one ambient for a batch, so a person away from every pool cannot take a lift of
 * its own through the pool or a uniform; a twin costs one draw and two blend changes a person, no texture bind (the same sheet), no upload and no framebuffer.
 *
 * A twin is not a thing of the world: it stands in a layer of its own (one layer a person, at the person's depth), so it is in no list the scene keeps of its children (the cast
 * layer, the pool's casters, the shadows, the see-through masks, the grass that bends, the ring that picks): they read `scene.children.list`, which holds the layer and no texture.
 */
import Phaser from 'phaser';

/** What a twin copies of the person it stands for. */
export interface TwinSource {
  /** the tint the person wears (a town's lamp light, town-bodies.ts takenTint), and its twin with it */
  tintTopLeft?: number;
  texture: { key: string };
  frame: { name: string | number };
  x: number;
  y: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  angle: number;
  flipX: boolean;
  flipY: boolean;
  depth: number;
  visible: boolean;
  active: boolean;
  alpha: number;
}

/** The twin's own sprite and its layer. */
interface Twin {
  layer: Phaser.GameObjects.Layer;
  spr: Phaser.GameObjects.Sprite;
}

/** The twin's alpha for a person (light.ts twinLift): its lift less 1, times the person's own alpha; 0 hides it. */
export function twinAlphaOf(lift: number, sourceAlpha: number): number {
  return Math.max(0, Math.min(1, (lift - 1) * sourceAlpha));
}

/** A depth step above the person: over it and under whatever the person stands behind (pieces are a whole step or more apart). */
export const TWIN_STEP = 0.0005;

export class BodyTwins {
  private readonly twins = new Map<TwinSource, Twin>();

  constructor(private readonly scene: Phaser.Scene) {}

  /** How many twins stand now (a proof rig's counter). */
  get count(): number {
    return this.twins.size;
  }

  /** The twins' sprites: none of them is in `scene.children.list`. */
  sprites(): Phaser.GameObjects.Sprite[] {
    return [...this.twins.values()].map((t) => t.spr);
  }

  /**
   * One frame: a twin for each person in `people` whose lift is over 1 (made when first seen), in step with it: sheet, frame, place, flip, depth, visible only while the person is; a person
   * gone from the list, or lifted no more, loses its twin. `lifts` is every person a twin stands for (the figure and the town's, never an animal, a tree or a prop), each with its own
   * lift (light.ts twinLift, faded by the pool's level at his feet).
   */
  update(lifts: ReadonlyMap<TwinSource, number>): void {
    for (const [src, t] of this.twins) {
      if ((lifts.get(src) ?? 1) <= 1 || !src.active) {
        t.layer.destroy();
        this.twins.delete(src);
      }
    }
    for (const [src, lift] of lifts) {
      if (lift <= 1 || !src.active) continue;
      let t = this.twins.get(src);
      if (!t) {
        t = this.make(src);
        if (!t) continue;
        this.twins.set(src, t);
      }
      this.sync(t, src, lift);
    }
  }

  /** Every twin gone (the scene shuts down, or the land has no night lift). */
  clear(): void {
    for (const t of this.twins.values()) t.layer.destroy();
    this.twins.clear();
  }

  private make(src: TwinSource): Twin | undefined {
    if (!this.scene.textures.exists(src.texture.key)) return undefined;
    // not added to the scene's list: the sprite is made loose and put into a layer, which is the scene's one new child (no texture, no pipeline of its own)
    const spr = this.scene.make.sprite({ x: src.x, y: src.y, key: src.texture.key, frame: src.frame.name }, false);
    spr.setBlendMode(Phaser.BlendModes.ADD).setLighting(true);
    const layer = this.scene.add.layer([spr]);
    return { layer, spr };
  }

  private sync(t: Twin, src: TwinSource, lift: number): void {
    const { spr, layer } = t;
    if (spr.texture.key !== src.texture.key || spr.frame.name !== src.frame.name) spr.setTexture(src.texture.key, src.frame.name);
    spr.setPosition(src.x, src.y).setOrigin(src.originX, src.originY).setScale(src.scaleX, src.scaleY).setAngle(src.angle).setFlip(src.flipX, src.flipY);
    const tint = src.tintTopLeft ?? 0xffffff;
    if (spr.tintTopLeft !== tint) spr.setTint(tint);
    const a = twinAlphaOf(lift, src.alpha);
    spr.setAlpha(a);
    layer.setDepth(src.depth + TWIN_STEP).setVisible(src.visible && a > 0);
  }

  destroy(): void {
    for (const t of this.twins.values()) t.layer.destroy();
    this.twins.clear();
  }
}
