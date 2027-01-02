import type * as Phaser from 'phaser';
import { T } from './config';

export function pickupVisible(image: Phaser.GameObjects.Image): boolean {
  return image.visible && image.active !== false && image.alpha > 0.2;
}

/** Offers arrive in any order. Prefer the drawn box, then draw order, then distance from its middle. */
export class PickupHit {
  private inside = false;
  private depth = -Infinity;
  private index = -Infinity;
  private distance = Infinity;

  constructor(private readonly x: number, private readonly y: number) {}

  accepts(image: Phaser.GameObjects.Image, reach = 0): boolean {
    if (!pickupVisible(image)) return false;
    const dx = this.x - image.x;
    const dy = this.y - image.y;
    const cos = Math.cos(image.rotation);
    const sin = Math.sin(image.rotation);
    const width = image.displayWidth;
    const height = image.displayHeight;
    const across = dx * cos + dy * sin + image.originX * width;
    const down = dy * cos - dx * sin + image.originY * height;
    let left = 0;
    let right = width;
    let top = 0;
    let bottom = height;
    if (image.isCropped) {
      const crop = (image as unknown as { _crop: { x: number; y: number; width: number; height: number } })._crop;
      const sx = Math.abs(image.scaleX);
      const sy = Math.abs(image.scaleY);
      left = image.flipX ? width - (crop.x + crop.width) * sx : crop.x * sx;
      top = image.flipY ? height - (crop.y + crop.height) * sy : crop.y * sy;
      right = left + crop.width * sx;
      bottom = top + crop.height * sy;
    }
    const inside = across >= left && across <= right && down >= top && down <= bottom;
    const distance = (across - (left + right) / 2) ** 2 + (down - (top + bottom) / 2) ** 2;
    if (!inside && distance > Math.max(0.3 * T, reach) ** 2) return false;
    const depth = image.depth;
    const index = image.displayList?.getIndex(image) ?? -1;
    if (inside !== this.inside ? !inside
      : depth !== this.depth ? depth < this.depth
      : index !== this.index ? index < this.index : distance >= this.distance) return false;
    this.inside = inside;
    this.depth = depth;
    this.index = index;
    this.distance = distance;
    return true;
  }
}
