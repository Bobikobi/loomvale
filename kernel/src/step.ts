/**
 * The one simulation (rule R1): step(bundle, state, action, tick) returns the
 * next state, or a refusal in words a player can read. No clock, no random
 * source, no timers: time is the `tick` the caller passes (game ms, which
 * only advances while playing) and luck is a draw from rng.ts.
 *
 * An action happens at once and keeps the player busy until busyUntil; the
 * client plays the animation for that long. Work has no timing window and no
 * grade (DECISIONS.md, 2026-11-20): a click starts it, and the client asks for
 * the next unit when the last one ends, until the player moves, starts something
 * else, the node runs out, the bag is full or danger stops it. Each gather takes
 * ONE unit of the node's `yield` and is busy for that unit's share of the node's
 * time, so a node's goods and its experience (the active time, PROGRESSION 4.7,
 * red line B) are what they always were when it is worked to the end, and the
 * units already taken stay when the player stops. A `grade` an old log carries is
 * set aside, never refused (G102).
 *
 * A craft can miss (G40): skill against the recipe's level sets the chance,
 * luck only tilts it, and a miss keeps something. The value table prices a
 * recipe at perfect execution, and nothing lifts a craft above it (R9).
 */
import { nodeYield, resourceGrowthMs, TOO_YOUNG } from './resource-growth';
import type { Bundle, QuestDef, RecipeDef, ResourceDef, RestoreDef, SearchDef, TreasureDef, Verb } from './bundle';
import { canonical } from './canon';
import { arrangeEntry, sortGrid, unplacedCount } from './grid';
import { bitesAfter, dangerAt, distanceTo, harmOf, hazardsOf, isSafe, isTownTile, reappearTile, sees, townAt, windowOpen, windowShuts } from './danger';
import { bellTicks, inside as insideExpedition, lastBellAt, visitNight, windowOpen as expeditionWindowOpen } from './expedition';
import { rollDay, tallyStep } from './day';
import { rollSideFind, sideFindBp } from './finds';
import { fireEmbersAt, flameAt, mapFire } from './fires';
import { ageBurntPlaces, clearBurntPlace, leaveBurntPlace, ownFireTakesWood } from './burnt-places';
import { clamp, idiv, idivUp, mulDiv, mulDivUp } from './num';
import { DEFAULT_LOG_LIES, defaultLogLie, logLieError, KINDLE_FROM, NO_FIRE, isFireRing, logsWanted, noFireAt, noPileAt, pileReady } from './own-fire';
import { appearSlot, cuesOnStep, placedAt, reactionHolds, resourceOf, waitPermille } from './reactions';
import { GAITS, type Gait, foodFillPermille, gaitStepMs, itemWeight, loadMax, loadWeight, weightRoom } from './load';
import {
  DRESS_PARTS, SNARE_ITEM, awakeHuntTick, carcassGoods, dressPartMs,
  huntGoods, huntGoodsExpiry, huntOf, placeCarcass, preyKey, recordHuntBatches, snareAt, snareGround, snareKind, snarePrey,
  flightHits, stonePrey, takeHuntBatches,
} from './hunt';
import { nextStage } from './quarried';
import { refillMs } from './refill';
import { drawSeat, seatOf } from './wild/seat';
import { breathLeft, fallHarm, flightRule, jumpGait } from './jump';
import { FULL_POWER, carriedKind, lendStone, lyingAt, placeLoose, removeLoose, settleStones, standingAt, stoneBook, stoodHere, throwFlight, throwKind, unloan, whyNoRoom, type Flight } from './stones';
import { LYING_TORCHES, branchFire, enteringTorchHoop, hasRoomForBranch, heldTorch, isTorch, lightingFire, lyingTorches, torchesInReach, torchHoopAt, whyNoTorchOn } from './torches';
import { drawBasisPoints, type Seed } from './rng';
import {
  ATTRIBUTES,
  type Attribute,
  type FireState,
  type HuntBatch,
  type OnceFind,
  type Pack,
  type HuntStock,
  type NodeState,
  LEGACY_STARTERS,
  legacyNodeId,
  legacyStoneKind,
  OWN_FIRE,
  type OwnFire,
  type LogLie,
  type State,
  WEAR_SLOTS,
  type WearSlot,
  attrAt,
  bagCapacity,
  bagUsed,
  placeRoom,
  packDrops,
  unplacedWith,
  bagLayout,
  looseCounts,
  bagGrid,
  itemSize,
  groundKey,
  mergeWear,
  onceLeft,
  burnsAsWood,
  campBuilt,
  effectValue,
  fitWorn,
  gateOpen,
  fireBurns,
  fireOf,
  torchFireId,
  isTorchFire,
  BURNING_BRANCH,
  TAKEN_AT_ONCE_KERNEL,
  TOWN_TORCH_KERNEL,
  TORCH_HOOP_KERNEL,
  kernelBefore,
  gradeShift,
  hourOf,
  isNight,
  lastDusk,
  logMsOf,
  nextLogAt,
  nightEnds,
  nightFalls,
  nodeVerb,
  powerCap,
  QUICK_PLACES,
  professionLevel,
  hpCap,
  nodeCost,
  nodeRefusal,
  searchDawn,
  searchStands,
  skillPoints,
  slotsFor,
  slotsOpen,
  treeNode,
  tendHolds,
  verbLevel,
  valleyDay,
  type PublicState,
  type QuickPlaces,
  type SearchState,
} from './state';
import { holds } from './story';
import { rarityRank, payFor } from './values';
import { campTile, findSlot, gridOrigin, inRect, levelAt, makeStepRule, makeWalkable, near, npcTile, placesAt, tagAt, type Rect } from './world';
import { exitRect, passageOpen, seaEventIndex, seaNow, seaWindow } from './sea';

export type Tile = [number, number];

export type Action =
  /**
   * Pick the race and begin: the seed draws the wake pocket. `starter` is the format 1 word, still
   * read so a logged game replays: it names the race and the pocket the old starter became.
   * `places` begins the game with its quick places filling by themselves (kernel 0.80); a log without it replays as it played.
   */
  | { t: 'start'; race?: string; starter?: string; name: string; look?: number; places?: true }
  | { t: 'carve'; name: string }
  /** work one unit of a node (the client asks again when the unit ends, until the player stops); `grade` is a field of format-1 logs, read and set aside */
  | { t: 'gather'; node: string; grade?: number; at: Tile; grow?: true }
  /** dig a spot; `grade` likewise */
  | { t: 'dig'; spot: string; grade?: number; at: Tile }
  /** look inside a searchable (docs/design/SEARCH.md): its contents are drawn once a day and kept */
  | { t: 'search'; spot: string; at: Tile }
  /** lie down in a character's bed (`home.bed`, a house the player may sleep in), from the step of its door, from 19:00 to dawn: the night passes and the player wakes at 05:00 with full health (G16, G32) */
  | { t: 'sleep'; place: string; at: Tile }
  /** move one row of a searched searchable (`row`, a place in its list) or all its rows into the bag */
  | { t: 'take'; spot: string; row?: number; at: Tile }
  | { t: 'set_snare' | 'check_snare'; tile: Tile; at: Tile }
  | { t: 'craft'; recipe: string; at: Tile }
  | { t: 'eat'; item: string }
  /** eat the one free dish a character gives each player (`npc.treat`), beside them: it never enters the bag */
  | { t: 'treat'; npc: string; at: Tile }
  | { t: 'feed'; fire: string; item: string; at: Tile }
  /** build the player's own fire on `fire`, a free tile beside `at`, outside the town (G30) */
  | { t: 'kindle'; fire: Tile; at: Tile }
  /** lay one log of the bag on `tile`, beside `at`: the pile a fire is lit from; a log beside the pile joins it */
  | { t: 'lay'; item: string; tile: Tile; at: Tile; lie?: LogLie }
  /** take the last log laid back into the bag */
  | { t: 'unlay'; at: Tile }
  /** light the laid pile: the player's own fire, or in the ring the camp's */
  | { t: 'light'; at: Tile }
  | { t: 'buy'; npc: string; item: string; qty: number; at: Tile }
  | { t: 'sell'; npc: string; item: string; qty: number; at: Tile }
  | { t: 'restore'; restore: string; at: Tile }
  | { t: 'build'; camp: string; at: Tile }
  | { t: 'accept'; quest: string; at: Tile }
  | { t: 'turnin'; quest: string; at: Tile }
  | { t: 'visit'; slot: string; at: Tile }
  | { t: 'learn'; item: string }
  | { t: 'spend'; attr: Attribute }
  /** the skill tree (docs/design/GROWTH.md section 4.3): learn a node, and put a technique in a slot of the build or take it out, at a safe place */
  | { t: 'learn_node'; node: string; at: Tile }
  | { t: 'equip'; node: string; slot: number; at: Tile }
  | { t: 'unequip'; slot: number; at: Tile }
  | { t: 'wear'; item: string; slot?: WearSlot }
  | { t: 'unwear'; slot: WearSlot; look?: boolean }
  /** put down `qty` of a thing on the tile the player stands on (`at`); it stays there for a later pick-up */
  | { t: 'drop'; item: string; qty: number; at: Tile }
  /** move the thing that covers cell `from` of the bag grid so its top left cell lands on `to`; onto a stack of its own kind at that cell a one-cell thing merges into it (DECISIONS.md, 2026-12-09) */
  | { t: 'arrange'; from: Tile; to: Tile }
  /** repack the bag: the largest area first, then the taller, then by item id, each at the first free spot */
  | { t: 'sort' }
  /** put a thing of the bag in a quick place, 0 to 7, or empty the place (null); a thing stands in one place, so one that had another leaves it, and what was here takes that one */
  | { t: 'quick'; place: number; item: string | null }
  /** pick a dropped thing up again from the tile the player stands on; `qty` takes part of a pile (left out: all of it) */
  /** `item` is a thing of the pile here, or the fire id of a burning torch here or beside her (`torchFireId`) */
  | { t: 'pickup'; item: string; at: Tile; qty?: number }
  /** take the pack a fall left (G33, G81): `pack` is its number (`player.packs[].id`), `at` where the player stands, on its tile or next to it */
  | { t: 'takepack'; pack: number; at: Tile }
  /** Take one unit from that pack, by its stable zero-based drop index. */
  | { t: 'takepackitem'; pack: number; index: number; at: Tile }
  /** Lift this kind from underfoot. A hand entry goes in the bag; an arms entry occupies both hands. */
  | { t: 'lift'; kind: string; at: Tile; qty?: number }
  /** Set the object occupying both hands down underfoot. */
  | { t: 'setdown'; at: Tile }
  /** Push an adjacent object one tile straight away from the player's tile `at`. */
  | { t: 'push'; kind: string; at: Tile; target: Tile }
  /**
   * Throw the carried object or a hand item from the bag. Power is a thousandth of full range and roll. `prey` names the
   * spot of the small game the throw is aimed at (and `stands` the tile it stands on, when the caller's wild step moved it):
   * the stone takes it when the flight comes down within `hunt.hit_tiles` of where it stands (#923), else it is an ordinary
   * throw and the animal is left alone.
   */
  | { t: 'throw'; at: Tile; aim: Tile; kind?: string; power?: number; prey?: number; stands?: Tile }
  /** dress one part of a taken animal lying at `at` (docs/design/HUNTING.md section 6): a small animal is one part, a medium two, a large four; with the last part its goods at its grade come into the bag, and what does not fit lies on the player's tile */
  | { t: 'dress'; carcass: number; at: Tile }
  /** board a passage's boat at its jetty (docs/design/SEA_CROSSING.md): in its hours, paying its fare; the crossing's one event is drawn here */
  | { t: 'board'; passage: string; at: Tile }
  /** sail one segment: one act, one segment, never by time alone */
  | { t: 'sail' }
  /** answer the event aboard while it is open; `choice` is the place of the answer among a riddle's choices */
  | { t: 'answer'; choice?: number }
  /** `gait` is how the step was taken (default walk: an old save or client without it reads walk) */
  | { t: 'move'; at: Tile; gait?: Gait }
  /**
   * jump to `at`: from standing one tile ahead or two across a gap of water, from a walk or a run up to two tiles any way (`flightRule`): up at most one level,
   * down from any height, a little breath, from the first second on. A fall of two levels or more hurts by its height, four kill (G33).
   */
  | { t: 'jump'; at: Tile };

export type GameEvent =
  | import('./events').FightEvent
  | { e: 'gain'; item: string; qty: number }
  | { e: 'spend'; item: string; qty: number }
  | { e: 'bag_full'; item: string; qty: number }
  | { e: 'drop'; item: string; qty: number; at: Tile }
  | { e: 'lift'; kind: string; qty: number; at: Tile }
  /** the torch in the hand burns: lit at a fire, or picked up burning */
  | { e: 'torch_lit'; item: string }
  /** it went out: it left the hand unthrown, its bearer fell, or the throw ended in water */
  | { e: 'torch_out'; item: string }
  | { e: 'torch_hung'; hoop: string; item: string }
  | { e: 'torch_taken'; hoop: string }
  | { e: 'setdown'; kind: string; at: Tile; count: number }
  | { e: 'push'; kind: string; from: Tile; at: Tile }
  /** First touch and rest of a throw. A null rest means it sank. */
  | { e: 'stone_thrown'; kind: string; from: Tile; touch: Tile; at: Tile | null; ms: number }
  | { e: 'spoil'; item: string; qty: number }
  | { e: 'take_prey' }
  /** a part of a taken animal was dressed: its kind, its grade (1 plain, 2 fine, 3 true), the parts still to do, and with the last part (left 0) what it gave, in the bag or on the player's tile */
  | { e: 'dress'; kind: string; grade: number; goods: { item: string; qty: number }[]; left: number }
  | { e: 'gold'; delta: number }
  /** the bound starting gold moved (milli-gold); the purse's own movements are `gold` */
  | { e: 'bound'; delta: number }
  | { e: 'level'; profession: string; level: number }
  | { e: 'discover'; item: string }
  | { e: 'learn'; recipe: string }
  | { e: 'quest'; quest: string; state: 'active' | 'done' }
  | { e: 'riddle'; quest: string }
  | { e: 'restore'; restore: string }
  | { e: 'build'; camp: string }
  | { e: 'eat'; item: string; hp: number }
  | { e: 'fire'; id: string; until: number }
  /** a fire a `tend` step of an open quest keeps went out in the night it was keeping, so that night is lost: once per burn, at the first step at or after its `until` */
  | { e: 'fire_out'; id: string }
  | { e: 'busy'; verb: string; ms: number; tool?: string }
  | { e: 'nothing'; verb: string }
  /** a searchable was looked into: what it holds now, one item per row (empty: nothing here) */
  | { e: 'search'; spot: string; rows: string[] }
  /** the player lay down in a bed: the night passes for them alone and they wake at `until`, the next 05:00 with full health; the caller's own clock goes on from there */
  | { e: 'sleep'; place: string; until: number }
  | { e: 'tool_broke'; item: string }
  | { e: 'visit'; slot: string }
  /** a valley day began (G16): the first step past a dawn tells it, with how many nodes the player worked out in the day that ended are ready; the day that ended is in `player.day.prev` */
  | { e: 'dawn'; day: number; renewed: number }
  /** the player entered a place for the first time (G63, G66): a map region or a named area, by id; the banner shows its name (`placeName`) */
  | { e: 'place'; id: string }
  | { e: 'attr'; attr: Attribute; value: number }
  /** a node of the tree was learned, for `cost` skill points */
  | { e: 'node'; node: string; cost: number }
  /** a technique went into a slot of the build, or came out of one */
  | { e: 'equip'; node: string; slot: number }
  | { e: 'unequip'; node: string; slot: number }
  /** the player stepped into a world that grades their race otherwise: a home attribute now counts `value` (DECISIONS.md, 2026-10-22) */
  | { e: 'grade'; attr: Attribute; value: number }
  | { e: 'miss'; recipe: string }
  | { e: 'wear'; item: string; slot: WearSlot; look: boolean }
  | { e: 'unwear'; item: string; slot: WearSlot; look: boolean }
  /** health went down: `by` is a hazard kind or "food"; `id` the hazard prop; `hp` what is left, in milli-points */
  | { e: 'hurt'; by: string; id?: string; hp: number }
  /** the player jumped from one tile to another; `drop` is the levels fallen (0 or less: level or climbing), `across` a gap of water crossed, `harm` the health the landing took, in milli-points (0 for a fall of one level or none; death is the `fall` event) */
  | { e: 'jump'; from: Tile; at: Tile; drop: number; across: boolean; harm: number }
  /** health reached zero (G33): the player fell at `from`, lost `lost` (what the outing brought), and woke at `at` */
  | { e: 'fall'; from: Tile; at: Tile; lost: { item: string; qty: number }[] }
  /** a fall left a pack where the body fell (G33; kernel 0.43): its number, its tile, and the tick it is gone from. Not told when the outing brought nothing */
  | { e: 'pack'; pack: number; at: Tile; until: number }
  /** the player took (some of) a pack: what went into the bag */
  | { e: 'unpack'; pack: number; index?: number; items: { item: string; qty: number }[] }
  /** a predator noticed the player and a hunt began: once, at the step that starts it; `id` is the predator prop */
  | { e: 'seen'; id: string }
  /** a hunt was outrun: the player reached a safe place (G30) or left a den's reach (G34); not an end at dawn, in a fall or at a walk-out (G49). `bitten` when it bit at least once */
  | { e: 'safe'; id: string; bitten: boolean }
  | { e: 'bell'; expedition: string; n: number }
  | { e: 'walked_out'; expedition: string }
  | { e: 'climax'; expedition: string }
  /** the player boarded a passage's boat, and `event` is the one drawn for this crossing */
  | { e: 'board'; passage: string; event: string }
  /** the boat sailed a segment: `segment` of the passage's segments are behind it */
  | { e: 'sail'; passage: string; segment: number }
  /** the event aboard was answered (`met`), held through one more segment of a tend (`held`), or missed */
  | { e: 'sea'; passage: string; event: string; outcome: 'met' | 'held' | 'missed' }
  /** the boat put in: at the far exit (or the jetty it left, for a passage with no far exit), or `back`, turned back by a miss */
  | { e: 'land'; passage: string; at: Tile; back: boolean }
  /** a sign the world raised on this step (REACTIONS.md section 5): drawn and heard, never a number or a word */
  | { e: 'cue'; cue: string; reaction: string; anchor: string; x: number; y: number };

export type StepResult = { ok: true; state: State; events: GameEvent[] } | { ok: false; error: string };

export interface StepOptions {
  /** Enforce server-side four-way reachability for reported and action tiles (G56). */
  validateTravel?: boolean;
  /** Game milliseconds skipped before active play in this step, e.g. when sleeping until dawn. */
  inactiveMs?: number;
  /** The step is a logged action played again (a replay of an opening or an account): a `feed` on a fire the map retired (`map.retired_fires`), and a `gather` or a `dig` where a node or a spot stood before it moved (`map.moved_nodes`), a `search` or a `take` where a prop stood (`map.moved_props`), a step beside a character or a home's door where they stood (`map.moved_people`) and a `lift` where a loose stone lay (`map.moved_stones`), play as they did then. A live step never sets it. */
  replay?: boolean;
}

/** The multiplier on rare and legendary dig chances, in permille: luck, techniques and worn items, inside the power cap. */
export function rareFindPermille(bundle: Bundle, state: PublicState): number {
  const raw = 1000 + bundle.params.per_point.luck_permille * attrAt(bundle, state, 'luck') + 10 * effectValue(bundle, state, 'rare_find_pct');
  return clamp(raw, 1000, powerCap(bundle, state));
}

/** The profession that gates a recipe and that it trains: its own, else its station's (DECISIONS.md, 2026-10-09). */
export function recipeProfession(bundle: Bundle, recipe: RecipeDef): string {
  return recipe.profession ?? bundle.stations[recipe.station] ?? bundle.verbs.craft;
}

/**
 * Whether a recipe is open now (RecipeBody.gate): a recipe that waits for the fight opens with `combat.enabled`, the
 * switch the hunt waits under too (G35). A closed recipe is known by nobody and taught by nothing, and its craft is
 * refused; a start-known one is learned once its gate opens (CLOTHING 6, "Before the take verb").
 */
export function recipeOpen(bundle: Bundle, recipe: Pick<RecipeDef, 'gate'>): boolean {
  return gateOpen(bundle, recipe.gate);
}

/** The recipes every player knows now: the start-known ones whose gate is open, in id order. */
export function startRecipes(bundle: Bundle): string[] {
  return Object.keys(bundle.recipes)
    .filter((id) => bundle.recipes[id]!.known === 'start' && recipeOpen(bundle, bundle.recipes[id]!))
    .sort();
}

/** A recipe's tier: the highest tier among its outputs. It needs a station of that tier. */
export function recipeTier(bundle: Bundle, recipe: RecipeDef): number {
  return Math.max(1, ...recipe.outputs.map((o) => bundle.items[o.item]?.tier ?? 1));
}

/**
 * How much of the gap to a sure craft luck closes, in permille: the
 * character's luck and the craft-chance effect (a luck stone is a worn piece
 * that carries it), inside the power cap and never past
 * craft_luck_max_permille. Luck tilts; it never decides.
 */
export function craftLuckPermille(bundle: Bundle, state: State, profession: string, family?: string): number {
  const raw =
    1000 + bundle.params.per_point.luck_permille * attrAt(bundle, state, 'luck') + 10 * effectValue(bundle, state, 'craft_chance_pct', profession, family);
  return Math.min(bundle.params.craft_luck_max_permille, clamp(raw, 1000, powerCap(bundle, state)) - 1000);
}

/** The chance a craft succeeds now, in basis points (G40): skill against the recipe's level, then luck closes part of the gap. */
export function craftChanceBp(bundle: Bundle, state: State, recipeId: string): number {
  const c = bundle.recipes[recipeId];
  if (!c) return 0;
  const p = bundle.params;
  const byTier = p.craft_chance_bp;
  const base = byTier[Math.min(recipeTier(bundle, c), byTier.length) - 1] ?? 10_000;
  const profession = recipeProfession(bundle, c);
  // no level wall (CR-17): each level over the recipe's adds a step and each missing level takes one off, down to nothing
  const skill = clamp(base + (professionLevel(bundle, state, profession) - c.level) * p.craft_level_step_bp, 0, 10_000);
  // a try at nothing runs and misses: luck closes part of a gap, it never opens one
  if (skill === 0) return 0;
  return skill + mulDiv(10_000 - skill, craftLuckPermille(bundle, state, profession, c.family), 1000);
}

/**
 * What a missed craft leaves (G40): part of the inputs and nothing else.
 * `keep` is aligned with the recipe's inputs, each its share rounded down.
 * When that would leave nothing, one unit of the most valuable input comes
 * back.
 */
