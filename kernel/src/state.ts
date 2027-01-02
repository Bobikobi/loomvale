/**
 * The game state and the derived numbers every screen shows. The state holds
 * integers, strings, arrays and plain objects only, so its canonical text is
 * stable and a save is just that text.
 */
import type { ItemDef, SchoolNodeDef } from '@game/schema';
import type { BodyEffectName, Bundle, SchoolDef, Verb } from './bundle';
import { DEFAULT_ITEM_SIZE, cellsUsed, reconcile, stacks, unplacedCount, type GridInput, type GridResult, type LayoutEntry, type Size } from './grid';
import { clamp, idiv, idivUp, mulDiv } from './num';
import { widenSeed, type Seed } from './rng';
import { tagAt, worldAt } from './world';

/** The fires that went out leave burnt places (decisions/2026-12-31-a-fire-leaves-a-burnt-place.md). */
export const BURNT_PLACES_KERNEL = '0.75.0';
export const TOWN_TORCH_KERNEL = '0.76.0';
export const TORCH_HOOP_KERNEL = '0.79.0';
export const KERNEL_VERSION = '0.81.0';
export const BURNING_BRANCH = 'core/burning-branch';

/** Whether a saved kernel version is older than `than`, both `major.minor.patch`; a version that does not read counts as older (`adaptState` doubles a layout once). */
export function kernelBefore(saved: string | undefined, than: string): boolean {
  const parts = (v: string | undefined): number[] => (v ?? '').split('.').map(Number);
  const [a, b] = [parts(saved), parts(than)];
  if (b.length !== 3 || !b.every(Number.isSafeInteger)) throw new Error(`not a version: ${than}`);
  if (a.length !== 3 || !a.every(Number.isSafeInteger)) return true;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! < b[i]!;
  return false;
}

/** The first kernel whose bag has small cells (DECISIONS.md, 2026-12-19): a save from before it holds its layout in the old, coarser cells (`adaptState`). */
export const SMALL_CELLS_KERNEL = '0.53.0';

/** The first kernel where a flame hurts on its own tile (G32): a log with a stay on a lit tile replays differently from before it (a replay break). */
export const FLAME_TOUCH_KERNEL = '0.54.0';

/** The first kernel whose weather is the world's, one sky for every player (sky.ts): before it each player's own key drew it, so a reed picked in the rain replays differently (a replay break). */
export const ONE_SKY_KERNEL = '0.61.0';

/** The first kernel where a find put down and picked up again is still at stake on the walk (G33): a fall after it takes what an older log kept (a replay break). */
export const FIND_DOWN_KERNEL = '0.63.0';

/** The first kernel where a den predator's hunt ends a step out of its reach: an older log was bitten from wherever the walk went (a replay break). */
export const DEN_HUNT_KERNEL = '0.64.0';

/** The first kernel whose world has no basket: an older log picks one up off the west bank or buys one, and neither step plays today (a replay break). */
export const NO_BASKET_KERNEL = '0.67.0';

/** The first kernel where a place can be opened by the player's own work (`restore.work`): an older log walks through the broken arch that opened by itself, and that step does not play today (a replay break). */
export const WORKED_WAY_KERNEL = '0.70.0';

/** The first kernel where a tool of grade 2 or 3 works faster than 150 permille a grade: a dig or a gather with one ends earlier than an older log says, and its spot is back earlier (a replay break). */
export const TOOL_SPEED_KERNEL = '0.72.0';

/**
 * The first kernel where a lying thing is taken at once: a hand-size stone and a find picked up by hand keep nobody busy. An older log stood
 * through both, so the steps it logged after them come later than these rules would give (a replay break); a state of an older kernel keeps the wait.
 */
export const TAKEN_AT_ONCE_KERNEL = '0.81.0';

/** Same list as the schema's ATTRIBUTES (a test keeps them equal); kept here so the kernel needs no runtime import. */
export const ATTRIBUTES = ['might', 'senses', 'agility', 'luck', 'stamina', 'spirit'] as const;
export type Attribute = (typeof ATTRIBUTES)[number];
/**
 * The shape of a saved state. Format 2 (kernel 0.14, the races): `attrs.carry` is `attrs.might`,
 * `attrs.spirit` is new, and the player's `starter` became a `race` and a wake `pocket`.
 * Format 3 (kernel 0.20, the keyed luck): the seed is a 128-bit key, four 32-bit words (`Seed`), where it
 * was one 32-bit number. `migrateState` brings an older save forward; a save always loads.
 */
export const STATE_FORMAT = 3;

/**
 * The three starters of format 1 and what each became (DECISIONS.md, 2026-10-22): the race it reads
 * as, the pocket it woke in, and its old profile (`carry` read as `might`). A replayed `start` that
 * still names a starter plays as it did: that profile, that pocket, the pocket's tools in the bag.
 */
export const LEGACY_STARTERS: Readonly<Record<string, { race: string; pocket: string; attrs: Readonly<Record<Attribute, number>> }>> = {
  'core/explorer': { race: 'core/human', pocket: 'core/north-meadow', attrs: { might: 0, senses: 2, agility: 1, luck: 2, stamina: 1, spirit: 0 } },
  'core/forager': { race: 'core/elf', pocket: 'core/west-bank', attrs: { might: 2, senses: 1, agility: 2, luck: 0, stamina: 1, spirit: 0 } },
  'core/digger': { race: 'core/skeleton', pocket: 'core/slid-bank', attrs: { might: 1, senses: 1, agility: 0, luck: 2, stamina: 2, spirit: 0 } },
};

/**
 * Content ids the races renamed (format 1 to 2): the slid bank's dig spot became `core/slid-bank-dig`
 * when its wake pocket took the old id. A node is keyed `<source>#<n>`, so a save's spent spot and a
 * logged dig keep pointing at the same place through `legacyNodeId`.
 */
export const LEGACY_NODE_SOURCES: Readonly<Record<string, string>> = { 'core/slid-bank': 'core/slid-bank-dig' };

/** A node id of format 1 as it reads now (LEGACY_NODE_SOURCES); any other id as it is. */
export function legacyNodeId(id: string): string {
  const hash = id.lastIndexOf('#');
  const now = hash > 0 ? LEGACY_NODE_SOURCES[id.slice(0, hash)] : undefined;
  return now === undefined ? id : now + id.slice(hash);
}

/** Places on the character (DECISIONS.md, 2026-10-09: the upgrade). An outfit takes the top and the legs; the back holds a bag or a quiver (2026-10-23). */
export const WEAR_SLOTS = ['head', 'top', 'legs', 'outfit', 'feet', 'hands', 'jewelry1', 'jewelry2', 'hand', 'back'] as const;
export type WearSlot = (typeof WEAR_SLOTS)[number];

const SLOTS_OF: Record<string, readonly WearSlot[]> = {
  head: ['head'],
  top: ['top'],
  legs: ['legs'],
  outfit: ['outfit'],
  feet: ['feet'],
  hands: ['hands'],
  jewelry: ['jewelry1', 'jewelry2'],
  hand: ['hand'],
  back: ['back'],
};

/** The places an item's wear slot fits: jewelry takes either of two. */
export function slotsFor(slot: string): readonly WearSlot[] {
  return SLOTS_OF[slot] ?? [];
}

export interface NodeState {
  /** Tick at which the node has fully grown back. */
  readyAt: number;
  /** When this tree started its current regrowth. An old cooldown has only readyAt. */
  regrowFrom?: number;
  /** Stock at the first cut, kept until that cut is finished even if the tree crosses an age boundary. */
  harvestYield?: number;
  /** draws taken from this entity so far (rule R4) */
  draws: number;
  /** units already taken from this node's stock in the working under way; left out when none (a node is worked a unit at a time, DECISIONS.md, 2026-11-20) */
  taken?: number;
}

