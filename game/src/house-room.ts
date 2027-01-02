/**
 * A character's own house, drawn from its painting (game/painted/rooms/<sheet>.json and .png, cut from the approved picture): the room's own picture, the light of its window over it, and the
 * pieces that stand before a person as pictures of one sheet, sorted by their feet. Every object of the room is a row of the data (`objects`), whether it is drawn apart or lies in the room's picture.
 * room-house.ts holds the walk map and what each piece offers; scenes/room.ts walks the player and lays the night over it.
 */
import type * as Phaser from 'phaser';
import { type RoomBox, type RoomGlow, type RoomLight, type Share, doorPool, roomGlow, stairsPool, windowPool } from './room-shade';
import { CELL, type House } from './room-house';
import type { FlameAir, RoomHaze } from './room-air';
import { type Beam, DROPS, MOTES, type Pane, type PaneInk, type PanePoint, type WindowLook, dropAt, moteAt } from './room-window';
import { type RoomStrike, STRIKE, laidOver } from './room-strike';
import { CANDLE_SIZE, CandleFlame, HEARTH_FIELD, HearthFlame } from './room-flames';
import { type WindowMist, mistPicture } from './room-mist';
import type { Wood } from './room-burn';

type Rect = readonly [x: number, y: number, w: number, h: number];
type Spot = readonly [x: number, y: number];

/** One object of the room: `frame` is its place in the sheet (inside its host's frame when it stands on one, `on`), `at` its corner in the room's picture, both in art pixels. */
export interface RoomObject {
  id: string;
  name: string;
  at: Spot;
  frame: Rect;
  foot: Spot;
  /** nothing is drawn behind it: it is never taken, moved or pushed (room-house.ts `fixed`) */
  fixed: boolean;
  on?: string;
  /** how high it stands, art px, where its picture shows its top too (a bed, a table, a wall seen from above); 0: it lies flat and throws no shade. Left out, its picture's own height */
  tall?: number;
  /** what kind of body it is, for how the flames light it (tools/src/room-light/form.ts). Left out, it is as flat as it is painted. `mouth`: the opening of a round one: its row, half its width and half its depth */
  form?: 'round' | 'iron' | 'box' | 'seat' | 'bed' | 'pan' | 'post' | 'stone' | 'logs' | 'balls' | 'rod' | 'soft';
  /** how much light a thing keeps as a whole beside what its form gives it, and how far its light and dark sides stand apart: 1 and 1 when left out. For things that stand close and keep light off each other */
  strength?: readonly [level: number, depth: number];
  mouth?: readonly [row: number, across: number, deep: number];
  from: string;
}

/** How far from a flame the full light holds by night and how far it reaches, in room units; `at` (art pixels) where it falls beside the flame and not on it. */
export interface FlameLight {
  at?: Spot;
  heart: number;
  reach: number;
}

/** A glow of a flame, `r` room units wide: how strongly it brightens what stands by it, and its colour where it is not the flames' own yellow. */
export interface FlameGlow {
  at?: Spot;
  r: number;
  strength: number;
  of?: Share;
}

/** What a flame of the sheet lights by night; what is not written is the kind's own (`FLAMES`). */
interface Flame {
  light?: FlameLight;
  glow?: FlameGlow[];
  air?: FlameAir;
}

/** An open fire drawn by its state (room-lit.ts), art px: the box it may fill, the middle of its bed, how tall it stands over it with one log's strength and half as wide as it is; and the logs in it by the clock (room-burn.ts `woodAt`). */
export interface OpenFire { box: Rect; foot: Spot; tall: number; wide: number; wood: Wood }

