import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ATTRIBUTES, KERNEL_VERSION, STEP_MILLI, WEAR_SLOTS, adaptState, appearSlots, appears, dayOf, gaitStepMs, jumpCharge, isLogLie, recordAction, step, walkCharge, weatherOn, type Action, type Bundle, type Gait, type GameEvent, type State, type Tile } from '@game/kernel';

import { crossesReplayBreak, goldRowsOf, isGait, moveOf, readsAsKernel, type BookedStep, type LedgerRow } from './ledger';
import { publicState, statePatch, type MergePatch, type PublicState } from './patch';
import { cachedCounts, type AccountCounts } from './stats';

/** The sky of a day over a region: clear, rain or fog. */
type WeatherName = ReturnType<typeof weatherOn>;

const BODY_LIMIT = 64 * 1024;
const MOVE_LIMIT = 256;
const TICK_SLACK_MS = 2_000;

export interface PlayerRecord {
  state: State;
  version: number;
  /** Wall-clock time corresponding to state.tick; preserve its offset when state.tick advances. */
  acceptedAt: number;
  /** Game tick at which movement credit was last refilled. */
  movementAt: number;
  /** Unspent movement time, in milliseconds. */
  movementCreditMs: number;
}

export function createPlayerRecord(bundle: Bundle, state: State, acceptedAt: number): PlayerRecord {
  return {
    state: structuredClone(state),
    version: 1,
    acceptedAt,
    movementAt: state.tick,
    movementCreditMs: Math.min(2, bundle.params.move_reach_max) * bundle.params.walk_step_ms,
  };
}

/**
 * What an accepted request adds to the two books (NEXT 18 b): one action_log row, and one gold_ledger row
 * per grant and payment (NEXT 18 f). The store writes them in the transaction of the compare-and-set, so a
 * write that loses the race leaves neither behind.
 *
 * A gold row carries the action that paid it and that action's own tick, not the request's: inside a
 * movement batch the paying step is one report, and a replay books the same row from the same report
 * (`goldRowsOf` is the one rule both sides read).
 *
 * Gold is milli-gold in a JS number here, exact up to 2^53 milli-gold; it is a bigint only in the database.
 */
export interface Books {
  /** the action as the client sent it, or `{ kind: 'moves', moves }` for a movement batch */
  action: unknown;
  tick: number;
  /** one row per grant and payment, each with the action and tick that paid it; a zero is never booked */
  gold: LedgerRow[];
}

export interface PlayerStore {
  load(playerId: string): Promise<PlayerRecord | undefined>;
  compareAndSet(playerId: string, expectedVersion: number, next: PlayerRecord, books: Books): Promise<boolean>;
}

