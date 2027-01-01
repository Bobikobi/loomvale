/**
 * The bundle: every validated content file merged into one object the kernel
 * reads. `pnpm bundle` builds it; the client and (from stage 2) the server
 * load the same bundle, so both run the same rules on the same data.
 */
import { idiv, idivUp } from './num';
import type {
  Camp,
  ClassDef,
  CreatorProfile,
  Expedition,
  GameMap,
  ItemDef,
  NodeSizeName,
  ParamsBody,
  Npc,
  Passage,
  Pocket,
  Profession,
  Quest,
  Race,
  RarityName,
  Reaction,
  Recipe,
  Resource,
  Restore,
  School,
  Search,
  SeaEventDef as SeaEventBody,
  Shop,
  Treasure,
  WearSetDef,
} from '@game/schema';

export type { BodyEffectName } from '@game/schema';

export interface Meta {
  id: string;
  creator: string;
  title: string;
  /** The file this definition came from, relative to content/. */
  file: string;
  ai_tools?: string[];
}

export type ItemInfo = ItemDef & { creator: string; file: string };
/** A class an extension declares under a base class (DECISIONS.md, 2026-10-09). */
export type ClassInfo = ClassDef & { creator: string; file: string };
/** A clothing set's content-owned full-set bonus. */
export type WearSetInfo = WearSetDef & { creator: string; file: string };
export type ResourceDef = Meta & Resource;
export type TreasureDef = Meta & Treasure;
export type SearchDef = Meta & Search;
/** `template`: the recipe template the assembler expanded this recipe from. */
export type RecipeDef = Meta & Recipe & { template?: string };
export type NpcDef = Meta & Npc;
export type QuestDef = Meta & Quest;
export type ExpeditionDef = Meta & Expedition;
/** A way across water (docs/design/SEA_CROSSING.md): board at a jetty, sail, meet the one event drawn, land. */
export type PassageDef = Meta & Passage;
export type SeaEventDef = SeaEventBody;
export type RestoreDef = Meta & Restore;
export type CampDef = Meta & Camp;
/** A race the player picks at the title (DECISIONS.md, 2026-10-22). */
export type RaceDef = Meta & Race;
/** A wake pocket a new game is drawn into by the seed (DECISIONS.md, 2026-10-22). */
export type PocketDef = Meta & Pocket;
export type ProfessionDef = Meta & Profession;
/** A wing of the skill tree (docs/design/GROWTH.md section 4): a profession's nodes and the races' corners. */
export type SchoolDef = Meta & School;
/** A shop as the bundle holds it: every offer carries its price, a left-out one filled by the build at the R8 floor. */
export type ShopDef = Meta & Omit<Shop, 'sells'> & { sells: { item: string; price_mg: number }[] };
export type MapDef = Meta & GameMap;
/** A world reaction (docs/design/REACTIONS.md): read by reactions.ts, never run. */
export type ReactionDef = Meta & Reaction;

/** A living fire's numbers (GRUNT CR-110), read by the client only. */
export interface Flicker {
  band_pct: number;
  step_min_ms: number;
  step_max_ms: number;
  frame_jitter_pct: number;
  start_spread_ms: number;
  ember_per_s: number;
  spark_gap_min_s: number;
  spark_gap_max_s: number;
}

/** How a predator is heard far off and near, and how its bite is drawn (NEXT.md 12 c). Display only: no rule reads it. */
export interface Telegraph {
  howl_tiles: number;
  howl_pct: number;
  howl_gap_min_s: number;
  howl_gap_max_s: number;
  near_tiles: number;
  near_pct: number;
  near_curve: number;
  dash_ms: number;
  lunge_ms: number;
  lunge_px: number;
  flinch_ms: number;
  flinch_px: number;
  hit_ms: number;
}

type Liftable = Omit<ParamsBody['liftables'][string], 'weight' | 'throw_range' | 'roll'> & {
  weight: number;
  throw_range: number;
  roll: number;
};