export function missOutcome(bundle: Bundle, recipe: RecipeDef): { keep: { item: string; qty: number }[] } {
  const pct = recipe.miss?.keep_pct ?? bundle.params.craft_miss_keep_pct;
  const keep = recipe.inputs.map((s) => ({ item: s.item, qty: mulDiv(s.qty, pct, 100) }));
  if (keep.every((k) => k.qty === 0)) {
    let best = 0;
    recipe.inputs.forEach((s, i) => {
      if ((bundle.values[s.item] ?? 0) > (bundle.values[recipe.inputs[best]!.item] ?? 0)) best = i;
    });
    keep[best]!.qty = 1;
  }
  return { keep };
}

class Refusal extends Error {}
/** Beyond the most the player carries nothing more is picked up (DECISIONS.md, 2026-10-23). */
const TOO_HEAVY = 'Too heavy to carry more. Lighten the load first.';

function refuse(message: string): never {
  throw new Refusal(message);
}

/** The refusal of a thing the bag has no place for: full only when no cell is free; with cells free, the thing is the one that does not fit (a log takes 2 by 4). */
function refuseRoom({ b, s }: Ctx, items: readonly string[]): never {
  if (bagUsed(b, s) >= bagCapacity(b, s)) refuse('Your bag is full.');
  if (new Set(items).size !== 1) refuse('No room for what is here.');
  refuse(`No room for ${theThing(b, items[0]!)}.`);
}

