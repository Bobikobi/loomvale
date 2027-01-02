/**
 * A painted house that is lit by its flames (DECISIONS 2027-01-02, one state for a flame, its light, its shades and its air). The pictures of its light and its shades are worked out beforehand
 * (tools/src/room-light) and lie in one file; this lays them, and each frame writes only how much of each shows: the numbers of each flame (room-burn.ts) go in the same frame to the flame that is
 * drawn, to its glow, to the shade every object throws from it and to the haze round it. Nothing here makes a picture, a list or an object while the room stands open.
 */
import type * as Phaser from 'phaser';
import { type RoomSheet, houseKey } from './house-room';
import type { HourLight } from './room-hours';
import type { PoolRenderer } from './pool-gl';
import { type Burn, burning, candleAt, draughtAt, hearthAt, woodAt } from './room-burn';
import { COVER_DEPTH } from './room-air';
import { candleWaxLoss } from './room-flames';
import { AIR_FLAMES, AIR_SHADER, AIR_TILE, ALIVE, ALIVE_SHADER } from './room-lit-shaders';
import { GLOW_DEPTH, SHADE_DEPTH } from './room-shade';

export const litKey = (sheet: string): string => `house:${sheet}:light`;
export const litUrl = (sheet: string): string => `painted/rooms/${sheet}.light.png`;
/** What a lit house loads in place of its sheet: the sheet itself, and under it its things as the flames find them by their form (`RoomSheet.formed`). */
export const formedUrl = (sheet: string): string => `painted/rooms/${sheet}.formed.png`;

/** The shades lie over the room's picture and over what room-air.ts lays again above the shadows of people (`COVER_DEPTH`), under every person; on a piece that stands apart they lie right over it. */
const SHADE_ON_FLOOR = COVER_DEPTH + 0.01;
const SHADE_ON_PIECE = 0.004;
/** The things lit by their form lie right under their shades: on the room's picture, or on the piece that stands apart. */
const FORM_UNDER = 0.002;
/** How much of a thing's form its flame holds at its lowest: the light it throws back from the walls stays. */
const FORM_KEPT = 0.7;
/** The air, over the glows; its specks and the sparks over that. */
const AIR_DEPTH = GLOW_DEPTH + 0.05;
const SPECK_DEPTH = GLOW_DEPTH + 0.06;
/** What a shade leaves: a warm near-black. */
const INK = 0x120f10;
/** How far a leaning flame takes its glow along, units. */
const GLOW_SWAY = 0.35;
/** A candle's flame: its box, its wick in it, its height and half its width, art px; and where the wick stands in the candle's own picture. */
const CANDLE = { w: 18, h: 22, x: 9, y: 17, tall: 10, half: 1.8, wick: [6.6, 4] } as const;
/** The specks that hang in the light, and the sparks that leave an open fire: how many, how large one is drawn (art px) and its colours. */
const SPECKS = { count: 34, size: 2.6, night: 0xffc98a, day: 0xfff0d2 } as const;
/** How near the picture's edge a speck fades, art px: gone at once this far in, whole at twice it. */
const RIM = 8;
const SPARKS = { count: 6, every: 2_900, life: 620, size: 1.15, tints: [0xffe2a0, 0xffb050, 0xe0602a] } as const;

/** The darkness a room's lamp is lit from, and how much more of it there is when a lit house's flames give their whole light: 24 minutes of the clock at dusk and at dawn. */
export const LAMP_LIT = 0.3;
const LAMP_RAMP = 0.2;
/** How far a lit house's lamps are up, 0 at the darkness they are lit from to 1. `lamp`: the darkness they answer, the night's or a storm's by day. */
export const lampUp = (lamp: number): number => {
  const t = Math.min(1, Math.max(0, (lamp - LAMP_LIT) / LAMP_RAMP));
  return t * t * (3 - 2 * t);
};
/** How far the flames' light is laid: never further than the dark it was worked out to lie on (`dark`), or a storm by day would leave the room brighter than the sun does. */
export const flamesLaid = (dark: number, lamp: number): number => dark * lampUp(lamp);