export interface Params {
  /** The hours the valley is washed in a colour and the sun's shear (ART_SYSTEM section 2). Read by the renderer, never by a rule. */
  light?: {
    keys: { at: string; tint: string; pct: number }[];
    /** the night kept readable: the floor's luma and the fog's cap at night, whole percent */
    read?: { floor: number; fog: number };
    sun?: { alpha: number; cap: number; keys: { at: string; right: number; down: number }[] };
  };
  k_permille: number;
  /** What the trader pays for a made good, per mille of r * V (CR-18); below 1000. */
  k_craft_permille: number;
  r_mg_per_value_ms: number;
  t_min_ms: number;
  max_action_ms: number;
  effort_permille: { easy: number; medium: number; craft: number; hard: number };
  power_cap_permille: number[];
  rarity_budget_permille: number;
  rarity_bonus_ms: Record<RarityName, number>;
  /** the highest item tier the world has opened */
  open_tiers: number;
  /** the lowest level of each tier's band, from tier 1 */
  tier_min_level: number[];
  /** the most recipes one recipe template may make */
  template_max_recipes: number;
  /** the craft chance at exactly the recipe's level, in basis points, by recipe tier from tier 1 (the last entry holds above) */
  craft_chance_bp: number[];
  /** what each level above the recipe's level adds to the craft chance, in basis points */
  craft_level_step_bp: number;
  /** the largest part of the gap to a sure craft that luck closes, in permille */
  craft_luck_max_permille: number;
  /** part of each input a missed craft keeps when the recipe names none */
  craft_miss_keep_pct: number;
  /** the largest value of one worn effect, by item tier from tier 1 (the last entry holds above) */
  wear_effect_max_pct: number[];
  /** the level a worn piece's `req` asks, by item tier from tier 1 (the last entry holds above; PROGRESSION 5.6) */
  wear_req_level: number[];
  /** the largest bonus a worn piece gives one attribute, by item tier from tier 1 (PROGRESSION 5.6) */
  attr_bonus_max: number[];
  /** past the attr_bonus_max table, what each further tier adds */
  attr_bonus_step: number;
  drift_budget_permille: number;
  /** the highest chance of a node's side find after every tilt, in basis points; defaults to 1000 for older content */
  find_chance_max_bp: number;
  /** a character's first side find comes by this many units taken from nodes that hold one; defaults to 150 for older content */
  first_find_acts: number;
  /** what a tool the work asks for adds to its speed, in permille, by the tool's tier from tier 1 (the last entry holds above); defaults to [0, 300, 500] for older content */
  tool_speed_permille: number[];
  /** the same for a pick or a hammer on a mined node, which bare hands also break; defaults to [150, 300, 500] for older content */
  helper_speed_permille: number[];
  /** the health bar's base top, in whole points (stamina adds to it) */
  hp_cap: number;
  day_length_ms: number;
  /** milliseconds to walk one tile; the client's pace and the bound on a position report */
  walk_step_ms: number;
  /** maximum path length allowed for a move report; defaults to 32 for older content */
  move_reach_max: number;
  /** pillar 1's ceiling in game milliseconds: the longest walk without a pay the pay-gap check (G62) allows; defaults to 90000 for older content */
  pay_gap_ms: number;
  /** tiles away at which a pay is already on screen, added to the pay-gap check's allowance (G62); defaults to 5 for older content */
  pay_sight_tiles: number;
  /** work slows while health is at or below this share of its cap, in percent (0: only when empty) */
  hp_low_pct: number;
  /** safe_tiles: the ring of safe ground around the player's own fire while it burns; burn_pct_per_d: how much faster its logs burn for each step of the area's danger, in percent */
  fire: {
    cap: number;
    log_ms: number;
    warn_min: number;
    safe_tiles: number;
    burn_pct_per_d: number;
    /** Continuous flame contact, in game milliseconds, to lose one full health bar. */
    touch_full_ms?: number;
    /** how a burning fire moves, flickers and crackles (GRUNT CR-110): display only, the kernel never reads it */
    flicker?: Flicker;
  };
  hazard: {
    /** refill_bp: how high a hunt outrun to a safe place lifts health, in basis points of the cap: what its bites took comes back, up to this share */
    predator: {
      reach: number;
      pace_ms: number;
      eyes: number;
      catch_ms: number;
      bite_ms: number;
      bite_pct: number;
      refill_bp: number;
      /** the threat telegraph (NEXT.md 12 c): read by the client only, never by a rule */
      telegraph?: Telegraph;
    };
    pit: { harm_pct: number };
    trap: { harm_pct: number };
    deep_water: { harm_pct: number };
  };
  /** the grid with nothing on the back: hands and belt (a bag on the back gives its own `wear.grid`) */
  bag_grid: { columns: number; rows: number };
  /** things of one cell that share it (a stack) */
  place_stack: number;
  /**
   * Weight and pace (DECISIONS.md, 2026-10-23): the limit is `base` + `per_point.might` per point + a frame bag's
   * `load_bonus`; light up to `light_permille` of it, steady up to all of it, heavy above; nothing more is picked up
   * beyond `max_permille`. The steady pace is `walk_step_ms`.
   */
  load: { base: number; light_permille: number; max_permille: number; light_step_ms: number; slow_walk_step_ms: number; heavy_step_ms: number; heavy_breath_permille: number };
  /**
   * The gaits: a run takes the pace the load allows divided by `run_div`, a sneak takes it times `sneak_mul`
   * (whole milliseconds, checked), and each gait is heard at its own radius in tiles (`noise_*`, still to run).
   */
  gait: { run_div: number; sneak_mul: number; noise_still: number; noise_sneak: number; noise_slow_walk: number; noise_walk: number; noise_run: number };
  /** the jump and the fall (DECISIONS.md, 2026-11-22) */
  jump: { up_levels: number; breath_cost: number; breath_refill_per_s: number; air_ms: number; fall_two_bp: number; fall_three_bp: number; death_levels: number };
  liftables: Record<string, Liftable>;
  /** The torch (DECISIONS.md, 2026-11-12): how long a thrown one burns where it fell, and the hand liftable whose flight it takes. Absent in older content: no item is a torch. */
  torch?: { burn_ms: number; flies_as: string };
  /** Shared loose-object caps and timings (DECISIONS.md, 2026-11-22). */
  stones: { area_tiles: number; area_cap: number; return_ms: number; pile_max: number; lift_ms: number; throw_ms: number; throw_min_power: number; throw_charge_ms: number; throw_hold_ms: number };
  /**
   * Dressing a taken animal (docs/design/HUNTING.md sections 5-6): what one step takes, how many game days a carcass
   * keeps its meat and then anything, and how often an animal appears fine or true (basis points).
   */
  hunt: { throw_item: string; hit_tiles: number; dress_step_ms: number; meat_spoil_d: number; hide_spoil_d: number; tan_cure_d: number; grade2_bp: number; grade3_bp: number };
  /**
   * The wild (docs/design/HUNTING.md sections 1-4 and 8; CREATURE_BEHAVIOUR sections 1-2 and 5.1; HUNT_FAMILIES section 3.1):
   * the numbers every kind shares, its own character being the kind's `behaviour`. Durations are game ms.
   */
  wild: {
    tick_ms: number;
    think_ms: number;
    wake_tiles: number;
    awake_max: number;
    catchup_max_steps: number;
    flee_avoid_steps: number;
    refill_clear_tiles: number;
    spread_tiles: number;
    print_ring: number;
    print_fade_ms: number;
    den_stay_steps: number;
    bolt_min_tiles: number;
    bolt_max_tiles: number;
    throw_ms: number;
    strike_noise: number;
    work_noise: number;
    fire_keep_day: number;
    fire_keep_night: number;
    town_keep_day: number;
    town_keep_night: number;
  };
  /**
   * The fight (docs/design/COMBAT.md section 4.9): durations in game ms, points and tiles. The kernel derives pulses from wild.tick_ms. Inert while `enabled` is 0 (G35).
   */
  combat: { enabled: number; swing_quick_ms: number; swing_standard_ms: number; swing_heavy_ms: number; swing_floor_ms: number; bare_windup_ms: number; bare_base: number; tool_strike_permille: number; windup_min_ms: number; windup_max_ms: number; active_ms: number; rehit_ms: number; bite_div: number; behind_permille: number; weak_permille: number; mercy_ms: number; stun_ms: number; knockback_tiles: number; dodge_tiles: number; dodge_ms: number; dodge_cooldown_ms: number; breath_base: number; breath_per_stamina: number; breath_refill: number; breath_hold_ms: number; attack_breath: number; guard_drain: number; guard_hit_breath: number; dodge_breath: number; breath_stagger_ms: number; guard_stagger_ms: number; engage_tiles: number; leash_tiles: number; give_up_ms: number; claim_lock_ms: number; pay_per_s_mg: number };
  starting_gold_mg: number;
  /** the one name each attribute goes by on screen */
  attribute_names: { might: string; senses: string; agility: string; luck: string; stamina: string; spirit: string };
  /** what one attribute point adds; see the params schema */
  per_point: { might: number; senses: number; agility_pct: number; luck_permille: number; stamina: number; spirit: number };
  /** the skill tree: skill points per node size, and the character level each active slot opens at; absent, the tree is closed */
  growth?: {
    /** the price of a node by its size */
    cost: Record<NodeSizeName, number>;
    /** the lowest and highest price a node of that size may name for itself */
    cost_band: Record<NodeSizeName, [number, number]>;
    slot_levels: number[];
    /** the most nodes a player of one race sees in one school */
    nodes_max: number;
  };
}

