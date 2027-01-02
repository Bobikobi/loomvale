/**
 * From the demo to an account: the opening handover (NEXT 18 d; the owner's Q4, option A).
 *
 * The phone plays the opening under its own key, as the demo always has, and keeps every step it played.
 * At the sign-up it hands over that log, the seed and the state it ended on. The server plays the log
 * again from `newState(bundle, seed)` with the rules it applies to a request of its own (the kernel with
 * the travel check, and the movement-time credit of `/moves`), checks that the opening's game time and
 * its pay stayed under fixed caps, and keeps the result only when it lands on the phone's state token for
 * token. Then the state takes a seed only the server knows (kernel-review R4): from the account's first
 * request on, the luck is the server's.
 *
 * Anything else starts the account fresh (option B, the owner's fallback): a new state under the secret
 * seed, before the start, and nothing of the upload kept. A forged opening can therefore win no more than
 * the caps below, and an honest one that cannot be proven loses the opening, never the account.
 *
 * The account's books stay whole: a kept opening is the account's first `action_log` row, `{ kind:
 * 'opening', seed, log }`, with one `gold_ledger` row per grant it made, so `replayAccount` plays the same
 * opening under the phone's seed, switches to the account's seed, and lands on the stored state.
 *
 * An account named otherwise than the opening's character (its name was taken) keeps the opening under the
 * account's name: the one step that named the character is written into the row with that name, so the row
 * still replays to the stored state and the proof needs no rule of its own for it. Only `takeOpening` does it.
 */
import { ONE_SKY_KERNEL, OPENING_LOG_MAX, adaptState, firstSky, isSeed, jumpRule, kernelBefore, newState, recordAction, salePrice, serialize, step, underSeed, type Action, type Bundle, type OpeningUpload, type Seed, type State, type Tile } from '@game/kernel';

import { createPlayerRecord, isAction, paceOf, spendWalk, type PlayerRecord } from './api';
import { crossesReplayBreak, goldRowsOf, readsAsKernel, replayKernel, type LedgerRow } from './ledger';

/**
 * The most game time an opening may claim, in ms. The ladder's opening runs ten minutes at the screen
 * (GAME_RULES section 2); an hour is room for a slow first evening, and past it the time a log claims
 * would buy regrown nodes the opening never had.
 */
export const OPENING_TIME_MAX_MS = 60 * 60 * 1000;

/**
 * The most an opening may carry into an account, in milli-gold: the purse plus what the bag would sell
 * for. The opening's quests pay 80 gold (the bridge's purse 30, Pell 30, Maru's coin 20); the rest is
 * room for what ten minutes gather and sell. A test holds this above the content's opening pay.
 */
export const OPENING_PAY_MAX_MG = 150_000;

/** The two caps an opening is held to; a test lowers them to reach the refusal without playing an hour. */
export interface OpeningCaps {
  timeMs: number;
  payMg: number;
}

const CAPS: OpeningCaps = { timeMs: OPENING_TIME_MAX_MS, payMg: OPENING_PAY_MAX_MG };

/** A serialized state of the opening is a few kilobytes; this is far past any honest one. */
const STATE_TEXT_MAX = 256 * 1024;

/** The action an account's first log row holds when its opening was kept. */
export interface OpeningRow {
  kind: 'opening';
  /**
   * the phone's key, the one the opening's draws were made under; the account plays on under its own. A row
   * written before kernel 0.20 holds the phone's 32-bit seed here, which the replay widens as a save is.
   */
  seed: Seed | number;
  /** the sky number of the opening's day 0, when the phone began it before the world had one sky (`State.sky`): those days replay under the phone's own weather */
  sky?: number;
  log: { a: Action; tick: number }[];
}

/** The kernel's rule for a name (kernel/src/step.ts, checkName), as the sign-up asks it: the world shows the same name it played with. */
const NAME = /^[A-Za-z0-9 _-]{1,16}$/;

/** Whether the sign-up takes this name: the one rule for the form's name and for the name an opening is kept under. */
export function isSignupName(name: unknown): name is string {
  return typeof name === 'string' && NAME.test(name) && name.trim() !== '';
}

