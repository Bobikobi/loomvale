/**
 * The same game, played on the server (NEXT 18 c). `RemoteSession` offers the surface `Session` offers,
 * but it holds no save and no seed: the server keeps the state, the seed and the clock, and this class
 * sends what the player did and shows what comes back.
 *
 * What stays on the device: the settings the game keeps outside any save (sound, language, zoom) and the
 * day the demo was first played. What lives on the server: the state, the bag, the last position, and what
 * the player has met and heard. A dropped line pauses rather than guesses (the owner, Q5): every action but
 * a walk waits for the reply, because the seed is the server's and a drawn outcome cannot be predicted.
 */
import {
  type Gait,
  type Action,
  type Bundle,
  type GameEvent,
  type MergePatch,
  type PublicState,
  type Tile,
  WEATHER_ODDS,
  applyStatePatch,
  hourOf,
  recordAction,
  valleyDay,
} from '@game/kernel';
import type { WeatherName } from '@game/schema';

import { SEEN_CONTENT_KEY } from './config';
import { LONGEST_FRAME_MS } from './session';
import { takenInPassing } from './take-flight';
import { type ActResult, type Facing, type GameSession, type LogEntry, type SessionEvents, burnEnded } from './session-surface';
import { builtOf } from './work-sounds';

export type { ActResult } from './session-surface';

/** What the four endpoints answer: the state, or a patch of it with the events of the step. */
export interface StateReply {
  state: PublicState;
  version: number;
  /** the appear nodes standing now, as the server drew them */
  appears: string[];
  /** the day's weather over the player, as the server drew it (issue 581); an old server sends none */
  sky?: string;
}

export interface ChangeReply {
  events: GameEvent[];
  patch: MergePatch;
  version: number;
  /** the appear nodes standing now, as the server drew them */
  appears: string[];
  /** the day's weather over the player, as the server drew it (issue 581); an old server sends none */
  sky?: string;
}

/** The wire the phone talks over. A test passes a fake that answers the same four shapes. */
export interface Wire {
  post(path: '/session', body: unknown): Promise<StateReply>;
  post(path: '/action' | '/moves', body: unknown): Promise<ChangeReply>;
  get(path: '/state'): Promise<StateReply>;
}

/** The server refused, in plain words a player can read. Nothing changed. */
export class WireRefusal extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** the 409's machine-readable kind when the server sends one; an old server sends none */
    readonly reason?: string,
  ) {
    super(message);
  }
}

/** The line is gone: the game pauses until a resume answers. Nothing was sent. */
export class WireGap extends Error {}

function wireObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Transport envelope checks; a truncated/proxy response must never replace known state. */
function completeReply(value: unknown, snapshot: boolean): boolean {
  if (!wireObject(value) || !Number.isSafeInteger(value.version) || (value.version as number) < 1
    || !Array.isArray(value.appears) || !value.appears.every(id => typeof id === 'string')) return false;
  if (snapshot) return wireObject(value.state) && Number.isSafeInteger(value.state.tick) && wireObject(value.state.player);
  return wireObject(value.patch) && Array.isArray(value.events)
    && value.events.every(event => wireObject(event) && typeof event.e === 'string');
}

/** A call's deadline in ticks: one tick that comes late, behind a long frame, still counts as one. */
const DEADLINE_TICKS = 50;
/** The real time a call may take, in deadlines: for a page too slow ever to read, and a hidden tab whose timers are held back. */
const DEADLINE_CEILING = 4;

/**
 * Abort a call that goes unanswered, counting time the page was free to read the answer. A slow device draws long frames
 * back to back and each step of reading a reply waits behind them, so a plain timer threw away a reply the browser already
 * held (DECISIONS 2026-12-08). Returns the timer to clear.
 */
