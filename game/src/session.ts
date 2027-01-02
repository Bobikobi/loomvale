/**
 * One player's game in this browser: the kernel state, the clock and the
 * save. The kernel decides everything; this class only feeds it actions with
 * the current tick and remembers the result.
 *
 * The tick is game time in ms. It runs while the world is on screen and
 * stops while a menu or a dialogue is open, so reading never costs game time.
 */
import {
  type Gait,
  type Action,
  type Bundle,
  type GameEvent,
  KERNEL_VERSION,
  TAKEN_AT_ONCE_KERNEL,
  OPENING_LOG_MAX,
  type OpeningUpload,
  type Seed,
  type State,
  adaptState,
  recordAction,
  appears,
  carryLog,
  dayOf,
  groundSpots,
  hourOf,
  valleyDay,
  isSeed,
  kernelBefore,
  makeStepRule,
  makeWalkable,
  migrateState,
  newState,
  slotsAt,
  placedAt,
  regionAt,
  serialize,
  step,
  weatherOn,
} from '@game/kernel';
import type { WeatherName } from '@game/schema';
import { LEGACY_SAVE_KEY, REVIEW_KEY, SAVE_KEY } from './config';
import type { ActResult, Facing, GameSession, LogEntry, SessionEvents } from './session-surface';
import { s1 } from './net/s1';
import { STALL_SLOT, canPlaceStall, chunkKey, slotContent } from './places';
import { firstRow } from './map-shift';
import { STEP_ENDS } from './work';
import { builtOf } from './work-sounds';

/**
 * The save file's version. 2 came with the new opening (the axe, the three
 * starts and the recut): an older save is dropped once, with one notice on the
 * title screen, and from then on a save always loads (DECISIONS.md, 2026-10-10).
 */
const SAVE_VERSION = 2;
/**
 * A fixed world seed for tests and support: `?debug&seed=N` (N a whole number below 2^32). Without
 * `debug` the seed is always random, so a shared link never fixes where a player wakes.
 */
export function debugSeed(search: string = typeof location === 'undefined' ? '' : location.search): number | undefined {
  const q = new URLSearchParams(search);
  const raw = q.get('seed');
  if (!q.has('debug') || raw === null || !/^\d{1,10}$/.test(raw)) return undefined;
  const n = Number(raw);
  return n <= 0xffffffff ? n : undefined;
}
/** The date this browser first played the demo: kept outside the save, so no reset or new game clears it (CR-85). */
export const DEMO_SINCE_KEY = 'openfold.demo-since';
/** The most a frame moves the world: a long frame (tab switch, debugger) never fast-forwards it. */
export const LONGEST_FRAME_MS = 250;

export type { Facing, LogEntry, SessionEvents } from './session-surface';

/** One place in the player's stall draft: what it holds, and the price asked for it in gold. */
export interface StallDraft {
  item: string;
  qty: number;
  price: number;
}

/** The places the kit's Shop tab shows. */
export const STALL_SLOTS = 6;

/**
 * The draft stall the kit is arranging, when the session keeps one: the phone's save does, and a
 * server session has no such field yet, so the draft stays in the open panel there. Screens write
 * into the array they are given and call `save()`.
 */
export function stallDraftOf(session: unknown): (StallDraft | null)[] | undefined {
  const draft = (session as { stallDraft?: unknown } | null | undefined)?.stallDraft;
  return Array.isArray(draft) && draft.length === STALL_SLOTS ? (draft as (StallDraft | null)[]) : undefined;
}

