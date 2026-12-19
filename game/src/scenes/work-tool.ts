import * as Phaser from 'phaser';
import type { Bundle } from '@game/kernel';
import { toolPlacement, type ToolHand } from '../clips';
import { kitSprite, layOnGround, retex, setRel } from '../kitart';

/** One kit sprite at the body's depth and in its lighting and haze cutout. Created only when a tracked tool is seen. */
export class WorkToolView {
  private picture: Phaser.GameObjects.Sprite | undefined;
  private cutout: Phaser.GameObjects.Sprite | undefined;

  constructor(private readonly scene: Phaser.Scene, private readonly bundle: Bundle, private readonly stencil?: Phaser.GameObjects.Stencil) {}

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
    const at = toolPlacement({
      x: body.x, y: body.y, originX: body.originX, originY: body.originY, scaleX: body.scaleX, scaleY: body.scaleY,
      w: body.frame.realWidth, h: body.frame.realHeight, flip: body.flipX,
    }, hand, rest_deg, body.depth);
    // The same pictured pixels at the same scale as a find lying out in this world (#874).
    const picture = (this.picture ??= layOnGround(kitSprite(this.scene, 0, 0, ref, frame)));
    if (picture.texture.key !== ref) retex(picture, ref, frame);
    setRel(picture, at.mirror, 1).setOrigin(point[0] / info.w, point[1] / info.h);
    picture.setPosition(at.x, at.y).setAngle(at.angle).setDepth(at.depth).setAlpha(body.alpha).setVisible(true);
    picture.setLighting(body.lighting).setTint(body.tint);

    if (!this.stencil) return;
    const cutout = (this.cutout ??= new Phaser.GameObjects.Sprite(this.scene, 0, 0, ref, frame));
    if (!cutout.parentContainer) this.stencil.add(cutout);
    if (cutout.texture.key !== ref) cutout.setTexture(ref, frame);
    cutout.setOrigin(picture.originX, picture.originY).setPosition(at.x, at.y).setAngle(at.angle)
      .setScale(picture.scaleX, picture.scaleY).setVisible(true);
  }
}