export interface ApiOptions {
  bundle: Bundle;
  store: PlayerStore;
  /** Must be supplied by trusted server-side authentication; identity is never read from request data. */
  resolvePlayerId(request: IncomingMessage): Promise<string | undefined>;
  /**
   * The name an account is known by, when players are accounts (the session mode); absent in the header
   * mode, which has none. A `start` or a `carve` over the wire names it and nothing else: one person, one
   * name, in the world and on the character (finding 11 of the 27.10 review).
   */
  nameOf?(playerId: string): Promise<string | undefined>;
  /**
   * How many accounts are open and how many are new (stats.ts), when players are accounts (the session mode);
   * GET /stats answers it to anyone, read at most once a minute. Absent in the header mode, where /stats is not found.
   */
  accountCounts?(now: number): Promise<AccountCounts>;
  /** Whether the database answers; GET /health reports it and reads no player row. Absent, the process is the only thing checked. */
  health?(): Promise<boolean>;
  /** Sign-in's routes under `/auth/` (NEXT 18 e); absent in the header mode, where those paths are not found. */
  signIn?: { handle(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> };
  now?: () => number;
  bodyLimit?: number;
}

interface ErrorBody {
  error: string;
  /** a 409's machine-readable kind, so the phone reads a code rather than the words */
  reason?: ConflictReason;
}

/**
 * Why a 409 came back: the state a call named is no longer the server's (`stale`), or the step it named was
 * refused for its own reason. The words say it to the player; the code is what the client branches on.
 */
export type ConflictReason = 'stale' | 'clock-ahead' | 'walk-credit' | 'refused' | 'backwards';

interface StateBody {
  state: PublicState;
  version: number;
  /** the appear nodes that stand at this state's tick: drawn from the seed here, never on the phone */
  appears: string[];
  /** the day's sky over the player's tile, drawn from the seed here (issue 581) */
  sky: WeatherName;
}

interface ChangeBody {
  events: GameEvent[];
  patch: MergePatch;
  version: number;
  appears: string[];
  sky: WeatherName;
}

/**
 * The kinds of client-played step a batch may carry. An encounter joins this list later (NEXT 18 a), with no new endpoint.
 * A move names its gait when it is not a walk (DECISIONS 2026-10-29, the gaits): the kernel hears a sneak and a run by it.
 */
const MOVE_REPORT_KEYS = ['kind', 'at', 'tick', 'gait'] as const;

interface MoveReport {
  kind: 'move';
  at: Tile;
  tick: number;
  gait?: Gait;
}

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason?: ConflictReason,
  ) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTile(value: unknown): value is Tile {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isSafeInteger);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function moveReport(value: unknown): MoveReport {
  if (!isRecord(value)) throw new RequestError('Each movement report must be an object.', 400);
  if (!hasOnlyKeys(value, MOVE_REPORT_KEYS)) {
    throw new RequestError('A movement report holds a kind, a tile, a tick and a gait, nothing else.', 400);
  }
  if (value.kind !== 'move') throw new RequestError('Only movement reports are accepted here for now.', 400);
  if (!isTile(value.at) || !validTick(value.tick)) {
    throw new RequestError('Each movement report needs a tile and a valid tick.', 400);
  }
  if (value.gait !== undefined && !isGait(value.gait)) {
    throw new RequestError('A movement report needs a valid gait.', 400);
  }
  return value.gait === undefined ? { kind: 'move', at: value.at, tick: value.tick } : { kind: 'move', at: value.at, tick: value.tick, gait: value.gait };
}

