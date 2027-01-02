/**
 * The first effects of the valley (DECISIONS 2026-11-23, the SpriteCast trial's CC0 pack): a spark on a landed hit, a starburst on the
 * player's critical blow, a puff of dust where a jump or a thrown stone lands, and a camp fire's own flame. Four sheets of PVFX
 * Foundry (CC0 1.0, Pixel VFX Studio), laid at the rich scale, 64 art pixels to a tile; `game/public/fx/pvfx/SOURCE.md` names where
 * each came from.
 *
 * A client-only layer, display only: nothing here reads back into the kernel, and each effect is a pure function of its age
 * (`frameAt`), so a still and a clip of the same run agree. The pure half (which event plays which effect, where, and which frame
 * is up at an age) is here and tested on its own; the scene half is `effect-layer.ts`.
 */
import type { GameEvent } from '@game/kernel';

export type EffectId = 'hit-spark' | 'crit-hit' | 'landing-dust' | 'campfire';

/** Art pixels to a tile side: the rich grid (kit density 4). The world keeps 16 units to a tile, so an effect shows at 16 / 64 of its pixels. */
export const ART_PER_TILE = 64;

export interface EffectDef {
  id: EffectId;
  /** the Phaser texture key and the sheet's url, served next to the page (`game/public`) */
  texture: string;
  url: string;
  /** one frame's size in art pixels, the frames in all, and how many lie in a row of the sheet (the rest wrap, left to right) */
  frame: readonly [number, number];
  frames: number;
  cols: number;
  /** how long one frame shows */
  ms: number;
  /** a loop never ends (the camp fire); the rest play once and clear */
  loop: boolean;
  /** the point of the frame that sits on the spot the effect is laid on, in art pixels (the pack's own `pivot`) */
  pivot: readonly [number, number];
}

const sheet = (id: EffectId, frame: readonly [number, number], frames: number, cols: number, ms: number, loop: boolean, pivot: readonly [number, number]): EffectDef => ({
  id, texture: `fx-pvfx-${id}`, url: `fx/pvfx/${id}.png`, frame, frames, cols, ms, loop, pivot,
});

/** The numbers are the pack's own manifests (`manifest.json` of each effect); `test/effects.test.ts` holds them to the sheets' real sizes. */
export const EFFECTS: Readonly<Record<EffectId, EffectDef>> = {
  'hit-spark': sheet('hit-spark', [64, 64], 8, 8, 80, false, [32, 32]),
  'crit-hit': sheet('crit-hit', [96, 80], 11, 8, 70, false, [48, 40]),
  'landing-dust': sheet('landing-dust', [88, 46], 12, 8, 70, false, [44, 40]),
  campfire: sheet('campfire', [40, 56], 12, 8, 75, true, [20, 50]),
};

/**
 * The camp fire's frame is one picture: the flame standing in its logs. A fire answers a fed log, the wind and the rain by a scale and a lean of the flame (fire-answer.ts),
 * and the wood does not swell or tilt with it: from `row` down (frame rows, the top of the log pile) the logs are drawn apart at the frame's own size and level, and the flame
 * part, the rows above, is scaled and turned about that line. `seam` rows of the flame part's bottom are drawn under the logs as well, so no crack opens between the two
 * at a scale that is not a whole number of screen pixels. A lean is a bend of `bands` level bands of the flame part, rooted in the logs (flame-bend.ts), not a turn.
 */
export const CAMPFIRE_SPLIT = { row: 40, seam: 1, bands: 10 } as const;

/** how many rows of the cut are eaten away at column `x`: the loop is cut straight across where its flame began, and burnt wood ends in a low uneven heap */
const crumbled = (x: number, cx: number): number => Math.round(5 * Math.min(1, ((x - cx) / 18) ** 2)) + ((x * 5 + ((x >> 1) % 3)) % 4 === 0 ? 1 : 0) + (x % 7 === 3 ? 1 : 0);

/** One pixel of wood burnt to charcoal, or to ash where it was light. */
function charWood(rgba: Uint8ClampedArray, i: number, x: number, y: number): void {
  const light = 0.24 * rgba[i]! + 0.63 * rgba[i + 1]! + 0.13 * rgba[i + 2]!;
  const ash = light > 102 && (x * 7 + y * 13) % 11 < 3;
  const charcoal = ash ? Math.min(140, light * 0.82 + 30) : 11 + light * 0.34;
  rgba.set([charcoal + 3, charcoal + 2, charcoal], i);
}

