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
import { type Bundle, type SpriteInfo, minuteOfDay, walkStepMs } from '@game/kernel';
import { app } from '../app';
import { sound } from '../audio';
import { uiOriginals } from '../cast-scale-ui';
import { FOOD_PROPS, HOME_PROPS, NATIVE, PLAYER_ROOM_ART_H, SOLE_UP, clipLay, houseZoom, keeperScale, nativeEntries, nativeStep, raceTall } from '../room-native';
import { CELLAR_LIGHT, GLOW_DEPTH, type RoomLight, SHADE_DEPTH, STOVE_LIGHT, SUN_PATCH_FAR, glowCrop, nightBox, roomShade, shadeUnder, windowLight } from '../room-shade';
import { roomCentreY, roomZoom } from '../room-view';
import { HouseRoom, type RoomSheet, houseKey, houseLights, houseUrl, pictureBox } from '../house-room';
import { BODY, CELL, HOUSES, type House, cellsOf, houseBlocked, houseFaces, houseStairsTop } from '../room-house';
import { type Outside, windowLook } from '../room-window';
import { BARREL, BED, DESK, HOME_BACK_ROWS, HOME_COLS, HOME_ROWS, HOST_TILE, type HomeFace, LAMP, SHELF, STAIRS, STAIRS_TOP, CELLAR_LINE, WALL_PIECE, homeBlocked, homeFaces } from '../room-home';
import { ROOM_DOORS } from '../room-door';
import { type Mind, type PersonSpec, aliveWith, newMind, personOf, sheetPath, step as stepPerson } from '../townsfolk';
import { roomContact, solesUp } from '../room-contact';
import { RoomSound, kitRunner, roomCloths, walkCycle } from '../room-sound';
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
import { madeLight } from '../made-light';
import { gainBlend } from '../painted-pool';
import { RING, type RingAt, TargetRings } from '../target-ring';
import type { WorldScene } from './world';

export const ROOM = 'room';

const FACINGS: readonly Dir[] = ['up', 'down', 'left', 'right'];
const LOOKS: readonly Facing8[] = ['up', 'down', 'left', 'right', 'up_left', 'up_right', 'down_left', 'down_right'];