export interface RoomSheet {
  format: 1;
  id: string;
  /** art pixels to a room unit */
  px: number;
  size: Spot;
  /** the room's inside corner in its picture */
  inside: Spot;
  room: Rect;
  daylight: { frame: Rect; at: Spot };
  /** `flat`: it lies on the floor, under every foot */
  stand: { id: string; at: Spot; frame: Rect; foot: number; flat?: true }[];
  /** `mist`: this window mists over in a cold rain while the fire burns (room-mist.ts) */
  window: { on: string; at: Spot; panes: Pane[]; glass: Rect; veil: Rect; drop: Rect; mist?: WindowMist };
  /** the shaft of sun in the room's air, from the window down to its patch: one still picture, added, and one mote of the dust that hangs in it. Both show as far as the sun comes in */
  shaft?: { frame: Rect; at: Spot; mote: Rect; beam: Beam };
  /** `stand`: the lantern is a piece of its own that stands before a person; without it, it hangs in the room's picture */
  lantern?: Flame & { on: string; stand?: string; at: Spot; lit: Rect };
  /** `wax`: the whole candle, where the picture of its stand leaves it out above the edge, so spent wax uncovers what is behind */
  candles: (Flame & { on: string; stand: string; at: Spot; frame: Rect; wax?: Rect })[];
  /** `breath`: how large the flame of each frame is, 0 the smallest to 1, as measured on the frames: its glow follows it. `next`: the frames each one may turn into, all near it in size and shape. `embers`: the glowing wood of an open hearth in patches, its own pixels cut out of the approved picture; a closed stove shows none. `spark`: an open hearth lets one spark go now and then, from the flame's edge (art px), so far up and aside; a closed stove lets none `floor`: the middle of the fire on the floor, where every shadow of the room falls away from */
  fire: Flame & { on: string; live?: true; open?: OpenFire; at: Spot; floor: Spot; frames: Rect[]; breath: number[]; next: number[][]; embers?: { at: Spot; frame: Rect }[]; spark?: { frame: Rect; from: Spot; rise: number; drift: number }; always: true };
  /** the pot over the fire: its belly (`round`) and the soup down in it (`soup`) as ovals, for a lit room; the middle of its mouth, where its steam comes out, and what the haze leaves dark, the pot and one who always stands by the flame, as ovals [x, y, half width, half height, and how much of its own dark it keeps where that is not the pot's]; `on`: the piece it stands with; `steam`: how much its steam shows beside the common pot's (over bright wood it needs more); `keeps`: how much of its own dark it keeps under the haze, all of it if not said */
  pot?: { on?: string; round?: readonly [x: number, y: number, wide: number, high: number]; soup?: readonly [x: number, y: number, wide: number, high: number]; at: Spot; spare: (readonly [x: number, y: number, wide: number, high: number, keeps?: number])[]; steam?: number; keeps?: number };
  /** what throws a shadow of the fire on the floor: its foot, how wide and how high it is, and how dark its shadow is beside a person's (room-air.ts) */
  throws?: { id: string; at: Spot; wide: number; tall: number; most: number }[];
  /** what no shadow of the floor lies on, as parts of the room's own picture laid over the shadows again: the wall, the beams, what stands in the picture */
  cover?: Rect[];
  /** where a speck hangs in the light of a flame at night */
  specks?: Spot[];
  /** where its pictures come from; a row's `from` names one */
  sources: Readonly<Record<string, string>>;
  objects: RoomObject[];
  /** parts of the room's own walls that stand out from them and have a form as an object has: the grey stones in a box */
  stones?: { id: string; at: Spot; size: Spot }[];
  /** `soft`: the near-black ring drawn round each thing is laid in the thing's own darker colour, in `<id>.formed.png` alone. Without this row it stays as it was painted */
  outline?: 'soft';
  /** where the things lit by their own form lie in `<id>.formed.png` (the sheet itself with these pictures under it, loaded in its place by a lit house), full size; the numbers as in `light`. `of`: the rows and the sheet they were worked out from */
  formed?: { of: string; frames: Readonly<Record<string, readonly [x: number, y: number, w: number, h: number, atX: number, atY: number]>> };
  /** the pictures of the room's light and shades (room-lit.ts), worked out from all of the above by tools/src/room-light: each one's place in `<id>.light.png` and its corner in the room's picture. `of`: the sheet they were worked out from. `wall`: the art px row where the back wall meets the floor */
  light?: { of: string; wall: number; frames: Readonly<Record<string, readonly [x: number, y: number, w: number, h: number, atX: number, atY: number]>> };
}

/** The texture and the data of a house's sheet, by its name. */
export const houseKey = (sheet: string): string => `house:${sheet}`;
export const houseUrl = (sheet: string, ext: 'png' | 'json'): string => `painted/rooms/${sheet}.${ext}`;

