import type * as Phaser from 'phaser';
import { TORCH_HOOPS, type ItemInfo } from '@game/kernel';
import { sound } from '../audio';
import { pickupSound } from '../audio/pickup';
import { RICH } from '../config';
import { TORCH_FLAME_FRAMES, TORCH_FLAME_MS } from '../held-torch';
import { baseOf, kitSprite } from '../kitart';
import { type Lamp, paintedLamps } from '../light';
import { footDepth } from '../painted-occlude';
import type { PoolLight } from '../painted-pool';
import { flameFoot, TORCH_FLAME_SHEET, torchImage } from './lying-torches';

export const TORCH_HOOP_SHEET = 'painted:torch-hoop';
export const TORCH_HOOP_CELL = [25, 36] as const;
const ART = 4;
const HANG_MS = 250;
const HEAD = [20.5, 13] as const;
const MIDDLE = [13.5, 22] as const;

// Top left of each cell, and the lowest foot of the wall's strips behind it (painted/valley-v1.occluders.json), in the valley's painted pixels:
// a strip with a lower foot than the hoop's is drawn over it, as the stair's post was over its flame.
export const TORCH_HOOP_PLACES = {
  'core/torch-hoop-south': [994, 279, 323],
  'core/torch-hoop-ruins': [1360, 279, 320],
} as const;

type Sprite = Phaser.GameObjects.Sprite;

interface Hoop {
  cell: Sprite;
  flame: Sprite;
}

/** As an actor whose foot is on the strip's own row, and a hair more: in front of it, and never cut by it at night (painted-occlude.ts `query`). */
export const hoopDepth = (originY: number, foot: number): number => footDepth(originY, foot, ART) + 0.0001;

export class TorchHoops {
  private readonly shown = new Map<string, Hoop>();
  /** the flames that always burn, for the copies over the night's pool (world.ts) */
  readonly flames: readonly Sprite[];
  private readonly stick: Phaser.GameObjects.Image;
  private readonly flame: Sprite;
  private flight?: { hoop: Hoop; start: number; x: number; y: number; ground: number; depth: number };
  flightLight?: PoolLight;
  /** the hoop her own crafted torch hangs in: it stays hers, and is back in her hand once she is out of the town */
  private hers?: { id: string; item: ItemInfo };

  constructor(scene: Phaser.Scene, [ox, oy]: readonly [number, number], noCast: Set<Phaser.GameObjects.GameObject>, addLamp: (l: Lamp) => void) {
    for (const { id } of TORCH_HOOPS) {
      const [x, y, foot] = TORCH_HOOP_PLACES[id];
      const depth = hoopDepth(oy, foot);
      const cell = scene.add.sprite(ox + x / ART, oy + y / ART, TORCH_HOOP_SHEET, 0)
        .setOrigin(0).setScale(1 / ART).setDepth(depth).setLighting(true).setVisible(false);
      const flame = kitSprite(scene, ox + (x + HEAD[0]) / ART, oy + (y + HEAD[1]) / ART, TORCH_FLAME_SHEET, 0)
        .setOrigin(0.5, 1).setDepth(depth + 0.0001).setLighting(false).setVisible(false);
      noCast.add(cell);
      noCast.add(flame);
      this.shown.set(id, { cell, flame });
      const [lamp] = paintedLamps([[x + HEAD[0], y + HEAD[1], foot]], ox, oy);
      addLamp({ ...lamp!, kind: 'hoop' });
    }
    this.flames = [...this.shown.values()].map((h) => h.flame);
    this.stick = torchImage(scene).setVisible(false);
    this.flame = kitSprite(scene, 0, 0, TORCH_FLAME_SHEET, 0).setOrigin(0.5, 1).setLighting(false).setVisible(false);
    noCast.add(this.stick);
    noCast.add(this.flame);
  }

  /** her torch is on its way to a hoop */
  get hanging(): boolean {
    return this.flight !== undefined;
  }

  reset(): void {
    for (const { cell } of this.shown.values()) cell.setFrame(0);
    this.hers = undefined;
    this.clearFlight();
  }

  take(id: string, item: ItemInfo | undefined): void {
    const hoop = this.shown.get(id);
    if (!hoop) return;
    if (this.flight?.hoop === hoop) this.clearFlight();
    hoop.cell.setFrame(1);
    sound.sfx(pickupSound(item));
  }

  /** Her own torch is in her hand again, so it hangs no more. */
  reclaim(): void {
    if (this.hers === undefined) return;
    const { id, item } = this.hers;
    this.hers = undefined;
    this.take(id, item);
  }

  hang(id: string, own: ItemInfo | undefined, time: number, head: { x: number; y: number }, ground: number, depth: number): void {
    const hoop = this.shown.get(id);
    if (!hoop) return;
    if (this.flight) this.land(this.flight.hoop);
    this.hers = own ? { id, item: own } : undefined;
    if (!moves()) {
      this.land(hoop);
      return;
    }
    hoop.cell.setFrame(1);
    const foot = flameFoot(0, 0, 0, baseOf(this.stick));
    this.flight = { hoop, start: time, x: head.x - foot.x, y: head.y - foot.y, ground, depth };
    this.stepFlight(time);
  }

  private clearFlight(): void {
    this.flight = undefined;
    this.flightLight = undefined;
    this.stick.setVisible(false);
    this.flame.setVisible(false);
  }

  private land(hoop: Hoop): void {
    hoop.cell.setFrame(0);
    this.clearFlight();
    sound.sfx('latch');
    sound.sfx('douse', { gain: 0.65 });
  }

  private stepFlight(time: number): void {
    const flight = this.flight;
    if (!flight) return;
    const t = Math.max(0, (time - flight.start) / HANG_MS);
    if (t >= 1) {
      this.land(flight.hoop);
      return;
    }
    const { cell } = flight.hoop;
    const x = lerp(flight.x, cell.x + MIDDLE[0] / ART, t);
    const y = lerp(flight.y, cell.y + MIDDLE[1] / ART, t) - 8 * t * (1 - t);
    const turn = -0.35 * Math.sin(Math.PI * t);
    const foot = flameFoot(x, y, turn, baseOf(this.stick));
    const depth = lerp(flight.depth, cell.depth + 0.0002, t);
    this.stick.setPosition(x, y).setDepth(depth).setRotation(turn).setVisible(true);
    this.flame.setPosition(foot.x, foot.y).setDepth(depth + 0.0001).setVisible(true);
    this.flame.setFrame(Math.floor(time / TORCH_FLAME_MS) % TORCH_FLAME_FRAMES);
    const ground = lerp(flight.ground, cell.depth, t);
    this.flightLight = { x: foot.x, y: ground, kind: 'torch', seed: 0, high: Math.max(0, ground - foot.y) };
  }

  frame(time: number, view: Phaser.Geom.Rectangle): void {
    this.stepFlight(time);
    const motion = moves();
    for (const { cell, flame } of this.shown.values()) {
      const visible = cell.x < view.right && cell.x + cell.displayWidth > view.left
        && cell.y + (HEAD[1] - 12) / ART < view.bottom && cell.y + cell.displayHeight > view.top;
      if (cell.visible !== visible) {
        cell.setVisible(visible);
        flame.setVisible(visible);
      }
      if (visible && motion) {
        const frame = Math.floor(time / TORCH_FLAME_MS) % TORCH_FLAME_FRAMES;
        if (Number(flame.frame.name) !== frame) flame.setFrame(frame);
      }
    }
  }
}

const moves = (): boolean => RICH.motion && document.documentElement.dataset.motion !== 'reduced';
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