/** The pictures no lit room is drawn without. */
const NEEDS = ['dark', 'back', 'noise', 'speck'] as const;

type Loader = { texture: Phaser.Textures.Texture; frames: NonNullable<RoomSheet['light']>['frames'] };
interface Lamp { burn: Burn; glow?: Phaser.GameObjects.Image; x: number; y: number; far: number; way: number; reach: readonly [number, number, number]; at: readonly [number, number] }
type Quad = Phaser.GameObjects.Shader['renderNode'];
interface Form { image: Phaser.GameObjects.Image; of: number }
interface Shade { image: Phaser.GameObjects.Image; of: 'touch' | 'left' | 'right' | 'low' | number }

/** What the room knows this frame. `night`: how far the flames' light is laid (`flamesLaid`), 0 by day; `dark`: how far the room's dark is; `flash`: a stroke outside, 0 to 1; `look`: the sun on the floor. */
export interface LitFrame { time: number; minute: number; night: number; dark: number; flash: number; motion: boolean; look?: HourLight | undefined }

const drawn = (n: number): number => Math.abs(Math.sin(n * 12.9898 + 4.1) * 43758.5453) % 1;
/** A fire's light goes a deeper amber as it sinks: the tint of its glow, in steps. */
export const glowTint = (light: number): number => {
  const k = Math.round(Math.min(1, Math.max(0, light)) * 24) / 24;
  return 0xff0000 + Math.round(255 * (0.86 + 0.14 * k)) * 256 + Math.round(255 * (0.66 + 0.34 * k));
};
/** How much of the soft picture of the fire's shades shows, by the wood in it. */
export const lowShade = (level: number): number => {
  const t = Math.min(1, Math.max(0, (0.85 - level) / 0.5));
  return t * t * (3 - 2 * t);
};

export class RoomLit {
  private readonly lamps: Lamp[] = [];
  private readonly shades: Shade[] = [];
  private readonly forms: Form[] = [];
  private readonly dark: Phaser.GameObjects.Image;
  private readonly air: Phaser.GameObjects.Shader;
  private readonly flames: Phaser.GameObjects.Shader[] = [];
  private readonly specks: Phaser.GameObjects.Image[] = [];
  private readonly sparks: Phaser.GameObjects.Image[] = [];
  private readonly firstCandle: number;
  private opened = -1;
  private wax = -1;
  private now: LitFrame = { time: 0, minute: 0, night: 0, dark: 0, flash: 0, motion: true };
  private gust = 0;
  /** seconds of the shaders' clock; it stands still without motion */
  private clock = 0;
  private readonly uFlame = new Float32Array(4 * AIR_FLAMES);
  private readonly uReach = new Float32Array(4 * AIR_FLAMES);
  private readonly uBurn = new Float32Array(4);
  private readonly uSun = new Float32Array(4);
  private readonly uLow = new Float32Array(4);

  /** Undefined where the room has no such pictures or the page cannot draw them: the room is then lit as any other. `gain`: the blend that brightens a thing in its own colour; `byDoor`: who comes in opened the door to the street, and its air blows on the flames. */
  static make(scene: Phaser.Scene, d: RoomSheet, gain: number | undefined, blends: { multiply: number; add: number; normal: number }, byDoor = true): RoomLit | undefined {
    const key = litKey(d.id);
    if (gain === undefined || !d.light || !scene.textures.exists(key)) return undefined;
    // rows of an older file than this code, kept by a browser: the room is lit as the others, and its door still opens
    if (!NEEDS.every((n) => d.light!.frames[n]) || (d.fire.open && !d.light.frames.before)) return undefined;
    const texture = scene.textures.get(key);
    texture.setFilter(0); // smooth: 0 is Phaser.Textures.FilterMode.LINEAR, this file loads no Phaser
    for (const [name, [x, y, w, h]] of Object.entries(d.light.frames)) if (!texture.has(name)) texture.add(name, 0, x, y, w, h);
    return new RoomLit(scene, d, { texture, frames: d.light.frames }, gain, blends, byDoor);
  }