export interface SpriteInfo {
  /** URL of the PNG relative to the site root. */
  url: string;
  w: number;
  h: number;
  frames: number;
  /** Art pixels per tile side: 1 is 16 per tile, 4 is 64 per tile. A frame of `w` x `h` shows at 1 / density. */
  density: 1 | 4;
  /** A tool picture's hand point in frame pixels and its direction as drawn, clockwise degrees from right. */
  grip?: { point: [number, number]; rest_deg: number };
  /** A cycle that follows the distance walked: art pixels per pose and the feet's point in the frame. Its last frame is the standing pose. */
  stride?: { travel_mpx: number; anchor: [number, number]; bob?: boolean };
  /** Frames per row when the sheet is wrapped (rows of `cols` frames, read left to right, top to bottom); left out, one row of `frames`. */
  cols?: number;
  /** A normal map lies beside the sheet (`<name>_n.png`, half the sheet's size, RGB): the lights shade the sprite by it. Left out, the sprite is lit as a flat card. */
  normal?: true;
  /** A mask lies beside the sheet (`<name>_e.png`, the sheet's size): its opaque pixels are a light themselves, so the piece keeps its own colours at night. */
  emissive?: true;
  /** The lights the picture draws: `at` the light's own point and `foot` the row its pool falls on, in pixels of the frame from its top-left corner. */
  emitters?: { row: 'lamp'; at: [number, number]; foot: number }[];
  /** A separate hanging board's pivot, in pixels from the frame's top-left corner. */
  sign_pivot?: [number, number];
}

