/**
 * A shop you walk into (DECISIONS.md, 2026-10-11, the shop interior; frame C
 * is the compass): one room, the door at the bottom, a runner that leads to
 * the counter with the keeper behind it, and the back wall that shows the
 * trade. The keeper's place on the map is the shop's door; walking up into it
 * opens this scene over the valley, and walking out of the door closes it.
 *
 * Nothing here is a kernel position. While the player is inside, the session
 * keeps them on the doorstep, so a trade across the counter is a trade at the
 * door, and the valley's clock runs on in the world scene behind. The player
 * walks the room as they walk the valley: the same free body (walking.ts).
 */
import * as Phaser from 'phaser';
import { type Bundle, type SpriteInfo, gaitStepMs, minuteOfDay, walkStepMs } from '@game/kernel';
import { app } from '../app';
import { sound } from '../audio';
import { uiOriginals } from '../cast-scale-ui';
import { FOOD_PROPS, HOME_PROPS, NATIVE, PLAYER_ROOM_ART_H, SOLE_UP, clipLay, houseZoom, keeperScale, nativeEntries, nativeStep, raceTall } from '../room-native';
import { CELLAR_LIGHT, GLOW_DEPTH, type RoomBox, type RoomGlow, type RoomLight, SHADE_DEPTH, STOVE_LIGHT, STRIKE_DEPTH, SUN_PATCH_FAR, doorPool, glowBox, glowUnder, nightBox, roomGainPicture, roomGlow, roomGlowPicture, roomShade, shadeUnder, stairsPool, windowPool } from '../room-shade';
import { roomCentreY, roomZoom } from '../room-view';
import { RoomAir } from '../room-air';
import { LAMP_LIT, type LitFrame, RoomLit, flamesLaid, formedUrl, lampUp, litKey, litUrl } from '../room-lit';
import { HouseRoom, type RoomSheet, houseFlameGlows, houseHazes, houseKey, houseLights, houseUrl, pictureBox, windowAt } from '../house-room';
import { strikeGain, strikeOf, STRIKE_TEXEL } from '../room-strike';
import { BODY, CELL, HOUSES, type House, cellsOf, houseBlocked, houseFaces, houseStairsTop } from '../room-house';
import { type Outside, paneInk, windowLook } from '../room-window';
import { BARREL, BED, DESK, HOME_BACK_ROWS, HOME_COLS, HOME_ROWS, HOST_TILE, type HomeFace, LAMP, SHELF, STAIRS, STAIRS_TOP, CELLAR_LINE, WALL_PIECE, homeBlocked, homeFaces } from '../room-home';
import { ROOM_DOORS } from '../room-door';
import { type Mind, type PersonSpec, aliveWith, newMind, personOf, sheetPath, step as stepPerson } from '../townsfolk';
import { roomContact, solesUp } from '../room-contact';
import { RoomSound, kitCloths, roomCloths, walkCycle } from '../room-sound';
import { RICH, T } from '../config';
import { type ClipSprite } from '../clips';
import { FIRST_CELL } from '../figure-cell';
import { roomFigure } from '../figure-base';
import { standTall } from '../contact';
import { adopt, densityOf, footOrigin, kitImage, kitSprite, retex, retexAt, standingRows, unitOf } from '../kitart';
import { ART_PX, Walker, agrees, facing8For, facingFor, type Facing8 } from '../walking';
import { pixelRatio, worldToPage } from '../view';
import { FIGURE_NATIVE_ART_H } from '../contact';
import { figureBox, type Box } from '../signature';
import { DIRS, type Dir } from '../input';
import type { GameSession } from '../session-surface';
import { poseFrame, standingFrame, strideFrame } from '../work';
import { SKIN_RED, shareTint, sideTint, skinRed, skinShare } from '../room-skin';
import { gainBlend } from '../painted-pool';
import { RoomDay } from '../room-day';
import { type HourLight, personDay } from '../room-hours';
import { RING, type RingAt, TargetRings } from '../target-ring';
import type { WorldScene } from './world';

export const ROOM = 'room';
const NIGHT_HEARD_MS = 2600;

const FACINGS: readonly Dir[] = ['up', 'down', 'left', 'right'];
const LOOKS: readonly Facing8[] = ['up', 'down', 'left', 'right', 'up_left', 'up_right', 'down_left', 'down_right'];

/** The room in tiles: the back wall takes three rows, the keeper's floor one, the counter the next. */
export const COLS = HOME_COLS;
export const ROWS = HOME_ROWS;
/** The middle column, and the tile there that the keeper of a plain shop stands on, behind the counter. */
const MIDDLE = 3;
const KEEPER_TILE = [MIDDLE, 3] as const;
/** The row of the counter, and the one a customer stands in to talk across it. */
export const COUNTER_ROW = 4;
/** The rim of the outer wall around the room, in world units. */
const RIM = 4;
/** The room up to its beams' outer edge: the night's shade and the lamp's light end there. */
const NIGHT = nightBox(COLS * T, ROWS * T, RIM);
/** The glow of the plain rooms' one flame, the lantern or the stove: how far it reaches and how strong it is (room-shade.ts `roomGlow`). */
const PLAIN_GLOW = { r: 36, strength: 0.8 } as const;
/** The glows at full night: whole where they brighten what they light in its own colour; less where they can only be added (no WebGL), which lifts what is black like a haze. */
const GLOW_GAIN = 1;
const GLOW_ADDED = 0.42;
/** A strike's light at its brightest where it can only be added. */
const STRIKE_ADDED = 0.12;
/** The window of the plain home, the middle of its glass. */
const HOME_WINDOW = windowPool(13.4, 23);
/** Where someone stood, and how dark it was, how far the glows were laid, when their share of the fire's light was last worked out. */
interface Held { day?: HourLight; x: number; y: number; dark: number; glow?: number; flip: boolean; wide: number; faces: boolean }
/** What a person's skin is held under white in: the room's lights and glows, and where the player and the character stood last. */
interface Burns { lights: readonly RoomLight[]; glows: readonly RoomGlow[]; adds: boolean; held: readonly [Held, Held] }
/** How often a room's window looks outside, ms. */
const LOOK_MS = 250;
const INK = 0x1b1a2e;
const WOOD = 0x6e4226;
const DARK_WOOD = 0x3d2618;
const CREAM = 0xebd3a2;


/** The look of each room, by the shop's `interior` (schema: ShopBody). */
export type Look = 'food';

/**
 * The room is laid out in whole tiles for the sheets as the kit draws them: the counter spans five, the wall two runs of three and a half, the figure stands about
 * one tile tall. A painted land shows its cast at the reduced size (painted-scale.ts), which left the pieces three quarters of their place and the player the smallest
 * thing in the room. So the room reads the native sheet of every piece it draws, and the player's own walk sheets, under their own names
 * (`room:` + ref); on the pixel ground nothing was reduced and nothing is loaded. The world scene calls this as the player steps in, so the sheets come in during the
 * fade and the room is built whole: true when something was queued (the caller starts the loader and waits for it).
 */