  private constructor(private readonly scene: Phaser.Scene, private readonly d: RoomSheet, private readonly pictures: Loader, gain: number, blends: { multiply: number; add: number; normal: number }, private readonly byDoor: boolean) {
    const { px, size, fire, lantern, candles, pot } = d;
    const foot = new Map(d.stand.map((s) => [s.id, (s.foot - d.inside[1]) / px]));
    this.dark = this.lay('dark', SHADE_DEPTH).setBlendMode(blends.multiply).setVisible(false);
    for (const name of Object.keys(pictures.frames)) {
      if (!name.startsWith('shade:')) continue;
      const [what, on] = name.slice(6).split('@') as [string, string?];
      const of = what === 'touch' ? 'touch' : what.startsWith('fire:') ? (what.slice(5) as 'left' | 'right' | 'low') : this.candleLamp(Number(what.slice(6)));
      this.shades.push({ image: this.lay(name, on ? foot.get(on)! + SHADE_ON_PIECE : SHADE_ON_FLOOR).setTint(INK).setVisible(of === 'touch'), of });
    }
    const sheet = scene.textures.get(houseKey(d.id));
    for (const [name, [x, y, w, h, atX, atY]] of Object.entries(d.formed?.frames ?? {})) {
      // an older file than these rows, kept by a browser: the things are then as flat as they are painted
      const source = sheet.source[0]!;
      if (x + w > source.width || y + h > source.height) continue;
      if (!sheet.has(name)) sheet.add(name, 0, x, y, w, h);
      const [what, on] = name.slice(5).split('/')[0]!.split('@') as [string, string?];
      const of = what === 'fire' ? 0 : what === 'lantern' ? 1 : this.candleLamp(Number(what.slice(6)));
      const depth = (on ? foot.get(on)! + SHADE_ON_PIECE : SHADE_ON_FLOOR) - FORM_UNDER;
      this.forms.push({ image: scene.add.image(...this.unit(atX, atY), houseKey(d.id), name).setOrigin(0).setDisplaySize(w / px, h / px).setDepth(depth).setVisible(false), of });
    }
    const door = [d.size[0] / 2, d.size[1]] as const;
    const lamp = (name: string, x: number, y: number, reach: readonly [number, number, number]): void => {
      const glow = pictures.frames[`glow:${name}`] && this.lay(`glow:${name}`, GLOW_DEPTH).setBlendMode(gain).setVisible(false);
      this.lamps.push({ burn: burning(), ...(glow && { glow }), x: glow?.x ?? 0, y: glow?.y ?? 0, at: [x, y], reach, far: Math.hypot(x - door[0], y - door[1]) / px, way: x < door[0] ? -1 : 1 });
    };
    const open = fire.open;
    const [fx, fy] = open ? [open.foot[0], open.foot[1] - 0.45 * open.tall] : [fire.at[0], fire.at[1]];
    lamp('fire', fx, fy, [122, 138, 62]);
    if (lantern) lamp('lantern', lantern.at[0] + lantern.lit[2] / 2, lantern.at[1] + lantern.lit[3] * 0.6, [58, 58, 54]);
    this.firstCandle = this.lamps.length;
    candles.forEach((c, i) => lamp(`candle${i}`, c.at[0] + CANDLE.wick[0], c.at[1], [62, 66, 42]));
    this.lamps.slice(0, AIR_FLAMES).forEach((l, i) => this.uReach.set([l.reach[0], l.reach[1], l.reach[2], [0.31, 0.13, 0.12, 0.12][i]!], 4 * i));

    // ---- what is alive
    if (open) {
      const at = foot.get(fire.on)!;
      const [x, y, w, h] = open.box;
      const round = pot?.round ?? [0, -99, 1, 1];
      this.alive(ALIVE.hearth, 0, x, y, w, h, at + 0.01, [open.foot[0] - x, open.foot[1] - y, open.tall, open.wide], [round[0] - x, round[1] - y, round[2], round[3]]);
      if (pot?.soup) {
        const [sx, sy, rx, ry] = pot.soup;
        const [bx, by] = [Math.floor(sx - rx - 1), Math.floor(sy - ry - 1)];
        this.alive(ALIVE.soup, 0, bx, by, Math.ceil(2 * rx + 3), Math.ceil(2 * ry + 3), at + 0.015, [sx - bx, sy - by, rx, ry]);
      }
    }
    candles.forEach((c, i) => {
      this.alive(ALIVE.candle, this.candleLamp(i), c.at[0] + CANDLE.wick[0] - CANDLE.x, c.at[1] + CANDLE.wick[1] - CANDLE.y, CANDLE.w, CANDLE.h, (foot.get(c.stand) ?? 1.6) + 0.02, [CANDLE.x, CANDLE.y, CANDLE.tall, CANDLE.half], undefined, 1.7 + 2.3 * i);
    });

    // ---- the air
    const uBack = this.place('back');
    const uDark = this.place('dark');
    const uWall = d.light!.wall;
    const uNoise = this.place('noise', 1);
    const [gx, gy] = [d.window.at[0] + d.window.glass[2] / 2, d.window.at[1] + d.window.glass[3] / 2];
    const uGlass = [gx, gy, d.window.glass[2] * 0.42, 0];
    const uPot = pot?.round ? [...pot.round] : [0, -999, 1, 1];
    this.air = scene.add.shader({
      name: 'room-air', fragmentSource: AIR_SHADER, setupUniforms: (set: (name: string, value: unknown) => void) => {
        const n = this.now;
        set('uPictures', 0);
        set('uTime', this.clock);
        set('uSize', size);
        set('uBack', uBack);
        set('uDark', uDark);
        set('uWall', uWall);
        set('uNoise', uNoise);
        set('uNight', n.night);
        set('uGust', this.gust);
        set('uFlash', n.flash);
        set('uFlame[0]', this.uFlame);
        set('uReach[0]', this.uReach);
        set('uPot', uPot);
        set('uGlass', uGlass);
        set('uLow', this.uLow);
        set('uSun', this.uSun);
      },
    } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig, ...this.unit(0, 0), size[0] / px, size[1] / px, [texture(pictures)]).setOrigin(0).setDepth(AIR_DEPTH).setBlendMode(blends.normal);
    for (let i = 0; i < SPECKS.count; i++) this.specks.push(this.speck(blends.add, SPECKS.size * (0.75 + 0.5 * drawn(i + 90))));
    if (open) for (let i = 0; i < SPARKS.count; i++) this.sparks.push(this.speck(blends.add, SPARKS.size));
    // taken now: a shader lets go of its quad before the room hears that it closes
    const quads = [this.air, ...this.flames].map((s) => s.renderNode);
    scene.events.once('shutdown', () => freeQuads(scene.renderer as unknown as PoolRenderer, quads));
  }