/** The widest or tallest sheet the game accepts: 4096 px is what practically every phone's graphics card takes (WebGL 2 only guarantees 2048); a sheet wider than this must wrap (`cols`). */
export const MAX_SHEET_PX = 4096;

/** The grid a sheet's frames lie in: `cols` frames to a row, `rows` rows, and the picture's size. A sheet that does not wrap is one row. */
export function sheetGrid(s: { w: number; h: number; frames: number; cols?: number }): { cols: number; rows: number; width: number; height: number } {
  const cols = Math.min(s.cols ?? s.frames, s.frames);
  const rows = idivUp(s.frames, cols);
  return { cols, rows, width: cols * s.w, height: rows * s.h };
}

/** Where frame `i` of a sheet sits in its picture: the one rule the checks and the game's slicing (Phaser's spritesheet, row by row) share. */
export function frameRect(s: { w: number; h: number; frames: number; cols?: number }, i: number): { x: number; y: number; w: number; h: number } {
  const { cols } = sheetGrid(s);
  return { x: (i % cols) * s.w, y: idiv(i, cols) * s.h, w: s.w, h: s.h };
}

/** One placed node or dig spot: `<resource id>#<n>`. */
export interface Instance {
  source: string;
  kind: 'resource' | 'treasure';
  x: number;
  y: number;
}

export interface Credit {
  id: string;
  type: string;
  title: string;
  creator: string;
  file: string;
  ai_tools: string[];
}

export interface BoardEntry {
  /** creator points: seniority and activity, not a currency */
  points: number;
  /** content records the creator has in the game now */
  records: number;
  /** commits touching the creator's files */
  commits: number;
}

export interface Bundle {
  format: 1;
  /** Hash of the canonical content: names the exact rules a save was made with. */
  tag: string;
  params: Params;
  items: Record<string, ItemInfo>;
  /** Clothing sets and the bonus unique to each one, by set id. */
  sets: Record<string, WearSetInfo>;
  /** Classes declared by extensions, by id. The base classes are fixed in the schema. */
  classes: Record<string, ClassInfo>;
  resources: Record<string, ResourceDef>;
  treasures: Record<string, TreasureDef>;
  /** Things to search (docs/design/SEARCH.md), by the id of the treasure file that declares them. Apart from `treasures`: no dig fields, no placed instance. */
  searchables: Record<string, SearchDef>;
  recipes: Record<string, RecipeDef>;
  npcs: Record<string, NpcDef>;
  quests: Record<string, QuestDef>;
  expeditions: Record<string, ExpeditionDef>;
  passages: Record<string, PassageDef>;
  restores: Record<string, RestoreDef>;
  camps: Record<string, CampDef>;
  races: Record<string, RaceDef>;
  pockets: Record<string, PocketDef>;
  professions: Record<string, ProfessionDef>;
  /** The wings of the skill tree, by id (core only). */
  schools: Record<string, SchoolDef>;
  shops: Record<string, ShopDef>;
  reactions: Record<string, ReactionDef>;
  map: MapDef;
  sprites: Record<string, SpriteInfo>;
  instances: Record<string, Instance>;
  /** V(item) in value-ms, computed by values.ts (rule R7), never declared. */
  values: Record<string, number>;
  /** The items whose value comes from a recipe, sorted: the trader pays `k_craft_permille` for them (CR-18). */
  made: string[];
  /** Which profession each verb trains; for craft, the one at the fire, since each station has its own (`stations`). */
  verbs: { gather: string; fell: string; dig: string; fish: string; craft: string };
  /** The craft profession that works each station: a recipe that names no profession takes its station's. */
  stations: Record<string, string>;
  credits: Credit[];
  /** Creator profiles by handle. Display only, outside the tag: a new signature is not a new world. */
  creators: Record<string, CreatorProfile>;
  /** The creators board by handle, generated from git history by `pnpm board`. Display only, outside the tag. */
  board: Record<string, BoardEntry>;
}

export type Verb = keyof Bundle['verbs'];
