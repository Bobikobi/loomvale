/**
 * The halo of a thing that lies on the ground (the owner, 26.12 and 27.12): one soft band that hugs the thing's own outline, in the colour of its
 * rarity (`HALO_INK` where the mark needs its own ink, else `--ui-rarity-*`, ui/theme.css), shown when she is near and only as far as she can see the thing. A mark, not a light: an ordinary image just under the thing, so what
 * covers or darkens the thing (a tree, a wall, a bank of mist, the night) does the same to it, and it is no lamp in the light map. One exception (the owner, 26.12): where a tree's
 * crown or trunk hides the thing and she is close, the halo alone shows through the leaves, soft, and the thing stays behind them. One white picture a thing's picture and size,
 * made ahead of her coming (halo-pictures.ts) and never in the frame she comes near; the rarity is its tint alone.
 */
import type * as Phaser from 'phaser';
import { T } from './config';
import { HALO_ART } from './halo-picture';
import { HALO_PX, HaloPictures, haloKey } from './halo-pictures';
import { NIGHT_LAYERS } from './light';
import { MIST, MIST_CLEAR } from './mist-form';

/**
 * `wide`: the band, art px. `alpha`: at the outline, at its strongest. `full` and `gone`: tiles from her, centre to centre; the key takes a thing from any of the eight tiles round
 * her (1.41 at a corner). `seen`: the level of her own light's pool at which a thing is plainly seen at night. `through`: the share of the halo that shows through a tree's leaves,
 * whole up to `full` and gone `leaves` tiles past it. `throughNight`: that share in the dark, where the leaves are dark too: the band is about three times as bright as they are by day
 * and by night, so it reads as lying behind them.
 */
export const HALO = { wide: HALO_ART, alpha: 0.85, full: 1.5, gone: 3, seen: 0.25, through: 0.55, throughNight: 0.34, leaves: 0.5, dark: 0.45, past: 0.25 } as const;

/** where the mark needs another ink than the rarity's text colour: lighter than grass, and a yellow her torch's orange is not (a mark in the world, not the UI's palette) */
const HALO_INK: Readonly<Record<string, string>> = { uncommon: '#86ff9e', rare: '#55aaff', legendary: '#ffe83a' };
/** the kit's plants one gathers: a thing behind one shows its halo through the leaves, as behind a painted bush */
const GATHERED_PLANT = /props\/(bush|herb_plant|reeds)/;
/** Whether a node's picture lets a halo through its leaves: what an axe fells, and a bush, a herb or a reed. A stone, and whatever is no plant, hides it whole. */
export const letsHaloThrough = (node: { tool?: string; sprite: string } | undefined): boolean => node !== undefined && (node.tool === 'axe' || GATHERED_PLANT.test(node.sprite));

/** The nodes a halo shows through, listed once and again when one is added: a felled or picked one is the same sprite in another picture. */
export class HaloPlants<S> {
  private of = -1;
  private known: ReadonlySet<unknown> = new Set();
  list: readonly S[] = [];

  /** Lists them if they are not; true when it did. That goes over every node of the land, so its frame asks nothing else. */
  relist(nodes: ReadonlyMap<string, S>, through: (id: string) => boolean): boolean {
    if (this.of === nodes.size) return false;
    this.of = nodes.size;
    this.list = [...nodes].flatMap(([id, node]) => (through(id) ? [node] : []));
    this.known = new Set(this.list);
    return true;
  }

  has(node: unknown): boolean {
    return this.known.has(node);
  }
}

/** frames before the first halo is asked for or laid: the waking's own frames are full */
const WAKING = 30;

/** how often, at most, a thing's cover is asked again, ms, and how soon where the last answer waits for a picture to be read; over all things one is asked a frame at most */
const ASK = 500;
const AGAIN = 50;

/**
 * Where the halo lies by night: over the pool of her light, which lifts whatever lies under it far enough to make every ink read yellow, and under the painted fog. It stands
 * over the trees there too, so a thing a tree hides is given its share of the halo and no more, and a wall or a stone none.
 */
const OVER_NIGHT = NIGHT_LAYERS.pool + 0.45;