  private candleLamp(i: number): number { return 1 + Number(!!this.d.lantern) + i; }

  private unit(x: number, y: number): [number, number] { return [(x - this.d.inside[0]) / this.d.px, (y - this.d.inside[1]) / this.d.px]; }

  /** A picture of the file at its own place in the room. */
  private lay(name: string, depth: number): Phaser.GameObjects.Image {
    const [, , w, h, x, y] = this.pictures.frames[name]!;
    return this.scene.add.image(...this.unit(x, y), this.pictures.texture.key, name).setOrigin(0).setDisplaySize((2 * w) / this.d.px, (2 * h) / this.d.px).setDepth(depth);
  }

  private speck(add: number, wide: number): Phaser.GameObjects.Image {
    // the picture is a soft round one, and only its middle is seen: it is laid twice as wide as the speck
    return this.scene.add.image(0, 0, this.pictures.texture.key, 'speck').setDisplaySize((2 * wide) / this.d.px, (2 * wide) / this.d.px).setBlendMode(add).setDepth(SPECK_DEPTH).setVisible(false);
  }

  /** A picture's place in the file as the program reads it: its corner and its size, 0 to 1. `rim`: texels of it that are only there to be drawn smooth. */
  private place(name: string, rim = 0): number[] {
    const [x, y, w, h] = this.pictures.frames[name]!;
    const source = this.pictures.texture.source[0]!;
    return [(x + rim) / source.width, (y + rim) / source.height, (rim ? AIR_TILE : w) / source.width, (rim ? AIR_TILE : h) / source.height];
  }

