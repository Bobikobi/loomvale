/**
 * Loose stones in the world (DECISIONS 2026-11-22, #831): the stones that lie on their tiles, by count (a lone stone, two or
 * three, a heap), and the flight of a thrown one. A small stone is its own drawing, a large one the item picture scaled (REUSE: the
 * existing stone), a heap of four or more small ones the kit's rubble heap,
 * the motion is code (stone-art.ts), the shadow is an ellipse under it. A stone that was just thrown is held back from its
 * resting tile until its flight ends, so the landing is seen and not announced.
 */
import type * as Phaser from 'phaser';
import { type Bundle, type PublicState, type Tile, isTorch, lyingAt, settled, stoneSpots } from '@game/kernel';
import { app } from '../app';
import { T } from '../config';
import type { CastLayer } from '../cast-layer';
import { kitRest } from '../cast';
import { baseOf, kitImage } from '../kitart';
import { stonePlacements, stoneSeatId } from '../kit-placement';
import { type AirTorch, LYING_TURN, torchImage } from './lying-torches';
import { unseatedKey } from '../painted-seat';
import { passesBefore, TAKE_MS, TAKE_RISE, takeAlpha, takeRise, takeShare } from '../take-flight';
import { ARMS_STONE_KIND, HAND_STONE_KIND, SMALL_STONE_SCALE, STONE_CENTRE, STONE_SCALE, type Throw, stoneMotion } from '../stone-art';

/** The ink of every shadow in the world (the cast layer's own). */
const INK = 0x1b1a2e;
const FLIGHT_SHADOW_DOWN = 1;
/** a thing taken passes just before or just behind the body that takes it (take-flight.ts passesBefore), on the body's own place in the depth order */
const TAKEN_BY = 0.02;
const MIDDLE = [0.5, 0.5] as const;

interface Shown {
  sig: string;
  kinds: readonly string[];
  images: Phaser.GameObjects.Image[];
}

export interface Held {
  key: string;
  kind: string;
  until: number;
}

interface Flying {
  image: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  torch: boolean;
  until: number;
  throwEv: Throw;
  motion: ReturnType<typeof stoneMotion>;
  start: number;
  touched: boolean;
  onTouch: (tile: Tile, sank: boolean) => void;
}

/** Who takes a thing: her drawn body, read every frame, so the thing comes to the hand of one who walks on. */
export type Taker = Pick<Phaser.GameObjects.Sprite, 'x' | 'y' | 'depth'>;

/** Where her hand and her chin are over the point she stands by, world px (take-flight.ts). */
export interface Reach {
  hand: number;
  chin: number;
}

/** A thing on its way to her, for the night's light: it is lit as one thing, by the light on the ground under it (painted-pool.ts AirBody). */
export interface TakenLit {
  image: Phaser.GameObjects.Image;
  ground: number;
  before: boolean;
}
const NONE_TAKEN: readonly TakenLit[] = [];

/** A lying thing on its way to the hand that took it (take-flight.ts). */
interface Taking {
  image: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  /** it burns: its flame and light go with it */
  torch: boolean;
  to: Taker;
  /** the hand's height over the point she stands by, world px */
  reach: number;
  /** it lay south of her, so it passes before her; else behind her */
  before: boolean;
  /** before her, the most its middle may rise over that point, world px: its top stays under her chin */
  most: number;
  /** the middle of the drawn thing as it lay, and the ground line under it */
  x: number;
  y: number;
  ground: number;
  turn: number;
  start: number;
  /** the act was taken: a burning thing stays at the hand until then, so its light never goes out between the ground and the hand */
  landed: boolean;
  done?: () => void;
}

/** The picture a loose stone is drawn from at a place (world units): on a painted land its copy in the painting's stone colours (painted-bark.ts), else its own. */
const skinAt = (ref: string, x: number, y: number): string => app.painted?.skinOf(ref, x, y) ?? ref;

const NO_TORCH: readonly AirTorch[] = [];
const isTorchFlight = (f: { torch: boolean }): boolean => f.torch;