/** Under every piece: the picture, then the two added lights, then the glass. All of them lie behind whoever is in the room. */
const DEPTH = { room: 0, flat: 0.5, day: 1, glass: 1.5, veil: 1.51, mist: 1.515, drop: 1.52, lantern: 1.6 } as const;
/** The shaft and its dust hang in the air before everything in the room, side by side so that they are one draw, under the night (room-shade.ts SHADE_DEPTH). */
const AIR_DEPTH = { shaft: 4000, dust: 4000.1 } as const;
/** How far a whole stroke in the panes lights the mist on them: a little of its own grey stays, so it is still seen. */
const MIST_LIT = 0.7;
/** The fire's own pace, as the camp fire's. */
const FIRE_MS = 75;

/** A number of 0 to 1 a count draws for itself, the same every time. */
const drawOf = (n: number): number => Math.abs(Math.sin(n * 12.9898 + 4.1) * 43758.5453) % 1;

/** The frame the flame turns into at a step: one of those near the frame it shows, drawn anew each time, and not the one it has just come from, so no round is seen and nothing jumps. */
export function nextFlame(near: readonly number[], was: number, step: number): number {
  const i = Math.floor(drawOf(step) * near.length);
  return near[i] === was && near.length > 1 ? near[(i + 1) % near.length]! : near[i]!;
}

/** The glow's own step toward the flame that is drawn: half the way, so the light follows the flame and never jumps with it. */
export const breathTo = (now: number, drawn: number): number => now + (drawn - now) / 2;

/** How hot a patch of embers is at a time, 0 to 1: it swells and sinks slowly, each patch at a pace of its own that no other shares. */
export function emberAt(i: number, ms: number): number {
  const slow = Math.sin(ms / (1450 + 230 * i) + i * 2.4);
  const quick = Math.sin(ms / (610 + 70 * ((i * 3) % 7)) + i * 4.1);
  return Math.min(1, Math.max(0, 0.58 + 0.4 * slow + 0.17 * quick));
}

/** What an ember keeps of its drawn colour from cool to hot: hot it is as it was painted, and it cools to a dark red. A few steps, so its tint is written only when it is another one. */
const EMBER = { steps: 24, cool: [0.6, 0.38, 0.36] } as const;
const EMBER_TINTS = Array.from({ length: EMBER.steps + 1 }, (_, n) => EMBER.cool.reduce((t, c) => t * 256 + Math.round(255 * (c + (1 - c) * (n / EMBER.steps))), 0));
export const emberTint = (heat: number): number => EMBER_TINTS[Math.round(heat * EMBER.steps)]!;

/** A spark's turn, how long one lives in it, ms, and the share of the turns that have one. */
const SPARK = { every: 3_100, life: 650, share: 0.45, tints: [0xffe08a, 0xffa040, 0xc8501e] } as const;

/** The hearth's one spark at a time, written into `out`: how far it has gone (0 to 1), its sway and how much of it shows; nothing in most turns. The time is all it reads. */
export function sparkAt(ms: number, out: { t: number; sway: number; a: number }): void {
  const turn = Math.floor(ms / SPARK.every);
  // each turn draws for itself whether it has one, and when
  const draw = drawOf(turn);
  const t = (ms - turn * SPARK.every - draw * (SPARK.every - SPARK.life)) / SPARK.life;
  const lives = (draw * 7.3) % 1 < SPARK.share && t >= 0 && t < 1;
  out.t = lives ? t : 0;
  out.sway = lives ? 2 * Math.sin(t * 7 + turn) : 0;
  out.a = lives ? Math.min(1, 1.6 * (1 - t)) : 0;
}

/** The room's picture in room units, whole. */
export function pictureBox(d: Pick<RoomSheet, 'px' | 'size' | 'inside'>): RoomBox {
  return { x: -d.inside[0] / d.px, y: -d.inside[1] / d.px, w: d.size[0] / d.px, h: d.size[1] / d.px };
}

/** A place in the picture, in room units. */
const unit = (d: Pick<RoomSheet, 'px' | 'inside'>, x: number, y: number): { x: number; y: number } => ({ x: (x - d.inside[0]) / d.px, y: (y - d.inside[1]) / d.px });