interface SaveFile {
  v: typeof SAVE_VERSION;
  kernel: string;
  content: string;
  tick: number;
  /** canonical text of the kernel state (rule R3) */
  state: string;
  pos: [number, number];
  facing: Facing;
  /** NPCs whose first conversation has already begun. Optional in old saves. */
  met?: string[];
  /** Remarks said and topics asked: "<npc>#<index>" and "<npc>?<index>" (GRUNT S-1). Optional in old saves. */
  heard?: string[];
  /** the last actions, attached to bug reports */
  tail: LogEntry[];
  /** places entered, for the map; optional in old saves */
  seen?: string[];
  /** 8x8 ground chunks walked or seen, for the map; optional in old saves */
  seenChunks?: string[];
  /** the slot the player's stall stands in, once placed */
  stall?: string;
  /** the stall the kit is arranging, one entry per place; absent in old saves and while it is empty */
  stallDraft?: (StallDraft | null)[];
  /** the opening log of NEXT 18 d: the key the game began under, and every step played since; absent in older saves */
  opening?: { seed: Seed; log: { a: Action; tick: number }[]; full?: boolean };
}

type Listener = (payload: never) => void;

const TAIL = 40;

export class Session implements GameSession {
  readonly bundle: Bundle;
  state: State;
  tick = 0;
  pos: [number, number];
  facing: Facing = 'down';
  readonly met = new Set<string>();
  readonly heard = new Set<string>();
  /** The slots the player has entered: the map may name what is here and nothing else. */
  readonly seen = new Set<string>();
  /** The 8x8 chunks the player has walked or seen: the map's ground. */
  readonly seenChunks = new Set<string>();
  /** The slot the player's stall stands in, once placed at the empty corner. */
  stall: string | undefined;
  /** The stall the kit is arranging; kept in the save, and nothing is listed anywhere yet. */
  readonly stallDraft: (StallDraft | null)[] = Array.from({ length: STALL_SLOTS }, () => null);
  tail: LogEntry[] = [];
  /**
   * Every step played since the start, in order, until an account exists (NEXT 18 d): the sign-up hands it
   * to the server, which plays it again. The tail above is for bug reports and stays at 40; this one runs to
   * `OPENING_LOG_MAX`, and past that the opening is too long to hand over and the account starts fresh.
   */
  private opening: { seed: Seed; log: { a: Action; tick: number }[]; full: boolean } | undefined;
  /** set when the save was made with other content and had to be adapted */
  adapted = false;
  /** set while the last save could not be written, so a screen that opens after it can still say so */
  unsaved = false;
  /** the player was told so once */
  private toldUnsaved = false;
  private pauses = 0;
  private deferred: GameEvent[] = [];
  /** the state and log from before the action that keeps the player busy now, so work walked away from can be taken back */
  private undo: { state: State; tail: LogEntry[]; opening: number; unit: boolean } | null = null;
  /** the record of a gather under way: counted as a pickup when the work lands, dropped when it is walked away from */
  private pickup: string | null = null;
  private listeners = new Map<keyof SessionEvents, Set<Listener>>();
  private sinceSave = 0;
  /** the player erased this game (Start over) or a newer one took its place (`giveWay`): nothing writes it back, not even the page's own save as it reloads */
  private forgotten = false;
  /** the stored save as this game last read or wrote it: another text there is another tab's */
  private kept = storedText();
  /** the tick up to which burns that ran out were asked about (`tellOuts`) */
  private outSeen = 0;
  /** the valley day the kernel was last asked about (`tellDawn`) */
  private dawnAsked = 0;
  /** the in-game hour of the last frame: when it turns, what depends on the hour redraws */
  private hour = -1;

  private constructor(bundle: Bundle, state: State) {
    this.bundle = bundle;
    this.state = state;
    this.pos = [state.player.at[0], state.player.at[1]];
  }

  /**
   * A new world. The key is 128 random bits; a test may fix a 32-bit seed instead (`?debug&seed=N`, see
   * debugSeed), which widens as an old save's does. The key draws the wake pocket.
   */
  static fresh(bundle: Bundle, fixed?: number): Session {
    if (fixed !== undefined) return new Session(bundle, newState(bundle, fixed));
    const words = crypto.getRandomValues(new Uint32Array(4));
    return new Session(bundle, newState(bundle, [words[0]!, words[1]!, words[2]!, words[3]!]));
  }