export function queueRoomSheets(scene: Phaser.Scene, b: Bundle, npcId: string, playerFrame: (dir: Dir, pose: string, look: Facing8) => { key: string }): boolean {
  const refs = new Set<string>();
  // a shop drawn as one painting takes no piece of the kit; a home's cellar is built from them. The plain room of a shop whose painting did not come shows the sheets the game started with
  if (b.npcs[npcId]?.home || !HOUSES[npcId]) for (const n of [...FOOD_PROPS, ...HOME_PROPS]) refs.add(`core/base-kit:props/${n}`);
  for (const dir of FACINGS) for (const look of LOOKS) refs.add(playerFrame(dir, 'walk', look).key);
  // whose room it is may be in it, at home (home-hours.ts) or behind the counter: their still, or every sheet of their own
  const owner = b.npcs[npcId];
  if (owner) {
    const own = owner.sprite.slice(0, owner.sprite.indexOf(':') + 1) + `chars/${personOf(owner.sprite)?.person}_`;
    refs.add(owner.sprite);
    for (const ref of Object.keys(b.sprites)) if (ref.startsWith(own)) refs.add(ref);
  }
  let queued = false;
  // the house stepped into, where it is drawn as one painting: its sheet and its rows. Where they are missing the cottage of kit pieces is drawn
  const sheet = HOUSES[npcId]?.sheet;
  // each asked for on its own: a file that failed on one visit is fetched again on the next
  if (sheet && !scene.textures.exists(houseKey(sheet))) {
    scene.load.image(houseKey(sheet), HOUSES[npcId]?.lit ? formedUrl(sheet) : houseUrl(sheet, 'png'));
    queued = true;
  }
  if (sheet && !scene.cache.json.exists(houseKey(sheet))) {
    scene.load.json(houseKey(sheet), houseUrl(sheet, 'json'));
    queued = true;
  }
  if (sheet && HOUSES[npcId]?.lit && !scene.textures.exists(litKey(sheet))) {
    scene.load.image(litKey(sheet), litUrl(sheet));
    queued = true;
  }
  for (const [key, info] of nativeEntries(refs, uiOriginals)) {
    // the entry is written every time: the bundle's table is what the density and the fit are read from
    (b.sprites as Record<string, SpriteInfo>)[key] = info;
    if (scene.textures.exists(key)) continue;
    if (info.frames > 1) scene.load.spritesheet(key, info.url, { frameWidth: info.w, frameHeight: info.h });
    else scene.load.image(key, info.url);
    queued = true;
  }
  return queued;
}

/** A door that never opens answers in one line. */
const SHUT_DOOR: HomeFace = { label: 'Try the door', act: { kind: 'note', text: 'The door is shut.', by: '' } };

const same = (a: Outside, b: Outside | undefined): boolean => !!b && (Object.keys(a) as (keyof Outside)[]).every((k) => a[k] === b[k]);

export interface RoomData {
  npc: string;
  world: WorldScene;
  /** called once the player has walked out of the door */
  onLeave: () => void;
  /** a home's cellar, not its house room (the stairs restart the scene with this set) */
  cellar?: boolean;
  /** the player has just come up the cellar stairs: they stand beside them, not at the door */
  up?: boolean;
}

/** The homes whose cellar line was said in this page's life. */
const CELLAR_TOLD = new Set<string>();
/** How long the dark at the door is held at most for a valley that rested behind the room (world.ts valleyReady). */
const LEAVE_HOLD_MS = 300;

export class RoomScene extends Phaser.Scene {
  private b!: Bundle;
  private world!: WorldScene;
  private npcId = '';
  /** the room is a character's home (no keeper, no counter): its door says "house" */
  private home = false;
  /** the room is the cellar under a home: a bed, and the stairs up where the door is */
  private cellar = false;
  /** the night in the bed is passing: the room is dark, takes no input, and the day's summary waits for the light (ui.ts, tellMorning) */
  sleeping = false;
  /** the player came up the stairs, so they start beside them */
  private came: 'door' | 'stairs' = 'door';
  private onLeave: () => void = () => undefined;
  /** the player's feet, in art pixels of the room, and where they face */
  body = new Walker();
  /** the painted house this room is, with its picture; undefined for a shop, a cellar and a home whose painting is not there */
  private house: { map: House; room: HouseRoom; shade: readonly [number, number, number] } | undefined;
  /** the walk map: its tiles, the side of one in room units, and the column of the way in */
  private grid = { cols: COLS, rows: ROWS, cell: T, door: MIDDLE };
  facing: Dir = 'up';
  private look: Facing8 = 'up';
  leaving = false;
  /** on the way out to the valley (the stairs down to the cellar only set `leaving`): the valley works again from here (world.ts valleyRests) */
  goingOut = false;
  /** when the fade out was over and the valley was not ready yet: the dark is held for it, LEAVE_HOLD_MS at most */
  private heldAt: number | undefined;
  /** built and drawn: before it, the player is still in the valley as far as the e2e is concerned */
  ready = false;
  private solid = new Set<string>();
  /** the pieces the player can face, by tile "x,y": the desk to search, the map to read, the counter to talk across */
  private faces = new Map<string, HomeFace>();
  private player!: Phaser.GameObjects.Sprite;
  /** the character in their own home (home-hours.ts) or behind their counter, and their own life where they have sheets of their own; undefined while they are out */
  private host: Phaser.GameObjects.Sprite | undefined;
  private hostLife: { spec: PersonSpec; prefix: string; mind: Mind; spokenAt: number | undefined; thunderAt?: number; window?: { dx: number; dy: number } } | undefined;
  private readonly rings = new TargetRings(this);
  private window: Phaser.GameObjects.Sprite | undefined;
  private roomDay: RoomDay | undefined;
  /** a strike's light from the window, one picture over the room, seen only while a stroke lasts (room-strike.ts): its day's or its night's; undefined in a room with no window */
  private strike: Phaser.GameObjects.Image | undefined;
  private strikeKeys: { day: string; night: string } | undefined;
  /** the most of `strike` */
  private strikeMost = 1;
  /** the stroke the room was last lit by */
  private flash = 0;
  /** the lantern of a home, its flame out by day, and the light around it */
  private lamp: Phaser.GameObjects.Sprite | undefined;
  /** the glows of all the room's flames, one picture over the shade (room-shade.ts) */
  private glow: Phaser.GameObjects.Image | undefined;
  private readonly candleGlows: { image: Phaser.GameObjects.Image; x: number; y: number }[] = [];
  /** the most of `glow` at full night */
  private glowMost = GLOW_GAIN;
  /** the lights and the glow a person's skin is held under white in (room-skin.ts); none: the room has no glow */
  private burns: Burns | undefined;
  /** the night over the whole room (room-shade.ts) */
  private shade: Phaser.GameObjects.Image | undefined;
  private motes: Phaser.GameObjects.Particles.ParticleEmitter | undefined;
  /** a painted house's air by night and the shadows of its fire (room-air.ts) */
  private air: RoomAir | undefined;
  /** a house lit by its flames: their light, every object's shades and the air (room-lit.ts); undefined in any other room, which `shade` and `glow` light */
  private lit: RoomLit | undefined;
  private readonly litNow: LitFrame = { time: 0, minute: 0, night: 0, dark: 0, flash: 0, motion: true };
  private prompt = '';
  /** what the valley had outside when the window was last set */
  private seen: Outside | undefined;
  private seenPointShares: number[] = [];
  /** scene ms of the window's next look outside */
  private nextLook = 0;

  constructor() {
    super(ROOM);
  }

  /** The tile under the player's feet. */
  get pos(): [number, number] {
    return this.body.tile();
  }

  /** Whether the body is walking: the e2e waits on it. */
  get moving(): boolean {
    return this.body.moving;
  }

  init(data: RoomData): void {
    this.b = app.bundle;
    this.world = data.world;
    this.npcId = data.npc;
    this.onLeave = data.onLeave;
    this.leaving = false;
    this.goingOut = false;
    this.heldAt = undefined;
    this.sleeping = false;
    this.ready = false;
    this.home = false;
    this.house = undefined;
    this.zoom = undefined;
    this.contact = undefined;
    this.grid = { cols: COLS, rows: ROWS, cell: T, door: MIDDLE };
    this.body = new Walker();
    this.cellar = data.cellar === true;
    this.came = data.up ? 'stairs' : 'door';
    // coming up, the body stands beside the stairs and looks back at them (they are on its left)
    this.facing = this.came === 'stairs' ? 'left' : 'up';
    this.look = this.facing;
    this.prompt = '';
    this.seen = undefined;
    this.solid.clear();
    this.faces = new Map();
    this.window = undefined;
    this.host = undefined;
    this.hostLife = undefined;
    this.roomDay = undefined;
    this.strike = undefined;
    this.strikeKeys = undefined;
    this.flash = 0;
    this.glow = this.shade = undefined;
    this.candleGlows.length = 0;
    this.glowMost = GLOW_GAIN;
    this.burns = undefined;
    this.lamp = undefined;
    this.motes = undefined;
    this.air = undefined;
    this.lit = undefined;
  }

  /** The sheet a ref is drawn from in the room: its native copy where a painted land reduced it, else itself. */
  private sheet(ref: string): string {
    return this.textures.exists(NATIVE + ref) ? NATIVE + ref : ref;
  }

