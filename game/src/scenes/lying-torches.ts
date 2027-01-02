/**
 * The thrown torch from the hand to the ground (DECISIONS.md, 2026-11-12): one picture of a torch alone (props/torch), turned by
 * code, with its own small flame sheet at its head. It burns the whole way: in the throwing hand and in the air
 * (stones.ts moves the stick, `inAir`) and where it lies. The light goes where the camp fire's goes: a painted land's pool
 * lights (world.ts placeNightPools: last in the list, by night only), the light layer's lights on the pixel land.
 */
import type * as Phaser from 'phaser';
import { type LyingTorch, type PublicState, lyingTorches } from '@game/kernel';
import { T } from '../config';
import { TORCH_FLAME_FRAMES, TORCH_FLAME_MS } from '../held-torch';
import { baseOf, kitImage, kitSprite } from '../kitart';
import type { Light, LightLayer } from '../light-layer';
import type { PoolLight } from '../painted-pool';

const KIT = 'core/base-kit:';
/** a torch on the ground lies on its side, its head to the right (the flight ends in the same turn, stones.ts) */
export const LYING_TURN = Math.PI / 2;
/** from the picture's middle to the middle of the torch's head along the stick, and from there up to the flame's foot (it stands on the head and leaves it to be seen), art px */
const HEAD = 4;
const SEAT = 1.5;

/**
 * The torch alone, of one size for every race: as long as the one in the hand is on the screen, so it keeps its size as it is thrown (#874). The night's pool never takes it as
 * a body (world.ts kitCasters): the light it would answer is its own, and the pool reads a frame upright, so a torch that lies or turns threw the shadow of one that stands.
 */
export const TORCH_SHEET = `${KIT}props/torch`;
/** its flame: the hand's flame sheets are drawn at the figure's fit, this one at the land's own art px */
export const TORCH_FLAME_SHEET = `${KIT}props/torch_flame_10`;
/** A torch off the hand and its flame are the light itself: the night's pool never lists them as a body, or each step of the loop would lay the shadows of every light near it again. */
export const isTorchLight = (sheet: string): boolean => sheet === TORCH_SHEET || sheet === TORCH_FLAME_SHEET;

/** a lying torch's shadow: as long as the stick and low, world px */
const SHADOW = [4.5, 1.5] as const;
const INK = 0x1b1a2e;

/** The torch alone, unlit, upright, held about its middle. */
export const torchImage = (scene: Phaser.Scene): Phaser.GameObjects.Image => kitImage(scene, 0, 0, TORCH_SHEET).setOrigin(0.5);

/** Where the foot of the flame stands for a torch whose middle is at x, y, turned by `turn`: over the head whichever way it points, for a flame always rises. */
export function flameFoot(x: number, y: number, turn: number, scale: number): { x: number; y: number } {
  return { x: x + Math.sin(turn) * HEAD * scale, y: y - (Math.cos(turn) * HEAD + SEAT) * scale };
}

/** A burning torch that is not on the ground: in the throwing hand, or flying. World px. */
export interface AirTorch {
  x: number;
  y: number;
  turn: number;
  /** the ground line under it */
  ground: number;
  /** 1 while it burns, falling to 0 as it goes under water */
  share: number;
  /** where its stick is drawn: the flame stands just over it */
  depth: number;
  /** the figure covers the part of the torch and flame within its outline */
  behindBody?: boolean;
}

interface Shown {
  stick?: Phaser.GameObjects.Image;
  /** its shadow on the ground, along the stick */
  shadow?: Phaser.GameObjects.Ellipse;
  flame?: Phaser.GameObjects.Sprite;
  light?: Light;
  pool: PoolLight;
  /** where its flame stands among the figures and the trees while no night lies over the land */
  depth: number;
  behindBody?: boolean;
}

export class LyingTorches {
  private readonly shown = new Map<string, Shown>();
  /** lights the layer already holds and no torch uses now: it keeps every light it is given, so they are used again */
  private readonly spare: Light[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly depth: number,
    private readonly layer: LightLayer | undefined,
    private readonly painted: boolean,
  ) {}

  /** the torch on its way to the hand that takes it: `air` tells of it, and it lies no more */
  private taken?: string;

  /** The stick of the torch `id` as it lies, for its flight to the hand. */
  pictureOf(id: string): Phaser.GameObjects.Image | undefined {
    return this.shown.get(id)?.stick;
  }

  /** Names the torch that is being taken up, or none once the act is answered. */
  take(id: string | undefined): void {
    this.taken = id;
  }