/** A thing as a line of text names it. */
function theThing(b: Bundle, item: string): string {
  const name = b.items[item]?.name ?? item;
  // "Maru's coin" is a person's and stands as it is; "Wayfarer's scarf" is a kind of scarf
  const whose = name.includes("'s ") ? name.slice(0, name.indexOf("'s ")) : undefined;
  const person = whose !== undefined && Object.values(b.npcs).some((n) => n.name.split(' ').includes(whose));
  return person ? name : `the ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

/** A giver's reward that does not fit waits with them: the line names it and says what is short, so the player knows what to make room for. */
function refuseReward({ b, s }: Ctx, item: string): never {
  if (weightRoom(b, s, item) < 1) refuse(`Too heavy to take ${theThing(b, item)}. Lighten your load first.`);
  if (bagUsed(b, s) >= bagCapacity(b, s)) refuse(`Your bag is full: no room for ${theThing(b, item)}.`);
  refuse(`No room for ${theThing(b, item)}. Make room in your bag first.`);
}

const walkableCache = new WeakMap<Bundle, ReturnType<typeof makeWalkable>>();
const footTileCache = new WeakMap<Bundle, ReturnType<typeof makeWalkable>>();
export function walkableFor(bundle: Bundle, kitFeet = false) {
  const cache = kitFeet ? footTileCache : walkableCache;
  let fn = cache.get(bundle);
  if (!fn) {
    fn = makeWalkable(bundle, kitFeet);
    cache.set(bundle, fn);
  }
  return fn;
}

const stepRuleCache = new WeakMap<Bundle, ReturnType<typeof makeStepRule>>();
/** The height rule of a step (G68), built once per bundle: the one function walking, G56's BFS and the tools share. */
export function stepRuleFor(bundle: Bundle) {
  let fn = stepRuleCache.get(bundle);
  if (!fn) {
    fn = makeStepRule(bundle);
    stepRuleCache.set(bundle, fn);
  }
  return fn;
}

/** The shortest four-way path for a walk report. A report names tiles and may pass beside a kit foot inside a tile. */
export function walkDistance(bundle: Bundle, state: State, from: Tile, target: Tile, maxSteps: number): number | undefined {
  const validTile = (tile: Tile): boolean =>
    Array.isArray(tile) && tile.length === 2 && tile.every(Number.isSafeInteger);
  if (!validTile(from) || !validTile(target) || !Number.isSafeInteger(maxSteps) || maxSteps < 0) return undefined;
  const walkable = walkableFor(bundle, true);
  const stepOpen = stepRuleFor(bundle);
  if (!walkable(target[0], target[1], state.player)) return undefined;
  if (from[0] === target[0] && from[1] === target[1]) return 0;

  const side = 2 * maxSteps + 1;
  const minX = from[0] - maxSteps;
  const minY = from[1] - maxSteps;
  const key = (x: number, y: number): number => (y - minY) * side + (x - minX);
  const seen = new Set<number>([key(from[0], from[1])]);
  const queue: Array<{ x: number; y: number; steps: number }> = [{ x: from[0], y: from[1], steps: 0 }];
  const directions: readonly Tile[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!;
    if (current.steps >= maxSteps) continue;
    for (const [stepX, stepY] of directions) {
      const x = current.x + stepX;
      const y = current.y + stepY;
      if (x < minX || x > from[0] + maxSteps || y < minY || y > from[1] + maxSteps) continue;
      const nextKey = key(x, y);
      if (seen.has(nextKey) || !walkable(x, y, state.player) || !stepOpen(current.x, current.y, x, y)) continue;
      const steps = current.steps + 1;
      if (x === target[0] && y === target[1]) return steps;
      seen.add(nextKey);
      queue.push({ x, y, steps });
    }
  }
  return undefined;
}

/** A four-way step, in thousandths of a step: what a straight step costs the movement credit (G56). */
export const STEP_MILLI = 1000;
/** Two four-way steps that turn a corner are one diagonal step, `1414 / 1000`: the octile length of the walk (G56). */
export const DIAGONAL_PAIR_MILLI = 1414;

/**
 * What a reported walk costs, in thousandths of a step: the octile length of its four-way path (G56). A free walk
 * on a diagonal reports a staircase of single steps, and a step that turns off a single step still unpaired closes
 * a diagonal pair, which costs `DIAGONAL_PAIR_MILLI` for the two. `leg` is that unpaired step's direction, and the
 * answer carries the next one: `null` once a pair is closed, after a report of more than one step, or when there
 * is none. A report of several steps pairs as many as its two axes share. The reach is four-way and unchanged:
 * `undefined` when `walkDistance` finds no path.
 */
export function walkCharge(
  bundle: Bundle,
  state: State,
  from: Tile,
  target: Tile,
  maxSteps: number,
  leg: Tile | null,
): { milli: number; leg: Tile | null } | undefined {
  const steps = walkDistance(bundle, state, from, target, maxSteps);
  if (steps === undefined) return undefined;
  if (steps === 0) return { milli: 0, leg };
  const dx = target[0] - from[0];
  const dy = target[1] - from[1];
  if (steps === 1) {
    // a step across the unpaired one before it closes the pair: 1414 for the two, 1000 of it already paid
    if (leg !== null && leg[0] * dx + leg[1] * dy === 0) return { milli: DIAGONAL_PAIR_MILLI - STEP_MILLI, leg: null };
    return { milli: STEP_MILLI, leg: [dx, dy] };
  }
  const pairs = Math.min(Math.abs(dx), Math.abs(dy));
  return { milli: steps * STEP_MILLI - pairs * (2 * STEP_MILLI - DIAGONAL_PAIR_MILLI), leg: null };
}

interface Ctx {
  b: Bundle;
  s: State;
  tick: number;
  events: GameEvent[];
  /** the step plays a logged action again (`StepOptions.replay`) */
  replay?: boolean;
  /** something took health in this step: only then can zero health be a fall (G33) */
  hurt: boolean;
  /** the player fell in this step (G33) */
  fell: boolean;
  /** Start of active time to settle for the tile the player last reported. */
  fireSince?: number;
  /** the expedition visit whose last bell rang since the step before, and that bell: the world acts on the player as it stood at that bell (G49) */
  walkOut?: { expedition: string; bell: number };
}

/**
 * Whether an id of the action is a word every JavaScript object answers to ("constructor", "toString"): a table read by
 * it finds a function where the content has nothing, so it is refused before any table is read. A name is free text.
 */
function namesNothing(a: Action): boolean {
  return Object.entries(a).some(([field, v]) => field !== 'name' && typeof v === 'string' && v in Object.prototype);
}

/** Stamp a live gather with the growth rule it played. */
export function recordAction(bundle: Bundle, action: Action): Action {
  if (action.t !== 'gather') return action;
  if (resourceOf(bundle, action.node)?.growth_days !== undefined) return action.grow ? action : { ...action, grow: true };
  if (action.grow === undefined) return action;
  const { grow: _, ...gather } = action;
  return gather;
}

export function step(bundle: Bundle, state: State, action: Action, tick: number, options: StepOptions = {}): StepResult {
  if (!Number.isSafeInteger(tick) || tick < state.tick) return { ok: false, error: 'Time cannot run backwards.' };
  if (state.content !== bundle.tag) return { ok: false, error: 'This save belongs to different game content.' };
  if (namesNothing(action)) return { ok: false, error: 'There is nothing like that here.' };
  const ctx: Ctx = { b: bundle, s: structuredClone(state), tick, events: [], hurt: false, fell: false, replay: options.replay === true };
  ageBurntPlaces(bundle, ctx.s, tick);
  // Quest reads use the state's clock; advance the clone before an explicit or automatic turn-in reads it.
  ctx.s.tick = tick;
  ctx.s.player.fires ??= {};
  ctx.s.player.own ??= null;
  ctx.s.player.expeditions ??= {};
  ctx.s.player.bitten ??= [];
  const inactive = options.inactiveMs ?? 0;
  if (!Number.isSafeInteger(inactive) || inactive < 0 || inactive > tick - state.tick) {
    return { ok: false, error: 'Invalid inactive time.' };
  }
  ctx.fireSince = state.tick + inactive;
  if (inactive > 0) ctx.s.player.huntPausedMs = (ctx.s.player.huntPausedMs ?? 0) + inactive;
  // a save from before kernel 0.17 has searched nothing
  ctx.s.searched ??= {};
  try {
    spoilHuntStock(ctx);
    sweepPacks(ctx);
    settleStones(bundle, ctx.s.player, tick);
    trimFinds(ctx.s.player);
    ctx.walkOut = walkOutDue(ctx);
    firesOut(ctx, state.tick);
    // the valley's day turns at its dawn, before the action: the tally of the day that ended closes, and the nodes worked out are counted
    if (ctx.s.player.race !== '') for (const d of rollDay(bundle, ctx.s, state.tick)) ctx.events.push({ e: 'dawn', day: d.day, renewed: d.renewed });
    expireBranch(ctx);
    apply(ctx, action, options);
    douseInTown(ctx);
    autoQuests(ctx);
    expeditions(ctx);
    trimFinds(ctx.s.player);
    const p = ctx.s.player;
    if (p.race !== '' && flameAt(bundle, ctx.s, p.at, tick) !== undefined) {
      if (p.at[0] !== state.player.at[0] || p.at[1] !== state.player.at[1] || ctx.fell) { p.fireTouchRemainder = 0; delete p.fireTouchTold; }
      else p.fireTouchRemainder ??= 0;
    } else if (p.fireTouchRemainder !== undefined) {
      delete p.fireTouchRemainder;
      delete p.fireTouchTold;
    }
    settleTorches(ctx);
    tallyStep(bundle, state, ctx.s);
    if (ctx.s.player.race !== '') ctx.s.player.layout = bagLayout(bundle, ctx.s).layout;
    return { ok: true, state: ctx.s, events: ctx.events };
  } catch (err) {
    if (err instanceof Refusal) return { ok: false, error: err.message };
    throw err;
  }
}

/** Run a list of actions from a fresh state; stops at the first refusal. */
export function replay(
  bundle: Bundle,
  start: State,
  log: readonly { a: Action; tick: number; inactiveMs?: number }[],
  options: Pick<StepOptions, 'validateTravel'> = {},
): { state: State; events: GameEvent[]; error?: string; at?: number } {
  let state = start;
  const events: GameEvent[] = [];
  for (let i = 0; i < log.length; i++) {
    const entry = log[i]!;
    const r = step(bundle, state, entry.a, entry.tick, { ...options, inactiveMs: entry.inactiveMs, replay: true });
    if (!r.ok) return { state, events, error: r.error, at: i };
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

// ------------------------------------------------------------------ actions

function apply(ctx: Ctx, a: Action, options: StepOptions): void {
  const { s } = ctx;
  if (a.t === 'start') return start(ctx, a);
  if (s.player.race === '') refuse('Pick a character first.');
  // aboard, the boat is the world: the walk and the danger rules wait, and only the crossing's own acts are made (SEA_CROSSING section 3)
  if (s.player.aboard) {
    if (a.t === 'answer') return answer(ctx, a.choice);
    if (a.t !== 'sail' && a.t !== 'carve' && a.t !== 'eat') refuse('Not from the boat.');
    if (a.t !== 'carve' && ctx.tick < s.player.busyUntil) refuse('You are still busy.');
    if (a.t === 'sail') return sail(ctx);
    return perform(ctx, a);
  }
  if (a.t === 'sail' || a.t === 'answer') refuse('You are not on a boat.');
  // a sleeper does nothing before dawn, a position report included: nothing else may clear this, so a night is begun once and its allowance on the server's clock is spent once
  if (s.player.asleepUntil !== undefined && ctx.tick < s.player.asleepUntil && a.t !== 'carve') refuse('You are asleep.');
  // a position report and a carved name are not work: they go through while the player is busy
  if (a.t !== 'move' && a.t !== 'carve' && ctx.tick < s.player.busyUntil) refuse('You are still busy.');
  // both hands are occupied: nothing is done but walking, setting it down and throwing it
  if (carriedKind(ctx.b, s) !== undefined && a.t !== 'move' && a.t !== 'carve' && a.t !== 'setdown' && a.t !== 'throw') refuse('Both hands hold the stone. Set it down first.');
  if (a.t === 'move') return moveTo(ctx, a.at, options.validateTravel === true, a.gait);
  if (a.t === 'jump') return jump(ctx, a.at);
  // past an expedition's last bell the mist walks the player out first: the action is not made, and its tile is not read (G49)
  if (ctx.walkOut !== undefined) {
    arrive(ctx, s.player.at);
    return;
  }
  if (options.validateTravel) {
    checkTravel(ctx, tileOf(a, s.player.at));
    if (a.t === 'kindle') checkTravel(ctx, a.fire);
    if (a.t === 'lay') {
      const on = isTilePair(a.tile) ? layTile(s, a.tile) : a.tile;
      // the ring's tile may be shut to feet, and `lay` asks that it is beside her
      if (!(isTilePair(on) && isFireRing(ctx.b, on))) checkTravel(ctx, on);
    }
  }
  // wherever the action is made, the world acts on the player first; a fall ends the step and the action does not happen
  if (arrive(ctx, tileOf(a, s.player.at))) return;
  perform(ctx, a);
  // a camp part built under their feet makes this tile safe: the hunt and the outing end with it
  if (isSafe(ctx.b, s, s.player.at)) reachSafety(ctx);
  fallIfDown(ctx);
}

/** The tile an action says the player stands on, else the tile they were last on. */
function tileOf(a: Action, last: Tile): Tile {
  return 'at' in a && Array.isArray(a.at) && a.at.length === 2 && Number.isSafeInteger(a.at[0]) && Number.isSafeInteger(a.at[1]) ? a.at : last;
}

/**
 * Every action but a start or a move: no action may leave the bag holding more than its grid fits (DECISIONS.md,
 * 2026-10-23, 2026-12-09). A worn thing takes no place, so taking it off, swapping a bag for a smaller one or parting with
 * the bag on the back is refused while the rest would not fit.
 */
function perform(ctx: Ctx, a: Action): void {
  const { b, s } = ctx;
  const over = unplacedWith(b, s, {}) > 0;
  act(ctx, a);
  if (!over && unplacedWith(b, s, {}) > 0) refuse('Your bag has no room for that. Make room first.');
}

function act(ctx: Ctx, a: Action): void {
  if (ctx.s.player.fight != null && (a.t === 'craft' || a.t === 'kindle' || a.t === 'lay' || a.t === 'light' || a.t === 'restore')) refuse('Not during a fight.');
  switch (a.t) {
    case 'gather':
      return gather(ctx, a.node, a.at, !ctx.replay || a.grow === true);
    case 'dig':
      // a logged dig from format 1 may name a spot by its old source id
      return dig(ctx, ctx.b.instances[a.spot] ? a.spot : legacyNodeId(a.spot), a.at);
    case 'search':
      return search(ctx, a.spot, a.at);
    case 'sleep':
      return sleep(ctx, a.place, a.at);
    case 'take':
      return takeRows(ctx, a.spot, a.row, a.at);
    case 'set_snare':
      return setSnare(ctx, a.tile);
    case 'check_snare':
      return checkSnare(ctx, a.tile);
    case 'craft':
      return craft(ctx, a.recipe, a.at);
    case 'eat':
      return eat(ctx, a.item);
    case 'treat':
      return treat(ctx, a.npc, a.at);
    case 'feed':
      return feed(ctx, a.fire, a.item, a.at);
    case 'kindle':
      return kindle(ctx, a.fire, a.at);
    case 'lay':
      return lay(ctx, a.item, a.tile, a.at, a.lie);
    case 'unlay':
      return unlay(ctx, a.at);
    case 'light':
      return light(ctx, a.at);
    case 'buy':
      return buy(ctx, a.npc, a.item, a.qty, a.at);
    case 'sell':
      return sell(ctx, a.npc, a.item, a.qty, a.at);
    case 'restore':
      return restore(ctx, a.restore, a.at);
    case 'build':
      return build(ctx, a.camp, a.at);
    case 'accept':
      return accept(ctx, a.quest, a.at);
    case 'turnin':
      return turnIn(ctx, a.quest, a.at, true);
    case 'visit':
      return visit(ctx, a.slot, a.at);
    case 'learn':
      return learn(ctx, a.item);
    case 'carve':
      return carve(ctx, a.name);
    case 'spend':
      return spend(ctx, a.attr);
    case 'learn_node':
      return learnNode(ctx, a.node);
    case 'equip':
      return equip(ctx, a.node, a.slot);
    case 'unequip':
      return unequip(ctx, a.slot);
    case 'wear':
      return wear(ctx, a.item, a.slot);
    case 'unwear':
      return unwear(ctx, a.slot, a.look === true);
    case 'drop':
      return drop(ctx, a.item, a.qty);
    case 'arrange':
      return arrange(ctx, a.from, a.to);
    case 'sort':
      return sortBag(ctx);
    case 'quick':
      return placeQuick(ctx, a.place, a.item);
    case 'pickup':
      return pickUp(ctx, a.item, a.qty);
    case 'takepack':
      return takePack(ctx, a.pack, a.at);
    case 'takepackitem':
      if (!Number.isSafeInteger(a.index) || a.index < 0) refuse('There is nothing like that here.');
      return takePack(ctx, a.pack, a.at, a.index);
    case 'lift': {
      const kind = a.kind ?? ('size' in a ? legacyStoneKind(a.size) : undefined);
      if (kind === undefined) refuse('That cannot be lifted.');
      return lift(ctx, kind, a.qty);
    }
    case 'setdown':
      return setDown(ctx);
    case 'push':
      return pushLoose(ctx, a.kind, a.target);
    case 'throw':
      return throwLoose(ctx, a.aim, a.kind, a.power, a.prey, a.stands);
    case 'dress':
      return dress(ctx, a.carcass, a.at);
    case 'board':
      return board(ctx, a.passage, a.at);
    default:
      refuse('Unknown action.');
  }
}

function checkName(name: string): void {
  if (!/^[A-Za-z0-9 _-]{1,16}$/.test(name) || name.trim() === '') {
    refuse('A name is 1 to 16 letters, digits, spaces, "_" or "-".');
  }
}

/** Sets the name of a character that has none yet; a name already set is kept. */
function carve(ctx: Ctx, name: string): void {
  const p = ctx.s.player;
  if (p.name !== '') refuse('The name is already carved.');
  checkName(name);
  p.name = name.trim();
}

/**
 * The wake pocket the world's seed draws for a new game (DECISIONS.md, 2026-10-22): one of the
 * bundle's pockets, by id order, never chosen and never the race's. '' when the content has none.
 */
export function wakePocket(bundle: Bundle, seed: Seed): string {
  const ids = Object.keys(bundle.pockets).sort();
  if (ids.length === 0) return '';
  return ids[idiv(drawBasisPoints(seed, 'pocket', 0) * ids.length, 10_000)]!;
}

/**
 * The placed spots that lay a pocket's tools on the ground by its wake: a spot of that pocket that
 * asks no tool and finds nothing but the pocket's ground items. A pocket's own task spot (a glint, a
 * slid bank) is not one of them, even when it asks no tool.
 */
export function groundSpots(bundle: Bundle, pocketId: string): string[] {
  const ground = new Set((bundle.pockets[pocketId]?.ground ?? []).map((k) => k.item));
  return Object.entries(bundle.instances)
    .filter(([, inst]) => {
      const t = inst.kind === 'treasure' ? bundle.treasures[inst.source] : undefined;
      return t !== undefined && t.pocket === pocketId && t.tool === undefined && t.finds.every((f) => ground.has(f.item));
    })
    .map(([id]) => id)
    .sort();
}

function start(ctx: Ctx, a: Extract<Action, { t: 'start' }>): void {
  const { b, s } = ctx;
  if (s.player.race !== '') refuse('The character is already chosen.');
  // a format 1 start names a starter: it becomes the race and the pocket that starter turned into, with its old profile and kit, so a logged game replays as it played
  const legacy = a.race === undefined && a.starter !== undefined ? LEGACY_STARTERS[a.starter] : undefined;
  const raceId = a.race ?? legacy?.race ?? '';
  const race = b.races[raceId];
  if (!race) refuse('Unknown character.');
  let look = a.look ?? 0;
  if (legacy && look === 1 && !race.sprite_alt) look = 0;
  if (look !== 0 && !(look === 1 && race.sprite_alt)) refuse('Unknown look.');
  const pocketId = legacy?.pocket ?? wakePocket(b, s.seed);
  const pocket = b.pockets[pocketId];
  if (!pocket) refuse('There is nowhere to wake.');
  // an empty name is allowed: the player carves it at the bridge's stone (carve)
  const name = a.name ?? '';
  if (name.trim() !== '') checkName(name);
  s.player.name = name.trim();
  s.player.race = raceId;
  s.player.pocket = pocketId;
  s.player.look = look;
  s.player.attrs = legacy ? { ...legacy.attrs } : { ...race.attributes };
  // the wake tile first: the grade of the world under it counts in the health cap below
  s.player.at = [pocket.wake.x, pocket.wake.y];
  // the starting gold is a bound balance beside the purse, not purse gold (DECISIONS.md, 2026-10-10)
  s.player.boundGold = b.params.starting_gold_mg;
  if (b.params.starting_gold_mg > 0) s.ledger.minted += b.params.starting_gold_mg;
  s.player.hp = hpCap(b, s);
  s.player.movedAt = ctx.tick;
  s.player.recipes = startRecipes(b);
  // the race's outfit is worn from the first morning, its looks too (a piece on the body takes no cell of the bag);
  // the pocket's tools lie on the ground by the wake tile (its own spots), never in the bag
  // a format 1 starter carried only its kit (its pocket's tools, now in the bag, their spots spent) and no race outfit, so a logged game rolls as it did
  const firstMorning = legacy ? [...pocket.ground] : [...(race.outfit ?? [])];
  if (legacy) for (const id of groundSpots(b, pocketId)) s.nodes[id] = { readyAt: 0, draws: 1 };
  for (const stack of firstMorning) addItem(ctx, stack.item, stack.qty);
  for (const stack of firstMorning) {
    const w = b.items[stack.item]?.wear;
    const layer = w?.look === true ? s.player.looks : s.player.worn;
    if (w && (s.player.bag[stack.item] ?? 0) > 0 && !Object.values(layer).includes(stack.item)) wear(ctx, stack.item, undefined);
  }
  // after the outfit: what is worn from the first morning takes no place
  if (a.places) s.player.quick = emptyPlaces();
}

/** The tile a node or a dig spot is worked on. One the map moved stands on its old tiles too, for a logged action only (`map.moved_nodes`): a live one reaches it where it stands now. */
function stoodAt(ctx: Ctx, id: string, inst: { x: number; y: number }, at: Tile): Rect {
  const was = ctx.replay === true && Array.isArray(at) ? ctx.b.map.moved_nodes?.find((m) => m.id === id && near(at, { x: m.x, y: m.y, w: 1, h: 1 })) : undefined;
  const { x, y } = was ?? inst;
  return { x, y, w: 1, h: 1 };
}

/** The tile a character is met on. One the map moved is met on their old tiles too, for a logged action only (`map.moved_people`): a live one finds them where they stand now. */
function metAt(ctx: Ctx, npcId: string, tile: Tile, at: Tile): Rect {
  const was = ctx.replay === true && Array.isArray(at) ? ctx.b.map.moved_people?.find((m) => m.npc === npcId && near(at, { x: m.x, y: m.y, w: 1, h: 1 })) : undefined;
  const [x, y] = was ? [was.x, was.y] : tile;
  return { x, y, w: 1, h: 1 };
}

/** The tile of a home's door, by the same rule (`map.moved_people`, `door`). */
function doorAt(ctx: Ctx, npcId: string, door: readonly [number, number], at: Tile): Rect {
  const was = ctx.replay === true && Array.isArray(at) ? ctx.b.map.moved_people?.find((m) => m.npc === npcId && m.door !== undefined && near(at, { x: m.door[0], y: m.door[1], w: 1, h: 1 })) : undefined;
  const [x, y] = was?.door ?? door;
  return { x, y, w: 1, h: 1 };
}

function gather(ctx: Ctx, nodeId: string, at: Tile, useGrowth: boolean): void {
  const { b, s } = ctx;
  // a placed node, or one a reaction makes appear beside it (docs/design/REACTIONS.md)
  const inst = placedAt(b, nodeId);
  if (!inst || inst.kind !== 'resource') refuse('There is nothing to gather here.');
  const r = resourceOf(b, nodeId)!;
  checkAt(ctx, at, stoodAt(ctx, nodeId, inst, at));
  const waits = nodeWait(b, s, r);
  if (waits !== undefined) refuse(waits);
  const appear = appearSlot(b, nodeId);
  if (appear && !reactionHolds(b, s, appear.reaction, appear.parent, ctx.tick)) refuse('Nothing is there now.');
  // the waits on its respawn are read before the gather changes the node
  const wait = waitPermille(b, s, nodeId, ctx.tick);
  const node = s.nodes[nodeId] ?? { readyAt: 0, draws: 0 };
  const growing = useGrowth && r.growth_days !== undefined && (!node.taken || node.harvestYield !== undefined);
  const stock = growing ? nodeYield(r, node, ctx.tick) : ctx.tick >= node.readyAt ? r.yield : 0;
  if (stock === 0) refuse(growing && node.regrowFrom !== undefined ? TOO_YOUNG : 'It has not grown back yet.');
  if (r.hours && !inHours(hourOf(b, ctx.tick), r.hours)) {
    refuse(`It can only be gathered between ${r.hours[0]}:00 and ${r.hours[1]}:00.`);
  }
  const verb = nodeVerb(r);
  if (verbLevel(b, s, verb) < r.level) refuse(`Needs ${b.professions[b.verbs[verb]]?.name ?? 'gathering'} level ${r.level}.`);
  const tool = r.tool ? requireTool(ctx, r.tool) : undefined;
  // a mined node takes bare hands, and a pick or a hammer in the bag breaks it faster (the best one; it wears as any tool)
  const helper = !r.tool && r.work === 'mine' ? bestTool(ctx, MINE_TOOLS) : undefined;
  if (placeRoom(b, s, r.output) < 1) refuseRoom(ctx, [r.output]);
  if (weightRoom(b, s, r.output) < 1) refuse(TOO_HEAVY);

  // the node's whole time, split into one share per unit of a full one: worked to the end it costs what it always did (D2), and a young tree's few logs cost only their own
  const total = gatherMs(b, s, r, tool ?? helper);
  const done = node.taken ?? 0;
  const ms = unitShare(total, r.yield, done);
  take(ctx, r.output, 1);
  if (r.find) sideFind(ctx, nodeId, node, r.find);
  const last = done + 1 >= stock;
  if (last) {
    // the node is worked out: the tool wears once for the whole node, and the respawn starts
    if (tool) wearTool(ctx, tool);
    if (helper) wearTool(ctx, helper);
    const from = ctx.tick + ms;
    const span = growing ? resourceGrowthMs(b.params, r) : r.respawn_ms;
    node.readyAt = from + mulDiv(span, wait, 1000);
    if (growing) node.regrowFrom = from;
    else delete node.regrowFrom;
    delete node.taken;
    delete node.harvestYield;
  } else {
    node.taken = done + 1;
    if (growing) node.harvestYield = stock;
  }
  s.nodes[nodeId] = node;
  busy(ctx, 'gather', ms, tool ?? helper);
  gainXp(ctx, verb, unitShare(r.active_ms, r.yield, done));
}

/** The node's rare find, rolled once a unit after the unit itself is taken: one draw every time, so the order is fixed (R4). */
function sideFind(ctx: Ctx, nodeId: string, node: NodeState, find: NonNullable<ResourceDef['find']>): void {
  const { b, s } = ctx;
  const roll = drawBasisPoints(s.seed, nodeId, node.draws);
  node.draws += 1;
  const bp = sideFindBp(find.chance_bp, rarityRank(b.items[find.item]?.rarity ?? 'common'), rareFindPermille(b, s), b.params.find_chance_max_bp);
  const { found, dry } = rollSideFind(roll, bp, s.player.dry ?? 0, b.params.first_find_acts);
  s.player.dry = dry;
  // no room for it: it lies at the feet, as a dig's find does
  if (found && take(ctx, find.item, 1, true) < 1) {
    layRest(ctx, find.item, 1);
    markFinds(ctx, find.item, 1);
  }
}

/** Whether a dig's find is a recipe scrap of a recipe the player already knows or carries (DECISIONS.md, 2026-10-10: a dig draws only among recipes neither known nor carried). */
function scrapKnownOrCarried(b: Bundle, s: State, itemId: string): boolean {
  const unlocks = b.items[itemId]?.fragment?.unlocks;
  if (!unlocks) return false;
  if (s.player.recipes.includes(unlocks)) return true;
  for (const id of Object.keys(s.player.bag)) {
    if ((s.player.bag[id] ?? 0) > 0 && b.items[id]?.fragment?.unlocks === unlocks) return true;
  }
  return false;
}

/** Whether a hand-size thing is taken with no wait under this state's rules (a log from an older kernel plays with the wait it had). */
function takenAtOnce(s: State): boolean {
  return !kernelBefore(s.kernel, TAKEN_AT_ONCE_KERNEL);
}

function dig(ctx: Ctx, spotId: string, at: Tile): void {
  const { b, s } = ctx;
  const inst = b.instances[spotId];
  if (!inst || inst.kind !== 'treasure') refuse('There is nothing to dig here.');
  const d = b.treasures[inst.source]!;
  if (d.pocket !== undefined && d.pocket !== s.player.pocket) refuse('There is nothing to dig here.');
  checkAt(ctx, at, stoodAt(ctx, spotId, inst, at));
  const wait = waitPermille(b, s, spotId, ctx.tick);
  const node = s.nodes[spotId] ?? { readyAt: 0, draws: 0 };
  if (!spotOpen(b, s, spotId)) refuse('There is nothing more here.');
  if (ctx.tick < node.readyAt) refuse('This spot was dug up recently.');
  if (verbLevel(b, s, 'dig') < d.level) refuse(`Needs ${b.professions[b.verbs.dig]?.name ?? 'digging'} level ${d.level}.`);
  // a find picked up by hand asks for no tool and wears none
  const tool = d.tool ? requireTool(ctx, d.tool) : undefined;
  // full means no find of this spot still fits: a stack with room left takes one more
  if (d.finds.every((f) => placeRoom(b, s, f.item) < 1)) refuseRoom(ctx, d.tool ? [] : d.finds.map((f) => f.item)); // what lies buried is not named before it is dug
  if (loadWeight(b, s) >= loadMax(b, s)) refuse(TOO_HEAVY);

  const ms = digMs(b, s, d, tool);
  // luck and the rare-find technique raise only rare and legendary chances, inside the power cap
  const luck = rareFindPermille(b, s);
  const roll = drawBasisPoints(s.seed, spotId, node.draws);
  node.draws += 1;
  // a pocket's own spot always gives its one find: no start ends at a wall
  let found: string | undefined = d.pocket !== undefined ? d.finds[0]?.item : undefined;
  if (found === undefined) {
    // a dig draws only among recipes neither known nor carried (DECISIONS.md, 2026-10-10): a scrap of a recipe the
    // player knows or already carries is left out, and its chance is given back to the rows that stay, so a known
    // scrap becomes an ordinary find rather than nothing (with none left, the dig gives its other rows).
    const rows: { item: string; bp: number }[] = [];
    let total = 0;
    for (const f of d.finds) {
      let bp = f.chance_pct * 100;
      if (rarityRank(b.items[f.item]?.rarity ?? 'common') >= 2) bp = mulDiv(bp, luck, 1000);
      total += bp;
      if (scrapKnownOrCarried(b, s, f.item)) continue;
      rows.push({ item: f.item, bp });
    }
    const eligible = rows.reduce((n, r) => n + r.bp, 0);
    let edge = 0;
    for (const r of rows) {
      const bp = eligible === 0 ? 0 : mulDiv(r.bp, total, eligible);
      edge = Math.min(10_000, edge + bp);
      if (roll < edge) {
        found = r.item;
        break;
      }
    }
  }
  // the spot opens when any of its finds fits, so the one drawn may not: it lies at the feet, as a dressed animal's goods do
  if (found && take(ctx, found, 1, true) < 1) {
    layRest(ctx, found, 1);
    markFinds(ctx, found, 1, d.pocket === undefined ? [] : [{ spot: spotId, item: found }]);
  } else if (found && d.pocket !== undefined) tookOnce(ctx, spotId, found);
  if (!found) ctx.events.push({ e: 'nothing', verb: 'dig' });
  if (tool) wearTool(ctx, tool);
  node.readyAt = ctx.tick + ms + mulDiv(d.respawn_ms, wait, 1000);
  s.nodes[spotId] = node;
  // a find that only has to be picked up is in the hand at once; a dig keeps its work
  if (d.tool || !takenAtOnce(s)) busy(ctx, 'dig', ms);
  gainXp(ctx, 'dig', d.active_ms);
  solveRiddles(ctx, { kind: 'dig', treasure: inst.source });
}

/**
 * The searchable an id names and where it hangs; the player must stand beside it. A prop's is searched beside the prop. A home's (a desk in a
 * character's room, DECISIONS 2026-12-21) is searched from the step of that home's door, and only while the home's `when` holds (the key a
 * quest gave): the room is a client scene and the session keeps her on the doorstep, so the step is the one place she can be.
 */
function searchableAt(ctx: Ctx, spotId: string, at: Tile): SearchDef {
  const def = ctx.b.searchables[spotId];
  if (!def) refuse('There is nothing to search here.');
  const { prop: propId, home: homeId } = def.place;
  if (propId !== undefined) {
    const prop = ctx.b.map.props.find((p) => p.id === propId);
    if (!prop) refuse('There is nothing to search here.');
    // one the map moved is searched from its old tiles too, for a logged action only
    const was = ctx.replay === true && Array.isArray(at) ? ctx.b.map.moved_props?.find((m) => m.id === propId && near(at, { x: m.x, y: m.y, w: prop.w, h: prop.h })) : undefined;
    checkAt(ctx, at, was ? { x: was.x, y: was.y, w: prop.w, h: prop.h } : prop);
    return def;
  }
  const home = homeId === undefined ? undefined : ctx.b.npcs[homeId]?.home;
  if (!home) refuse('There is nothing to search here.');
  if (home.when && !holds(ctx.b, ctx.s, home.when, ctx.tick)) refuse(home.locked ?? 'It is locked.');
  checkAt(ctx, at, doorAt(ctx, homeId!, home.door, at));
  return def;
}

/** The hour a bed takes a sleeper from: the dusk ramp, an hour before the dark (G16). */
export const BED_FROM_HOUR = 19;

/** When a sleeper who lies down at `tick` wakes: the next 05:00 (the night's dawn), or undefined by day, when no bed is given. */
export function sleepUntil(bundle: Bundle, tick: number): number | undefined {
  if (!isNight(bundle, tick) && hourOf(bundle, tick) < BED_FROM_HOUR) return undefined;
  return nightEnds(bundle, nightFalls(bundle, tick));
}

/**
 * A night in a character's bed (G16: a valley's day ends when the player sleeps; G32: a night's sleep gives health back). The night is the
 * sleeper's own: the step sets nothing but their health, `busyUntil`, `asleepUntil` and their hunt clock, so no other player's time moves with it.
 * It is not skipped for the world: a fire left burning eats its wood (G48) and hunger runs (G32). The one clock paused is the hunt clock, by the
 * whole night at once: a catch or a snare does not spoil asleep (DECISIONS 2026-10-10, G28). Every action but a carved name is refused until dawn
 * (`asleepUntil`), so no step reads the hunt clock while it stands the night behind.
 */
function sleep(ctx: Ctx, placeId: string, at: Tile): void {
  const { b, s } = ctx;
  const home = b.npcs[placeId]?.home;
  if (!home?.bed) refuse('There is no bed here.');
  if (home.when && !holds(b, s, home.when, ctx.tick)) refuse(home.locked ?? 'It is locked.');
  checkAt(ctx, at, doorAt(ctx, placeId, home.door, at));
  const until = sleepUntil(b, ctx.tick);
  if (until === undefined) refuse('The bed is for the night. Come back at dusk.');
  if (!isSafe(b, s, s.player.at)) refuse('Nobody sleeps here: it is not safe.');
  s.player.hp = hpCap(b, s);
  s.player.busyUntil = until;
  s.player.asleepUntil = until;
  s.player.huntPausedMs = (s.player.huntPausedMs ?? 0) + (until - ctx.tick);
  ctx.events.push({ e: 'sleep', place: placeId, until });
}

/**
 * Look inside a searchable (SEARCH.md rules 2-5). After each dawn its rows are drawn once, each on its own from
 * f(seed, searchable and item, dawn), so the same day shows the same contents however often it is opened. Rare and
 * legendary rows are tilted by the multiplier of a dig's rare finds; common rows are not. Nothing is drawn while
 * the day's rows stand, even when they were all taken, so a searchable never refills before the next dawn; one that
 * comes `once` never does.
 */
function search(ctx: Ctx, spotId: string, at: Tile): void {
  const { b, s } = ctx;
  const def = searchableAt(ctx, spotId, at);
  const dawn = searchDawn(b, ctx.tick);
  const book = (s.searched ??= {});
  let held: SearchState | undefined = book[spotId];
  if (!searchStands(def, held, dawn)) {
    const luck = rareFindPermille(b, s);
    const rows: string[] = [];
    for (const row of def.rows) {
      let bp = row.chance_pct * 100;
      if (rarityRank(b.items[row.item]?.rarity ?? 'common') >= 2) bp = Math.min(10_000, mulDiv(bp, luck, 1000));
      if (drawBasisPoints(s.seed, `search:${spotId}:${row.item}`, dawn) < bp) rows.push(row.item);
    }
    held = def.once ? { dawn, rows, once: true } : { dawn, rows };
    book[spotId] = held;
  }
  ctx.events.push({ e: 'search', spot: spotId, rows: [...held.rows] });
}

/**
 * Move one row (or, with no `row`, every row) of a searched searchable into the bag. What does not fit stays inside
 * and is told once as a full bag; with no room at all the answer is the dig's (`refuseRoom`), and with room but no strength left it is the weight's.
 */
function takeRows(ctx: Ctx, spotId: string, row: number | undefined, at: Tile): void {
  const { b, s } = ctx;
  const def = searchableAt(ctx, spotId, at);
  const held = s.searched?.[spotId];
  if (!searchStands(def, held, searchDawn(b, ctx.tick)) || held.rows.length === 0) refuse('There is nothing to take.');
  if (row !== undefined && (!Number.isSafeInteger(row) || row < 0 || row >= held.rows.length)) refuse('That is not here.');
  // a row fits while its kind has a place and its weight stays under the edge, asked again after each take
  const fits = (item: string) => Math.min(placeRoom(b, s, item), weightRoom(b, s, item)) > 0;
  const asked = held.rows.filter((_, i) => row === undefined || i === row);
  if (!asked.some(fits)) {
    if (asked.some((item) => placeRoom(b, s, item) > 0)) refuse(TOO_HEAVY);
    refuseRoom(ctx, asked);
  }
  const kept: string[] = [];
  const left: Record<string, number> = {};
  held.rows.forEach((item, i) => {
    if (row !== undefined && i !== row) return void kept.push(item);
    if (fits(item)) {
      if (take(ctx, item, 1) > 0 && held.once) tookOnce(ctx, spotId, item);
    } else {
      kept.push(item);
      left[item] = (left[item] ?? 0) + 1;
    }
  });
  held.rows = kept;
  for (const item of Object.keys(left).sort()) ctx.events.push({ e: 'bag_full', item, qty: left[item]! });
}

function craft(ctx: Ctx, recipeId: string, at: Tile): void {
  const { b, s } = ctx;
  const c = b.recipes[recipeId];
  if (!c) refuse('Unknown recipe.');
  if (!s.player.recipes.includes(recipeId) || !recipeOpen(b, c)) refuse('You do not know this recipe yet.');
  const built = Object.keys(b.camps)
    .sort()
    .filter((id) => s.player.camp.includes(id) && b.camps[id]!.provides === c.station);
  if (built.length === 0) refuse(c.station === 'fire' ? 'You need a campfire to cook.' : `You need a ${c.station}.`);
  const tier = recipeTier(b, c);
  const fit = built.filter((id) => (b.camps[id]!.tier ?? 1) >= tier);
  if (fit.length === 0) refuse(`This needs a ${c.station} of tier ${tier}.`);
  // two parts can work one station from different spots: the one the player stands at does the craft
  const spot = (id: string): Rect | undefined => {
    const t = campTile(b, b.camps[id]!.slot);
    return t ? { x: t[0], y: t[1], w: 1, h: 1 } : undefined;
  };
  const station =
    fit.find((id) => {
      const r = spot(id);
      return r !== undefined && Array.isArray(at) && near(at, r);
    }) ?? fit[0]!;
  const tile = spot(station);
  if (!tile) refuse('The camp is missing from the map.');
  checkAt(ctx, at, tile);
  // no level wall (CR-17): below the recipe's level the chance falls, and only the station refuses
  const profession = recipeProfession(b, c);
  for (const input of c.inputs) {
    if ((s.player.bag[input.item] ?? 0) < input.qty) refuse(`You need ${input.qty} ${b.items[input.item]?.name ?? input.item}.`);
  }
  // the bag must hold what either outcome leaves
  const miss = missOutcome(b, c);
  const leftNow = unplacedWith(b, s, {});
  const outcome = (out: readonly { item: string; qty: number }[]): number => {
    const delta: Record<string, number> = {};
    for (const i of c.inputs) delta[i.item] = (delta[i.item] ?? 0) - i.qty;
    for (const o of out) delta[o.item] = (delta[o.item] ?? 0) + o.qty;
    return unplacedWith(b, s, delta);
  };
  const after = Math.max(outcome(c.outputs), outcome(miss.keep));
  if (after > leftNow) refuse('Your bag is too full for what this makes.');
  // and the weight: what either outcome adds must stay under the most the player carries
  const inWeight = c.inputs.reduce((n, i) => n + i.qty * itemWeight(b, i.item), 0);
  const heavier = Math.max(
    c.outputs.reduce((n, o) => n + o.qty * itemWeight(b, o.item), 0) - inWeight,
    miss.keep.reduce((n, k, i) => n + k.qty * itemWeight(b, c.inputs[i]?.item ?? ''), 0) - inWeight,
  );
  if (heavier > 0 && loadWeight(b, s) + heavier > loadMax(b, s)) refuse('What this makes would be too heavy to carry.');

  const ms = duration(ctx, c.active_ms, speedPermille(ctx, 10 * effectValue(b, s, 'craft_speed_pct', profession, c.family)));
  // one draw per try of this recipe (rule R4); a sure craft takes its turn of the counter too
  const chance = craftChanceBp(b, s, recipeId);
  const tries = s.player.tries[recipeId] ?? 0;
  s.player.tries[recipeId] = tries + 1;
  if (chance >= 10_000 || drawBasisPoints(s.seed, `craft:${recipeId}`, tries) < chance) {
    for (const input of c.inputs) removeItem(ctx, input.item, input.qty);
    for (const out of c.outputs) addItem(ctx, out.item, out.qty);
    s.player.made[recipeId] = (s.player.made[recipeId] ?? 0) + 1;
  } else {
    ctx.events.push({ e: 'miss', recipe: recipeId });
    c.inputs.forEach((input, i) => {
      const lost = input.qty - (miss.keep[i]?.qty ?? 0);
      if (lost > 0) removeItem(ctx, input.item, lost);
    });
  }
  busy(ctx, 'craft', ms);
  // effort is never wasted (pillar 5): a miss trains as much as a success
  gainProfessionXp(ctx, profession, c.active_ms);
}

function eat(ctx: Ctx, itemId: string): void {
  const { b, s } = ctx;
  if (!b.items[itemId]?.food) refuse('That is not something to eat.');
  if ((s.player.bag[itemId] ?? 0) < 1) refuse('You do not have that.');
  checkHungry(ctx, itemId);
  removeItem(ctx, itemId, 1);
  swallow(ctx, itemId);
}

/** Only a food that does nothing but good can be too much; a bad fruit is eaten full or not. */
function checkHungry(ctx: Ctx, itemId: string): void {
  const { b, s } = ctx;
  if ((b.items[itemId]!.food!.hurt ?? 0) === 0 && s.player.hp >= hpCap(b, s)) refuse('You are full.');
}

/** What one of a food does to the body, wherever it came from. */
function swallow(ctx: Ctx, itemId: string): void {
  const { b, s } = ctx;
  const item = b.items[itemId]!;
  const food = item.food!;
  // a hearty eater gets more from a meal, not from a bandage; a body with nothing to digest gets less from food, never from a bandage (2026-10-23)
  const meal = item.kind === 'food';
  const fill = mulDiv(
    mulDiv(food.satiety * 1000, 100 + (meal ? effectValue(b, s, 'meal_fill_pct') : 0), 100),
    meal ? foodFillPermille(b, s) : 1000,
    1000,
  );
  s.player.hp = Math.min(hpCap(b, s), s.player.hp + fill);
  ctx.events.push({ e: 'eat', item: itemId, hp: s.player.hp });
  const hurts = food.hurt ?? 0;
  if (hurts > 0) hurt(ctx, hurts * 1000, 'food');
}

/** The one free dish of a character, once for each player: eaten where it is given, so nothing enters the bag and no gold moves. */
function treat(ctx: Ctx, npcId: string, at: Tile): void {
  const { b, s } = ctx;
  const gift = b.npcs[npcId]?.treat;
  const tile = npcTile(b, npcId);
  if (!gift || !tile) refuse('Nobody offers that.');
  checkAt(ctx, at, metAt(ctx, npcId, tile, at));
  if (s.player.treated?.includes(npcId)) refuse('You already had that.');
  // full, the offer is kept: it is not spent on a body that needs nothing
  checkHungry(ctx, gift.item);
  s.player.treated = [...(s.player.treated ?? []), npcId].sort();
  swallow(ctx, gift.item);
}

function feed(ctx: Ctx, fireId: string, itemId: string, at: Tile): void {
  const { b, s, tick } = ctx;
  if (itemId === BURNING_BRANCH && !kernelBefore(s.kernel, TOWN_TORCH_KERNEL) && isTorch(b, itemId)) {
    const fire = branchFire(b, s, fireId, tick);
    if (!fire) refuse('There is no fire there to take a branch from.');
    checkTorchSource(ctx, fireId, fire, at);
    if (!fire.burns) refuse('The fire is out.');
    takeBurningBranch(ctx, tick + 50_000);
    if (fire.hoop) ctx.events.push({ e: 'torch_taken', hoop: fireId });
    return;
  }
  if (isTorch(b, itemId)) return lightTorch(ctx, fireId, itemId, at);
  const own = fireId === OWN_FIRE ? s.player.own : null;
  // Old logs could feed a cold fire at any age. Keep those actions playable.
  const oldFeed = ctx.replay && own && !pileOn(s, own.at);
  if (fireId === OWN_FIRE && !ownFireTakesWood(b, s, tick) && !oldFeed) refuse('There is no fire there.');
  const prop = fireId === OWN_FIRE ? undefined : mapFire(b, fireId, ctx.replay === true);
  if (own === null && !prop) refuse('There is no fire there.');
  checkAt(ctx, at, own === null ? prop! : { x: own.at[0], y: own.at[1], w: 1, h: 1 });
  if (!burnsAsWood(b, itemId)) refuse('That is not wood.');
  if ((s.player.bag[itemId] ?? 0) < 1) refuse('You do not have any.');
  // a log goes in whole or not at all: a fire with less than a log's room under its cap refuses it
  if (nextLogAt(b, s, fireId, tick) > tick) refuse('The fire is already full.');
  const burning = fireBurns(s, fireId, tick);
  const current = fireOf(s, fireId);
  const log = logMsOf(b, s, fireId);
  const next: FireState = burning ? { ...current!, until: current!.until + log } : { lit: tick, until: tick + log };
  // the player's own fire is kept where it stands and with the log it was kindled with, burning or not
  if (own !== null) Object.assign(next, { at: own.at, log: own.log, ...(own.lie && { lie: own.lie }) });
  // lit again by day after a night it kept: the new burn carries that night's dawn, so the vigil still holds until the next dusk
  if (!burning && tendHolds(b, s, fireId, tick)) next.kept = nightEnds(b, lastDusk(b, tick));
  removeItem(ctx, itemId, 1);
  if (own !== null) {
    clearBurntPlace(s.player, own.at);
    s.player.own = next as OwnFire;
  }
  else s.player.fires[fireId] = next;
  ctx.events.push({ e: 'fire', id: fireId, until: next.until });
}

/**
 * The player's own fire (G30; DECISIONS.md, 2026-10-19): built on a free tile beside them, outside the town and every
 * slot, never during a hunt and never where a predator's round watches the ground it would make safe, so it is a stay
 * the player plans and never a way out. Every refusal comes before the logs leave the bag. One stands at a time:
 * kindling another puts the first out and takes its place, carrying a night the first had kept (G48, as a relit
 * fire does). A log of it lasts `fire.log_ms` shortened by the danger of its ground, fixed here so the rest stays whole numbers.
 */
function kindle(ctx: Ctx, fire: Tile, at: Tile): void {
  const { b, s } = ctx;
  const camp = b.camps[KINDLE_FROM];
  if (!camp) refuse('There is nothing to kindle a fire with.');
  if (!isTilePair(fire)) refuse('Where would the fire go?');
  checkAt(ctx, at, { x: fire[0], y: fire[1], w: 1, h: 1 });
  const why = noFireAt(b, s, fire, at);
  if (why) refuse(NO_FIRE[why]);
  if (pileOn(s, fire)) refuse(NO_FIRE.taken);
  for (const input of camp.inputs) {
    if ((s.player.bag[input.item] ?? 0) < input.qty) refuse(`You need ${input.qty} ${b.items[input.item]?.name ?? input.item}.`);
  }
  const ms = duration(ctx, camp.active_ms, 1000);
  for (const input of camp.inputs) removeItem(ctx, input.item, input.qty);
  burnOwn(ctx, fire, ms);
}

/** The player's own fire takes on `fire`, its logs already paid. */
function burnOwn(ctx: Ctx, fire: Tile, ms: number, lie?: LogLie[]): void {
  const { b, s, tick } = ctx;
  const log = mulDiv(b.params.fire.log_ms, 100, 100 + b.params.fire.burn_pct_per_d * dangerAt(b, fire));
  const next: OwnFire = { at: [fire[0], fire[1]], lit: tick, until: tick + log, log, ...(lie && { lie }) };
  // a night the fire it replaces had kept stays kept until the next dusk: moving the fire by day does not undo it
  if (tendHolds(b, s, OWN_FIRE, tick)) next.kept = nightEnds(b, lastDusk(b, tick));
  const old = s.player.own;
  if (old && old.until > tick && groundKey(old.at) !== groundKey(fire)) leaveBurntPlace(s.player, old, tick);
  clearBurntPlace(s.player, fire);
  s.player.own = next;
  ctx.events.push({ e: 'fire', id: OWN_FIRE, until: next.until });
  busy(ctx, 'kindle', ms);
}

function isTilePair(tile: unknown): tile is Tile {
  return Array.isArray(tile) && tile.length === 2 && tile.every(Number.isSafeInteger);
}

function pileOn(s: State, tile: readonly [number, number]): boolean {
  const pile = s.player.pile;
  return pile !== undefined && pile.at[0] === tile[0] && pile.at[1] === tile[1];
}

/** Where a log for `tile` comes to lie: on the pile when that is the tile or next to it, else on the tile itself. */
function layTile(s: State, tile: Tile): Tile {
  const at = s.player.pile?.at;
  return at && Math.max(Math.abs(at[0] - tile[0]), Math.abs(at[1] - tile[1])) <= 1 ? [at[0], at[1]] : [tile[0], tile[1]];
}

/**
 * Lay one log from the bag on `tile`, beside the player (DECISIONS.md, 2026-12-30). There is one pile: a log for its tile
 * or one next to it joins it, from beside the pile, and one for anywhere else is refused. Every refusal comes before the log leaves the bag.
 */
function lay(ctx: Ctx, itemId: string, tile: Tile, at: Tile, lie?: LogLie): void {
  const { b, s } = ctx;
  const p = s.player;
  if (!isTilePair(tile)) refuse('Where would the fire go?');
  const pile = p.pile;
  const on = layTile(s, tile);
  checkAt(ctx, at, { x: on[0], y: on[1], w: 1, h: 1 });
  if (pile && !pileOn(s, on)) refuse('Your logs lie elsewhere.');
  const why = noPileAt(b, s, on, at);
  if (why) refuse(NO_FIRE[why]);
  if (pile && pileReady(b, pile)) refuse('The logs are ready to light.');
  const ring = isFireRing(b, on);
  const error = logLieError(pile, lie, ring);
  if (error) refuse(error);
  if (logsWanted(b, pile, itemId) < 1) refuse('A fire is not started with that.');
  if ((p.bag[itemId] ?? 0) < 1) refuse('You do not have any.');
  const gained = p.outing?.gained[itemId] ?? 0;
  removeItem(ctx, itemId, 1, true);
  // a log found on this walk is still at stake if it is taken back (G33), as a thing put down is
  const finds = (pile?.finds ?? 0) + gained - (p.outing?.gained[itemId] ?? 0);
  const logs = [...(pile?.logs ?? []), itemId];
  const lies = !ring && (lie !== undefined || pile?.lie)
    ? [...(pile?.lie ?? DEFAULT_LOG_LIES.slice(0, logs.length - 1)), lie ?? defaultLogLie(pile)]
    : undefined;
  p.pile = { at: on, logs, ...(lies && { lie: lies.map(({ x, y, turn }) => ({ x, y, turn })) }), ...(finds > 0 ? { finds } : {}) };
  clearBurntPlace(p, on);
  ctx.events.push({ e: 'drop', item: itemId, qty: 1, at: [on[0], on[1]] });
}

/** Take the last log laid back into the bag, from the pile's tile or beside it. */
function unlay(ctx: Ctx, at: Tile): void {
  const { b, s } = ctx;
  const p = s.player;
  const pile = p.pile;
  if (!pile) refuse('No logs are laid.');
  checkAt(ctx, at, { x: pile.at[0], y: pile.at[1], w: 1, h: 1 });
  const item = pile.logs[pile.logs.length - 1]!;
  if (placeRoom(b, s, item) < 1) refuseRoom(ctx, [item]);
  if (weightRoom(b, s, item) < 1) refuse(TOO_HEAVY);
  addItem(ctx, item, 1, false, false);
  const logs = pile.logs.slice(0, -1);
  // what was brought from home goes back first, as from a pile on the ground
  const finds = Math.min(pile.finds ?? 0, logs.length);
  if (p.outing && (pile.finds ?? 0) > finds) p.outing.gained[item] = (p.outing.gained[item] ?? 0) + 1;
  if (logs.length === 0) delete p.pile;
  else p.pile = { at: pile.at, logs, ...(pile.lie && { lie: pile.lie.slice(0, -1) }), ...(finds > 0 ? { finds } : {}) };
}

/** Light the laid logs: in the ring they become the camp's fire, by `build`, and anywhere else the player's own. The weather is never asked (G48). */
function light(ctx: Ctx, at: Tile): void {
  const { b, s } = ctx;
  const pile = s.player.pile;
  if (!pile) refuse('No logs are laid.');
  const tile: Tile = [pile.at[0], pile.at[1]];
  checkAt(ctx, at, { x: tile[0], y: tile[1], w: 1, h: 1 });
  if (!pileReady(b, pile)) refuse('It needs another log.');
  const why = noPileAt(b, s, tile, at);
  if (why) refuse(NO_FIRE[why]);
  delete s.player.pile;
  if (isFireRing(b, tile)) return build(ctx, KINDLE_FROM, at, true);
  burnOwn(ctx, tile, duration(ctx, b.camps[KINDLE_FROM]!.active_ms, 1000), pile.lie);
}

// ------------------------------------------------------------------ the torch

/** A wall hoop is only reached from its own steps, or from their foot. */
function checkTorchSource(ctx: Ctx, id: string, fire: { rect: Rect; hoop?: true }, at: Tile): void {
  checkAt(ctx, at, fire.rect);
  if (fire.hoop && torchHoopAt(ctx.b, at) !== id) refuse('That is too far away.');
}

/** The torch in the hand held to a burning fire: the fire gives its flame and loses nothing. */
function lightTorch(ctx: Ctx, fireId: string, itemId: string, at: Tile): void {
  const { b, s } = ctx;
  const fire = lightingFire(b, s, fireId, ctx.tick, ctx.replay === true);
  if (!fire) refuse('There is no fire there.');
  checkTorchSource(ctx, fireId, fire, at);
  const held = heldTorch(b, s);
  if (!kernelBefore(s.kernel, TOWN_TORCH_KERNEL) && isTownTile(b, at)) refuse('Torches go out in town.');
  if (held?.item !== itemId) refuse('Take the torch in your hand first.');
  if (held.lit) refuse('The torch burns already.');
  if (!fire.burns) refuse('The fire is out.');
  s.player.torchLit = itemId;
  ctx.events.push({ e: 'torch_lit', item: itemId });
}

/** Transfer a flame directly into the hand. The old tool needs room in the bag. */
function takeBurningBranch(ctx: Ctx, until: number): void {
  const { b, s } = ctx;
  const p = s.player;
  if (isTownTile(b, p.at)) refuse('Torches go out in town.');
  if (p.torchLit !== undefined) refuse('A torch burns in your hand already.');
  if (!hasRoomForBranch(b, s)) refuseRoom(ctx, p.worn.hand === undefined ? [] : [p.worn.hand]);
  if (p.worn.hand !== undefined) unwear(ctx, 'hand', false);
  p.worn.hand = BURNING_BRANCH;
  p.torchLit = BURNING_BRANCH;
  p.branchUntil = until;
  ctx.events.push({ e: 'wear', item: BURNING_BRANCH, slot: 'hand', look: false });
  ctx.events.push({ e: 'torch_lit', item: BURNING_BRANCH });
}

/** The torch leaves the hand burning: it lies where the flight ends for `torch.burn_ms`, and water puts it out for good. */
function throwTorch(ctx: Ctx, kind: string, flight: Flight, prey?: number): void {
  const { b, s, tick } = ctx;
  const p = s.player;
  if (prey !== undefined) refuse('A torch takes no small game.');
  const rest = flight.rest;
  // stopped at once by a wall or a tree it would burn her where she stands: refused, as `kindle` refuses her own tile
  if (rest && rest[0] === p.at[0] && rest[1] === p.at[1]) refuse('There is no room to throw it there.');
  const why = rest && whyNoTorchOn(b, s, rest);
  if (why) refuse(why);
  const until = kind === BURNING_BRANCH ? p.branchUntil! : tick + b.params.torch!.burn_ms;
  delete p.torchLit;
  // The hand is empty because the torch flew; stone_thrown tells it.
  if (kind === BURNING_BRANCH) {
    delete p.worn.hand;
    delete p.branchUntil;
  } else {
    const told = ctx.events.length;
    removeItem(ctx, kind, 1, true);
    ctx.events = [...ctx.events.slice(0, told), ...ctx.events.slice(told).filter((ev) => ev.e !== 'unwear')];
  }
  if (rest) {
    const [dx, dy] = gridOrigin(b.map);
    const id = torchFireId([rest[0] - dx, rest[1] - dy], tick);
    (p.torches ??= []).push({ id, item: kind, at: [rest[0], rest[1]], lit: tick, until });
    // time ends some first; of what still burns only the newest stay
    p.torches = lyingTorches(s, tick).slice(-LYING_TORCHES);
  }
  ctx.events.push({ e: 'stone_thrown', kind, from: flight.from, touch: flight.touch, at: rest ?? null, ms: b.params.stones.throw_ms });
  if (!rest) ctx.events.push({ e: 'torch_out', item: kind });
  busy(ctx, 'throw', b.params.stones.throw_ms);
}

/** Take a lying torch up while it burns, from its tile or beside it: it comes to the hand, still lit. */
function pickUpTorch(ctx: Ctx, fireId: string): void {
  const { b, s } = ctx;
  const p = s.player;
  const torch = torchesInReach(s, p.at, ctx.tick).find((t) => t.id === fireId);
  if (!torch) refuse('There is nothing like that here.');
  if (p.torchLit !== undefined) refuse('A torch burns in your hand already.');
  if (!kernelBefore(s.kernel, TOWN_TORCH_KERNEL) && isTownTile(b, p.at)) refuse('Torches go out in town.');
  if (torch.item === BURNING_BRANCH) {
    takeBurningBranch(ctx, torch.until);
    p.torches = p.torches!.filter((other) => other !== torch);
    return;
  }
  // the bag as it is once the torch is in the hand: the torch takes no cell there, and what the hand held needs its own
  const then = { ...s, player: { ...p, worn: { ...p.worn, hand: torch.item } } };
  if (unplacedWith(b, then, { [torch.item]: 1 }) > unplacedWith(b, s, {})) refuseRoom(ctx, [torch.item]);
  if (weightRoom(b, s, torch.item) < 1) refuse(TOO_HEAVY);
  p.torches = p.torches!.filter((other) => other !== torch);
  // not `addItem`: it asks the bag as it is now, with the old tool still in the hand. The torch was the player's own, so the journal knows it
  p.bag[torch.item] = (p.bag[torch.item] ?? 0) + 1;
  ctx.events.push({ e: 'gain', item: torch.item, qty: 1 });
  if (p.worn.hand !== torch.item) wear(ctx, torch.item, 'hand');
  p.torchLit = torch.item;
  ctx.events.push({ e: 'torch_lit', item: torch.item });
}

/**
 * The end of every step: a torch that left the hand unthrown, or whose bearer fell, is out, and a lying one whose time is up
 * leaves the world. It runs last, so the flame's last moments on its tile are settled first (`touchFlame`).
 */
function settleTorches(ctx: Ctx): void {
  const p = ctx.s.player;
  if (ctx.fell || p.worn.hand !== p.torchLit) putTorchOut(ctx);
  else douseInTown(ctx);
  if (!p.torches) return;
  p.torches = lyingTorches(ctx.s, ctx.tick);
  if (p.torches.length === 0) delete p.torches;
}

function expireBranch(ctx: Ctx): void {
  const until = ctx.s.player.branchUntil;
  if (until !== undefined && until <= ctx.tick) putTorchOut(ctx);
}

function putTorchOut(ctx: Ctx): void {
  const p = ctx.s.player;
  const item = p.torchLit;
  if (item === undefined) return;
  if (item === BURNING_BRANCH) {
    if (p.worn.hand === item) unwear(ctx, 'hand', false);
    delete p.branchUntil;
  }
  delete p.torchLit;
  ctx.events.push({ e: 'torch_out', item });
}

function douseInTown(ctx: Ctx, from?: Tile): void {
  const { b, s } = ctx;
  const item = s.player.torchLit;
  if (item === undefined || kernelBefore(s.kernel, TOWN_TORCH_KERNEL) || !isTownTile(b, s.player.at)) return;
  const hoop = from && !kernelBefore(s.kernel, TORCH_HOOP_KERNEL) ? enteringTorchHoop(b, from, s.player.at) : undefined;
  putTorchOut(ctx);
  if (hoop) ctx.events.push({ e: 'torch_hung', hoop, item });
}

// ------------------------------------------------------------------ the sea crossing

/** Board a passage's boat: at its jetty, its opening reached, in its hours, the fare paid; the one keyed draw of the crossing picks its event (R4). */
function board(ctx: Ctx, passageId: string, at: Tile): void {
  const { b, s, tick } = ctx;
  const p = b.passages[passageId];
  const jetty = p && exitRect(b, p.from);
  if (!p || !jetty) refuse('No boat goes from here.');
  checkAt(ctx, at, jetty);
  if (!passageOpen(p, s.player)) refuse('Not yet.');
  if (s.player.chase !== null) refuse('Not with the wolf at your heels.');
  if (!inHours(hourOf(b, tick), p.hours)) refuse('No boat leaves at this hour.');
  if (p.fare && (s.player.bag[p.fare.item] ?? 0) < p.fare.qty) refuse(`The fare is ${p.fare.qty} ${b.items[p.fare.item]?.name ?? p.fare.item}.`);
  if (p.fare) removeItem(ctx, p.fare.item, p.fare.qty);
  const crossings = s.player.crossings ?? 0;
  const event = seaEventIndex(p, s.seed, crossings);
  s.player.crossings = crossings + 1;
  s.player.aboard = { passage: p.id, segment: 0, event, answers: 0, answeredAt: -1, outcome: 'open' };
  ctx.events.push({ e: 'board', passage: p.id, event: p.events[event]!.id });
}

/** One act, one segment. Sailed past its window, an unanswered event is missed; the last segment lands the boat. */
function sail(ctx: Ctx): void {
  const aboard = ctx.s.player.aboard!;
  const now = seaNow(ctx.b, aboard);
  if (!now) return land(ctx, true);
  aboard.segment += 1;
  ctx.events.push({ e: 'sail', passage: aboard.passage, segment: aboard.segment });
  if (aboard.outcome === 'open' && aboard.segment > seaWindow(now.passage, now.event).last) {
    if (missed(ctx)) return;
  }
  if (aboard.segment >= now.passage.segments) return land(ctx, false);
  busy(ctx, 'sail', now.passage.segment_ms);
}

/** Answer the event while it is open: one answer a segment. It pays when met; a wrong riddle is a miss. */
function answer(ctx: Ctx, choice: number | undefined): void {
  const { b, s } = ctx;
  const aboard = s.player.aboard!;
  const now = seaNow(b, aboard);
  if (!now || !now.open) refuse('Nothing to answer now.');
  if (aboard.answeredAt === aboard.segment) refuse('Once is enough for now.');
  const act = now.event.act;
  aboard.answeredAt = aboard.segment;
  if (act.kind === 'bring') {
    if ((s.player.bag[act.item] ?? 0) < act.qty) refuse(`You have no ${b.items[act.item]?.name ?? act.item} to give.`);
    removeItem(ctx, act.item, act.qty);
  }
  if (act.kind === 'riddle') {
    if (choice === undefined || !Number.isSafeInteger(choice) || choice < 0 || choice >= act.choices.length) refuse('Which way?');
    if (choice !== act.answer) {
      missed(ctx);
      return;
    }
  }
  aboard.answers += 1;
  if (act.kind === 'tend' && aboard.answers < act.times) {
    ctx.events.push({ e: 'sea', passage: aboard.passage, event: now.event.id, outcome: 'held' });
    return;
  }
  aboard.outcome = 'met';
  const reward = now.event.reward;
  if (reward.gold_mg) {
    s.player.gold += reward.gold_mg;
    s.ledger.minted += reward.gold_mg;
    ctx.events.push({ e: 'gold', delta: reward.gold_mg });
  }
  applyReward(ctx, { items: reward.items }, false);
  ctx.events.push({ e: 'sea', passage: aboard.passage, event: now.event.id, outcome: 'met' });
}

/** The event aboard is missed: told, and with a "back" miss the boat turns back to its jetty. True when the boat has put in. */
function missed(ctx: Ctx): boolean {
  const aboard = ctx.s.player.aboard!;
  const now = seaNow(ctx.b, aboard)!;
  aboard.outcome = 'missed';
  ctx.events.push({ e: 'sea', passage: aboard.passage, event: now.event.id, outcome: 'missed' });
  if (now.event.miss !== 'back') return false;
  land(ctx, true);
  return true;
}

/**
 * The boat puts in: at the far exit, or back at the jetty it left, where the player stood to board. Never overboard,
 * never a loss from the bag: what the crossing paid stays paid.
 */
function land(ctx: Ctx, back: boolean): void {
  const { b, s } = ctx;
  const aboard = s.player.aboard!;
  const p = b.passages[aboard.passage];
  const far = !back && p?.to !== undefined ? exitRect(b, p.to) : undefined;
  const tile = far ? standBy(ctx, far) : undefined;
  if (tile) s.player.at = tile;
  s.player.aboard = null;
  ctx.events.push({ e: 'land', passage: aboard.passage, at: [s.player.at[0], s.player.at[1]], back });
}

/** The first tile a foot can stand on at a place: inside it, then the ring around it, row by row. */
function standBy(ctx: Ctx, r: Rect): Tile | undefined {
  const walkable = walkableFor(ctx.b);
  for (let ring = 0; ring <= 1; ring++) {
    for (let y = r.y - ring; y < r.y + r.h + ring; y++) {
      for (let x = r.x - ring; x < r.x + r.w + ring; x++) if (walkable(x, y, ctx.s.player)) return [x, y];
    }
  }
  return undefined;
}

/**
 * A fire that a `tend` step of an open quest keeps, gone out in the night it was keeping: it burned
 * at that night's dusk (lit by it and fed since) and went out before its dawn, so the vigil of that
 * night is lost (G48; DECISIONS.md, 2026-10-13: a step holds when the fire burned without going out
 * from one dusk to the dawn after it). An out at or after dawn ends a night already kept, and an out
 * by day or before dusk loses no night (a fire relit before dusk still keeps it), so neither is told;
 * nor is the out of a fire lit after dusk, whose night was lost at dusk. It is told once, at the first
 * step at or after its `until`, like a bell, but unlike a bell before the action's own events: a step
 * tells the outs after the step before it (`since`) and at or before its own tick. Each `until` falls
 * in one such gap, so a burn is told once, and a save from before 0.9 is never told of an out before
 * its last step. The clock and the fire ledger decide, so a replay tells the same (R4). A fire no open
 * quest keeps is not told: no rule reads its going out yet.
 */
function firesOut(ctx: Ctx, since: number): void {
  const { b, s, tick } = ctx;
  const kept = new Set<string>();
  for (const id of Object.keys(s.player.quests)) {
    if (s.player.quests[id] !== 'active') continue;
    for (const st of b.quests[id]?.steps ?? []) if (st.kind === 'tend') kept.add(st.fire);
  }
  for (const id of [...kept].sort()) {
    const fire = fireOf(s, id);
    if (fire === undefined || fire.until <= since || fire.until > tick) continue;
    const dusk = lastDusk(b, fire.until);
    if (fire.lit <= dusk && fire.until < nightEnds(b, dusk)) ctx.events.push({ e: 'fire_out', id });
  }
}

function shopOf(ctx: Ctx, npcId: string, at: Tile) {
  const { b } = ctx;
  const npc = b.npcs[npcId];
  const shop = npc?.shop ? b.shops[npc.shop] : undefined;
  if (!npc || !shop) refuse('Nobody is trading here.');
  const tile = npcTile(b, npcId)!;
  checkAt(ctx, at, metAt(ctx, npcId, tile, at));
  return shop;
}

function checkQty(qty: number): void {
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 99) refuse('Pick between 1 and 99.');
}

function buy(ctx: Ctx, npcId: string, itemId: string, qty: number, at: Tile): void {
  const { b, s } = ctx;
  checkQty(qty);
  const shop = shopOf(ctx, npcId, at);
  const offer = shop.sells.find((o) => o.item === itemId);
  if (!offer) refuse('That is not for sale here.');
  const total = offer.price_mg * qty;
  if (s.player.boundGold + s.player.gold < total) refuse('You do not have enough gold.');
  if (placeRoom(b, s, itemId) < qty) refuse('Your bag is too full.');
  if (weightRoom(b, s, itemId) < qty) refuse('That would be too heavy to carry.');
  // the bound starting gold pays first, the purse the rest; this is the only place the bound balance is spent
  const fromBound = Math.min(s.player.boundGold, total);
  const fromPurse = total - fromBound;
  s.player.boundGold -= fromBound;
  s.player.gold -= fromPurse;
  s.ledger.burned += total;
  if (fromBound > 0) ctx.events.push({ e: 'bound', delta: -fromBound });
  if (fromPurse > 0) ctx.events.push({ e: 'gold', delta: -fromPurse });
  addItem(ctx, itemId, qty);
}

function sell(ctx: Ctx, npcId: string, itemId: string, qty: number, at: Tile): void {
  const { b, s } = ctx;
  checkQty(qty);
  const shop = shopOf(ctx, npcId, at);
  if (!shop.buys) refuse('This trader does not buy anything.');
  if (itemId === BURNING_BRANCH) refuse('The trader does not want that.');
  if ((s.player.bag[itemId] ?? 0) < qty) refuse('You do not have that many.');
  // no good of the hunt carries a price (HUNTING section 9): it is made into something, never sold raw
  if (huntGoods(b).has(itemId)) refuse('Nobody buys that raw: make something of it.');
  const total = salePrice(b, s, itemId, qty);
  // a tool with no value (one the shop sells) is never bought back
  if (total === undefined) refuse('The trader does not want that.');
  if (total < 1) refuse('That is worth less than a coin.');
  removeItem(ctx, itemId, qty);
  s.player.gold += total;
  s.ledger.minted += total;
  ctx.events.push({ e: 'gold', delta: total });
}

/**
 * What a trader pays for `qty` units of an item from this bag (rule R8), or
 * undefined when nobody buys it. A tool sells for the share of its uses left
 * (DECISIONS.md, 2026-10-09: the crafting economy): the unit in hand goes
 * last, so only a sale of every unit sells it short, and a lasting tool
 * loses nothing. The client shows this price; the sale pays it.
 */
export function salePrice(bundle: Bundle, state: PublicState, itemId: string, qty: number): number | undefined {
  const value = bundle.values[itemId];
  if (value === undefined || !bundle.items[itemId]) return undefined;
  // no good of the hunt carries a price (HUNTING section 9): the sale refuses it with its own line, and every list,
  // board and worth that reads this price agrees that nobody buys it raw
  if (huntGoods(bundle).has(itemId)) return undefined;
  const each = payFor(bundle.params, value, bundle.made.includes(itemId));
  const uses = bundle.items[itemId]!.tool?.uses;
  const spent = state.player.wear[itemId] ?? 0;
  if (uses === undefined || spent < 1 || qty < (state.player.bag[itemId] ?? 0)) return each * qty;
  return each * (qty - 1) + mulDiv(each, Math.max(0, uses - spent), uses);
}

function restore(ctx: Ctx, restoreId: string, at: Tile): void {
  const { b, s } = ctx;
  const r = b.restores[restoreId];
  if (!r) refuse('Nothing to restore here.');
  if (s.player.restored.includes(restoreId)) refuse('It is already restored.');
  const slot = findSlot(b.map, r.place.slot);
  if (!slot) refuse('Its place is missing from the map.');
  checkAt(ctx, at, slot);
  if (r.work) return quarry(ctx, r, slot, at);
  // a restore with no inputs and no work opens only as a quest's reward (reward.opens)
  if (r.inputs.length === 0) refuse('This does not open by hand.');
  for (const input of r.inputs) {
    if ((s.player.bag[input.item] ?? 0) < input.qty) refuse(`You need ${input.qty} ${b.items[input.item]?.name ?? input.item}.`);
  }
  const ms = duration(ctx, r.active_ms, 1000);
  for (const input of r.inputs) removeItem(ctx, input.item, input.qty);
  s.player.restored = [...s.player.restored, restoreId].sort();
  ctx.events.push({ e: 'restore', restore: restoreId });
  busy(ctx, 'restore', ms);
}

/**
 * One thing out of the way of a place opened by work: the end nearest the player goes, and it stays gone. The time, the
 * tool and the experience follow a mined node's rules (`gather`), split evenly over the things; the last one opens the place.
 */
function quarry(ctx: Ctx, r: RestoreDef, slot: Rect, at: Tile): void {
  const { b, s } = ctx;
  const p = s.player;
  const work = r.work!;
  if (work.when && work.when.at !== (isNight(b, ctx.tick) ? 'night' : 'day')) refuse(work.when.shut);
  const gone = p.quarried?.[r.id];
  const next = nextStage(r, slot, gone, at);
  if (!next) refuse('There is nothing left to break here.');
  const parts = work.stages.length;
  const helper = bestTool(ctx, MINE_TOOLS);
  const ms = unitShare(gatherMs(b, s, { active_ms: r.active_ms }, helper), parts, next.done);
  const book = { ...p.quarried };
  if (next.done + 1 >= parts) {
    // the way is open: the place is restored like any other, and the tool wears once for the whole of it
    if (helper) wearTool(ctx, helper);
    delete book[r.id];
    p.restored = [...p.restored, r.id].sort();
    ctx.events.push({ e: 'restore', restore: r.id });
  } else {
    const [first, last] = gone ?? [0, 0];
    book[r.id] = next.from === 'first' ? [first + 1, last] : [first, last + 1];
  }
  if (Object.keys(book).length > 0) p.quarried = book;
  else delete p.quarried;
  busy(ctx, 'restore', ms, helper);
  gainXp(ctx, 'dig', unitShare(r.active_ms, parts, next.done));
}

/** `laid`: the part's inputs lie on its tile already (`light`), so none leaves the bag. */
function build(ctx: Ctx, campId: string, at: Tile, laid = false): void {
  const { b, s } = ctx;
  const camp = b.camps[campId];
  if (!camp) refuse('Unknown camp part.');
  if (campBuilt(b, s, campId)) refuse('It is already built.');
  // an upgrade is built over the part it names, which must stand, and replaces it
  const base = camp.upgrades;
  if (base !== undefined && !s.player.camp.includes(base)) refuse(`Build the ${b.camps[base]?.title ?? base} first.`);
  if (s.player.camp.some((id) => id !== base && b.camps[id]?.slot === camp.slot)) refuse('Something already stands there.');
  const tile = campTile(b, camp.slot);
  if (!tile) refuse('The camp is missing from the map.');
  checkAt(ctx, at, { x: tile[0], y: tile[1], w: 1, h: 1 });
  // a first part would rise under your own feet; an upgrade replaces the part the painted walk already keeps the feet off, inside the tile or beside it
  if (base === undefined && at[0] === tile[0] && at[1] === tile[1]) refuse('Step off that spot first.');
  // and what lies there would be shut in for good: it is picked up only from its own tile
  if (walkableFor(b)(tile[0], tile[1], s.player) && s.player.ground?.[groundKey(tile)]) refuse('Something is already there.');
  // logs laid there would be shut in too: they are lit, or taken back first
  if (pileOn(s, tile)) refuse('Something is already there.');
  const inputs = laid ? [] : camp.inputs;
  for (const input of inputs) {
    if ((s.player.bag[input.item] ?? 0) < input.qty) refuse(`You need ${input.qty} ${b.items[input.item]?.name ?? input.item}.`);
  }
  const ms = duration(ctx, camp.active_ms, 1000);
  for (const input of inputs) removeItem(ctx, input.item, input.qty);
  s.player.camp = [...s.player.camp.filter((id) => id !== base), campId].sort();
  ctx.events.push({ e: 'build', camp: campId });
  busy(ctx, 'build', ms);
}

function accept(ctx: Ctx, questId: string, at: Tile): void {
  const { b, s } = ctx;
  const q = b.quests[questId];
  if (!q?.giver || !offeredTo(q, s)) refuse('Nobody offers that task.');
  if (s.player.quests[questId]) refuse('You already took that task.');
  if (questShut(q)) refuse('Nobody offers that task.');
  if (!(q.requires ?? []).every((r) => s.player.quests[r] === 'done')) refuse('Not yet.');
  const tile = npcTile(b, q.giver);
  if (!tile) refuse('Nobody offers that task.');
  checkAt(ctx, at, metAt(ctx, q.giver, tile, at));
  s.player.quests[questId] = 'active';
  ctx.events.push({ e: 'quest', quest: questId, state: 'active' });
}

/**
 * The item a reward gives this character: what the reward names, or its `instead`
 * when the character's wake pocket lays it on the ground (DECISIONS.md, 2026-10-10: whom to help first).
 */
export function rewardItem(bundle: Bundle, pocket: string, stack: { item: string; instead?: string }): string {
  const ground = bundle.pockets[pocket]?.ground ?? [];
  return stack.instead !== undefined && ground.some((k) => k.item === stack.item) ? stack.instead : stack.item;
}

export function questSatisfied(bundle: Bundle, state: PublicState, questId: string): boolean {
  const q = bundle.quests[questId];
  if (!q) return false;
  const p = state.player;
  const bring: Record<string, number> = {};
  for (const [i, st] of q.steps.entries()) {
    switch (st.kind) {
      case 'bring':
        bring[st.item] = (bring[st.item] ?? 0) + st.qty;
        break;
      case 'find':
        // with no giver there is nobody to hand it to: found once is found
        if (!q.giver) {
          if (!p.journal.includes(st.item)) return false;
        } else bring[st.item] = (bring[st.item] ?? 0) + 1;
        break;
      case 'riddle':
        if (!riddleAnswered(bundle, state, questId, i)) return false;
        break;
      case 'make':
        if ((p.made[st.recipe] ?? 0) < 1) return false;
        break;
      case 'restore':
        if (!p.restored.includes(st.restore)) return false;
        break;
      case 'build':
        if (!campBuilt(bundle, state, st.camp)) return false;
        break;
      case 'visit':
        if (!p.visited.includes(st.slot)) return false;
        break;
      case 'tend':
        if (!tendHolds(bundle, state, st.fire, state.tick)) return false;
        break;
    }
  }
  return Object.keys(bring).every((item) => (p.bag[item] ?? 0) >= (bring[item] ?? 0));
}

function turnIn(ctx: Ctx, questId: string, at: Tile | undefined, explicit: boolean): void {
  const { b, s } = ctx;
  const q = b.quests[questId];
  if (!q || s.player.quests[questId] !== 'active') refuse('That task is not open.');
  if (!questSatisfied(b, s, questId)) refuse('That task is not finished yet.');
  if (q.giver && explicit) {
    const tile = npcTile(b, q.giver);
    if (!tile || !at) refuse('Bring it to whoever asked.');
    checkAt(ctx, at, metAt(ctx, q.giver, tile, at));
  }
  // a task nobody gave is handed to nobody: what it asked for stays in the bag
  for (const st of q.giver ? q.steps : []) {
    if (st.kind === 'bring') removeItem(ctx, st.item, st.qty);
    if (st.kind === 'find') removeItem(ctx, st.item, 1);
  }
  const reward = q.reward;
  if (q.giver && reward.rep > 0) s.player.rep[q.giver] = (s.player.rep[q.giver] ?? 0) + reward.rep;
  // the purse hangs under the stone of the place the reward opens: a save that already opened every such place (the bridge was mended before the fire was the way in) took it then
  const stones = (reward.opens ?? []).filter((place) => b.restores[place]?.stone?.purse !== undefined);
  const opened = stones.length > 0 && stones.every((place) => s.player.restored.includes(place));
  if (reward.gold_mg && !opened) {
    s.player.gold += reward.gold_mg;
    s.ledger.minted += reward.gold_mg;
    ctx.events.push({ e: 'gold', delta: reward.gold_mg });
  }
  applyReward(ctx, reward, q.giver !== undefined);
  s.player.quests[questId] = 'done';
  ctx.events.push({ e: 'quest', quest: questId, state: 'done' });
}

/**
 * The non-currency part shared by quest, sea and expedition rewards. A reward that finds no room is never lost: one a giver
 * hands over (`handed`) waits with them (the hand-in is refused whole; DECISIONS.md, 2026-10-10, "A full bag"), any other
 * lies on the player's tile, as what a dressed animal gives does. A bag a giver hands to a bare back is hung there at once
 * and takes no place.
 */
function applyReward(ctx: Ctx, reward: Pick<QuestDef['reward'], 'items' | 'recipes' | 'opens'>, handed: boolean): void {
  const { b, s } = ctx;
  // a bag first: hung, it holds what comes after it
  const stacks = (reward.items ?? []).map((stack) => ({ item: rewardItem(b, s.player.pocket, stack), qty: stack.qty }));
  const isBag = (item: string): boolean => b.items[item]?.wear?.grid !== undefined && !b.items[item]!.wear!.look;
  for (const stack of stacks.sort((x, y) => Number(isBag(y.item)) - Number(isBag(x.item)))) {
    const { item } = stack;
    let { qty } = stack;
    if (handed && isBag(item) && s.player.worn.back === undefined && weightRoom(b, s, item) >= 1) {
      gain(ctx, item, 1);
      wear(ctx, item, 'back');
      qty -= 1;
    }
    const rest = qty - addItem(ctx, item, qty, true);
    if (rest > 0 && handed) refuseReward(ctx, item);
    if (rest > 0) layRest(ctx, item, rest);
  }
  for (const recipe of reward.recipes ?? []) learnRecipe(ctx, recipe);
  for (const place of reward.opens ?? []) {
    if (s.player.restored.includes(place)) continue;
    s.player.restored = [...s.player.restored, place].sort();
    ctx.events.push({ e: 'restore', restore: place });
  }
}

/** A quest that names a wake pocket is offered to a character who woke there only. No quest names a race. */
export function offeredTo(q: { pocket?: string }, s: PublicState): boolean {
  return q.pocket === undefined || q.pocket === s.player.pocket;
}

/**
 * Whether a quest is shut by its content (`shut_until`): nobody offers it and nothing starts it. A save that already
 * holds it keeps it, so every reader of a quest already taken (its steps, the hand-in) ignores this.
 */
export function questShut(q: { shut_until?: string }): boolean {
  return q.shut_until !== undefined;
}

/** The refusal's line when a node still waits for a quest this character was offered: its own, or a plain default. */
export function nodeWait(bundle: Bundle, state: State, node: { opens_after?: { quest: string; line?: string }[] }): string | undefined {
  for (const w of node.opens_after ?? []) {
    const q = bundle.quests[w.quest];
    if (q !== undefined && offeredTo(q, state) && state.player.quests[q.id] !== 'done') return w.line ?? 'It is not ready yet.';
  }
  return undefined;
}

/**
 * Whether this character can dig the spot at all: a pocket's own spot is there
 * only for a character who woke in that pocket, and only until it gave its find.
 * A spot that grows back is open again later; the clock is checked apart.
 */
export function spotOpen(bundle: Bundle, state: PublicState, spotId: string): boolean {
  const inst = bundle.instances[spotId];
  const d = inst?.kind === 'treasure' ? bundle.treasures[inst.source] : undefined;
  if (!d) return false;
  if (d.pocket === undefined) return true;
  return d.pocket === state.player.pocket && (state.nodes[spotId]?.draws ?? 0) === 0;
}

/** Quests with no giver start by themselves and finish by themselves. */
function autoQuests(ctx: Ctx): void {
  const { b, s } = ctx;
  if (s.player.race === '') return;
  for (let guard = 0; guard < 20; guard++) {
    let moved = false;
    for (const id of Object.keys(b.quests).sort()) {
      const q = b.quests[id]!;
      if (q.giver || !offeredTo(q, s)) continue;
      const state = s.player.quests[id];
      const chains = Object.values(b.expeditions).filter((x) => x.chain.includes(id));
      const chainOpen =
        chains.length === 0 || chains.some((x) => insideExpedition(b, s, x) && expeditionWindowOpen(b, x, ctx.tick));
      if (!state && chainOpen && !questShut(q) && (q.requires ?? []).every((r) => s.player.quests[r] === 'done')) {
        s.player.quests[id] = 'active';
        ctx.events.push({ e: 'quest', quest: id, state: 'active' });
        moved = true;
      } else if (state === 'active' && questSatisfied(b, s, id)) {
        turnIn(ctx, id, undefined, false);
        moved = true;
      }
    }
    if (!moved) return;
  }
}

/**
 * The visit whose last bell rang since the step before, found before the action
 * runs: the player stood inside at the end of that step (`entered` is set) and
 * the last bell of the visit's night has rung. Every new tile is reported, so
 * the player stood there when the bell rang, and the mist walked them out then
 * (G49), wherever this action is made: inside the place or a step beyond it.
 * The world acts on the player as they stood at that bell (a hunt bites for the
 * time up to it only, nothing wakes under the tile reported after it), and
 * `expeditions` sets them on the exit. Of two such visits the earlier bell ends
 * both.
 */
function walkOutDue(ctx: Ctx): { expedition: string; bell: number } | undefined {
  const { b, s, tick } = ctx;
  let due: { expedition: string; bell: number } | undefined;
  for (const x of Object.values(b.expeditions)) {
    const entered = s.player.expeditions[x.id]?.entered;
    if (entered === undefined) continue;
    const bell = lastBellAt(b, x, visitNight(b, x, entered));
    if (tick >= bell && (due === undefined || bell < due.bell)) due = { expedition: x.id, bell };
  }
  return due;
}

/** Bells, soft failure and the once-only climax, after quests have advanced for this action. */
function expeditions(ctx: Ctx): void {
  const { b, s, tick } = ctx;
  // The visit whose last bell has rung walks out first, wherever the action was made.
  // After a fall in this step the player wakes in town instead, and the visit just ends.
  const ending = ctx.fell || ctx.walkOut === undefined ? undefined : b.expeditions[ctx.walkOut.expedition];
  const others = Object.values(b.expeditions).filter((x) => x !== ending);
  for (const x of ending === undefined ? others : [ending, ...others]) {
    let progress = s.player.expeditions[x.id];
    if (x !== ending && !insideExpedition(b, s, x)) {
      if (progress) {
        delete progress.entered;
        progress.rung = 0;
      }
      continue;
    }

    progress ??= s.player.expeditions[x.id] = { climax: false, rung: 0 };
    progress.entered ??= tick;
    // A visit counts the bells of one night: its own until that night's last bell, else the coming one.
    // Bells that rang before the visit began are counted as rung and never reported.
    const bells = bellTicks(b, x, visitNight(b, x, progress.entered));
    const entered = progress.entered;
    const rungNow = bells.filter((bell) => bell <= tick).length;
    progress.rung = Math.max(progress.rung, bells.filter((bell) => bell <= entered).length);
    for (let n = progress.rung + 1; n <= rungNow; n++) {
      ctx.events.push({ e: 'bell', expedition: x.id, n });
      progress.rung = n;
    }

    // At or after that night's last bell, however late the next action comes and wherever it is made, the player is walked out.
    if (tick >= bells[bells.length - 1]!) {
      const exit = findSlot(b.map, x.exit);
      if (exit) s.player.at = [exit.x, exit.y];
      s.player.movedAt = tick;
      s.player.chase = null;
      closeOuting(ctx);
      ctx.events.push({ e: 'walked_out', expedition: x.id });
      delete progress.entered;
      progress.rung = 0;
      continue;
    }

    const climax = findSlot(b.map, x.climax.slot);
    if (
      !progress.climax &&
      expeditionWindowOpen(b, x, tick) &&
      climax !== undefined &&
      inRect(s.player.at[0], s.player.at[1], climax) &&
      x.chain.every((id) => s.player.quests[id] === 'done')
    ) {
      progress.climax = true;
      ctx.events.push({ e: 'climax', expedition: x.id });
      applyReward(ctx, x.reward, false);
    }
  }
}

function visit(ctx: Ctx, slotId: string, at: Tile): void {
  const { b, s } = ctx;
  const slot = findSlot(b.map, slotId);
  if (!slot) refuse('Unknown place.');
  if (!inRect(at[0], at[1], slot)) refuse('You are not there.');
  checkAt(ctx, at, slot);
  solveRiddles(ctx, { kind: 'visit', slot: slotId, at: isNight(b, ctx.tick) ? 'night' : 'day' });
  if (s.player.visited.includes(slotId)) return;
  s.player.visited = [...s.player.visited, slotId].sort();
  s.player.outing?.visited.push(slotId);
  ctx.events.push({ e: 'visit', slot: slotId });
}

/** The state key of a riddle step. */
export function riddleKey(questId: string, step: number): string {
  return `${questId}#${step}`;
}