/** A find that comes once a player and the spot that gave it: a wake pocket's own spot, or a searchable that comes `once`. */
export interface OnceFind {
  spot: string;
  item: string;
}

/**
 * What one outing has brought in so far (G33): the player's account of a walk
 * from the last safe place. A fall takes this out of the bag and lays it where the body fell, as a `Pack`, and nothing else.
 */
export interface Outing {
  /** items the world gave on this outing and the bag still holds, by item; spending uses these first */
  gained: Record<string, number>;
  /** riddle steps solved on this outing, "<quest id>#<step index>" */
  solved: string[];
  /** places first visited on this outing */
  visited: string[];
  /** quests open when a predator bit on this outing, sorted: they join `Player.bitten` when it ends safe, and a fall drops them */
  bitten?: string[];
  /** places first found on this outing and not yet counted (G63): they join `Player.explored` when it ends safe, and a fall drops them */
  found?: string[];
  /** finds that come once, taken on this outing and still in the bag: a fall lays them in the pack, and from there they go back to their spot */
  once?: OnceFind[];
}

/** What of one pile the world gave and nobody has brought home yet: how many of each item, and the ones that come once. No more than the pile holds. */
export interface GroundFinds {
  items: Record<string, number>;
  once?: OnceFind[];
}

/**
 * What a fall left where the body fell (G33, G81; kernel 0.43, DECISIONS.md 2026-11-28): what the outing gathered, whole, for a
 * game day. A pack in reach can be taken whole or a unit at a time. Every fall lays a pack of its own.
 */
export interface Pack {
  /** the fall's number (`player.falls` after it), so two packs on one tile stay apart */
  id: number;
  /** the tile the body fell on */
  at: [number, number];
  /** what lies in it, by item: no more than the outing found */
  items: Record<string, number>;
  /** Unit indices used by `takepackitem`. Empty slots keep the remaining units' indices after a pickup. */
  drops?: (string | null)[];
  /** uses already taken from a tool in it, by item, as the bag held them (`Player.wear`): they come back with its last unit */
  wear?: Record<string, number>;
  /** the finds in it that come once: what still lies in it when its day ends goes back to its spot */
  once?: OnceFind[];
  /** the tick it is gone from: the fall's tick plus a game day (`day_length_ms`) */
  until: number;
  /** the spoilage clocks of its hunt goods, as they were in the bag (the awake clock): they run on while it lies and come back with the goods */
  batches?: HuntStock;
}

/** A hunt in progress: the predator that has the player's scent. It bites by the clock until a safe place or dawn. */
export interface Chase {
  /** id of the predator prop */
  hazard: string;
  /** tick the hunt began */
  since: number;
  /** bites already taken */
  bites: number;
}

/** An animal taken and not yet dressed (docs/design/HUNTING.md section 6): it lies where it fell until it is dressed or has spoiled away. */
export interface Carcass {
  /** its number in this game, so two of a kind on one tile stay apart */
  id: number;
  /** the creature kind, from `map.creatures.kinds` */
  kind: string;
  at: [number, number];
  /** the grade the animal appeared with: 1 plain, 2 fine, 3 true */
  grade: 1 | 2 | 3;
  /** the tick it fell */
  since: number;
  /** the awake clock when it fell; older carcasses use since */
  awakeSince?: number;
  /** parts of the dressing done so far (one action each; DRESS_PARTS by size); absent means none */
  dressed?: number;
}

export interface Snare {
  at: [number, number];
  kind?: string;
  readyDay: number;
  checkedDay?: number;
}

export interface HuntBatch {
  qty: number;
  /** expiry on the awake clock */
  until: number;
}

export type HuntStock = Record<string, HuntBatch[]>;

export interface FireState {
  /** tick at which this uninterrupted burn began */
  lit: number;
  /** first tick at which the fire no longer burns */
  until: number;
  /**
   * The dawn of a night an earlier burn kept, when the fire was lit again by day while that vigil
   * held: a new burn does not undo a night already kept, so the vigil still holds until the next
   * dusk. Absent otherwise, and in saves from before kernel 0.10 (DECISIONS.md, 2026-10-16).
   */
  kept?: number;
}

/** The id a `feed` action and a `tend` step give the fire the player kindled themselves (`Player.own`). No prop id has this shape: an id has a slash. */
export const OWN_FIRE = 'own';

/**
 * The one fire the player kindled outside the town (DECISIONS.md, 2026-10-19): it burns like a map fire, on the same
 * `lit`, `until` and `kept`, and also keeps its tile and the game milliseconds one log of it lasts, fixed when it was
 * kindled from the danger of the ground it stands on, so `until` and `nextLogAt` stay single numbers.
 */
/** A log's centre in sixteenths of a tile from its middle, and its clockwise turn in steps of 22.5 degrees. */
export interface LogLie {
  x: number;
  y: number;
  turn: number;
}

export interface OwnFire extends FireState {
  at: [number, number];
  log: number;
  lie?: LogLie[];
}

export interface BurntPlace {
  at: [number, number];
  since: number;
  lie?: LogLie[];
}

/** Logs laid by hand on a tile, the last one laid at the end (DECISIONS.md, 2026-12-30). It is no fire: it keeps nothing safe and nothing burns. */
export interface LogPile {
  at: [number, number];
  logs: string[];
  /** In laying order, with the centred cross implicit in older saves. */
  lie?: LogLie[];
  /** how many of them were found on a walk that has not come home (G33) */
  finds?: number;
}

/** What the id of a lying torch's fire starts with. No prop id has this shape: an id has a slash before any other mark. */
const TORCH_FIRE = 'torch@';

/** The id of a thrown torch uses its rest tile relative to the ground origin, so a whole-map move keeps the id during replay. */
export function torchFireId(at: readonly [number, number], lit: number): string {
  return `${TORCH_FIRE}${at[0]},${at[1]}@${lit}`;
}

/** Whether a fire's id names a lying torch. */
export function isTorchFire(id: string): boolean {
  return id.startsWith(TORCH_FIRE);
}

/** A torch that burns where it fell (DECISIONS.md, 2026-11-12): a fire with a tile of its own. Nobody feeds it, and at `until` nothing is left of it. */
export interface LyingTorch extends FireState {
  /** the fire's id (`torchFireId`), kept as it was made when a new map moves the tile */
  id: string;
  item: string;
  at: [number, number];
}

export interface ExpeditionState {
  climax: boolean;
  /** Tick of the first action or report inside the place on this visit. */
  entered?: number;
  /** Bells accounted for on this visit; bells before entry are never reported. */
  rung: number;
}

