/**
 * What the player put down (DECISIONS.md, 2026-10-23): it lies on its tile until picked up again. One
 * picture a tile, the first thing of the pile by id, so the same save draws the same ground.
 */
import type * as Phaser from 'phaser';
import { DEFAULT_LOG_LIES, type Bundle, type LogLie, type PublicState } from '@game/kernel';
import { kitImage, layOnGround } from '../kitart';
import { T } from '../config';
import { logCentre } from '../fires';
import type { HaloThing } from '../ground-halo';

/** The thing a pick-up on this tile takes first, or undefined with nothing there. */
export function pileAt(state: PublicState, x: number, y: number): string | undefined {
  const pile = state.player.ground?.[`${x},${y}`];
  return pile ? Object.keys(pile).filter((id) => (pile[id] ?? 0) > 0).sort()[0] : undefined;
}

export class Piles {
  private readonly shown = new Map<string, { item: string; img: Phaser.GameObjects.Image }>();
  private readonly halos = new Map<string, HaloThing>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly b: Bundle,
    private readonly depth: number,
    private readonly fallback: string,
    private readonly seat?: (img: Phaser.GameObjects.Image) => void,
  ) {}

  itemAt(key: string): string | undefined {
    return this.shown.get(key)?.item;
  }

  appendHalos(things: HaloThing[]): void {
    for (const halo of this.halos.values()) things.push(halo);
  }

  /** The picture of what lies on a tile now. */
  pictureAt(key: string): Phaser.GameObjects.Image | undefined {
    return this.shown.get(key)?.img;
  }

  refresh(state: PublicState): void {
    const want = new Map<string, string>();
    for (const k of Object.keys(state.player.ground ?? {})) {
      // the stones lying here are the stone layer's (scenes/stones.ts): they show by count, in their sizes
      const id = Object.keys(state.player.ground?.[k] ?? {}).filter((i) => this.b.params.liftables[i]?.class !== 'hand' && (state.player.ground?.[k]?.[i] ?? 0) > 0).sort()[0];
      if (id) want.set(k, id);
    }
    for (const [k, v] of this.shown) {
      if (want.get(k) === v.item) continue;
      v.img.destroy();
      this.shown.delete(k);
      this.halos.delete(k);
    }
    for (const [k, item] of want) {
      if (this.shown.has(k)) continue;
      const def = this.b.items[item];
      const ref = def?.sprite ?? this.fallback;
      const [x, y] = k.split(',').map(Number) as [number, number];
      const img = kitImage(this.scene, (x + 0.5) * T, (y + 1) * T - 2, ref).setOrigin(0.5, 1).setDepth(this.depth);
      // what is lifted as it lies keeps its size from the ground to the hand (the stones); everything else is a find on the ground
      if (!Object.values(this.b.params.liftables).some((l) => l.sprite === ref)) layOnGround(img);
      img.setData('seatGroundOnly', true);
      this.seat?.(img);
      this.shown.set(k, { item, img });
      if (def?.tool || def?.weapon || def?.wear) this.halos.set(k, { image: img, rarity: def.rarity });
    }
  }
}

/** A ring draws the crossed picture at its painted foot. Open ground draws each log about its own centre. */
export type DrawLaid = (n: number, x: number, y: number, depth: number, onRing: boolean, turn?: number) => Phaser.GameObjects.Image | undefined;

export function drawFireLies(draw: DrawLaid, at: readonly [number, number], lies: readonly LogLie[], depth: number): Phaser.GameObjects.Image[] {
  const images: Phaser.GameObjects.Image[] = [];
  for (const [index, lie] of lies.entries()) {
    const image = draw(1, ...logCentre(at, lie, T), depth + index * 0.001, false, lie.turn);
    if (image) images.push(image);
  }
  return images;
}

export function logLiesKey(lies?: readonly LogLie[]): string {
  return lies?.map(({ x, y, turn }) => `${x},${y},${turn}`).join(';') ?? '';
}

export class FireLogs {
  private logs: Phaser.GameObjects.Image[] = [];
  private drawn?: string;
  private print?: { img: Phaser.GameObjects.Image; n: number; onRing: boolean; turn?: number };

  constructor(private readonly draw: DrawLaid, private readonly depth: number, private readonly seat?: (img: Phaser.GameObjects.Image) => void) {}

  refresh(pile: PublicState['player']['pile'], foot?: readonly [number, number]): void {
    const drawn = pile ? `${pile.at.join(',')}:${pile.logs.length}:${foot?.join(',') ?? ''}:${logLiesKey(pile.lie)}` : undefined;
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    for (const image of this.logs) image.destroy();
    this.logs = [];
    if (!pile) return;
    const n = Math.min(2, pile.logs.length);
    if (foot) {
      const image = this.draw(n, ...foot, this.depth, true);
      if (image) this.logs.push(image);
    } else {
      this.logs = drawFireLies(this.draw, pile.at, pile.lie ?? DEFAULT_LOG_LIES.slice(0, n), this.depth);
    }
    for (const image of this.logs) {
      image.setData('seatGroundOnly', true);
      this.seat?.(image);
    }
  }

  showPrint(lying: number, at: readonly [number, number], refused: boolean, foot?: readonly [number, number], lie?: LogLie): void {
    const n = foot ? Math.min(2, lying + 1) : 1;
    const onRing = foot !== undefined;
    const pose = lie ?? DEFAULT_LOG_LIES[Math.min(1, lying)]!;
    const turn = onRing ? undefined : pose.turn;
    const [x, y] = foot ?? logCentre(at, pose, T);
    if (this.print?.n !== n || this.print.onRing !== onRing || this.print.turn !== turn) {
      this.clearPrint();
      const img = this.draw(n, x, y, this.depth - 0.01, onRing, turn);
      this.print = img && { img, n, onRing, turn };
    }
    this.print?.img.setPosition(x, y).setTint(refused ? 0xff5050 : 0xf4e8c9).setAlpha(refused ? 0.65 : 0.4);
  }

  clearPrint(): void {
    this.print?.img.destroy();
    this.print = undefined;
  }
}