function abortUnanswered(controller: AbortController, timeoutMs: number): ReturnType<typeof setInterval> {
  const began = Date.now();
  let ticks = 0;
  return setInterval(() => {
    if (++ticks >= DEADLINE_TICKS || Date.now() - began >= timeoutMs * DEADLINE_CEILING) controller.abort();
  }, timeoutMs / DEADLINE_TICKS);
}

/**
 * The wire over `fetch`, with the session cookie a signed-in player carries. Same-origin by default, so
 * the cookie is `httpOnly`, `secure` and `same-site` without the script ever touching it (NEXT 18 e).
 */
export function fetchWire(base = '', send: typeof fetch = fetch, timeoutMs = 15_000): Wire {
  const call = async (path: string, method: 'GET' | 'POST', body?: unknown): Promise<StateReply | ChangeReply> => {
    const controller = new AbortController();
    const timeout = abortUnanswered(controller, timeoutMs);
    try {
      let response: Response;
      try {
        response = await send(`${base}${path}`, {
          method,
          signal: controller.signal,
          credentials: 'same-origin',
          headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch {
        throw new WireGap('Waiting for the connection');
      }
      if (response.status === 401) throw new WireRefusal('Sign in to continue.', 401);
      // A gateway may fail after the server committed. Pause and read state; never retry the action here.
      if (response.status === 408 || response.status === 429 || response.status >= 500) {
        await response.body?.cancel().catch(() => undefined);
        throw new WireGap('Waiting for the connection');
      }
      let answer: unknown;
      try { answer = await response.json(); }
      catch { throw new WireGap('Waiting for the connection'); }
      if (!response.ok) {
        const error = wireObject(answer) && typeof answer.error === 'string' ? answer.error : 'The game server could not complete the request.';
        const reason = wireObject(answer) && typeof answer.reason === 'string' ? answer.reason : undefined;
        throw new WireRefusal(error, response.status, reason);
      }
      if (!completeReply(answer, path === '/session' || path === '/state')) throw new WireGap('Waiting for the connection');
      return answer as StateReply | ChangeReply;
    } finally { clearInterval(timeout); }
  };
  function post(path: '/session', body: unknown): Promise<StateReply>;
  function post(path: '/action' | '/moves', body: unknown): Promise<ChangeReply>;
  function post(path: '/action' | '/moves' | '/session', body: unknown): Promise<StateReply | ChangeReply> {
    return call(path, 'POST', body);
  }
  return { post, get: (path) => call(path, 'GET') as Promise<StateReply> };
}

/**
 * The 409 a phone must answer by reading the state again: the version it named is no longer the server's.
 * The server sends `reason: 'stale'`; a server older than that code sends only the words, read as the fallback.
 */
const STALE_REASON = 'stale';
const STALE = 'The game state changed; resume before sending another action.';

function isStale(refusal: WireRefusal): boolean {
  if (refusal.status !== 409) return false;
  return refusal.reason === undefined ? refusal.message === STALE : refusal.reason === STALE_REASON;
}

/** Where the content last shown is kept: the browser's storage, or nothing where it is blocked or absent. */
export type SeenStore = Pick<Storage, 'getItem' | 'setItem'> | null;

function browserStorage(): SeenStore {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * The tick a state read from the server stands at. A night in a bed is no work under way: the server counts it as elapsed at once while its state stands at the evening
 * until the next report, so a sleeper who comes back (a page opened again, a reply that was lost) wakes at the night's dawn.
 */
const standsAt = (state: PublicState): number => Math.max(state.tick, state.player.asleepUntil ?? 0);

const TAIL = 40;
const RECHECK_ACTION = 'The game state changed; try the action again.';
/** How many movement reports one batch carries at most: the server's own cap (NEXT 18 a). */
const MOVE_BATCH = 256;

export class RemoteSession implements GameSession {
  readonly bundle: Bundle;
  state: PublicState;
  tick = 0;
  pos: [number, number];
  facing: Facing = 'down';
  /** what the server has told this session; a resume brings it back */
  readonly met = new Set<string>();
  readonly heard = new Set<string>();
  tail: LogEntry[] = [];
  /** the appear nodes the server says stand now: drawn on the phone, never drawn from a seed here */
  private appearing = new Set<string>();
  private weather: WeatherName | undefined;
  /**
   * The server keeps the state and fits it to new content itself (`adaptState`); this says that it did since
   * this browser last showed the world, so the game can say the valley was updated, as it does for a save.
   */
  readonly adapted: boolean;
  /** the state version the next write names: two requests cannot both win on the server */
  version: number;
  /** actions that wait for their reply; more than one when a second act queues behind the first */
  private acting = 0;
  private open = true;
  /** the end of the last call queued for the wire: the next call starts only after this one landed */
  private queue: Promise<unknown> = Promise.resolve();
  private resuming: Promise<void> | undefined;
  /** the tick up to which burns that ran out were asked about (`tellOuts`) */
  private outSeen = 0;
  /** the valley day the server was last asked about (`tellDawn`) */
  private dawnAsked = 0;
  private pauses = 0;
  private deferred: GameEvent[] = [];
  private moves: { kind: 'move'; at: Tile; tick: number; gait?: Gait }[] = [];
  /**
   * The steps made since a thing was taken in passing, until the server has answered it: they come after it, as they did here. None while no such act
   * is under way. The act goes out with the tick and the tile of its own press, and the server hears it before the steps that followed.
   */
  private after: { kind: 'move'; at: Tile; tick: number; gait?: Gait }[] | undefined;
  /** A removed batch is still owed until its reply arrives. */
  private sendingMoves = false;
  /** Inputs queued before a server correction must not act at the corrected location. */
  private positionRevision = 0;
  private listeners = new Map<keyof SessionEvents, Set<(payload: never) => void>>();
  private wire: Wire;
  /** the in-game hour of the last frame: when it turns, what depends on the hour redraws */
  private hour = -1;
  private seen: SeenStore;
  /** the content tag last written to `seen`: a frame writes only when it changes */
  private noted: string | null;

  private constructor(bundle: Bundle, wire: Wire, state: PublicState, version: number, seen: SeenStore) {
    this.bundle = bundle;
    this.wire = wire;
    this.seen = seen;
    this.noted = read(seen);
    // a browser that never showed this server's world has nothing to compare: a first visit is not an update
    this.adapted = this.noted !== null && this.noted !== state.content;
    this.state = state;
    this.version = version;
    // the clock starts where the server's state stands: a returning player who sent less would be refused as
    // time running backwards. Work under way finishes when the clock runs again: the server lets game
    // time run only as fast as the wall clock since it last accepted a step (`server/src/api.ts`, checkClock),
    // so a player back before the work is done would be refused as ahead of time. The work ends on the phone.
    this.tick = standsAt(state);
    this.pos = [state.player.at[0], state.player.at[1]];
  }

  /**
   * Resume: `POST /session` with nothing in it answers the state the server keeps. The phone sends no state
   * of its own, and the game never runs a tick the player did not ask for.
   */
  static async join(bundle: Bundle, wire: Wire, seen: SeenStore = browserStorage()): Promise<RemoteSession> {
    const reply = await wire.post('/session', {}) as StateReply;
    return new RemoteSession(bundle, wire, reply.state, reply.version, seen);
  }

  /** true while an action waits for its reply: input is held, so nothing is sent twice */
  get waiting(): boolean {
    return this.acting > 0;
  }

  get taking(): boolean {
    return this.after !== undefined && this.acting === 1;
  }

  get started(): boolean {
    return this.state.player.race !== '';
  }

  get busy(): boolean {
    return this.tick < this.state.player.busyUntil;
  }

  get paused(): boolean {
    return this.pauses > 0 || !this.open;
  }

  /** A node a reaction raises: the server drew it, and this phone only reads that it stands. */
  appears(id: string): boolean {
    return this.appearing.has(id);
  }

  /** The day's weather the server drew over the player at its last answer; none from a server that does not send it. */
  sky(): WeatherName | undefined {
    return this.weather;
  }

  /** False once the line dropped: the game waits for `resume()` rather than play on. */
  get connected(): boolean {
    return this.open;
  }

  meet(npcId: string): boolean {
    if (this.met.has(npcId)) return false;
    this.met.add(npcId);
    return true;
  }

  hear(key: string): void {
    this.heard.add(key);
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
    const listener = fn as (payload: never) => void;
    set.add(listener);
    return () => set.delete(listener);
  }

  private emit<K extends keyof SessionEvents>(name: K, payload: SessionEvents[K]): void {
    for (const fn of this.listeners.get(name) ?? []) (fn as (p: SessionEvents[K]) => void)(payload);
  }

  /** Called every frame with real elapsed ms, as the local session is. */
  advance(dt: number): void {
    if (!this.started || this.paused || globalThis.document?.hidden || globalThis.navigator?.onLine === false) return;
    // the world is on screen: this browser has now shown this content (the title's probe joins without showing it)
    if (this.noted !== this.state.content) this.note();
    this.tick += Math.max(0, Math.min(LONGEST_FRAME_MS, Math.round(dt)));
    this.tellOuts();
    this.tellDawn();
    if (this.deferred.length > 0 && !this.busy) {
      const events = this.deferred;
      this.deferred = [];
      this.emit('events', events);
      this.emit('change', undefined);
    }
    const hour = hourOf(this.bundle, this.tick);
    if (hour !== this.hour) {
      if (this.hour >= 0) this.emit('change', undefined);
      this.hour = hour;
    }
  }

  /**
   * A fire can go out while the player stands still, and the kernel tells that only with a step: once a burn's
   * end has passed since the last step, the tile is reported again and goes out at once, and the server's
   * answer carries the `fire_out` event to the screens like any other. Asked once per end (a refused report is
   * not repeated every frame), and not while work is under way, as `Session` does.
   */
  private tellOuts(): void {
    if (!this.open || this.busy) return;
    const since = Math.max(this.state.tick, this.outSeen);
    this.outSeen = this.tick;
    if (!burnEnded(this.state, since, this.tick)) return;
    this.report(this.pos, true);
    void this.flushMoves().catch(() => undefined);
  }

  /** The valley's day turns at its own dawn and the kernel tells it with a step: once a dawn has passed since the last step, the tile is reported again (as `Session.tellDawn` does), once per valley day. */
  private tellDawn(): void {
    if (!this.open || this.busy) return;
    const day = valleyDay(this.bundle, this.tick);
    if (day <= valleyDay(this.bundle, this.state.tick) || day <= this.dawnAsked) return;
    this.dawnAsked = day;
    this.report(this.pos, true);
    void this.flushMoves().catch(() => undefined);
  }

  /**
   * Nothing can be checked without the server: whether an action is allowed is its word, not the phone's.
   * A caller that shows "you cannot do that" before sending waits for `act`'s refusal instead.
   */
  check(): undefined {
    return undefined;
  }

  /** Report the tile the player stands on. Reports batch, and go out with the next action or on their own. */
  // The normal pace leaves the gait out. Other gaits name it so the server hears the step as taken.
  report(at: readonly [number, number], again = false, gait: Gait = 'walk', immediate = false): void {
    if (!this.started || !this.open) return;
    const p = this.state.player;
    if (!again && !this.sendingMoves && this.moves.length === 0 && !this.after?.length && p.at[0] === at[0] && p.at[1] === at[1]) return;
    const tile: Tile = [at[0], at[1]];
    (this.after ?? this.moves).push(gait === 'walk' ? { kind: 'move', at: tile, tick: this.tick } : { kind: 'move', at: tile, tick: this.tick, gait });
    if (immediate || this.moves.length >= MOVE_BATCH) void this.flushMoves().catch(() => undefined);
  }

  /**
   * Every call to the wire goes through here, one after the other: a call starts only after the previous one
   * landed, so it names the version that call brought. Two callers that raced would send the same version and
   * the loser would be refused and lose its moves.
   */
  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Send what is owed: the batched walk first, so an action names the tile the server already knows. */
  flushMoves(): Promise<void> {
    return this.enqueue(() => this.sendMoves());
  }

  private async sendMoves(): Promise<void> {
    if (!this.open) return;
    while (this.moves.length > 0) {
      const batch = this.moves.splice(0, MOVE_BATCH);
      let reply: ChangeReply | undefined;
      this.sendingMoves = true;
      try {
        reply = await this.call('/moves', { version: this.version, moves: batch });
      } catch (error) {
        // a refused walk is not retried: the phone is out of step, so it takes the server's tile back
        if (error instanceof WireRefusal) {
          this.moves = [];
          await this.resync().catch(() => undefined);
          return;
        }
        throw error;
      } finally {
        this.sendingMoves = false;
      }
      if (!reply) {
        this.moves.unshift(...batch);
        return;
      }
      this.land(reply);
      if (reply.events.length > 0) {
        this.wake(reply.events);
        this.emit('events', reply.events);
        this.emit('change', undefined);
      }
    }
  }

  /**
   * One action, and the server's answer. The phone shows what came back: a busy step holds the rest of the
   * events until the player is free, as the local session does, so an animation and its yield stay in step.
   */
  async act(action: Action): Promise<ActResult> {
    const positionRevision = this.positionRevision;
    const passing = this.acting === 0 && takenInPassing(this.bundle, action);
    // her tile may change before the act is sent, and it is taken from the tile of the press
    const asked: Action = passing && 'at' in action ? { ...action, at: [action.at[0], action.at[1]] } : action;
    const tick = passing ? this.tick : undefined;
    if (passing) this.after = [];
    this.acting += 1;
    try {
      return await this.enqueue(async () => {
        try {
          return await this.sendAction(asked, positionRevision, tick);
        } finally {
          if (passing) this.letStepsGo();
        }
      });
    } finally {
      this.acting -= 1;
    }
  }

  /** The act in passing is answered: the steps made meanwhile are owed like any other. */
  private letStepsGo(): void {
    const { after } = this;
    this.after = undefined;
    if (after) this.moves.push(...after);
  }

  private async sendAction(action: Action, positionRevision: number, pressed?: number): Promise<ActResult> {
    if (positionRevision !== this.positionRevision) return { ok: false, error: RECHECK_ACTION };
    await this.sendMoves();
    if (!this.open) return { ok: false, error: 'Waiting for the connection' };
    if (positionRevision !== this.positionRevision) return { ok: false, error: RECHECK_ACTION };
    const tick = pressed ?? this.tick;
    let reply: ChangeReply | undefined;
    try {
      reply = await this.call('/action', { version: this.version, tick, action });
    } catch (error) {
      if (error instanceof WireRefusal) {
        // a stale version is read again at once, or every action queued behind this one would name it too
        if (isStale(error)) await this.resync().catch(() => undefined);
        return { ok: false, error: error.message };
      }
      throw error;
    }
    if (!reply) return { ok: false, error: 'Waiting for the connection' };
    this.land(reply);
    this.tail.push({ a: recordAction(this.bundle, action), tick });
    if (this.tail.length > TAIL) this.tail.splice(0, this.tail.length - TAIL);
    // a night in a bed: the server moved this player's anchor by the night, so the clock goes on to dawn at once
    for (const e of reply.events) if (e.e === 'sleep') this.tick = Math.max(this.tick, e.until);
    if (action.t === 'start') this.pos = [this.state.player.at[0], this.state.player.at[1]];
    this.wake(reply.events);
    const busy = reply.events.find((e) => e.e === 'busy');
    if (busy?.e === 'busy') {
      this.deferred.push(...reply.events.filter((e) => e.e !== 'busy'));
      this.emit('busy', { verb: action.t === 'light' ? 'light' : busy.verb, ms: busy.ms, what: builtOf(reply.events) });
    } else {
      this.emit('events', reply.events);
      this.emit('change', undefined);
    }
    return { ok: true, events: reply.events };
  }

  /**
   * The server already made the step, so work cannot be taken back here: a player who walks away from a
   * busy action keeps it. False, as when nothing is under way in the local session.
   */
  cancelWork(): boolean {
    return false;
  }

  /**
   * The device keeps settings only: there is no save file to write. What is owed is the walk, and that goes
   * to the server at once rather than at the next tick.
   */
  save(): void {
    void this.flushMoves().catch(() => undefined);
  }

  /**
   * After a dropped line: ask for the state again and go on from it, with no tick replayed. If that fails the
   * session stays closed and says so (`change`), and the error reaches the caller: it never pretends to have resumed.
   */
  resumeFromServer(): Promise<void> {
    this.resuming ??= this.enqueue(() => this.resync()).finally(() => { this.resuming = undefined; });
    return this.resuming;
  }

  private async resync(): Promise<void> {
    const before = this.state.content;
    let reply: StateReply;
    try {
      reply = await this.wire.get('/state');
    } catch (error) {
      this.drop();
      throw error;
    }
    this.land(reply);
    // the walk that was owed is dropped, so the player stands where the server last heard them
    this.pos = [this.state.player.at[0], this.state.player.at[1]];
    this.moves = [];
    if (this.after) this.after = [];
    this.deferred = [];
    this.positionRevision++;
    // a burn that ran out since the server's last step is asked about again, once: a report lost to a refusal
    // or a dropped line would otherwise never tell it to a player who stands still
    this.outSeen = 0;
    this.open = true;
    // a state read again under other content: the server was updated while the game was open
    if (this.state.content !== before) this.emit('updated', undefined);
    this.emit('change', undefined);
  }

  private note(): void {
    this.noted = this.state.content;
    try {
      this.seen?.setItem(SEEN_CONTENT_KEY, this.noted);
    } catch {
      // storage may be full or blocked: the next visit then says nothing, which is never wrong
    }
  }

  /** The line dropped: the game pauses at once and takes no input until a resume answers. */
  private drop(): void {
    this.open = false;
    this.emit('change', undefined);
  }

  private async call(path: '/action' | '/moves', body: unknown): Promise<ChangeReply | undefined> {
    try {
      return await this.wire.post(path, body);
    } catch (error) {
      if (error instanceof WireRefusal) {
        if (error.status === 401) this.drop();
        throw error;
      }
      if (error instanceof WireGap) {
        this.drop();
        return undefined;
      }
      throw error;
    }
  }

  private land(reply: StateReply | ChangeReply): void {
    this.state = 'patch' in reply ? applyStatePatch(this.state, reply.patch) : reply.state;
    this.tick = Math.max(this.tick, standsAt(this.state));
    this.appearing = new Set(reply.appears);
    // a word this phone does not know is no weather: the sky stays as the day's clouds draw it
    this.weather = WEATHER_ODDS.find(([w]) => w === reply.sky)?.[0];
    this.version = reply.version;
  }

  /** A fall moves the player to the town they were last in: the walk goes on from there. */
  private wake(events: readonly GameEvent[]): void {
    const fall = events.find((e) => e.e === 'fall');
    if (fall?.e !== 'fall') return;
    this.positionRevision++;
    this.pos = [fall.at[0], fall.at[1]];
    this.deferred = [];
  }
}

function read(seen: SeenStore): string | null {
  try {
    return seen?.getItem(SEEN_CONTENT_KEY) ?? null;
  } catch {
    return null;
  }
}