  /**
   * Remember the ground under the player and the place they stand in. Called
   * after every step and every wake; the map draws nothing else (G5, G8).
   */
  seeAt(): void {
    const [x, y] = this.pos;
    // a save keeps these squares, so they are counted from the row the ground began at when the first ones were written
    this.seenChunks.add(chunkKey(x, y, firstRow(this.bundle.map)));
    for (const slot of slotsAt(this.bundle.map, x, y)) this.seen.add(slot.id);
  }

  /** Put the stall on the town's free corner. Only from there, and only while it is free (G10). */
  placeStall(): boolean {
    if (!this.started || !canPlaceStall(this.bundle, this.pos)) return false;
    if (this.stall === STALL_SLOT) return true;
    this.stall = STALL_SLOT;
    this.seeAt();
    this.save();
    this.emit('change', undefined);
    return true;
  }

  /** Lift the stall, standing at it; the corner is free again. */
  liftStall(): boolean {
    if (!this.stall || !canPlaceStall(this.bundle, this.pos)) return false;
    this.stall = undefined;
    this.save();
    this.emit('change', undefined);
    return true;
  }

  /** Keep one played step in the opening log; the log begins at the start and stops growing at its cap. */
  private keep(action: Action, tick: number, seed: Seed): void {
    if (action.t === 'start') this.opening = { seed, log: [], full: false };
    const opening = this.opening;
    if (!opening || opening.full) return;
    if (opening.log.length >= OPENING_LOG_MAX) {
      opening.full = true;
      opening.log = [];
      return;
    }
    opening.log.push({ a: structuredClone(action), tick });
  }

  /**
   * What the sign-up hands the server: the seed, every step since the start and the state they ended on.
   * Nothing when the game was not played from its start in this browser, or the log outgrew its cap: the
   * account then starts fresh.
   */
  openingUpload(): OpeningUpload | undefined {
    const opening = this.opening;
    if (!opening || opening.full || opening.log.length === 0 || opening.log[0]!.a.t !== 'start') return undefined;
    return { seed: opening.seed, log: structuredClone(opening.log), state: serialize(this.state) };
  }

  static hasSave(): boolean {
    return readSave() !== undefined;
  }