  private alive(kind: number, of: number, x: number, y: number, w: number, h: number, depth: number, uFoot: readonly number[], uPot: readonly number[] = [0, 0, 1, 1], uSeed = 0): void {
    const { burn } = this.lamps[of]!;
    const uSize = [w, h];
    const uBefore = kind === ALIVE.hearth ? this.place('before') : [0, 0, 0, 0];
    this.flames.push(this.scene.add.shader({
      name: 'room-alive', fragmentSource: ALIVE_SHADER, setupUniforms: (set: (name: string, value: unknown) => void) => {
        const b = this.uBurn;
        b[0] = burn.light;
        b[1] = burn.tall;
        b[2] = burn.lean;
        b[3] = burn.level;
        set('uTime', this.clock);
        set('uKind', kind);
        set('uSize', uSize);
        set('uBurn', b);
        set('uFoot', uFoot);
        set('uPot', uPot);
        set('uSeed', uSeed);
        set('uPictures', 0);
        set('uBefore', uBefore);
      },
    } as unknown as Phaser.Types.GameObjects.Shader.ShaderQuadConfig, ...this.unit(x, y), w / this.d.px, h / this.d.px, [texture(this.pictures)]).setOrigin(0).setDepth(depth));
  }

  /** The open fire's numbers now: its embers and the shadows of people go by them too. */
  get hearth(): Readonly<Burn> { return this.lamps[0]!.burn; }