  create(): void {
    const npc = this.b.npcs[this.npcId]!;
    sound.underground(this.cellar);
    this.cameras.main.setBackgroundColor(INK);
    // a character's home is a room with no counter; a shop is its keeper's painted house, and where its picture did not come, the plain room of its `interior`
    if (npc.home) {
      this.home = true;
      sound.near('bed', 'drawer', 'papers');
      if (this.cellar || !this.furnishHouse()) {
        this.grid.door = ROOM_DOORS.home;
        this.shell(HOME_BACK_ROWS);
        if (this.cellar) this.furnishCellar();
        else this.furnishHome();
      }
      // whose house it is, painted or not: at home by their hours or for shelter. Asked once: nobody comes or goes in front of her
      if (!this.cellar && this.world.settleHome(this.npcId)) this.seatHost();
    } else {
      const look = (this.b.shops[npc.shop ?? '']?.interior ?? 'food') as Look;
      const painted = this.furnishHouse();
      if (!painted) {
        this.grid.door = ROOM_DOORS[look] ?? MIDDLE;
        this.shell();
        if (look === 'food') this.furnishFood();
      }
      if (painted || look === 'food') this.seatHost();
    }
    const top = this.house ? houseStairsTop(this.house.map) : STAIRS_TOP;
    this.body.place(this.came === 'stairs' && top ? [top[0], top[1]] : [this.grid.door, this.grid.rows - 1]);
    this.player = kitSprite(this, 0, 0, this.sheet(this.world.playerFrame('up').key), 1).setOrigin(0.5, 1);
    if (RICH.detail && app.painted) this.contact = roomContact(this, this.tall, INK);
    this.drawBody();
    this.faceFrame();
    this.rings.reset();
    this.scale.on('resize', this.fit, this);
    this.events.once('shutdown', () => {
      // the valley holds this scene again a step before the next visit builds it (world.ts, enter): until then it takes no lightning, and nothing destroyed with this visit is touched
      this.ready = false;
      this.ear?.end();
      sound.underground(false);
      this.strike = undefined;
      this.scale.off('resize', this.fit, this);
      app.ui.setPrompt('');
    });
    const sheet = this.house?.room.data;
    let sparks: Phaser.GameObjects.Particles.ParticleEmitter | undefined;
    this.ear = new RoomSound(sheet, sheet ? roomCloths(sheet) : kitCloths(this.grid.door, this.grid.rows, this.cellar), (x, y, count) => {
      sparks ??= this.add.particles(0, 0, 'fx-spark', {
        emitting: false, speedX: { min: -6, max: 6 }, speedY: { min: -16, max: -7 },
        lifespan: 420, alpha: { start: 1, end: 0 }, maxAliveParticles: 12,
      }).setDepth(GLOW_DEPTH + 1);
      return !!sparks.explode(count, x, y);
    });
    // the fire's voice begins here, behind the fade, and never on a step
    this.ear.listen(0, this.player.x, this.player.y);
    this.fit();
    if (RICH.light) this.cameras.main.fadeIn(260, 27, 26, 46);
    // the first way down says what the cellar is, in the character's voice
    if (this.cellar && !CELLAR_TOLD.has(this.npcId)) {
      this.time.delayedCall(450, () => {
        // told once it is on the screen: a player who turns back on the stairs before that hears it the next time
        CELLAR_TOLD.add(this.npcId);
        app.ui.note(CELLAR_LINE, npc.name);
      });
    }
    this.ready = true;
  }

  // ------------------------------------------------------------ building

  private base(name: string): string {
    return `core/base-kit:${name}`;
  }

  private ref(name: string): string {
    return this.sheet(this.base(name));
  }

  private has(name: string): boolean {
    return this.textures.exists(this.ref(name));
  }

  /** A piece with its top-left corner at (x, y) in room units. */
  private at(name: string, x: number, y: number, depth: number, frame = 0): Phaser.GameObjects.Image | undefined {
    if (!this.has(name)) return undefined;
    return kitImage(this, x, y, this.ref(name), frame).setOrigin(0).setDepth(depth);
  }

  /** A piece standing with its feet at (cx, bottom): it sorts with the player by its feet, on a soft shadow. */
  private stand(name: string, cx: number, bottom: number): Phaser.GameObjects.Image | undefined {
    if (!this.has(name)) return undefined;
    if (RICH.detail) {
      const w = this.b.sprites[this.ref(name)]?.w ?? 16;
      const d = this.b.sprites[this.ref(name)]?.density ?? 1;
      this.add.ellipse(cx, bottom, (w / d) * 0.9, 3, INK, 0.3).setDepth(1.5);
    }
    return kitImage(this, cx, bottom, this.ref(name)).setOrigin(0.5, 1).setDepth(bottom);
  }

  private block(x: number, y: number): void {
    this.solid.add(`${x},${y}`);
  }

  /** The outer wall around the room and the door gap at the bottom, shared by every look; the back `backRows` rows are no place for the player to stand. */
  private shell(backRows = COUNTER_ROW): void {
    const g = this.add.graphics().setDepth(5000);
    const w = COLS * T;
    const h = ROWS * T;
    g.fillStyle(INK).fillRect(-RIM, -RIM, w + 2 * RIM, RIM).fillRect(-RIM, h, w + 2 * RIM, RIM);
    g.fillRect(-RIM, 0, RIM, h).fillRect(w, 0, RIM, h);
    g.fillStyle(WOOD).fillRect(-RIM + 1, -RIM + 1, w + 2 * RIM - 2, RIM - 1).fillRect(-RIM + 1, h, w + 2 * RIM - 2, RIM - 1);
    g.fillRect(-RIM + 1, 0, RIM - 1, h).fillRect(w, 0, RIM - 1, h);
    g.fillStyle(DARK_WOOD).fillRect(-RIM + 1, -RIM + 1, w + 2 * RIM - 2, 1).fillRect(-RIM + 1, h + RIM - 2, w + 2 * RIM - 2, 1);
    // the doorway: a gap in the bottom wall with daylight on its sill; a cellar's gap is the foot of its stairs, a wooden step with no daylight
    const dx = this.grid.door * T - 2;
    g.fillStyle(INK).fillRect(dx, h, T + 4, RIM);
    g.fillStyle(DARK_WOOD).fillRect(dx + 1, h, T + 2, RIM - 1);
    g.fillStyle(this.cellar ? WOOD : CREAM).fillRect(dx + 1, h + RIM - 2, T + 2, 1);
    // the back three rows and the keeper's floor are no place for a customer
    for (let y = 0; y < backRows; y++) for (let x = 0; x < COLS; x++) this.block(x, y);
  }