export interface Player {
  name: string;
  /** the race picked at the title; '' until the character is chosen */
  race: string;
  /** the wake pocket the seed drew at the start; '' until the character is chosen */
  pocket: string;
  /** 0 for the race's sprite, 1 for its sprite_alt (another look of the same race) */
  look: number;
  at: [number, number];
  /** milli-gold */
  gold: number;
  /**
   * The starting gold, in milli-gold, kept apart from the purse (DECISIONS.md, 2026-10-10: starting gold is bound).
   * A purchase at a shop takes from it first; nothing else reads or moves it, and it is never paid to a player or
   * listed. Absent in saves from before kernel 0.15, read as 0 (`migrateState`).
   */
  boundGold: number;
  bag: Record<string, number>;
  /**
   * Where the bag's loose units sit on its grid (DECISIONS.md, 2026-12-09). Derived from `bag` and kept by `step`;
   * absent in a save from before the grid, which the next step lays out by first fit.
   */
  layout?: LayoutEntry[];
  /** uses already taken from the tool unit in hand, per tool item */
  wear: Record<string, number>;
  /**
   * The health bar, in milli-points. It began as a food bar named satiety that a hunger drain emptied by the clock;
   * hazards take from it, food and a fall's reappearance give it back, and nothing drains it by the clock (G28;
   * DECISIONS.md, 2026-10-08 and 2026-10-10). A save from before kernel 0.19 carries its satiety over (`migrateState`).
   */
  hp: number;
  busyUntil: number;
  /** active ms per profession id */
  xp: Record<string, number>;
  attrs: Record<Attribute, number>;
  /** skill points spent: on attribute pips and on the nodes of the tree */
  spent: number;
  /** the learned nodes of the skill tree, "<school id>/<node id>", sorted; absent until the first one (saves from before kernel 0.16) */
  nodes?: string[];
  /** the build: the techniques in the active slots, in slot order; absent until the first one is put in */
  build?: string[];
  recipes: string[];
  journal: string[];
  made: Record<string, number>;
  visited: string[];
  /** places entered, sorted (G66): the regions and named areas whose name the banner showed once; a fall never takes one back. Absent until the first */
  seen?: string[];
  /** places found and brought home, sorted (G63): the exploration board counts these. Absent until the first */
  explored?: string[];
  restored: string[];
  /** what is gone of a place opened by work and still shut, by restore id: how many things went from the first end of its list and how many from the last (kernel 0.70). Absent until the first */
  quarried?: Record<string, [number, number]>;
  camp: string[];
  rep: Record<string, number>;
  quests: Record<string, 'active' | 'done'>;
  /** the characters whose one free dish this player has eaten (`npc.treat`, kernel 0.62), sorted; absent until the first, so an older save reads as none */
  treated?: string[];
  /** riddle steps solved, "<quest id>#<step index>", sorted */
  solved: string[];
  /** the work clothes by place: their effects count. A worn item stays in the bag. */
  worn: Partial<Record<WearSlot, string>>;
  /** the look layer on the same places: shown, never counted */
  looks: Partial<Record<WearSlot, string>>;
  /** crafts tried per recipe: the draw counter of the craft chance (rule R4) */
  tries: Record<string, number>;
  /**
   * Units taken without a side find while the character waits for the first one, or `FIRST_FIND_DONE` once it came
   * (kernel 0.69, finds.ts). Absent until a node that holds a find is worked, so an older save starts at none.
   */
  dry?: number;
  /** the town square the player was last in: where a fall wakes them. '' before the first town. */
  town: string;
  /** null while the player stands somewhere safe; else the account of this walk out (G33) */
  outing: Outing | null;
  /** the hunt the player is in, if any */
  chase: Chase | null;
  /** Live combat marker; old saves have none. The chunk owns the fight itself. */
  fight: { foe?: string; since: number } | null;
  /** packs lying where bodies fell, oldest first (kernel 0.43, G33); absent in a save from before it: none lying */
  packs?: Pack[];
  /** quests that were open when a predator bit the player on an outing that came home (not in a fall), sorted: the giver's line at the hand-in may say so */
  bitten: string[];
  /** tended fires by map prop id */
  fires: Record<string, FireState>;
  /** The remainder after dividing flame damage by fire.touch_full_ms. Absent before contact is reported. */
  fireTouchRemainder?: number;
  /** The flame's hurt line was told for this stay; the bar alone shows the rest of it. */
  fireTouchTold?: true;
  /** what the player dropped, by tile (`groundKey`): it stays there until picked up again (DECISIONS.md, 2026-10-23) */
  ground?: Record<string, Record<string, number>>;
  /** uses already taken from a tool that lies on the ground, by tile and item: a tool put down worn is picked up worn. Absent until the first */
  groundWear?: Record<string, Record<string, number>>;
  /** what of a pile is a find not brought home, by tile (`groundKey`): picked up on a walk it is at stake again (G33). Absent until the first */
  groundFinds?: Record<string, GroundFinds>;
  /** animals taken and not yet dressed, oldest first; absent in a save from before the hunt */
  carcasses?: Carcass[];
  /** how many animals have fallen in this game: the next carcass takes the number after */
  fallen?: number;
  /** Game time skipped during sleep or absence, excluded from spoilage. */
  huntPausedMs?: number;
  /** The tick a sleeper wakes at (`sleep`, kernel 0.56.0): until it, nothing is done but a carved name, not even a position report, and no second night is begun, whatever else clears `busyUntil`. */
  asleepUntil?: number;
  /** When each creature spot can be taken again, by species and tile. */
  preyReturns?: Record<string, number>;
  /**
   * Where a taken animal lives now (kernel 0.42, public #930): its own spot's key to the key of the spot of its kind it returns
   * at, drawn at the take, never the one it was taken from. No entry: it lives at its own spot, as in every save before 0.42.
   */
  preySeats?: Record<string, string>;
  snares?: Snare[];
  /** Expiry batches alongside the existing bag and dropped stacks. */
  huntStock?: { bag: HuntStock; ground: Record<string, HuntStock> };
  /** the fire the player kindled outside the town, if any; one stands at a time (null in saves from before kernel 0.12) */
  own: OwnFire | null;
  /** Up to four burnt sites, oldest first. Absent in old saves and before the first fire goes out. */
  burnt?: BurntPlace[];
  /** the logs laid for a fire and not lit yet (kernel 0.73); one pile at a time, absent with none */
  pile?: LogPile;
  /** the torch burning in the hand, by item id (kernel 0.74): it is always the one in `worn.hand`, and out once it leaves the hand; absent with none lit */
  torchLit?: string;
  /** The deadline of a burning branch, which is held directly in the hand. */
  branchUntil?: number;
  /** the thrown torches still burning, oldest first (kernel 0.74); absent with none */
  torches?: LyingTorch[];
  /** Expedition progress by expedition id. Chain quests persist separately in `quests`. */
  expeditions: Record<string, ExpeditionState>;
  /** falls so far: the draw counter of the tile they wake on (rule R4) */
  falls: number;
  /** the boat the player is on, if any (docs/design/SEA_CROSSING.md); absent or null on land */
  aboard?: Aboard | null;
  /** boats boarded so far: the draw counter of each crossing's event (rule R4); absent before the first */
  crossings?: number;
  /** tick of the last arrival: a position report, or an action at a tile */
  movedAt: number;
  /** the valley's day so far and the day before it (G16, the day summary); absent until the first step of a day that has begun */
  day?: DayTally;
  /** the breath the jump spends (kernel 0.33): what was left after the last jump and the tick it was left at; absent until the first jump, when the player holds the full cap (`breathLeft`) */
  breath?: { left: number; at: number };
  /** the loose stones this player has moved (kernel 0.35, DECISIONS.md 2026-11-22); absent until the first stone is lifted, and every field of an old state reads as none */
  stones?: StoneState;
  /** the quick places (kernel 0.80, decisions/2027-01-02-the-bar-on-the-bottom-edge.md); absent in an older save until the player fills one by hand */
  quick?: QuickPlaces;
}

/** How many quick places there are. */
export const QUICK_PLACES = 8;
export interface QuickPlaces {
  /** QUICK_PLACES entries, each an item id or null: an id and never a count, and no id twice */
  at: (string | null)[];
  /** every id that was ever in a place: picked up again it takes no place by itself */
  had: string[];
}

/**
 * Loose objects moved by this player. Hand items lie in `player.ground`; objects that cannot go in a bag
 * are recorded here by tile and entry id. Spots keep their identity by index.
 */
export interface StoneState {
  /** spots this player emptied, by index in the map's list */
  taken: Record<string, true>;
  placed: Record<string, Record<string, number>>;
  /** throws on loan, oldest first; an empty key means the object sank or fell with its carrier */
  returns: { key: string; kind: string; at: number }[];
  /** id of the arms entry occupying both hands */
  carry?: string;
}