/**
 * Whether a riddle step is answered: it was solved, or the step after it is a place opened by work and that work is done.
 * The work is what the riddle leads to, so whoever already did it, from the far side or before the quest was offered, is never sent back to be told where it is.
 */
export function riddleAnswered(bundle: Bundle, state: PublicState, questId: string, step: number): boolean {
  if (state.player.solved.includes(riddleKey(questId, step))) return true;
  const next = bundle.quests[questId]?.steps[step + 1];
  return next?.kind === 'restore' && bundle.restores[next.restore]?.work !== undefined && state.player.restored.includes(next.restore);
}

type RiddleHit = { kind: 'dig'; treasure: string } | { kind: 'visit'; slot: string; at: 'day' | 'night' };

/** A riddle completes on its answer's event and on nothing else (GRUNT P-2). */
function solveRiddles(ctx: Ctx, got: RiddleHit): void {
  const { b, s } = ctx;
  for (const id of Object.keys(s.player.quests).sort()) {
    if (s.player.quests[id] !== 'active') continue;
    const q = b.quests[id];
    if (!q) continue;
    q.steps.forEach((st, i) => {
      if (st.kind !== 'riddle') return;
      const key = riddleKey(id, i);
      if (s.player.solved.includes(key)) return;
      const a = st.answer;
      const hit =
        (a.kind === 'dig' && got.kind === 'dig' && a.treasure === got.treasure) ||
        (a.kind === 'visit' && got.kind === 'visit' && a.slot === got.slot && a.at === got.at);
      if (!hit) return;
      s.player.solved = [...s.player.solved, key].sort();
      s.player.outing?.solved.push(key);
      ctx.events.push({ e: 'riddle', quest: id });
    });
  }
}