/** What the sign-up writes for the account's game: its first state row, and when the opening was kept, its books. */
export type Handover =
  | { kept: true; record: PlayerRecord; opening: OpeningRow; tick: number; gold: LedgerRow[]; via: OpeningCompare }
  | { kept: false; record: PlayerRecord; problem: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

/** The upload as the phone sent it, when its shape is the kernel's `OpeningUpload`; otherwise what is wrong with it. */
function readUpload(value: unknown): OpeningUpload | string {
  if (value === undefined) return 'no opening was sent';
  if (!isRecord(value) || !hasOnlyKeys(value, ['seed', 'log', 'state'])) return 'the opening holds a seed, a log and a state, nothing else';
  const { seed, log, state } = value;
  // a phone of kernel 0.19 or before sent a 32-bit number: its opening was played under the old draw and cannot land
  if (!isSeed(seed)) return 'the opening has no seed';
  if (typeof state !== 'string' || state.length > STATE_TEXT_MAX) return 'the opening has no state';
  if (!Array.isArray(log) || log.length === 0) return 'the opening has no log';
  if (log.length > OPENING_LOG_MAX) return `the opening log runs past ${OPENING_LOG_MAX} steps`;
  for (const [index, entry] of log.entries()) {
    if (!isRecord(entry) || !hasOnlyKeys(entry, ['a', 'tick']) || !isAction(entry.a) || !Number.isSafeInteger(entry.tick) || (entry.tick as number) < 0) {
      return `step ${index} is not an action with a tick`;
    }
  }
  return { seed, log: log as OpeningUpload['log'], state };
}

/** Gold plus what the bag would sell for: the whole pay an opening carries. */
function worthMg(bundle: Bundle, state: State): number {
  let worth = state.player.gold;
  for (const [item, qty] of Object.entries(state.player.bag)) worth += salePrice(bundle, state, item, qty) ?? 0;
  return worth;
}

/**
 * The sky the opening was played under, read from the phone's copy (`State.sky`). A copy of a kernel from before the world had one sky was played under
 * its own weather to its last step; one that was brought to this version since says from which day the world's began. Undefined: the world's from the
 * start, which is also the reading of a number no such copy can hold. It buys nothing: a phone draws its own key, and no weather holds a thing of its own (G45).
 */
function skyOfCopy(bundle: Bundle, upload: OpeningUpload): number | undefined {
  let copy: unknown;
  try {
    copy = JSON.parse(upload.state);
  } catch {
    return undefined;
  }
  if (!isRecord(copy)) return undefined;
  if (readsAsKernel(copy.kernel) && kernelBefore(copy.kernel, ONE_SKY_KERNEL)) return firstSky(bundle, upload.log.at(-1)?.tick ?? 0);
  // no floor: a phone that stood idle past its last step was brought to the world's sky on a later day than the log reaches
  return Number.isSafeInteger(copy.sky) && (copy.sky as number) < 0 ? (copy.sky as number) : undefined;
}

/** The kernel that charges a jump its own way: before it a hop over water or up a face cost no walk at all. */
const JUMP_PAYS_KERNEL = '0.66.0';

/** The phone's claimed version, if readable. The log and its caps still decide what the account can keep. */
function kernelOfCopy(upload: OpeningUpload): string | undefined {
  try {
    const copy: unknown = JSON.parse(upload.state);
    return isRecord(copy) && readsAsKernel(copy.kernel) ? copy.kernel : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Play an opening log again under the server's rules, from the phone's seed: the first refusal is the
 * answer, and the whole log stands or falls with it.
 */
export function replayOpening(bundle: Bundle, upload: OpeningUpload, timeMaxMs = CAPS.timeMs): { state: State; gold: LedgerRow[]; log: OpeningUpload['log']; sky?: number } | string {
  const sky = skyOfCopy(bundle, upload);
  const claimed = kernelOfCopy(upload);
  // Only a hop that kernel had goes at its old price.
  const oldHop = claimed !== undefined && kernelBefore(claimed, JUMP_PAYS_KERNEL) ? jumpRule(bundle) : undefined;
  let state: State = { ...newState(bundle, upload.seed), kernel: replayKernel(claimed), ...(sky === undefined ? {} : { sky }) };
  const gold: LedgerRow[] = [];
  const log: OpeningUpload['log'] = [];
  let movementAt = 0;
  let creditMs = 0;
  // the unpaired step a diagonal pair may close, so a replay charges what the wire charges (the octile walk, G56)
  let leg: Tile | null = null;
  for (const [index, { a, tick }] of upload.log.entries()) {
    if (index === 0 && a.t !== 'start') return 'the opening does not begin with a start';
    if (index > 0 && a.t === 'start') return `step ${index} starts a second character`;
    if (tick < state.tick) return `step ${index} runs time backwards`;
    if (tick > timeMaxMs) return `step ${index} claims more than ${timeMaxMs} ms of game time`;
    if (a.t !== 'start') {
      // the walk a step claims costs what it costs on the wire: a phone that walked faster than the credit allows did not walk
      const flies = a.t === 'jump' && !oldHop?.(state.player.at, a.at).ok;
      const walk = spendWalk(bundle, state, state.player.at, a.t === 'move' ? a.at : 'at' in a ? a.at : state.player.at, tick, movementAt, creditMs, leg, a.t === 'jump' && !flies ? undefined : paceOf(a), flies);
      if (!walk) return `step ${index} walks further than the time allows`;
      ({ at: movementAt, creditMs, leg } = walk);
    }
    // the server stamps the growth rule itself, as on the wire: a phone cannot leave it out and have a tree back sooner
    const action = recordAction(bundle, a);
    const result = step(bundle, state, action, tick, { validateTravel: true, replay: true });
    if (!result.ok) return `step ${index} does not play: ${result.error}`;
    if (a.t === 'start') {
      // the credit starts with the character, as `createPlayerRecord` starts it for an account
      ({ movementAt, movementCreditMs: creditMs } = createPlayerRecord(bundle, result.state, 0));
    }
    gold.push(...goldRowsOf(bundle, [{ action, tick, events: result.events }]));
    log.push({ a: action, tick });
    state = result.state;
  }
  return { state, gold, log, ...(sky === undefined ? {} : { sky }) };
}

/**
 * Which compare let an opening through: `same` (the replay is the phone's copy, token for token), `break` (the copy names a kernel the replay
 * cannot cross) or `adapt` (the copy is what `adaptState` makes of the replay, or the replay with a wait of an older kernel that is over). The sign-up logs it, so each can be counted.
 */
export type OpeningCompare = 'same' | 'break' | 'adapt';

/**
 * Whether the replay is the state the phone sent, and by which compare. A phone that played on a build from before a kernel a replay cannot cross (`REPLAY_BREAKS`: the
 * halving of the bag's cells, kernel 0.53.0, DECISIONS 2026-12-19) names that kernel in the state it sends, and its copy cannot be compared item for item: it was played under the old
 * cells, where a full bag took less than it takes now, so the same steps leave more in the bag today. For such an upload the log must still
 * replay legally under today's rules, and the state that is kept is the replay's own, never the phone's: the phone's copy decides nothing.
 * A phone of today's kernel, or one whose copy names no kernel that reads as a version, is compared whole, as before: an unreadable version is no claim of age.
 * A phone that reloaded after a release brought its game to the new content (`adaptState`, which ends an outing and a chase: nothing carries over), so its copy is also
 * compared with what the same adapt makes of the replay. Only the copy is compared that way: the state that is kept is the replay's own, never the adapted one, and a
 * hand-edited copy (coins, an item, a position) matches neither compare. A release that changes what a step does (a node removed, a rule) starts the account fresh, with its reason; one in the middle of the log is kept only while the later play re-derives what the adapt reset (measured: a plain walk after it is kept).
 */
function phoneCopyAgrees(bundle: Bundle, replayed: State, sent: string): OpeningCompare | undefined {
  if (serialize(replayed) === sent) return 'same';
  let parsed: unknown;
  try {
    parsed = JSON.parse(sent);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return undefined;
  const kernel = (parsed as { kernel?: unknown }).kernel;
  if (readsAsKernel(kernel) && crossesReplayBreak(kernel, replayed.kernel)) return 'break';
  const waited = withSpentWait(replayed, parsed);
  if (serialize(waited) === sent) return 'adapt';
  const adapted = adaptState(bundle, waited, waited.tick, waited.kernel);
  return adapted !== undefined && serialize(adapted) === sent ? 'adapt' : undefined;
}

/**
 * The replay as the phone's copy tells its last wait. A guest who took a small stone under a kernel that made them wait over it (before `TAKEN_AT_ONCE_KERNEL`) and was
 * then brought to this one still holds the tick that wait ended at, and a replay under today's rule never sets it. A wait that is over holds nobody, so it is read from
 * the copy; one that still runs, on either side, stays what the replay says it is.
 */
function withSpentWait(replayed: State, copy: object): State {
  const player: unknown = (copy as { player?: unknown }).player;
  const until = isRecord(player) ? player.busyUntil : undefined;
  const over = (tick: unknown): tick is number => Number.isSafeInteger(tick) && (tick as number) >= 0 && (tick as number) <= replayed.tick;
  return over(until) && over(replayed.player.busyUntil) ? { ...replayed, player: { ...replayed.player, busyUntil: until } } : replayed;
}

/** One line for the log of a sign-up: which compare kept the opening, or why the account started fresh. No name, no address. */
export function openingReason(handover: Handover): string {
  // a reason may quote what the phone sent (an item, a refusal): the quoted parts are cut out, the rest names no one
  return handover.kept ? `opening kept (compare: ${handover.via})` : `opening not kept: ${handover.problem.replace(/"[^"]*"/g, '"..."')}`;
}

/**
 * A proven opening under the account's name: its state, its log and its gold rows, with the name changed at the one step that set it (the
 * `start`, or the `carve` of a start that left it empty: the kernel lets no log name a character twice). A name decides nothing in the kernel,
 * so every other step, draw and grant is what the phone played, and the row replays to this state. The name played under is kept nowhere.
 */
function underName(played: { state: State; gold: LedgerRow[]; log: OpeningUpload['log'] }, name: string): { state: State; gold: LedgerRow[]; log: OpeningUpload['log'] } {
  const rename = (a: Action): Action => ((a.t === 'start' || a.t === 'carve') && (a.name ?? '').trim() !== '' ? { ...a, name } : a);
  return {
    state: { ...played.state, player: { ...played.state.player, name } },
    // a gold row carries the step that paid it, and the start pays the starting gold
    gold: played.gold.map((row) => ({ ...row, action: rename(row.action as Action) })),
    log: played.log.map((entry) => ({ ...entry, a: rename(entry.a) })),
  };
}

/**
 * The account's first game state, from what the sign-up was handed: the replayed opening under the
 * secret seed when every check holds, else a fresh state under it, with the reason the opening was not
 * kept. Never throws on what a phone sent.
 *
 * `accountName`, when the sign-up has one, is the name the account and its character share (finding 11 of
 * the 27.10 review). An opening that named its character otherwise is kept under the account's name
 * (`underName`), after the phone's own copy was proven under the name it was played with. One that named
 * no one yet is kept as it is, its stone line left for the account's own name.
 */
export function takeOpening(bundle: Bundle, sent: unknown, secretSeed: Seed, now: number, caps: OpeningCaps = CAPS, accountName?: string): Handover {
  const fresh = (problem: string): Handover => ({ kept: false, record: createPlayerRecord(bundle, newState(bundle, secretSeed), now), problem });
  if (accountName !== undefined && (!isSignupName(accountName) || accountName !== accountName.trim())) return fresh('the account\'s name is not one a sign-up takes');
  const upload = readUpload(sent);
  if (typeof upload === 'string') return fresh(upload);
  const played = replayOpening(bundle, upload, caps.timeMs);
  if (typeof played === 'string') return fresh(played);
  const via = phoneCopyAgrees(bundle, played.state, upload.state);
  if (via === undefined) return fresh('the replay does not land on the phone\'s state');
  const worth = worthMg(bundle, played.state);
  if (worth > caps.payMg) return fresh(`the opening carries ${worth} mg, past the cap of ${caps.payMg}`);
  const carved = played.state.player.name;
  const named = accountName !== undefined && carved !== '' && carved !== accountName ? underName(played, accountName) : played;
  // the phone's key is the phone's: from here on every draw is under the server's, which no reply carries
  const state = underSeed(bundle, named.state, secretSeed);
  return {
    kept: true,
    record: createPlayerRecord(bundle, state, now),
    opening: { kind: 'opening', seed: upload.seed, ...(played.sky === undefined ? {} : { sky: played.sky }), log: named.log },
    tick: state.tick,
    gold: named.gold,
    via,
  };
}