/** Whether a value is an action the wire accepts: the kernel's shape, and no field besides it. */
export function isAction(value: unknown): value is Action {
  if (!isRecord(value) || typeof value.t !== 'string') return false;
  switch (value.t) {
    case 'start':
      // a race (DECISIONS.md, 2026-10-22), or a format 1 starter id: a logged opening from before the races replays as it played
      return hasOnlyKeys(value, ['t', 'race', 'starter', 'name', 'look', 'places'])
        && (value.places === undefined || value.places === true)
        && (typeof value.race === 'string') !== (typeof value.starter === 'string')
        && (value.race === undefined || typeof value.race === 'string')
        && (value.starter === undefined || typeof value.starter === 'string')
        && typeof value.name === 'string'
        && (value.look === undefined || Number.isSafeInteger(value.look));
    case 'carve':
      return hasOnlyKeys(value, ['t', 'name']) && typeof value.name === 'string';
    case 'gather':
      return hasOnlyKeys(value, ['t', 'node', 'grade', 'at', 'grow'])
        && (value.grow === undefined || value.grow === true)
        && typeof value.node === 'string'
        // a work action carries no grade any more (QUARRYING 10); an old log's grade is still read, and set aside by the kernel
        && (value.grade === undefined || (Number.isSafeInteger(value.grade) && (value.grade as number) >= 0 && (value.grade as number) <= 4))
        && isTile(value.at);
    case 'dig':
      return hasOnlyKeys(value, ['t', 'spot', 'grade', 'at'])
        && typeof value.spot === 'string'
        // a work action carries no grade any more (QUARRYING 10); an old log's grade is still read, and set aside by the kernel
        && (value.grade === undefined || (Number.isSafeInteger(value.grade) && (value.grade as number) >= 0 && (value.grade as number) <= 4))
        && isTile(value.at);
    case 'search':
      return hasOnlyKeys(value, ['t', 'spot', 'at']) && typeof value.spot === 'string' && isTile(value.at);
    case 'sleep':
      return hasOnlyKeys(value, ['t', 'place', 'at']) && typeof value.place === 'string' && isTile(value.at);
    case 'take':
      if ('prey' in value) {
        return hasOnlyKeys(value, ['t', 'prey', 'at'])
          && Number.isSafeInteger(value.prey) && (value.prey as number) >= 0 && isTile(value.at);
      }
      return hasOnlyKeys(value, ['t', 'spot', 'row', 'at'])
        && typeof value.spot === 'string'
        && (value.row === undefined || (Number.isSafeInteger(value.row) && (value.row as number) >= 0))
        && isTile(value.at);
    case 'set_snare':
    case 'check_snare':
      return hasOnlyKeys(value, ['t', 'tile', 'at']) && isTile(value.tile) && isTile(value.at);
    case 'craft':
      return hasOnlyKeys(value, ['t', 'recipe', 'at']) && typeof value.recipe === 'string' && isTile(value.at);
    case 'eat':
      return hasOnlyKeys(value, ['t', 'item']) && typeof value.item === 'string';
    case 'treat':
      return hasOnlyKeys(value, ['t', 'npc', 'at']) && typeof value.npc === 'string' && isTile(value.at);
    case 'feed':
      return hasOnlyKeys(value, ['t', 'fire', 'item', 'at'])
        && typeof value.fire === 'string'
        && typeof value.item === 'string'
        && isTile(value.at);
    case 'kindle':
      return hasOnlyKeys(value, ['t', 'fire', 'at']) && isTile(value.fire) && isTile(value.at);
    case 'lay':
      return hasOnlyKeys(value, ['t', 'item', 'tile', 'at', 'lie']) && typeof value.item === 'string'
        && isTile(value.tile) && isTile(value.at) && (value.lie === undefined || isLogLie(value.lie));
    case 'unlay':
    case 'light':
      return hasOnlyKeys(value, ['t', 'at']) && isTile(value.at);
    case 'buy':
    case 'sell':
      return hasOnlyKeys(value, ['t', 'npc', 'item', 'qty', 'at'])
        && typeof value.npc === 'string'
        && typeof value.item === 'string'
        && Number.isSafeInteger(value.qty)
        && isTile(value.at);
    case 'restore':
      return hasOnlyKeys(value, ['t', 'restore', 'at']) && typeof value.restore === 'string' && isTile(value.at);
    case 'build':
      return hasOnlyKeys(value, ['t', 'camp', 'at']) && typeof value.camp === 'string' && isTile(value.at);
    case 'accept':
    case 'turnin':
      return hasOnlyKeys(value, ['t', 'quest', 'at']) && typeof value.quest === 'string' && isTile(value.at);
    case 'visit':
      return hasOnlyKeys(value, ['t', 'slot', 'at']) && typeof value.slot === 'string' && isTile(value.at);
    case 'learn':
      return hasOnlyKeys(value, ['t', 'item']) && typeof value.item === 'string';
    case 'spend':
      return hasOnlyKeys(value, ['t', 'attr']) && ATTRIBUTES.some((attribute) => attribute === value.attr);
    case 'learn_node':
      return hasOnlyKeys(value, ['t', 'node', 'at']) && typeof value.node === 'string' && isTile(value.at);
    case 'equip':
      return hasOnlyKeys(value, ['t', 'node', 'slot', 'at']) && typeof value.node === 'string' && Number.isSafeInteger(value.slot) && isTile(value.at);
    case 'unequip':
      return hasOnlyKeys(value, ['t', 'slot', 'at']) && Number.isSafeInteger(value.slot) && isTile(value.at);
    case 'wear':
      return hasOnlyKeys(value, ['t', 'item', 'slot'])
        && typeof value.item === 'string'
        && (value.slot === undefined || WEAR_SLOTS.some((slot) => slot === value.slot));
    case 'unwear':
      return hasOnlyKeys(value, ['t', 'slot', 'look'])
        && WEAR_SLOTS.some((slot) => slot === value.slot)
        && (value.look === undefined || typeof value.look === 'boolean');
    case 'drop':
      return hasOnlyKeys(value, ['t', 'item', 'qty', 'at']) && typeof value.item === 'string' && Number.isSafeInteger(value.qty) && isTile(value.at);
    case 'pickup':
      return hasOnlyKeys(value, ['t', 'item', 'at', 'qty']) && typeof value.item === 'string' && isTile(value.at) && (value.qty === undefined || Number.isSafeInteger(value.qty));
    case 'takepack':
      return hasOnlyKeys(value, ['t', 'pack', 'at']) && Number.isSafeInteger(value.pack) && isTile(value.at);
    case 'takepackitem':
      return hasOnlyKeys(value, ['t', 'pack', 'index', 'at']) && Number.isSafeInteger(value.pack)
        && typeof value.index === 'number' && Number.isSafeInteger(value.index) && value.index >= 0 && isTile(value.at);
    case 'lift':
      return hasOnlyKeys(value, ['t', 'kind', 'at', 'qty']) && typeof value.kind === 'string' && isTile(value.at) && (value.qty === undefined || Number.isSafeInteger(value.qty));
    case 'setdown':
      return hasOnlyKeys(value, ['t', 'at']) && isTile(value.at);
    case 'push':
      return hasOnlyKeys(value, ['t', 'kind', 'at', 'target']) && typeof value.kind === 'string' && isTile(value.at) && isTile(value.target);
    case 'throw':
      // `prey` and `stands` name the small game the stone is aimed at (#923); whether it is there and in reach is the kernel's to judge
      return hasOnlyKeys(value, ['t', 'kind', 'at', 'aim', 'power', 'prey', 'stands']) && (value.kind === undefined || typeof value.kind === 'string') && isTile(value.at) && isTile(value.aim) && (value.power === undefined || Number.isSafeInteger(value.power))
        && (value.prey === undefined || (Number.isSafeInteger(value.prey) && (value.prey as number) >= 0))
        && (value.stands === undefined || isTile(value.stands));
    case 'arrange':
      // two spots of the bag grid and nothing else; whether they lie on the bag, and what stands there, is the kernel's to judge (DECISIONS 2026-12-20)
      return hasOnlyKeys(value, ['t', 'from', 'to']) && isTile(value.from) && isTile(value.to);
    case 'sort':
      return hasOnlyKeys(value, ['t']);
    case 'quick':
      return hasOnlyKeys(value, ['t', 'place', 'item']) && Number.isSafeInteger(value.place) && (value.item === null || typeof value.item === 'string');
    case 'dress':
      return hasOnlyKeys(value, ['t', 'carcass', 'at']) && Number.isSafeInteger(value.carcass) && isTile(value.at);
    case 'board':
      return hasOnlyKeys(value, ['t', 'passage', 'at']) && typeof value.passage === 'string' && isTile(value.at);
    case 'sail':
      return hasOnlyKeys(value, ['t']);
    case 'answer':
      return hasOnlyKeys(value, ['t', 'choice']) && (value.choice === undefined || Number.isSafeInteger(value.choice));
    case 'jump':
      return hasOnlyKeys(value, ['t', 'at']) && isTile(value.at);
    case 'move':
      // The normal pace may leave its gait out, as old logs do.
      return hasOnlyKeys(value, ['t', 'at', 'gait']) && isTile(value.at) && (value.gait === undefined || isGait(value.gait));
    default:
      return false;
  }
}

