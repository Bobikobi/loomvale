/**
 * The gold books and the replay (NEXT 18 f, rule R6: one ledger, rule R4: the draws are the seed's).
 *
 * Two jobs, one file, because they must agree: what the server books when it accepts a request
 * (`bookedGoldMg`, the only definition the API uses to write `gold_ledger`), and what the books must
 * hold when an account's whole `action_log` is played again from its start state (`checkAccount`).
 *
 * The replay is the account's proof. It starts from `newState(bundle, seed)`, the one state a player
 * begins with, plays every logged action at its logged tick with the same rules the server applies,
 * and must land on the stored state token for token (`serialize`). The draws need no separate check:
 * a draw is `draw(seed, entity, counter)` and the state carries every counter, so a replay under the
 * account's own secret seed draws the same luck and a replay under another seed cannot.
 *
 * Anything the replay cannot reproduce is reported, never repaired: a log the server wrote is the
 * account, and a book that disagrees with it is a finding, not a rounding.
 *
 * An account whose opening was handed over from the phone (NEXT 18 d) starts its log with that opening:
 * one row `{ kind: 'opening', seed, log }`. The replay plays it from `newState(bundle, seed)` under the
 * phone's seed, then gives the state the account's own seed, as the sign-up did, and goes on from there.
 * The row's log names the character as the account does: where the phone had another name, the sign-up wrote the
 * account's into the step that set it (`takeOpening`), before the row was stored. Erasing the account takes the name
 * out of both books (migration 0008): such a log still replays, to a character with no name (`playLogged`).
 *
 * A state the server brought to new content (`adaptRecord` in api.ts) is one row `{ kind: 'adapt', from, to }`:
 * the replay adapts the state at that row as the server did. The replay runs under one bundle, today's, so an
 * account that crossed a change of content proves its log only when the steps before the change still play
 * the same under today's content.
 *
 * The crossing of kernel 0.53.0 (the bag's cells were halved, DECISIONS 2026-12-19) is such a row with `fromKernel`,
 * `toKernel` and the whole state the server held when it wrote the row (minus the secret seed, which has its own
 * column, and the character's name, which the log's own start or carve carries until the account is erased). A replay under today's rules cannot walk the rows before it: a bag full in the old cells took less
 * than the new cells take, so a step cut short then plays longer now, and every step stored a layout laid out in
 * the old cells. So the proof restarts from that row: the rows before it stay in the log, are not played again,
 * and `proveAccount` names the row it proved from, so that an unproven part reads as unproven and never as clean.
 * Only the server writes the row (no request can name an `adapt`), from the state it already holds. Everything
 * after the row is played and compared as before, token for token.
 *
 * A change of the map's frame (`map.frame`: the ground moved or was redrawn, DECISIONS 2026-12-26) is written the same way, with the kernel it
 * happened under in both fields: the rows before it name tiles of the map of before, which today's map cannot play.
 */
import { BURNT_PLACES_KERNEL, DEN_HUNT_KERNEL, FIND_DOWN_KERNEL, FLAME_TOUCH_KERNEL, GAITS, KERNEL_VERSION, NO_BASKET_KERNEL, ONE_SKY_KERNEL, SMALL_CELLS_KERNEL, TAKEN_AT_ONCE_KERNEL, TOOL_SPEED_KERNEL, TOWN_TORCH_KERNEL, WORKED_WAY_KERNEL, adaptState, isSeed, kernelBefore, newState, serialize, step, underSeed, type Action, type Bundle, type Gait, type GameEvent, type Seed, type State, type Tile } from '@game/kernel';
import { isBurntPlaces, isSavedLogLies } from './patch';

/**
 * The step a movement report stands for: its tile, and its gait when the report named one. The server
 * steps it, books it and a replay plays it as this one object, so the gold rows a move pays read alike in
 * both books, and a sneak stays a sneak on the server (a report without a gait is a walk, as an old log is).
 */
export function moveOf(at: Tile, gait?: Gait): Extract<Action, { t: 'move' }> {
  return gait === undefined ? { t: 'move', at } : { t: 'move', at, gait };
}

/** Whether a value names one of the kernel's gaits. */
export function isGait(value: unknown): value is Gait {
  return (GAITS as readonly unknown[]).includes(value);
}

/** One row of `action_log`: the action as the client sent it (a `moves` batch included) and its tick. */
export interface LoggedAction {
  /** the state version the action produced, so a log row and a state row line up */
  seq: number;
  action: unknown;
  tick: number;
}

