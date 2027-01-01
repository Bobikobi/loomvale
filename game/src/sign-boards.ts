/** The placed boards already drawn by the world, with one transform per moving board. */
import type * as Phaser from 'phaser';
import { sound } from './audio';
import { DISTANCES, carried, sideOf } from './audio/distance';
import { T } from './config';
import { seedOf } from './flicker';
import { creakAtPeak, signAngle, signAtRest, signStepSeconds, signTuning, SIGN_SWING, signWind } from './sign-swing';
import { TILE_PX } from './wind';
import type { WindReader } from './wind-field';

type BoardImage = Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;

interface Board {
  image: BoardImage;
  tuning: ReturnType<typeof signTuning>;
  left: number;
  top: number;
  right: number;
  bottom: number;
  time: number;
  velocity: number;
  olderWind: number;
  lastWind: number;
}

export class SignBoards {
  private readonly boards: Board[] = [];
  private readonly hitTiles = new Map<string, Board>();
  /** The unrotated picture's centre and bottom, for the cast plane. */
  readonly restAt = new Map<BoardImage, readonly [number, number]>();

  clear(): void {
    if (!this.empty) sound.prepareSignCreaks(0);
    this.boards.length = 0;
    this.hitTiles.clear();
    this.restAt.clear();
  }

  prepareSound(): void {
    sound.prepareSignCreaks(this.boards.length);
  }

  /** `tiles`: where the board hangs. A stone that is stopped there swings it, whichever prop on the tile is the solid one. */
  add(image: BoardImage, pivot: readonly [number, number], id: string, tiles?: { x: number; y: number; w: number; h: number }): void {
    const { x, y, width, height, displayWidth: w, displayHeight: h } = image;
    const ox = image.flipX ? 1 - pivot[0] / width : pivot[0] / width;
    const oy = pivot[1] / height;
    const left = x - image.originX * w;
    const top = y - image.originY * h;
    const margin = Math.hypot(w, h) * SIGN_SWING.maxAngle;
    this.restAt.set(image, [x, y]);
    // Re-anchor once. The rectangle at rotation zero keeps the same world coordinates.
    image.setOrigin(ox, oy).setPosition(left + ox * w, top + oy * h);
    const board: Board = {
      image, tuning: signTuning(seedOf(id)),
      left: left - margin, top: top - margin, right: left + w + margin, bottom: top + h + margin,
      time: -Infinity, velocity: 0, olderWind: 0, lastWind: 0,
    };
    this.boards.push(board);
    if (!tiles) return;
    for (let y = tiles.y; y < tiles.y + tiles.h; y++) {
      for (let x = tiles.x; x < tiles.x + tiles.w; x++) this.hitTiles.set(`${x},${y}`, board);
    }
  }

  hit([x, y]: readonly [number, number], from: readonly [number, number]): void {
    const board = this.hitTiles.get(`${x},${y}`);
    if (!board?.image.visible) return;
    // Rotation moves the lower edge opposite its sign. A head-on hit uses the depth direction.
    const direction = Math.sign(from[0] - x || from[1] - y);
    const speed = board.velocity + direction * SIGN_SWING.hitSpeed;
    board.velocity = Math.max(-SIGN_SWING.maxHitSpeed, Math.min(SIGN_SWING.maxHitSpeed, speed));
  }

  get empty(): boolean {
    return this.boards.length === 0;
  }

  step(ms: number, view: Phaser.Geom.Rectangle, wind: WindReader | undefined, originX: number, originY: number,
    motion: boolean, audible: boolean, playerX: number, playerY: number): void {
    const time = ms / 1000;
    const windy = wind?.active === true;
    const art = TILE_PX / T;
    for (let i = 0; i < this.boards.length; i++) {
      const b = this.boards[i]!;
      const image = b.image;
      if (!windy && b.time === -Infinity && image.rotation === 0 && b.velocity === 0) continue;
      const onScreen = b.right >= view.x && b.left <= view.right && b.bottom >= view.y && b.top <= view.bottom;
      if (!image.visible || (!onScreen && (!audible || !windy ||
        (image.x - playerX) ** 2 + (image.y - playerY) ** 2 >= (DISTANCES.sign.gone * T) ** 2))) {
        b.time = -Infinity;
        continue;
      }

      if (onScreen && (!motion || (!windy && signAtRest(image.rotation, b.velocity)))) {
        if (image.rotation !== 0) image.setRotation(0);
        b.velocity = 0;
        if (!windy || !audible) {
          b.time = -Infinity;
          continue;
        }
      }

      const dt = signStepSeconds(time - b.time);
      b.time = time;
      const push = wind ? signWind((image.x - originX) * art, (image.y - originY) * art, wind) : 0;
      const gust = Math.abs(push);
      if (onScreen && motion && dt > 0) {
        const angle = image.rotation;
        // With screen y down, a negative rotation moves the board's lower edge right.
        const next = signAngle(angle, b.velocity, -push, dt, b.tuning);
        b.velocity = (next - angle) / dt;
        if (next !== angle) image.setRotation(next);
      }

      if (!audible || !windy || dt === 0) {
        b.olderWind = b.lastWind = gust;
        continue;
      }
      const strength = creakAtPeak(b.olderWind, b.lastWind, gust, b.tuning);
      b.olderWind = b.lastWind;
      b.lastWind = gust;
      if (strength === 0) continue;
      const dx = (image.x - playerX) / T;
      const dy = (image.y - playerY) / T;
      const far = Math.hypot(dx, dy);
      // the creak has no highs for the way to take: its voice ends at 600 Hz
      const gain = 0.45 * strength * carried(DISTANCES.sign, far).level;
      if (gain > 0) sound.signCreak(i, gain, sideOf(dx, far, DISTANCES.sign.whole), b.tuning.cents);
    }
  }
}
