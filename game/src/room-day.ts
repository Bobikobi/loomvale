import * as Phaser from 'phaser';
import { gainBlend } from './painted-pool';
import { RoomHour, paneMask, roomTint } from './room-hours';
import { SHADE_DEPTH, roomPicture, type RoomBox, type RoomGlow, type Share } from './room-shade';

const FLOOR_DEPTH = 0.25;
const TINT_DEPTH = SHADE_DEPTH - 0.1;
const MASK = { x: 0, y: 0, w: 48, h: 48 };
const ink = ([r, g, b]: Share): number => Math.round(r * 255) * 65536 + Math.round(g * 255) * 256 + Math.round(b * 255);
type Place = { x: number; y: number };
type PaneMesh = Phaser.GameObjects.Mesh2D & { tint: number; setTint(colour: number): void };

export class RoomDay {
  static make(scene: Phaser.Scene, key: string, box: RoomBox, floor: RoomBox, window: Place, glows: readonly RoomGlow[]): RoomDay | undefined {
    const patch = roomPicture(scene, 'room-day:panes', MASK, (x, y) => [1, 1, 1, paneMask(x / MASK.w, y / MASK.h)]);
    const wash = roomPicture(scene, `room-day:wash:${key}`, box, (x, y) => {
      const near = (at: Place, r: number): number => Math.exp(-(((x - at.x) / r) ** 2 + ((y - at.y) / (r * 0.8)) ** 2));
      const glass = near(window, 20);
      let keep = 0.8 * glass;
      for (const g of glows) keep += near(g, 20);
      // The glass itself keeps its own weather and hour colour.
      const away = Math.hypot(x - window.x, (y - window.y) / 0.8);
      return [1, 1, 1, (1 - Math.min(1, keep)) * Math.max(0, Math.min(1, (away - 7) / 5))];
    });
    if (!patch || !wash) return undefined;
    const tint = scene.add.image(box.x, box.y, wash).setOrigin(0).setDisplaySize(box.w, box.h)
      .setDepth(TINT_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
    // Phaser 4.2.1 exposes Mesh2D.setTint at runtime. Its declarations omit it.
    const mesh = new Phaser.GameObjects.Mesh2D(scene, 0, 0, patch,
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1], [0, 1, 2, 0, 0, 2, 3, 0], false) as PaneMesh;
    mesh.renderAsTriangles = true;
    const gain = gainBlend(scene);
    mesh.setDepth(FLOOR_DEPTH).setBlendMode(gain ?? Phaser.BlendModes.ADD).setVisible(false);
    scene.add.existing(mesh);
    return new RoomDay(new RoomHour(floor, window), tint, mesh, gain === undefined ? 0.3 : 1);
  }

  private constructor(readonly hour: RoomHour, private readonly tint: Phaser.GameObjects.Image,
    private readonly mesh: PaneMesh, private readonly gain: number) {}

  step(minute: number, sun: number, night: number): boolean {
    if (!this.hour.step(minute, sun, night)) return false;
    const look = this.hour.look;
    if (this.mesh.visible !== !!look) this.mesh.setVisible(!!look);
    const tint = look ? ink(roomTint(look.tint)) : 0xffffff;
    if (this.tint.visible !== (tint !== 0xffffff)) this.tint.setVisible(tint !== 0xffffff);
    if (!look) return true;
    if (this.tint.tintTopLeft !== tint) this.tint.setTint(tint);
    const colour = ink(look.colour);
    const alpha = look.power * this.gain;
    if (this.mesh.tint !== colour) this.mesh.setTint(colour);
    if (this.mesh.alpha !== alpha) this.mesh.setAlpha(alpha);
    for (let i = 0; i < look.corners.length; i++) {
      const [x, y] = look.corners[i]!;
      if (this.mesh.vertices[4 * i] !== x) this.mesh.vertices[4 * i] = x;
      if (this.mesh.vertices[4 * i + 1] !== y) this.mesh.vertices[4 * i + 1] = y;
    }
    return true;
  }
}