/** What the sheet leaves unwritten: an open hearth's, a lantern's and a candle's own light, glow and haze, in room units. */
const FLAMES = {
  fire: { light: { heart: 12, reach: 68 }, glow: [{ r: 50, strength: 0.86 }], air: { wide: 27, up: 32, down: 13, lift: 7.5, strength: 0.4, of: [1, 0.6, 0.27] } },
  lantern: { light: { heart: 5, reach: 46 }, glow: [{ r: 14, strength: 0.5 }], air: { wide: 14, up: 14, down: 14, strength: 0.3, of: [1, 0.66, 0.28] } },
  candle: { light: { heart: 3, reach: 24 }, glow: [{ r: 14, strength: 0.4 }], air: { wide: 11, up: 12, down: 8, lift: 0.75, strength: 0.26, of: [1, 0.66, 0.28] } },
} satisfies Record<string, { light: FlameLight; glow: FlameGlow[]; air: FlameAir }>;

/** The middle of the window's glass, in room units. */
export const windowAt = (d: Pick<RoomSheet, 'px' | 'inside' | 'window'>): { x: number; y: number } => unit(d, d.window.at[0] + d.window.glass[2] / 2, d.window.at[1] + d.window.glass[3] / 2);

/** Every flame of the house, the fire first: its middle in the picture, and what it lights. */
function flamesOf(d: RoomSheet): { at: Spot; light: FlameLight; glow: readonly FlameGlow[]; air: FlameAir }[] {
  const [fx, fy] = d.fire.at;
  const [, , fw, fh] = d.fire.frames[0]!;
  const lamp = d.lantern;
  const flame = (kind: keyof typeof FLAMES, at: Spot, own: Flame) => ({ at, light: own.light ?? FLAMES[kind].light, glow: own.glow ?? FLAMES[kind].glow, air: own.air ?? FLAMES[kind].air });
  return [
    flame('fire', [fx + fw / 2, fy + fh / 2], d.fire),
    ...(lamp ? [flame('lantern', [lamp.at[0] + lamp.lit[2] / 2, lamp.at[1] + lamp.lit[3] * 0.6], lamp)] : []),
    ...d.candles.map((c) => flame('candle', [c.at[0] + c.frame[2] / 2, c.at[1] + 2], c)),
  ];
}

/** Each flame's own circle of light, the fire first. */
export const flameLights = (d: RoomSheet): RoomLight[] => flamesOf(d).map(({ at, light }) => ({ ...unit(d, ...(light.at ?? at)), heart: light.heart, reach: light.reach }));

/** The lights of the house by night, the fire first: each flame's own circle, the window's small cold pool, and the ways out (the door, and the stairs where there are any), found at once in the dark. */
export function houseLights(d: RoomSheet, h: House): RoomLight[] {
  const pane = windowAt(d);
  const stairs = h.pieces.find((p) => p.act === 'stairs')?.box;
  return [
    ...flameLights(d),
    windowPool(pane.x, pane.y),
    doorPool((h.door + 0.5) * CELL, h.rows * CELL + 1.5),
    ...(stairs ? [stairsPool(stairs[0] + stairs[2] / 2, stairs[1] + stairs[3] * 0.7)] : []),
  ];
}

/** The glows of the house's flames, for the one picture that brightens what stands by them (room-shade.ts `roomGlowPicture`). */
export function houseFlameGlows(d: RoomSheet): RoomGlow[][] {
  return flamesOf(d).map(({ at, glow }) => glow.map((g) => {
    const p = unit(d, ...(g.at ?? at));
    return roomGlow(p.x, p.y, g.r, g.strength, g.of);
  }));
}

export const houseGlows = (d: RoomSheet): RoomGlow[] => houseFlameGlows(d).flat();

/** The haze by each of the house's flames, the fire first (room-air.ts). */
export const houseHazes = (d: RoomSheet): RoomHaze[] => flamesOf(d).map(({ at, air }) => {
  const p = unit(d, ...at);
  return { ...air, x: p.x, y: p.y - (air.lift ?? 0) };
});

/** A room sprite keeps one small backing image and uploads it only when its drawing changes. */
interface FlameCanvas {
  key: string;
  upload: (bytes: Uint8ClampedArray) => void;
  read: (frame: Rect) => Uint8ClampedArray;
}