export interface Spot {
  /** tiles; a tile's middle is at its number and a half */
  x: number;
  y: number;
}

/** A thing on the ground that may be marked. */
export interface HaloThing {
  image: Phaser.GameObjects.Image;
  rarity?: string;
  /** where the key takes it from, when that is not where it is drawn (a pack's tile) */
  reach?: Spot;
  /** it goes for good when taken (a pack's drop): its baked picture goes with the last of its kind */
  passing?: boolean;
}

/** What hides a thing: the depth of the frontmost picture over it, and whether it is leaves and trunk alone (a halo shows through those) or a wall or stone. */
export interface Cover {
  depth: number;
  leaves: boolean;
}

export interface HaloSky {
  /** 0 by day, 1 at night */
  night: number;
  /** whether the valley's mist lies on this land */
  mist: boolean;
  /** how much the light she holds lights a point (world px), 0 to 1 */
  levelAt(x: number, y: number): number;
  /** how much any light the game holds lights it, hers, a fire's or a lamp's: asked for a thing within her reach alone */
  anyAt?(x: number, y: number): number;
  /** the clock, ms */
  now: number;
  /** what stands over a thing now (a tree is felled, another grows); undefined where nothing hides it, 'unread' where that waits, for a picture somebody is reading or the plants just listed (HaloPlants) */
  cover?(image: Phaser.GameObjects.Image): Cover | 'unread' | undefined;
}