/** Slots an open riddle answers by standing there: the client sends a visit on every entry, visited before or not. */
export function riddleSlots(bundle: Bundle, state: PublicState): Set<string> {
  const out = new Set<string>();
  for (const id of Object.keys(state.player.quests)) {
    if (state.player.quests[id] !== 'active') continue;
    bundle.quests[id]?.steps.forEach((st, i) => {
      if (st.kind === 'riddle' && st.answer.kind === 'visit' && !riddleAnswered(bundle, state, id, i)) out.add(st.answer.slot);
    });
  }
  return out;
}

function learn(ctx: Ctx, itemId: string): void {
  const { b, s } = ctx;
  const item = b.items[itemId];
  if (!item?.fragment) refuse('There is nothing to learn from that.');
  if ((s.player.bag[itemId] ?? 0) < 1) refuse('You do not have that.');
  if (s.player.recipes.includes(item.fragment.unlocks)) refuse('You already know this recipe.');
  const unlocks = b.recipes[item.fragment.unlocks];
  if (unlocks && !recipeOpen(b, unlocks)) refuse('This recipe cannot be learned yet.');
  removeItem(ctx, itemId, 1);
  learnRecipe(ctx, item.fragment.unlocks);
}

/**
 * Put on a worn item (DECISIONS.md, 2026-10-09: the upgrade). It stays in the
 * bag; a look goes on the look layer, anything else on the work layer. An
 * outfit takes the top and the legs off, and a top or trousers the outfit.
 */