/**
 * What one valley day held, as ids kept by the step that brought each: what was found (an item met for the first
 * time, a place brought home), built (a place mended, a camp part raised) and learned (a recipe, a node of the tree).
 * Each id enters once in a game, so the lists stay short. Integers and strings only.
 */
export interface DayLog {
  found: string[];
  built: string[];
  learned: string[];
}

/** The day the player is in (`n`, the valley's day, from `valleyDay`) with what it holds so far, and the finished day before it (`prev`) until the next dawn replaces it. */
export interface DayTally extends DayLog {
  n: number;
  prev?: DayLog & { n: number };
}

/** A crossing under way: the passage, how far it has come, and the one event drawn for it at boarding. */
export interface Aboard {
  passage: string;
  /** segments sailed so far: 0 at the jetty, the passage's `segments` at the far end */
  segment: number;
  /** the drawn event, its place in the passage's table */
  event: number;
  /** answers given to it so far: a `tend` counts one a segment */
  answers: number;
  /** the segment of the last answer, -1 before any: one answer a segment */
  answeredAt: number;
  outcome: 'open' | 'met' | 'missed';
}

/**
 * What a searchable holds (docs/design/SEARCH.md): the rows drawn for one dawn, one item per row, in table order.
 * Taking a row removes it; nothing is drawn again before the next dawn, so an emptied searchable stays empty all day.
 * One that comes `once` is never drawn again (`searchStands`).
 */
export interface SearchState {
  /** the dawn these rows were drawn for (`searchDawn`) */
  dawn: number;
  rows: string[];
  /** drawn as a find that comes once: these rows stand for good. Rows drawn before the content said so do not */
  once?: true;
}

export interface State {
  format: number;
  kernel: string;
  content: string;
  /** the world's secret key (rule R4): every draw is keyed by it. Never on a screen or in a reply (`PublicState`) */
  seed: Seed;
  /** the map frame the tiles of this state are in (`map.frame`); absent reads as 1, and `adaptState` carries a state through every later frame */
  frame?: number;
  tick: number;
  /** the number the world's sky has on this player's day 0 (sky.ts); absent reads 0, and below 0 on a day from before the world had one sky */
  sky?: number;
  player: Player;
  nodes: Record<string, NodeState>;
  /** what each searchable the player has searched holds, by searchable id; a save from before kernel 0.17 has none and reads as empty */
  searched: Record<string, SearchState>;
  /** every milli-gold that entered or left the world (rule R6: one ledger); the purse and the bound balance together are minted less burned */
  ledger: { minted: number; burned: number };
}

/** The state as a screen or a reply sees it: the seed is the server's alone (kernel-review R4). */
export type PublicState = Omit<State, 'seed'>;

/**
 * A world at its start. The key is a `Seed`; a plain number is a 32-bit seed of the kind kernel 0.19 kept,
 * widened as an old save is (`widenSeed`): a test's or a debug link's fixed world, never a live secret.
 */
export function newState(bundle: Bundle, seed: Seed | number): State {
  const attrs = Object.fromEntries(ATTRIBUTES.map((a) => [a, 0])) as Record<Attribute, number>;
  return {
    format: STATE_FORMAT,
    kernel: KERNEL_VERSION,
    content: bundle.tag,
    seed: typeof seed === 'number' ? widenSeed(seed) : [seed[0], seed[1], seed[2], seed[3]],
    ...(mapFrame(bundle) > 1 ? { frame: mapFrame(bundle) } : {}),
    tick: 0,
    player: {
      name: '',
      race: '',
      pocket: '',
      look: 0,
      at: [bundle.map.spawn.x, bundle.map.spawn.y],
      gold: 0,
      boundGold: 0,
      bag: {},
      wear: {},
      hp: 0,
      busyUntil: 0,
      xp: {},
      attrs,
      spent: 0,
      recipes: [],
      journal: [],
      made: {},
      visited: [],
      restored: [],
      camp: [],
      rep: {},
      quests: {},
      solved: [],
      worn: {},
      looks: {},
      tries: {},
      town: '',
      outing: null,
      chase: null,
      fight: null,
      bitten: [],
      fires: {},
      own: null,
      expeditions: {},
      falls: 0,
      movedAt: 0,
    },
    nodes: {},
    searched: {},
    ledger: { minted: 0, burned: 0 },
  };
}

/**
 * Brings a saved state of an older format forward (format 1 to 2: the races; 2 to 3: the seed widens
 * to a key, `widenSeed`, the same key wherever the save is loaded). Pure: returns a new
 * object and leaves the input as it was. `carry` is read as `might`, `spirit` starts at 0, and the
 * starter becomes its race and its pocket (LEGACY_STARTERS); an unknown starter keeps its id as the
 * race with no pocket, and the caller decides whether the content still holds it. The old six-point
 * total stays as it is: the seven is a content rule, not a save rule.
 */
export function migrateState(saved: State): State {
  const s = structuredClone(saved) as State & { player: Player & { starter?: string; attrs: Record<string, number> } };
  // kernel 0.15: the bound balance is a field of its own; a save without it holds none
  s.player.boundGold ??= 0;
  s.player.fight ??= null;
  // a save from before kernel 0.17 has searched nothing: it reads as empty, whatever its format
  s.searched ??= {};
  // kernel 0.19: the health bar is named hp and has no clock; a save from before it carries its satiety over
  // (the core drained nothing since P-5c, so the stored value is the value now), whatever its format
  const named = s.player as Player & { satiety?: number; satietyAt?: number };
  if (named.satiety !== undefined) {
    named.hp ??= named.satiety;
    delete named.satiety;
  }
  delete named.satietyAt;
  if (s.player.stones) s.player.stones = migrateStoneState(s.player.stones);
  const format = s.format ?? 1;
  if (format < 2) toFormat2(s);
  // kernel 0.20: the 32-bit seed widens to a 128-bit key; its draws differ from before, as every draw does.
  // A state the server stored has no seed at all (its key is a column of its own): it stays without one.
  const seed: unknown = s.seed;
  if (typeof seed === 'number') s.seed = widenSeed(seed);
  if (format < STATE_FORMAT) s.format = STATE_FORMAT;
  return s;
}

/** Map old size tokens from saves and recorded actions to stable content ids. */
export function legacyStoneKind(size: unknown): string | undefined {
  if (size === 'small') return 'core/stone';
  if (size === 'large') return 'core/large-stone';
}

/** Kernel 0.36 and earlier used two sizes. The bag and dropped item piles already have stable item ids. */
export function migrateStoneState(stones: StoneState): StoneState {
  if (!('large' in stones)) return stones;
  type LegacyStones = {
    taken: StoneState['taken'];
    large: Record<string, number>;
    returns: { key: string; size: 'small' | 'large'; at: number }[];
    carry?: 'large';
  };
  const old = stones as unknown as LegacyStones;
  const arms = legacyStoneKind('large')!;
  return {
    taken: old.taken,
    placed: Object.fromEntries(Object.entries(old.large).map(([key, count]) => [key, { [arms]: count }])),
    returns: old.returns.map(({ key, size, at }) => ({ key, kind: legacyStoneKind(size)!, at })),
    ...(old.carry === 'large' ? { carry: arms } : {}),
  };
}