/** One row of `gold_ledger`: milli-gold, and the action and tick it was booked with. */
export interface LedgerRow {
  deltaMg: number;
  /** 'bound' for the starting gold's own book (a bound balance beside the purse); absent for the purse */
  fund?: 'bound';
  action: unknown;
  tick: number;
}

/** The books of one account, as the database holds them. */
export interface AccountBooks {
  /** the state's secret key: the server's alone, and the key the replay's luck is drawn from */
  seed: Seed;
  log: readonly LoggedAction[];
  state: State;
  ledger: readonly LedgerRow[];
}

export interface Replay {
  state: State;
  /** one row per grant and payment the log makes, in the order they were made */
  ledger: LedgerRow[];
  /** set when the proof restarted at an adapt row that holds a state: the rows before it were not played */
  provedFrom?: ProvedFrom;
}

/** The row a proof restarted from, and what lies before it. */
export interface ProvedFrom {
  seq: number;
  tick: number;
  /** the rows of the log before it: kept, and not played again */
  skipped: number;
  /** the state the row holds: the gold and the bound gold the rows before it paid must still sum to its */
  state: State;
}

export type ReplayResult = { ok: true; replay: Replay } | { ok: false; problem: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether a logged action opens a character: the one action the kernel pays for without an event. */
function isStart(action: unknown): action is Action & { t: 'start' } {
  return isRecord(action) && action.t === 'start';
}

/** One step of a request, as the books see it: the action that played, its tick, and what it reported. */
export interface BookedStep {
  /** the action as it was played: a whole request, or one report inside a movement batch */
  action: unknown;
  tick: number;
  events: readonly GameEvent[];
}

/**
 * The milli-gold of each grant and payment one step makes, in order; a zero is never booked (the table
 * refuses it, and a zero moved nothing).
 *
 * A step reports its gold as `gold` events, and the server books one row per event, so a sale pays one
 * row and a purchase one row even when they stand in the same request. The opening is the one grant the
 * kernel makes without an event: `start` sets the purse from `params.starting_gold_mg` and adds it to
 * the state's own ledger, so the server books it here from the same number, or the purse would stand in
 * the state with nothing behind it in the book.
 */
export function bookedGoldMg(bundle: Bundle, action: unknown, events: readonly GameEvent[]): BookedMg[] {
  const rows: BookedMg[] = events.flatMap((event): BookedMg[] => {
    if (event.e === 'gold' && event.delta !== 0) return [{ deltaMg: event.delta }];
    if (event.e === 'bound' && event.delta !== 0) return [{ deltaMg: event.delta, fund: 'bound' }];
    return [];
  });
  if (isStart(action) && bundle.params.starting_gold_mg !== 0) rows.unshift({ deltaMg: bundle.params.starting_gold_mg, fund: 'bound' });
  return rows;
}

/** One booked movement before it is tied to an action: its milli-gold and the fund it moves. */
export interface BookedMg {
  deltaMg: number;
  fund?: 'bound';
}

/**
 * The gold rows a request's steps make: one row per grant or payment, carrying the action that paid it
 * and that action's own tick. The server books its request through here and a replay books its steps
 * through here, so the two can never key the same grant differently: a payment inside a movement batch
 * is the one report that made it, at the report's tick, on both sides.
 */
export function goldRowsOf(bundle: Bundle, steps: readonly BookedStep[]): LedgerRow[] {
  return steps.flatMap((one) =>
    bookedGoldMg(bundle, one.action, one.events).map((row) => ({ ...row, action: one.action, tick: one.tick })),
  );
}

/** The gold a book holds, in milli-gold: the state's purse is this number, exactly. The bound balance is its own book (`boundSumMg`). */
export function ledgerSumMg(ledger: readonly LedgerRow[]): number {
  return ledger.reduce((total, row) => total + (row.fund === 'bound' ? 0 : row.deltaMg), 0);
}

/** The bound starting gold a book holds, in milli-gold: the state's bound balance is this number, exactly. */
export function boundSumMg(ledger: readonly LedgerRow[]): number {
  return ledger.reduce((total, row) => total + (row.fund === 'bound' ? row.deltaMg : 0), 0);
}

/**
 * The steps a logged row stands for: one action under its own tick, or a `moves` batch under its last
 * report's tick and every report inside it at the report's own tick (NEXT 18 a: the batch is one row,
 * one request and many steps).
 */
function stepsOf(action: unknown, tick: number): { action: Action; tick: number }[] | string {
  if (!isRecord(action) || action.kind !== 'moves') {
    if (!isRecord(action) || typeof action.t !== 'string') return 'the log row holds no action';
    return [{ action: action as unknown as Action, tick }];
  }
  if (!Array.isArray(action.moves) || action.moves.length === 0) return 'the movement batch holds no report';
  const steps: { action: Action; tick: number }[] = [];
  for (const report of action.moves) {
    if (!isRecord(report) || !Array.isArray(report.at) || !Number.isSafeInteger(report.tick)) {
      return 'a movement report holds no tile or tick';
    }
    if (report.gait !== undefined && !isGait(report.gait)) return 'a movement report names no gait the kernel knows';
    steps.push({ action: moveOf(report.at as Tile, report.gait), tick: report.tick as number });
  }
  return steps;
}

/** The opening a log row hands over (NEXT 18 d): the phone's seed and its steps, or undefined for any other row. */
function openingOf(action: unknown): { seed: Seed | number; sky?: number; steps: { action: Action; tick: number }[] } | string | undefined {
  if (!isRecord(action) || action.kind !== 'opening') return undefined;
  // a row written before kernel 0.20 holds the phone's 32-bit seed, which `newState` widens as a save is
  const seed = action.seed;
  const old = typeof seed === 'number' && Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffff_ffff;
  if ((!old && !isSeed(seed)) || !Array.isArray(action.log)) return 'the opening row holds no seed or log';
  const sky = action.sky;
  if (sky !== undefined && !Number.isSafeInteger(sky)) return 'the opening row holds a sky that is no number';
  const steps: { action: Action; tick: number }[] = [];
  for (const entry of action.log) {
    if (!isRecord(entry) || !isRecord(entry.a) || typeof entry.a.t !== 'string' || !Number.isSafeInteger(entry.tick)) {
      return 'an opening step holds no action or tick';
    }
    steps.push({ action: entry.a as unknown as Action, tick: entry.tick as number });
  }
  return { seed: seed as Seed | number, ...(sky === undefined ? {} : { sky: sky as number }), steps };
}

/**
 * The kernels a replay cannot cross: under each of them a step played before it does not play the same way after it (kernel 0.53.0: the bag's
 * cells were halved, so a bag full in the old cells took less than it takes now; kernel 0.54.0: a flame hurts on its own tile, so a stay on a lit tile
 * that cost nothing then costs health now; kernel 0.61.0: the weather is the world's, so a rain day may be a clear one;
 * kernel 0.63.0: a find put down and picked up again is lost to a fall, where it stayed in the bag;
 * kernel 0.64.0: a den predator's hunt ends a step out of its reach, where it went on biting;
 * kernel 0.67.0: the basket left the world, so the west bank lays none and the shop sells none;
 * kernel 0.70.0: the broken arch opens by the player's own work, where it opened by itself;
 * kernel 0.72.0: a tool of grade 2 or 3 works faster, so its work ends and its spot is back earlier;
 * kernel 0.75.0: a spent or replaced own fire leaves a tile and tick in the save; kernel 0.76.0: entering town puts out a torch;
 * kernel 0.81.0: a small stone and a find picked up by hand keep nobody busy, so a step may follow at once). A state saved before one of them, brought to a kernel that has
 * reached it, is written to the log as a crossing row that holds the state, and the proof restarts from the last such row. A kernel that breaks
 * replay again adds one entry here, in the release that makes the break. A new frame of the map needs no entry: `adaptRecord` reads it off the state.
 */
export const REPLAY_BREAKS: readonly string[] = [SMALL_CELLS_KERNEL, FLAME_TOUCH_KERNEL, ONE_SKY_KERNEL, FIND_DOWN_KERNEL, DEN_HUNT_KERNEL, NO_BASKET_KERNEL, WORKED_WAY_KERNEL, TOOL_SPEED_KERNEL, BURNT_PLACES_KERNEL, TOWN_TORCH_KERNEL, TAKEN_AT_ONCE_KERNEL];

/** `major.minor.patch`, three whole numbers: the only text that reads as a kernel version. */
export function readsAsKernel(version: unknown): version is string {
  return typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version) && version.split('.').every((part) => Number.isSafeInteger(Number(part)));
}