export class HouseRoom {
  hourlyLight = false;
  private readonly day: Phaser.GameObjects.Image;
  private readonly glass: Phaser.GameObjects.Image;
  private readonly veil: Phaser.GameObjects.Image;
  private readonly mist?: Phaser.GameObjects.Image;
  private readonly lit?: Phaser.GameObjects.Image;
  private readonly shaft?: Phaser.GameObjects.Image;
  private readonly dust: Phaser.GameObjects.Image[] = [];
  private readonly fire: Phaser.GameObjects.Image;
  readonly candles: CandleFlame[] = [];
  private readonly candlePaint: FlameCanvas[] = [];
  private hearth?: HearthFlame;
  /** its candles' flames and its glow are the lit room's (room-lit.ts) */
  private drawnApart = false;
  /** and its fire with its sparks, where the sheet says how an open one burns (`fire.open`); any other fire keeps its painted frames */
  private fireApart = false;
  /** how far its lantern's flame is up, 0 to 1, while it is lit */
  lanternUp = 1;
  /** how large the fire is by its wood, for its embers */
  heat = 1;
  private hearthPaint?: FlameCanvas;
  private readonly candleSprites: Phaser.GameObjects.Image[] = [];
  private readonly drops: Phaser.GameObjects.Image[] = [];
  private readonly at = { x: 0, y: 0, h: 0, dx: 0 };
  private readonly mote = { x: 0, y: 0, a: 0 };
  private shown: WindowLook | undefined;
  private ink: readonly PaneInk[] = [];
  private glassPixels?: { tex: Phaser.Textures.CanvasTexture; base: Uint8ClampedArray; out: ImageData };
  /** the stroke in the window now: how much of the panes and of the patch is its light */
  private struck = { pane: 0, patch: 0 };
  private fireFrame = 0;
  /** the frame before it, and the step of the flame it was set at */
  private fireWas = 0;
  private fireStep = 0;
  private readonly fireNames: readonly string[];
  private readonly embers: Phaser.GameObjects.Image[] = [];
  private readonly spark?: Phaser.GameObjects.Image;
  private readonly flying = { t: 0, sway: 0, a: 0 };
  /** how far the fire's glow is open now, 0 to 1: it moves on the flame's own step, and holds still where nothing moves */
  breath: number;
  /** the time the dust was last laid at: without motion it hangs where it is */
  private when = 0;
  private paneLean = 0;

  /** `add`: Phaser's own ADD blend mode, handed in so this file loads no Phaser. */
  constructor(private readonly scene: Phaser.Scene, readonly data: RoomSheet, private readonly add: number, readonly points: readonly PanePoint[] = []) {
    const d = data;
    const tex = scene.textures.get(houseKey(d.id));
    const frame = (name: string, [x, y, w, h]: Rect): void => void (tex.has(name) || tex.add(name, 0, x, y, w, h));
    frame('room', d.room);
    frame('day', d.daylight.frame);
    frame('glass', d.window.glass);
    frame('veil', d.window.veil);
    frame('drop', d.window.drop);
    if (d.lantern) frame('lit', d.lantern.lit);
    this.fireNames = d.fire.frames.map((f, i) => {
      frame(`fire${i}`, f);
      return `fire${i}`;
    });
    d.candles.forEach((c, i) => frame(`flame${i}`, c.frame));
    this.put('room', [0, 0], DEPTH.room);
    this.day = this.put('day', d.daylight.at, DEPTH.day).setBlendMode(this.add);
    this.glass = this.put('glass', d.window.at, DEPTH.glass);
    this.veil = this.put('veil', d.window.at, DEPTH.veil).setVisible(false);
    const { mist, glass, panes } = d.window;
    const misted = mist && mistPicture(scene, `room-mist:${d.id}`, panes, mist, glass[2], glass[3]);
    if (misted) {
      const p = unit(d, ...d.window.at);
      this.mist = scene.add.image(p.x, p.y, misted).setOrigin(0).setScale(1 / d.px).setDepth(DEPTH.mist).setVisible(false);
    }
    // made once with the room and hidden while it is dry: moving them makes nothing
    for (let i = 0; i < DROPS; i++) this.drops.push(this.put('drop', d.window.at, DEPTH.drop).setAlpha(0.6).setVisible(false));
    this.rain(900, DROPS);
    const foot = new Map<string, number>();
    for (const s of d.stand) {
      frame(s.id, s.frame);
      foot.set(s.id, unit(d, 0, s.foot).y);
      this.put(s.id, s.at, s.flat ? DEPTH.flat : foot.get(s.id)!);
    }
    if (d.shaft) {
      frame('shaft', d.shaft.frame);
      frame('mote', d.shaft.mote);
      this.shaft = this.put('shaft', d.shaft.at, AIR_DEPTH.shaft).setBlendMode(this.add).setVisible(false);
      for (let i = 0; i < MOTES; i++) this.dust.push(this.put('mote', d.shaft.at, AIR_DEPTH.dust).setBlendMode(this.add).setVisible(false));
    }
    if (d.lantern) this.lit = this.put('lit', d.lantern.at, d.lantern.stand ? foot.get(d.lantern.stand)! + 0.01 : DEPTH.lantern).setVisible(false);
    this.fire = this.put('fire0', d.fire.at, (foot.get(d.fire.on) ?? DEPTH.lantern) + 0.01);
    this.breath = d.fire.breath[0]!;
    // on the hearth and under its flame
    d.fire.embers?.forEach((e, i) => {
      frame(`ember${i}`, e.frame);
      this.embers.push(this.put(`ember${i}`, e.at, this.fire.depth - 0.005));
    });
    if (d.fire.spark) {
      frame('spark', d.fire.spark.frame);
      this.spark = this.put('spark', d.fire.spark.from, this.fire.depth + 0.01).setVisible(false);
    }
    d.candles.forEach((c, i) => {
      this.candleSprites.push(this.put(`flame${i}`, c.at, (foot.get(c.stand) ?? DEPTH.lantern) + 0.01));
    });
  }