/** Burn a laid log's picture black in place: the same log, so nothing moves when its fire goes out. */
export function charLaidLog(rgba: Uint8ClampedArray, w: number): void {
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3]! > 0) charWood(rgba, i, (i / 4) % w, Math.floor(i / 4 / w));
}

/** Recolour the loop's bottom cut in place. The wood keeps its outline but for its top edge (`crumbled`); only the faint scorch extends under it. */
export function charCampfireLogs(rgba: Uint8ClampedArray): void {
  const { frame: [w, h], pivot: [cx, cy] } = EFFECTS.campfire;
  for (let y = CAMPFIRE_SPLIT.row; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3] === 0 || y < CAMPFIRE_SPLIT.row + crumbled(x, cx)) {
        const scorch = Math.max(0, 1 - ((x - cx) / 16) ** 2 - ((y - cy - 1) / 4) ** 2);
        rgba.set([32, 27, 23, Math.round(54 * scorch)], i);
        continue;
      }
      charWood(rgba, i, x, y);
    }
  }
}

/** The two logs lying across each other at the front of the camp fire's drawing, each by the line of its middle (frame px). The first laid is the one that lies under. */
const LAID_LOGS = [
  { x0: 3, y0: 52, x1: 35, y1: 42 },
  { x0: 4, y0: 43.5, x1: 37, y1: 52.5 },
] as const;
const LOG_WOOD: ReadonlySet<number> = new Set([0x5a3221, 0x2a1712, 0x9a5c36]);

/**
 * The logs of a fire that is laid and not lit: the first `n` of the drawing's own two, cut out of its first frame, so the wood that was laid is the wood that then burns.
 * Where the fire or the other log hides one, its own two browns go on along it.
 */
export function laidCampfireLogs(rgba: Uint8ClampedArray, n: number, from = 0): Uint8ClampedArray<ArrayBuffer> {
  const { frame: [w, h] } = EFFECTS.campfire;
  const out = new Uint8ClampedArray(rgba.length);
  const off = (log: (typeof LAID_LOGS)[number], x: number, y: number): number => y - (log.y0 + ((log.y1 - log.y0) * (x - log.x0)) / (log.x1 - log.x0));
  LAID_LOGS.slice(from, from + n).forEach((log, i) => {
    const over = LAID_LOGS[from + i + 1];
    for (let y = CAMPFIRE_SPLIT.row; y < h; y++) {
      for (let x = log.x0 - 1; x <= log.x1 + 1; x++) {
        const k = off(log, x, y);
        if (Math.abs(k) > 3.2) continue;
        const at = (y * w + x) * 4;
        const drawn = rgba[at + 3]! > 0;
        const crossed = over !== undefined && Math.abs(off(over, x, y)) <= 3.2;
        if (drawn && !crossed && LOG_WOOD.has((rgba[at]! << 16) | (rgba[at + 1]! << 8) | rgba[at + 2]!)) out.set(rgba.subarray(at, at + 4), at);
        else if ((drawn || crossed) && Math.abs(k) <= 2.2 && x >= log.x0 && x <= log.x1) out.set(k > 1 ? [42, 23, 18, 255] : [90, 50, 33, 255], at);
      }
    }
  });
  return out;
}

/** The two drawn slopes are nearest to turns 7 and 1. */
export function campfireLogCut(turn: number): { index: number; centre: readonly [number, number] } {
  const index = turn <= 3 ? 1 : 0;
  const log = LAID_LOGS[index]!;
  return { index, centre: [(log.x0 + log.x1) / 2, (log.y0 + log.y1) / 2] };
}

/** One turn for each drawing that looks different: a new drawing adds its turn here. */
export const DRAWN_LOG_TURNS = [7, 1] as const;

/** The drawn turn `steps` presses of the turn key after the one `turn` is drawn with. */
export function turnedLog(turn: number, steps: number): number {
  const { index } = campfireLogCut(turn);
  const first = DRAWN_LOG_TURNS.findIndex((drawn) => campfireLogCut(drawn).index === index);
  return DRAWN_LOG_TURNS[(first + steps) % DRAWN_LOG_TURNS.length]!;
}

export const EFFECT_IDS = Object.keys(EFFECTS) as EffectId[];

/** How long an effect plays once, in ms. */
export function lifeMs(def: EffectDef): number {
  return def.frames * def.ms;
}