  /** Who the saved game is, for the sheets she will stand on: read before Continue is pressed. Undefined with no save, or one that cannot be read. */
  static savedFigure(): { race: string; look: number } | undefined {
    try {
      const { race, look } = (JSON.parse(readSave()?.state ?? '{}') as Partial<State>).player ?? {};
      return race ? { race, look: look ?? 0 } : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Drop a save of an older version, once: the new opening does not fit it
   * (DECISIONS.md, 2026-10-10: saves reset once). The demo's date is stamped
   * first, so the reset never takes it away. True when a save was dropped.
   */
  static dropOld(): boolean {
    try {
      const text = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem(LEGACY_SAVE_KEY);
      if (!text) return false;
      let v: unknown;
      try {
        v = (JSON.parse(text) as { v?: unknown } | null)?.v;
      } catch {
        v = undefined;
      }
      // only a save that names an older version: an unreadable one is left as it was
      if (typeof v !== 'number' || v >= SAVE_VERSION) return false;
      stampDemo();
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(LEGACY_SAVE_KEY);
      return true;
    } catch {
      // storage may be blocked; there is no save to drop then
      return false;
    }
  }

  /** The date this browser first played the demo (YYYY-MM-DD), if it did. */
  static demoSince(): string | undefined {
    try {
      return localStorage.getItem(DEMO_SINCE_KEY) ?? undefined;
    } catch {
      return undefined;
    }
  }

  static restore(bundle: Bundle, kitFeet = false): Session | undefined {
    const file = readSave();
    if (!file) return undefined;
    let state: State;
    try {
      state = JSON.parse(file.state) as State;
    } catch {
      return undefined;
    }
    // a save from before the riddle step (P-2, 8.10) has no solved list
    (state.player as { solved?: string[] }).solved ??= [];
    // a save from before kernel 0.3 wears nothing and has tried no craft
    const worn = state.player as Partial<Pick<State['player'], 'worn' | 'looks' | 'tries'>>;
    worn.worn ??= {};
    worn.looks ??= {};
    worn.tries ??= {};
    // a save from before health and hazards (P-5) has no town, outing, chase or fall count
    const danger = state.player as Partial<Pick<State['player'], 'town' | 'outing' | 'chase' | 'falls' | 'movedAt'>>;
    danger.town ??= '';
    danger.outing ??= null;
    danger.chase ??= null;
    danger.falls ??= 0;
    danger.movedAt ??= state.tick;
    // a save from before tending (P-13a) has no fire ledger
    const tending = state.player as Partial<Pick<State['player'], 'fires' | 'own'>>;
    tending.fires ??= {};
    // and one from before kernel 0.12 has no fire of the player's own
    tending.own ??= null;
    // a save from before expeditions (P-14a) has no expedition progress
    const expedition = state.player as Partial<Pick<State['player'], 'expeditions'>>;
    expedition.expeditions ??= {};
    // a save from before kernel 0.9 holds no record of bites
    const bites = state.player as Partial<Pick<State['player'], 'bitten'>>;
    bites.bitten ??= [];
    // a save from before kernel 0.17 has searched nothing (migrateState also fills it)
    (state as Partial<Pick<State, 'searched'>>).searched ??= {};
    // a save from before the races (state format 2, kernel 0.14): carry is read as might, spirit starts at 0,
    // and the starter becomes its race and its wake pocket; the pocket's tools it carried stay in the bag,
    // so the spots that lay them by the wake are spent
    const before = state.format ?? 1;
    state = migrateState(state);
    if (before < 2 && state.player.pocket !== '') {
      for (const id of groundSpots(bundle, state.player.pocket)) state.nodes[id] ??= { readyAt: 0, draws: 1 };
    }
    stampDemo();
    const stoodAt = state.player.at.join();
    // read before the adapt stamps today's: the log below still names the tiles of this frame
    const frame = state.frame;
    // an older kernel asks for it too: from before the world had one sky its day keeps the weather it has (sky.ts), and from before a lying
    // thing was taken at once it would go on waiting over each, since the step reads that rule off the state's kernel
    const adapted = state.content !== bundle.tag || kernelBefore(state.kernel, TAKEN_AT_ONCE_KERNEL);
    if (adapted) {
      // a new version of the world was published: keep what still exists
      const kept = adaptState(bundle, state, Math.max(file.tick, state.tick));
      if (!kept) return undefined;
      state = kept;
    }
    const session = new Session(bundle, state);
    session.adapted = adapted;
    // Any work still busy finishes on the running clock after the player returns.
    session.tick = Math.max(file.tick, state.tick);
    session.facing = file.facing;
    if (Array.isArray(file.met)) {
      for (const npcId of file.met) if (typeof npcId === 'string') session.met.add(npcId);
    }
    if (Array.isArray(file.heard)) {
      for (const key of file.heard) if (typeof key === 'string') session.heard.add(key);
    }
    session.tail = file.tail.slice(-TAIL);
    const kept = file.opening;
    // an opening kept before kernel 0.20 holds a 32-bit seed and was played under the old draw: no replay can
    // land on it now, so it is let go and the sign-up starts the account fresh, as it would have anyway.
    // A release that changed the content is no reason to let it go: the server plays the log under its own content
    // and starts the account fresh, with its reason, when that does not land on the phone's state (DECISIONS 2026-12-20).
    // Where the release moved the whole map, the log's tiles move with the state's; a log no shift carries stays as it was
    if (kept && isSeed(kept.seed) && Array.isArray(kept.log)) {
      session.opening = { seed: kept.seed, log: carryLog(bundle, frame, kept.log) ?? kept.log, full: kept.full === true };
    }
    const walkable = makeWalkable(bundle, kitFeet);
    const [x, y] = file.pos;
    session.pos = walkable(x, y, state.player) && state.player.at.join() === stoodAt ? [x, y] : [state.player.at[0], state.player.at[1]];
    if (!walkable(session.pos[0], session.pos[1], state.player)) session.pos = besideOf(bundle, walkable, state, session.pos) ?? [bundle.map.spawn.x, bundle.map.spawn.y];
    // the map: what an older save remembers of places, plus what it has walked since; the
    // slots it visited are places it has stood in, so they are named too
    for (const id of Array.isArray(file.seen) ? file.seen : []) {
      if (bundle.map.slots.some((slot) => slot.id === id)) session.seen.add(id);
    }
    for (const id of state.player.visited) session.seen.add(id);
    for (const key of Array.isArray(file.seenChunks) ? file.seenChunks : []) {
      // a square above the row the ground began at has a row below 0
      if (/^\d+,-?\d+$/.test(key)) session.seenChunks.add(key);
    }
    session.stall =
      typeof file.stall === 'string' && bundle.map.slots.some((slot) => slot.id === file.stall) && slotContent(bundle, file.stall) === undefined
        ? file.stall
        : undefined;
    if (session.stall) session.seen.add(session.stall);
    readStallDraft(file.stallDraft, bundle, state.player.bag).forEach((draft, i) => (session.stallDraft[i] = draft));
    session.seeAt();
    return session;
  }

  static erase(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(LEGACY_SAVE_KEY);
      localStorage.removeItem(REVIEW_KEY);
    } catch {
      // storage may be blocked; nothing to erase then
    }
  }

  /** Start over: the save goes, and this game writes no other. */
  forget(): void {
    this.forgotten = true;
    Session.erase();
  }

  /** Another tab wrote the save, or erased it, since this game last wrote: true, and this game writes no more, so what that tab did stays. */
  giveWay(): boolean {
    const stored = storedText();
    if (stored === undefined || stored === (this.kept ?? null)) return false;
    this.forgotten = true;
    return true;
  }

  get started(): boolean {
    return this.state.player.race !== '';
  }

  get busy(): boolean {
    return this.tick < this.state.player.busyUntil;
  }

  /** The kernel books what work gives and costs as it begins, and a step away takes it back (`cancelWork`): until the work lands (`STEP_ENDS`), what is the player's is the state before it, so a craft's luck is not read early. Anything else (a fare) counts at once. */
  get shown(): State {
    return this.busy && this.undo?.unit ? this.undo.state : this.state;
  }

  get paused(): boolean {
    return this.pauses > 0;
  }

  /** The local game never waits for anyone: the kernel answers in the same call. */
  get waiting(): boolean {
    return false;
  }

  /** Remember an NPC before dialogue opens. Returns true only the first time. */
  meet(npcId: string): boolean {
    if (this.met.has(npcId)) return false;
    this.met.add(npcId);
    this.save();
    return true;
  }

  /** Remember a remark said or a topic asked, so it steps back next time. */
  hear(key: string): void {
    if (this.heard.has(key)) return;
    this.heard.add(key);
    this.save();
  }

  pause(): void {
    this.pauses++;
  }

  resume(): void {
    this.pauses = Math.max(0, this.pauses - 1);
  }

  on<K extends keyof SessionEvents>(name: K, fn: (payload: SessionEvents[K]) => void): () => void {
    let set = this.listeners.get(name);
    if (!set) {
      set = new Set();
      this.listeners.set(name, set);
    }
    set.add(fn as Listener);
    return () => set.delete(fn as Listener);
  }

  private emit<K extends keyof SessionEvents>(name: K, payload: SessionEvents[K]): void {
    for (const fn of this.listeners.get(name) ?? []) (fn as (p: SessionEvents[K]) => void)(payload);
  }

  /** Called every frame with real elapsed ms. */
  advance(dt: number): void {
    if (!this.started || this.paused || globalThis.document?.hidden) return;
    this.tick += Math.max(0, Math.min(LONGEST_FRAME_MS, Math.round(dt)));
    if (this.deferred.length > 0 && !this.busy) {
      const events = this.deferred;
      this.deferred = [];
      this.landPickup();
      this.emit('events', events);
      this.emit('change', undefined);
    }
    this.tellOuts();
    this.tellDawn();
    // a glint at dusk, a plant that opens: the world redraws once an hour, not only after an action
    const hour = hourOf(this.bundle, this.tick);
    if (hour !== this.hour) {
      if (this.hour >= 0) this.emit('change', undefined);
      this.hour = hour;
    }
    this.sinceSave += dt;
    if (this.sinceSave > 5000) this.save();
  }

  /**
   * A fire can go out while the player stands still, and the kernel tells that (`fire_out`)
   * only with a step: so once a burn's end has passed since the last step, the tile is
   * reported again and the kernel decides what to tell. It tells each end once, in the step
   * that first passes it, and `report` saves that step with it, so a reload never tells it
   * again. Asked once per end: a report the kernel refuses is not repeated every frame (the
   * next step tells it then), and none goes while work is under way, which stays undoable.
   */
  private tellOuts(): void {
    if (this.busy) return;
    const since = Math.max(this.state.tick, this.outSeen);
    this.outSeen = this.tick;
    const ends = [...Object.values(this.state.player.fires ?? {}), ...(this.state.player.own === null ? [] : [this.state.player.own])];
    for (const fire of ends) {
      if (fire.until > since && fire.until <= this.tick) {
        this.report(this.pos, true);
        return;
      }
    }
  }

  /**
   * The valley's day turns at the dawn of its own clock, which runs only while the world is on screen (G28), and the
   * kernel tells it with a step: so once the dawn has passed since the last step, the tile is reported again and the
   * kernel tells the morning. Asked once per valley day: a report the kernel refuses is not repeated every frame (the
   * next step tells it then), and none goes while work is under way.
   */
  private tellDawn(): void {
    if (this.busy) return;
    const day = valleyDay(this.bundle, this.tick);
    if (day <= valleyDay(this.bundle, this.state.tick) || day <= this.dawnAsked) return;
    this.dawnAsked = day;
    this.report(this.pos, true);
  }

  /** A node a reaction raises stands when the kernel's own draw says so: this game holds its seed. */
  appears(id: string): boolean {
    return appears(this.bundle, this.state, id, this.tick);
  }

  /** The day's weather over the player's tile: the world's one sky, or this game's own on the day it was brought to it (issue 581). */
  sky(): WeatherName {
    const [x, y] = this.pos;
    const { seed, sky } = this.state;
    const day = dayOf(this.bundle, this.tick);
    const region = regionAt(this.bundle.map, x, y);
    const was = this.skyRead;
    if (was && was.day === day && was.region === region && was.seed === seed && was.sky === sky) return was.word;
    const word = weatherOn(this.bundle, this.state, x, y, day);
    this.skyRead = { day, region, seed, sky, word };
    return word;
  }

  /** The weather of any game day over a tile: the wet ground reads back over the days it rained (painted-wet.ts). */
  skyOn(day: number, [x, y]: readonly [number, number] = this.pos): WeatherName {
    return weatherOn(this.bundle, this.state, x, y, day);
  }

  /** the last answer of `sky` and what it was worked out from: the word is drawn again only when the day, the region or the key changes */
  private skyRead?: { day: number; region: ReturnType<typeof regionAt>; seed: State['seed']; sky: State['sky']; word: WeatherName };

  /** Ask the kernel without changing anything: would this action be accepted? */
  check(action: Action): string | undefined {
    const r = step(this.bundle, this.state, action, this.tick);
    return r.ok ? undefined : r.error;
  }

  /**
   * Tell the kernel which tile the player stands on (DECISIONS.md, 2026-10-10:
   * health and hazards). Silent: it goes only when the tile changed, or with
   * `again` while a hunt runs so its bites land on a player standing still, or
   * once a burn has run out (`tellOuts`); a refusal is dropped and walking goes
   * on. What it brings (a hurt, a fall, a fire out) is shown like any other event.
   */
  report(at: readonly [number, number], again = false, gait: Gait = 'walk'): void {
    // a step that was under way when a menu opened still lands: the kernel hears of every tile
    if (!this.started) return;
    const p = this.state.player;
    if (!again && p.at[0] === at[0] && p.at[1] === at[1]) return;
    // a walk is the default and stays out of the log, so an old log and a walked one read alike
    const action: Action = gait === 'walk' ? { t: 'move', at: [at[0], at[1]] } : { t: 'move', at: [at[0], at[1]], gait };
    const r = step(this.bundle, this.state, action, this.tick);
    if (!r.ok) return;
    // the world goes on under her work: the state to go back to hears the same report, so a step still takes back the work and nothing else
    const under = this.undo && this.busy ? step(this.bundle, this.undo.state, action, this.tick) : undefined;
    this.undo = this.undo && under?.ok && !under.events.some((e) => e.e === 'fall') ? { ...this.undo, state: under.state } : null;
    this.state = r.state;
    this.keep(action, this.tick, r.state.seed);
    if (r.events.length === 0) return;
    this.wake(r.events);
    this.emit('events', r.events);
    this.emit('change', undefined);
    this.save();
  }

  act(action: Action): ActResult {
    action = recordAction(this.bundle, action);
    const r = step(this.bundle, this.state, action, this.tick);
    if (!r.ok) return r;
    const before = { state: this.state, tail: this.tail.slice(), opening: this.opening?.log.length ?? 0, unit: STEP_ENDS.has(action.t) };
    this.keep(action, this.tick, this.state.seed);
    this.state = r.state;
    this.undo = null;
    this.wake(r.events);
    // each start wakes at its own place
    if (action.t === 'start') {
      this.pos = [r.state.player.at[0], r.state.player.at[1]];
      this.seeAt();
      stampDemo();
    }
    this.tail.push({ a: action, tick: this.tick });
    if (this.tail.length > TAIL) this.tail.splice(0, this.tail.length - TAIL);
    this.sleepThrough(r.events);
    this.tell(action, r.events);
    const busy = r.events.find((e) => e.e === 'busy');
    if (busy && busy.e === 'busy') {
      this.undo = before;
      this.deferred.push(...r.events.filter((e) => e.e !== 'busy'));
      this.emit('busy', { verb: action.t === 'light' ? 'light' : busy.verb, ms: busy.ms, what: builtOf(r.events) });
    } else {
      this.emit('events', r.events);
      this.emit('change', undefined);
    }
    this.save();
    return { ok: true, events: r.events };
  }

  /** A night in a bed (the kernel's `sleep` event): the clock goes on to dawn at once, as the kernel's `busyUntil` says, and the player is not busy any more. */
  private sleepThrough(events: readonly GameEvent[]): void {
    for (const e of events) if (e.e === 'sleep') this.tick = Math.max(this.tick, e.until);
  }

  /** The stage-1 service hears of what the action did (GRUNT 18); it never changes what happens. */
  private tell(action: Action, events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.e === 'visit') {
        const record = slotContent(this.bundle, e.slot);
        if (record) s1.visit(record.id);
      } else if (e.e === 'quest') {
        s1.stop(e.state === 'done' ? `${e.quest}:done` : e.quest);
      }
    }
    if (action.t === 'gather') {
      const node = placedAt(this.bundle, action.node);
      this.pickup = node?.kind === 'resource' ? node.source : null;
      if (!events.some((e) => e.e === 'busy')) this.landPickup();
    }
  }

  private landPickup(): void {
    if (this.pickup) s1.pickup(this.pickup);
    this.pickup = null;
  }

  /** A fall moves the player to the town they were last in: the walk goes on from there. */
  private wake(events: readonly GameEvent[]): void {
    const fall = events.find((e) => e.e === 'fall');
    if (fall?.e !== 'fall') return;
    this.pos = [fall.at[0], fall.at[1]];
    this.seeAt();
    // what the work under way would have announced went with the outing
    this.deferred = [];
    this.pickup = null;
    this.undo = null;
  }

  /**
   * The player walked away from work that was still going: the action that started it never
   * happened (no yield, no xp, no wear on the tool, the node still ready). False when nothing
   * is under way. The state is a plain value that `step` copies, so the old one is whole.
   */
  cancelWork(): boolean {
    if (!this.busy || !this.undo) return false;
    this.state = this.undo.state;
    this.tail = this.undo.tail;
    if (this.opening && !this.opening.full) this.opening.log.splice(this.undo.opening, 1);
    this.deferred = [];
    this.pickup = null;
    this.undo = null;
    this.emit('change', undefined);
    this.save();
    return true;
  }

  save(): void {
    this.sinceSave = 0;
    if (!this.started || this.forgotten) return;
    const file: SaveFile = {
      v: SAVE_VERSION,
      kernel: KERNEL_VERSION,
      content: this.bundle.tag,
      tick: this.tick,
      state: serialize(this.state),
      pos: this.pos,
      facing: this.facing,
      met: [...this.met].sort(),
      heard: [...this.heard].sort(),
      seen: [...this.seen].sort(),
      seenChunks: [...this.seenChunks].sort(),
      stall: this.stall,
      stallDraft: this.stallDraft.some((draft) => draft !== null) ? this.stallDraft : undefined,
      tail: this.tail,
      opening: this.opening,
    };
    try {
      const text = JSON.stringify(file);
      localStorage.setItem(SAVE_KEY, text);
      this.kept = text;
      this.unsaved = false;
      localStorage.removeItem(LEGACY_SAVE_KEY);
    } catch {
      // private mode or full storage: the game still plays, it just will not resume, and the player is told so once
      this.unsaved = true;
      if (this.toldUnsaved) return;
      this.toldUnsaved = true;
      this.emit('unsaved', undefined);
    }
  }
}