/** Format 1 to 2, in place: the races. */
function toFormat2(s: State & { player: Player & { starter?: string; attrs: Record<string, number> } }): void {
  const p = s.player;
  const attrs = p.attrs ?? {};
  if (attrs.might === undefined) attrs.might = attrs.carry ?? 0;
  delete attrs.carry;
  for (const a of ATTRIBUTES) attrs[a] ??= 0;
  p.attrs = attrs as Record<Attribute, number>;
  if (p.race === undefined) {
    const old = p.starter ?? '';
    const now = LEGACY_STARTERS[old];
    p.race = now?.race ?? old;
    p.pocket = now?.pocket ?? '';
  }
  p.pocket ??= '';
  delete p.starter;
  // a spot whose source was renamed keeps what was done to it (a dug bank stays dug)
  for (const id of Object.keys(s.nodes ?? {})) {
    const now = legacyNodeId(id);
    if (now === id) continue;
    s.nodes[now] ??= s.nodes[id]!;
    delete s.nodes[id];
  }
}

// ------------------------------------------------------------ derived numbers

/**
 * How the world under the player shifts one attribute (DECISIONS.md, 2026-10-22): +1 or -1 on the
 * race's two home attributes where a world grades the race strong or weak, else 0. The valley is
 * neutral, so today it is 0 everywhere.
 */
export function gradeShift(bundle: Bundle, state: PublicState, attr: Attribute, at: readonly [number, number] = state.player.at): number {
  const race = bundle.races[state.player.race];
  if (!race || !race.home.includes(attr)) return 0;
  const grade = race.grades?.[worldAt(bundle.map, at[0], at[1])];
  return grade === 'strong' ? 1 : grade === 'weak' ? -1 : 0;
}

/**
 * The one calculator's attribute side: the points an attribute counts for now. The race gives the
 * base (copied into `attrs` at the start, raised by spent points), the region's grade shifts the
 * home pair, never below 0. Every rule that reads an attribute reads it here; spending reads the base.
 */
export function attrAt(bundle: Bundle, state: PublicState, attr: Attribute): number {
  return Math.max(0, (state.player.attrs[attr] ?? 0) + gradeShift(bundle, state, attr));
}

/** The level a worn piece of this tier asks in its `req` (PROGRESSION 5.6; CLOTHING 7.4); past the table, its last entry. */
export function wearReqLevel(bundle: Bundle, tier: number): number {
  const table = bundle.params.wear_req_level;
  return table[Math.min(Math.max(tier, 1), table.length) - 1] ?? 1;
}

/** The largest bonus a worn piece of this tier gives one attribute (PROGRESSION 5.6); past the table, its last entry plus attr_bonus_step a tier. */
export function attrBonusMax(bundle: Bundle, tier: number): number {
  const table = bundle.params.attr_bonus_max;
  const n = table.length;
  if (tier <= n) return table[Math.max(tier, 1) - 1] ?? 0;
  return (table[n - 1] ?? 0) + (tier - n) * bundle.params.attr_bonus_step;
}

/**
 * The tier a worn piece works at for this wearer (CLOTHING 7.4; PROGRESSION 5.6): its own when its `req` is met in
 * full, else the highest tier whose wear_req_level the wearer's level in the piece's school meets. The attribute
 * thresholds read the base (`attrAt`), never worn bonuses, so gear never lifts a wearer into the gear above it.
 * Read by no step yet.
 */
export function wearOwnTier(bundle: Bundle, state: PublicState, piece: Pick<ItemDef, 'tier' | 'wear'>): number {
  const tier = piece.tier ?? 1;
  const req = piece.wear?.req;
  if (!req) return tier;
  const level = professionLevel(bundle, state, req.school);
  const attrsMet = ATTRIBUTES.every((a) => attrAt(bundle, state, a) >= (req.attr?.[a] ?? 0));
  if (level >= req.level && attrsMet) return tier;
  for (let t = tier - 1; t > 1; t--) if (level >= wearReqLevel(bundle, t)) return t;
  return 1;
}

/** The part of a worn attribute bonus that counts (PROGRESSION 5.6): all of it at the piece's own tier, else at most what one tier above the wearer's gives. */
export function activeAttr(bundle: Bundle, state: PublicState, piece: Pick<ItemDef, 'tier' | 'wear'>, bonus: number): number {
  const own = wearOwnTier(bundle, state, piece);
  return own >= (piece.tier ?? 1) ? bonus : Math.min(bonus, attrBonusMax(bundle, own + 1));
}

/**
 * An attribute with the work clothes' bonuses on top (CLOTHING 7.5): `attrAt` plus the active part of each worn work
 * piece's `attrs`, slot by slot as `wornValue` reads effects. A look never counts and a set adds nothing to an attribute. Read by no verb yet:
 * every rule still reads `attrAt`, and the check refuses `attrs` in content until a reader lands.
 */
export function attrTotal(bundle: Bundle, state: PublicState, attr: Attribute): number {
  let total = attrAt(bundle, state, attr);
  for (const slot of WEAR_SLOTS) {
    const id = state.player.worn[slot];
    const piece = id === undefined ? undefined : bundle.items[id];
    const bonus = piece?.wear?.attrs?.[attr];
    if (!piece || piece.wear?.look || bonus === undefined) continue;
    total += activeAttr(bundle, state, piece, bonus);
  }
  return total;
}

/** The health bar's top, in milli-points: the base cap plus what stamina adds. */
export function hpCap(bundle: Bundle, state: PublicState): number {
  return (bundle.params.hp_cap + bundle.params.per_point.stamina * attrAt(bundle, state, 'stamina')) * 1000;
}

/**
 * The small cells the bag's things take (DECISIONS.md, 2026-12-09, 2026-12-19; a stack of ten fills one footprint).
 * What is on the body takes none: the units worn on either layer, the tool in the hand and ONE tool at the belt
 * (`looseCounts`). Weight still counts every unit (`loadWeight`).
 */
export function bagUsed(bundle: Bundle, state: PublicState): number {
  return usedWith(bundle, state, {});
}

/** The footprint of an item in small cells, `[columns, rows]`: `DEFAULT_ITEM_SIZE` (2 x 2) when its content names none. */
export function itemSize(bundle: Bundle, itemId: string): Size {
  return bundle.items[itemId]?.size ?? DEFAULT_ITEM_SIZE;
}

/**
 * The units that need a cell, with `delta` units added to (or taken from) the bag: its counts less what is worn,
 * less the tools that hang on the body. The hand holds one tool and the belt one more, so up to two tool units
 * (one when a tool is worn in the hand) sit outside the grid, the lowest item ids first.
 */
export function looseCounts(bundle: Bundle, state: PublicState, delta: Record<string, number>): Record<string, number> {
  const p = state.player;
  const worn = onBodyCounts(state);
  const loose: Record<string, number> = {};
  for (const id of new Set([...Object.keys(p.bag), ...Object.keys(delta)])) {
    const n = Math.max(0, (p.bag[id] ?? 0) + (delta[id] ?? 0) - (worn[id] ?? 0));
    if (n > 0) loose[id] = n;
  }
  let hanging = p.worn.hand === undefined ? 2 : 1;
  for (const id of Object.keys(loose).sort()) {
    if (hanging < 1) break;
    if (bundle.items[id]?.tool === undefined) continue;
    const take = Math.min(loose[id]!, hanging);
    hanging -= take;
    loose[id]! -= take;
    if (loose[id] === 0) delete loose[id];
  }
  return loose;
}

function gridInput(bundle: Bundle, state: PublicState, delta: Record<string, number>): GridInput {
  return {
    grid: bagGrid(bundle, state),
    stack: bundle.params.place_stack,
    sizeOf: (id) => itemSize(bundle, id),
    loose: looseCounts(bundle, state, delta),
    layout: state.player.layout,
  };
}

/** Where everything sits, with `delta` units added to (or taken from) the bag, and what found no spot. */
export function bagLayout(bundle: Bundle, state: PublicState, delta: Record<string, number> = {}): GridResult {
  return reconcile(gridInput(bundle, state, delta));
}