/** The frame up `ageMs` after the effect began; a loop wraps, the rest give `null` once their last frame has shown (and before they begin). */
export function frameAt(def: EffectDef, ageMs: number): number | null {
  if (!(ageMs >= 0)) return null;
  const n = Math.floor(ageMs / def.ms);
  if (def.loop) return n % def.frames;
  return n < def.frames ? n : null;
}

/** An effect's whole frame in tiles (width, height): what it measures beside a figure. */
export function sizeInTiles(def: EffectDef): [number, number] {
  return [def.frame[0] / ART_PER_TILE, def.frame[1] / ART_PER_TILE];
}

/** The origin Phaser puts on the sprite so the pack's pivot lies on the spot (shares of the frame). */
export function originOf(def: EffectDef): [number, number] {
  return [def.pivot[0] / def.frame[0], def.pivot[1] / def.frame[1]];
}

/** The sheet's row and column of a frame, for a check that the sheet holds them all. */
export function cellOf(def: EffectDef, frame: number): [number, number] {
  return [frame % def.cols, Math.floor(frame / def.cols)];
}

/** The sheet's size in art pixels that `frames` frames wrapped `cols` to a row make. */
export function sheetSize(def: EffectDef): [number, number] {
  const rows = Math.ceil(def.frames / def.cols);
  return [Math.min(def.frames, def.cols) * def.frame[0], rows * def.frame[1]];
}

/** One effect an event asks for: which, and on which tile (the point on it is the layer's, by the effect). */
export interface Spawn {
  id: EffectId;
  tile: readonly [number, number];
}

/**
 * The effects a batch of the kernel's events starts: a `hit` by the player sparks on the struck foe's tile, and bursts there when the blow is critical.
 * A bite (a foe's `hit`, a predator's `hurt`) plays no effect of this layer: her body and the screen's edge say it. A miss, a guard and a dodge play
 * nothing. The landing dust is not here: a jump and a thrown stone land later than they are told, so the scene lays it when they touch down
 * (`landingDust`).
 */
export function spawnsOf(events: readonly GameEvent[]): Spawn[] {
  const out: Spawn[] = [];
  for (const e of events) {
    if (e.e === 'hit' && e.striker.side === 'player') out.push({ id: e.kind === 'critical' ? 'crit-hit' : 'hit-spark', tile: [e.at[0], e.at[1]] });
  }
  return out;
}

/** The ground a landing may raise dust from: the dry kinds of the valley (its path, its bank, its town, its ruin). A meadow throws leaves, water nothing. */
export const DUST_GROUND: ReadonlySet<string> = new Set(['path', 'riverbank', 'town', 'ruin']);

/** Whether a landing on this ground tag raises the dust effect (and the old puff steps aside). */
export function landingDust(tag: string | undefined): boolean {
  return tag !== undefined && DUST_GROUND.has(tag);
}

/** Where on its tile each effect is laid, as shares of a tile from its top-left: a blow at chest height, the dust on the ground, the fire on its hearth. */
export const LAY: Readonly<Record<EffectId, readonly [number, number]>> = {
  'hit-spark': [0.5, 0.35],
  'crit-hit': [0.5, 0.35],
  'landing-dust': [0.5, 0.65],
  campfire: [0.5, 1],
};

/**
 * The same on a painted land. The figure's soles are drawn 1.2 tiles under her tile's top there and she stands 0.6 of a tile tall, so at the pixel world's spots the dust rose at
 * her chest and a blow burst over her head: the dust lies at the soles, a blow at the middle of the body.
 */
export const LAY_PAINTED: typeof LAY = { ...LAY, 'hit-spark': [0.5, 0.9], 'crit-hit': [0.5, 0.9], 'landing-dust': [0.5, 1.2] };

// ------------------------------------------------------------ moments: the code-drawn effects (VALLEY_EFFECTS.md)

/** The scene's own pixel textures a burst may throw (world.ts `makeFx`): no picture beyond them. */
export type BurstTexture = 'fx-dust' | 'fx-spark' | 'fx-chip' | 'fx-leaf' | 'fx-dirt' | 'fx-drop' | 'fx-mote' | 'fx-smoke' | 'fx-puff' | 'fx-grit';

/**
 * How a burst's bits fly: `fan` up and out and falling back (the work's chips), `ground` low and sideways along the ground (a stone
 * set down, a body landing), `rise` slowly up and fading (a light's motes, smoke), `step` a little at the feet as a step starts, `part`
 * together at first and then drifting apart (a few motes that must read as one thing), in gold; `part-pale` the same in the motes' own white;
 * `rise-lit` is `rise` over the light a new level lays by day (effect-layer.ts `moment`): no part names it.
 */