  private put(frame: string, [x, y]: Spot, depth: number): Phaser.GameObjects.Image {
    const p = unit(this.data, x, y);
    return this.scene.add.image(p.x, p.y, houseKey(this.data.id), frame).setOrigin(0).setScale(1 / this.data.px).setDepth(depth);
  }

  /** Reserve the small flame textures during room creation. `lit`: the flames themselves are drawn by the room's light (room-lit.ts), and only the candles' wax is drawn here. */
  prepareFlames(lit = false): void {
    const d = this.data;
    this.drawnApart = lit;
    this.fireApart = lit && !!d.fire.open;
    if (this.fireApart) this.fire.setVisible(false);
    this.hearthPaint = d.fire.live && !this.fireApart ? this.flameCanvas('hearth', HEARTH_FIELD.width, HEARTH_FIELD.height) : undefined;
    if (this.hearthPaint) {
      this.hearth = new HearthFlame();
      this.fire.setTexture(this.hearthPaint.key);
    }
    for (let i = 0; i < d.candles.length; i++) {
      const c = d.candles[i]!;
      const body = d.objects.find((o) => o.id === c.on);
      const paint = body && this.flameCanvas(`candle${i}`, CANDLE_SIZE.width, CANDLE_SIZE.height);
      if (!paint || !body) continue;
      const wax = paint.read(c.wax ?? body.frame);
      this.candles[i] = new CandleFlame(i, wax, lit ? new Uint8ClampedArray(wax.length) : paint.read(c.frame));
      this.candlePaint[i] = paint;
      this.candleSprites[i]!.setTexture(paint.key);
    }
  }

  private flameCanvas(name: string, width: number, height: number): FlameCanvas | undefined {
    const sheet = houseKey(this.data.id);
    const key = `${sheet}:live:${name}`;
    const tex = this.scene.textures.createCanvas(key, width, height);
    if (!tex) return undefined;
    tex.setFilter(1); // Phaser NEAREST, matching the sheet's art pixels
    const ctx = tex.getContext();
    const image = ctx.createImageData(width, height);
    this.scene.events.once('shutdown', () => this.scene.textures.remove(key));
    return {
      key,
      upload: (bytes) => {
        image.data.set(bytes);
        ctx.putImageData(image, 0, 0);
        tex.refresh();
      },
      read: ([x, y, w, h]) => {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(this.scene.textures.get(sheet).getSourceImage() as CanvasImageSource, x, y, w, h, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h).data;
      },
    };
  }