/** Units of the bag with no spot on the grid: only an old save that holds more than its grid fits has any. */
export function unplacedWith(bundle: Bundle, state: PublicState, delta: Record<string, number>): number {
  return unplacedCount(bagLayout(bundle, state, delta));
}

/** The cells the bag would take with `delta` units added: placed and not. */
export function usedWith(bundle: Bundle, state: PublicState, delta: Record<string, number>): number {
  const r = bagLayout(bundle, state, delta);
  const sizeOf = (id: string): Size => itemSize(bundle, id);
  let n = cellsUsed(r.layout, sizeOf);
  for (const id of Object.keys(r.unplaced)) {
    const size = sizeOf(id);
    n += size[0] * size[1] * (stacks(size) ? idivUp(r.unplaced[id]!, Math.max(1, bundle.params.place_stack)) : r.unplaced[id]!);
  }
  return n;
}

/**
 * How many more units of one kind fit: as many as place without more units left over than there are now. An
 * old save that holds more than its grid fits keeps what it has and so takes nothing new until a spot is free.
 */
export function placeRoom(bundle: Bundle, state: PublicState, itemId: string): number {
  const base = unplacedWith(bundle, state, {});
  const [cols, rows] = bagGrid(bundle, state);
  const size = itemSize(bundle, itemId);
  const stack = stacks(size) ? Math.max(1, bundle.params.place_stack) : 1;
  let lo = 0;
  let hi = (cols * rows + 2) * stack;
  while (lo < hi) {
    const mid = hi - idiv(hi - lo, 2);
    if (unplacedWith(bundle, state, { [itemId]: mid }) <= base) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The frame of the bundle's map: 1 unless a change moved the authored ground (`map.frame`). */
export function mapFrame(bundle: Bundle): number {
  return bundle.map.frame ?? 1;
}

/** The packs that lie at this tick: the ones whose day is not over. What the card and the drawing read between steps. */
export function packsAt(state: PublicState, tick: number): Pack[] {
  return (state.player.packs ?? []).filter((pack) => pack.until > tick);
}

/** In an untouched pack (including old saves), units are numbered by sorted item id. */
export function packDrops(pack: Pack): readonly (string | null)[] {
  return pack.drops ?? Object.keys(pack.items).sort().flatMap((item) => Array<string>(pack.items[item]!).fill(item));
}

/**
 * Two counts of uses taken from tools of one kind become one, since a kind keeps one count: they add up, and when they make a whole
 * tool's `uses` one unit is used up (`spent`). No use is given back and none is lost.
 */
export function mergeWear(uses: number, a: number, b: number): { wear: number; spent: boolean } {
  const total = a + b;
  return total >= uses ? { wear: total - uses, spent: true } : { wear: total, spent: false };
}

/** The finds that come once among what is left of their kinds (`left`, by item): a kind's units are not told apart, so the last ones are taken to be the finds. */
export function onceLeft(finds: readonly OnceFind[] | undefined, left: Readonly<Record<string, number>>): OnceFind[] {
  const seen: Record<string, number> = {};
  return (finds ?? []).filter(({ item }) => (seen[item] = (seen[item] ?? 0) + 1) <= (left[item] ?? 0));
}

/** The key of a tile in `player.ground`. */
export function groundKey(at: readonly [number, number]): string {
  return `${at[0]},${at[1]}`;
}

function onBodyCounts(state: PublicState): Record<string, number> {
  const p = state.player;
  const worn: Record<string, number> = {};
  for (const layer of [p.worn, p.looks]) for (const id of Object.values(layer)) if (id !== undefined) worn[id] = (worn[id] ?? 0) + 1;
  return worn;
}


/** Whether a camp part stands, itself or under an upgrade built over it. */
export function campBuilt(bundle: Bundle, state: PublicState, campId: string): boolean {
  for (const id of state.player.camp) {
    let cur: string | undefined = id;
    for (let guard = 0; cur !== undefined && guard < 20; guard++) {
      if (cur === campId) return true;
      cur = bundle.camps[cur]?.upgrades;
    }
  }
  return false;
}

/** How far, in tiles, a character with these senses sees a hidden place: a dig spot, or a find lying in the grass. */
export function senseReach(bundle: Bundle, senses: number): number {
  return 2 + bundle.params.per_point.senses * senses;
}

/**
 * The grid the player has, `[columns, rows]` (DECISIONS.md, 2026-10-23, 2026-12-09): what is on the back decides,
 * `bag_grid` with nothing there (hands and belt) and the bag's own `wear.grid` with a bag; the race's
 * `bag_columns` add columns to any bag (never to bare hands), and a camp chest's `bag_rows` add rows. Might no
 * longer adds room: it raises the weight limit (`loadLimit`).
 */
export function bagGrid(bundle: Bundle, state: PublicState): Size {
  const grid = backBag(bundle, state)?.grid;
  const cols = grid === undefined ? bundle.params.bag_grid.columns : grid[0] + bodyValue(bundle, state, 'bag_columns', 0);
  let rows = grid === undefined ? bundle.params.bag_grid.rows : grid[1];
  for (const id of state.player.camp) rows += bundle.camps[id]?.bag_rows ?? 0;
  return [cols, rows];
}

/** The cells the grid has. */
export function bagCapacity(bundle: Bundle, state: PublicState): number {
  const [cols, rows] = bagGrid(bundle, state);
  return cols * rows;
}

/** The bag on the back's work layer: its grid and what it adds to the weight limit, or undefined with none there. */
export function backBag(bundle: Bundle, state: PublicState): { item: string; grid: Size; load_bonus: number } | undefined {
  const id = state.player.worn.back;
  const w = id === undefined ? undefined : bundle.items[id]?.wear;
  if (!w || w.look || w.grid === undefined) return undefined;
  return { item: id!, grid: w.grid, load_bonus: w.load_bonus ?? 0 };
}

/** One effect of the race's body fact (DECISIONS.md, 2026-10-23), or `fallback` when its body names none. */
export function bodyValue(bundle: Bundle, state: PublicState, effect: BodyEffectName, fallback: number): number {
  return bundle.races[state.player.race]?.body?.effects.find((e) => e.effect === effect)?.value ?? fallback;
}

export function professionLevel(bundle: Bundle, state: PublicState, professionId: string): number {
  const prof = bundle.professions[professionId];
  if (!prof) return 1;
  const xp = state.player.xp[professionId] ?? 0;
  let level = 1;
  for (const seconds of prof.xp_levels) if (xp >= seconds * 1000) level++;
  return level;
}

export function verbLevel(bundle: Bundle, state: PublicState, verb: Verb): number {
  return professionLevel(bundle, state, bundle.verbs[verb]);
}

/** The verb a node trains: a node worked with an axe is felled, one worked with a rod is fished, a mined one trains digging, any other is gathered. */
export function nodeVerb(resource: { tool?: string; work?: string }): Verb {
  if (resource.tool === 'axe') return 'fell';
  if (resource.tool === 'rod') return 'fish';
  return resource.work === 'mine' ? 'dig' : 'gather';
}

/** Character level: one more for every profession level gained. */
export function characterLevel(bundle: Bundle, state: PublicState): number {
  let level = 1;
  for (const id of Object.keys(bundle.professions)) level += professionLevel(bundle, state, id) - 1;
  return level;
}

export function skillPoints(bundle: Bundle, state: PublicState): number {
  return characterLevel(bundle, state) - 1 - state.player.spent;
}

/** Rule R9: the one clamp on every rate multiplier, by character level. */
export function powerCap(bundle: Bundle, state: PublicState): number {
  const caps = bundle.params.power_cap_permille;
  const i = clamp(characterLevel(bundle, state), 1, caps.length) - 1;
  return caps[i] ?? 1000;
}

/**
 * Sum of a technique effect: the ones the player has unlocked through profession levels, and the
 * learned nodes of the tree (a small node always, a technique only while it sits in the build);
 * `only` counts one profession's, and a node of a craft family (CLOTHING 6.1) counts only when `family` names it.
 */
export function techniqueValue(bundle: Bundle, state: PublicState, effect: string, only?: string, family?: string): number {
  let total = 0;
  for (const id of Object.keys(bundle.professions).sort()) {
    if (only !== undefined && id !== only) continue;
    const prof = bundle.professions[id]!;
    const level = professionLevel(bundle, state, id);
    for (const t of prof.techniques) if (t.effect === effect && level >= t.level) total += Math.max(1, t.value);
  }
  const build = state.player.build ?? [];
  for (const key of state.player.nodes ?? []) {
    const found = treeNode(bundle, key);
    if (!found || found.node.effect !== effect) continue;
    if (only !== undefined && found.school.profession !== only) continue;
    // a family node helps only the recipes of its family (CLOTHING 6.1): a caller that names no family gets none of it
    if (found.node.family !== undefined && found.node.family !== family) continue;
    if (found.node.slot === true && !build.includes(key)) continue;
    total += Math.max(1, found.node.value);
  }
  return total;
}

// ------------------------------------------------------------------ the skill tree

/** A node of the tree as a player keeps it: "<school id>/<node id>". */
export function nodeKey(school: string, node: string): string {
  return `${school}/${node}`;
}

/** The school and the node a key names, if the content has them. */
export function treeNode(bundle: Bundle, key: string): { school: SchoolDef; node: SchoolNodeDef } | undefined {
  const cut = key.lastIndexOf('/');
  if (cut < 0) return undefined;
  const id = key.slice(0, cut);
  const school = bundle.schools && Object.hasOwn(bundle.schools, id) ? bundle.schools[id] : undefined;
  const node = school?.nodes.find((n) => n.id === key.slice(cut + 1));
  return school && node ? { school, node } : undefined;
}

/** The skill points a node costs: its own price, or its size's; a tree with no growth params costs nothing it can sell. */
export function nodeCost(bundle: Bundle, node: Pick<SchoolNodeDef, 'size' | 'cost'>): number {
  if (!bundle.params.growth) return 0;
  return node.cost ?? bundle.params.growth.cost[node.size] ?? 0;
}

/** The key of a node a need names: a node of the same school by its id, or of another by "<school id>/<node id>". */
export function needKey(school: string, need: string): string {
  return need.includes('/') ? need : nodeKey(school, need);
}

/** How many active slots the build has open at the player's character level. */
export function slotsOpen(bundle: Bundle, state: PublicState): number {
  const level = characterLevel(bundle, state);
  return (bundle.params.growth?.slot_levels ?? []).filter((l) => l <= level).length;
}

/** Whether a node is the player's to see: a corner belongs to one race, every other node to all. */
export function nodeIsOurs(state: PublicState, node: SchoolNodeDef): boolean {
  return node.size !== 'corner' || node.race === state.player.race;
}

/**
 * Why the player cannot learn this node now, in the kernel's own words, or undefined when they can.
 * The place is not asked here (the action asks it): this is what the tree screen shows on a node.
 */
/**
 * Whether a gate is open now (RecipeBody.gate, SchoolNode.gate): "combat" opens with `combat.enabled`, the switch the
 * hunt waits under too (G35). No gate is always open.
 */
export function gateOpen(bundle: Bundle, gate: 'combat' | undefined): boolean {
  if (gate === undefined) return true;
  return gate === 'combat' && bundle.params.combat.enabled === 1;
}

export function nodeRefusal(bundle: Bundle, state: PublicState, key: string): string | undefined {
  const found = treeNode(bundle, key);
  if (!found || !bundle.params.growth) return 'There is no such thing to learn.';
  const { school, node } = found;
  const p = state.player;
  if ((p.nodes ?? []).includes(key)) return 'You know this already.';
  if (!nodeIsOurs(state, node)) return 'That belongs to another race.';
  // a node behind a gate is shown and never taken while it is closed: no point goes to a craft nobody can make yet (CLOTHING 6.1)
  if (!gateOpen(bundle, node.gate)) return 'This cannot be learned yet.';
  const missing = (node.needs ?? []).map((n) => needKey(school.id, n)).filter((k) => !(p.nodes ?? []).includes(k));
  if (missing.length > 0) {
    const names = missing.map((k) => treeNode(bundle, k)?.node.name ?? k);
    return `Learn ${names.join(' and ')} first.`;
  }
  for (const attr of ATTRIBUTES) {
    const want = node.key?.[attr];
    if (want !== undefined && (p.attrs[attr] ?? 0) < want) return `Needs ${attr} ${want} - you have ${p.attrs[attr] ?? 0}.`;
  }
  const cost = nodeCost(bundle, node);
  if (skillPoints(bundle, state) < cost) return cost === 1 ? 'Needs a skill point.' : `Needs ${cost} skill points.`;
  return undefined;
}

const setCache = new WeakMap<Bundle, Record<string, string[]>>();

/** The work pieces of each set, by set id, in id order. */
export function setPieces(bundle: Bundle): Record<string, string[]> {
  let sets = setCache.get(bundle);
  if (!sets) {
    sets = {};
    for (const id of Object.keys(bundle.items).sort()) {
      const w = bundle.items[id]!.wear;
      if (w?.set && !w.look) (sets[w.set] ??= []).push(id);
    }
    setCache.set(bundle, sets);
  }
  return sets;
}

/** Whether every piece of a set is worn on the work layer. */
export function setComplete(bundle: Bundle, state: PublicState, set: string): boolean {
  const pieces = setPieces(bundle)[set] ?? [];
  const worn = Object.values(state.player.worn);
  return pieces.length > 1 && pieces.every((id) => worn.includes(id));
}

/** Sum of an effect from the work clothes: each worn piece once, plus each complete set's own bonus. */
export function wornValue(bundle: Bundle, state: PublicState, effect: string): number {
  let total = 0;
  const wornSets = new Set<string>();
  for (const slot of WEAR_SLOTS) {
    const id = state.player.worn[slot];
    const w = id === undefined ? undefined : bundle.items[id]?.wear;
    if (!w || w.look) continue;
    for (const e of w.effects ?? []) {
      if (e.effect !== effect) continue;
      total += e.value;
    }
    if (w.set) wornSets.add(w.set);
  }
  for (const id of [...wornSets].sort()) {
    const set = bundle.sets[id];
    if (set?.effect === effect && setComplete(bundle, state, id)) total += set.value;
  }
  return total;
}

/**
 * The one calculator (spec section 15): an effect from techniques and from the
 * work clothes together. A craft effect passes the recipe's profession, so a
 * technique helps the recipes of its own profession only. Every caller still
 * clamps the rate it feeds under the power cap (rule R9). Its attribute side is
 * `attrAt`: the race's profile and the region's grade (DECISIONS.md, 2026-10-22).
 */
export function effectValue(bundle: Bundle, state: PublicState, effect: string, profession?: string, family?: string): number {
  return techniqueValue(bundle, state, effect, profession, family) + wornValue(bundle, state, effect);
}

/**
 * Worn items stay in the bag: take off every one the bag no longer holds
 * enough units of, or that no longer fits its place. `only` looks at one item.
 * Returns what came off, so the caller can tell the player.
 */
export function fitWorn(bundle: Bundle, state: PublicState, only?: string): { item: string; slot: WearSlot; look: boolean }[] {
  const p = state.player;
  const off: { item: string; slot: WearSlot; look: boolean }[] = [];
  for (const look of [false, true]) {
    const layer = look ? p.looks : p.worn;
    const count: Record<string, number> = {};
    for (const slot of WEAR_SLOTS) {
      const id = layer[slot];
      if (id === undefined || (only !== undefined && id !== only)) continue;
      const w = bundle.items[id]?.wear;
      if (w && !look && slot === 'hand' && id === BURNING_BRANCH && p.torchLit === id && p.branchUntil !== undefined) continue;
      count[id] = (count[id] ?? 0) + 1;
      if (!w || (w.look === true) !== look || !slotsFor(w.slot).includes(slot) || count[id] > (p.bag[id] ?? 0)) {
        delete layer[slot];
        off.push({ item: id, slot, look });
      }
    }
  }
  return off;
}

/**
 * In-game hour 0..23. Tick 0 is noon, so the first dusk falls inside the
 * first session (DECISIONS.md, 2026-10-10: the opening recut B as built).
 */
export function hourOf(bundle: Bundle, tick: number): number {
  const day = bundle.params.day_length_ms;
  const t = (tick + idiv(day, 2)) % day;
  return idiv(t * 24, day);
}

/** Whether what a searchable holds still stands at this dawn: until the next one, or for good where it comes `once`. */
export function searchStands(def: { once?: boolean } | undefined, held: SearchState | undefined, dawn: number): held is SearchState {
  return held !== undefined && ((def?.once === true && held.once === true) || held.dawn === dawn);
}

/**
 * The count of dawns (05:00) the world has seen at this tick: 0 until the first dawn, then one more at each. A searchable
 * is drawn fresh when this number has moved since it was last drawn (docs/design/SEARCH.md rule 5). It flips at dawn, not at
 * noon like `dayOf`, and tick 0 is noon.
 */
export function searchDawn(bundle: Bundle, tick: number): number {
  const day = bundle.params.day_length_ms;
  return idiv(tick + idiv(day, 2) - idivUp(5 * day, 24), day);
}

/**
 * The valley's day (G16, G28): 1 from the wake to the first dawn, and one more at each dawn. It is the count of the
 * valley's own dawns, so it moves only while the game clock runs and never with the calendar. Tick 0 is noon.
 */
export function valleyDay(bundle: Bundle, tick: number): number {
  return searchDawn(bundle, tick) + 1;
}

/** The latest dawn at or before `tick`; -1 before the first. */
export function lastDawn(bundle: Bundle, tick: number): number {
  const k = searchDawn(bundle, tick);
  if (k < 1) return -1;
  return idivUp(5 * bundle.params.day_length_ms, 24) - idiv(bundle.params.day_length_ms, 2) + k * bundle.params.day_length_ms;
}

/** Night for the rules: 20:00 to 05:00, the hours the client darkens fully and plays the night song. */
export function isNight(bundle: Bundle, tick: number): boolean {
  const hour = hourOf(bundle, tick);
  return hour >= 20 || hour < 5;
}

/** The fire an id names: a map fire by its prop id, the player's own by `OWN_FIRE`, a lying torch by its `torchFireId`. Saves from before the fields existed read as none. */
export function fireOf(state: PublicState, id: string): FireState | undefined {
  if (isTorchFire(id)) return state.player.torches?.find((torch) => torch.id === id);
  return id === OWN_FIRE ? (state.player.own ?? undefined) : state.player.fires?.[id];
}

/** Whether a tended fire still burns at this game tick. */
export function fireBurns(state: PublicState, id: string, tick: number): boolean {
  return (fireOf(state, id)?.until ?? 0) > tick;
}

/** Game milliseconds one log lasts in a tended fire: `fire.log_ms`, and for the player's own fire what it was kindled with. */
export function logMsOf(bundle: Bundle, state: PublicState, id: string): number {
  return id === OWN_FIRE ? (state.player.own?.log ?? bundle.params.fire.log_ms) : bundle.params.fire.log_ms;
}

/** Whether an item feeds a fire: its class is wood, or a class an extension declares under wood. */
export function burnsAsWood(bundle: Bundle, itemId: string): boolean {
  const cls = bundle.items[itemId]?.class;
  return cls === 'wood' || (cls !== undefined && bundle.classes[cls]?.base === 'wood');
}

/**
 * Whether a fire has kept a `tend` step's vigil at this tick: the night of the last dusk at or
 * before it is over (the tick is at or after that night's dawn), and the fire was lit by that dusk
 * and burned without a gap to that dawn, or kept that night before it was lit again by day (`kept`).
 * Before dawn it does not hold, however much wood the fire has; by day it holds until the next dusk,
 * relit or not (DECISIONS.md, 2026-10-16: the vigil closes at dawn).
 */
export function tendHolds(bundle: Bundle, state: PublicState, id: string, tick: number): boolean {
  const fire = fireOf(state, id);
  // the player's own fire keeps a vigil only while it stands outside the town
  if (id === OWN_FIRE && state.player.own !== null && tagAt(bundle.map, state.player.own.at[0], state.player.own.at[1]) === 'town') return false;
  const dusk = lastDusk(bundle, tick);
  const dawn = nightEnds(bundle, dusk);
  return fire !== undefined && tick >= dawn && (fire.kept === dawn || (fire.lit <= dusk && fire.until >= dawn));
}

/**
 * The first tick from `tick` on at which a fire takes another log whole: at once while it is
 * out or a whole log still fits under its cap (`fire.cap` logs ahead of the tick), else once
 * enough of its wood has burned down. A log goes in whole or not at all, so no feed wastes wood.
 */
export function nextLogAt(bundle: Bundle, state: PublicState, id: string, tick: number): number {
  const until = fireOf(state, id)?.until ?? tick;
  return Math.max(tick, until - (bundle.params.fire.cap - 1) * logMsOf(bundle, state, id));
}

/** Where a tick falls in its day: 0 at midnight (tick 0 is noon, half way in; same start as hourOf). */
function phaseOf(bundle: Bundle, tick: number): number {
  const day = bundle.params.day_length_ms;
  return (tick + idiv(day, 2)) % day;
}

/** The first tick from `tick` on that is night (the tick itself when it already is): when the dark arrives. */
export function nightFalls(bundle: Bundle, tick: number): number {
  const day = bundle.params.day_length_ms;
  const phase = phaseOf(bundle, tick);
  const dawn = idivUp(5 * day, 24);
  const dusk = idivUp(20 * day, 24);
  return phase >= dawn && phase < dusk ? tick + (dusk - phase) : tick;
}

/** The most recent dusk at or before `tick`: this night's dusk after dark, and the previous night's by day. */
export function lastDusk(bundle: Bundle, tick: number): number {
  const day = bundle.params.day_length_ms;
  const half = idiv(day, 2);
  const dusk = idivUp(20 * day, 24);
  const cycle = idiv(tick + half - dusk, day);
  return cycle * day + dusk - half;
}

/** The first tick from `tick` on that is not night (the tick itself when it already is not): when the dark ends. */
export function nightEnds(bundle: Bundle, tick: number): number {
  const day = bundle.params.day_length_ms;
  const phase = phaseOf(bundle, tick);
  const dawn = idivUp(5 * day, 24);
  const dusk = idivUp(20 * day, 24);
  if (phase >= dusk) return tick + (day - phase) + dawn;
  return phase < dawn ? tick + (dawn - phase) : tick;
}

/** Minutes past midnight, for the clock on screen. */
export function minuteOfDay(bundle: Bundle, tick: number): number {
  const day = bundle.params.day_length_ms;
  const t = (tick + idiv(day, 2)) % day;
  return mulDiv(t, 24 * 60, day);
}