export type BurstStyle = 'fan' | 'ground' | 'rise' | 'step' | 'part' | 'part-pale' | 'rise-lit';

/**
 * One part of a moment, laid on the moment's spot:
 * - `burst`: `n` bits of a texture, `up` world units above the spot;
 * - `ground`: `n` bits of the ground's own kind under the spot (dust on a path, leaves on a meadow, grit in a ruin, nothing on water);
 * - `ring`: the rings of `ring.ts` spreading on water;
 * - `light`: the soft light a success has (jolt.ts `SUCCESS_LIGHT`), `scale` times the glow's size, `up` world units above the spot;
 * - `flash`: the figure on the spot shows white for `ms` (a hit's flash on the body struck: danger only, DECISIONS 2026-10-18).
 */
export type Part =
  | { fx: 'burst'; texture: BurstTexture; n: number; style: BurstStyle; up: number }
  | { fx: 'ground'; n: number; style: BurstStyle }
  | { fx: 'ring' }
  | { fx: 'light'; scale: number; up: number }
  | { fx: 'flash'; ms: number };

export type MomentId =
  | 'jump-off'
  | 'hard-landing'
  | 'stone-lift'
  | 'stone-down'
  | 'stone-push'
  | 'fish-catch'
  | 'eat'
  | 'tool-broke'
  | 'level'
  | 'quest-done'
  | 'node-learned'
  | 'point-placed'
  | 'dress-fine'
  | 'dress-true'
  | 'fire-out'
  | 'safe'
  | 'hurt'
  | 'foe-hurt'
  | 'dodge'
  | 'guard'
  | 'foe-fall'
  | 'game-hit'
  | 'game-miss';

export interface Moment {
  parts: readonly Part[];
  /** a moment of danger may flash a body; a success never does (and no moment moves the camera: that is jolt.ts's alone) */
  danger: boolean;
}

const burst = (texture: BurstTexture, n: number, style: BurstStyle, up = 0): Part => ({ fx: 'burst', texture, n, style, up });
const ground = (n: number, style: BurstStyle = 'ground'): Part => ({ fx: 'ground', n, style });

/** Every moment's parts. The counts are bits of 1 to 3 world pixels: a moment is read at the game's zoom, not a close-up. */
export const MOMENTS: Readonly<Record<MomentId, Moment>> = {
  // the feet leave the ground: a little of it kicked back
  'jump-off': { parts: [ground(4)], danger: false },
  // a fall of two levels or more: more ground thrown out under the landing dust (the hurt's own flash and shake are jolt.ts's)
  'hard-landing': { parts: [ground(8), burst('fx-dust', 4, 'ground')], danger: true },
  // a stone leaves the ground it lay on
  'stone-lift': { parts: [ground(3, 'fan')], danger: false },
  // a large stone set down: a thud of ground out to both sides
  'stone-down': { parts: [ground(7), burst('fx-dust', 3, 'ground')], danger: false },
  // a pushed stone scrapes onto its new tile
  'stone-push': { parts: [ground(5)], danger: false },
  // the fish comes out of the water: a ring and a few drops thrown up
  'fish-catch': { parts: [{ fx: 'ring' }, burst('fx-drop', 5, 'fan', 1)], danger: false },
  // food: a few motes rise off the body
  eat: { parts: [burst('fx-mote', 5, 'rise', 8)], danger: false },
  // a tool breaks in the hand: splinters and a spark
  'tool-broke': { parts: [burst('fx-chip', 6, 'fan', 9), burst('fx-spark', 2, 'fan', 9)], danger: false },
  // a level: a light on the one who rose, sparks and motes going up (the banner and the jingle are the screen's)
  level: { parts: [{ fx: 'light', scale: 2.5, up: 12 }, burst('fx-spark', 10, 'rise', 10), burst('fx-mote', 6, 'rise', 14)], danger: false },
  // a quest done: a softer light and sparks
  'quest-done': { parts: [{ fx: 'light', scale: 2, up: 12 }, burst('fx-spark', 8, 'rise', 10)], danger: false },
  // a node of the tree learned: under a level's, no light
  'node-learned': { parts: [burst('fx-spark', 4, 'rise', 10), burst('fx-mote', 6, 'rise', 14)], danger: false },
  // a point placed on an attribute: four motes that leave from one place over the head, the smallest of the three
  'point-placed': { parts: [burst('fx-mote', 4, 'part', 11)], danger: false },
  // an animal dressed whole at a fine grade, and at a true one: motes that leave together from where it lay, and sparks for the best
  'dress-fine': { parts: [burst('fx-mote', 4, 'part-pale', 6)], danger: false },
  'dress-true': { parts: [burst('fx-spark', 3, 'part-pale', 6), burst('fx-mote', 5, 'part-pale', 6)], danger: false },
  // a fire goes out: a little smoke from the hearth
  'fire-out': { parts: [burst('fx-smoke', 7, 'rise', 4)], danger: false },
  // a hunt ends in a safe place: a small light, a breath out
  safe: { parts: [{ fx: 'light', scale: 1.5, up: 10 }], danger: false },
  // the player's body is struck (a bite, a hazard, a hard landing, a foe's blow): it shows white a moment
  hurt: { parts: [{ fx: 'flash', ms: 90 }], danger: true },
  // a foe's body is struck by the player
  'foe-hurt': { parts: [{ fx: 'flash', ms: 80 }], danger: true },
  // a blow dodged: the dodger's feet kick up the ground
  dodge: { parts: [ground(4)], danger: true },
  // a blow guarded: sparks off the guard
  guard: { parts: [burst('fx-spark', 5, 'fan', 7)], danger: true },
  // a foe falls: the ground it hits
  'foe-fall': { parts: [ground(10), burst('fx-dust', 6, 'ground')], danger: true },
  // a stone strikes small game (#923): the ground thrown up where it stood and a few motes rising, a quiet success
  'game-hit': { parts: [ground(5, 'fan'), burst('fx-mote', 3, 'rise', 6)], danger: false },
  // a stone comes down beside the game it was aimed at: the grass it startled kicked up where the animal was
  'game-miss': { parts: [ground(4, 'step')], danger: false },
};

