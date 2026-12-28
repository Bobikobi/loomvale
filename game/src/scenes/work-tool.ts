import * as Phaser from 'phaser';
import type { Bundle } from '@game/kernel';
import { toolPlacement, type ToolHand } from '../clips';
import { kitSprite, layOnGround, retex, setRel } from '../kitart';

/** One kit sprite at the body's depth and in its lighting and haze cutout. Created only when a tracked tool is seen. */
export class WorkToolView {
  private picture: Phaser.GameObjects.Sprite | undefined;
  private cutout: Phaser.GameObjects.Sprite | undefined;
  private readonly placement = { x: 0, y: 0, angle: 0, depth: 0, mirror: 1 };

  constructor(private readonly scene: Phaser.Scene, private readonly bundle: Bundle, private readonly stencil?: Phaser.GameObjects.Stencil) {}

  isPicture(sprite: Phaser.GameObjects.GameObject): boolean {
    return sprite === this.picture;
  }

  /** The tool drawn over the body now. */
  get shown(): Phaser.GameObjects.Sprite | undefined {
    return this.picture?.visible ? this.picture : undefined;
  }

  hide(): void {
    if (this.picture?.visible) this.picture.setVisible(false);
    if (this.cutout?.visible) this.cutout.setVisible(false);
  }

  show(item: string, hand: ToolHand, body: Phaser.GameObjects.Sprite): void {
    const ref = this.bundle.items[item]?.sprite;
    const info = ref === undefined ? undefined : this.bundle.sprites[ref];
    if (!body.visible || !ref || !info?.grip || !this.scene.textures.exists(ref)) return this.hide();

    const frame = info.frames > 1 ? 0 : undefined;
    const { point, rest_deg } = info.grip;
    const at = toolPlacement(body, hand, rest_deg, this.placement);
    // The same pictured pixels at the same scale as a find lying out in this world (#874).
    // Held: it is part of the body that holds it, so the grass sorts no thread against it (painted-threads.ts lookRound).
    const picture = (this.picture ??= layOnGround(kitSprite(this.scene, 0, 0, ref, frame)).setData('held', true));
    if (picture.texture.key !== ref) retex(picture, ref, frame);
    if (Math.sign(picture.scaleX) !== at.mirror) setRel(picture, at.mirror, 1);
    if (picture.depth !== at.depth) picture.setDepth(at.depth);
    picture.setOrigin(point[0] / info.w, point[1] / info.h);
    picture.setPosition(at.x, at.y).setAngle(at.angle).setAlpha(body.alpha).setVisible(true);
    picture.setLighting(body.lighting).setTint(body.tint);

    if (!this.stencil) return;
    const cutout = (this.cutout ??= new Phaser.GameObjects.Sprite(this.scene, 0, 0, ref, frame));
    if (!cutout.parentContainer) this.stencil.add(cutout);
    if (cutout.texture.key !== ref) cutout.setTexture(ref, frame);
    cutout.setOrigin(picture.originX, picture.originY).setPosition(at.x, at.y).setAngle(at.angle)
      .setScale(picture.scaleX, picture.scaleY).setVisible(true);
  }
}