const smooth = (from: number, to: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How near she is, `tiles` away: all of it where the key takes the thing, none from `gone` on. */
export const nearness = (tiles: number): number => 1 - smooth(HALO.full, HALO.gone, tiles);

/**
 * How clear of the valley's mist a thing `dx`, `dy` tiles from her lies: the hole round her as the mist's own program measures it (mist-form.ts `away`), whole to `MIST_CLEAR` and
 * none where the hole ends. A bank drifting over the thing covers the halo by being drawn over it, as it covers the thing.
 */
export function mistSeen(dx: number, dy: number): number {
  const away = Math.hypot(dx, (dy - MIST.hole.middle / 64) * MIST.hole.tall);
  return 1 - smooth(MIST_CLEAR, MIST.hole.to, away);
}

/** How far she is from a thing, tiles: from where it is drawn, or from where the key takes it when that is nearer. */
export function howFar(thing: Spot, her: Spot, reach?: Spot): number {
  const to = Math.hypot(thing.x - her.x, thing.y - her.y);
  return reach ? Math.min(to, Math.hypot(reach.x - her.x, reach.y - her.y)) : to;
}

/** How the dark takes over from the day, 0 to 1. */
const darkness = (night: number): number => smooth(0.25, 0.75, night);

/** How much of the halo shows through leaves that hide its thing, at `tiles` from her: soft when she is close, none from a little farther on, and weaker with the dark. */
export const throughShare = (tiles: number, night: number): number =>
  (HALO.through + (HALO.throughNight - HALO.through) * darkness(night)) * (1 - smooth(HALO.full, HALO.full + HALO.leaves, tiles));

/** The points asked whether a tree hides a thing: three rows of five over the middle of its picture, world px. */
export function coverPoints(x: number, y: number, w: number, h: number): [number, number][] {
  return [-0.25, 0, 0.25].flatMap((down) => [-0.3, -0.15, 0, 0.15, 0.3].map((across): [number, number] => [x + across * w, y + down * h]));
}

/**
 * How much of the halo of an open thing is drawn over the night's pool: by the night's own course, and none where her picture covers the thing (from a quarter tile over her
 * body's point to 0.7 tiles under it: her sole stands 0.6 tiles under that point), where it would be drawn across her. Smooth in both, so a halo never jumps as she walks past.
 */
export function liftShare(thing: Spot, her: Spot, night: number): number {
  const north = her.y - thing.y;
  const covered = (1 - smooth(0.45, 0.75, Math.abs(thing.x - her.x))) * smooth(-0.95, -0.7, north) * (1 - smooth(0.25, 0.55, north));
  return darkness(night) * (1 - covered);
}

/**
 * How much of the halo shows, 0 to 1: nearness, times what she can see of the thing through the mist and in the dark. By night her own light decides, except close to her: a thing
 * within `HALO.full` tiles is marked in every direction, weaker (`HALO.dark`) where no light falls on it, so it does not shine in the dark.
 */
export function haloStrength(thing: Spot, her: Spot, sky: HaloSky, reach?: Spot): number {
  const dx = thing.x - her.x;
  const dy = thing.y - her.y;
  const far = howFar(thing, her, reach);
  const near = nearness(far);
  if (near === 0) return 0;
  const clear = sky.mist ? mistSeen(dx, dy) : 1;
  if (clear === 0) return 0;
  return near * clear * (sky.night > 0 ? 1 - sky.night + sky.night * nightSeen(thing, far, sky) : 1);
}

function nightSeen(thing: Spot, far: number, sky: HaloSky): number {
  const own = smooth(0, HALO.seen, sky.levelAt(thing.x * T, thing.y * T));
  const close = 1 - smooth(HALO.full, HALO.full + HALO.past, far);
  if (close === 0 || own === 1) return own;
  const any = Math.max(own, sky.anyAt ? smooth(0, HALO.seen, sky.anyAt(thing.x * T, thing.y * T)) : 0);
  return Math.max(own, close * (HALO.dark + (1 - HALO.dark) * any));
}

interface Layer {
  halo: Phaser.GameObjects.Image;
  alpha: number;
  depth?: number;
}

interface Shown {
  /** under the thing; none until its picture is here and she is near */
  under?: Layer;
  /** over the tree that hides the thing, or over the night's pool; made when one is first needed */
  over?: Layer;
  /** what hides it, by the last answer; whether there was one, and when it is asked next, ms */
  cover?: Cover;
  answered: boolean;
  due: number;
  key: string;
  ink: number;
  frame: number;
}

/** A CSS colour as a tint, white for anything but a hex one. The build's minifier writes `#55aaff` as `#5af`, so both lengths are read. */
export function tintOf(colour: string): number {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(colour.trim())?.[1];
  if (!hex) return 0xffffff;
  return Number.parseInt(hex.length === 3 ? hex.replace(/./g, '$&$&') : hex, 16);
}

export class GroundHalos {
  private readonly shown = new Map<Phaser.GameObjects.Image, Shown>();
  /** drops that wear each picture of a pack's thing */
  private readonly worn = new Map<string, number>();
  private readonly pictures: HaloPictures;
  private readonly tints = new Map<string, number>();
  private frames = 0;

  constructor(private readonly scene: Phaser.Scene) {
    this.pictures = new HaloPictures(scene);
  }

  /**
   * One frame: each thing's halo at its strength now; whatever is no longer listed goes out. A thing's picture is asked for as soon as it is listed, near or not. A frame does
   * one thing that costs: it sends for a picture, lays one that is back, or asks what hides a thing; none of them right after a picture was handed to the worker.
   */
  frame(things: readonly HaloThing[], her: Spot, sky: HaloSky): void {
    this.frames++;
    const awake = this.frames > WAKING;
    let laid = false;
    const busy = awake && this.pictures.step();
    let next: { entry: Shown; image: Phaser.GameObjects.Image } | undefined;
    for (const thing of things) {
      const { image, reach } = thing;
      const at = { x: image.x / T, y: image.y / T };
      const strength = image.visible && image.alpha > 0 ? haloStrength(at, her, sky, reach) : 0;
      const entry = this.shown.get(image) ?? (awake ? this.meet(thing) : undefined);
      if (!entry) continue;
      entry.frame = this.frames;
      if (!entry.under) {
        if (strength === 0 || laid || !this.pictures.has(entry.key)) continue;
        entry.under = this.layer(image, entry.key, entry.ink);
        laid = true;
      }
      const far = howFar(at, her, reach);
      // over the pool the halo lies over whatever stands on the land, so what hides its thing is asked for as far as the halo shows at all
      const up = liftShare(at, her, sky.night);
      if (!busy && sky.cover && strength > 0 && far <= (up > 0 ? HALO.gone : HALO.full + HALO.leaves) && sky.now >= entry.due && (!next || entry.due < next.entry.due)) next = { entry, image };
      const full = strength * image.alpha * HALO.alpha;
      const cover = entry.cover;
      // By night the pool lifts whatever lies under it until every ink reads yellow, so there the under layer goes out: the halo shows over the pool or not at all. It is
      // lifted only once it has been asked about.
      const dark = darkness(sky.night);
      const lift = cover || (sky.cover && !entry.answered) ? 0 : up;
      const top = cover ? (cover.leaves ? full * throughShare(far, sky.night) : 0) : full * lift;
      this.show(entry.under, full * (1 - dark), image, image.depth - 0.05);
      if (top > 0) entry.over ??= this.layer(image, entry.key, entry.ink);
      if (entry.over) this.show(entry.over, top, image, cover && up < 0.5 ? cover.depth + 0.01 : OVER_NIGHT);
    }
    // the one that has waited longest, so a thing with bodies walking over it never keeps the others waiting; the answer shows from the next frame on
    if (next) this.ask(next.entry, next.image, sky);
    for (const [image, entry] of this.shown) {
      if (entry.frame === this.frames || !entry.under) continue;
      this.show(entry.under, 0, image, 0);
      if (entry.over) this.show(entry.over, 0, image, 0);
    }
  }

  /**
   * How openly a thing lies, 0 to 1: none while something stands over it, or before that was asked, else what her own picture leaves of it. For a mark drawn over everything
   * (the lit edge, lain.ts).
   */
  open(image: Phaser.GameObjects.Image, her: Spot): number {
    const entry = this.shown.get(image);
    if (!entry || !entry.answered || entry.cover) return 0;
    return liftShare({ x: image.x / T, y: image.y / T }, her, 1);
  }

  private ask(entry: Shown, image: Phaser.GameObjects.Image, sky: HaloSky): void {
    const cover = sky.cover!(image);
    entry.due = sky.now + (cover === 'unread' ? AGAIN : ASK);
    if (cover === 'unread') return;
    entry.cover = cover;
    entry.answered = true;
  }

  /** Sets a layer only when its strength has moved by a step that can be seen. */
  private show(layer: Layer, strength: number, image: Phaser.GameObjects.Image, depth: number): void {
    const alpha = Math.round(strength * 64) / 64;
    if (alpha === layer.alpha && (alpha === 0 || depth === layer.depth)) return;
    layer.alpha = alpha;
    layer.depth = depth;
    layer.halo.setAlpha(alpha);
    if (alpha > 0) layer.halo.setPosition(image.x, image.y).setRotation(image.rotation).setDepth(depth);
  }

  private layer(image: Phaser.GameObjects.Image, key: string, tint: number): Layer {
    return { halo: this.scene.add.image(image.x, image.y, key).setScale(1 / HALO_PX).setTint(tint).setAlpha(0), alpha: 0 };
  }

  /** A thing seen on the ground for the first time: its picture is asked for, and goes with the last drop that wears it. */
  private meet({ image, rarity, passing }: HaloThing): Shown {
    const wears = haloKey(image);
    const { key } = wears;
    const entry: Shown = { answered: false, due: 0, key, ink: this.ink(rarity ?? 'common'), frame: this.frames };
    this.shown.set(image, entry);
    if (passing) this.worn.set(key, (this.worn.get(key) ?? 0) + 1);
    image.once('destroy', () => {
      entry.under?.halo.destroy();
      entry.over?.halo.destroy();
      this.shown.delete(image);
      if (!passing) return;
      const left = this.worn.get(key)! - 1;
      if (left > 0) this.worn.set(key, left);
      else {
        this.worn.delete(key);
        this.pictures.drop(key);
      }
    });
    this.pictures.want(image, wears);
    return entry;
  }

  private ink(rarity: string): number {
    let tint = this.tints.get(rarity);
    if (tint === undefined) {
      this.tints.set(rarity, (tint = tintOf(HALO_INK[rarity] ?? getComputedStyle(document.documentElement).getPropertyValue(`--ui-rarity-${rarity}`))));
    }
    return tint;
  }
}