/**
 * The kernel whose rules a log replays under, by the phone's claimed version or the account's saved one. The step keeps the older rule of two
 * breaks, the town that puts a torch out and the thing that is taken at once, and reads it off the state's kernel: a version from before the
 * town's rule plays as the kernel that preceded it, one from between the two plays as itself. Older breaks still use today's replay.
 */
export function replayKernel(version: unknown): string {
  if (!readsAsKernel(version) || kernelBefore(version, BURNT_PLACES_KERNEL) || !kernelBefore(version, TAKEN_AT_ONCE_KERNEL)) return KERNEL_VERSION;
  return kernelBefore(version, TOWN_TORCH_KERNEL) ? BURNT_PLACES_KERNEL : version;
}

/**
 * Whether going from kernel `saved` to kernel `running` crosses an entry of `REPLAY_BREAKS`: `saved` is before it and `running` has reached it.
 * A saved version that does not read counts as before (an old save has none, and `adaptState` treats it so); a running one is always read.
 */
export function crossesReplayBreak(saved: string | undefined, running: string, breaks: readonly string[] = REPLAY_BREAKS): boolean {
  return breaks.some((entry) => kernelBefore(saved, entry) && !kernelBefore(running, entry));
}

/**
 * The name the log's own first action gave the character, read as the kernel sets it: `start` sets it (possibly to nothing), and `carve`
 * sets it once while it is nothing. The crossing row holds no name (erasure takes it out of the two actions that set it, and a copy elsewhere
 * would be one more place to clean), so the replay takes it from the rows before the row, an opening's steps included. After erasure it is ''.
 */