function wear(ctx: Ctx, itemId: string, slot: WearSlot | undefined): void {
  const { b, s } = ctx;
  const w = b.items[itemId]?.wear;
  if (!w) refuse('That is not something to wear.');
  const have = s.player.bag[itemId] ?? 0;
  if (have < 1) refuse('You do not have that.');
  const look = w.look === true;
  const layer = look ? s.player.looks : s.player.worn;
  const fits = slotsFor(w.slot);
  if (slot !== undefined && !fits.includes(slot)) refuse('It does not go there.');
  const target = slot ?? fits.find((k) => layer[k] === undefined) ?? fits[0];
  if (target === undefined) refuse('It does not go there.');
  if (layer[target] === itemId) refuse('You are already wearing that.');
  const elsewhere = WEAR_SLOTS.filter((k) => k !== target && layer[k] === itemId).length;
  if (elsewhere + 1 > have) refuse('You are already wearing every one you have.');
  const clears: WearSlot[] = target === 'outfit' ? ['top', 'legs'] : target === 'top' || target === 'legs' ? ['outfit'] : [];
  for (const k of [target, ...clears]) {
    const old = layer[k];
    if (old === undefined) continue;
    delete layer[k];
    ctx.events.push({ e: 'unwear', item: old, slot: k, look });
  }
  layer[target] = itemId;
  ctx.events.push({ e: 'wear', item: itemId, slot: target, look });
}

function unwear(ctx: Ctx, slot: WearSlot, look: boolean): void {
  if (!(WEAR_SLOTS as readonly string[]).includes(slot)) refuse('Nothing is worn there.');
  const layer = look ? ctx.s.player.looks : ctx.s.player.worn;
  const id = layer[slot];
  if (id === undefined) refuse('Nothing is worn there.');
  delete layer[slot];
  ctx.events.push({ e: 'unwear', item: id, slot, look });
}

function spend(ctx: Ctx, attr: Attribute): void {
  const { b, s } = ctx;
  if (!ATTRIBUTES.includes(attr)) refuse('Unknown attribute.');
  if (skillPoints(b, s) < 1) refuse('No skill points left.');
  if (s.player.attrs[attr] >= 10) refuse('That attribute is at its limit.');
  s.player.attrs[attr] += 1;
  s.player.spent += 1;
  ctx.events.push({ e: 'attr', attr, value: s.player.attrs[attr] });
}

/** The tree is learned and the build changed at a safe place only: a fire, a camp or a town (GROWTH sections 3.2, 3.3). */
function atSafePlace(ctx: Ctx, what: string): void {
  if (!isSafe(ctx.b, ctx.s, ctx.s.player.at, ctx.tick)) refuse(`${what} at a fire, a camp or in town.`);
}

/** Learn a node of the tree: its path before it, its keys met, the points paid (GROWTH section 4.3, `learn_node`). */
function learnNode(ctx: Ctx, key: string): void {
  const { b, s } = ctx;
  const why = nodeRefusal(b, s, key);
  if (why !== undefined) refuse(why);
  atSafePlace(ctx, 'Learn');
  const cost = nodeCost(b, treeNode(b, key)!.node);
  s.player.nodes = [...(s.player.nodes ?? []), key].sort();
  s.player.spent += cost;
  ctx.events.push({ e: 'node', node: key, cost });
}

/** Put a learned technique in a slot of the build: an open slot, the next empty one at most; a technique sits in one slot. */
function equip(ctx: Ctx, key: string, slot: number): void {
  const { b, s } = ctx;
  const found = treeNode(b, key);
  if (!found || !(s.player.nodes ?? []).includes(key)) refuse('You have not learned that.');
  if (found.node.slot !== true) refuse('That is always on: it needs no slot.');
  const build = [...(s.player.build ?? [])];
  const open = slotsOpen(b, s);
  if (!Number.isSafeInteger(slot) || slot < 0 || slot >= open) refuse(open === 0 ? 'No slot is open yet.' : 'That slot is not open yet.');
  if (build[slot] === key) refuse('It is in that slot already.');
  atSafePlace(ctx, 'Change the build');
  const from = build.indexOf(key);
  if (from >= 0) {
    build.splice(from, 1);
    ctx.events.push({ e: 'unequip', node: key, slot: from });
  }
  const to = Math.min(slot, build.length);
  if (to < build.length) {
    ctx.events.push({ e: 'unequip', node: build[to]!, slot: to });
    build[to] = key;
  } else build.push(key);
  s.player.build = build;
  ctx.events.push({ e: 'equip', node: key, slot: to });
}

/** Take a technique out of its slot; the ones after it move up one. */
function unequip(ctx: Ctx, slot: number): void {
  const { s } = ctx;
  const build = [...(s.player.build ?? [])];
  const key = Number.isSafeInteger(slot) && slot >= 0 ? build[slot] : undefined;
  if (key === undefined) refuse('That slot is empty.');
  atSafePlace(ctx, 'Change the build');
  build.splice(slot, 1);
  s.player.build = build;
  ctx.events.push({ e: 'unequip', node: key, slot });
}

/** A step into a world that grades the race otherwise: one event per home attribute that moved, so its pips glow or dim on entry. */
function gradeEvents(ctx: Ctx, from: readonly [number, number]): void {
  const { b, s } = ctx;
  for (const attr of b.races[s.player.race]?.home ?? []) {
    if (gradeShift(b, s, attr, from) !== gradeShift(b, s, attr)) ctx.events.push({ e: 'grade', attr, value: attrAt(b, s, attr) });
  }
}

// ------------------------------------------------------------------ danger

/** Tiles a walk makes in `elapsedMs` at `stepMs` a tile, two of them free: the one formula of both reach checks. */
export function stepReach(elapsedMs: number, stepMs: number): number {
  return 2 + idiv(elapsedMs, stepMs);
}

/** The reach a live report is held to (G56): `stepReach`, never for less than no time and never past `move_reach_max`. The relay reads it too. */
export function moveReach(params: Pick<Bundle['params'], 'move_reach_max'>, elapsedMs: number, stepMs: number): number {
  return Math.min(stepReach(Math.max(0, elapsedMs), stepMs), params.move_reach_max);
}

/** A position report (DECISIONS.md, 2026-10-10): the tile the player stands on now. It is the one place travel is checked. */
function moveTo(ctx: Ctx, at: Tile, validateTravel: boolean, gait: Gait = 'walk'): void {
  if (!GAITS.includes(gait)) refuse('That is not a way to walk.');
  if (gait === 'run' && carriedKind(ctx.b, ctx.s) !== undefined) refuse('You cannot run with a stone over your head.');
  if (validateTravel) {
    checkTravel(ctx, at, gait);
    arrive(ctx, at, gait);
    return;
  }
  const { b, s } = ctx;
  if (!Array.isArray(at) || at.length !== 2 || !Number.isSafeInteger(at[0]) || !Number.isSafeInteger(at[1])) refuse('Where are you?');
  if (!walkableFor(b, true)(at[0], at[1], s.player)) refuse('You cannot stand there.');
  // the logged path: no cap and no floor on the elapsed time, unlike `moveReach` below, so old logs replay
  const reach = stepReach(ctx.tick - s.player.movedAt, gaitStepMs(b, s, gait));
  if (Math.max(Math.abs(at[0] - s.player.at[0]), Math.abs(at[1] - s.player.at[1])) > reach) refuse('That is further than a walk goes in that time.');
  arrive(ctx, at, gait);
}

/** G56: travel and action tiles must be reachable by a four-way walk inside the elapsed-time square. */
/**
 * A jump (DECISIONS.md, 2026-11-22). The line and the heights are `flightRule`'s, the landing must be a tile a foot can
 * stand on, and a jump costs breath. The world acts at the landing as it
 * does at the end of a walk (`arrive`), and then the fall: a drop of two levels or more takes health by its height, and
 * one that takes the last of it is a death where the body landed (G33).
 */
function jump(ctx: Ctx, at: Tile): void {
  const { b, s, tick } = ctx;
  const p = s.player;
  if (!Array.isArray(at) || at.length !== 2 || !Number.isSafeInteger(at[0]) || !Number.isSafeInteger(at[1])) refuse('Where are you?');
  // past an expedition's last bell the mist walks the player out first: the jump is not made (G49)
  if (ctx.walkOut !== undefined) {
    arrive(ctx, p.at);
    return;
  }
  if (p.fight != null) refuse('Not during a fight.');
  const hop = flightRule(b, (x, y) => walkableFor(b, true)(x, y, p))(p.at, at);
  if (!hop.ok) refuse(hop.why);
  if (!walkableFor(b)(at[0], at[1], p)) refuse('You cannot land there.');
  const left = breathLeft(b, s, tick);
  if (left < b.params.jump.breath_cost) refuse('You are out of breath.');
  touchFlame(ctx);
  if (fallIfDown(ctx)) return;
  const from: Tile = [p.at[0], p.at[1]];
  const levels = Math.max(0, hop.drop);
  const harm = fallHarm(b, s, levels);
  p.breath = { left: left - b.params.jump.breath_cost, at: tick };
  ctx.events.push({ e: 'jump', from, at: [at[0], at[1]], drop: hop.drop, across: hop.across, harm });
  // a bite that is due lands where the player stood
  chaseBites(ctx);
  if (fallIfDown(ctx)) return;
  if (harm >= p.hp) {
    // a fall that takes the last of the health: the body lies where it landed, and nothing there is entered
    p.at = [at[0], at[1]];
    p.movedAt = tick;
    hurt(ctx, harm, 'fall');
    fallIfDown(ctx);
    return;
  }
  if (arrive(ctx, at, jumpGait(from, at, hop.across))) return;
  p.busyUntil = tick + b.params.jump.air_ms;
  if (harm > 0) {
    hurt(ctx, harm, 'fall');
    fallIfDown(ctx);
  }
}

function checkTravel(ctx: Ctx, target: Tile, gait: Gait = 'walk'): void {
  const { b, s, tick } = ctx;
  const from = s.player.at;
  if (!Array.isArray(target) || target.length !== 2 || !target.every(Number.isSafeInteger)) refuse('Where are you?');
  // the pace the load allows (DECISIONS.md, 2026-10-23): a heavy player cannot report a light walk
  const reach = moveReach(b.params, tick - s.player.movedAt, gaitStepMs(b, s, gait));
  const dx = target[0] - from[0];
  const dy = target[1] - from[1];
  if (Math.abs(dx) > reach || Math.abs(dy) > reach) refuse('That is further than a walk goes in that time.');
  if (walkDistance(b, s, from, target, reach) === undefined) {
    if (!walkableFor(b, true)(target[0], target[1], s.player)) refuse('You cannot stand there.');
    refuse('That is further than a walk goes in that time.');
  }
}

/**
 * The player stands on `at` at this tick, and the world acts on that (G30-G33):
 * a hunt in progress bites for the time that has passed, a safe tile ends the
 * hunt and the outing, a hazard that wakes under their feet hurts, and at zero
 * health they fall. Returns true when they fell: that step does nothing else.
 */
function arrive(ctx: Ctx, at: Tile, gait: Gait = 'walk'): boolean {
  const { b, s, tick } = ctx;
  const p = s.player;
  const before = p.at;
  touchFlame(ctx);
  if (fallIfDown(ctx)) return true;
  chaseBites(ctx);
  // a bite that took the last of the health lands where the player stood, before they reach any safe tile
  if (fallIfDown(ctx)) return true;
  p.at = [at[0], at[1]];
  p.movedAt = tick;
  douseInTown(ctx, before);
  gradeEvents(ctx, before);
  if (isSafe(b, s, at)) {
    if (ctx.walkOut === undefined) reachSafety(ctx);
    else {
      // past an expedition's last bell the player stood inside at that bell, and the mist ended the hunt there (G49): nothing is told and nothing given
      p.chase = null;
      closeOuting(ctx);
    }
    if (isTownTile(b, at)) p.town = townAt(b, at) || p.town;
  } else {
    p.outing ??= { gained: {}, solved: [], visited: [] };
    // past an expedition's last bell the mist walks the player out: nothing wakes under this tile (G49)
    if (ctx.walkOut === undefined) {
      leaveDen(ctx);
      strike(ctx, before, at, gait);
    }
  }
  // a tile that took the last of the health is not entered: the fall below wakes the player elsewhere
  if (!ctx.hurt || p.hp > 0) enterPlaces(ctx, at);
  // the signs this step raised, told here so a phone that holds no seed can show them too (REACTIONS 5)
  if (before[0] !== at[0] || before[1] !== at[1]) {
    for (const hit of cuesOnStep(b, s, tick, before, at)) {
      ctx.events.push({ e: 'cue', cue: hit.cue, reaction: hit.reaction, anchor: hit.anchor, x: hit.x, y: hit.y });
    }
  }
  return fallIfDown(ctx);
}

/**
 * What wakes where the player stands now: a pit, a trap or deep water they stepped onto, then a
 * predator that has noticed them. Ground that took the last of the health is a fall (G33), and no
 * hunt begins over it, so nothing is told seen as the player falls.
 */
function strike(ctx: Ctx, before: Tile, at: Tile, gait: Gait): void {
  const { b, s, tick } = ctx;
  const cap = hpCap(b, s);
  const awake = hazardsOf(b).filter((h) => windowOpen(b, h, tick));
  for (const h of awake) {
    if (h.kind !== 'predator' && inRect(at[0], at[1], h.rect) && !inRect(before[0], before[1], h.rect)) {
      hurt(ctx, harmOf(b, cap, h.kind), h.kind, h.id);
    }
  }
  if (ctx.hurt && s.player.hp === 0) return;
  for (const h of awake) {
    if (h.kind !== 'predator' || s.player.chase !== null) continue;
    if (h.round ? sees(b, h, tick, at, gait) : distanceTo(at, h.rect) <= h.reach) {
      s.player.chase = { hazard: h.id, since: tick, bites: 0 };
      ctx.events.push({ e: 'seen', id: h.id });
    }
  }
}

/** A hunt bites by the clock, not by the reports: the bites due since it began, up to the end of the night it began in. */
function chaseBites(ctx: Ctx): void {
  const { b, s, tick } = ctx;
  const chase = s.player.chase;
  if (chase === null) return;
  const h = hazardsOf(b).find((x) => x.id === chase.hazard);
  if (!h) {
    s.player.chase = null;
    return;
  }
  const shut = windowShuts(b, h, chase.since);
  // the night's last tick is the one before `shut`, which is the first tick of day; a walk-out stops the clock at its bell (G49)
  const due = bitesAfter(b, Math.min(tick, shut - 1, ctx.walkOut?.bell ?? tick) - chase.since);
  if (due > chase.bites) {
    hurt(ctx, (due - chase.bites) * harmOf(b, hpCap(b, s), 'predator'), 'predator', h.id);
    chase.bites = due;
    markBitten(ctx);
  }
  if (tick >= shut) s.player.chase = null;
}

/** Two lists of ids as one sorted list, each id once. */
function joined(have: readonly string[], more: readonly string[]): string[] {
  return [...new Set([...have, ...more])].sort();
}

/**
 * A bite marks every quest open when it lands, on the outing it lands on: the outing brings the
 * marks home when it ends safe (`closeOuting`), and a fall drops them with the rest of it (G33),
 * so the giver's line at the hand-in (`talk.done_bitten`) follows the outings that came home. A
 * bite with no outing to carry it (a hunt kept from a state with none) is recorded at once.
 */
function markBitten(ctx: Ctx): void {
  const p = ctx.s.player;
  const open = Object.keys(p.quests).filter((id) => p.quests[id] === 'active');
  if (open.length === 0) return;
  if (p.outing) p.outing.bitten = joined(p.outing.bitten ?? [], open);
  else p.bitten = joined(p.bitten, open);
}

/** The outing ends without a fall, on safe ground or at a walk-out: the bites it carried join the record, and the places it found count. */
function closeOuting(ctx: Ctx): void {
  const p = ctx.s.player;
  if (p.outing?.bitten?.length) p.bitten = joined(p.bitten, p.outing.bitten);
  if (p.outing?.found?.length) p.explored = joined(p.explored ?? [], p.outing.found);
  p.outing = null;
}

/**
 * Entering pays (G63): a place the player stands in for the first time is seen, told once and never
 * again, a fall or not (G66). It counts for the exploration board only once it is brought home, like
 * every find (G33): an outing carries it until it ends safe, and a fall drops it, so the next entry
 * finds it again, silently. A place entered on safe ground is home already and counts at once.
 */
function enterPlaces(ctx: Ctx, at: Tile): void {
  const p = ctx.s.player;
  for (const id of placesAt(ctx.b.map, at[0], at[1])) {
    if (!(p.seen ?? []).includes(id)) {
      p.seen = joined(p.seen ?? [], [id]);
      ctx.events.push({ e: 'place', id });
    }
    if ((p.explored ?? []).includes(id)) continue;
    if (p.outing === null) p.explored = joined(p.explored ?? [], [id]);
    else if (!(p.outing.found ?? []).includes(id)) p.outing.found = [...(p.outing.found ?? []), id];
  }
}

/**
 * The player stands somewhere safe (G30): the outing is over, and a hunt ends here. A hunt outrun
 * (here, or out of a den's reach) gives back what its bites took, up to `refill_bp` of the health cap, and never takes health away
 * (G32): what was lost before the hunt, or to anything but its bites, stays food's to give back, so
 * stepping in and out of a predator's reach heals nothing. A hunt that ended before (at dawn, in a
 * fall, at a walk-out, or with its predator gone) is over already: nothing is told and nothing given.
 */
function reachSafety(ctx: Ctx): void {
  closeOuting(ctx);
  endHunt(ctx);
}

/**
 * A predator with no round keeps its den and is never drawn running, so it hunts only inside its reach: a step out ends
 * the hunt as an outrun one ends. The ground out there is as wild as before, so the outing goes on (G33).
 */
function leaveDen(ctx: Ctx): void {
  const { b, s } = ctx;
  const chase = s.player.chase;
  if (chase === null) return;
  const h = hazardsOf(b).find((x) => x.id === chase.hazard);
  if (h && !h.round && distanceTo(s.player.at, h.rect) > h.reach) endHunt(ctx);
}

/** The hunt under way is outrun: it gives back what its bites took, once, and is told. */
function endHunt(ctx: Ctx): void {
  const { b, s } = ctx;
  const p = s.player;
  const chase = p.chase;
  p.chase = null;
  if (chase === null) return;
  const cap = hpCap(b, s);
  const floor = mulDiv(cap, b.params.hazard.predator.refill_bp, 10_000);
  p.hp = Math.max(p.hp, Math.min(floor, p.hp + chase.bites * harmOf(b, cap, 'predator')));
  ctx.events.push({ e: 'safe', id: chase.hazard, bitten: chase.bites > 0 });
}