/** Stamp the demo's first day, once: never cleared, so a later title for its players can read it. */
function stampDemo(): void {
  try {
    if (localStorage.getItem(DEMO_SINCE_KEY) === null) localStorage.setItem(DEMO_SINCE_KEY, new Date().toISOString().slice(0, 10));
  } catch {
    // private mode or full storage: no stamp, and the game still plays
  }
}

/** The save as it is stored: null when there is none, undefined when storage is blocked. */
function storedText(): string | null | undefined {
  try {
    return (localStorage.getItem(SAVE_KEY) ?? localStorage.getItem(LEGACY_SAVE_KEY)) || null;
  } catch {
    return undefined;
  }
}

/** The open tile a step from `at`, nearest to the viewer first: where a save kept on a prop's or a camp piece's own tile opens in a door that shuts the whole tile. */
function besideOf(bundle: Bundle, walkable: ReturnType<typeof makeWalkable>, state: State, [x, y]: readonly [number, number]): [number, number] | undefined {
  const stepOpen = makeStepRule(bundle);
  const near: [number, number][] = [[x, y + 1], [x - 1, y], [x + 1, y], [x, y - 1]];
  return near.find(([tx, ty]) => walkable(tx, ty, state.player) && stepOpen(x, y, tx, ty));
}

function readSave(): SaveFile | undefined {
  try {
    const text = storedText();
    if (!text) return undefined;
    const file = JSON.parse(text) as SaveFile;
    return file.v === SAVE_VERSION && typeof file.state === 'string' ? file : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A saved stall draft, fitted to this world: a place whose item the bag no longer holds, or whose
 * numbers are outside what the kit's price window takes, stays empty, and a quantity is cut to what
 * the bag carries. A save from before the draft carries none.
 */
function readStallDraft(raw: unknown, bundle: Bundle, bag: Readonly<Record<string, number>>): (StallDraft | null)[] {
  const draft: (StallDraft | null)[] = Array.from({ length: STALL_SLOTS }, () => null);
  if (!Array.isArray(raw)) return draft;
  raw.slice(0, STALL_SLOTS).forEach((entry, i) => {
    if (typeof entry !== 'object' || entry === null) return;
    const { item, qty, price } = entry as Partial<StallDraft>;
    if (typeof item !== 'string' || !(item in bundle.items)) return;
    const can = bag[item] ?? 0;
    if (can < 1) return;
    if (!Number.isInteger(qty) || (qty as number) < 1) return;
    if (!Number.isInteger(price) || (price as number) < 1 || (price as number) > 9999) return;
    draft[i] = { item, qty: Math.min(qty as number, can), price: price as number };
  });
  return draft;
}