  /** The window as it is outside now; nothing is set while nothing changed. */
  window(look: WindowLook, ink: readonly PaneInk[] = []): void {
    const was = this.shown;
    const changed = ink.some((p, i) => p.alpha !== (this.ink[i]?.alpha ?? 0) || (p.alpha > 0 && p.tint !== this.ink[i]?.tint));
    if (changed || was?.glass !== look.glass) this.tintGlass(look.glass, ink);
    this.ink = ink;
    if (was && (Object.keys(look) as (keyof WindowLook)[]).every((k) => was[k] === look[k])) return;
    this.shown = look;
    this.panes();
    for (let i = 0; i < this.drops.length; i++) this.drops[i]!.setTint(look.dropTint).setVisible(i < look.drops);
    // the air's light goes with the patch's: one measure of the sun for both
    if (!this.shaft || (was && was.sun === look.sun)) return;
    if (!this.hourlyLight) this.shaft.setAlpha(look.sun).setVisible(look.sun > 0);
    for (const m of this.dust) m.setVisible(look.sun > 0);
    this.drift(this.when);
  }

  /** Replace the pixels of the existing glass image beneath the weather, only when its tint or lights change. */
  private tintGlass(tint: number, ink: readonly PaneInk[]): void {
    const sheet = houseKey(this.data.id);
    if (!ink.some((p) => p.alpha > 0)) {
      if (this.glassPixels && this.glass.texture.key !== sheet) this.glass.setTexture(sheet, 'glass');
      this.glass.setTint(tint);
      return;
    }
    const [x, y, w, h] = this.data.window.glass;
    if (!this.glassPixels) {
      const key = `${sheet}:glass`;
      const tex = this.scene.textures.createCanvas(key, w, h);
      if (!tex) return;
      const ctx = tex.getContext();
      ctx.drawImage(this.scene.textures.get(sheet).getSourceImage() as CanvasImageSource, x, y, w, h, 0, 0, w, h);
      this.glassPixels = { tex, base: ctx.getImageData(0, 0, w, h).data, out: ctx.createImageData(w, h) };
      this.scene.events.once('shutdown', () => this.scene.textures.remove(key));
    }
    const { tex, base, out } = this.glassPixels;
    const shifts = [16, 8, 0];
    const rgb = shifts.map((s) => ((tint >> s) & 255) / 255);
    out.data.set(base);
    for (let i = 0; i < base.length; i += 4) {
      for (let c = 0; c < 3; c++) out.data[i + c] = base[i + c]! * rgb[c]!;
    }
    this.points.forEach((p, index) => {
      const light = ink[index];
      if (!light?.alpha) return;
      for (let i = (p.y * w + p.x) * 4; i < (p.y * w + p.x + p.w) * 4; i += 4) {
        for (let c = 0; c < 3; c++) out.data[i + c] = out.data[i + c]! * (1 - light.alpha) + ((light.tint >> shifts[c]!) & 255) * light.alpha;
      }
    });
    tex.getContext().putImageData(out, 0, 0);
    tex.refresh();
    if (this.glass.texture.key !== tex.key) this.glass.setTexture(tex.key).setTint(0xffffff);
  }

  /** A stroke of lightning in the window, or none: the panes are lit sky and the patch lies on the floor for as long as it lasts, both by the pictures they have. */
  strike({ pane, patch }: Pick<RoomStrike, 'pane' | 'patch'>): void {
    if (this.struck.pane === pane && this.struck.patch === patch) return;
    this.struck = { pane, patch };
    this.panes();
  }

  /** The veil over the panes and the light under the window: the day's, with a stroke's laid over it. */
  private panes(): void {
    const { pane, patch } = this.struck;
    const veil = laidOver(this.shown?.veilTint ?? 0xffffff, this.shown?.veil ?? 0, STRIKE.sky, pane);
    this.veil.setTint(veil.tint).setAlpha(veil.alpha).setVisible(veil.alpha > 0);
    // a stroke outside is behind the mist: it lights it most of the way to the sky's own white
    const mist = this.shown?.mist ?? 0;
    this.mist?.setTint(laidOver(this.shown?.mistTint ?? 0xffffff, 1, STRIKE.sky, MIST_LIT * pane).tint).setAlpha(mist).setVisible(mist > 0);
    const lit = laidOver(0xffffff, (this.hourlyLight ? 0 : this.shown?.sun) ?? 0, STRIKE.patch, patch);
    this.day.setTint(lit.tint).setAlpha(lit.alpha).setVisible(lit.alpha > 0);
  }

  get hearthBurning(): boolean { return this.fireApart || this.fire.visible; }