function nameFromLog(rows: readonly LoggedAction[]): string {
  let name = '';
  const read = (action: unknown): void => {
    if (!isRecord(action)) return;
    if (action.t === 'start') name = typeof action.name === 'string' ? action.name.trim() : '';
    else if (action.t === 'carve' && name === '' && typeof action.name === 'string') name = action.name.trim();
  };
  for (const row of rows) {
    if (isRecord(row.action) && row.action.kind === 'opening' && Array.isArray(row.action.log)) {
      for (const entry of row.action.log) if (isRecord(entry)) read(entry.a);
    } else {
      read(row.action);
    }
  }
  return name;
}

/**
 * The state an adapt row restarts the proof from, or what is wrong with it. The server wrote it, so only its
 * shape is asked: a state without the secret seed (the seed has its own column) and without the character's name
 * (read from the log before the row), at the row's own tick.
 */
function checkpointOf(action: Record<string, unknown>, seed: Seed, tick: number, before: readonly LoggedAction[]): State | string | undefined {
  if (!('state' in action)) return undefined;
  const held = action.state;
  if (!isRecord(held) || !isRecord(held.player) || 'seed' in held || typeof held.kernel !== 'string' || typeof held.content !== 'string') {
    return 'the adapt row holds no state of a player';
  }
  if (held.tick !== tick) return 'the adapt row holds a state of another tick than its own';
  if (held.player.name !== '') return 'the adapt row holds a name, which only the log\'s own first action may carry';
  if (!isBurntPlaces(held.player.burnt, tick)) return 'the adapt row holds invalid burnt places';
  const { pile, own } = held.player;
  if (isRecord(pile) && !isSavedLogLies(pile.lie, Array.isArray(pile.logs) ? pile.logs.length : 0)) return 'the adapt row holds invalid laid logs';
  if (isRecord(own) && !isSavedLogLies(own.lie, 2)) return 'the adapt row holds invalid fire logs';
  return { ...(held as unknown as State), seed, player: { ...(held.player as unknown as State['player']), name: nameFromLog(before) } };
}

/**
 * One logged step, played again. An erased account's `carve` holds no name (migration 0008): the kernel takes no carve without one, so it plays
 * under a stand-in and leaves the character unnamed, as `nameFromLog` reads it. A `start` without a name is one the kernel takes as it is.
 */
function playLogged(bundle: Bundle, state: State, action: Action, tick: number): ReturnType<typeof step> {
  const erased = action.t === 'carve' && action.name === undefined;
  const result = step(bundle, state, erased ? { t: 'carve', name: 'erased' } : action, tick, { validateTravel: true, replay: true });
  return erased && result.ok ? { ...result, state: { ...result.state, player: { ...result.state.player, name: '' } } } : result;
}

/**
 * Play an account's whole log from its start state, under its own seed, and return the state and the
 * ledger the log implies. The first refusal is the answer: an action the server accepted must play
 * again, so a log that stops replaying at row N is a finding about either the log or the rules.
 */
