/**
 * What the player put down (DECISIONS.md, 2026-10-23): it lies on its tile until picked up again. One
 * picture a tile, the first thing of the pile by id, so the same save draws the same ground.
 */
import type * as Phaser from 'phaser';
import { type Bundle, type PublicState, type Tile, groundKey, takeFrom } from '@game/kernel';
import { kitImage, layOnGround } from '../kitart';
import { T } from '../config';

/** The thing a pick-up on this tile takes first, or undefined with nothing there. */
export function pileAt(state: PublicState, x: number, y: number): string | undefined {
  return pileItems(state, `${x},${y}`)[0];
}

function pileItems(state: PublicState, key: string): string[] {
  const pile = state.player.ground?.[key];
  return pile ? Object.keys(pile).filter((id) => (pile[id] ?? 0) > 0).sort() : [];
}

/** The items this tile can give to a pickup made from at, in the pile's usual id order. */
export function pilesInReach(b: Bundle, state: PublicState, at: Tile, tile: Tile): string[] {
  const key = groundKey(tile);
  return pileItems(state, key).filter((item) => {
    const from = takeFrom(b, state, at, item, 'pickup');
    return from !== undefined && groundKey(from) === key;
  });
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