  /** The flame and the light of a torch, with its stick where nobody else draws it (the ground). */
  private burn(seed: number, stick?: Phaser.GameObjects.Image): Shown {
    const flame = this.scene.textures.exists(TORCH_FLAME_SHEET) ? kitSprite(this.scene, 0, 0, TORCH_FLAME_SHEET, 0).setOrigin(0.5, 1) : undefined;
    const at = { kind: 'fire' as const, x: 0, y: 0 };
    const spare = this.spare.pop();
    const light = spare ? Object.assign(spare, at, { on: true }) : this.layer?.add({ ...at, ...(this.painted && { ground: false }) });
    return { stick, flame, light, pool: { x: 0, y: 0, kind: 'torch', seed }, depth: 0 };
  }

  /** Lays a torch's flame and light at the foot of its flame; `ground` is the line its pool lies on. */
  private lay(v: Shown, foot: { x: number; y: number }, ground: number, share: number): void {
    v.flame?.setPosition(foot.x, foot.y).setAlpha(share);
    if (v.light) Object.assign(v.light, foot);
    Object.assign(v.pool, { x: foot.x, y: ground, share, high: ground > foot.y ? ground - foot.y : undefined });
  }

  /** One frame: what burns at `tick` and has landed is drawn on the ground, what `air` tells burns in the hand or in the air, the rest is gone. `over` is where a fire's flame stands over the night, none by day: then each stands at its own ground, so what is before it covers it. */
  frame(state: PublicState, tick: number, time: number, over: number | undefined, landed: (torch: LyingTorch) => boolean, air: readonly AirTorch[] = []): void {
    if (state.player.torches === undefined && this.shown.size === 0 && air.length === 0) return;
    const burning = lyingTorches(state, tick);
    // `landed` knows a tile and a kind; of two on one tile only the newest can still be flying
    const newest = (torch: LyingTorch) => !burning.some((o) => o.lit > torch.lit && o.at[0] === torch.at[0] && o.at[1] === torch.at[1]);
    const flying = burning.filter((torch) => !landed(torch) && newest(torch));
    const want = new Set<string>();
    for (const torch of burning) {
      if (flying.includes(torch) || torch.id === this.taken) continue;
      want.add(torch.id);
      if (this.shown.has(torch.id)) continue;
      // half an art px off the tile's middle: the picture is an odd number of px wide, so its pixels fall on the land's
      const half = T / 128;
      const x = (torch.at[0] + 0.5) * T - half;
      const y = (torch.at[1] + 0.5) * T - half;
      const stick = torchImage(this.scene).setPosition(x, y).setRotation(LYING_TURN).setDepth(this.depth);
      const v = this.burn(seedOf(torch), stick);
      v.shadow = this.scene.add.ellipse(x, y + 0.5, SHADOW[0], SHADOW[1], INK, 0.35).setDepth(this.depth - 0.01);
      const foot = flameFoot(x, y, LYING_TURN, baseOf(stick));
      this.lay(v, foot, foot.y, 1);
      v.depth = y + half;
      this.shown.set(torch.id, v);
    }
    air.forEach((at, i) => {
      const id = `air:${i}`;
      want.add(id);
      let v = this.shown.get(id);
      // the flicker of the one it will be on the ground, so its light does not jump as it lands
      if (!v) this.shown.set(id, (v = this.burn(flying[i] ? seedOf(flying[i]!) : 101)));
      this.lay(v, flameFoot(at.x, at.y, at.turn, T / 64), at.ground, at.share);
      v.behindBody = at.behindBody;
      v.depth = at.depth + 0.001;
    });
    for (const [id, v] of this.shown) {
      if (!want.has(id)) this.remove(id, v);
      else v.flame?.setFrame(Math.floor(time / TORCH_FLAME_MS + v.pool.seed!) % TORCH_FLAME_FRAMES).setDepth(v.behindBody ? v.depth : over ?? v.depth);
    }
  }

  /** Whether any torch is drawn now. */
  get any(): boolean {
    return this.shown.size > 0;
  }

  /** Their lights for a painted land's pool: the torch's own row, which follows the night by itself. Copies: the pool compares this frame's with the last's. */
  poolLights(): PoolLight[] {
    return [...this.shown.values()].map((v) => ({ ...v.pool }));
  }

  private remove(id: string, v: Shown): void {
    v.stick?.destroy();
    v.shadow?.destroy();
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

const seedOf = (torch: LyingTorch): number => 101 + (torch.lit % 97);