/** What is earned inside a window, the largest first: it is laid when the window closes, and one closing lays one burst, the largest kind. */
export const EARNED = ['node-learned', 'point-placed'] as const satisfies readonly MomentId[];
export type Earned = (typeof EARNED)[number];
export const isEarned = (id: MomentId): id is Earned => (EARNED as readonly MomentId[]).includes(id);
/** The larger of what already waits and what was just earned. */
export const largerEarned = (waits: Earned | undefined, now: Earned): Earned => (waits !== undefined && EARNED.indexOf(waits) < EARNED.indexOf(now) ? waits : now);

export const MOMENT_IDS = Object.keys(MOMENTS) as MomentId[];

/** Where a moment is laid: on the player, on a tile, on a fire (its hearth), or on a foe's figure (its tile when it is not drawn). */
export type MomentAt =
  | { on: 'player' }
  /** `off`: how far from the tile's middle, in tiles, for a body that stands off it */
  | { on: 'tile'; tile: readonly [number, number]; off?: readonly [number, number] }
  | { on: 'fire'; id: string }
  /** where the animal just dressed whole lay (the event names no tile; the scene still has its picture) */
  | { on: 'carcass' }
  | { on: 'foe'; id: string; tile: readonly [number, number] };

export interface MomentSpawn {
  id: MomentId;
  at: MomentAt;
  /** the hurt of a landing: the scene lays it when the feet come down, as jolt.ts's flash and shake are */
  landing?: boolean;
}

/**
 * The moments a batch of the kernel's events starts. A stone lifted, set down or pushed (`lift`, `setdown`, `push`); food eaten; a
 * tool broken; a level; a quest done; a node learned and a point placed; an animal dressed at a fine or a true grade; a fire out; a hunt ended in a safe place; a hurt of the player's body (`hurt`, or a foe's
 * `hit`), once a batch; a foe's body hit by the player; a blow dodged or guarded; a foe fallen. The jump's takeoff and landing and
 * the fish's catch are the scene's (they happen later than they are told, as the landing dust does), and so are a stone's strike on small game and its miss beside it (`game-hit`, `game-miss`, #923): laid where the animal stood when the stone comes down.
 */