/** The most flame time one report settles, in game milliseconds: the client reports every second while she stands in a flame. */
export const FLAME_GAP_MS = 5000;

/** G32 contact accrues up to departure, flame loss or a forced walk-out, whichever comes first. */
function touchFlame(ctx: Ctx): void {
  const { b, s, fireSince } = ctx;
  const p = s.player;
  const fullMs = b.params.fire.touch_full_ms;
  if (fireSince === undefined || p.fireTouchRemainder === undefined || !fullMs) return;
  ctx.fireSince = undefined; // A jump can also call arrive, but settles its departure only once.
  // A gap with no report (a closed tab, a hidden page) is not time spent in the flame: one settle charges at most FLAME_GAP_MS,
  // counted forward from the last time she was known to stand in it (not back from this report, when the flame may be long out).
  const end = Math.min(ctx.tick, ctx.walkOut?.bell ?? ctx.tick, fireSince + FLAME_GAP_MS);
  const since = fireSince;
  if (end <= since) return;
  const id = flameAt(b, s, p.at, end, since);
  if (id === undefined) return;
  const fire = fireOf(s, id)!;
  const ms = Math.min(end, fireEmbersAt(b, s, id, fire)) - Math.max(since, fire.lit);
  if (ms <= 0) return;
  const scaled = ms * hpCap(b, s) + p.fireTouchRemainder;
  const damage = idiv(scaled, fullMs);
  p.fireTouchRemainder = scaled % fullMs;
  if (damage <= 0) return;
  // one hurt line when she steps on the flame, then the bar alone while she stays (the owner's night order, 20.12)
  hurt(ctx, damage, 'fire', id, p.fireTouchTold === true);
  p.fireTouchTold = true;
}

function hurt(ctx: Ctx, amount: number, by: string, id?: string, quiet = false): void {
  const p = ctx.s.player;
  p.hp = Math.max(0, p.hp - amount);
  ctx.hurt = true;
  if (quiet && p.hp > 0) return;
  ctx.events.push(id === undefined ? { e: 'hurt', by, hp: p.hp } : { e: 'hurt', by, id, hp: p.hp });
}

/** Zero health after something took health is a fall (G33). Hunger alone never is. Returns whether the player fell. */
function fallIfDown(ctx: Ctx): boolean {
  if (!ctx.hurt || ctx.s.player.hp > 0) return false;
  fall(ctx);
  return true;
}

/**
 * A fall is clear, and it costs the outing (G33): what the outing brought leaves
 * the bag and lies where the body fell as a pack for a game day (G81; kernel 0.43), and
 * the riddles it solved and the places it first saw are undone, so a quest it
 * advanced starts again from where it stood before. Gold, levels, the camp, what
 * was made and mended, and what was spent are untouched. The player wakes whole in
 * the town they were last in. Every fall lays a pack of its own; an earlier one still lies.
 */
function fall(ctx: Ctx): void {
  const { b, s } = ctx;
  const p = s.player;
  const from: Tile = [p.at[0], p.at[1]];
  const lost: { item: string; qty: number }[] = [];
  const batches: HuntStock = {};
  const spent: Record<string, number> = {};
  const outing = p.outing;
  const finds = outing?.once;
  if (outing) {
    for (const item of Object.keys(outing.gained).sort()) {
      const qty = Math.min(outing.gained[item] ?? 0, p.bag[item] ?? 0);
      if (qty < 1) continue;
      const uses = usesLeaving(p, item, qty);
      if (uses > 0) spent[item] = uses;
      recordHuntBatches(batches, item, removeItem(ctx, item, qty, true));
      lost.push({ item, qty });
    }
    p.solved = p.solved.filter((key) => !outing.solved.includes(key));
    p.visited = p.visited.filter((slot) => !outing.visited.includes(slot));
  }
  // What the body held in both arms returns to its spot; what the outing put in the bag lies in the pack.
  const carry = carriedKind(b, s);
  if (carry !== undefined) {
    delete p.stones!.carry;
    lendStone(b, p, '', carry, ctx.tick);
  }
  const at = reappearTile(b, s, walkableFor(b));
  p.falls += 1;
  let laid: Pack | undefined;
  if (lost.length > 0) {
    const pack: Pack = {
      id: p.falls,
      at: [from[0], from[1]],
      items: Object.fromEntries(lost.map(({ item, qty }) => [item, qty])),
      until: ctx.tick + b.params.day_length_ms,
    };
    if (Object.keys(batches).length > 0) pack.batches = batches;
    if (Object.keys(spent).length > 0) pack.wear = spent;
    const once = onceLeft(finds, pack.items);
    if (once.length > 0) pack.once = once;
    (p.packs ??= []).push(pack);
    laid = pack;
  }
  p.at = at;
  p.movedAt = ctx.tick;
  p.busyUntil = ctx.tick;
  p.hp = hpCap(b, s);
  p.chase = null;
  p.fight = null;
  p.outing = null;
  ctx.fell = true;
  ctx.events.push({ e: 'fall', from, at, lost });
  if (laid) ctx.events.push({ e: 'pack', pack: laid.id, at: laid.at, until: laid.until });
}

/**
 * Take from the pack a fall left (G33, G81): one unit at `index`, or as much as the places and weight of the bag take;
 * the rest stays, with its day. What is taken is a find of the walk the player is on, so a fall on the way home lays it in a
 * pack again. The spoilage clocks of its hunt goods ran on while it lay: what spoiled is gone.
 */
function takePack(ctx: Ctx, id: number, at: Tile, index?: number): void {
  const { b, s, tick } = ctx;
  const p = s.player;
  const pack = (p.packs ?? []).find((k) => k.id === id && k.until > tick);
  if (!pack) refuse('There is nothing like that here.');
  checkAt(ctx, at, { x: pack.at[0], y: pack.at[1], w: 1, h: 1 });
  const drops = packDrops(pack);
  const selected = index === undefined ? undefined : drops[index];
  if (index !== undefined && !selected) refuse('There is nothing like that here.');
  const taken: { item: string; qty: number }[] = [];
  const removed = new Map<string, number>();
  const now = awakeHuntTick(s);
  let heavy = false;
  for (const item of selected ? [selected] : Object.keys(pack.items).sort()) {
    const total = pack.items[item]!;
    const offered = selected ? 1 : total;
    const clocks = pack.batches?.[item];
    const spoiled = clocks ? Math.min(expiredQty(clocks, now), offered) : 0;
    if (spoiled > 0) removeHuntBatches(pack.batches!, item, spoiled);
    const n = offered - spoiled;
    const room = Math.min(placeRoom(b, s, item), weightRoom(b, s, item));
    if (n > 0 && room < 1) heavy = heavy || placeRoom(b, s, item) >= 1;
    const kept = n > 0 ? addItem(ctx, item, n, true, false) : 0;
    if (kept > 0) {
      const outing = p.outing;
      if (outing) outing.gained[item] = (outing.gained[item] ?? 0) + kept;
      if (clocks) recordHuntBatches((p.huntStock ??= { bag: {}, ground: {} }).bag, item, removeHuntBatches(pack.batches!, item, kept));
      taken.push({ item, qty: kept });
    }
    const gone = spoiled + kept;
    removed.set(item, gone);
    if (total > gone) pack.items[item] = total - gone;
    else {
      delete pack.items[item];
      if (pack.wear?.[item]) bagWear(ctx, item, pack.wear[item]);
      delete pack.wear?.[item];
    }
  }
  if (pack.once) {
    const left = onceLeft(pack.once, pack.items);
    // taken back, a find that comes once is at stake again on the walk the player is on
    for (const f of pack.once) if (!left.includes(f) && taken.some((t) => t.item === f.item)) tookOnce(ctx, f.spot, f.item);
    if (left.length > 0) pack.once = left;
    else delete pack.once;
  }
  if (pack.wear && Object.keys(pack.wear).length === 0) delete pack.wear;
  if (pack.batches && Object.keys(pack.batches).length === 0) delete pack.batches;
  if (Object.keys(pack.items).length === 0) {
    p.packs = p.packs!.filter((k) => k !== pack);
  } else if (index !== undefined && selected) {
    if (!removed.get(selected)) {
      if (heavy) refuse(TOO_HEAVY);
      refuseRoom(ctx, [selected]);
    }
    pack.drops = [...drops];
    pack.drops[index] = null;
  } else {
    if (taken.length === 0) {
      if (heavy) refuse(TOO_HEAVY);
      refuseRoom(ctx, Object.keys(pack.items));
    }
    pack.drops = drops.map((item) => {
      const left = item ? removed.get(item) ?? 0 : 0;
      if (!item || left === 0) return item;
      removed.set(item, left - 1);
      return null;
    });
  }
  if (p.packs?.length === 0) delete p.packs;
  ctx.events.push({ e: 'unpack', pack: id, ...(index === undefined ? {} : { index }), items: taken });
}

/**
 * The packs whose game day is over are gone (G81). A stone in one goes home to the spot it came from, as a thrown stone does
 * (a stone with no emptied spot of its kind just leaves the world), counted from the tick the pack ended. A find that comes once
 * goes back to its spot too, which opens again (DECISIONS.md, 2026-10-10, "No way back is ever closed").
 */
function sweepPacks(ctx: Ctx): void {
  const { b, s, tick } = ctx;
  const p = s.player;
  if (!p.packs) return;
  for (const pack of p.packs) {
    if (pack.until > tick) continue;
    for (const find of pack.once ?? []) reopen(ctx, find);
    for (const [item, qty] of Object.entries(pack.items)) {
      if (b.params.liftables[item]?.class !== 'hand') continue;
      for (let i = 0; i < qty; i++) lendStone(b, p, '', item, pack.until);
    }
  }
  p.packs = p.packs.filter((pack) => pack.until > tick);
  if (p.packs.length === 0) delete p.packs;
}

/** A find that comes once went into the bag on an outing: a fall would take it, so the outing remembers its spot. Safe ground has no outing, and there nothing is at stake. */
function tookOnce(ctx: Ctx, spot: string, item: string): void {
  const outing = ctx.s.player.outing;
  if (outing) (outing.once ??= []).push({ spot, item });
}

/** The spot of a find that comes once holds it again: a pocket's own spot as if never dug, a searchable with the row back inside. */
function reopen(ctx: Ctx, { spot, item }: OnceFind): void {
  const { b, s } = ctx;
  if (b.instances[spot]?.kind === 'treasure') delete s.nodes[spot];
  const held = s.searched?.[spot];
  if (b.searchables[spot]?.once && held?.once) held.rows.push(item);
}

// ------------------------------------------------------------------ helpers

function checkAt(ctx: Ctx, at: Tile, target: Rect): void {
  if (!Array.isArray(at) || at.length !== 2 || !Number.isSafeInteger(at[0]) || !Number.isSafeInteger(at[1])) {
    refuse('Where are you?');
  }
  // the standing rule of a position report (`moveTo`, kernel 0.46.0): a place she may stand is a place she may act from
  const walkable = walkableFor(ctx.b, true);
  if (!walkable(at[0], at[1], ctx.s.player)) refuse('You cannot stand there.');
  if (!near(at, target)) refuse('That is too far away.');
  ctx.s.player.at = [at[0], at[1]];
}