export function replayAccount(bundle: Bundle, seed: Seed, log: readonly LoggedAction[], savedKernel?: string): ReplayResult {
  const kernel = replayKernel(savedKernel);
  let state = { ...newState(bundle, seed), kernel };
  const ledger: LedgerRow[] = [];
  let provedFrom: ProvedFrom | undefined;
  // the last adapt row that holds a state is where the proof restarts; the rows before it are not played
  let from = 0;
  for (const [index, row] of log.entries()) {
    if (!isRecord(row.action) || row.action.kind !== 'adapt') continue;
    const held = checkpointOf(row.action, seed, row.tick, log.slice(0, index));
    if (typeof held === 'string') return { ok: false, problem: `seq ${row.seq}: ${held}` };
    if (!held) continue;
    // the row holds the state under the content of its own day; the rows after it play under the bundle in hand, which `step` insists the state
    // belongs to, so the held state is brought to it as every stored state is (a content release after the crossing must not fail an honest account)
    const brought = adaptState(bundle, held, held.tick, kernel);
    if (!brought) return { ok: false, problem: `seq ${row.seq}: the crossing row's state cannot be brought to this content` };
    state = brought;
    from = index;
    provedFrom = { seq: row.seq, tick: row.tick, skipped: index, state: brought };
  }
  for (const [index, row] of log.entries()) {
    if (index < from) continue;
    if (index === from && provedFrom) continue;
    const opening = openingOf(row.action);
    if (typeof opening === 'string') return { ok: false, problem: `seq ${row.seq}: ${opening}` };
    if (opening) {
      if (index !== 0) return { ok: false, problem: `seq ${row.seq}: an opening is handed over only as the first row` };
      // the opening played under the phone's seed; the account plays on under its own, as the sign-up set it
      state = { ...newState(bundle, opening.seed), kernel, ...(opening.sky === undefined ? {} : { sky: opening.sky }) };
      for (const one of opening.steps) {
        const result = playLogged(bundle, state, one.action, one.tick);
        if (!result.ok) return { ok: false, problem: `seq ${row.seq} does not play again: ${result.error}` };
        ledger.push(...goldRowsOf(bundle, [{ action: one.action, tick: one.tick, events: result.events }]));
        state = result.state;
      }
      state = underSeed(bundle, state, seed);
      continue;
    }
    if (isRecord(row.action) && row.action.kind === 'adapt') {
      const adapted = adaptState(bundle, state, state.tick, kernel);
      if (!adapted) return { ok: false, problem: `seq ${row.seq}: the adapt row's state cannot be brought to this content` };
      state = adapted;
      continue;
    }
    const steps = stepsOf(row.action, row.tick);
    if (typeof steps === 'string') return { ok: false, problem: `seq ${row.seq}: ${steps}` };
    for (const one of steps) {
      const result = playLogged(bundle, state, one.action, one.tick);
      if (!result.ok) return { ok: false, problem: `seq ${row.seq} does not play again: ${result.error}` };
      // the same rule the server books with, on the step rather than on the request (NEXT 18 f)
      ledger.push(...goldRowsOf(bundle, [{ action: one.action, tick: one.tick, events: result.events }]));
      state = result.state;
    }
  }
  return { ok: true, replay: { state, ledger, ...(provedFrom ? { provedFrom } : {}) } };
}

/** Where two serialized states first part ways, in a form a reader can act on. */
function firstDifference(one: string, other: string): string {
  let at = 0;
  while (at < one.length && at < other.length && one[at] === other[at]) at += 1;
  const from = Math.max(0, at - 40);
  const slice = (text: string) => text.slice(from, at + 60);
  return `byte ${at}: replay ${JSON.stringify(slice(one))} against stored ${JSON.stringify(slice(other))}`;
}

/** Multiset of the rows: the same grant twice is two rows, and a row nobody made is a row too many. */
function ledgerKey(row: LedgerRow): string {
  return `${JSON.stringify(row.action)}|${row.tick}|${row.deltaMg}|${row.fund ?? 'purse'}`;
}

/** The rows of `actual` that `expected` does not hold, and what `expected` holds that `actual` lacks, as readable lines. */
function ledgerDifference(expected: readonly LedgerRow[], actual: readonly LedgerRow[]): { extra: LedgerRow[]; missing: string[] } {
  const counts = new Map<string, number>();
  for (const row of expected) counts.set(ledgerKey(row), (counts.get(ledgerKey(row)) ?? 0) + 1);
  const extra: LedgerRow[] = [];
  for (const row of actual) {
    const key = ledgerKey(row);
    const left = counts.get(key) ?? 0;
    if (left === 0) extra.push(row);
    else counts.set(key, left - 1);
  }
  const missing: string[] = [];
  for (const [key, left] of counts) {
    if (left > 0) missing.push(`the log pays a grant the ledger does not hold (${left} row(s)): ${key}`);
  }
  return { extra, missing };
}