export function momentsOf(events: readonly GameEvent[]): MomentSpawn[] {
  const out: MomentSpawn[] = [];
  const once = new Set<string>();
  const add = (s: MomentSpawn, key?: string): void => {
    if (key !== undefined) {
      if (once.has(key)) return;
      once.add(key);
    }
    out.push(s);
  };
  const tile = (t: readonly [number, number]): MomentAt => ({ on: 'tile', tile: [t[0], t[1]] });
  for (const e of events) {
    switch (e.e) {
      case 'lift':
        add({ id: 'stone-lift', at: tile(e.at) });
        break;
      case 'setdown':
        add({ id: 'stone-down', at: tile(e.at) });
        break;
      case 'push':
        add({ id: 'stone-push', at: tile(e.at) });
        break;
      case 'eat':
        add({ id: 'eat', at: { on: 'player' } }, 'eat');
        break;
      case 'tool_broke':
        add({ id: 'tool-broke', at: { on: 'player' } }, 'tool');
        break;
      case 'level':
        add({ id: 'level', at: { on: 'player' } }, 'level');
        break;
      case 'quest':
        if (e.state === 'done') add({ id: 'quest-done', at: { on: 'player' } }, 'quest');
        break;
      case 'node':
        add({ id: 'node-learned', at: { on: 'player' } }, 'node');
        break;
      case 'attr':
        add({ id: 'point-placed', at: { on: 'player' } }, 'point');
        break;
      case 'dress':
        // the last part gives the goods at their grade; a plain one is its toast alone
        if (e.left === 0 && e.grade >= 2) add({ id: e.grade >= 3 ? 'dress-true' : 'dress-fine', at: { on: 'carcass' } }, 'dress');
        break;
      case 'fire_out':
        add({ id: 'fire-out', at: { on: 'fire', id: e.id } }, `fire:${e.id}`);
        break;
      case 'safe':
        add({ id: 'safe', at: { on: 'player' } }, 'safe');
        break;
      case 'hurt':
        add({ id: 'hurt', at: { on: 'player' }, ...(e.by === 'fall' ? { landing: true } : {}) }, 'hurt');
        break;
      case 'hit':
        if (e.struck.side === 'player') add({ id: 'hurt', at: { on: 'player' } }, 'hurt');
        else add({ id: 'foe-hurt', at: { on: 'foe', id: e.struck.id, tile: [e.at[0], e.at[1]] } }, `foe:${e.struck.id}`);
        break;
      case 'fight_dodge':
        add({ id: 'dodge', at: tile(e.at) });
        break;
      case 'fight_guard':
        add({ id: 'guard', at: tile(e.at) });
        break;
      case 'foe_fall':
        add({ id: 'foe-fall', at: tile(e.at) }, `fall:${e.foe}`);
        break;
    }
  }
  return out;
}

/** The ground's own bits a `ground` part throws, by the ground's tag: dust on dry ground, leaves on grass, grit in a ruin, nothing on water. */
export function groundBits(tag: string | undefined): BurstTexture | undefined {
  if (tag === 'path' || tag === 'riverbank' || tag === 'town') return 'fx-puff';
  if (tag === 'meadow' || tag === 'grove') return 'fx-leaf';
  if (tag === 'ruin') return 'fx-grit';
  return undefined;
}

/** A burst's flight by its style, in the shape Phaser's emitter takes (the `fan` is the work's chips as world.ts threw them before). */
export const BURST_FLIGHT: Readonly<Record<BurstStyle, { lifespan: [number, number]; speed: [number, number]; angle: [number, number]; gravityY: number; scaleEnd: number }>> = {
  fan: { lifespan: [300, 600], speed: [14, 42], angle: [200, 340], gravityY: 70, scaleEnd: 0.6 },
  ground: { lifespan: [220, 420], speed: [10, 26], angle: [185, 355], gravityY: 40, scaleEnd: 0.6 },
  rise: { lifespan: [600, 1000], speed: [6, 16], angle: [250, 290], gravityY: -8, scaleEnd: 0.8 },
  'rise-lit': { lifespan: [600, 1000], speed: [6, 16], angle: [250, 290], gravityY: -8, scaleEnd: 0.8 },
  part: { lifespan: [750, 950], speed: [6, 11], angle: [205, 335], gravityY: -4, scaleEnd: 0.8 },
  'part-pale': { lifespan: [750, 950], speed: [6, 11], angle: [205, 335], gravityY: -4, scaleEnd: 0.8 },
  // the walk's own puff, as world.ts `puffAt` threw it before
  step: { lifespan: [240, 400], speed: [5, 12], angle: [230, 310], gravityY: 0, scaleEnd: 1 },
};
