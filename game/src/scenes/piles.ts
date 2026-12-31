/**
 * What the player put down (DECISIONS.md, 2026-10-23): it lies on its tile until picked up again. One
 * picture a tile, the first thing of the pile by id, so the same save draws the same ground.
 */
import type * as Phaser from 'phaser';
import { type Bundle, type PublicState } from '@game/kernel';
import { kitImage, layOnGround } from '../kitart';
import { T } from '../config';

/** The thing a pick-up on this tile takes first, or undefined with nothing there. */
export function pileAt(state: PublicState, x: number, y: number): string | undefined {
  const pile = state.player.ground?.[`${x},${y}`];
  return pile ? Object.keys(pile).filter((id) => (pile[id] ?? 0) > 0).sort()[0] : undefined;
}

export class Piles {
  private readonly shown = new Map<string, { ref: string; img: Phaser.GameObjects.Image }>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly b: Bundle,
    private readonly depth: number,
    private readonly fallback: string,
  ) {}

  refresh(state: PublicState): void {
    const want = new Map<string, string>();
    for (const k of Object.keys(state.player.ground ?? {})) {
      // the stones lying here are the stone layer's (scenes/stones.ts): they show by count, in their sizes
      const id = Object.keys(state.player.ground?.[k] ?? {}).filter((i) => this.b.params.liftables[i]?.class !== 'hand' && (state.player.ground?.[k]?.[i] ?? 0) > 0).sort()[0];
      if (id) want.set(k, this.b.items[id]?.sprite ?? this.fallback);
    }
    for (const [k, v] of this.shown) {
      if (want.get(k) === v.ref) continue;
      v.img.destroy();
      this.shown.delete(k);
    }
    for (const [k, ref] of want) {
      if (this.shown.has(k)) continue;
      const [x, y] = k.split(',').map(Number) as [number, number];
      const img = kitImage(this.scene, (x + 0.5) * T, (y + 1) * T - 2, ref).setOrigin(0.5, 1).setDepth(this.depth);
      // what is lifted as it lies keeps its size from the ground to the hand (the stones); everything else is a find on the ground
      if (!Object.values(this.b.params.liftables).some((l) => l.sprite === ref)) layOnGround(img);
      this.shown.set(k, { ref, img });
    }
  }
}

/** The fire pile is saved apart from the things dropped on the ground. */
export class FireLogs {
  private logs: Phaser.GameObjects.Image[] = [];
  private drawn?: string;
  private print?: Phaser.GameObjects.Image;

  constructor(private readonly scene: Phaser.Scene, private readonly b: Bundle, private readonly depth: number) {}

  private image(item: string): Phaser.GameObjects.Image {
    return layOnGround(kitImage(this.scene, 0, 0, this.b.items[item]!.sprite).setOrigin(0.5, 0.8)).setDepth(this.depth);
  }

  refresh(pile: PublicState['player']['pile'], foot?: readonly [number, number]): void {
    const drawn = pile ? `${pile.at.join(',')}:${pile.logs.join(',')}:${foot?.join(',') ?? ''}` : undefined;
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    for (const img of this.logs) img.destroy();
    this.logs = [];
    if (!pile) return;
    const [x, y] = foot ?? [(pile.at[0] + 0.5) * T, (pile.at[1] + 1) * T - 2];
    this.logs = pile.logs.slice(0, 2).map((item, i) =>
      this.image(item).setPosition(x, y - i * 2).setDepth(this.depth + i * 0.01).setRotation(i === 0 ? 0 : 1.35));
  }

  showPrint(item: string, at: readonly [number, number], refused: boolean, foot?: readonly [number, number]): void {
    const img = this.print ??= this.image(item).setDepth(this.depth - 0.01);
    const [x, y] = foot ?? [(at[0] + 0.5) * T, (at[1] + 1) * T - 2];
    img.setPosition(x, y).setTint(refused ? 0xff5050 : 0xf4e8c9).setAlpha(refused ? 0.65 : 0.4);
  }

  clearPrint(): void {
    this.print?.destroy();
    this.print = undefined;
  }
}