const grantProblem = (row: LedgerRow): string => `the ledger holds a grant with no action behind it: ${row.deltaMg} mg at tick ${row.tick} by ${JSON.stringify(row.action)}`;

/** What `proveAccount` found: the problems (an empty list is a verified account), and where the proof began when it did not begin at the start. */
export interface Proof {
  problems: string[];
  /** the row the proof restarted from; absent when the whole log was played from the start */
  provedFrom?: { seq: number; skipped: number; note: string };
}

/**
 * The account's proof. It replays the log, and then asks three questions of the books: is the replayed
 * state the stored state, does the ledger hold exactly the grants the log makes (no forged row, no missing
 * one), and is its sum the state's gold, down to the milli-gold.
 *
 * A log with a crossing row (kernel 0.53.0) is played from that row, so the rows before it are not proved
 * here; `provedFrom` says so, in words, and the gold those rows paid must still sum to the gold the row holds.
 */
export function proveAccount(bundle: Bundle, books: AccountBooks): Proof {
  // Ordinary rows carry no kernel. Until the town upgrade checkpoint, the saved state is the evidence for this rule.
  const played = replayAccount(bundle, books.seed, books.log, books.state.kernel);
  if (!played.ok) return { problems: [played.problem] };
  const { state, ledger, provedFrom } = played.replay;
  const problems: string[] = [];

  const replayText = serialize(state);
  const storedText = serialize(books.state);
  if (replayText !== storedText) {
    problems.push(`the replay does not land on the stored state (${firstDifference(replayText, storedText)})`);
  }

  const { extra, missing } = ledgerDifference(ledger, books.ledger);
  // grants from before the restart are not played here; each must be older than the row and together they must be the gold the row holds
  const before = provedFrom ? extra.filter((row) => row.tick <= provedFrom.tick) : [];
  for (const row of extra) if (!before.includes(row)) problems.push(grantProblem(row));
  problems.push(...missing);
  // whether the grants from before the restart sum to the gold the row holds; the note below says so only when they do
  let beforeSums = true;
  if (provedFrom) {
    if (ledgerSumMg(before) !== provedFrom.state.player.gold) {
      beforeSums = false;
      problems.push(`the grants before seq ${provedFrom.seq} sum to ${ledgerSumMg(before)} mg and the state it holds has ${provedFrom.state.player.gold} mg in the purse`);
    }
    if (boundSumMg(before) !== provedFrom.state.player.boundGold) {
      beforeSums = false;
      problems.push(`the bound grants before seq ${provedFrom.seq} sum to ${boundSumMg(before)} mg and the state it holds has ${provedFrom.state.player.boundGold} mg bound`);
    }
  }

  const sum = ledgerSumMg(books.ledger);
  if (sum !== books.state.player.gold) {
    problems.push(`the ledger sums to ${sum} mg and the state's purse holds ${books.state.player.gold} mg`);
  }
  const bound = boundSumMg(books.ledger);
  if (bound !== books.state.player.boundGold) {
    problems.push(`the bound book sums to ${bound} mg and the state's bound balance holds ${books.state.player.boundGold} mg`);
  }
  const minted = books.state.ledger.minted - books.state.ledger.burned;
  const held = books.state.player.gold + books.state.player.boundGold;
  if (minted !== held) {
    problems.push(`the state's own book mints ${minted} mg and its purse and bound balance hold ${held} mg`);
  }
  return {
    problems,
    ...(provedFrom
      ? {
          provedFrom: {
            seq: provedFrom.seq,
            skipped: provedFrom.skipped,
            note:
              `proved from seq ${provedFrom.seq}, the crossing of a kernel or of a map frame, and not from the start of the log; the ${provedFrom.skipped} row(s) before it are kept in the log and were not played again` +
              (beforeSums ? ', and the gold they paid sums, in total, to the gold the row holds (the rows one by one are not proved)' : ', and the gold they paid does NOT sum to the gold the row holds (see the problems)'),
          },
        }
      : {}),
  };
}

/** The problems `proveAccount` finds; an empty list is a verified account (read `proveAccount` for where the proof began). */
export function checkAccount(bundle: Bundle, books: AccountBooks): string[] {
  return proveAccount(bundle, books).problems;
}