  /** One frame: the lantern burns while `lantern`, the fire always, and rain runs down the panes. Without motion each holds its first picture. */
  step(time: number, lantern: boolean, motion: boolean, minute = 1200, visible = true): boolean {
    if (!visible) return false;
    if (this.lit && this.lit.visible !== lantern) this.lit.setVisible(lantern);
    if (this.lit && this.lit.alpha !== this.lanternUp) this.lit.setAlpha(this.lanternUp);
    let changed = false;
    if (this.hearth?.step(time, motion, visible)) {
      this.hearthPaint!.upload(this.hearth.outline.bytes);
      this.breath = motion ? breathTo(this.breath, this.hearth.height) : this.hearth.height;
      changed = true;
    }
    for (let i = 0; i < this.candles.length; i++) {
      const candle = this.candles[i];
      if (candle?.step(time, minute, motion && !this.drawnApart, visible)) {
        this.candlePaint[i]!.upload(candle.bytes);
        changed = true;
      }
    }
    if (!motion) {
      if (this.spark?.visible) this.spark.setVisible(false);
      return changed;
    }
    const step = Math.floor(time / FIRE_MS);
    if (step !== this.fireStep) {
      this.fireStep = step;
      this.burn(step);
    }
    if (this.spark && !this.fireApart) this.fly(this.spark, time);
    const dt = this.when > 0 ? Math.min(100, Math.max(0, time - this.when)) : 100;
    this.paneLean += ((this.shown?.dropLean ?? 0) - this.paneLean) * (1 - Math.exp(-dt / 90));
    this.rain(time, this.shown?.drops ?? 0);
    this.when = time;
    if (this.shaft?.visible) this.drift(time);
    return changed;
  }

  /** One step of the fire: its next frame, the light that follows it, and the embers under it. */
  private burn(step: number): void {
    if (!this.hearth && !this.fireApart) this.stove(step);
    for (let i = 0; i < this.embers.length; i++) {
      const tint = emberTint(emberAt(i, step * FIRE_MS) * (0.35 + 0.65 * this.heat));
      if (this.embers[i]!.tintTopLeft !== tint) this.embers[i]!.setTint(tint);
    }
  }

  private stove(step: number): void {
    const { breath, next } = this.data.fire;
    const f = nextFlame(next[this.fireFrame]!, this.fireWas, step);
    this.fireWas = this.fireFrame;
    this.fireFrame = f;
    this.fire.setFrame(this.fireNames[f]!);
    this.breath = breathTo(this.breath, breath[f]!);
  }

  /** The hearth's spark at a time: up from the flame's edge, going out as it rises. */
  private fly(spark: Phaser.GameObjects.Image, time: number): void {
    sparkAt(time, this.flying);
    const { t, sway, a } = this.flying;
    if (spark.visible !== a > 0) spark.setVisible(a > 0);
    if (a <= 0) return;
    const { fire, inside, px } = this.data;
    const { from, rise, drift } = fire.spark!;
    // on the picture's own pixels
    spark.setPosition((Math.round(from[0] + drift * t + sway) - inside[0]) / px, (Math.round(from[1] - rise * t) - inside[1]) / px);
    spark.setTint(SPARK.tints[Math.min(2, Math.floor(t * 3))]!).setAlpha(a);
  }

  /** The dust of the shaft at a time, as bright as the sun it hangs in. */
  private drift(time: number): void {
    const { shaft, inside, px } = this.data;
    const sun = this.shown?.sun ?? 0;
    if (!shaft || sun <= 0) return;
    for (let i = 0; i < this.dust.length; i++) {
      moteAt(shaft.beam, i, time, this.mote);
      this.dust[i]!.setPosition((this.mote.x - inside[0]) / px, (this.mote.y - inside[1]) / px).setAlpha(this.mote.a * sun);
    }
  }

  private rain(time: number, wet: number): void {
    const { window: w, inside, px } = this.data;
    for (let i = 0; i < wet; i++) {
      dropAt(w.panes, i, time, this.at, this.paneLean);
      const d = this.drops[i]!;
      d.setPosition((w.at[0] + this.at.x - inside[0]) / px, (w.at[1] + this.at.y - inside[1]) / px);
      d.setRotation(-Math.atan2(this.at.dx, this.at.h)).setScale(1 / px, Math.hypot(this.at.h, this.at.dx) / w.drop[3] / px);
    }
  }
}