  step(f: LitFrame): void {
    this.now = f;
    const { time, motion, night, dark } = f;
    if (this.opened < 0) this.opened = time;
    const since = this.byDoor ? (time - this.opened) / 1000 : Infinity;
    this.clock = motion ? (time / 1000) % 4096 : 4;
    this.gust = motion ? draughtAt(since, 0) : 0;
    this.burn(f, since);
    this.sinkWax(f.minute);

    show(this.dark, dark);
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i]!;
      if (!l.glow) continue;
      show(l.glow, night * l.burn.light);
      if (night <= 0) continue;
      const tint = glowTint(l.burn.light);
      if (l.glow.tintTopLeft !== tint) l.glow.setTint(tint);
      l.glow.x = l.x + GLOW_SWAY * l.burn.lean;
    }
    for (let i = 0; i < this.forms.length; i++) {
      const { image, of } = this.forms[i]!;
      show(image, night * (FORM_KEPT + (1 - FORM_KEPT) * this.lamps[of]!.burn.light));
    }
    const fire = this.lamps[0]!.burn;
    const low = lowShade(fire.level);
    const sharp = night * (0.3 + 0.7 * fire.light) * (1 - low);
    for (let i = 0; i < this.shades.length; i++) {
      const { image, of } = this.shades[i]!;
      if (of === 'touch') continue;
      show(image, of === 'left' ? sharp * (0.62 + 0.38 * fire.lean) : of === 'right' ? sharp * (0.62 - 0.38 * fire.lean) : of === 'low' ? night * low * (0.35 + 0.65 * fire.light) : night * this.lamps[of]!.burn.light);
    }
    this.breathe(f);
    this.drift(f);
    this.fly(f, fire);
  }

  private burn(f: LitFrame, since: number): void {
    const open = this.d.fire.open;
    for (let i = 0; i < this.lamps.length; i++) {
      const { burn, far, way } = this.lamps[i]!;
      const gust = f.motion ? draughtAt(since, far) : 0;
      if (i === 0) hearthAt(burn, f.time, open ? woodAt(open.wood, f.minute) : 1, f.motion, gust, way);
      else if (i >= this.firstCandle) candleAt(burn, i - this.firstCandle, f.time, f.motion, gust, way);
      // a lantern's flame is behind its glass: it hardly moves
      else burn.light = f.motion ? 0.985 + 0.015 * Math.sin(f.time / 1700) * Math.sin(f.time / 2900) : 1;
    }
  }

  /** The flame sinks with its candle. */
  private sinkWax(minute: number): void {
    const wax = candleWaxLoss(minute);
    if (wax === this.wax) return;
    this.wax = wax;
    const first = this.flames.length - this.d.candles.length;
    this.d.candles.forEach((c, i) => this.flames[first + i]!.setY(this.unit(0, c.at[1] + CANDLE.wick[1] - CANDLE.y + wax)[1]));
  }

  /** The numbers the air is drawn by. */
  private breathe({ look, night }: LitFrame): void {
    for (let i = 0; i < Math.min(AIR_FLAMES, this.lamps.length); i++) {
      const { at, burn } = this.lamps[i]!;
      this.uFlame[4 * i] = at[0] + 3 * burn.lean;
      this.uFlame[4 * i + 1] = at[1];
      this.uFlame[4 * i + 2] = burn.light;
    }
    this.uSun[3] = look ? look.power * 0.46 * (1 - night) : 0;
    if (!look) return;
    this.uSun[0] = look.colour[0];
    this.uSun[1] = look.colour[1];
    this.uSun[2] = look.colour[2];
    const { px, inside } = this.d;
    // the patch's far edge, its two ends
    const end = look.corners[2];
    const begin = look.corners[3];
    this.uLow[0] = begin[0] * px + inside[0];
    this.uLow[1] = begin[1] * px + inside[1];
    this.uLow[2] = end[0] * px + inside[0];
  }

  /** The specks: by night each in the light of one flame, carried up by its warmth and gone at the edge of the light; by day in the sun's ray, sinking slowly. */
  private drift({ night, dark, look, motion, time }: LitFrame): void {
    const t = motion ? time : 20_000;
    const ray = this.uSun[3]!;
    // the ray's own are gone by the time the lamps are lit: the same specks then hang by the flames
    const day = Math.max(0, 1 - dark / LAMP_LIT);
    const { glass, at } = this.d.window;
    for (let i = 0; i < this.specks.length; i++) {
      const s = this.specks[i]!;
      const life = 7_500 + 5_000 * drawn(i);
      const clock = t / life + drawn(i + 30);
      const turn = Math.floor(clock);
      const k = clock - turn;
      const r1 = drawn(i * 7 + turn * 3.3 + 1);
      const r2 = drawn(i * 5 + turn * 2.1 + 2);
      const fade = Math.min(1, k * 5) * Math.min(1, (1 - k) * 4);
      let x = 0;
      let y = 0;
      let a = 0;
      if (night > 0) {
        // half of them by the fire, the rest shared among the candles
        const candles = this.lamps.length - this.firstCandle;
        const l = this.lamps[i % 2 === 0 || !candles ? 0 : this.firstCandle + ((i >> 1) % candles)]!;
        const across = (r1 * 2 - 1) * 0.72;
        const warm = (1 - Math.abs(across)) * l.burn.light;
        x = l.at[0] + across * l.reach[0] + 5 * Math.sin(t / 2100 + i * 2.4);
        y = l.at[1] + l.reach[2] * (0.65 * r2 - 0.1) - k * (22 + 48 * warm) + 2 * Math.sin(t / 1300 + i);
        const q = Math.hypot((x - l.at[0]) / l.reach[0], (y - l.at[1]) / (y < l.at[1] ? l.reach[1] : l.reach[2]));
        a = night * fade * Math.max(0, 1 - q) ** 0.7 * (0.35 + 0.65 * l.burn.light) * 0.17;
      } else if (look && ray > 0) {
        const s0 = 0.12 + 0.8 * r2 + 0.06 * (k - 0.5);
        const mid = at[0] + glass[2] / 2 + (0.5 * (this.uLow[0]! + this.uLow[2]!) - at[0] - glass[2] / 2) * s0;
        const half = glass[2] * 0.42 + (0.5 * (this.uLow[2]! - this.uLow[0]!) - glass[2] * 0.42) * s0;
        x = mid + (r1 * 2 - 1) * 0.8 * half + 4 * Math.sin(t / 2600 + i * 2.4);
        y = at[1] + glass[3] / 2 + (this.uLow[1]! - at[1] - glass[3] / 2) * s0 + 3 * Math.sin(t / 1900 + i);
        a = day * fade * Math.min(1, ray * 4) * 0.17 * (1 - 0.4 * s0);
      }
      // none of them leaves the room: a fire by a wall would send half of its own out on the dark round the picture
      a *= Math.min(1, Math.max(0, (Math.min(x, y, this.d.size[0] - x, this.d.size[1] - y) - RIM) / RIM));
      if (a > 0.01) {
        s.x = (x - this.d.inside[0]) / this.d.px;
        s.y = (y - this.d.inside[1]) / this.d.px;
        const tint = night > 0 ? SPECKS.night : SPECKS.day;
        if (s.tintTopLeft !== tint) s.setTint(tint);
      }
      show(s, a > 0.01 ? a : 0);
    }
  }

  /** The fire's sparks: small soft points that leave its top now and then, more of them the larger it is, sway and go out. */
  private fly({ time, motion }: LitFrame, fire: Burn): void {
    const open = this.d.fire.open;
    if (!open) return;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i]!;
      const clock = time / (SPARKS.every + 310 * i) + i * 0.37;
      const turn = Math.floor(clock);
      const r1 = drawn(turn * 1.7 + i * 11);
      const r2 = drawn(turn * 2.9 + i * 5);
      const t = ((clock - turn) * (SPARKS.every + 310 * i) - r1 * 900) / (SPARKS.life * (0.7 + 0.6 * r2));
      if (!motion || t <= 0 || t >= 1 || r2 > 0.15 + 0.5 * fire.light) { show(s, 0); continue; }
      const side = r1 < 0.5 ? -1 : 1;
      const x = open.foot[0] + side * open.wide * (0.75 + 0.35 * r2) + side * 7 * t + 3.2 * Math.sin(t * 6 + turn) * t;
      const y = open.foot[1] - 0.6 * open.tall - (26 + 22 * r2) * t * (1.25 - 0.25 * t);
      s.x = (x - this.d.inside[0]) / this.d.px;
      s.y = (y - this.d.inside[1]) / this.d.px;
      const tint = SPARKS.tints[Math.min(2, Math.floor(t * 3))]!;
      if (s.tintTopLeft !== tint) s.setTint(tint);
      show(s, Math.min(1, 1.5 * (1 - t)));
    }
  }
}

const texture = (p: Loader): string => p.texture.key;

/** The engine keeps the corners and the vertex array of every shader it ever made (Phaser 4.2.1): a room's own go with the visit, as pool-gl.ts frees its. The programs are shared and stay. */
function freeQuads(r: PoolRenderer, quads: readonly Quad[]): void {
  // nothing of the engine's is bound while they go
  r.glWrapper.updateVAO({ vao: null });
  for (const q of quads) {
    for (const { vao } of Object.values(q.programManager.programs) as { vao: PoolRenderer['glVAOWrappers'][number] }[]) {
      const k = r.glVAOWrappers.indexOf(vao);
      if (k >= 0) r.glVAOWrappers.splice(k, 1);
      vao.destroy();
    }
    r.deleteBuffer(q.vertexBufferLayout.buffer);
  }
}

/** How much of a picture shows; at none it is not drawn at all. */
function show(p: Phaser.GameObjects.Image, alpha: number): void {
  if (p.visible !== alpha > 0) p.setVisible(alpha > 0);
  if (alpha > 0 && p.alpha !== alpha) p.setAlpha(alpha);
}