function inHours(hour: number, [from, to]: readonly [number, number]): boolean {
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

/** What a unit of a node's time is: `total` split into `parts` whole-millisecond shares that add up to it exactly; `i` is the unit (0-based). */
export function unitShare(total: number, parts: number, i: number): number {
  return idiv(total * (i + 1), parts) - idiv(total * i, parts);
}

/** Agility speeds work: a point takes a fifth of what it takes off a blow's time in a fight (params.per_point.agility_pct), in permille, before the power cap. */
export function agilityWorkPermille(bundle: Bundle, state: PublicState): number {
  return idiv(10 * bundle.params.per_point.agility_pct * attrAt(bundle, state, 'agility'), AGILITY_WORK_DIVISOR);
}
const AGILITY_WORK_DIVISOR = 5;

/** How fast agility alone makes work go, in permille, inside the power cap (R9): what the stats list shows. */
export function workSpeedPermille(bundle: Bundle, state: PublicState): number {
  return clamp(1000 + agilityWorkPermille(bundle, state), 1000, powerCap(bundle, state));
}

/** Rule R9: every speed bonus goes through this one clamp. */
function speedPermille(ctx: Ctx, bonusPermille: number): number {
  return cappedSpeed(ctx.b, ctx.s, bonusPermille);
}

function cappedSpeed(bundle: Bundle, state: PublicState, bonusPermille: number): number {
  return clamp(1000 + bonusPermille, 1000, powerCap(bundle, state));
}

function duration(ctx: Ctx, baseMs: number, speed: number): number {
  return lasting(ctx.b, ctx.s, baseMs, speed);
}

function lasting(bundle: Bundle, state: PublicState, baseMs: number, speed: number): number {
  let ms = Math.max(bundle.params.t_min_ms, mulDivUp(baseMs, 1000, speed));
  // low health slows work (G32): at or below hp_low_pct of the bar, and 0 means only when it is empty
  if (state.player.hp * 100 <= hpCap(bundle, state) * bundle.params.hp_low_pct) ms = idivUp(ms * 3, 2);
  return ms;
}

/**
 * What a tool adds to the speed of the work, in permille, before the power cap (docs/design/COLLECTING.md 3): by its
 * grade, from one table when the work asks for the tool and from the other when it only helps bare hands (a pick or a
 * hammer on a mined node). The last entry holds for the grades above it; no tool adds nothing.
 */
export function toolSpeedPermille(bundle: Bundle, item: string | undefined, helps: boolean): number {
  if (item === undefined) return 0;
  const table = helps ? bundle.params.helper_speed_permille : bundle.params.tool_speed_permille;
  const tier = bundle.items[item]?.tool?.tier ?? 1;
  return table[Math.min(tier, table.length) - 1] ?? 0;
}

/** How long a node takes this player from its first unit to its last with `item` in hand (none: bare hands): the kernel's own time, and the seconds a tool's card shows. */
export function gatherMs(bundle: Bundle, state: PublicState, r: Pick<ResourceDef, 'active_ms' | 'tool'>, item?: string): number {
  const bonus = toolSpeedPermille(bundle, item, !r.tool) + agilityWorkPermille(bundle, state) + 10 * effectValue(bundle, state, 'gather_speed_pct');
  return lasting(bundle, state, r.active_ms, cappedSpeed(bundle, state, bonus));
}

/** How long a dig takes this player with `item` in hand (none: a find picked up by hand); see `gatherMs`. */
export function digMs(bundle: Bundle, state: PublicState, d: Pick<TreasureDef, 'active_ms'>, item?: string): number {
  const bonus = toolSpeedPermille(bundle, item, false) + agilityWorkPermille(bundle, state) + 10 * effectValue(bundle, state, 'dig_speed_pct');
  return lasting(bundle, state, d.active_ms, cappedSpeed(bundle, state, bonus));
}

function busy(ctx: Ctx, verb: string, ms: number, tool?: string): void {
  ctx.s.player.busyUntil = ctx.tick + ms;
  ctx.events.push({ e: 'busy', verb, ms, ...(tool === undefined ? {} : { tool }) });
}

/** The tool kinds that help break a mined node; none is needed. */
export const MINE_TOOLS: readonly string[] = ['pick', 'hammer'];

/**
 * The highest-tier tool of these kinds in the bag; on a tier tie a lasting one (no `uses`) wins, then the first id
 * (QUARRYING 6), so a made tool never wears while a lasting one of its tier lies in the bag. None: undefined.
 */
function bestTool(ctx: Ctx, kinds: readonly string[]): string | undefined {
  const { b, s } = ctx;
  let best: string | undefined;
  for (const id of Object.keys(s.player.bag).sort()) {
    const tool = b.items[id]?.tool;
    if (!tool || !kinds.includes(tool.kind) || (s.player.bag[id] ?? 0) < 1) continue;
    const held = best === undefined ? undefined : b.items[best]?.tool;
    if (!held || tool.tier > held.tier || (tool.tier === held.tier && tool.uses === undefined && held.uses !== undefined)) best = id;
  }
  return best;
}

function requireTool(ctx: Ctx, kind: string): string {
  const best = bestTool(ctx, [kind]);
  if (!best) refuse(`You need ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} for this.`);
  return best;
}

function wearTool(ctx: Ctx, itemId: string): void {
  const { b, s } = ctx;
  const uses = b.items[itemId]?.tool?.uses;
  // a tool with no uses lasts (DECISIONS.md, 2026-10-09: the crafting economy)
  if (uses === undefined) return;
  const worn = (s.player.wear[itemId] ?? 0) + 1;
  if (worn >= uses) {
    removeItem(ctx, itemId, 1);
    delete s.player.wear[itemId];
    ctx.events.push({ e: 'tool_broke', item: itemId });
  } else {
    s.player.wear[itemId] = worn;
  }
}

function setSnare(ctx: Ctx, tile: Tile): void {
  const { b, s, tick } = ctx;
  checkHuntTile(ctx, tile);
  if (!snareGround(b, s, tile)) refuse('Set snares on meadow ground.');
  if (snareAt(s, tile)) refuse('There is already a snare here.');
  if ((s.player.bag[SNARE_ITEM] ?? 0) < 1) refuse('You need a snare.');
  removeItem(ctx, SNARE_ITEM, 1, true);
  (s.player.snares ??= []).push({ at: [...tile], kind: snarePrey(b, tile), readyDay: valleyDay(b, tick) + 1 });
}

function checkSnare(ctx: Ctx, tile: Tile): void {
  const { b, s, tick } = ctx;
  checkHuntTile(ctx, tile);
  const snare = snareAt(s, tile);
  if (!snare) refuse('There is no snare here.');
  const day = valleyDay(b, tick);
  if (snare.checkedDay === day) refuse('Snare already checked today.');
  snare.checkedDay = day;
  // A catch stays in the snare until this check. The carcass clock starts here.
  if (day >= snare.readyDay && snare.kind && snareKind(b, snare.kind)) {
    placeCarcass(b, s, snare.kind, tile, 1, tick);
    snare.readyDay = day + 1;
    ctx.events.push({ e: 'take_prey' });
  } else {
    ctx.events.push({ e: 'nothing', verb: 'check_snare' });
  }
}

function checkHuntTile(ctx: Ctx, tile: Tile): void {
  if (!Array.isArray(tile) || tile.length !== 2 || !tile.every(Number.isSafeInteger)) refuse('Where are you?');
  checkAt(ctx, ctx.s.player.at, { x: tile[0], y: tile[1], w: 1, h: 1 });
}

/** Arrange the bag (DECISIONS.md, 2026-12-09): move one entry on the grid; no time passes. */
function arrange(ctx: Ctx, from: Tile, to: Tile): void {
  const { b, s } = ctx;
  for (const c of [from, to]) if (!Array.isArray(c) || c.length !== 2 || !Number.isSafeInteger(c[0]) || !Number.isSafeInteger(c[1])) refuse('That spot is off the bag.');
  const input = { grid: bagGrid(b, s), stack: b.params.place_stack, sizeOf: (id: string) => itemSize(b, id), layout: bagLayout(b, s).layout };
  const r = arrangeEntry(input, from, to);
  if ('refused' in r) refuse(r.refused);
  s.player.layout = r.layout;
}

/** Repack the bag by `sortGrid`. A repack that would leave more over than now is not made. */
function sortBag(ctx: Ctx): void {
  const { b, s } = ctx;
  const loose = looseCounts(b, s, {});
  const packed = sortGrid({ grid: bagGrid(b, s), stack: b.params.place_stack, sizeOf: (id) => itemSize(b, id), loose });
  if (unplacedCount(packed) > unplacedWith(b, s, {})) refuse('The bag cannot be packed tighter.');
  s.player.layout = packed.layout;
}

const emptyPlaces = (): QuickPlaces => ({ at: Array.from({ length: QUICK_PLACES }, () => null), had: [] });

/** Put a thing in a quick place, or empty it; no time passes. */
function placeQuick(ctx: Ctx, place: number, item: string | null): void {
  const p = ctx.s.player;
  if (!Number.isSafeInteger(place) || place < 0 || place >= QUICK_PLACES) refuse('There is no such place.');
  const quick = p.quick ?? emptyPlaces();
  if (item === null) {
    if (quick.at[place] === null) refuse('That place is empty.');
    quick.at[place] = null;
    return;
  }
  const from = quick.at.indexOf(item);
  if (!Object.hasOwn(ctx.b.items, item) || (from < 0 && (p.bag[item] ?? 0) < 1)) refuse('You do not have that.');
  if (from >= 0) quick.at[from] = quick.at[place]!;
  quick.at[place] = item;
  if (!quick.had.includes(item)) quick.had.push(item);
  p.quick = quick;
}

/** A thing that came into the bag takes the first free quick place, once in a game for each id. */
function fillQuick(p: State['player'], item: string): void {
  const free = p.quick?.at.indexOf(null) ?? -1;
  if (!p.quick || free < 0 || p.quick.had.includes(item)) return;
  p.quick.at[free] = item;
  p.quick.had.push(item);
}

/** Put down what is not worn on the player's tile (DECISIONS.md, 2026-10-23). */
function drop(ctx: Ctx, itemId: string, qty: number): void {
  const p = ctx.s.player;
  checkQty(qty);
  let worn = 0;
  for (const layer of [p.worn, p.looks]) for (const id of Object.values(layer)) if (id === itemId) worn++;
  if ((p.bag[itemId] ?? 0) - worn < qty) refuse(worn > 0 ? 'Take it off before you put it down.' : 'You do not have enough.');
  // a stone put down joins a pile on this tile and the stones of its area (DECISIONS.md, 2026-11-22): the pile's height and the area's cap
  if (ctx.b.params.liftables[itemId]?.class === 'hand') {
    const why = whyNoRoom(ctx.b, ctx.s, p.at, qty);
    if (why) refuse(why);
  }
  const uses = usesLeaving(p, itemId, qty);
  const gained = p.outing?.gained[itemId] ?? 0;
  const once = p.outing?.once ?? [];
  dropItem(ctx, itemId, qty, removeItem(ctx, itemId, qty, true));
  // the finds leave the bag first: put down they are finds still
  markFinds(ctx, itemId, gained - (p.outing?.gained[itemId] ?? 0), once.filter((f) => !(p.outing?.once ?? []).includes(f)));
  if (uses > 0) {
    const key = groundKey(p.at);
    const pile = p.ground![key]!;
    joinWear(ctx, ((p.groundWear ??= {})[key] ??= {}), itemId, uses, () => (pile[itemId]! -= 1));
    if (Object.keys(p.groundWear[key]!).length === 0) delete p.groundWear[key];
  }
}

/** The uses already taken that leave the bag with `qty` units of a tool: the unit in hand goes last, so only every unit takes them along. Read before the units go. */
function usesLeaving(p: State['player'], itemId: string, qty: number): number {
  return qty === p.bag[itemId] ? (p.wear[itemId] ?? 0) : 0;
}

/** A worn tool joins others of its kind, one of which may be worn too (`mergeWear`); `spend` takes the unit used up. */
function joinWear(ctx: Ctx, book: Record<string, number>, itemId: string, spent: number, spend: () => void): void {
  const uses = ctx.b.items[itemId]?.tool?.uses;
  if (uses === undefined) return;
  const joined = mergeWear(uses, book[itemId] ?? 0, spent);
  if (joined.spent) {
    spend();
    ctx.events.push({ e: 'tool_broke', item: itemId });
  }
  if (joined.wear > 0) book[itemId] = joined.wear;
  else delete book[itemId];
}

/** The uses taken from a tool that came back into the bag, from the ground or from a pack. */
function bagWear(ctx: Ctx, itemId: string, spent: number): void {
  joinWear(ctx, ctx.s.player.wear, itemId, spent, () => removeItem(ctx, itemId, 1, true));
}

function dropItem(ctx: Ctx, itemId: string, qty: number, batches: HuntBatch[]): void {
  const p = ctx.s.player;
  const at: Tile = [...p.at];
  const key = groundKey(at);
  const pile = ((p.ground ??= {})[key] ??= {});
  pile[itemId] = (pile[itemId] ?? 0) + qty;
  if (batches.length > 0) {
    const stock = (p.huntStock ??= { bag: {}, ground: {} });
    recordHuntBatches((stock.ground[key] ??= {}), itemId, batches);
  }
  ctx.events.push({ e: 'drop', item: itemId, qty, at });
}

/** What was given and found no room in the bag: it lies on the player's tile, its spoilage clock started. */
function layRest(ctx: Ctx, itemId: string, qty: number): void {
  const until = huntGoodsExpiry(ctx.b, itemId, awakeHuntTick(ctx.s));
  dropItem(ctx, itemId, qty, until === undefined ? [] : [{ qty, until }]);
}

/** A find that lies on the ground, put down, thrown or with no room in the bag, is not home yet (G33). On safe ground there is no walk and nothing is at stake. */
function markFinds(ctx: Ctx, itemId: string, qty: number, once: readonly OnceFind[] = [], key = groundKey(ctx.s.player.at)): void {
  const p = ctx.s.player;
  if (!p.outing || qty < 1) return;
  const finds = ((p.groundFinds ??= {})[key] ??= { items: {} });
  finds.items[itemId] = (finds.items[itemId] ?? 0) + qty;
  if (once.length > 0) finds.once = [...(finds.once ?? []), ...once];
}

/** `kept` of the `n` that lay on a tile went into the bag. What was brought from home goes first; the finds among the rest are at stake on this walk, or home when there is none. */
function pickFinds(ctx: Ctx, key: string, itemId: string, n: number, kept: number): void {
  const p = ctx.s.player;
  const finds = p.groundFinds?.[key];
  const lay = Math.min(finds?.items[itemId] ?? 0, n);
  const up = Math.max(0, kept - (n - lay));
  if (!finds || up < 1) return;
  finds.items[itemId] = lay - up;
  if (p.outing) p.outing.gained[itemId] = (p.outing.gained[itemId] ?? 0) + up;
  const left = onceLeft(finds.once, finds.items);
  for (const f of finds.once ?? []) if (f.item === itemId && !left.includes(f)) tookOnce(ctx, f.spot, f.item);
  finds.once = left;
}

/** A pile that shrank (spoiled goods, a tool used up, a stone gone home) holds no more finds than units. */
function trimFinds(p: State['player']): void {
  if (!p.groundFinds) return;
  for (const [key, finds] of Object.entries(p.groundFinds)) {
    for (const [item, qty] of Object.entries(finds.items)) {
      const left = Math.min(qty, p.ground?.[key]?.[item] ?? 0);
      if (left > 0) finds.items[item] = left;
      else delete finds.items[item];
    }
    const once = onceLeft(finds.once, finds.items);
    if (once.length > 0) finds.once = once;
    else delete finds.once;
    if (Object.keys(finds.items).length === 0) delete p.groundFinds[key];
  }
  if (Object.keys(p.groundFinds).length === 0) delete p.groundFinds;
}

/** Pick up a dropped thing from the tile the player stands on: as much as the places and the weight take. */
function pickUp(ctx: Ctx, itemId: string, qty?: number): void {
  const { b, s } = ctx;
  const p = s.player;
  // a burning torch is named by its fire, so it is never taken for an unlit one lying in the pile here
  if (isTorchFire(itemId)) return pickUpTorch(ctx, itemId);
  const key = groundKey(p.at);
  const pile = p.ground?.[key];
  const n = pile?.[itemId] ?? 0;
  if (!pile || n < 1) refuse('There is nothing like that here.');
  // a part of a pile (DECISIONS.md, 2026-11-22: a pile is taken apart); left out, all of it as before
  if (qty !== undefined) checkQty(qty);
  if (placeRoom(b, s, itemId) < 1) refuseRoom(ctx, [itemId]);
  if (weightRoom(b, s, itemId) < 1) refuse(TOO_HEAVY);
  const kept = addItem(ctx, itemId, Math.min(n, qty ?? n), false, false);
  pickFinds(ctx, key, itemId, n, kept);
  if (b.params.liftables[itemId]?.class === 'hand') unloan(p, key, itemId, kept);
  const stock = p.huntStock?.ground[key];
  if (p.huntStock && stock) {
    recordHuntBatches(p.huntStock.bag, itemId, removeHuntBatches(stock, itemId, kept));
    if (Object.keys(stock).length === 0) delete p.huntStock.ground[key];
  }
  if (kept < n) pile[itemId] = n - kept;
  else delete pile[itemId];
  if (Object.keys(pile).length === 0) delete p.ground![key];
  const spent = kept < n ? undefined : p.groundWear?.[key]?.[itemId];
  if (spent !== undefined) {
    delete p.groundWear![key]![itemId];
    if (Object.keys(p.groundWear![key]!).length === 0) delete p.groundWear![key];
    bagWear(ctx, itemId, spent);
  }
}

// ------------------------------------------------------------------ loose objects

/** Lift what was put down or thrown here first, then the object at the map spot. */
function lift(ctx: Ctx, kind: string, qty = 1): void {
  const { b, s } = ctx;
  const p = s.player;
  const entry = b.params.liftables[kind];
  if (entry?.class !== 'hand' && entry?.class !== 'arms') refuse('That cannot be lifted.');
  checkQty(qty);
  if (p.fight != null) refuse('Not during a fight.');
  const at: Tile = [...p.at];
  const key = groundKey(at);
  const spot = standingAt(b, s, at) ?? (ctx.replay === true ? stoodHere(b, s, at) : undefined);
  const spotIndex = spot?.kind === kind ? spot.index : undefined;
  const lying = lyingAt(b, s, at).placed[kind] ?? 0;
  const total = lying + (spotIndex === undefined ? 0 : 1);
  if (total < 1) refuse(`There is no ${entry.name} here.`);
  const book = stoneBook(p);
  let lifted = 1;
  if (entry.class === 'arms') {
    if (heldTorch(b, s)) refuse('One hand holds the torch, and this takes both.');
    if (loadWeight(b, s) + entry.weight > loadMax(b, s)) refuse('That stone is too heavy for you.');
    if (removeLoose(b, p, key, kind)) unloan(p, key, kind, 1);
    else book.taken[String(spotIndex)] = true;
    book.carry = kind;
  } else {
    const places = placeRoom(b, s, kind);
    const room = weightRoom(b, s, kind);
    if (places < 1) refuseRoom(ctx, [kind]);
    if (room < 1) refuse(TOO_HEAVY);
    lifted = Math.min(qty, total, places, room);
    const fromLying = Math.min(lifted, lying);
    if (fromLying > 0) pickUp(ctx, kind, fromLying);
    if (lifted > fromLying && spotIndex !== undefined) {
      // The map's object counts as an outing gain, like what a node gives.
      take(ctx, kind, 1);
      book.taken[String(spotIndex)] = true;
    }
  }
  ctx.events.push({ e: 'lift', kind, qty: lifted, at });
  // one hand takes a small thing in passing; both arms and the back take the lift's own time
  if (entry.class === 'arms' || !takenAtOnce(s)) busy(ctx, 'lift', b.params.stones.lift_ms);
}

function setDown(ctx: Ctx): void {
  const { b, s } = ctx;
  const p = s.player;
  const kind = carriedKind(b, s);
  if (kind === undefined) refuse('You are not holding a stone.');
  const why = whyNoRoom(b, s, p.at);
  if (why) refuse(why);
  const at: Tile = [...p.at];
  placeLoose(b, p, groundKey(at), kind);
  delete p.stones!.carry;
  ctx.events.push({ e: 'setdown', kind, at, count: lyingAt(b, s, at).count });
  busy(ctx, 'setdown', b.params.stones.lift_ms);
}

function pushLoose(ctx: Ctx, kind: string, target: Tile): void {
  const { b, s } = ctx;
  const p = s.player;
  if (b.params.liftables[kind]?.class !== 'push') refuse('That cannot be pushed.');
  if (p.fight != null) refuse('Not during a fight.');
  if (!Array.isArray(target) || target.length !== 2 || !target.every(Number.isSafeInteger)) refuse('Push an object next to you.');
  const [x, y] = target;
  const dx = x - p.at[0];
  const dy = y - p.at[1];
  if (Math.abs(dx) + Math.abs(dy) !== 1) refuse('Push an object next to you.');
  const at: Tile = [x + dx, y + dy];
  if (!walkableFor(b)(at[0], at[1], p) || tagAt(b.map, ...at) === 'water' || levelAt(b.map, ...target) !== levelAt(b.map, ...at)) {
    refuse('There is no clear ground to push it onto.');
  }
  const why = whyNoRoom(b, s, at, 1, target);
  if (why) refuse(why);
  if (!removeLoose(b, p, groundKey(target), kind)) {
    const spot = standingAt(b, s, target);
    if (spot?.kind !== kind) refuse('There is nothing like that here.');
    stoneBook(p).taken[spot.index] = true;
  }
  placeLoose(b, p, groundKey(at), kind);
  ctx.events.push({ e: 'push', kind, from: target, at });
}

/** Throw by the same flight the aim line reads, then put the object on loan until its return. */
function throwLoose(ctx: Ctx, aim: Tile, requested?: string, power: number = FULL_POWER, prey?: number, stands?: Tile): void {
  const { b, s, tick } = ctx;
  const p = s.player;
  if (!Array.isArray(aim) || aim.length !== 2 || !Number.isSafeInteger(aim[0]) || !Number.isSafeInteger(aim[1])) refuse('Aim at a tile.');
  if (!Number.isSafeInteger(power) || power < b.params.stones.throw_min_power || power > FULL_POWER) refuse('That is not a throw.');
  if (p.fight != null) refuse('Not during a fight.');
  const kind = throwKind(b, s, requested);
  if (kind === undefined) refuse(requested !== undefined && isTorch(b, requested) ? 'Only a torch burning in your hand is thrown.' : 'You have no stone to throw.');
  const flight = throwFlight(b, s, kind, aim, power);
  if ('error' in flight) refuse(flight.error);
  if (isTorch(b, kind)) return throwTorch(ctx, kind, flight, prey);
  const game = prey === undefined ? undefined : stonePrey(b, s, tick, prey, p.at, stands);
  if (prey !== undefined && !game) refuse('No small game in reach.');
  if (game && b.params.liftables[kind]?.class !== 'hand') refuse('That is too heavy to take small game.');
  // a stone that strikes the animal is spent on it; one that does not lands where the flight ends, and the animal is left alone
  const seat = game && prey !== undefined ? seatOf(b, s, prey) ?? game : undefined;
  if (game && seat && flightHits(b, flight, stands ?? [seat.x, seat.y])) {
    removeItem(ctx, kind, 1, true);
    (p.preyReturns ??= {})[preyKey(game)] = tick + refillMs(b.params, huntOf(b, game.kind)?.spawn);
    const carcass = placeCarcass(b, s, game.kind, stands ? [stands[0], stands[1]] : [seat.x, seat.y], 1, tick);
    // it comes back at another spot of its kind, drawn now from the world's key (public #930); the time is `refill_min` minutes, else `refill_d` days (`refillMs`)
    drawSeat(b, s, s.seed, prey!, carcass.id);
    ctx.events.push({ e: 'stone_thrown', kind, from: flight.from, touch: flight.touch, at: null, ms: b.params.stones.throw_ms });
    ctx.events.push({ e: 'take_prey' });
    busy(ctx, 'throw', b.params.stones.throw_ms);
    return;
  }
  if (flight.rest) {
    const why = whyNoRoom(b, s, flight.rest);
    if (why) refuse(why);
  }
  const gained = p.outing?.gained[kind] ?? 0;
  if (b.params.liftables[kind]?.class === 'hand') removeItem(ctx, kind, 1, true);
  else delete p.stones!.carry;
  const key = flight.rest ? groundKey(flight.rest) : '';
  if (flight.rest) {
    placeLoose(b, p, key, kind);
    markFinds(ctx, kind, gained - (p.outing?.gained[kind] ?? 0), [], key);
  }
  lendStone(b, p, key, kind, tick);
  ctx.events.push({ e: 'stone_thrown', kind, from: flight.from, touch: flight.touch, at: flight.rest ?? null, ms: b.params.stones.throw_ms });
  busy(ctx, 'throw', b.params.stones.throw_ms);
}

/**
 * Dress a taken animal (docs/design/HUNTING.md section 6): stand by it and spend its size in steps, six steps a part and
 * one action a part so each stays inside the action cap (G43): a small animal is one part, a medium two, a large four.
 * With the last part its goods come at its grade; what the bag has no room for lies where the player stands, like a
 * dropped thing (a carcass may lie where nobody walks). A carcass that has lain too long gives less (its meat first) and
 * then nothing. No tool, no level and no experience yet: the hunting profession waits for the combat rules (G35); the
 * value table pays the goods.
 */
function dress(ctx: Ctx, carcassId: number, at: Tile): void {
  const { b, s } = ctx;
  const p = s.player;
  const list = p.carcasses ?? [];
  const c = list.find((x) => x.id === carcassId);
  if (!c) refuse('There is nothing to dress here.');
  checkAt(ctx, at, { x: c.at[0], y: c.at[1], w: 1, h: 1 });
  const hunt = huntOf(b, c.kind);
  const goods = carcassGoods(b, c, awakeHuntTick(s));
  if (!hunt || goods.length === 0) refuse('Nothing is left of it.');
  if (goods.every((g) => placeRoom(b, s, g.item) < 1)) refuseRoom(ctx, goods.map((g) => g.item));
  if (loadWeight(b, s) >= loadMax(b, s)) refuse(TOO_HEAVY);
  const ms = duration(ctx, dressPartMs(b.params), speedPermille(ctx, 0));
  const done = (c.dressed ?? 0) + 1;
  const left = DRESS_PARTS[hunt.size] - done;
  if (left > 0) {
    c.dressed = done;
    busy(ctx, 'dress', ms);
    ctx.events.push({ e: 'dress', kind: c.kind, grade: c.grade, goods: [], left });
    return;
  }
  for (const g of goods) {
    // quiet: the drop event below says where the rest went
    const kept = take(ctx, g.item, g.qty, true);
    if (kept < g.qty) {
      layRest(ctx, g.item, g.qty - kept);
      markFinds(ctx, g.item, g.qty - kept);
    }
  }
  p.carcasses = list.filter((x) => x.id !== carcassId);
  busy(ctx, 'dress', ms);
  ctx.events.push({ e: 'dress', kind: c.kind, grade: c.grade, goods, left: 0 });
}

/** The units are the player's: counted in the bag and known to the journal. Asks no room: the caller did, or hangs it on the body. */
function gain(ctx: Ctx, itemId: string, qty: number, fresh = true): void {
  const { b, s } = ctx;
  s.player.bag[itemId] = (s.player.bag[itemId] ?? 0) + qty;
  const until = fresh ? huntGoodsExpiry(b, itemId, awakeHuntTick(s)) : undefined;
  if (until !== undefined) {
    const stock = (s.player.huntStock ??= { bag: {}, ground: {} });
    recordHuntBatches(stock.bag, itemId, [{ qty, until }]);
  }
  ctx.events.push({ e: 'gain', item: itemId, qty });
  fillQuick(s.player, itemId);
  if (!s.player.journal.includes(itemId)) {
    s.player.journal = [...s.player.journal, itemId].sort();
    ctx.events.push({ e: 'discover', item: itemId });
  }
}

/** Put something into the bag; returns how many fit. */
function addItem(ctx: Ctx, itemId: string, qty: number, quiet = false, fresh = true): number {
  const { b, s } = ctx;
  const room = Math.min(placeRoom(b, s, itemId), weightRoom(b, s, itemId));
  const kept = Math.min(qty, room);
  if (kept > 0) gain(ctx, itemId, kept, fresh);
  // quiet: the caller says itself where the rest went
  if (kept < qty && !quiet) ctx.events.push({ e: 'bag_full', item: itemId, qty: qty - kept });
  return kept;
}

/** What the world gives (gathering, digging, dressing): into the bag, and onto the outing's account when the player is out (G33). Returns how many fit. */
function take(ctx: Ctx, itemId: string, qty: number, quiet = false): number {
  const kept = addItem(ctx, itemId, qty, quiet);
  const outing = ctx.s.player.outing;
  if (outing && kept > 0) outing.gained[itemId] = (outing.gained[itemId] ?? 0) + kept;
  return kept;
}

function removeItem(ctx: Ctx, itemId: string, qty: number, quiet = false): HuntBatch[] {
  const bag = ctx.s.player.bag;
  const left = (bag[itemId] ?? 0) - qty;
  if (left < 0) refuse('You do not have enough.');
  if (left === 0) {
    delete bag[itemId];
    // the uses spent leave with the last unit
    delete ctx.s.player.wear[itemId];
  } else bag[itemId] = left;
  // what is spent comes out of the outing's finds first, so a fall never takes back more than is left of them
  const outing = ctx.s.player.outing;
  const gained = outing?.gained[itemId];
  if (outing && gained !== undefined) {
    if (gained > qty) outing.gained[itemId] = gained - qty;
    else delete outing.gained[itemId];
    if (outing.once) {
      const once = onceLeft(outing.once, outing.gained);
      if (once.length > 0) outing.once = once;
      else delete outing.once;
    }
  }
  if (!quiet) ctx.events.push({ e: 'spend', item: itemId, qty });
  // a worn unit that leaves the bag comes off
  for (const off of fitWorn(ctx.b, ctx.s, itemId)) ctx.events.push({ e: 'unwear', ...off });
  const stock = ctx.s.player.huntStock;
  return stock ? removeHuntBatches(stock.bag, itemId, qty) : [];
}

function removeHuntBatches(stock: HuntStock, item: string, qty: number): HuntBatch[] {
  const batches = stock[item];
  if (!batches) return [];
  const removed = takeHuntBatches(batches, qty);
  if (batches.length === 0) delete stock[item];
  return removed;
}

function spoilHuntStock(ctx: Ctx): void {
  const { s } = ctx;
  const p = s.player;
  const now = awakeHuntTick(s);
  const stock = p.huntStock;
  if (!stock) return;
  for (const [item, batches] of Object.entries(stock.bag)) {
    const qty = Math.min(expiredQty(batches, now), p.bag[item] ?? 0);
    if (qty === 0) continue;
    removeItem(ctx, item, qty, true);
    ctx.events.push({ e: 'spoil', item, qty });
  }
  for (const [key, items] of Object.entries(stock.ground)) {
    const pile = p.ground?.[key];
    for (const [item, batches] of Object.entries(items)) {
      const qty = expiredQty(batches, now);
      if (qty === 0) continue;
      removeHuntBatches(items, item, qty);
      if (!pile) continue;
      const left = (pile[item] ?? 0) - qty;
      if (left > 0) pile[item] = left;
      else delete pile[item];
      // the finds spoil first: what is left is hers before it is at stake
      const finds = p.groundFinds?.[key]?.items;
      if (finds?.[item]) finds[item] = Math.max(0, finds[item] - qty);
    }
    if (pile && Object.keys(pile).length === 0) delete p.ground![key];
    if (Object.keys(items).length === 0) delete stock.ground[key];
  }
}

function expiredQty(batches: HuntBatch[], now: number): number {
  let qty = 0;
  for (const batch of batches) {
    if (batch.until > now) break;
    qty += batch.qty;
  }
  return qty;
}

function learnRecipe(ctx: Ctx, recipeId: string): void {
  const p = ctx.s.player;
  const recipe = ctx.b.recipes[recipeId];
  if (!recipe || !recipeOpen(ctx.b, recipe) || p.recipes.includes(recipeId)) return;
  p.recipes = [...p.recipes, recipeId].sort();
  ctx.events.push({ e: 'learn', recipe: recipeId });
}

function gainXp(ctx: Ctx, verb: Verb, ms: number): void {
  gainProfessionXp(ctx, ctx.b.verbs[verb], ms);
}

function gainProfessionXp(ctx: Ctx, id: string, ms: number): void {
  const { b, s } = ctx;
  const before = professionLevel(b, s, id);
  s.player.xp[id] = (s.player.xp[id] ?? 0) + ms;
  const after = professionLevel(b, s, id);
  if (after > before) ctx.events.push({ e: 'level', profession: id, level: after });
}

/** Stable text of a state, for saves and for comparing two runs. */
export function serialize(state: State): string {
  return canonical(state);
}

/** Combat uses the same hurt and fall path as hazards. Time here is game milliseconds. Pure. */
export function fightHurt(bundle: Bundle, state: State, amount: number, foe: string, tick: number): { state: State; events: GameEvent[] } {
  const ctx: Ctx = { b: bundle, s: structuredClone(state), tick, events: [], hurt: false, fell: false };
  ageBurntPlaces(bundle, ctx.s, tick);
  ctx.s.tick = tick;
  expireBranch(ctx);
  hurt(ctx, amount, 'foe', foe);
  fallIfDown(ctx);
  // a fall in a fight ends no step, so the torch of who fell goes out here
  if (ctx.fell) settleTorches(ctx);
  return { state: ctx.s, events: ctx.events };
}

/** G49 at the fight boundary: reuse expedition accounting and the existing walk-out. */
export function fightBell(bundle: Bundle, state: State, tick: number): { state: State; events: GameEvent[] } | undefined {
  const ctx: Ctx = { b: bundle, s: state, tick, events: [], hurt: false, fell: false };
  ctx.walkOut = walkOutDue(ctx);
  if (!ctx.walkOut) return undefined;
  ctx.s = structuredClone(state);
  ageBurntPlaces(bundle, ctx.s, tick);
  ctx.s.tick = tick;
  expireBranch(ctx);
  expeditions(ctx);
  douseInTown(ctx);
  return { state: ctx.s, events: ctx.events };
}