export class StoneLayer {
  private readonly shown = new Map<string, Shown>();
  private readonly held: Held[] = [];
  private readonly flying: Flying[] = [];
  private readonly taking: Taking[] = [];
  private last?: { state: PublicState; tick: number };

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly b: Bundle,
    private readonly depth: number,
    /** the day and night shadow layer, when the scene has one: a stone on its tile casts from its round foot at the size it is shown (a heap of small ones sits in the ground, as the kit's rubble does) */
    private readonly cast?: CastLayer,
    private readonly seat?: (img: Phaser.GameObjects.Image) => void,
    /** takes up the seat the land was built with at a spot whose stone is not there */
    private readonly unseat?: (id: string) => void,
  ) {}

  /** How many casters were added or taken out since the layer was made (a stone's picture is made again only when its tile's pile changes: never per frame). */
  castChanges = 0;

  /** The tiles with a stone on them: the spots that still have theirs, and every tile where stones were set down or fell. */
  private tiles(state: PublicState): Set<string> {
    const keys = new Set<string>();
    const taken = state.player.stones?.taken ?? {};
    stoneSpots(this.b).forEach((s, i) => {
      if (!taken[i]) keys.add(`${s.x},${s.y}`);
    });
    for (const [k, pile] of Object.entries(state.player.ground ?? {})) if (Object.keys(pile).some((kind) => this.b.params.liftables[kind]?.class === 'hand')) keys.add(k);
    for (const k of Object.keys(state.player.stones?.placed ?? {})) keys.add(k);
    return keys;
  }

  /** Draws the stones as the state has them at `tick` (the returns that are due are already home), minus any still in the air. */
  refresh(state: PublicState, tick: number): void {
    this.last = { state, tick };
    const view = settled(this.b, state, tick);
    const want = new Map<string, string[]>();
    for (const k of this.tiles(view)) {
      const [x, y] = k.split(',').map(Number) as [number, number];
      const { placed, spot } = lyingAt(this.b, view, [x, y]);
      if (spot) placed[spot] = (placed[spot] ?? 0) + 1;
      for (const h of this.held) if (h.key === k) placed[h.kind] = Math.max(0, (placed[h.kind] ?? 0) - 1);
      const kinds = Object.keys(placed).sort((a, b) => Number(a === HAND_STONE_KIND) - Number(b === HAND_STONE_KIND) || (a < b ? -1 : a > b ? 1 : 0));
      const pile = kinds.flatMap((kind) => Array<string>(Math.min(placed[kind]!, 5)).fill(kind));
      if (pile.length > 0) want.set(k, pile);
    }
    for (const [k, v] of this.shown) {
      if (v.sig === want.get(k)?.join(',')) continue;
      for (const img of v.images) this.drop(img);
      this.shown.delete(k);
    }
    for (const [k, kinds] of want) {
      if (this.shown.has(k)) continue;
      const [x, y] = k.split(',').map(Number) as [number, number];
      const images = stonePlacements(this.b, x, y, kinds).map(({ id, ref, heap, x: px, y: py, originX, originY, scale }) => {
        const img = kitImage(this.scene, px, py, skinAt(ref, px, py)).setOrigin(originX, originY).setDepth(this.depth).setData('seatId', id);
        img.setScale(baseOf(img) * scale);
        if (this.cast) {
          this.cast.add(img, 'standing', 'drawn', false, heap ? kitRest(ref) : 'round', scale);
          this.castChanges++;
        }
        this.seat?.(img);
        return img;
      });
      this.shown.set(k, { sig: kinds.join(','), kinds, images });
    }
    if (this.unseat) for (const { x, y } of stoneSpots(this.b)) if (!this.shown.has(`${x},${y}`)) this.unseat(stoneSeatId(x, y));
  }

  /** Destroys a resting stone's picture and takes its shadow out of the cast layer first. */
  private drop(img: Phaser.GameObjects.Image): void {
    if (this.cast) {
      this.cast.remove(img);
      this.castChanges++;
    }
    img.destroy();
  }

  /**
   * Holds one stone of `kind` back from the tile `key` for `ms`: the tile shows the pile without it until the stone it lands
   * is seen to land (the flight below), then the tile is drawn again as it is.
   */
  hold(key: string, kind: string, now: number, ms: number): Held {
    const h: Held = { key, kind, until: now + ms };
    this.held.push(h);
    if (this.last) this.refresh(this.last.state, this.last.tick);
    return h;
  }

  /** Whether something of `kind` is still on its way to the tile `key`. */
  holds(key: string, kind: string): boolean {
    return this.held.some((h) => h.key === key && h.kind === kind);
  }

  /** Sets when a hold ends, once the flight it waits for has begun (`hold` with an endless time): the flight's start is the one clock. */
  holdUntil(h: Held, until: number): void {
    h.until = until;
  }

  /** The stones as they are drawn on a tile now, for a test or a check. */
  countAt(key: string): number {
    const v = this.shown.get(key);
    return v ? v.images.length : 0;
  }

  /** The picture of a `kind` that lies on a tile now, the one in front; `heap` when it is one picture of many stones, which stays as it is when one is taken. */
  pictureAt(key: string, kind: string): { image: Phaser.GameObjects.Image; heap: boolean } | undefined {
    const v = this.shown.get(key);
    const i = v ? v.kinds.lastIndexOf(kind) : -1;
    const image = v?.images[Math.min(i, v.images.length - 1)];
    return image && { image, heap: v!.images.length === 1 && i > 0 };
  }

  hitAt(key: string, offer: (image: Phaser.GameObjects.Image, kind: string) => boolean): { kind: string; image: Phaser.GameObjects.Image; heap: boolean } | undefined {
    const v = this.shown.get(key);
    if (!v) return;
    let hit;
    for (let i = 0; i < v.images.length; i++) {
      const image = v.images[i]!;
      const kind = v.kinds[i % v.kinds.length]!;
      if (offer(image, kind)) hit = { image, kind, heap: v.images.length === 1 && v.kinds.length > 1 };
    }
    return hit;
  }

  /**
   * A lying thing goes to the hand of `to` in a short flight. It is drawn from the picture `from` it lay as, at the same size; `kind` draws one
   * stone out of a heap instead; `top` tells how high a picture's drawn part reaches over its origin. The caller hides what lay there, and says when the act was taken (`landed`) or refused (`drop`).
   */
  take(from: Phaser.GameObjects.Image, to: Taker, reach: Reach, now: number, what: { kind?: string; item?: string; torch?: boolean; top?: (img: Phaser.GameObjects.Image) => number; done?: () => void } = {}): { landed(): void; drop(): void } {
    // a stone in its seat wears a picture with earth on it, made for that spot and gone with it: what flies wears the stone's own
    const image = what.kind === undefined ? kitImage(this.scene, 0, 0, skinAt(unseatedKey(from.texture.key), from.x, from.y), from.frame.name) : this.throwImage(what.kind);
    if (what.kind === undefined) image.setOrigin(...(what.item === HAND_STONE_KIND ? STONE_CENTRE.small : MIDDLE)).setScale(from.scaleX, from.scaleY).setFlipX(from.flipX);
    else image.setScale(baseOf(image) * SMALL_STONE_SCALE);
    const shadow = this.scene.add.ellipse(0, 0, Math.max(4, Math.min(10, image.displayWidth / 2)), 3, INK, 0.35);
    const ground = from.y + (1 - from.originY) * from.displayHeight;
    const before = passesBefore(ground, to.depth);
    const f: Taking = {
      image, shadow, torch: what.torch === true, to, reach: reach.hand, before, most: before && what.top ? reach.chin - what.top(image) : Infinity, start: now, landed: false, done: what.done,
      x: from.x + (image.originX - from.originX) * from.displayWidth,
      y: from.y + (image.originY - from.originY) * from.displayHeight,
      ground,
      turn: from.rotation,
    };
    this.taking.push(f);
    this.moveTaken(f, now);
    return {
      landed: () => { f.landed = true; },
      drop: () => {
        const i = this.taking.indexOf(f);
        if (i >= 0) this.endTake(i);
      },
    };
  }

  /** How long until all that flies to the hand is there, ms: 0 with nothing on its way. */
  takeLeft(now: number): number {
    let left = 0;
    for (const f of this.taking) left = Math.max(left, f.start + TAKE_MS - now);
    return left;
  }

  /** What flies to her now and is no light itself. Asked every frame of a night: with nothing on its way nothing is made. */
  takenLit(): readonly TakenLit[] {
    if (!this.taking.some((f) => !f.torch)) return NONE_TAKEN;
    return this.taking.filter((f) => !f.torch).map((f) => ({ image: f.image, ground: f.shadow.y - FLIGHT_SHADOW_DOWN, before: f.before }));
  }

  /** One frame of a thing on its way to the hand; true once it is there. */
  private moveTaken(f: Taking, now: number): boolean {
    const t = (now - f.start) / TAKE_MS;
    const way = takeShare(t);
    const x = f.x + (f.to.x - f.x) * way;
    const ground = f.ground + (f.to.y - f.ground) * way;
    const alpha = f.torch ? 1 : takeAlpha(t);
    const y = f.y + (f.to.y - f.reach - f.y) * way - TAKE_RISE * takeRise(t);
    f.image.setPosition(x, Math.max(y, f.to.y - f.most))
      .setRotation(f.turn * (1 - way)).setAlpha(alpha).setDepth(f.before ? Math.max(f.to.depth, f.ground) + TAKEN_BY : f.to.depth - TAKEN_BY);
    f.shadow.setPosition(x, ground + FLIGHT_SHADOW_DOWN).setAlpha(0.35 * (1 - 0.6 * way) * alpha).setDepth(Math.round(ground) + 1);
    return t >= 1 && (f.landed || !f.torch);
  }

  private endTake(i: number): void {
    const f = this.taking.splice(i, 1)[0]!;
    f.image.destroy();
    f.shadow.destroy();
    f.done?.();
  }

  /** The stone in the hand before it is thrown, if any: the picture and its size's share of the flying one. */
  private inHand?: { image: Phaser.GameObjects.Image; torch: boolean; until: number; footY: number; laid: boolean; behindBody: boolean };

  /**
   * Puts a stone in the figure's hand: drawn at `share` of its flying size, moved with `moveInHand` every frame until `letGo`
   * (the flight begins where it was let go). One at a time; a second takes the first's place.
   */
  takeInHand(kind: string, share = 1, until = Infinity): void {
    this.letGo();
    const image = this.throwImage(kind);
    const scale = baseOf(image) * (kind === ARMS_STONE_KIND ? STONE_SCALE.large : SMALL_STONE_SCALE) * share;
    image.setScale(scale);
    image.setVisible(false);
    this.inHand = { image, torch: isTorch(this.b, kind), until, footY: 0, laid: false, behindBody: false };
  }

  private throwImage(kind: string): Phaser.GameObjects.Image {
    if (isTorch(this.b, kind)) return torchImage(this.scene);
    const image = kitImage(this.scene, 0, 0, skinAt(this.b.params.liftables[kind]!.sprite, 0, 0));
    if (kind === ARMS_STONE_KIND) return image.setOrigin(...STONE_CENTRE.large);
    if (kind === HAND_STONE_KIND) return image.setOrigin(...STONE_CENTRE.small);
    return image.setOrigin(0.5);
  }

  /** Lays the object at the drawn hand. A torch behind the body can still show past its outline. */
  moveInHand(x: number, y: number, footY: number, hidden: boolean, bodyDepth: number): void {
    const h = this.inHand;
    if (!h) return;
    h.footY = footY;
    h.laid = true;
    h.behindBody = h.torch && hidden;
    const depth = h.torch ? bodyDepth + (hidden ? -0.01 : 0.01) : Math.round(footY + T / 2) + 2;
    h.image.setPosition(x, y).setVisible(h.torch || !hidden).setDepth(depth);
  }

  /** Whether a stone is in the hand. */
  get gripped(): boolean {
    return this.inHand !== undefined;
  }

  /** The hand opens: the picture goes (the flight, if there is one, draws its own). */
  letGo(): void {
    this.inHand?.image.destroy();
    this.inHand = undefined;
  }

  /** The burning torches in the throwing hand and in the air now: their flame and light go with them (lying-torches.ts). */
  inAir(tick: number): readonly AirTorch[] {
    const h = this.inHand;
    // asked every frame: with none thrown nothing is made
    const heldFlame = h?.torch && h.laid && tick < h.until;
    if (!heldFlame && !this.flying.some(isTorchFlight) && !this.taking.some(isTorchFlight)) return NO_TORCH;
    const out: AirTorch[] = [];
    if (heldFlame) out.push({ x: h.image.x, y: h.image.y, turn: h.image.rotation, ground: h.footY, share: 1, depth: h.image.depth, behindBody: h.behindBody });
    for (const f of this.flying) if (f.torch && tick < f.until) out.push({ x: f.image.x, y: f.image.y, turn: f.image.rotation, ground: f.shadow.y - FLIGHT_SHADOW_DOWN, share: f.image.alpha, depth: f.image.depth });
    for (const f of this.taking) if (f.torch) out.push({ x: f.image.x, y: f.image.y, turn: f.image.rotation, ground: f.shadow.y - FLIGHT_SHADOW_DOWN, share: 1, depth: f.image.depth });
    return out;
  }

  /** Starts the flight of a thrown stone from the hand; `onTouch` is told once, where it first comes down (a puff, a splash). */
  fly(throwEv: Throw & { kind: string; until?: number }, now: number, onTouch: (tile: Tile, sank: boolean) => void): void {
    const torch = isTorch(this.b, throwEv.kind);
    const motion = stoneMotion(torch ? { ...throwEv, restTurn: LYING_TURN } : throwEv);
    const image = this.throwImage(throwEv.kind);
    image.setData('scale', baseOf(image) * (throwEv.size === 'large' ? STONE_SCALE.large : SMALL_STONE_SCALE));
    const shadow = this.scene.add.ellipse(0, 0, 8, 4, INK, 0.35);
    this.flying.push({ image, shadow, torch, until: throwEv.until ?? Infinity, throwEv, motion, start: now, touched: false, onTouch });
    this.frame(now);
  }

  /** One frame: the stones in the air move, and a hold that has run out lets its stone be drawn where it landed. */
  frame(now: number): void {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i]!;
      const pose = f.motion.at(now - f.start);
      const px = pose.x * T;
      const ground = pose.y * T;
      const base = f.image.getData('scale') as number;
      f.image.setPosition(px, ground - pose.lift * T);
      f.image.setScale(base * pose.shrink);
      f.image.setRotation(pose.spin);
      f.image.setAlpha(pose.alpha);
      // the foot line of its tile, as a figure's depth is: a stone in the hand of the thrower on that tile is in front of the thrower
      f.image.setDepth(Math.round(ground + T / 2) + 2);
      // the shadow stays on the ground and thins as the stone rises
      const rise = Math.min(1, pose.lift / 1.2);
      f.shadow.setPosition(px, ground + FLIGHT_SHADOW_DOWN);
      f.shadow.setSize((f.throwEv.size === 'large' ? 11 : 6) * (1 - 0.35 * rise), f.throwEv.size === 'large' ? 5 : 3);
      f.shadow.setAlpha(0.35 * (1 - 0.6 * rise) * pose.alpha);
      f.shadow.setDepth(Math.round(ground) + 1);
      if (pose.touched && !f.touched) {
        f.touched = true;
        f.onTouch(f.throwEv.touch, f.throwEv.at === null);
      }
      if (pose.done) {
        f.image.destroy();
        f.shadow.destroy();
        this.flying.splice(i, 1);
      }
    }
    for (let i = this.taking.length - 1; i >= 0; i--) if (this.moveTaken(this.taking[i]!, now)) this.endTake(i);
    let freed = false;
    for (let i = this.held.length - 1; i >= 0; i--) {
      if (this.held[i]!.until > now) continue;
      this.held.splice(i, 1);
      freed = true;
    }
    if (freed && this.last) this.refresh(this.last.state, this.last.tick);
  }

  /** Whether a stone is still in the air. */
  get busy(): boolean {
    return this.flying.length > 0;
  }

  destroy(): void {
    this.letGo();
    for (const v of this.shown.values()) for (const img of v.images) this.drop(img);
    this.shown.clear();
    for (const f of this.flying) {
      f.image.destroy();
      f.shadow.destroy();
    }
    this.flying.length = 0;
    for (const f of this.taking) {
      f.image.destroy();
      f.shadow.destroy();
    }
    this.taking.length = 0;
    this.held.length = 0;
  }
}
