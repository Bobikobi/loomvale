/**
 * The thrown torches that burn on the ground (DECISIONS.md, 2026-11-12): each is the torch cut from the held patch
 * (held-torch.ts), laid on its side, with the held torch's own flame sheet at its head. Their light goes where the camp
 * fire's goes: a painted land's pool lights (world.ts fireLights), the light layer's lights on the pixel land. A torch still
 * in the air is not drawn on the ground and gives no light there yet (`landed`).
 */
import type * as Phaser from 'phaser';
import { type Bundle, type LyingTorch, type PublicState, lyingTorches } from '@game/kernel';
import { T } from '../config';
import { TORCH_FLAME_FRAMES, TORCH_FLAME_MS, flameSheetOf } from '../held-torch';
import { baseOf, kitImage, kitSprite } from '../kitart';
import type { Light, LightLayer } from '../light-layer';
import type { PoolLight } from '../painted-pool';
import { PIECES } from '../torch-compose';

const KIT = 'core/base-kit:';

/** The torch alone, cut from the race's held patch, turned about its middle; the item's own picture where the patch is not here. */
export function torchImage(scene: Phaser.Scene, b: Bundle, item: string, race: string): Phaser.GameObjects.Image {
  const patch = `${KIT}chars/${race}_torch_front`;
  const piece = PIECES[`${race}_front`];
  if (!piece || !scene.textures.exists(patch)) return kitImage(scene, 0, 0, b.items[item]!.sprite).setOrigin(0.5);
  const [x0, y0, x1, y1] = piece.box;
  const image = kitImage(scene, 0, 0, patch);
  return image.setCrop(x0, y0, x1! - x0!, y1! - y0!).setOrigin((x0! + x1!) / 2 / image.width, (y0! + y1!) / 2 / image.height);
}

interface Shown {
  stick: Phaser.GameObjects.Image;
  flame?: Phaser.GameObjects.Sprite;
  light?: Light;
}

export class LyingTorches {
  private readonly shown = new Map<string, Shown>();
  /** lights the layer already holds and no torch uses now: it keeps every light it is given, so they are used again */
  private readonly spare: Light[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly b: Bundle,
    private readonly depth: number,
    private readonly layer: LightLayer | undefined,
    private readonly painted: boolean,
  ) {}

  private place(torch: LyingTorch, race: string): Shown {
    const x = (torch.at[0] + 0.5) * T;
    const y = (torch.at[1] + 0.5) * T;
    const stick = torchImage(this.scene, this.b, torch.item, race).setPosition(x, y).setAngle(90).setDepth(this.depth);
    // the head points right once it lies: the flame's seat on the upright patch, turned with it
    const piece = PIECES[`${race}_front`];
    const across = piece ? (piece.box[1]! + piece.box[3]!) / 2 - piece.flame[1]! : 0;
    const down = piece ? piece.flame[0]! - (piece.box[0]! + piece.box[2]!) / 2 : 0;
    const sheet = `${KIT}props/${flameSheetOf(race)}`;
    const flame = this.scene.textures.exists(sheet)
      ? kitSprite(this.scene, x + across * baseOf(stick), y + down * baseOf(stick), sheet, 0).setOrigin(0.5, 1)
      : undefined;
    const at = { kind: 'fire' as const, x: flame?.x ?? x, y: flame?.y ?? y };
    const spare = this.spare.pop();
    const light = spare ? Object.assign(spare, at, { on: true }) : this.layer?.add({ ...at, ...(this.painted && { ground: false }) });
    return { stick, flame, light };
  }

  /** One frame: what burns at `tick` and has landed is drawn, the rest is gone. `flameDepth` is where a fire's flame stands now. */
  frame(state: PublicState, tick: number, time: number, flameDepth: number, landed: (torch: LyingTorch) => boolean): void {
    if (state.player.torches === undefined && this.shown.size === 0) return;
    const burning = lyingTorches(state, tick).filter(landed);
    const ids = new Set(burning.map((torch) => torch.id));
    for (const [id, v] of this.shown) if (!ids.has(id)) this.remove(id, v);
    const race = state.player.race.split('/').pop()!;
    for (const torch of burning) {
      let v = this.shown.get(torch.id);
      if (!v) this.shown.set(torch.id, (v = this.place(torch, race)));
      v.flame?.setFrame(Math.floor((time + torch.lit) / TORCH_FLAME_MS) % TORCH_FLAME_FRAMES).setDepth(flameDepth);
    }
  }

  /** Their lights for a painted land's pool: the torch's own row, which follows the night by itself. */
  poolLights(): PoolLight[] {
    return [...this.shown].map(([id, { stick, flame }]) => ({ x: flame?.x ?? stick.x, y: flame?.y ?? stick.y, kind: 'torch', seed: 101 + (Number(id.split('@').pop()) % 97) }));
  }

  private remove(id: string, v: Shown): void {
    v.stick.destroy();
    v.flame?.destroy();
    if (v.light) {
      v.light.on = false;
      this.spare.push(v.light);
    }
    this.shown.delete(id);
  }

  destroy(): void {
    for (const [id, v] of this.shown) this.remove(id, v);
  }
}
