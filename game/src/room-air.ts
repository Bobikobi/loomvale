/**
 * The air of a painted house by night, and the shadows its fire throws (DECISIONS 2026-12-27, the air by a room's flames). The space by each flame has body: a warm haze, thickest at the flame and gone
 * before the next one, a few specks adrift where the light reaches them, and a thin steam over the pot. Whoever and whatever stands on the floor throws one soft shadow away from the fire, and a person
 * is darker on the side turned from it. All of it is read from the house's sheet (`flamesOf`, `pot`, `throws`, `cover`).
 *
 * One small picture for a room, made on its first visit and kept, holds every piece. The haze and the specks lie at one depth over the glows and the shadows at one depth on the floor, so each is one
 * run of the renderer. By day none of it is drawn.
 */
import type { CandleFlame } from './room-flames';
import type * as Phaser from 'phaser';
import type { RoomSheet } from './house-room';
import { type RoomBox, type Share, GLOW_DEPTH } from './room-shade';

type Spot = readonly [x: number, y: number];

/** The haze round a flame, in room units: how far it reaches to the sides, up and down, how high over the flame it is thickest, and how much of the light it scatters there. */
export interface FlameAir {
  wide: number;
  up: number;
  down: number;
  lift?: number;
  strength: number;
  of: Share;
}
/** A flame's haze in its place, room units. */
export interface RoomHaze extends FlameAir { x: number; y: number }

/** Over the glows and under a strike's light. */
export const HAZE_DEPTH = GLOW_DEPTH + 0.05;
/** On the boards and what lies flat on them, under the feet's own patches; what the shadow would climb is laid over it again (`cover`). */
export const CAST_DEPTH = 0.6;
export const COVER_DEPTH = 0.61;

/** The haze's own step, ms: the flame's. */
const STEP_MS = 75;
/** The floor is seen from above at a slant: a length down the picture is this much of one across it. */
const SLANT = 0.62;
/** What a shadow leaves of the boards by the fire: its darkest colour, a warm near-black. */
const CAST_INK = 0x120f10;
/** The far side of a person keeps this much of its colour, a little cooler than the near one. */
export const FAR_SIDE: Share = [0.8, 0.81, 0.87];
/** How wide a standing body is, and how wide the shadow it throws begins, as shares of its height. */
const BODY_WIDE = 0.42;
const CAST_WIDE = 0.27;
/** How much of the far side's dark stays on one who faces the player: the face is what is looked at, and it stays within 6% of the night's own light. */
const FACED = 0.35;
/** The steam's colour, under a night that is already lit warm by the fire. */
const STEAM = { ink: 0xabaac2, puffs: 3, ms: 5200, rise: 9.5, most: 0.46 } as const;
/** The least share of the puff's alpha while the hearth burns: the room's own light, until the flames are the stronger. */
const DAY_STEAM = 0.7;
/** One speck's colour: a mote in the firelight. */
const SPECK_INK = 0xffcc73;

/** 1 at 0, 0 at 1 and beyond, level at both ends. */
const near = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return 1 - k * k * (3 - 2 * k);
};