/** The room in tiles: the back wall takes three rows, the keeper's floor one, the counter the next. */
export const COLS = HOME_COLS;
export const ROWS = HOME_ROWS;
/** The middle column: the keeper stands there, behind the counter. */
const MIDDLE = 3;
/** The row of the counter, and the one a customer stands in to talk across it. */
export const COUNTER_ROW = 4;
/** The rim of the outer wall around the room, in world units. */
const RIM = 4;
/** The room up to its beams' outer edge: the night's shade and the lamp's light end there. */
const NIGHT = nightBox(COLS * T, ROWS * T, RIM);
/** The stove's glow, in world units across. */
const GLOW_SPAN = 40;
/** By day it lies on the stove, behind the keeper; at night it follows the shade. */
const STOVE_GLOW_DAY = 2.1;
/** The lantern's own, wide and faint: it lies on the wall around it. */
const LAMP_SPAN = 72;
/** the lantern's glow at full night, added over the room; and a house's fire, which multiplies what it lights: added, it lifted the black pot and the stones' dark joints like a haze */
const LAMP_GLOW = 0.42;
const FIRE_GAIN = 0.55;
/** The darkness a room's lamp is lit from. */
const LAMP_LIT = 0.3;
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
  const refs = new Set<string>(FOOD_PROPS.map((n) => `core/base-kit:props/${n}`));
  // the cottage room's own pieces come in only where a character has a home
  if (Object.values(b.npcs).some((n) => n.home)) for (const n of HOME_PROPS) refs.add(`core/base-kit:props/${n}`);
  for (const dir of FACINGS) for (const look of LOOKS) refs.add(playerFrame(dir, 'walk', look).key);
  // the character whose home it is may be in it (home-hours.ts): their still, or every sheet of their own
  const owner = b.npcs[npcId];
  if (owner?.home) {
    const own = owner.sprite.slice(0, owner.sprite.indexOf(':') + 1) + `chars/${personOf(owner.sprite)?.person}_`;
    refs.add(owner.sprite);
    for (const ref of Object.keys(b.sprites)) if (ref.startsWith(own)) refs.add(ref);
  }
  let queued = false;
  // the house stepped into, where it is drawn as one painting: its sheet and its rows. Where they are missing the cottage of kit pieces is drawn
  const sheet = b.npcs[npcId]?.home && HOUSES[npcId]?.sheet;
  // each asked for on its own: a file that failed on one visit is fetched again on the next
  if (sheet && !scene.textures.exists(houseKey(sheet))) {
    scene.load.image(houseKey(sheet), houseUrl(sheet, 'png'));
    queued = true;
  }
  if (sheet && !scene.cache.json.exists(houseKey(sheet))) {
    scene.load.json(houseKey(sheet), houseUrl(sheet, 'json'));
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
  /** built and drawn: before it, the player is still in the valley as far as the e2e is concerned */
  ready = false;
  private solid = new Set<string>();
  /** the counter's tiles (the keeper is talked to across them) */
  private counter = new Set<string>();
  /** a home's pieces the player can face, by tile "x,y": the desk to search, the map to read */
  private faces = new Map<string, HomeFace>();
  private player!: Phaser.GameObjects.Sprite;
  private keeper!: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite;
  /** the character in their own home at night (home-hours.ts), and their own life where they have sheets of their own; undefined while they are out */
  private host: Phaser.GameObjects.Sprite | undefined;
  private hostLife: { spec: PersonSpec; prefix: string; mind: Mind; spokenAt: number | undefined } | undefined;
  private readonly rings = new TargetRings(this);
  private hearth: Phaser.GameObjects.Sprite | undefined;
  private cat: Phaser.GameObjects.Sprite | undefined;
  private window: Phaser.GameObjects.Sprite | undefined;
  private light: Phaser.GameObjects.Graphics | undefined;
  private stormTint: Phaser.GameObjects.Rectangle | undefined;
  private glow: Phaser.GameObjects.Image | undefined;
  /** the lantern of a home, its flame out by day, and the light around it */
  private lamp: Phaser.GameObjects.Sprite | undefined;
  private lampGlow: Phaser.GameObjects.Image | undefined;
  /** the most of `lampGlow` at full night */
  private glowMost = LAMP_GLOW;
  /** the night over the whole room (room-shade.ts) */
  private shade: Phaser.GameObjects.Image | undefined;
  private motes: Phaser.GameObjects.Particles.ParticleEmitter | undefined;
  private nextFlame = 0;
  private flame = 0;
  private nextKeeperBlink = 0;
  private keeperBlinkUntil = 0;
  private prompt = '';
  private lastLight = '';
  /** what the valley had outside when the window was last set */
  private seen: Outside | undefined;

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
    this.lastLight = '';
    this.seen = undefined;
    this.solid.clear();
    this.counter.clear();
    this.faces = new Map();
    this.hearth = this.cat = this.window = undefined;
    this.host = undefined;
    this.hostLife = undefined;
    this.light = undefined;
    this.stormTint = undefined;
    this.glow = this.lampGlow = this.shade = undefined;
    this.glowMost = LAMP_GLOW;
    this.lamp = undefined;
    this.motes = undefined;
  }

  /** The sheet a ref is drawn from in the room: its native copy where a painted land reduced it, else itself. */
  private sheet(ref: string): string {
    return this.textures.exists(NATIVE + ref) ? NATIVE + ref : ref;
  }

  create(): void {
    const npc = this.b.npcs[this.npcId]!;
    this.cameras.main.setBackgroundColor(INK);
    // a character's home is a room with no keeper and no counter (the player's own); a shop's room is its `interior`
    if (npc.home) {
      this.home = true;
      if (this.cellar || !this.furnishHouse()) {
        this.grid.door = ROOM_DOORS.home;
        this.shell(HOME_BACK_ROWS);
        if (this.cellar) this.furnishCellar();
        else this.furnishHome();
      }
      // whose house it is, painted or not: at home at night, else not in the room at all. Asked once: nobody comes or goes in front of her
      if (!this.cellar && this.world.settleHome(this.npcId)) this.seatHost();
    } else {
      const look = (this.b.shops[npc.shop ?? '']?.interior ?? 'food') as Look;
      this.grid.door = ROOM_DOORS[look] ?? MIDDLE;
      this.shell();
      if (look === 'food') this.furnishFood();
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
      this.stormTint = undefined;
      this.scale.off('resize', this.fit, this);
      app.ui.setPrompt('');
    });
    const sheet = this.house?.room.data;
    this.ear = new RoomSound(sheet, sheet ? roomCloths(sheet) : [kitRunner(this.grid.door, this.cellar ? 5 * T : 5 * T - 12)]);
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
      this.light = this.add.graphics().setDepth(1.3).setBlendMode(Phaser.BlendModes.ADD);
      const soft = this.lamp ? madeLight(this) : undefined;
      // a room goes dark only around a light it has
      if (this.lamp) this.darken('home', { x: LAMP.x, y: LAMP.flame, heart: LAMP.heart, reach: LAMP.reach });
      if (soft) this.lampGlow = this.add.image(LAMP.x, LAMP.flame, soft).setBlendMode(Phaser.BlendModes.ADD).setDepth(GLOW_DEPTH).setDisplaySize(LAMP_SPAN, LAMP_SPAN).setVisible(false);
      if (this.lampGlow) {
        const part = glowCrop({ x: LAMP.x, y: LAMP.flame }, LAMP_SPAN, this.lampGlow.width, NIGHT);
        this.lampGlow.setCrop(part.x, part.y, part.w, part.h);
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

  /** The character at home: they stand in their place, as tall as she is, and are talked to from any side. Their sheets are the valley's own, from the native copy where a painted land reduced them. */
  private seatHost(): void {
    const npc = this.b.npcs[this.npcId]!;
    const prefix = npc.sprite.slice(0, npc.sprite.indexOf(':') + 1);
    const spec = personOf(npc.sprite);
    const own = spec !== undefined && aliveWith(this.world.sheetsOf(spec, prefix));
    const ref = own ? `${prefix}${sheetPath(spec.person, 'idle', 'front')}` : npc.sprite;
    const key = this.sheet(ref);
    if (!this.textures.exists(key)) return;
    // a painted house keeps its own place for them, on its own finer map
    const [x, y, w, h] = this.house?.map.host ?? [...HOST_TILE, 1, 1];
    const cell = this.grid.cell;
    const cx = (x + w / 2) * cell;
    const bottom = (y + h) * cell;
    // the patch under the player's feet, under theirs too; the room of kit pieces keeps its keepers' plain one
    if (RICH.detail && this.house) roomContact(this, BODY, INK).setPosition(cx, bottom);
    else if (RICH.detail) this.add.ellipse(cx, bottom, T * 0.8, 3, INK, 0.3).setDepth(1.5);
    const host = (this.host = kitSprite(this, cx, bottom, key, 0).setOrigin(0.5, 1).setDepth(bottom));
    const tall = this.house && standTall(standingRows(host.texture), BODY);
    const scale = tall?.scale ?? keeperScale(ref, densityOf(key));
    host.setData('base', scale).setScale(scale);
    if (tall) host.setOrigin(0.5, tall.origin);
    if (own) this.hostLife = { spec, prefix, mind: newMind(this.npcId, this.time.now), spokenAt: undefined };
    for (const c of cellsOf([x, y, w, h])) {
      this.solid.add(c);
      this.faces.set(c, { label: `Talk to ${npc.name}`, act: { kind: 'talk' } });
    }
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
    const room = new HouseRoom(this, data, Phaser.BlendModes.ADD);
    for (const k of houseBlocked(map)) this.solid.add(k);
    // what the character's content gives (room-home.ts) is offered by the house's own pieces
    const given = [...homeFaces(this.b, this.npcId).values()];
    const offer = { search: given.find((f) => f.act.kind === 'search'), map: given.find((f) => f.act.kind === 'note'), stairs: given.find((f) => f.act.kind === 'stairs'), shut: SHUT_DOOR };
    for (const [cell, act] of houseFaces(map)) {
      const face = offer[act];
      if (face) this.faces.set(cell, face);
    }
    const lights = houseLights(data);
    const w = data.window;
    const at = { x: (w.at[0] + w.glass[2] / 2 - data.inside[0]) / data.px, y: (w.at[1] + w.glass[3] / 2 - data.inside[1]) / data.px };
    this.house = { map, room, shade: shadeUnder(lights, at.x, at.y) };
    this.zoom = houseZoom(this.b.sprites, uiOriginals);
    if (RICH.light) {
      const box = pictureBox(data);
      // the picture's size is no whole number of units: the shade is a whole canvas laid to the picture's edge and no further
      this.darken(map.sheet, lights, { ...box, w: Math.ceil(box.w), h: Math.ceil(box.h) });
      this.shade?.setDisplaySize(box.w, box.h);
      const soft = madeLight(this);
      const fire = lights[0]!;
      if (soft) {
        const gain = gainBlend(this);
        if (gain !== undefined) this.glowMost = FIRE_GAIN;
        this.lampGlow = this.add.image(fire.x, fire.y, soft).setBlendMode(gain ?? Phaser.BlendModes.ADD).setDepth(GLOW_DEPTH).setDisplaySize(LAMP_SPAN, LAMP_SPAN).setVisible(false);
        const part = glowCrop(fire, LAMP_SPAN, this.lampGlow.width, box);
        this.lampGlow.setCrop(part.x, part.y, part.w, part.h);
      }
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
    this.darken('cellar', CELLAR_LIGHT);
    this.shade?.setVisible(true);
    this.shade = undefined;
  }

  /**
   * The food and medicine shop of frame C: plank walls, the brick chimney with
   * the lit stove, a window with its light on the floor, a shelf of jars, the
   * counter with the keeper, the stew, the tea and the cat, and the runner.
   */
  private furnishFood(): void {
    for (let y = 3; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const v = (x * 7 + y * 13) % 5;
        this.at(v === 1 ? 'tiles/planks_1' : v === 3 ? 'tiles/planks_2' : 'tiles/planks', x * T, y * T, 0);
      }
    }
    // the back wall in two runs that meet behind the stove
    this.at('props/room_wall_left', 0, 0, 1);
    this.at('props/room_wall_right', 56, 0, 1);
    // the wall's shade on the floor
    this.add.rectangle(0, 3 * T, COLS * T, 3, INK, 0.35).setOrigin(0).setDepth(1.2);

    if (this.has('props/hearth')) this.hearth = adopt(this.add.sprite(24, 0, this.ref('props/hearth'), 0)).setOrigin(0).setDepth(2);
    if (this.has('props/shop_window')) this.window = adopt(this.add.sprite(1, 12, this.ref('props/shop_window'), 0)).setOrigin(0).setDepth(2);
    // the shelf stands on the floor against the wall
    this.at('props/jar_shelf', 90, 31, 2);

    // the runner from the door to the counter, and the mat inside the door with a strip of floor between them
    const rx = this.grid.door * T + T / 2 - 12;
    this.at('props/runner', rx, 5 * T - 12, 1);
    this.at('props/door_mat', this.grid.door * T, ROWS * T - 8, 1.1);

    // the keeper behind the counter, then the counter in front of them
    const npc = this.b.npcs[this.npcId]!;
    const blink = `${npc.sprite}_blink`;
    const kx = MIDDLE * T + T / 2;
    const ky = COUNTER_ROW * T + 2;
    this.keeper =
      RICH.motion && this.textures.exists(blink) && (this.b.sprites[blink]?.frames ?? 1) > 1
        ? kitSprite(this, kx, ky, blink, 0)
        : kitImage(this, kx, ky, npc.sprite);
    this.keeper.setOrigin(0.5, 1).setDepth(3);
    // as tall as the player across the counter: the smaller size a painted land names for the town (painted-scale.ts) is for the valley's view, not the room's
    const own = keeperScale(this.keeper.texture.key, densityOf(this.keeper.texture.key));
    this.keeper.setData('base', own).setScale(own);
    if (RICH.motion) this.tweens.add({ targets: this.keeper, scaleY: this.keeper.scaleY * 1.03, duration: 1000, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.add.rectangle(T, (COUNTER_ROW + 1) * T + 2, 5 * T, 3, INK, 0.3).setOrigin(0).setDepth(1.2);
    this.at('props/counter', T, COUNTER_ROW * T - 2, 4);
    for (let x = 1; x <= 5; x++) {
      this.block(x, COUNTER_ROW);
      this.counter.add(`${x},${COUNTER_ROW}`);
    }
    // on the counter: the scale, the stew and the tea it sells, the cat asleep at the end
    this.at('props/scale', 18, COUNTER_ROW * T - 8, 4.1);
    // the stew and the tea at the size a bowl and a mug have beside a person: their items' own drawings, fitted for the counter (the items' pictures fill a bag's slot)
    for (const [name, cx] of [['props/counter_stew', 38], ['props/counter_tea', 74]] as const) {
      if (this.has(name)) kitImage(this, cx, COUNTER_ROW * T + 3, this.ref(name)).setOrigin(0.5, 1).setDepth(4.1);
    }
    if (this.has('props/shop_cat')) this.cat = adopt(this.add.sprite(88, COUNTER_ROW * T + 1, this.ref('props/shop_cat'), 0)).setOrigin(0.5, 1).setDepth(4.1);
    // asleep: it breathes, slower than the keeper
    if (this.cat && RICH.motion) this.tweens.add({ targets: this.cat, scaleY: this.cat.scaleY * 1.04, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });

    // the goods on the floor: pears and mushrooms on the left, a herb and the flour on the right
    for (const [name, cx, x] of [['props/pear_barrel', 8, 0], ['props/mushroom_crate', 22, 1], ['props/potted_herb', 88, 5], ['props/flour_sack', 104, 6]] as const) {
      this.stand(name, cx, 7 * T);
      this.block(x, 6);
    }

    // the light: a patch from the window that follows the sun, the stove's glow, dust in the beam
    if (RICH.light) {
      this.light = this.add.graphics().setDepth(1.3).setBlendMode(Phaser.BlendModes.ADD);
      // one smooth fall around the fire: the stepped discs of `fx-glow` read as squares on the bricks at the room's size
      const soft = madeLight(this);
      if (soft) this.glow = this.add.image(24 + 25, 38, soft).setBlendMode(Phaser.BlendModes.ADD).setDepth(STOVE_GLOW_DAY).setDisplaySize(GLOW_SPAN, GLOW_SPAN);
      this.darken('food', STOVE_LIGHT);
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

  /** The night's shade over the room and its outer wall, unseen until dusk (`daylight`); a cellar keeps it. */
  private darken(look: string, light: RoomLight | readonly RoomLight[], box = NIGHT): void {
    const key = roomShade(this, `room-shade:${look}`, light, box);
    if (key) this.shade = this.add.image(box.x, box.y, key).setOrigin(0).setDepth(SHADE_DEPTH).setBlendMode(Phaser.BlendModes.MULTIPLY).setVisible(false);
  }

  // ------------------------------------------------------------ the day outside

  /** The valley clock supplies the light that reaches the room. */
  setFlash(lift: number): void {
    if (!this.ready || (lift === 0 && !this.stormTint)) return;
    this.stormTint ??= this.add.rectangle(0, 0, 1, 1, 0xffffff).setOrigin(0).setScrollFactor(0).setDepth(5_001);
    this.stormTint.setSize(this.scale.width, this.scale.height).setAlpha(lift).setVisible(lift > 0);
  }

  /** The window's light on the floor leans with the sun and fades at dusk; then the room goes dark around its fire or its lamp. */
  private daylight(s: GameSession, time: number): void {
    const night = this.world.darkness;
    const hour = Math.floor(minuteOfDay(this.b, s.tick) / 60);
    this.window?.setFrame(night > 0.5 ? 1 : 0);
    // redrawn when the hour turns or the dusk deepens a step
    const look = `${hour}:${Math.round(night * 10)}`;
    if (this.light && look !== this.lastLight) {
      this.lastLight = look;
      // each shape is laid five times, a little smaller each time, so its edge is soft; the beam goes out toward the floor (the canvas renderer has no gradient, so no beam)
      const g = this.light.clear();
      const day = 1 - night;
      if (0.04 * day > 0.001) {
        const beams = (this.renderer as Phaser.Renderer.WebGL.WebGLRenderer | undefined)?.type === Phaser.WEBGL;
        for (const grow of [1.5, 0.9, 0.3, -0.3, -0.9]) {
          const { panes, beam } = windowLight(hour, grow);
          g.fillStyle(CREAM, 0.04 * day);
          for (const p of panes) g.fillPoints(p.map(([x, y]) => new Phaser.Math.Vector2(x, y)), true);
          if (!beams) continue;
          const [tl, tr, br, bl] = beam;
          const a = 0.022 * day;
          g.fillGradientStyle(CREAM, CREAM, CREAM, CREAM, a, a, 0, 0).fillTriangle(...tl, ...tr, ...bl);
          g.fillGradientStyle(CREAM, CREAM, CREAM, CREAM, a, 0, 0, 0).fillTriangle(...tr, ...br, ...bl);
        }
      }
    }
    // the night over the room moves by hundredths, so no step shows at dusk; by day it is not drawn at all
    const dark = Math.round(night * 100) / 100;
    if (this.shade && (this.shade.visible ? this.shade.alpha : 0) !== dark) {
      this.shade.setAlpha(dark).setVisible(dark > 0);
      this.glow?.setDepth(dark > 0 ? GLOW_DEPTH : STOVE_GLOW_DAY);
    }
    const lit = night > LAMP_LIT;
    this.lamp?.setFrame(lit ? 1 : 0);
    if (this.house) {
      const now = this.world.outsideNow(s, this.npcId);
      if (!same(now, this.seen)) {
        this.seen = now;
        this.house.room.window(windowLook(now, RICH.light ? this.house.shade : undefined));
      }
      this.house.room.step(time, lit, RICH.motion);
    }
    const flicker = 0.5 + 0.5 * Math.sin(time / 170) * Math.sin(time / 430);
    this.lampGlow?.setVisible(lit).setAlpha(this.glowMost * night * (0.92 + 0.08 * flicker));
    if (this.glow) {
      // faint enough that the stove's dark iron stays dark behind it
      this.glow.setAlpha((0.18 + 0.22 * night) * (0.85 + 0.15 * flicker));
    }
    if (this.motes) this.motes.emitting = night < 0.5;
  }

  // ------------------------------------------------------------ small life

  private animate(time: number): void {
    if (!RICH.motion) return;
    if (this.hearth && time >= this.nextFlame) {
      this.nextFlame = time + 120 + Math.random() * 60;
      this.flame = (this.flame + 1 + Math.floor(Math.random() * 2)) % 3;
      this.hearth.setFrame(this.flame);
    }
    if (this.keeper instanceof Phaser.GameObjects.Sprite) {
      if (this.keeperBlinkUntil > 0 && time >= this.keeperBlinkUntil) {
        this.keeperBlinkUntil = 0;
        this.keeper.setFrame(0);
      } else if (this.keeperBlinkUntil === 0 && time >= this.nextKeeperBlink) {
        this.keeper.setFrame(1);
        this.keeperBlinkUntil = time + 120;
        this.nextKeeperBlink = time + 3000 + Math.random() * 3000;
      }
    }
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
    const found = roomFigure(this.b, s.state, this.facing, window.location.search, (key) => this.textures.exists(key), { moving: this.body.moving, walked, now: RICH.motion ? this.time.now - this.stoodFrom : 0 });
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
    const s = app.session;
    if (!s) return;
    this.animate(time);
    this.liveHost(time);
    this.daylight(s, time);
    this.walk(s, delta);
    this.ear?.listen(time, this.player.x, this.player.y);
    this.updatePrompt(s);
  }

  /** One frame of the free walk, and out through the door when the body is on its tile and pressing down. */
  private walk(s: GameSession, delta: number): void {
    const input: [number, number] = this.canControl(s) ? app.controls.vector() : [0, 0];
    const facing = facingFor(input, this.facing);
    const look = facing8For(input, agrees(this.look, this.facing) ? this.look : this.facing);
    const turned = facing !== this.facing || look !== this.look;
    this.facing = facing;
    this.look = agrees(look, facing) ? look : facing;
    const { moving: was, walked: before } = this.body;
    this.body.frame(input, delta, walkStepMs(this.b, s.state), (x, y) => this.canWalk(x, y));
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
    this.faceFrame(travel ? poseFrame(this.body.walked, travel, info!.frames, walkStepMs(this.b, s.state)) : strideFrame(walked % 1, Math.floor(walked), info?.frames ?? 1));
    this.hearSteps(s, before, travel && travel * (info!.frames - 1));
  }

  /** The steps of this frame's walk, as the shown walk sets its feet down; `stride`: the art px a stride sheet's cycle covers. */
  private hearSteps(s: GameSession, before: number, stride: number | undefined): void {
    if (!this.ear) return;
    const race = s.state.player.race;
    const step = nativeStep(this.b.sprites, uiOriginals, race, this.facing, this.zoom);
    this.ear.walked(before, this.body.walked, walkCycle(this.b.sprites, race, this.facing, this.player.texture.key, step, stride), this.player.x, this.player.y, race);
  }

  /** The tile in front of the player. */
  private ahead(): string {
    const [x, y] = this.pos;
    const [dx, dy] = DIRS[this.facing];
    return `${x + dx},${y + dy}`;
  }

  /** Whether the tile in front of the player is the counter: talking across it reaches the keeper. */
  private facesCounter(): boolean {
    return this.counter.has(this.ahead());
  }

  /** The piece of a home the player faces, if any: the desk, the map. */
  private facedPiece(): HomeFace | undefined {
    return this.faces.get(this.ahead());
  }

  private updatePrompt(s: GameSession): void {
    const free = this.canControl(s) && !this.body.moving;
    const show = free && this.facesCounter();
    const piece = free ? this.facedPiece() : undefined;
    const label = show ? `Talk to ${this.b.npcs[this.npcId]?.name ?? this.npcId}` : piece ? piece.label : free && this.atDoor() ? (this.cellar ? 'Go up the stairs' : this.home ? 'Leave the house' : 'Leave the shop') : '';
    if (label !== this.prompt) {
      this.prompt = label;
      app.ui.setPrompt(label);
    }
    // the fight's ring (target-ring.ts, drawn only while a fight runs) under the figure, and while the counter is faced a second one round the keeper: the counter hides their feet, so it is drawn over the counter (4.1)
    // the room stands the frame's bottom edge on the ground point, so the feet are as far above it as the sheet has room under them
    // in a house the origin is the soles themselves (clipFrame, houseWalk)
    const walk = this.world.playerFrame(this.facing, 'walk', this.look).key;
    const under = this.house ? 0 : (1 - footOrigin(walk)) * (unitOf(this.sheet(walk))?.h ?? 0);
    const at: RingAt[] = [{ x: this.player.x, y: this.player.y - under, wide: RING.wide }];
    if (show) at.push({ x: this.keeper.x, y: this.keeper.y, wide: RING.wide, depth: 4.2 });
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
    if (this.facesCounter()) void app.ui.talk(this.npcId);
    else if (piece?.act.kind === 'search') void app.ui.search(piece.act.spot);
    else if (piece?.act.kind === 'note') app.ui.note(piece.act.text, piece.act.by || undefined);
    else if (piece?.act.kind === 'talk') {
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
    const slept = await app.ui.sleep(place).catch(() => false);
    // the room may have been left while the answer was on its way
    if (!this.scene.isActive() || !this.ready || this.leaving) return;
    if (!slept || !RICH.light) {
      this.sleeping = false;
      return;
    }
    const cam = this.cameras.main;
    cam.fadeOut(500, 27, 26, 46);
    cam.once('camerafadeoutcomplete', () =>
      this.time.delayedCall(500, () => {
        cam.fadeIn(900, 27, 26, 46);
        cam.once('camerafadeincomplete', () => (this.sleeping = false));
      }),
    );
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
    sound.sfx('latch');
    app.ui.setPrompt('');
    const done = () => {
      this.scene.stop();
      this.onLeave();
    };
    if (RICH.light) {
      this.cameras.main.fadeOut(200, 27, 26, 46);
      this.cameras.main.once('camerafadeoutcomplete', done);
    } else done();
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
