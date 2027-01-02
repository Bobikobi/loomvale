/** The finds a fall left. The pack and its reach stay at the fall tile in the kernel. */
import type * as Phaser from 'phaser';
import { near, packDrops, packsAt, walkableFor, type Action, type Bundle, type PublicState, type Tile } from '@game/kernel';
import { app } from '../app';
import { T } from '../config';
import type { HaloThing } from '../ground-halo';
import { baseScale, kitImage } from '../kitart';
import { frameBoxShare, groundFit } from '../painted-scale';
import { dropMotion, scatterPack, type ScatterSpot } from '../pack-scatter';
import type { Motion } from '../stone-art';

type Pickup = Extract<Action, { t: 'takepackitem' }>;

interface Drop extends ScatterSpot {
  pack: number;
  index: number;
  item: string;
}

interface ShownDrop {
  drop: Drop;
  image?: Phaser.GameObjects.Image;
  motion?: Motion;
}

interface ShownPack {
  at: Tile;
  until: number;
  spots: ScatterSpot[];
  drops: Map<number, ShownDrop>;
  burstAt?: number;
}

export class PackLayer {
  private readonly shown = new Map<number, ShownPack>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly b: Bundle,
    private readonly ground?: (image: Phaser.GameObjects.Image, settled: boolean) => void,
  ) {}

  get items(): Drop[] {
    return [...this.shown.values()].flatMap(({ drops }) => [...drops.values()].map(({ drop }) => drop));
  }

  /** A pack from a save arrives settled. A jump that is still in flight holds back its new pack. */
  refresh(state: PublicState, tick: number, held?: number): void {
    const lying = packsAt(state, tick);
    const active = new Set(lying.map((p) => p.id));
    for (const [id, shown] of this.shown) {
      if (active.has(id)) continue;
      this.clear(shown);
      this.shown.delete(id);
    }
    for (const pack of lying) {
      if (pack.id === held) continue;
      const slots = packDrops(pack);
      let shown = this.shown.get(pack.id);
      if (!shown) {
        const walkable = walkableFor(this.b);
        const spots = scatterPack(pack.id, pack.at, slots.length, (x, y) => walkable(x, y, state.player));
        shown = { at: pack.at, until: pack.until, spots, drops: new Map() };
        this.shown.set(pack.id, shown);
      }
      for (const [index, view] of shown.drops) {
        if (slots[index] === view.drop.item) continue;
        view.image?.destroy();
        shown.drops.delete(index);
      }
      for (const [index, item] of slots.entries()) {
        const spot = shown.spots[index];
        if (!item || !spot || shown.drops.has(index)) continue;
        const drop: Drop = { ...spot, pack: pack.id, index, item };
        const view = this.draw(drop);
        shown.drops.set(index, view);
      }
    }
  }

  /** The live fall event is the only thing that starts the fountain. */
  burst(id: number, now: number): void {
    const pack = this.shown.get(id);
    if (!pack || pack.burstAt !== undefined) return;
    pack.burstAt = now;
    for (const view of pack.drops.values()) {
      if (view.image) {
        app.painted?.seatSprite(view.image, false);
        this.ground?.(view.image, false);
      }
      view.motion = dropMotion(pack.at, view.drop);
    }
    this.frame(now);
  }

  frame(now: number): void {
    for (const pack of this.shown.values()) {
      if (pack.burstAt === undefined) continue;
      for (const view of pack.drops.values()) {
        if (!view.motion) continue;
        const pose = view.motion.at(now - pack.burstAt);
        view.image?.setPosition(pose.x * T, (pose.y - pose.lift) * T)
          .setDepth(pose.y * T + view.drop.size * T / 2)
          .setRotation(pose.spin * 2 / 3);
        if (!pose.done) continue;
        view.motion = undefined;
        if (view.image) {
          app.painted?.seatSprite(view.image);
          this.ground?.(view.image, true);
        }
      }
    }
  }

  /** One tap selects a settled picture whose pack is in reach. */
  tap(x: number, y: number, tick: number, at: Tile, hits?: (image: Phaser.GameObjects.Image) => boolean): Pickup | undefined {
    let hit: Drop | undefined;
    let nearest = Infinity;
    let front = -Infinity;
    for (const pack of this.shown.values()) {
      if (tick >= pack.until || !near(at, { x: pack.at[0], y: pack.at[1], w: 1, h: 1 })) continue;
      for (const view of pack.drops.values()) {
        if (view.motion || !view.image) continue;
        const drop = view.drop;
        const distance = (x - drop.x) ** 2 + (y - drop.y) ** 2;
        if (hits ? (!hits(view.image) || view.image.depth < front) : (distance > Math.max(0.3, drop.size * 0.7) ** 2 || distance >= nearest)) continue;
        front = view.image.depth;
        hit = drop;
        nearest = distance;
      }
    }
    return hit && pickup(hit, at);
  }

  /** The A button can also recover one unit at a time from a pack in reach. */
  firstAt(tile: Tile, tick: number): Drop | undefined {
    for (const pack of this.shown.values()) {
      if (tick >= pack.until || pack.at[0] !== tile[0] || pack.at[1] !== tile[1]) continue;
      for (const view of pack.drops.values()) if (!view.motion) return view.drop;
    }
  }

  /** One drop of a pack as it lies now: what it is, and its picture. */
  lyingAt(pack: number, index: number): { readonly drop: Drop; readonly image?: Phaser.GameObjects.Image } | undefined {
    return this.shown.get(pack)?.drops.get(index);
  }

  /** The settled drops, for their halos (ground-halo.ts): the key takes one from the pack's tile, not from where its picture landed. */
  lying(): HaloThing[] {
    const out: HaloThing[] = [];
    for (const { at, drops } of this.shown.values()) {
      for (const { drop, image, motion } of drops.values()) {
        if (image && !motion) out.push({ image, rarity: this.b.items[drop.item]?.rarity, reach: { x: at[0] + 0.5, y: at[1] + 0.5 }, passing: true });
      }
    }
    return out;
  }

  destroy(): void {
    for (const pack of this.shown.values()) this.clear(pack);
    this.shown.clear();
  }

  private clear(pack: ShownPack): void {
    for (const view of pack.drops.values()) {
      view.image?.destroy();
    }
  }

  private draw(drop: Drop): ShownDrop {
    const ref = this.b.items[drop.item]?.sprite;
    const info = ref ? this.b.sprites[ref] : undefined;
    if (!ref || !info) return { drop };
    // the frame is laid at the drop's size; a painted land's item is drawn from its native sheet, which fills the frame the reduced one sat in at the kit's factor (painted-scale.ts frameBoxShare)
    const laid = (drop.size * T / Math.max(info.w, info.h)) * frameBoxShare(ref);
    // and never over the ground's cap for a find (painted-scale.ts groundFit; a lifted thing keeps its size)
    const lifted = Object.values(this.b.params.liftables).some((l) => l.sprite === ref);
    const scale = lifted || groundFit(ref) === 1 ? laid : Math.min(laid, baseScale(ref) * groundFit(ref));
    const x = drop.x * T;
    const y = drop.y * T;
    const image = kitImage(this.scene, x, y, app.painted?.skinOf(ref, x, y) ?? ref).setOrigin(0.5)
      .setDisplaySize(info.w * scale, info.h * scale).setDepth(y + drop.size * T / 2);
    image.setData('seatGroundOnly', true);
    app.painted?.seatSprite(image);
    this.ground?.(image, true);
    return { drop, image };
  }
}

export function pickup(drop: Drop, at: Tile): Pickup {
  return { t: 'takepackitem', pack: drop.pack, index: drop.index, at };
}