function validVersion(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function validTick(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function appearIds(bundle: Bundle, state: State): string[] {
  return [...appearSlots(bundle).keys()]
    .filter((id) => appears(bundle, state, id, state.tick))
    .sort();
}

/** The day's weather over the player's tile at this state's tick. The reply says it for the day a save brought from its own weather too, which no phone can work out. */
function skyOfState(bundle: Bundle, state: State): WeatherName {
  return weatherOn(bundle, state, state.player.at[0], state.player.at[1], dayOf(bundle, state.tick));
}

interface HealthBody {
  ok: boolean;
}

function json(response: ServerResponse, status: number, body: ErrorBody | StateBody | ChangeBody | HealthBody | AccountCounts, cache = 'no-store'): void {
  response.writeHead(status, {
    'cache-control': cache,
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
  });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage, maxBytes: number): Promise<unknown> {
  const contentType = request.headers['content-type']?.toLowerCase() ?? '';
  if (!/^application\/json(?:\s*;|$)/.test(contentType)) {
    throw new RequestError('Send JSON with content-type application/json.', 415);
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const value of request) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    length += chunk.length;
    if (length > maxBytes) throw new RequestError('The request is too large.', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new RequestError('The request is not valid JSON.', 400);
  }
}

function requireObject(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new RequestError('The request body must be an object.', 400);
  return value;
}

function requirePlayer(record: PlayerRecord | undefined): PlayerRecord {
  if (!record) throw new RequestError('No game state exists for this account.', 404);
  return record;
}

function checkClock(tick: number, record: PlayerRecord, now: number): void {
  // a server clock set back leaves the count under zero: what takes no game time is still played, the rest waits for the clock
  const allowed = Math.max(0, now - record.acceptedAt + TICK_SLACK_MS);
  if (tick - record.state.tick > allowed) throw new RequestError('That game time is ahead of the time elapsed.', 409, 'clock-ahead');
}

/**
 * The movement-time credit after a walk to `target` at `tick` (NEXT 18 a): its octile charge spends it, the
 * game time since it was last refilled refills it, and `move_reach_max` caps it. Undefined when the walk
 * costs more than the credit holds. A target the kernel cannot reach is left to the kernel to refuse.
 * The tile is paid at the gait's pace (`gaitStepMs`), as the kernel's own reach reads it: a run pays half a
 * walk's time and a sneak more, so a report cannot claim a sneak's quiet at a walk's speed.
 */
export function spendWalk(
  bundle: Bundle,
  state: State,
  from: Tile,
  target: Tile,
  tick: number,
  movementAt: number,
  movementCreditMs: number,
  leg: Tile | null = null,
  gait: Gait = 'walk',
  jumps = false,
): { at: number; creditMs: number; leg: Tile | null } | undefined {
  // the pace the load allows (the 23.10 decision) at the gait the step names: a heavy player cannot report a light walk
  const stepMs = gaitStepMs(bundle, state, gait);
  const maxReach = bundle.params.move_reach_max;
  const elapsedSinceMove = Math.max(0, tick - state.player.movedAt);
  const reach = Math.min(2 + Math.floor(elapsedSinceMove / stepMs), maxReach);
  // the octile length of the walk (G56): a free walk on a diagonal pays for its distance, not its staircase
  // a jump pays for its own way, over a stream or up a face as well, where there is no walk to charge
  const milli = jumps ? jumpCharge(from, target) : undefined;
  const charge = jumps ? (milli === undefined ? undefined : { milli, leg: null }) : walkCharge(bundle, state, from, target, reach, leg);
  if (charge === undefined) return { at: tick, creditMs: movementCreditMs, leg: null };

  const maxCreditMs = maxReach * stepMs;
  const elapsedSinceCredit = Math.max(0, tick - movementAt);
  const available = Math.min(maxCreditMs, movementCreditMs + elapsedSinceCredit);
  const cost = Math.floor((charge.milli * stepMs) / STEP_MILLI);
  if (cost > available) return undefined;
  return { at: tick, creditMs: available - cost, leg: charge.leg };
}

function nextMovementCredit(...walk: Parameters<typeof spendWalk>): { at: number; creditMs: number; leg: Tile | null } {
  const next = spendWalk(...walk);
  if (!next) throw new RequestError('That is further than a walk goes in that time.', 409, 'walk-credit');
  return next;
}

function actionTile(action: Action, current: Tile): Tile {
  return 'at' in action ? action.at : current;
}

/** The pace an action's own way is paid at: a jump keeps her run through the air, so it is paid as a run; a move names its gait; anything else is a walk. */
export function paceOf(action: Action): Gait | undefined {
  if (action.t === 'jump') return 'run';
  return action.t === 'move' ? action.gait : undefined;
}

function refused(error: string): never {
  throw new RequestError(error, 409, 'refused');
}

/**
 * A character's name is its account's name: a `carve` cuts it, and a `start` either names it or leaves the
 * line to the stone (the kernel lets a start carry none), so a name that is another's is refused here, before
 * any step plays and nothing of the state changes. The names compare as the account holds them, trimmed.
 */
async function requireAccountName(nameOf: NonNullable<ApiOptions['nameOf']>, playerId: string, action: Extract<Action, { t: 'start' | 'carve' }>): Promise<void> {
  const account = await nameOf(playerId);
  if (account === undefined) throw new RequestError('Sign in to continue.', 401);
  const named = (action.t === 'carve' ? action.name : (action.name ?? '')).trim();
  if (action.t === 'start' && named === '') return;
  if (named !== account) refused(`Your name in this world is ${account}.`);
}

/** Whether kernel version `stored` (major.minor.patch) is later than `running`; an unreadable one is not. */
export function newerKernel(stored: string | undefined, running: string): boolean {
  const parts = (version: string | undefined) => (version ?? '').split('.').map(Number);
  const [a, b] = [parts(stored), parts(running)];
  if (a.length !== 3 || !a.every(Number.isSafeInteger) || b.length !== 3 || !b.every(Number.isSafeInteger)) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

/**
 * A state stored under content this server no longer runs, brought to today's content as the phone brings a
 * save (`adaptState`), and written back before anything reads it: `step` refuses a state whose content is not
 * the bundle's, so without this every new version of the world would lock every account out. The write is a
 * version of its own and one `action_log` row, `{ kind: 'adapt', from, to }` (the crossing of a kernel a replay cannot cross, `REPLAY_BREAKS`, or of
 * a frame of the map, `map.frame`, adds `fromKernel`, `toKernel` and the state it made, the point a proof restarts from), so the log has no gap and the replay plays it as it happened
 * (`replayAccount`); it moves no gold. A request that named the version before
 * it is stale and reads the state again, as after any other write.
 */
async function adaptRecord(options: ApiOptions, playerId: string, record: PlayerRecord): Promise<PlayerRecord> {
  // a state a newer kernel wrote is an image rolled back: adapting it would drop what only the newer content
  // holds, and nothing could bring that back, so the row is left for the newer image (deploy/RUNBOOK.md step 2)
  if (newerKernel(record.state.kernel, KERNEL_VERSION)) {
    throw new RequestError('This game was saved by a newer version of the server. Try again soon.', 503);
  }
  const state = adaptState(options.bundle, record.state);
  if (!state) refused('The race of this character is no longer in the game.');
  const next: PlayerRecord = { ...record, state, version: record.version + 1 };
  // the crossing of a kernel a replay cannot cross (`REPLAY_BREAKS`: kernel 0.53.0 halved the bag's cells, DECISIONS 2026-12-19) is the row the proof restarts from: a replay under today's
  // rules cannot walk the rows before it (a bag full in the old cells took less than it takes now, and every step stored a layout laid out in
  // them), so the row carries the state the server holds at that moment, without its secret seed (the seed has a column of its own, and the
  // replay brings it); every other adapt keeps its two-field row. Only the server writes this row: no request can name an `adapt`.
  // The crossing of a map frame is such a row too, its two kernels often the same: the rows before it name the tiles of the map of before.
  const crossed = crossesReplayBreak(record.state.kernel, state.kernel) || (record.state.frame ?? 1) !== (state.frame ?? 1);
  // without the character's name either: the name is carried by the log's own start or carve, which a replay reads and erasure takes it out of
  // (migration 0008), and a copy of it here would be one more place to clean (PRIVACY_FINDINGS F3)
  const { seed: _seed, ...rest } = state;
  const held = { ...rest, player: { ...rest.player, name: '' } };
  const action = crossed
    ? { kind: 'adapt', from: record.state.content, to: state.content, fromKernel: readsAsKernel(record.state.kernel) ? record.state.kernel : 'unknown', toKernel: state.kernel, state: held }
    : { kind: 'adapt', from: record.state.content, to: state.content };
  const books: Books = { action, tick: state.tick, gold: [] };
  if (await options.store.compareAndSet(playerId, record.version, next, books)) return next;
  // another request adapted it first: what it wrote is the state now
  return requirePlayer(await options.store.load(playerId));
}

async function playerIdFor(request: IncomingMessage, resolve: ApiOptions['resolvePlayerId']): Promise<string> {
  const playerId = await resolve(request);
  if (!playerId) throw new RequestError('Sign in to continue.', 401);
  return playerId;
}

async function route(request: IncomingMessage, response: ServerResponse, options: ApiOptions): Promise<void> {
  // a path such as `//` reads as an address with no host and throws: no endpoint has it
  if (!URL.canParse(request.url ?? '/', 'http://localhost')) throw new RequestError('Not found.', 404);
  const url = new URL(request.url ?? '/', 'http://localhost');
  // sign-in reads its own query strings (an OAuth callback, an email link) and answers before the game's rules
  if (options.signIn && (await options.signIn.handle(request, response, url))) return;
  if (url.search || url.hash) throw new RequestError('This endpoint does not accept a query string.', 400);
  if (url.pathname === '/health') {
    // no identity and no player row: the one answer is whether the process and its pool are up, and it says nothing more
    if (request.method !== 'GET') {
      response.setHeader('allow', 'GET');
      throw new RequestError('Method not allowed.', 405);
    }
    const up = await (options.health?.() ?? Promise.resolve(true)).catch(() => false);
    json(response, up ? 200 : 503, { ok: up });
    return;
  }
  if (url.pathname === '/stats' && options.accountCounts) {
    // no identity and no player row: two counts, the same for everyone, so a cache on the way may keep them a minute
    if (request.method !== 'GET') {
      response.setHeader('allow', 'GET');
      throw new RequestError('Method not allowed.', 405);
    }
    const counts = await options.accountCounts((options.now ?? Date.now)()).catch((error: unknown) => {
      console.error('counting the accounts failed', error);
      throw new RequestError('The players count is not available right now.', 503);
    });
    json(response, 200, { accounts: counts.accounts, new_7d: counts.new_7d }, 'public, max-age=60');
    return;
  }
  if (!['/action', '/moves', '/state', '/session'].includes(url.pathname)) {
    throw new RequestError('Not found.', 404);
  }
  const expectedMethod = url.pathname === '/state' ? 'GET' : 'POST';
  if (request.method !== expectedMethod) {
    response.setHeader('allow', expectedMethod);
    throw new RequestError('Method not allowed.', 405);
  }

  const playerId = await playerIdFor(request, options.resolvePlayerId);
  let record = requirePlayer(await options.store.load(playerId));
  // a new content tag, or a kernel across a break a replay cannot cross (`REPLAY_BREAKS`) with the same tag: an ordinary kernel bump with the same content writes nothing
  if (record.state.content !== options.bundle.tag || crossesReplayBreak(record.state.kernel, KERNEL_VERSION)) record = await adaptRecord(options, playerId, record);

  if (url.pathname === '/state' || url.pathname === '/session') {
    if (url.pathname === '/session') {
      const body = requireObject(await readJson(request, options.bodyLimit ?? BODY_LIMIT));
      if (Object.keys(body).length > 0) throw new RequestError('Resume does not accept client state.', 400);
    }
    json(response, 200, { state: publicState(record.state), version: record.version, appears: appearIds(options.bundle, record.state), sky: skyOfState(options.bundle, record.state) });
    return;
  }

  const body = requireObject(await readJson(request, options.bodyLimit ?? BODY_LIMIT));
  if (!hasOnlyKeys(body, url.pathname === '/action' ? ['version', 'action', 'tick'] : ['version', 'moves'])) {
    throw new RequestError('The request contains an unexpected field.', 400);
  }
  if (!validVersion(body.version)) throw new RequestError('A valid state version is required.', 400);
  if (body.version !== record.version) throw new RequestError('The game state changed; resume before sending another action.', 409, 'stale');

  const now = (options.now ?? Date.now)();
  let state = record.state;
  let events: GameEvent[] = [];
  let movementAt = record.movementAt;
  let movementCreditMs = record.movementCreditMs;
  let booked: unknown;
  /** the steps the request played: one action, or one step per report inside a movement batch */
  const played: BookedStep[] = [];

  if (url.pathname === '/action') {
    if (!isAction(body.action) || body.action.t === 'move') throw new RequestError('Send one non-movement action.', 400);
    if (!validTick(body.tick)) throw new RequestError('A valid client tick is required.', 400);
    if (options.nameOf && (body.action.t === 'start' || body.action.t === 'carve')) {
      await requireAccountName(options.nameOf, playerId, body.action);
    }
    checkClock(body.tick, record, now);
    let nextCredit = { at: movementAt, creditMs: movementCreditMs };
    if (body.action.t !== 'start') {
      nextCredit = nextMovementCredit(
        options.bundle,
        state,
        state.player.at,
        actionTile(body.action, state.player.at),
        body.tick,
        movementAt,
        movementCreditMs,
        null,
        paceOf(body.action),
        body.action.t === 'jump',
      );
    }
    const action = recordAction(options.bundle, body.action);
    const result = step(options.bundle, state, action, body.tick, { validateTravel: true });
    if (!result.ok) refused(result.error);
    state = result.state;
    events = result.events;
    movementAt = nextCredit.at;
    movementCreditMs = nextCredit.creditMs;
    played.push({ action, tick: state.tick, events: result.events });
    booked = action;
  } else {
    if (!Array.isArray(body.moves) || body.moves.length === 0 || body.moves.length > MOVE_LIMIT) {
      throw new RequestError(`Send between 1 and ${MOVE_LIMIT} movement reports.`, 400);
    }
    const reports = body.moves.map(moveReport);
    let previousTick = state.tick;
    for (const report of reports) {
      if (report.tick < previousTick) throw new RequestError('Movement report times cannot run backwards.', 409, 'backwards');
      previousTick = report.tick;
    }
    checkClock(previousTick, record, now);
    // the unpaired step a diagonal pair may close; a batch starts with none
    let leg: Tile | null = null;
    for (const report of reports) {
      const nextCredit = nextMovementCredit(
        options.bundle,
        state,
        state.player.at,
        report.at,
        report.tick,
        movementAt,
        movementCreditMs,
        leg,
        report.gait,
      );
      const action = moveOf(report.at, report.gait);
      const result = step(options.bundle, state, action, report.tick, { validateTravel: true });
      if (!result.ok) refused(result.error);
      state = result.state;
      events.push(...result.events);
      movementAt = nextCredit.at;
      movementCreditMs = nextCredit.creditMs;
      leg = nextCredit.leg;
      // the report is the action that paid, at the report's own tick, and the replay reads the same two
      played.push({ action, tick: report.tick, events: result.events });
    }
    booked = { kind: 'moves', moves: reports };
  }

  // a night in a bed is the sleeper's own and passes at once (the kernel's `sleep`): their clock runs on from the dawn they wake at, so the night
  // counts as time elapsed for their clock check and for nobody else's: the anchor moved is this record's only
  const slept = events.find((e) => e.e === 'sleep');
  const night = slept?.e === 'sleep' ? slept.until - state.tick : 0;
  const next: PlayerRecord = {
    state,
    version: record.version + 1,
    acceptedAt: record.acceptedAt + state.tick - record.state.tick - night,
    movementAt,
    movementCreditMs,
  };
  const books: Books = {
    action: booked,
    tick: state.tick,
    gold: goldRowsOf(options.bundle, played),
  };
  if (!(await options.store.compareAndSet(playerId, record.version, next, books))) {
    throw new RequestError('The game state changed; resume before sending another action.', 409, 'stale');
  }
  json(response, 200, { events, patch: statePatch(record.state, state), version: next.version, appears: appearIds(options.bundle, state), sky: skyOfState(options.bundle, state) });
}

export function createGameApi(given: ApiOptions): Server {
  const options = given.accountCounts ? { ...given, accountCounts: cachedCounts(given.accountCounts.bind(given)) } : given;
  return createServer((request, response) => {
    void route(request, response, options).catch((error: unknown) => {
      if (response.headersSent) {
        response.destroy(error instanceof Error ? error : undefined);
        return;
      }
      if (error instanceof RequestError) {
        const body: ErrorBody = error.reason === undefined ? { error: error.message } : { error: error.message, reason: error.reason };
        json(response, error.status, body);
        return;
      }
      json(response, 500, { error: 'The game server could not complete the request.' });
      console.error('Game API request failed:', error);
    });
  });
}

export async function listen(server: Server, port: number, host = '127.0.0.1'): Promise<AddressInfo> {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('The game API did not bind to a TCP port.');
  return address;
}