  /**
   * A character's house, the first look (`cottage`, DECISIONS 2026-12-21): the shop's plank floor and plaster wall, the window with its light on the floor, a mat inside the
   * door, a runner from it, and nothing behind a counter: the room is the player's. The furniture each house lists comes from its own row, as the desk and the stairs will.
   */
  private furnishHome(): void {
    for (let y = HOME_BACK_ROWS; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const v = (x * 7 + y * 13) % 5;
        this.at(v === 1 ? 'tiles/planks_1' : v === 3 ? 'tiles/planks_2' : 'tiles/planks', x * T, y * T, 0);
      }
    }
    this.at('props/room_wall_left', 0, 0, 1);
    this.at('props/room_wall_right', 56, 0, 1);
    this.add.rectangle(0, HOME_BACK_ROWS * T, COLS * T, 3, INK, 0.35).setOrigin(0).setDepth(1.2);
    if (this.has('props/shop_window')) this.window = adopt(this.add.sprite(1, 12, this.ref('props/shop_window'), 0)).setOrigin(0).setDepth(2);
    // the runner ends a strip of floor before the mat, so the two read as two cloths
    this.at('props/runner', this.grid.door * T + T / 2 - 12, 5 * T - 12, 1);
    this.at('props/door_mat', this.grid.door * T, ROWS * T - 8, 1.1);
    // the pieces its character's content gives it: a desk to search, a map to read (room-home.ts); a piece is drawn and faced only where the data says so
    this.faces = homeFaces(this.b, this.npcId);
    const desk = [...this.faces.values()].some((f) => f.act.kind === 'search');
    if (desk) {
      const info = this.b.sprites[this.ref('props/maru_desk')];
      if (info) this.at('props/maru_desk', DESK.x, DESK.bottom - info.h / (info.density ?? 4), DESK.bottom);
    }
    if ([...this.faces.values()].some((f) => f.act.kind === 'note')) this.at('props/maru_map', WALL_PIECE.x, WALL_PIECE.y, 2);
    // the cottage's own furniture, from the existing kit (the shelf and the barrel stand on the floor); every body the room blocks is named in room-home.ts, one list the test reads too
    // the stairs down to the cellar, a hole in the floor on the left wall, only where the home has a bed
    if ([...this.faces.values()].some((f) => f.act.kind === 'stairs')) this.at(`props/${STAIRS.prop}`, STAIRS.tile[0] * T, (STAIRS.tile[1] + 1) * T - 16, 1.1);
    this.stand(`props/${SHELF.name}`, SHELF.cx, SHELF.bottom);
    this.stand(`props/${BARREL.name}`, BARREL.cx, BARREL.bottom);
    for (const k of homeBlocked(this.b, this.npcId)) this.solid.add(k);
    // one lantern over the desk, on its chain from the beam: the room's light at night
    if (this.has('props/hanging_lantern')) this.lamp = adopt(this.add.sprite(LAMP.x, LAMP.top, this.ref('props/hanging_lantern'), 0)).setOrigin(0.5, 0).setDepth(2);
    if (RICH.light) {
      const pane = this.window && HOME_WINDOW;
      const floor = { x: 0, y: HOME_BACK_ROWS * T, w: COLS * T, h: (ROWS - HOME_BACK_ROWS) * T };
      const lamp = this.lamp && { x: LAMP.x, y: LAMP.flame, heart: LAMP.heart, reach: LAMP.reach };
      const glows = lamp ? [roomGlow(lamp.x, lamp.y, PLAIN_GLOW.r, PLAIN_GLOW.strength)] : [];
      if (pane) this.roomDay = RoomDay.make(this, 'home', NIGHT, floor, pane, glows);
      if (lamp || pane) {
        const stairs = [...this.faces.values()].some((f) => f.act.kind === 'stairs');
        const lights = [...(lamp ? [lamp] : []), HOME_WINDOW, this.wayOut(),
          ...(stairs ? [stairsPool((STAIRS.tile[0] + 0.5) * T, (STAIRS.tile[1] + 0.5) * T)] : [])];
        this.darken(stairs ? 'home-stairs' : 'home', lights, glows, NIGHT, pane);
      }
    }
    if (RICH.motion && this.textures.exists('fx-mote')) {
      this.motes = this.add
        .particles(0, 0, 'fx-mote', {
          x: { min: 6, max: 40 },
          y: { min: 52, max: SUN_PATCH_FAR },
          speedX: { min: 1, max: 3 },
          speedY: { min: -2, max: 2 },
          lifespan: { min: 2500, max: 4500 },
          alpha: { values: [0, 0.6, 0] },
          frequency: 500,
          maxAliveParticles: 8,
        })
        .setDepth(1.4);
    }
  }

  /** The character at home, or the keeper behind the counter: they stand in their place, as tall as she is, and are talked to from any side. Their sheets are the valley's own, from the native copy where a painted land reduced them. */
  private seatHost(): void {
    const npc = this.b.npcs[this.npcId]!;
    const prefix = npc.sprite.slice(0, npc.sprite.indexOf(':') + 1);
    const spec = personOf(npc.sprite);
    const own = spec !== undefined && aliveWith(this.world.sheetsOf(spec, prefix));
    const ref = own ? `${prefix}${sheetPath(spec.person, 'idle', 'front')}` : npc.sprite;
    const key = this.sheet(ref);
    if (!this.textures.exists(key)) return;
    // a painted house keeps its own place for them, on its own finer map
    const [x, y, w, h] = this.house?.map.host ?? [...(this.home ? HOST_TILE : KEEPER_TILE), 1, 1];
    const cell = this.grid.cell;
    const cx = (x + w / 2) * cell;
    const bottom = (y + h) * cell + (this.house?.map.hostDown ?? 0);
    // the patch under the player's feet, under theirs too; the room of kit pieces keeps its keepers' plain one
    if (RICH.detail && this.house) roomContact(this, BODY, INK).setPosition(cx, bottom);
    else if (RICH.detail) this.add.ellipse(cx, bottom, T * 0.8, 3, INK, 0.3).setDepth(1.5);
    const host = (this.host = kitSprite(this, cx, bottom, key, 0).setOrigin(0.5, 1).setDepth(bottom));
    const tall = this.house && standTall(standingRows(host.texture), BODY);
    const scale = tall?.scale ?? keeperScale(ref, densityOf(key));
    host.setData('base', scale).setScale(scale);
    if (tall) host.setOrigin(0.5, tall.origin);
    if (own) this.hostLife = { spec, prefix, mind: newMind(this.npcId, this.time.now), spokenAt: undefined };
    // one with no sheets of their own breathes, no more
    else if (RICH.motion) this.tweens.add({ targets: host, scaleY: scale * 1.03, duration: 1000, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    // from their eyes, not their feet: the window is a thing on the wall
    if (this.hostLife && this.house) {
      const pane = windowAt(this.house.room.data);
      this.hostLife.window = { dx: (pane.x - cx) / T, dy: (pane.y - (bottom - BODY * 0.9)) / T };
    }
    for (const c of cellsOf([x, y, w, h])) {
      this.solid.add(c);
      this.faces.set(c, this.talkFace);
    }
  }

  /** What facing the character, or the counter they stand behind, offers. */
  private get talkFace(): HomeFace {
    return { label: `Talk to ${this.b.npcs[this.npcId]?.name ?? this.npcId}`, act: { kind: 'talk' } };
  }

  /** The life the character has in the valley (townsfolk.ts): the quiet stand, the turn to her, the small action when spoken to. A picture changes only when it is another one. */
  private liveHost(time: number): void {
    const h = this.hostLife;
    const spr = this.host;
    if (!h || !spr) return;
    stepPerson(h.spec, h.mind, {
      now: time,
      dx: (this.player.x - spr.x) / T,
      dy: (this.player.y - spr.y) / T,
      spokenAt: h.spokenAt,
      thunderAt: h.thunderAt,
      window: h.window,
      talking: !!app.ui?.boxed,
      motion: RICH.motion,
      sheets: this.world.sheetsOf(h.spec, h.prefix),
    });
    const ref = this.sheet(`${h.prefix}${sheetPath(h.spec.person, h.mind.move, h.mind.view)}`);
    // every sheet of a person is cut in one frame, so the size set in seatHost holds for all of them
    if (spr.texture.key !== ref) spr.setTexture(ref, h.mind.frame);
    else if (String(spr.frame.name) !== String(h.mind.frame)) spr.setFrame(h.mind.frame);
    if (spr.flipX !== h.mind.flip) spr.setFlipX(h.mind.flip);
  }

  /** A character's own house, from its painting (house-room.ts), on its own finer walk map (room-house.ts). False when its picture did not come. */
  private furnishHouse(): boolean {
    const map = HOUSES[this.npcId];
    const key = map && houseKey(map.sheet);
    const data = key && this.textures.exists(key) ? (this.cache.json.get(key) as RoomSheet | undefined) : undefined;
    if (!map || data?.format !== 1) return false;
    this.grid = { cols: map.cols, rows: map.rows, cell: CELL, door: map.door };
    this.body = new Walker(CELL * (ART_PX / T));
    const room = new HouseRoom(this, data, Phaser.BlendModes.ADD, this.world.roomPoints(map.outside.piece, data.window.panes));
    const { MULTIPLY, ADD, NORMAL } = Phaser.BlendModes;
    this.lit = RICH.light ? RoomLit.make(this, data, gainBlend(this), { multiply: MULTIPLY, add: ADD, normal: NORMAL }, this.came === 'door') : undefined;
    room.prepareFlames(!!this.lit);
    for (const k of houseBlocked(map)) this.solid.add(k);
    // what the character's content gives (room-home.ts) is offered by the house's own pieces
    const given = [...homeFaces(this.b, this.npcId).values()];
    const offer = { search: given.find((f) => f.act.kind === 'search'), map: given.find((f) => f.act.kind === 'note'), stairs: given.find((f) => f.act.kind === 'stairs'), shut: SHUT_DOOR, talk: this.talkFace };
    for (const [cell, act] of houseFaces(map)) {
      const face = offer[act];
      if (face) this.faces.set(cell, face);
    }
    const lights = houseLights(data, map);
    const at = windowAt(data);
    this.house = { map, room, shade: shadeUnder(lights, at.x, at.y) };
    this.zoom = houseZoom(this.b.sprites, uiOriginals);
    if (RICH.light) {
      const box = pictureBox(data);
      // the picture's size is no whole number of units: the shade is a whole canvas laid to the picture's edge and no further
      const groups = houseFlameGlows(data);
      const glows = groups.flat();
      const floor = { x: 0, y: map.wall * CELL, w: map.cols * CELL, h: (map.rows - map.wall) * CELL };
      this.roomDay = RoomDay.make(this, map.sheet, box, floor, at, glows);
      room.hourlyLight = !!this.roomDay;
      this.darken(map.sheet, lights, glows, { ...box, w: Math.ceil(box.w), h: Math.ceil(box.h) }, at, groups.slice(1 + Number(!!data.lantern)));
      this.shade?.setDisplaySize(box.w, box.h);
      this.strike?.setDisplaySize(box.w, box.h);
      // where the glows could not be made the night has no light to hang a haze in
      if (this.glow || this.roomDay || this.lit) this.air = RoomAir.make(this, data, key!, this.lit ? [] : houseHazes(data), lights[0]!.reach, box, Phaser.BlendModes.SCREEN);
    }
    return true;
  }

  /**
   * The cellar a home gives (`bed`, DECISIONS 2026-12-21): the house's plank floor and wall under a dark shade, the bed on the back wall in line with the runner, and the door's gap
   * is the foot of the stairs up. Private to the player: nobody else is in it. The bed and the stairs are drawn where a picture of them exists and faced where the data says so.
   */
  private furnishCellar(): void {
    for (let y = HOME_BACK_ROWS; y < ROWS; y++) for (let x = 0; x < COLS; x++) this.at('tiles/planks', x * T, y * T, 0);
    this.at('props/room_wall_left', 0, 0, 1);
    this.at('props/room_wall_right', 56, 0, 1);
    this.add.rectangle(0, HOME_BACK_ROWS * T, COLS * T, 3, INK, 0.35).setOrigin(0).setDepth(1.2);
    this.at('props/runner', this.grid.door * T + T / 2 - 12, 5 * T, 1);
    this.faces = homeFaces(this.b, this.npcId, true);
    const bed = `props/${BED.prop}`;
    const info = this.b.sprites[this.ref(bed)];
    if (info) this.at(bed, BED.x, BED.bottom - info.h / (info.density ?? 4), BED.bottom);
    for (const k of homeBlocked(this.b, this.npcId, true)) this.solid.add(k);
    // the dark: the shade of a room at night, at every hour (no window), open toward the stairs the light comes down
    this.darken('cellar', [CELLAR_LIGHT], []);
    this.shade?.setVisible(true);
    this.shade = undefined;
  }

  /** A food shop whose painting did not come: the plain room, so that the keeper can still be traded with. The wall, the stove as it stands, the runner and the counter; nothing in it moves. */
  private furnishFood(): void {
    for (let y = 3; y < ROWS; y++) for (let x = 0; x < COLS; x++) this.at('tiles/planks', x * T, y * T, 0);
    this.at('props/room_wall_left', 0, 0, 1);
    this.at('props/room_wall_right', 56, 0, 1);
    this.at('props/hearth', 24, 0, 2);
    this.at('props/runner', this.grid.door * T + T / 2 - 12, 5 * T - 12, 1);
    this.at('props/counter', T, COUNTER_ROW * T - 2, (COUNTER_ROW + 1) * T);
    for (let x = 1; x <= 5; x++) {
      this.block(x, COUNTER_ROW);
      this.faces.set(`${x},${COUNTER_ROW}`, this.talkFace);
    }
    if (RICH.light) this.darken('food', [STOVE_LIGHT, this.wayOut()], [roomGlow(STOVE_LIGHT.x, STOVE_LIGHT.y, PLAIN_GLOW.r, PLAIN_GLOW.strength)]);
  }

  /** The floor inside the door of a plain room, found at once at night. */
  private wayOut(): RoomLight {
    return doorPool((this.grid.door + 0.5) * T, ROWS * T + 1.5);
  }

  /**
   * The night of a room, the same for all of them: one shade over the room and its outer wall, open around each of its lights, and over it one picture of its flames' glows. Both are made as the room
   * opens and are unseen until dusk (`daylight`); a cellar keeps its shade. A room with a window at `pane` gets the light a strike throws in by it, made here too and unseen until one (`setFlash`).
   */
  private darken(look: string, lights: readonly RoomLight[], glows: readonly RoomGlow[], box: RoomBox = NIGHT, pane?: { x: number; y: number }, candles: readonly RoomGlow[][] = []): void {
    // a house lit by its flames has its dark and its glows in its own file
    const key = this.lit ? undefined : roomShade(this, `room-shade:${look}`, lights, box);
    if (key) this.shade = this.add.image(box.x, box.y, key).setOrigin(0).setDepth(SHADE_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
    const gain = gainBlend(this);
    const byDay = pane && roomGainPicture(this, `room-strike:${look}:day`, box, (x, y) => strikeGain(pane, undefined, x, y), STRIKE_TEXEL);
    const struck = pane && roomGainPicture(this, `room-strike:${look}:night`, box, (x, y) => strikeGain(pane, lights, x, y), STRIKE_TEXEL);
    if (byDay && struck) {
      this.strikeKeys = { day: byDay, night: struck };
      this.strikeMost = gain === undefined ? STRIKE_ADDED : 1;
      this.strike = this.add.image(box.x, box.y, struck).setOrigin(0).setBlendMode(gain ?? Phaser.BlendModes.ADD).setDepth(STRIKE_DEPTH).setVisible(false);
      this.strike.setDisplaySize(box.w, box.h);
    }
    if (this.roomDay || glows.length) {
      this.burns = { lights, glows, adds: gain === undefined, held: [{ x: NaN, y: NaN, dark: NaN, flip: false, wide: 0, faces: false }, { x: NaN, y: NaN, dark: NaN, flip: false, wide: 0, faces: false }] };
    }
    if (!glows.length || this.lit) return;
    const fixed = candles.length ? glows.slice(0, glows.length - candles.flat().length) : glows;
    const part = glowBox(fixed, box);
    const soft = roomGlowPicture(this, `room-glow:${look}`, fixed, part);
    if (!soft) return;
    this.glowMost = gain === undefined ? GLOW_ADDED : GLOW_GAIN;
    const blend = gain ?? Phaser.BlendModes.ADD;
    this.glow = this.add.image(part.x, part.y, soft).setOrigin(0).setBlendMode(blend).setDepth(GLOW_DEPTH).setVisible(false);
    for (let i = 0, before = fixed; i < candles.length; i++) {
      const own = candles[i]!;
      const through = [...before, ...own];
      const area = glowBox(own, box);
      // Bake only the part this candle adds above the fixed lights so the resting glows keep their original strengths.
      const key = roomGainPicture(this, `room-glow:${look}:candle${i}`, area, (x, y) => {
        const base = glowUnder(before, x, y);
        return glowUnder(through, x, y).map((v, c) => v - base[c]!) as [number, number, number];
      });
      if (key) {
        const image = this.add.image(area.x, area.y, key).setOrigin(0).setBlendMode(blend).setDepth(GLOW_DEPTH).setVisible(false);
        this.candleGlows[i] = { image, x: area.x, y: area.y };
      }
      before = through;
    }
  }

  // ------------------------------------------------------------ the day outside

  /** A stroke of the valley's lightning, 0 between them: it comes in by the window (room-strike.ts). A room with no window stays as it is. */
  setFlash(lift: number): void {
    if (!this.ready || lift === this.flash) return;
    this.flash = lift;
    const dark = this.world.darkness;
    const s = strikeOf(lift, dark);
    this.house?.room.strike(s);
    if (!this.strike) return;
    const key = this.strikeKeys?.[dark > 0.5 ? 'night' : 'day'];
    if (key && s.room > 0 && this.strike.texture.key !== key) this.strike.setTexture(key);
    this.strike.setAlpha(this.strikeMost * s.room).setVisible(s.room > 0);
  }

  /** The thunder of a near strike: whoever lives here turns to the window. */
  nearThunder(): void {
    if (this.hostLife?.window) this.hostLife.thunderAt = this.time.now;
  }

  /** The window's light on the floor leans with the sun and fades at dusk; then the room goes dark around its fire or its lamp. */
  private daylight(s: GameSession, time: number): void {
    const night = this.world.darkness;
    const sky = this.cellar ? undefined : this.world.roomWeather;
    const shade = sky?.shade ?? 0;
    const sun = sky?.sun ?? 1;
    const lamp = sky?.lamp ?? 0;
    const windowSun = Math.round(sun * 20) / 20;
    if (this.window && Number(this.window.frame.name) !== Number(night > 0.5)) this.window.setFrame(night > 0.5 ? 1 : 0);
    const minute = minuteOfDay(this.b, s.tick);
    if (this.roomDay?.step(minute, sun, night)) this.air?.daylight(!!this.roomDay.hour.look);
    // the night over the room moves by hundredths, so no step shows at dusk; by day it is not drawn at all
    const dark = Math.round((night + (1 - night) * shade) * 100) / 100;
    if (this.shade && (this.shade.visible ? this.shade.alpha : 0) !== dark) {
      this.shade.setAlpha(dark).setVisible(dark > 0);
    }
    const lampStrength = Math.max(night, lamp);
    const lit = lampStrength > LAMP_LIT;
    // a lit house's light comes up from nothing and lies on the dark it was worked out for; the other rooms' goes by their lamp
    const flames = this.lit ? flamesLaid(night + (1 - night) * shade, lampStrength) : lit ? lampStrength : 0;
    this.lamp?.setFrame(lit ? 1 : 0);
    const room = this.house?.room;
    let flameChanged = false;
    if (room && this.house) {
      // the weather is read four times a second: nothing outside turns faster, and the reading is not free
      if (!this.seen || time >= this.nextLook) {
        this.nextLook = time + LOOK_MS;
        const now = this.world.outsideNow(s, this.npcId);
        if (this.seen?.minute !== now.minute) this.world.lightHomes(false);
        const shares = room.points.map((p) => this.world.roomPointShare(p.house, now.minute));
        if (!same(now, this.seen) || shares.some((share, i) => share !== this.seenPointShares[i])) {
          this.seen = now;
          this.seenPointShares = shares;
          const shade = RICH.light ? this.house.shade : undefined;
          room.window(windowLook(now, shade), room.points.map((p, i) => paneInk(now, shade, shares[i]!, p.house === undefined)));
        }
      }
      if (this.lit) room.lanternUp = lampUp(lampStrength);
      flameChanged = room.step(time, lit, RICH.motion, minute, this.sys.settings.visible);
    }
    if (this.lit && room) {
      const now = this.litNow;
      now.time = time;
      now.minute = minute;
      now.night = flames;
      now.dark = dark;
      now.flash = this.flash > 0 ? strikeOf(this.flash, dark).room : 0;
      now.motion = RICH.motion;
      now.look = this.roomDay?.hour.look;
      this.lit.step(now);
      room.heat = this.lit.hearth.level;
      this.air?.fireAt(this.lit.hearth.light);
    }
    this.air?.step(time, flames, RICH.motion, room?.hearthBurning ?? false,
      room?.candles, room?.data.fire.live ? room.breath : undefined, flameChanged);
    // a painted fire's glow opens with its flame; a plain room's lantern has a flicker of its own
    const flicker = this.house?.room.breath ?? 0.5 + 0.5 * Math.sin(time / 170) * Math.sin(time / 430);
    const glow = this.glowMost * lampStrength * (0.92 + 0.08 * flicker);
    this.glow?.setVisible(lit).setAlpha(glow);
    if (room) for (let i = 0; i < this.candleGlows.length; i++) {
      const held = this.candleGlows[i];
      if (!held) continue;
      const flame = room.candles[i];
      if (flame && flameChanged) held.image.setPosition(held.x + flame.lean / room.data.px, held.y + flame.down / room.data.px);
      if (held.image.visible !== lit) held.image.setVisible(lit);
      const alpha = this.glowMost * lampStrength * 0.96 * (flame?.strength ?? 1);
      if (held.image.alpha !== alpha) held.image.setAlpha(alpha);
    }
    if (this.motes) {
      this.motes.emitting = night < 0.5 && windowSun > 0.2;
      this.motes.setAlpha(Math.max(0, (windowSun - 0.2) / 0.8));
    }
  }

  /** Nobody's skin burns white by the fire: everyone in the room is drawn darker by what its glow would lift past white where they stand. */
  private holdSkin(): void {
    const by = this.burns;
    if (!by) return;
    this.holdOne(by, 0, this.player);
    if (this.host) this.holdOne(by, 1, this.host);
  }

  /** One of them, worked out again only when they moved or the night did: a room where all stand still makes nothing new. */
  private holdOne(by: Burns, who: 0 | 1, spr: Phaser.GameObjects.Sprite): void {
    // in a house lit by its flames both go by what is laid there now
    const dark = this.lit ? this.litNow.dark : this.world.darkness;
    const glow = this.lit ? this.litNow.night : dark > LAMP_LIT ? dark : 0;
    const was = by.held[who];
    const day = this.roomDay?.hour.look;
    const faces = who === 0 ? this.facing === 'down' : (this.hostLife?.mind.view ?? 'front') === 'front';
    if (was.x === spr.x && was.y === spr.y && was.dark === dark && was.glow === glow && was.day === day && was.faces === faces && was.flip === spr.flipX && was.wide === spr.displayWidth) return;
    was.x = spr.x;
    was.y = spr.y;
    was.dark = dark;
    was.glow = glow;
    was.day = day;
    was.faces = faces;
    was.flip = spr.flipX;
    was.wide = spr.displayWidth;
    // in a room of kit pieces the player's soles stand above the sprite's foot, and the keeper is as tall as a human there
    const tall = who === 0 ? this.tall : this.house ? BODY : PLAYER_ROOM_ART_H / 4;
    const soles = who === 0 && !this.house ? spr.y - SOLE_UP : spr.y;
    const night = { dark, glow: this.glowMost * glow, adds: by.adds };
    const red = who === 0 ? skinRed(app.session?.state.player.race ?? 'core/human') : SKIN_RED;
    const share = skinShare({ x: spr.x - tall / 4, y: soles - tall, w: tall / 2, h: tall }, by.lights, by.glows, night, red) * personDay(day, spr.x, soles);
    // the side turned from the fire goes down from that share, and no corner is ever over it: this is the one place a person's tint is written
    const sides = this.air?.person(who, spr.x, soles, tall, spr.displayWidth, glow, faces);
    const [left, right] = sides ? [sideTint(share, sides.left), sideTint(share, sides.right)] : [shareTint(share), shareTint(share)];
    // a picture that is turned over takes its corners with it
    const [l, r] = spr.flipX ? [right, left] : [left, right];
    if (spr.tintTopLeft !== l || spr.tintBottomLeft !== l || spr.tintTopRight !== r || spr.tintBottomRight !== r) spr.setTint(l, r, l, r);
  }

  // ------------------------------------------------------------ the player

  /** The sprite where the body stands, on the art's pixel grid: the feet at the tile's foot when the body stands mid-tile. */
  private drawBody(): void {
    const unit = T / ART_PX;
    const x = Math.round(this.body.x) * unit;
    const y = Math.round(this.body.y) * unit + this.grid.cell / 2;
    this.player.setPosition(x, y);
    this.player.setDepth(Math.round(y) + 1);
    // in a house the ground point is the soles themselves (clipLay)
    this.contact?.setPosition(x, this.house ? y : y - SOLE_UP);
    this.follow();
  }

  /** When she came to stand as she does, scene ms: her breathing begins on its first frame at every stop and turn, as in the valley. */
  private stoodFrom = 0;

  /**
   * The figure on the sheets the valley stands and walks her on, at the size they are drawn for as the room's pieces are (a painted land's own entry is reduced for its view). False where
   * only the walk sheet can show: the pixel ground, or a look with no such sheet.
   */
  private clipFrame(): boolean {
    const s = app.session;
    if (!s || !app.painted) return false;
    const sprites = this.b.sprites as Record<string, ClipSprite>;
    const drawn = (key: string): ClipSprite => (uiOriginals.get(key) as ClipSprite | undefined) ?? sprites[key]!;
    const walked = this.body.walked * nativeStep(this.b.sprites, uiOriginals, s.state.player.race, this.facing, this.zoom);
    const found = roomFigure(this.b, s.state, this.facing, window.location.search, (key) => this.textures.exists(key), { moving: this.body.moving, walked, gait: this.gait, now: RICH.motion ? this.time.now - this.stoodFrom : 0 });
    if (!found) return false;
    const p = this.player;
    if (!this.body.moving && (p.texture.key !== found.key || p.flipX !== found.flip)) {
      this.stoodFrom = this.time.now;
      found.frame = 0;
    }
    if (p.texture.key === found.key && Number(p.frame.name) === found.frame && p.flipX === found.flip) return true;
    const info = drawn(found.key);
    const { scale, origin } = clipLay(info, standingRows(this.textures.get(found.key)).bottom, this.zoom);
    retexAt(p, found.key, found.frame, scale).setOrigin(0.5, origin).setFlipX(found.flip);
    return true;
  }

  /** How much larger than the valley's own size this room draws people: a painted house's share, undefined in any other room. */
  private zoom: number | undefined;

  /** the walk she goes in here (input.ts `roomWalk`) */
  private gait: 'walk' | 'slow_walk' = 'walk';

  /** What the room sounds like from where the player is (room-sound.ts). */
  private ear: RoomSound | undefined;

  /** The soft dark patch under the player's feet (room-contact.ts). */
  private contact: Phaser.GameObjects.Image | undefined;

  /** How tall the player stands, world units: in a house the human is a body, in any other room the room's own size, and every race keeps its height against the human's. */
  private get tall(): number {
    return (this.house ? BODY : PLAYER_ROOM_ART_H / 4) * raceTall(this.b.sprites, uiOriginals, app.session?.state.player.race ?? 'core/human');
  }

  /** In a house a body with no sheet of its own that stands or walks keeps its walk sheet, as tall as its race stands, the soles on the ground point. */
  private houseWalk(stride?: number): void {
    const p = this.player;
    const walk = this.world.playerFrame(this.facing, 'walk', this.look);
    const info = this.b.sprites[walk.key];
    if (!walk.key || !info) return;
    p.setTexture(walk.key, stride ?? standingFrame(info, info.frames >= 3 ? 1 : 0)).setFlipX(walk.flip);
    const tall = standTall(standingRows(p.texture), this.tall);
    if (tall) p.setOrigin(0.5, tall.origin).setData('base', tall.scale).setScale(tall.scale);
  }

  private faceFrame(frame?: number): void {
    if (this.clipFrame()) return;
    if (this.house) return this.houseWalk(frame);
    this.player.setOrigin(0.5, 1);
    const look = agrees(this.look, this.facing) ? this.look : this.facing;
    const frame8 = this.world.playerFrame(this.facing, 'walk', look);
    if (!frame8.key) return;
    const key = this.sheet(frame8.key);
    const flip = frame8.flip;
    const info = this.b.sprites[key];
    const frames = info?.frames ?? 1;
    if (frames === 1) retex(this.player, key);
    else retex(this.player, key, Math.min(frames - 1, frame ?? standingFrame(info, frames >= 3 ? 1 : 0)));
    this.player.setFlipX(flip);
    // the walk sheets of the worn sets have not all the same room under the soles: the patch lies under the ones drawn
    this.contact?.setY(this.player.y - solesUp(standingRows(this.player.texture), this.player.scaleY));
  }

  /** Inside the walls, off the counter and the goods. */
  canWalk(x: number, y: number): boolean {
    return x >= 0 && x < this.grid.cols && y >= 0 && y < this.grid.rows && !this.solid.has(`${x},${y}`);
  }

  private canControl(s: GameSession): boolean {
    return !this.leaving && !this.sleeping && !s.paused && !s.busy && !s.waiting && !app.ui.blocking;
  }

  override update(time: number, delta: number): void {
    if (this.heldAt !== undefined && (this.world.valleyReady || performance.now() - this.heldAt >= LEAVE_HOLD_MS)) return this.stepOut();
    const s = app.session;
    if (!s) return;
    this.liveHost(time);
    this.daylight(s, time);
    this.walk(s, delta);
    this.holdSkin();
    this.ear?.listen(time, this.player.x, this.player.y);
    this.updatePrompt(s);
  }

  /** One frame of the free walk, and out through the door when the body is on its tile and pressing down. */
  private walk(s: GameSession, delta: number): void {
    const asked = this.canControl(s) ? app.controls.roomWalk() : undefined;
    const input: [number, number] = asked?.input ?? [0, 0];
    // a stop is drawn in the walk it ends
    if (asked && (input[0] !== 0 || input[1] !== 0)) this.gait = asked.gait;
    const stepMs = this.gait === 'slow_walk' ? gaitStepMs(this.b, s.state, 'slow_walk') : walkStepMs(this.b, s.state);
    const facing = facingFor(input, this.facing);
    const look = facing8For(input, agrees(this.look, this.facing) ? this.look : this.facing);
    const turned = facing !== this.facing || look !== this.look;
    this.facing = facing;
    this.look = agrees(look, facing) ? look : facing;
    const { moving: was, walked: before } = this.body;
    this.body.frame(input, delta, stepMs, (x, y) => this.canWalk(x, y));
    if (input[1] > 0 && this.atDoor()) {
      // the cellar's door tile is the foot of the stairs up: it takes the player back to the house, not to the street
      if (this.cellar) this.stairs(false);
      else this.leave();
      return;
    }
    if (!this.body.moving && !was && !turned) {
      // she breathes while she stands, as in the valley
      this.clipFrame();
      return;
    }
    this.drawBody();
    if (!this.body.moving) return this.faceFrame();
    // a stride sheet's poses are locked to the ground walked, as in the valley (world.ts, walkFrame); an older sheet moves one leg a tile
    const sheet = this.sheet(this.world.playerFrame(this.facing, 'walk', this.look).key);
    const info = this.b.sprites[sheet];
    const walked = this.body.walked / ART_PX;
    // in a house the walk sheet is drawn up to the height of the house's people, and its stride with it
    const drawn = this.house && this.textures.exists(sheet) ? (standTall(standingRows(this.textures.get(sheet)), this.tall * 4)?.scale ?? 1) : 1;
    const travel = info?.stride && (info.stride.travel_mpx * drawn) / 1000;
    this.faceFrame(travel ? poseFrame(this.body.walked, travel, info!.frames, stepMs) : strideFrame(walked % 1, Math.floor(walked), info?.frames ?? 1));
    this.hearSteps(s, before, travel && travel * (info!.frames - 1));
  }

  /** The steps of this frame's walk, as the shown walk sets its feet down; `stride`: the art px a stride sheet's cycle covers. */
  private hearSteps(s: GameSession, before: number, stride: number | undefined): void {
    if (!this.ear) return;
    const race = s.state.player.race;
    const step = nativeStep(this.b.sprites, uiOriginals, race, this.facing, this.zoom);
    this.ear.walked(before, this.body.walked, walkCycle(this.b.sprites, race, this.facing, this.player.texture.key, step, stride, this.gait), this.player.x, this.player.y, race);
  }

  /** The tile in front of the player. */
  private ahead(): string {
    const [x, y] = this.pos;
    const [dx, dy] = DIRS[this.facing];
    return `${x + dx},${y + dy}`;
  }

  /** What the player faces, if anything: the desk, the map, the counter. */
  private facedPiece(): HomeFace | undefined {
    return this.faces.get(this.ahead());
  }

  private updatePrompt(s: GameSession): void {
    const free = this.canControl(s) && !this.body.moving;
    const piece = free ? this.facedPiece() : undefined;
    const label = piece ? piece.label : free && this.atDoor() ? (this.cellar ? 'Go up the stairs' : this.home ? 'Leave the house' : 'Leave the shop') : '';
    if (label !== this.prompt) {
      this.prompt = label;
      app.ui.setPrompt(label);
    }
    // the fight's ring (target-ring.ts, drawn only while a fight runs) under the figure
    // the room stands the frame's bottom edge on the ground point, so the feet are as far above it as the sheet has room under them
    // in a house the origin is the soles themselves (clipFrame, houseWalk)
    const walk = this.world.playerFrame(this.facing, 'walk', this.look).key;
    const under = this.house ? 0 : (1 - footOrigin(walk)) * (unitOf(this.sheet(walk))?.h ?? 0);
    const at: RingAt[] = [{ x: this.player.x, y: this.player.y - under, wide: RING.wide }];
    this.rings.show(at, this.time.now, RICH.motion);
  }

  /** The player's figure on the page (CSS px), in this room's view (world.figureOnPage). */
  figureOnPage(): Box | undefined {
    if (!this.player) return undefined;
    const cam = this.cameras.main;
    // the room stands the frame's bottom edge on the ground point, so the feet are as far above it as the sheet has room under them
    // (a clip's sheet may be cut closer than the walk's cell: the room under the feet is the walk's all the same)
    const cell = (this.b.sprites as Record<string, ClipSprite>)[this.player.texture.key]?.clip ? FIRST_CELL : this.player.frame.realHeight;
    const feet = this.player.y - (1 - footOrigin(this.world.playerFrame(this.facing, 'walk', this.look).key)) * this.player.scaleY * cell;
    const at = { x: 0, y: 0 };
    const head = { x: 0, y: 0 };
    worldToPage(cam.worldView, cam.zoom, pixelRatio(), this.player.x, feet, at);
    // a room draws the figure at the kit's native size, and the camera counts in world px (T a tile of ART_PX art px)
    worldToPage(cam.worldView, cam.zoom, pixelRatio(), this.player.x, feet - (FIGURE_NATIVE_ART_H * T) / ART_PX, head);
    return figureBox(at, head.y);
  }

  private atDoor(): boolean {
    const [x, y] = this.pos;
    return x === this.grid.door && y === this.grid.rows - 1;
  }

  /** The A button inside: talk across the counter, search the desk or read the map, or step out from the door. */
  interact(): void {
    const s = app.session;
    if (!s || this.body.moving || !this.canControl(s)) return;
    const piece = this.facedPiece();
    if (piece?.act.kind === 'search') void app.ui.search(piece.act.spot);
    else if (piece?.act.kind === 'note') {
      if (piece.act.by) sound.sfx('papers');
      app.ui.note(piece.act.text, piece.act.by || undefined);
    } else if (piece?.act.kind === 'talk') {
      if (this.hostLife) this.hostLife.spokenAt = this.time.now;
      void app.ui.talk(this.npcId);
    }
    else if (piece?.act.kind === 'stairs') this.stairs(true);
    else if (piece?.act.kind === 'sleep') void this.sleep(piece.act.place);
    else if (this.atDoor()) {
      if (this.cellar) this.stairs(false);
      else this.leave();
    }
  }

  /** Lie down: once the kernel gives the night, the room goes dark, stays dark a moment and comes back at dawn; a refusal leaves the room as it is. */
  private async sleep(place: string): Promise<void> {
    if (this.sleeping) return;
    this.sleeping = true;
    const s = app.session;
    const paused = s?.state.player.huntPausedMs ?? 0;
    const before = s?.sky();
    const slept = await app.ui.sleep(place).catch(() => false);
    // the room may have been left while the answer was on its way
    if (!this.scene.isActive() || !this.ready || this.leaving) return;
    if (slept) sound.sfx('bed');
    if (!slept || !RICH.light) {
      this.sleeping = false;
      return;
    }
    const cam = this.cameras.main;
    const until = s?.state.player.asleepUntil;
    const from = until === undefined ? 0 : until - ((s?.state.player.huntPausedMs ?? 0) - paused);
    cam.fadeOut(500, 27, 26, 46);
    cam.once('camerafadeoutcomplete', () => {
      if (this.leaving) return;
      const night = s && until !== undefined && from < until && !sound.muted && sound.volume > 0 ? this.world.sleptOutside(s, from, until, before) : undefined;
      const audio = night && sound.sleepAudio(night);
      const input = new AbortController();
      const hold = audio && (night?.rain || night?.thunder) ? NIGHT_HEARD_MS : 500;
      const close = () => { input.abort(); timer.remove(); audio?.close(); };
      const wake = () => {
        if (input.signal.aborted || this.leaving) return;
        input.abort();
        timer.remove();
        audio?.morning();
        cam.fadeIn(900, 27, 26, 46);
        cam.once('camerafadeincomplete', () => { this.events.off('shutdown', close); close(); this.sleeping = false; });
      };
      const timer = this.time.delayedCall(hold, wake);
      this.events.once('shutdown', close);
      if (hold > 500) for (const event of ['keydown', 'pointerdown']) window.addEventListener(event, wake, { signal: input.signal, capture: true });
    });
  }

  /** Down to the cellar or back up: the same scene again, the other room, through a short fade (the descent's own clip is drawn later). */
  private stairs(down: boolean): void {
    if (this.leaving) return;
    this.leaving = true;
    app.ui.setPrompt('');
    const data: RoomData = { npc: this.npcId, world: this.world, onLeave: this.onLeave, cellar: down, up: !down };
    const go = () => this.scene.restart(data);
    if (RICH.light) {
      this.cameras.main.fadeOut(260, 27, 26, 46);
      this.cameras.main.once('camerafadeoutcomplete', go);
    } else go();
  }

  leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.goingOut = true;
    sound.sfx('latch');
    app.ui.setPrompt('');
    // the valley's shadows and night pool rested while the room hid it: it is shown once they are whole again (`update` asks each frame)
    const done = () => {
      if (this.world?.valleyReady === false) this.heldAt = performance.now();
      else this.stepOut();
    };
    if (RICH.light) {
      this.cameras.main.fadeOut(200, 27, 26, 46);
      this.cameras.main.once('camerafadeoutcomplete', done);
    } else done();
  }

  private stepOut(): void {
    this.heldAt = undefined;
    this.scene.stop();
    this.onLeave();
  }

  // ------------------------------------------------------------ view

  /** The room at the size of its view (room-view.ts), in whole device pixels per art pixel; where its height does not fit, the view follows the player. */
  private fit(): void {
    const cam = this.cameras.main;
    if (this.house) {
      const box = pictureBox(this.house.room.data);
      cam.setZoom(roomZoom(this.scale.width, this.scale.height, box.w, box.h));
      cam.setRoundPixels(true);
      this.follow();
      return;
    }
    cam.setZoom(roomZoom(this.scale.width, this.scale.height, COLS * T + 2 * RIM, ROWS * T + 2 * RIM));
    cam.setRoundPixels(true);
    this.follow();
  }

  /** The camera ahead of the player's feet (`T / 2` above where the sheet is set down), held inside the room's walls. */
  private follow(): void {
    const cam = this.cameras.main;
    if (this.house) {
      const box = pictureBox(this.house.room.data);
      const wide = this.scale.width / cam.zoom;
      const x = box.w <= wide ? box.x + box.w / 2 : Math.max(box.x + wide / 2, Math.min(box.x + box.w - wide / 2, this.player.x));
      cam.centerOn(x, roomCentreY(this.player.y - this.grid.cell / 2, this.scale.height / cam.zoom, box.y, box.y + box.h));
      return;
    }
    cam.centerOn((COLS * T) / 2, roomCentreY(this.player.y - T / 2, this.scale.height / cam.zoom, -RIM, ROWS * T + RIM));
  }
}
