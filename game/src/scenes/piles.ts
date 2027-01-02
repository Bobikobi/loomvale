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
    private readonly seat?: (img: Phaser.GameObjects.Image) => void,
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
      img.setData('seatGroundOnly', true);
      this.seat?.(img);
      this.shown.set(k, { ref, img });
    }
  }
}

/** What draws `n` laid logs at a spot, at the depth given; a painted ring's fire is smaller than one on open ground (`EffectLayer.laidLogs`). */
export type DrawLaid = (n: number, x: number, y: number, depth: number, onRing: boolean) => Phaser.GameObjects.Image | undefined;

/** The fire pile is saved apart from the things dropped on the ground. It is drawn as the wood of the fire it becomes, so nothing jumps when it is lit. */
export class FireLogs {
  private logs?: Phaser.GameObjects.Image;
  private drawn?: string;
  private print?: { img: Phaser.GameObjects.Image; n: number; onRing: boolean };

  constructor(private readonly draw: DrawLaid, private readonly depth: number, private readonly seat?: (img: Phaser.GameObjects.Image) => void) {}

  /** `foot` is the spot of a ring the land paints; on open ground the logs lie where a fire of one's own burns (`showKindledLogs`). */
  private spot(at: readonly [number, number], foot?: readonly [number, number]): readonly [number, number] {
    return foot ?? [(at[0] + 0.5) * T, (at[1] + 1) * T - 1];
  }

  refresh(pile: PublicState['player']['pile'], foot?: readonly [number, number]): void {
    const drawn = pile ? `${pile.at.join(',')}:${pile.logs.length}:${foot?.join(',') ?? ''}` : undefined;
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.logs?.destroy();
    this.logs = pile && this.draw(Math.min(2, pile.logs.length), ...this.spot(pile.at, foot), this.depth, foot !== undefined);
    if (this.logs) {
      this.logs.setData('seatGroundOnly', true);
      this.seat?.(this.logs);
    }
  }

  /** The print of the next log: `lying` is how many lie there already, so the second shows across the first. */
  showPrint(lying: number, at: readonly [number, number], refused: boolean, foot?: readonly [number, number]): void {
    const n = Math.min(2, lying + 1);
    const onRing = foot !== undefined;
    const [x, y] = this.spot(at, foot);
    if (this.print?.n !== n || this.print.onRing !== onRing) {
      this.clearPrint();
      const img = this.draw(n, x, y, this.depth - 0.01, onRing);
      this.print = img && { img, n, onRing };
    }
    this.print?.img.setPosition(x, y).setTint(refused ? 0xff5050 : 0xf4e8c9).setAlpha(refused ? 0.65 : 0.4);
  }

  clearPrint(): void {
    this.print?.img.destroy();
    this.print = undefined;
  }
}