/** A slow uneven cloud, 0 to 1: two sizes of the same noise. The place is all it reads. */
export function cloudAt(x: number, y: number): number {
  const dot = (i: number, j: number): number => Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1;
  const layer = (size: number): number => {
    const [i, j] = [Math.floor(x / size), Math.floor(y / size)];
    const [u, v] = [1 - near(x / size - i), 1 - near(y / size - j)];
    const [a, b, c, d] = [dot(i, j), dot(i + 1, j), dot(i, j + 1), dot(i + 1, j + 1)];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  return 0.55 * layer(11.25) + 0.45 * layer(5.5);
}

/** How much light a haze scatters at a place, 0 to its `strength`: thickest at the flame, uneven toward its edge, nothing at the edge itself. */
export function hazeAt(a: RoomHaze, x: number, y: number): number {
  const q = Math.hypot((x - a.x) / a.wide, (y - a.y) / (y < a.y ? a.up : a.down));
  if (q >= 1) return 0;
  const out = Math.min(1, q * 2.2);
  return a.strength * near(q) ** 1.1 * (1 - 0.38 * out + 0.76 * cloudAt(x, y) * out);
}

/** The strongest haze at a place, and which: two never add up, and each place of the room belongs to one picture alone. */
export function hazeUnder(all: readonly RoomHaze[], x: number, y: number): { of: number; a: number } {
  let [of, a] = [-1, 0];
  all.forEach((h, i) => {
    const v = hazeAt(h, x, y);
    if (v > a) [of, a] = [i, v];
  });
  return { of, a };
}

/** The part of the room a haze lies in, in whole units inside `box`. */
export function hazeBox(a: RoomHaze, box: RoomBox): RoomBox {
  const x = Math.max(Math.ceil(box.x), Math.floor(a.x - a.wide));
  const y = Math.max(Math.ceil(box.y), Math.floor(a.y - a.up));
  return { x, y, w: Math.min(Math.floor(box.x + box.w), Math.ceil(a.x + a.wide)) - x, h: Math.min(Math.floor(box.y + box.h), Math.ceil(a.y + a.down)) - y };
}

/** A shadow on the floor: where it begins, which way it falls (radians on the floor, before the slant), how long it is in units and how dark (0 to 1). */
export interface Cast { x: number; y: number; turn: number; long: number; most: number }

/** How far a shadow may fall from (x, y) before it leaves `room`, along (dx, dy) on the floor before the slant, its soft end `side` units wide to each hand. */
export function fallIn(room: RoomBox, x: number, y: number, dx: number, dy: number, side: number): number {
  const far = Math.hypot(dx, dy) || 1;
  const [u, v] = [dx / far, (dy / far) * SLANT];
  const [across, along] = [side * Math.abs(dy / far), side * Math.abs(dx / far) * SLANT];
  const to = (at: number, go: number, low: number, high: number, wide: number) => (Math.abs(go) < 1e-6 ? Infinity : Math.max(0, (go > 0 ? high - wide - at : at - low - wide) / Math.abs(go)));
  return Math.min(to(x, u, room.x, room.x + room.w, across), to(y, v, room.y, room.y + room.h, along));
}

/** The shadow of a thing `tall` units high that stands at (x, y), thrown by a fire on the floor at `fire`: away from it, longer and fainter the farther it stands, and never out of the room. */
export function castOf(fire: Spot, reach: number, x: number, y: number, tall: number, room?: RoomBox, side = 0): Cast {
  const dx = x - fire[0];
  const dy = (y - fire[1]) / SLANT;
  const far = Math.hypot(dx, dy);
  return { x, y, turn: Math.atan2(dy, dx), long: Math.min(tall * (0.55 + far / 32.5), tall * 1.3, room ? fallIn(room, x, y, dx, dy, side) : Infinity), most: near(far / (reach * 1.35)) ** 0.35 };
}

/** The shape of every shadow, `a` along it (0 at the foot, 1 at its end) and `b` across it in widths of the thing: narrow and sharp at the foot, wide and soft where it ends. */
const SHAPE = { before: 0.05, side: 1.25, w: 72, h: 40 } as const;
export function castShape(a: number, b: number): number {
  const t = Math.min(1, Math.max(0, a));
  const front = Math.min(1, Math.max(0, (a + 0.033) / 0.12));
  const edge = Math.min(1, Math.max(0, ((0.36 + 0.62 * t) * Math.sqrt(front) - Math.abs(b)) / (0.075 + 0.37 * t) + 0.5));
  return edge * front * (1 - t) ** 0.55;
}

/** What a person `wide` units across in a picture `frame` units wide keeps of their colour at its two edges, the fire `side` of them (-1 left to 1 right): all of it at the near one, and at the far one so much that the body's own edge comes to `FAR_SIDE`. */
export function sideShare(side: number, wide: number, frame: number): { left: Share; right: Share } {
  const k = (Math.min(1, Math.abs(side)) * 2) / (1 + Math.min(1, wide / frame));
  const far = FAR_SIDE.map((c) => 1 - (1 - c) * k) as unknown as Share;
  return side > 0 ? { left: far, right: [1, 1, 1] } : { left: [1, 1, 1], right: far };
}

/** Where speck `i` hangs at a time, written into `out`, in art pixels about its own place, and how much of it shows: it wanders and never leaves the light. */
export function speckAt(i: number, ms: number, out: { x: number; y: number; a: number }): void {
  out.x = 9 * Math.sin(ms / 3100 + i * 2.4) + 3 * Math.sin(ms / 1300 + i);
  out.y = 7 * Math.sin(ms / 4300 + i * 1.7) + 2 * Math.sin(ms / 1700 + i * 3);
  out.a = 0.8 + 0.2 * Math.sin(ms / 900 + i * 1.3);
}

/** A puff of the pot's steam at a time: how far it has risen (0 to 1) and how much of it shows; it comes out of the mouth and is gone at the top. */
export function puffAt(i: number, ms: number, out: { t: number; a: number }): void {
  out.t = (ms / STEAM.ms + i / STEAM.puffs) % 1;
  out.a = STEAM.most * Math.min(1, out.t * 5) * (1 - out.t) ** 1.2;
}

/** One picture of a room's air: every piece at one texel a unit or its own size, a clear texel round each. */
interface Piece { name: string; w: number; h: number; at: (x: number, y: number) => readonly [r: number, g: number, b: number, a: number] }

function picture(scene: Phaser.Scene, key: string, pieces: readonly Piece[]): boolean {
  if (scene.textures.exists(key)) return true;
  const wide = Math.max(128, ...pieces.map((p) => p.w + 2));
  const spots: Spot[] = [];
  let [x, y, row] = [1, 1, 0];
  for (const p of pieces) {
    if (x + p.w + 1 > wide) [x, y, row] = [1, y + row + 1, 0];
    spots.push([x, y]);
    x += p.w + 1;
    row = Math.max(row, p.h);
  }
  const tex = scene.textures.createCanvas(key, wide, y + row + 1);
  if (!tex) return false;
  const g = tex.getContext();
  const img = g.createImageData(wide, y + row + 1);
  pieces.forEach((p, i) => {
    const [px, py] = spots[i]!;
    for (let v = 0; v < p.h; v++) for (let u = 0; u < p.w; u++) img.data.set(p.at(u + 0.5, v + 0.5).map((c) => Math.round(255 * c)), ((py + v) * wide + px + u) * 4);
    tex.add(p.name, 0, px, py, p.w, p.h);
  });
  g.putImageData(img, 0, 0);
  tex.refresh();
  // smooth, after the upload, which sets the game's own nearest filter again (0 is Phaser.Textures.FilterMode.LINEAR; this file loads no Phaser)
  tex.setFilter(0);
  return true;
}

/** Shadow of one thing: a slanted floor (the container) with the shape turned on it. */
interface Thrown { floor: Phaser.GameObjects.Container; shape: Phaser.GameObjects.Image }

export class RoomAir {
  private readonly haze: Phaser.GameObjects.Image[] = [];
  private readonly specks: { image: Phaser.GameObjects.Image; at: Spot; lit: number }[] = [];
  private readonly steam: Phaser.GameObjects.Image[] = [];
  private readonly things: { it: Thrown; most: number }[] = [];
  private readonly covers: Phaser.GameObjects.Image[] = [];
  /** the shadows of the player and of whoever lives here; one that is hidden from outside (a film of the empty room) stays hidden */
  readonly people: readonly [Phaser.GameObjects.Container, Phaser.GameObjects.Container];
  private readonly thrown: readonly [Thrown, Thrown];
  private readonly fire: Spot;
  private readonly reach: number;
  /** the whole picture of the room, its walls with it: outside it is no floor for a shadow */
  private readonly whole: RoomBox;
  private readonly nightPictures: readonly Phaser.GameObjects.Image[];
  private readonly potAt?: Spot;
  private night = 0;
  /** how dark each person's shadow is at the fire's full light, and that light now */
  private readonly fell = [0, 0];
  private glow = 1;
  private tick = -1;
  private readonly at = { x: 0, y: 0, a: 0 };
  private readonly puff = { t: 0, a: 0 };

  /** `screen`: Phaser's own SCREEN blend mode: the haze lifts what is dark, hardly what is lit, and nothing past white. `sheetKey`: the house's own texture. */
  static make(scene: Phaser.Scene, d: RoomSheet, sheetKey: string, hazes: readonly RoomHaze[], reach: number, box: RoomBox, screen: number): RoomAir | undefined {
    const key = `room-air:${d.id}`;
    const spare = d.pot?.spare.map(([x, y, rx, ry, own]) => [(x - d.inside[0]) / d.px, (y - d.inside[1]) / d.px, rx / d.px, ry / d.px, own ?? d.pot?.keeps ?? 1] as const) ?? [];
    // the pot stands before most of the haze that is by it: it keeps so much of the night's own dark, and the steam passes over it
    const kept = (x: number, y: number): number => spare.reduce((k, [cx, cy, rx, ry, keeps]) => Math.min(k, 1 - keeps * near((Math.hypot((x - cx) / rx, (y - cy) / ry) - 0.8) / 0.4)), 1);
    const boxes = hazes.map((h) => hazeBox(h, box));
    const made = picture(scene, key, [
      ...hazes.map((h, i): Piece => {
        const b = boxes[i]!;
        return { name: `haze${i}`, w: b.w, h: b.h, at: (u, v) => {
          const on = hazeUnder(hazes, b.x + u, b.y + v);
          return on.of === i ? [...h.of, on.a * kept(b.x + u, b.y + v)] : [0, 0, 0, 0];
        } };
      }),
      { name: 'cast', w: SHAPE.w, h: SHAPE.h, at: (u, v) => [1, 1, 1, castShape((u / SHAPE.w) * (1 + SHAPE.before) - SHAPE.before, (v / SHAPE.h - 0.5) * 2 * SHAPE.side)] },
      { name: 'puff', w: 16, h: 16, at: (u, v) => [1, 1, 1, Math.min(1, near(Math.hypot(u - 8, v - 8) / 8) * (0.7 + 0.6 * cloudAt(u * 1.4, v * 1.4)))] },
      { name: 'white', w: 3, h: 3, at: () => [1, 1, 1, 1] },
    ]);
    return made ? new RoomAir(scene, d, key, sheetKey, hazes, reach, boxes, screen) : undefined;
  }

  private constructor(private readonly scene: Phaser.Scene, private readonly d: RoomSheet, private readonly key: string, sheetKey: string, hazes: readonly RoomHaze[], reach: number, boxes: readonly RoomBox[], screen: number) {
    this.reach = reach;
    this.fire = this.unit(d.fire.floor);
    this.whole = { x: -d.inside[0] / d.px, y: -d.inside[1] / d.px, w: d.size[0] / d.px, h: d.size[1] / d.px };
    boxes.forEach((b, i) => this.haze.push(scene.add.image(b.x, b.y, key, `haze${i}`).setOrigin(0).setBlendMode(screen).setDepth(HAZE_DEPTH).setVisible(false)));
    for (const at of d.specks ?? []) {
      const [x, y] = this.unit(at);
      // a speck is as bright as the haze it hangs in, and never quite out
      const lit = 0.3 + 0.5 * Math.min(1, hazeUnder(hazes, x, y).a / 0.2);
      this.specks.push({ image: scene.add.image(x, y, key, 'white').setDisplaySize(1 / d.px, 1 / d.px).setTint(SPECK_INK).setBlendMode(screen).setDepth(HAZE_DEPTH).setVisible(false), at, lit });
    }
    this.potAt = d.pot && this.unit(d.pot.at);
    const stands = d.stand.find((s) => s.id === d.pot?.on);
    if (d.pot) for (let i = 0; i < STEAM.puffs; i++) this.steam.push(scene.add.image(0, 0, key, 'puff').setTint(STEAM.ink).setDepth(stands ? this.unit([0, stands.foot])[1] + 0.02 : 1.7).setVisible(false));
    for (const t of d.throws ?? []) {
      const it = this.throwing();
      const [x, y] = this.unit(t.at);
      this.things.push({ it, most: t.most * this.lay(it, x, y, t.wide / d.px, t.tall / d.px) });
      it.floor.setAlpha(0);
    }
    this.thrown = [this.throwing(), this.throwing()];
    this.people = [this.thrown[0].floor.setAlpha(0), this.thrown[1].floor.setAlpha(0)];
    const sheet = scene.textures.get(sheetKey);
    (d.cover ?? []).forEach(([x, y, w, h], i) => {
      if (!sheet.has(`cover${i}`)) sheet.add(`cover${i}`, 0, d.room[0] + x, d.room[1] + y, w, h);
      this.covers.push(scene.add.image(...this.unit([x, y]), sheetKey, `cover${i}`).setOrigin(0).setScale(1 / d.px).setDepth(COVER_DEPTH).setVisible(false));
    });
    this.nightPictures = [...this.haze, ...this.specks.map((s) => s.image)];
  }

  private unit([x, y]: Spot): [number, number] {
    return [(x - this.d.inside[0]) / this.d.px, (y - this.d.inside[1]) / this.d.px];
  }

  private throwing(): Thrown {
    const shape = this.scene.add.image(0, 0, this.key, 'cast').setOrigin(SHAPE.before / (1 + SHAPE.before), 0.5).setTint(CAST_INK);
    return { floor: this.scene.add.container(0, 0, [shape]).setScale(1, SLANT).setDepth(CAST_DEPTH), shape };
  }

  /** Lays a shadow from (x, y), and says how dark it is there. */
  private lay({ floor, shape }: Thrown, x: number, y: number, wide: number, tall: number): number {
    const c = castOf(this.fire, this.reach, x, y, tall, this.whole, wide);
    floor.setPosition(c.x, c.y);
    shape.setRotation(c.turn).setDisplaySize(c.long * (1 + SHAPE.before), 2 * SHAPE.side * wide);
    return c.most;
  }

  /** A person who moved, or a night that did: their shadow, and what the two edges of their picture (`frame` units wide) keep of their colour. `who`: 0 the player, 1 whoever lives here; `faces`: their face is turned to the one who looks at the screen. */
  person(who: 0 | 1, x: number, soles: number, tall: number, frame: number, night: number, faces: boolean): { left: Share; right: Share } {
    // it begins under the soles, inside the patch the feet have
    const most = this.lay(this.thrown[who], x, soles - tall / 32, CAST_WIDE * tall, tall * 0.96);
    this.fell[who] = night * most;
    this.people[who].setAlpha(this.fell[who]! * this.glow);
    const side = Math.max(-1, Math.min(1, (this.fire[0] - x) / (tall / 3)));
    return sideShare((faces ? FACED : 1) * side * night * Math.min(1, 1.6 * most), BODY_WIDE * tall, frame);
  }

  /** The fire's light now, 0 to 1: the shadows it throws of people are as strong. */
  fireAt(glow: number): void {
    if (glow === this.glow) return;
    this.glow = glow;
    for (let i = 0; i < 2; i++) if (this.fell[i]! > 0) this.people[i]!.setAlpha(this.fell[i]! * glow);
  }

  private sun = false;

  daylight(sun: boolean): void {
    if (sun === this.sun) return;
    this.sun = sun;
    this.coverFurniture(sun || this.night > 0);
  }

  private coverFurniture(visible: boolean): void {
    for (const p of this.covers) if (p.visible !== visible) p.setVisible(visible);
  }

  /** One frame. `night`: how far the night is laid while the flames are lit, 0 by day. Without motion everything hangs where it is. */
  step(time: number, night: number, motion: boolean, fire: boolean, candles?: readonly CandleFlame[], breath?: number, flameChanged = false): void {
    const now = motion ? time : 0;
    const tick = Math.floor(now / STEP_MS);
    const steaming = fire && this.steam.length > 0;
    const steamChanged = steaming !== (this.steam[0]?.visible ?? false);
    const nightChanged = night !== this.night;
    const advance = steamChanged || nightChanged || (tick !== this.tick && (night > 0 || steaming));
    if (steamChanged) for (const puff of this.steam) puff.setVisible(steaming);
    if (nightChanged) {
      const lit = night > 0;
      if (lit !== this.night > 0) {
        for (const p of this.nightPictures) p.setVisible(lit);
        this.coverFurniture(lit || this.sun);
      }
      for (const t of this.things) t.it.floor.setAlpha(night * t.most);
      this.night = night;
    }
    if (!advance && !flameChanged) return;
    if (night > 0) {
      const firstCandle = 1 + Number(!!this.d.lantern);
      for (let i = 0; i < this.haze.length; i++) {
        const haze = this.haze[i]!;
        const candle = candles?.[i - firstCandle];
        if (candle) {
          // it stays where it was cut: moved, it would open a dark line toward the haze beside it
          haze.setAlpha(night * 0.96 * candle.strength);
        } else if (advance || (i === 0 && breath !== undefined)) {
          const open = i === 0 && breath !== undefined
            ? 0.92 + 0.08 * breath
            : 0.96 + 0.04 * Math.sin(tick * 0.44 + i * 2) * Math.sin(tick * 0.17 + i);
          haze.setAlpha(night * open);
        }
      }
    }
    if (!advance) return;
    this.tick = tick;
    if (night > 0) {
      const px = this.d.px;
      for (let i = 0; i < this.specks.length; i++) {
        const s = this.specks[i]!;
        speckAt(i, now, this.at);
        // on the picture's own pixels
        s.image.setPosition((Math.round(s.at[0] + this.at.x) + 0.5 - this.d.inside[0]) / px, (Math.round(s.at[1] + this.at.y) + 0.5 - this.d.inside[1]) / px).setAlpha(night * s.lit * this.at.a);
      }
    }
    if (!steaming || !this.potAt) return;
    const [x, y] = this.potAt;
    const steamLight = Math.max(night, DAY_STEAM);
    for (let i = 0; i < this.steam.length; i++) {
      puffAt(i, now, this.puff);
      const { t, a } = this.puff;
      const r = 1.8 + 1.7 * t;
      this.steam[i]!.setPosition(x + (0.4 + 0.5 * t) * Math.sin(t * 5 + i * 2), y - STEAM.rise * t).setDisplaySize(2 * r, 2.4 * r).setAlpha(steamLight * a * (this.d.pot?.steam ?? 1));
    }
  }
}
