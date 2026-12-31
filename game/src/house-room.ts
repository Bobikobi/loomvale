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
import { type WindowMist, mistPicture } from './room-mist';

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
  candles: (Flame & { on: string; stand: string; at: Spot; frame: Rect })[];
  /** `floor`: the middle of the fire on the floor, where every shadow of the room falls away from */
  fire: Flame & { on: string; at: Spot; floor: Spot; frames: Rect[]; always: true };
  /** the pot over the fire: the middle of its mouth, where its steam comes out, and what the haze leaves dark, the pot and one who always stands by the flame, as ovals [x, y, half width, half height, and how much of its own dark it keeps where that is not the pot's]; `on`: the piece it stands with; `steam`: how much its steam shows beside the common pot's (over bright wood it needs more); `keeps`: how much of its own dark it keeps under the haze, all of it if not said */
  pot?: { on?: string; at: Spot; spare: (readonly [x: number, y: number, wide: number, high: number, keeps?: number])[]; steam?: number; keeps?: number };
  /** what throws a shadow of the fire on the floor: its foot, how wide and how high it is, and how dark its shadow is beside a person's (room-air.ts) */
  throws?: { id: string; at: Spot; wide: number; tall: number; most: number }[];
  /** what no shadow of the floor lies on, as parts of the room's own picture laid over the shadows again: the wall, the beams, what stands in the picture */
  cover?: Rect[];
  /** where a speck hangs in the light of a flame at night */
  specks?: Spot[];
  /** where its pictures come from; a row's `from` names one */
  sources: Readonly<Record<string, string>>;
  objects: RoomObject[];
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
export function houseGlows(d: RoomSheet): RoomGlow[] {
  return flamesOf(d).flatMap(({ at, glow }) => glow.map((g) => {
    const p = unit(d, ...(g.at ?? at));
    return roomGlow(p.x, p.y, g.r, g.strength, g.of);
  }));
}

/** The haze by each of the house's flames, the fire first (room-air.ts). */
export const houseHazes = (d: RoomSheet): RoomHaze[] => flamesOf(d).map(({ at, air }) => {
  const p = unit(d, ...at);
  return { ...air, x: p.x, y: p.y - (air.lift ?? 0) };
});

export function candleBow(age: number, direction: number, from: number): number {
  const inTime = Math.min(1, Math.max(0, age / 120));
  const outTime = Math.min(1, Math.max(0, (480 - age) / 360));
  const inEase = inTime * inTime * (3 - 2 * inTime);
  const outEase = outTime * outTime * (3 - 2 * outTime);
  return (from * (1 - inEase) + direction * Math.PI / 6 * inEase) * outEase;
}

export class HouseRoom {
  private lowFlame?: Phaser.GameObjects.Image;
  private bowAt = 0;
  private bowDir = 0;
  private bowFrom = 0;

  passCandle(time: number, fromX: number, toX: number, waistY: number): void {
    const candle = this.lowFlame;
    if (!candle) return;
    const direction = Math.sign(toX - fromX);
    if (!direction || Math.abs(waistY - candle.y) > 24 / this.data.px) return;
    const edge = candle.x - direction * 12 / this.data.px;
    if ((fromX - edge) * direction > 0 || (toX - edge) * direction <= 0) return;
    this.bowFrom = candle.rotation;
    this.bowDir = direction;
    this.bowAt = time;
  }

  private readonly day: Phaser.GameObjects.Image;
  private readonly glass: Phaser.GameObjects.Image;
  private readonly veil: Phaser.GameObjects.Image;
  private readonly mist?: Phaser.GameObjects.Image;
  private readonly lit?: Phaser.GameObjects.Image;
  private readonly shaft?: Phaser.GameObjects.Image;
  private readonly dust: Phaser.GameObjects.Image[] = [];
  private readonly fire: Phaser.GameObjects.Image;
  private readonly flames: Phaser.GameObjects.Image[] = [];
  private readonly drops: Phaser.GameObjects.Image[] = [];
  private readonly at = { x: 0, y: 0, h: 0, dx: 0 };
  private readonly mote = { x: 0, y: 0, a: 0 };
  private shown: WindowLook | undefined;
  private ink: readonly PaneInk[] = [];
  private glassPixels?: { tex: Phaser.Textures.CanvasTexture; base: Uint8ClampedArray; out: ImageData };
  /** the stroke in the window now: how much of the panes and of the patch is its light */
  private struck = { pane: 0, patch: 0 };
  private fireFrame = 0;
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
    d.fire.frames.forEach((f, i) => frame(`fire${i}`, f));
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
    d.candles.forEach((c, i) => {
      const flame = this.put(`flame${i}`, c.at, (foot.get(c.stand) ?? DEPTH.lantern) + 0.01);
      this.flames.push(flame);
      if (d.id === 'maru-house' && c.on === 'candle:low_wall') {
        // The four visible rows above the wick can lean two art pixels at thirty degrees.
        flame.setOrigin(6.5 / c.frame[2], 4.5 / c.frame[3]);
        flame.setPosition(flame.x + 6.5 / d.px, flame.y + 4.5 / d.px);
        this.lowFlame = flame;
      }
    });
  }

  private put(frame: string, [x, y]: Spot, depth: number): Phaser.GameObjects.Image {
    const p = unit(this.data, x, y);
    return this.scene.add.image(p.x, p.y, houseKey(this.data.id), frame).setOrigin(0).setScale(1 / this.data.px).setDepth(depth);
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
    this.shaft.setAlpha(look.sun).setVisible(look.sun > 0);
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
    const lit = laidOver(0xffffff, this.shown?.sun ?? 0, STRIKE.patch, patch);
    this.day.setTint(lit.tint).setAlpha(lit.alpha).setVisible(lit.alpha > 0);
  }

  get hearthBurning(): boolean { return this.fire.visible; }

  /** One frame: the lantern burns while `lantern`, the fire always, and rain runs down the panes. Without motion each holds its first picture. */
  step(time: number, lantern: boolean, motion: boolean): void {
    if (this.lit && this.lit.visible !== lantern) this.lit.setVisible(lantern);
    if (!motion) return;
    if (this.bowDir && this.lowFlame) {
      const angle = candleBow(time - this.bowAt, this.bowDir, this.bowFrom);
      this.lowFlame.setRotation(angle);
      if (time >= this.bowAt + 480) this.bowDir = 0;
    }
    const f = Math.floor(time / FIRE_MS) % this.data.fire.frames.length;
    if (f !== this.fireFrame) {
      this.fireFrame = f;
      this.fire.setFrame(`fire${f}`);
    }
    for (let i = 0; i < this.flames.length; i++) this.flames[i]!.setAlpha(0.88 + 0.12 * Math.sin(time / 170 + i * 2) * Math.sin(time / 430 + i));
    const dt = this.when > 0 ? Math.min(100, Math.max(0, time - this.when)) : 100;
    this.paneLean += ((this.shown?.dropLean ?? 0) - this.paneLean) * (1 - Math.exp(-dt / 90));
    this.rain(time, this.shown?.drops ?? 0);
    this.when = time;
    if (this.shaft?.visible) this.drift(time);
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
