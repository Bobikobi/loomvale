/**
 * The published format of every extension file.
 *
 * One definition serves three readers: the TypeScript types the kernel and the
 * client compile against, the JSON Schema files creators and their AI tools
 * read (emitted by emit.ts into schema/json/), and the validator that runs in
 * CI, in `pnpm check` on a creator's machine, and in the client at load.
 *
 * The kernel owns the verbs (closed lists below: tool kinds, stations, step
 * kinds, slot kinds). An extension only picks from these lists and fills in
 * numbers. A new verb is a core release, never an extension.
 */
import { Type, type Static, type TProperties, type TSchema } from '@sinclair/typebox';

/** Bumped when a file written for the old format would be read differently. */
export const FORMAT_VERSION = 1;

const ID_PATTERN = '^[a-z0-9_-]+/[a-z0-9_-]+$';
const SPRITE_PATTERN = '^[a-z0-9_-]+/[a-z0-9_-]+:[a-z0-9_/-]+$';

/** creator/name. Lowercase ASCII, compared by code unit, never recycled. */
export const Id = Type.String({
  pattern: ID_PATTERN,
  maxLength: 80,
  description: 'Stable id "creator/name": lowercase letters, digits, "_" and "-". Never reused once merged.',
});
/** kit-id:frame, for example core/base-kit:items/berry */
/** A map prop's name: the shape of an Id, so a quest riddle can cite it. */
const PropId = Type.String({ pattern: ID_PATTERN, description: 'Names the prop so a quest riddle can cite it. Unique on the map.' });

export const SpriteRef = Type.String({
  pattern: SPRITE_PATTERN,
  maxLength: 120,
  description: 'A frame of an art kit: "<kit id>:<frame name>", for example "core/base-kit:items/berry".',
});
const Name = Type.String({ minLength: 1, maxLength: 40 });
const Text = Type.String({ minLength: 1, maxLength: 240 });
const Int = (min: number, max: number, description?: string) =>
  Type.Integer({ minimum: min, maximum: max, ...(description ? { description } : {}) });
const Ms = (description: string) => Int(0, 3_600_000, description);

// ---------------------------------------------------------------- closed lists

export const RARITIES = ['common', 'uncommon', 'rare', 'legendary'] as const;
export const Rarity = Type.Union(RARITIES.map((r) => Type.Literal(r)), {
  description: 'Declared rarity. The check compares it with the rarity computed from the data.',
});

/**
 * A staff, a hammer and a pick are worn in the hand for what they help. No work asks for a staff; a mined node
 * (`work: "mine"`) may require a hammer or a pick, a dig spot never (QUARRYING 2).
 * The hammer and the pick are the human's and the skeleton's outfit tools (DECISIONS.md, 2026-10-22).
 * A torch does no work: it is lit at a fire, held for its light and thrown (`params.torch`; DECISIONS.md, 2026-11-12).
 */
export const TOOL_KINDS = ['trowel', 'axe', 'staff', 'hammer', 'pick', 'rod', 'torch'] as const;
export const ToolKind = Type.Union(TOOL_KINDS.map((k) => Type.Literal(k)));

export const STATIONS = ['fire', 'workshop'] as const;
export const Station = Type.Union(STATIONS.map((k) => Type.Literal(k)));

export const ITEM_KINDS = ['material', 'food', 'tool', 'fragment', 'treasure'] as const;

export const SLOT_KINDS = ['resource', 'ruin', 'npc', 'building', 'restore', 'camp', 'area'] as const;
export const SlotKind = Type.Union(SLOT_KINDS.map((k) => Type.Literal(k)));

/** What a hazard is (G30, G34): a hunter that chases, or a place that hurts when stepped on. */
export const HAZARD_KINDS = ['predator', 'pit', 'trap', 'deep_water'] as const;
/** When a hazard acts. "mist" joins with the expedition (GRUNT P-6), which defines the mist. */
export const HAZARD_WINDOWS = ['night'] as const;

export const TILE_TAGS = ['grove', 'meadow', 'riverbank', 'ruin', 'town', 'water', 'path', 'interior'] as const;
export const TileTag = Type.Union(TILE_TAGS.map((k) => Type.Literal(k)));

/**
 * Six attributes (DECISIONS.md, 2026-10-22: the races). `might` was `carry` before kernel 0.14: a save
 * of state format 1 reads its `carry` as `might` and gets `spirit` 0 (kernel migrateState).
 */
export const ATTRIBUTES = ['might', 'senses', 'agility', 'luck', 'stamina', 'spirit'] as const;
export type Attribute = (typeof ATTRIBUTES)[number];
export const AttributeName = Type.Union(ATTRIBUTES.map((a) => Type.Literal(a)));

/** How a world takes a race (DECISIONS.md, 2026-10-22): its two home attributes one lower, as they are, or one higher. */
export const WORLD_GRADES = ['weak', 'normal', 'strong'] as const;
export type WorldGrade = (typeof WORLD_GRADES)[number];

/** A world a map or a region belongs to, for example "valley". Open, not a closed list: a creator's race may name a new one. */
export const WorldId = Type.String({ pattern: '^[a-z0-9_-]+$', minLength: 1, maxLength: 40 });

export const REP_TIERS = ['stranger', 'acquaintance', 'friend', 'family'] as const;

/**
 * The material grammar (DECISIONS.md, 2026-10-09): every item names a class.
 * The core owns these base classes; an extension declares a class of its own
 * under one of them, and every rule written for the base class holds for it.
 * "metal" waits for its discovery: the check refuses metal items until then.
 */
export const BASE_CLASSES = [
  'plant',
  'wood',
  'fibre',
  'stone',
  'clay',
  'mineral',
  'metal',
  'animal',
  'meal',
  'tool',
  'garment',
  'jewelry',
  'relic',
] as const;
export const BaseClass = Type.Union(BASE_CLASSES.map((k) => Type.Literal(k)), {
  description:
    'plant (leaves, herbs, berries, fruit, roots, mushrooms), wood, fibre (reeds, grass, thread, cloth), stone, clay (clay, sand, pottery, brick), mineral (crystals, gems, salt, ore), metal (waits for its discovery), animal (feathers, wool, hide, bone), meal (cooked food), tool, garment (worn clothes), jewelry, relic (old things from the ruins).',
});
export const ItemClass = Type.Union([...BASE_CLASSES.map((k) => Type.Literal(k)), Id], {
  description: 'A base class (plant, wood, fibre, ...) or the id of a class an extension declares under one of them.',
});
const Word = (description: string) => Type.String({ pattern: '^[a-z0-9_-]+$', maxLength: 24, description });

/** What a recipe or a tree node may wait for (RecipeBody.gate, SchoolNode.gate): the fight's switch, under which the hunt waits too (G35). */
export const GATES = ['combat'] as const;

// ---------------------------------------------------------------- shared parts

export const Stack = Type.Object(
  { item: Id, qty: Int(1, 999) },
  { additionalProperties: false },
);
/**
 * An item a quest gives. A character whose wake pocket already lays it on the ground gets `instead`
 * (DECISIONS.md, 2026-10-10: whom to help first), so no reward repeats a pocket's tool.
 */
export const RewardStack = Type.Object(
  {
    item: Id,
    qty: Int(1, 999),
    instead: Type.Optional({
      ...Id,
      description: "What a character whose wake pocket lays the item on the ground gets in its place: something that pocket lacks.",
    }),
  },
  { additionalProperties: false },
);
export const Output = Type.Object(
  {
    item: Id,
    qty: Int(1, 999, 'Units produced per execution at perfect timing.'),
    share_pct: Int(1, 100, 'Part of the activity cost this output carries. Shares of one activity sum to 100.'),
  },
  { additionalProperties: false },
);

/**
 * The slots an item names: jewelry takes either of two places on the character, an outfit takes the top and the legs,
 * and the back holds one bag or one quiver (DECISIONS.md, 2026-10-23: races, weight and bags).
 */
export const WORN_SLOTS = ['head', 'top', 'legs', 'outfit', 'feet', 'hands', 'jewelry', 'hand', 'back'] as const;
export const WornSlot = Type.Union(WORN_SLOTS.map((k) => Type.Literal(k)), {
  description:
    'Where it is worn: head, top, legs (trousers), outfit (takes the top and the legs), feet, hands (gloves), jewelry (two places), hand (a tool) or back (one bag or one quiver).',
});

/** The effects a worn item may carry: rates of work, never the output of a craft (rule R9). Every one is in EFFECTS too. */
export const WORN_EFFECTS = ['gather_speed_pct', 'dig_speed_pct', 'craft_speed_pct', 'craft_chance_pct', 'rare_find_pct'] as const;
export const WornEffect = Type.Union(WORN_EFFECTS.map((k) => Type.Literal(k)), {
  description: 'What a worn item helps: gathering, digging or crafting speed, the craft chance, or rare finds.',
});

/** The bonus a complete clothing set gives, declared once by the set's creator. */
export const WearSet = Type.Object(
  {
    id: Id,
    effect: WornEffect,
    value: Int(1, 100, 'Whole percentage points added while every piece of the set is worn.'),
  },
  {
    additionalProperties: false,
    description: 'A clothing set and the one bonus that belongs to it. Different sets may give different effects and values.',
  },
);

/**
 * The garment traits (BODY_CLOCKS 6.1): what a piece is worn against, each on the places the table names.
 * `ice_grip` sits on the hands place (CLOTHING question 1, the owner's pick of 2026-11-12).
 */
export const TRAITS = ['cold_proof', 'snow_shod', 'storm_proof', 'ice_grip', 'heat_ward'] as const;
export const GarmentTrait = Type.Union(TRAITS.map((k) => Type.Literal(k)), {
  description: 'What the piece is worn against: a place\'s condition (BODY_CLOCKS 6.1). Refused in content until G34\'s rewrite and the first place condition.',
});
export const TRAIT_SLOTS: Readonly<Record<(typeof TRAITS)[number], readonly (typeof WORN_SLOTS)[number][]>> = {
  cold_proof: ['top', 'back', 'head'],
  snow_shod: ['feet'],
  storm_proof: ['back', 'top'],
  ice_grip: ['hands'],
  heat_ward: ['head', 'top'],
};

/** Attribute points a worn piece asks or gives, each key at most once (PROGRESSION 5.6; CLOTHING 7.4, 7.5). */
export const WornAttrs = Type.Object(
  {
    might: Type.Optional(Int(1, 100)),
    senses: Type.Optional(Int(1, 100)),
    agility: Type.Optional(Int(1, 100)),
    luck: Type.Optional(Int(1, 100)),
    stamina: Type.Optional(Int(1, 100)),
    spirit: Type.Optional(Int(1, 100)),
  },
  { additionalProperties: false, minProperties: 1 },
);

/** A soft requirement on a worn piece (PROGRESSION 5.6; CLOTHING 7.4; EQUIPMENT 3.3). */
export const WearReq = Type.Object(
  {
    school: { ...Id, description: 'The profession whose level the piece asks (CLOTHING 7.4).' },
    level: Int(1, 100, 'The level asked: exactly wear_req_level of the piece\'s tier.'),
    attr: Type.Optional({ ...WornAttrs, description: 'Base attribute points the piece asks too; worn bonuses never count toward them.' }),
  },
  {
    additionalProperties: false,
    description: 'A soft requirement: below it the piece counts up to what gear one tier above the wearer\'s own gives (PROGRESSION 5.6; CLOTHING 7.4). Read by nothing yet.',
  },
);

export const Wear = Type.Object(
  {
    slot: WornSlot,
    look: Type.Optional(
      Type.Boolean({
        description: 'A look: worn on the look layer over the work clothes. It shows and counts for nothing, so it has no effects and no set.',
      }),
    ),
    effects: Type.Optional(
      Type.Array(
        Type.Object(
          { effect: WornEffect, value: Int(1, 100, 'Percent, at most the cap of the item\'s tier (params.wear_effect_max_pct).') },
          { additionalProperties: false },
        ),
        { minItems: 1, maxItems: 2, description: 'Small bonuses while it is worn on the work layer. Two at most, each effect once.' },
      ),
    ),
    set: Type.Optional({
      ...Id,
      description: 'A set declared in content: when every piece is worn, that set\'s own effect and value apply.',
    }),
    grid: Type.Optional(
      Type.Tuple([Int(1, 12), Int(1, 12)], {
        description:
          'A bag on the back: its grid in small cells, [columns, rows], instead of the hands\' `bag_grid`. Only a work piece on the back carries it (DECISIONS.md, 2026-10-23, 2026-12-09).',
      }),
    ),
    load_bonus: Type.Optional(
      Int(1, 100, 'A bag on the back that moves the load to the hips: what it adds to the weight limit (`load.base` + might). Needs `grid`.'),
    ),
    req: Type.Optional(WearReq),
    attrs: Type.Optional({
      ...WornAttrs,
      description:
        'Bonuses on top of the base attributes, each at most attr_bonus_max of the piece\'s tier (PROGRESSION 5.6; CLOTHING 7.5). Refused in content until a verb and the stats panel read them.',
    }),
    trait: Type.Optional(GarmentTrait),
  },
  {
    additionalProperties: false,
    description:
      'Something the character wears (DECISIONS.md, 2026-10-09: the upgrade). A worn item stays in the bag; it takes no place there, but its weight counts (2026-10-23).',
  },
);

/** The swing of a hand that strikes: quick, standard or heavy, each a combat duration in milliseconds (WEAPONS 3; COMBAT 4.9). */
export const WEAPON_TEMPOS = ['quick', 'standard', 'heavy'] as const;
/**
 * A hand that strikes (WEAPONS 3). Closed, like the `tool` block, and with no class field: the class is the item's own.
 * No `uses`: a hand never wears (WEAPONS 7, owner question 7).
 * Every weapon block in content is refused until combat (G35, G44); the grammar lands first.
 */
export const Weapon = Type.Object(
  {
    tempo: Type.Union(WEAPON_TEMPOS.map((t) => Type.Literal(t)), {
      description: 'The swing, the hand\'s one cooldown: quick, standard or heavy, each a combat duration in milliseconds (WEAPONS 3; COMBAT 4.9). Read by nothing until combat.',
    }),
    windup_ms: Int(200, 1000, 'Game milliseconds from the press to the landing, inside the swing (WEAPONS 3).'),
    reach: Int(1, 2, 'Tiles, no diagonal; 2 is a long hand (WEAPONS 3).'),
    harm: Int(0, 1000, 'The hand\'s bonus in points, counted as harm + hand_offset (WEAPONS 3, 4).'),
    range: Type.Optional(Int(2, 12, 'Tiles, only on a hand that throws or shoots (WEAPONS 3).')),
    ammo: Type.Optional({
      ...ItemClass,
      description: 'The ammunition class a launcher spends (WEAPONS 3, 6). Not the item-level ammunition block, which comes with the first shot (WEAPONS 6).',
    }),
    noise: Type.Optional(Int(0, 12, 'Tiles a landed strike is heard; left out, wild.strike_noise (WEAPONS 3).')),
  },
  {
    additionalProperties: false,
    description: 'A hand that strikes (WEAPONS 3). No class field: the class is the item\'s own. Every weapon block in content is refused until combat (G35, G44).',
  },
);

/** Who may hold an item (EQUIPMENT 3.6). */
export const BINDS = ['none', 'account', 'character'] as const;

export const ItemDef = Type.Object(
  {
    id: Id,
    name: Name,
    description: Type.Optional(Text),
    kind: Type.Union(ITEM_KINDS.map((k) => Type.Literal(k))),
    rarity: Rarity,
    class: Type.Optional(ItemClass),
    family: Type.Optional(Word('A group inside the class, for example "berry" for every berry. Open: any lowercase word.')),
    tags: Type.Optional(
      Type.Array(Word('A lowercase word.'), { maxItems: 8, uniqueItems: true, description: 'Open words that describe it, for example "sweet" or "night".' }),
    ),
    tier: Type.Optional(
      Int(1, 20, 'How advanced it is, from 1. The rarity says how often it appears; the tier says how far up the ladder it is. A tool has the tier of its "tool".'),
    ),
    sprite: SpriteRef,
    size: Type.Optional(
      Type.Tuple([Int(1, 8), Int(1, 6)], {
        description:
          'The small cells one unit takes in the bag, [columns, rows] (DECISIONS.md, 2026-12-09, 2026-12-19). 2 x 2 when left out; a thing that fits in 2 x 2 stacks, ten to a footprint. No larger than the bare bag, 8 x 6.',
      }),
    ),
    weight: Int(
      0,
      20,
      'How heavy one unit is (DECISIONS.md, 2026-10-23): 0 for herbs, seeds and coins, 1 for most things, 3 for logs, stone and ore. The load against the weight limit sets the walking pace.',
    ),
    food: Type.Optional(
      Type.Object(
        {
          satiety: Int(0, 100, 'Health points restored when eaten (the meter holds 100 at the start). 0 for a food that only hurts.'),
          hurt: Type.Optional(Int(1, 100, 'Health points it takes when eaten, at any hour: a bad fruit or a raw herb (G30).')),
        },
        { additionalProperties: false },
      ),
    ),
    tool: Type.Optional(
      Type.Object(
        {
          kind: ToolKind,
          tier: Int(1, 5, 'Better tools work faster. The calculator clamps the total.'),
          uses: Type.Optional(
            Int(1, 1000, 'The tool wears out after this many uses. Left out, the tool lasts (DECISIONS.md, 2026-10-09: the crafting economy).'),
          ),
        },
        { additionalProperties: false },
      ),
    ),
    weapon: Type.Optional(Weapon),
    fragment: Type.Optional(
      Type.Object({ unlocks: Id }, { additionalProperties: false, description: 'A found scrap that teaches a recipe.' }),
    ),
    wear: Type.Optional(Wear),
    grade: Type.Optional(
      Type.Object(
        {
          of: Id,
          step: Int(2, 3, '2 is fine, 3 is true. A grade is read as a pose on the screen, never as a number (HUNTING section 5).'),
        },
        {
          additionalProperties: false,
          description:
            'A finer grade of another item: the same good off a better animal. A stack splits by grade the way it splits by tier, so each grade is an item of its own; it keeps the plain item\'s class, kind, tier and value, and a recipe asks for it with "min_grade".',
        },
      ),
    ),
    premium_later: Type.Optional(
      Type.Boolean({
        description:
          'Marks a look that may also be sold for premium currency once stage 6 brings it. Only a look item with no effect may carry it, and it stays obtainable in the game (DECISIONS.md, 2026-10-09).',
      }),
    ),
    bind: Type.Optional(
      Type.Union(BINDS.map((k) => Type.Literal(k)), {
        description:
          'Who may hold it: none trades, account never trades or sells, character never trades; left out, none (EQUIPMENT 3.6). Only a look binds; power is never bound. Read by nothing yet.',
      }),
    ),
  },
  { additionalProperties: false },
);

export const ClassDef = Type.Object(
  {
    id: Id,
    name: Name,
    base: BaseClass,
    description: Type.Optional(Text),
  },
  {
    additionalProperties: false,
    description: 'A class of your own, declared under one base class. Every rule written for the base class holds for it.',
  },
);

// ---------------------------------------------------------------- record bodies

const Place = Type.Object(
  { slot: Id },
  { additionalProperties: false, description: 'An empty slot from the ruins map. Only one extension is active per slot.' },
);

export const SideFind = Type.Object(
  {
    item: Id,
    chance_bp: Int(1, 10_000, 'Chance of this find with each unit taken, in basis points (100 is one in a hundred): most are under two percent. At most `find_chance_max_bp`.'),
    share_pct: Int(1, 50, 'Part of the unit\'s cost this find carries in the value table; the node\'s output carries the rest.'),
  },
  {
    additionalProperties: false,
    description:
      'The rare find of the node: a roll of its own after each unit, which never takes the unit away (docs/design/COLLECTING.md 2). Never a recipe\'s page. No quest, recipe or camp part may ask for an item only such a find gives.',
  },
);

export const ResourceBody = Type.Object(
  {
    output: Id,
    yield: Int(1, 20, 'Units the node gives before it is out: one each work interval, the node\'s time shared out among them (QUARRYING 10).'),
    active_ms: Ms('Time the player is busy gathering once.'),
    respawn_ms: Ms('Time before the same plant gives again. Waiting is never paid.'),
    growth_days: Type.Optional(Int(1, 365, 'Game days to full growth after a cut. respawn_ms still applies to historical gathers.')),
    young_adult: Type.Optional(Type.Object(
      {
        from_permille: Int(1, 999, 'Earliest fellable share of the time to full growth, in thousandths.'),
        yields: Type.Array(Int(1, 20, 'Logs the tree gives in this age band.'), {
          minItems: 1,
          maxItems: 4,
          description: 'Logs for successive equal bands from first adulthood up to full growth. At full growth the normal yield applies.',
        }),
      },
      { additionalProperties: false, description: 'Needs growth_days. Left out: the tree can only be felled at full growth.' },
    )),
    find: Type.Optional(SideFind),
    count: Int(1, 12, 'How many of these nodes the slot holds.'),
    sprite: SpriteRef,
    sprite_more: Type.Optional(
      Type.Array(SpriteRef, {
        minItems: 1,
        maxItems: 7,
        description:
          'More drawings of the same node, beside `sprite`, which stays the first of them. Each place wears one, picked by its tile and kept away from its copies; the same for every player. Only the picture changes: on the painted land it takes the size and the recolour of `sprite`, in the 3D game its model. Left out: every place wears `sprite`.',
      }),
    ),
    sprite_empty: Type.Optional(SpriteRef),
    sprite_empty_more: Type.Optional(
      Type.Array(SpriteRef, {
        minItems: 1,
        maxItems: 7,
        description:
          'The gathered picture of each further drawing: one for every entry of `sprite_more`, in the same order, so a plant keeps its own shape when it is picked. `sprite_empty` stays the one of `sprite`, and a picture may serve several drawings. On the painted land each takes the size and the recolour of `sprite_empty`. Left out: every drawing shows `sprite_empty`.',
      }),
    ),
    sprite_hours: Type.Optional({
      ...SpriteRef,
      description:
        'A sheet of the node opening, for a node with `hours`: its first frame closed, its last as it stands open. Outside its hours the node wears the first frame, and when the hour turns it plays through once. Left out: outside its hours the node is only see-through.',
    }),
    growth: Type.Optional(
      Type.Array(SpriteRef, {
        minItems: 1,
        maxItems: 3,
        description:
          'Young stages of a node that grows back, from the youngest up (after `sprite_empty`, before `sprite`). The client shows the stage by how much of the respawn time has passed. Needs `sprite_empty`.',
      }),
    ),
    solid: Type.Optional(
      Type.Boolean({
        description:
          'The node blocks the way, ready or not, as a tree does: a stump stays in the way until the tree is grown again. Left out: the player walks through it.',
      }),
    ),
    painted: Type.Optional(
      Type.Literal(true, {
        description:
          'Each of these nodes is a tree the painted land already draws: the painting shows it grown and its own trunk stops the player, so `sprite` is only drawn where there is no painting. Cut, the painting takes the tree away and `sprite_empty` and `growth` stand there until it is grown. Every node needs its line in `game/painted/<scene>.trees.json`. No quest mark points at one while another node gives the same.',
      }),
    ),
    opens_after: Type.Optional(
      Type.Array(
        Type.Object(
          {
            quest: Id,
            line: Type.Optional(Type.String({ minLength: 1, maxLength: 80, description: 'The one short line the refusal says. Left out: "It is not ready yet."' })),
          },
          { additionalProperties: false },
        ),
        {
          minItems: 1,
          maxItems: 4,
          description:
            'Quests the node waits for, each with the line its refusal says. The node cannot be struck by a character who was offered one of them and has not finished it; a character who was offered none strikes the node as usual. Two entries may not both be offered to one wake pocket. The refusal costs nothing.',
        },
      ),
    ),
    tool: Type.Optional(ToolKind),
    work: Type.Optional(
      Type.Literal('mine', {
        description:
          'How the node is worked. "mine": broken with blows, as felling does; it trains digging. With no tool, bare hands do it and a pick or a hammer in the bag makes it faster (the best one, worn a little each time); with a tool (a pick, a hammer or a trowel) that tool is required, and the check refuses such a tool without "mine". Every node is worked the one way (QUARRYING 10): a click starts it, a repeating animation plays, one unit comes each work interval, until the player stops or the node is out. This only says which animation.',
      }),
    ),
    level: Int(1, 20, 'Level required, in the profession the node trains: felling when the tool is an axe, fishing when it is a rod, digging when the node is mined, foraging otherwise.'),
    game: Type.Optional(
      Type.Union([Type.Literal('timing'), Type.Literal('strike'), Type.Literal('pick'), Type.Literal('snap'), Type.Literal('fish')], {
        description: 'Retired (QUARRYING 10): no minigame is played and no timing is read. Still accepted, and ignored, so an older file loads.',
      }),
    ),
    hours: Type.Optional(
      Type.Tuple([Int(0, 23), Int(1, 24)], { description: 'Hours of the in-game day when it can be gathered, [from, to).' }),
    ),
    place: Type.Object(
      {
        slot: Id,
        scatter: Type.Optional(
          Type.Array(Id, {
            minItems: 1,
            uniqueItems: true,
            description: 'More resource slots that each hold exactly one of these nodes: a tree or a log standing where the map already shows one. They add supply only: `count`, the value and the opening\'s log floor follow the main slot.',
          }),
        ),
        water: Type.Optional(
          Type.Literal(true, {
            description: 'The nodes lie on the water tiles of the slot that touch the land, and are worked from the bank: fishing spots. Left out, they lie on the land tiles of the slot.',
          }),
        ),
      },
      { additionalProperties: false, description: 'An empty resource slot of the map (`count` nodes inside it), and optionally single-node slots scattered over the map.' },
    ),
  },
  { additionalProperties: false },
);

export const Find = Type.Object(
  {
    item: Id,
    chance_pct: Int(1, 100, 'Chance of this find per dig, at perfect timing. Chances of one spot sum to at most 100.'),
    share_pct: Int(1, 100, 'Part of the dig cost this find carries. Shares sum to 100.'),
  },
  { additionalProperties: false },
);

export const TreasureBody = Type.Object(
  {
    hint: Text,
    active_ms: Ms('Time the player is busy digging once.'),
    respawn_ms: Ms('Time before the spot can be dug again.'),
    count: Int(1, 8),
    tool: Type.Optional({
      ...ToolKind,
      description: 'The tool the dig asks for and wears. Left out: the find is picked up by hand, with no tool worn.',
    }),
    level: Int(1, 20, 'Digging level required.'),
    finds: Type.Array(Find, { minItems: 1, maxItems: 8 }),
    place: Place,
    pocket: Type.Optional({
      ...Id,
      description:
        "A wake pocket's own spot: only a character who woke in this pocket sees it and digs it, once, and it always gives its one find. A gift of the start, so it prices nothing (it is no source in the value table).",
    }),
  },
  { additionalProperties: false },
);

export const SearchRow = Type.Object(
  {
    item: Id,
    chance_pct: Int(1, 100, 'Chance of this row being inside after a refill. Each row is drawn on its own; a rare or legendary row is tilted by luck like a dig\'s rare find.'),
  },
  { additionalProperties: false },
);

export const SearchBody = Type.Object(
  {
    rows: Type.Array(SearchRow, { minItems: 1, maxItems: 8 }),
    place: Type.Object(
      {
        prop: Type.Optional({ ...Id, description: 'The map prop (its `id`) that can be searched. Exactly one of `prop` and `home` is given.' }),
        home: Type.Optional({
          ...Id,
          description:
            'The character (an npc id) whose home holds the searchable, a desk inside the room: it is searched from the step of that home\'s door while the home\'s `when` holds, never from outside or without the key. Exactly one of `prop` and `home` is given. A later `room` or `floor` beside it says which room of the home (DECISIONS 2026-12-21).',
        }),
        piece: Type.Optional(
          Type.String({
            pattern: '^[a-z][a-z0-9_]*$',
            maxLength: 40,
            description: 'Only beside `home`: the piece of the room it is searched at, by its name in the room\'s own data ("wood_basket"). Left out: the desk. One searchable to a home and piece, and only a piece the room offers a search at (tools/src/search.ts SEARCHED_PIECES).',
          }),
        ),
      },
      {
        additionalProperties: false,
        description:
          'Where it hangs: a map prop (its `id`) or a character\'s home. Pressing A beside the prop, or at the thing inside the home, opens a window of what is inside. Nothing is put into it; it refills once a day at dawn, or never with `once` (docs/design/SEARCH.md).',
      },
    ),
    once: Type.Optional(
      Type.Literal(true, {
        description:
          'A find that comes once: the rows are drawn at a player\'s first search and never again, and what is not taken stays inside. Each row then has chance_pct 100, so nobody who looks finds nothing for good. What only such a find gives is a bonus: nothing else in the content may ask for it (docs/design/GAME_RULES.md G104).',
      }),
    ),
  },
  {
    additionalProperties: false,
    description: 'A searchable: a table of rows drawn once a day (or once a player, with `once`). It takes no tool. A treasure file carries `search` or `dig`, never both.',
  },
);

const RecipeLevel = Int(1, 20, 'The recipe\'s level in its profession: each missing level takes craft_level_step_bp off the chance (no wall). It sits inside the level band of the recipe\'s tier.');
const RecipeProfession = {
  ...Id,
  description: 'The profession that trains this recipe and sets its chance. Left out: the profession that works its station.',
};
const RecipeMiss = Type.Object(
  {
    keep_pct: Type.Optional(Int(0, 90, 'Part of each input a miss keeps, rounded down, at most 90 percent. Left out: params.craft_miss_keep_pct.')),
  },
  {
    additionalProperties: false,
    description:
      'What a missed craft leaves (G40): part of the inputs and nothing else, worth less than a success. Left out: the default share of the inputs. When the share leaves nothing, one unit of the most valuable input comes back.',
  },
);

export const RecipeBody = Type.Object(
  {
    station: Station,
    active_ms: Ms('Time the player is busy making it once.'),
    level: RecipeLevel,
    profession: Type.Optional(RecipeProfession),
    inputs: Type.Array(Stack, { minItems: 1, maxItems: 6 }),
    outputs: Type.Array(Output, { minItems: 1, maxItems: 4 }),
    miss: Type.Optional(RecipeMiss),
    known: Type.Union([Type.Literal('start'), Type.Literal('found')], {
      description: '"start": every player knows it. "found": learned from a recipe scrap found by digging, or from a quest.',
    }),
    family: Type.Optional(
      Word('The craft family inside its profession, one its profession declares in "families", named by what the thing is for (SKILL_FAMILIES 2.1): "wear" for what is worn, clothing now and armour with metal; "tools" for tools; "arms" for weapons when they open. The material stays in the family of the item itself. A tree node with the same family helps it.'),
    ),
    gate: Type.Optional(
      Type.Union(GATES.map((g) => Type.Literal(g)), {
        description:
          '"combat": closed while the fight is off (params combat.enabled 0, G35). Nobody knows it, nothing teaches it and the craft is refused; a save learns it, if it is start-known, once the gate opens. For a chain whose first input only a hunt or a fight lays in a player\'s hands (CLOTHING 6, "Before the take verb").',
      }),
    ),
  },
  { additionalProperties: false },
);

export const ClassInput = Type.Object(
  {
    class: ItemClass,
    family: Type.Optional(Word('Only items of this family.')),
    min_tier: Int(1, 20, 'The lowest tier that fits.'),
    min_grade: Type.Optional(Int(2, 3, 'Only a good of this grade or finer (HUNTING section 5). Left out, any grade fits.')),
    qty: Int(1, 999),
  },
  {
    additionalProperties: false,
    description: 'Any item of this class (and family, when named) at this tier or above. A base class also takes every class declared under it.',
  },
);

export const TemplateBody = Type.Object(
  {
    station: Station,
    active_ms: Ms('Time the player is busy making it once.'),
    level: RecipeLevel,
    profession: Type.Optional(RecipeProfession),
    inputs: Type.Array(Type.Union([Stack, ClassInput]), {
      minItems: 1,
      maxItems: 6,
      description: 'Items by id, or by class and lowest tier. At least one input names a class.',
    }),
    outputs: Type.Array(Output, { minItems: 1, maxItems: 4 }),
    miss: Type.Optional(RecipeMiss),
  },
  {
    additionalProperties: false,
    description:
      'A recipe template: the assembler turns it into one recipe for every combination of items that fit its class inputs, in a fixed order and never more than params.template_max_recipes. Every recipe it makes is known from the start.',
  },
);

const Ids = (description: string) => Type.Array(Id, { minItems: 1, maxItems: 4, description });

/**
 * A condition on the world, for a line that waits for it (docs/design/STORY.md
 * section 5: storylets and salience). Every field given must hold. The more a
 * condition names, the more specific it is, and the more specific line wins.
 */
export const When = Type.Object(
  {
    done: Type.Optional(Ids('Quests the player has finished.')),
    active: Type.Optional(Ids('Quests the player is on now.')),
    not_done: Type.Optional(Ids('Quests the player has not finished yet, on them or not.')),
    restored: Type.Optional(Ids('Places the player has mended.')),
    built: Type.Optional(Ids('Camp parts that stand, themselves or under an upgrade.')),
    has: Type.Optional(Ids('Items with at least one in the bag.')),
    visited: Type.Optional(Ids('Map slots the player has stood in.')),
    race: Type.Optional(Ids('Races the player may be: holds when the player is one of them. A line may differ by race; a quest step never does.')),
    time: Type.Optional(
      Type.Union([Type.Literal('day'), Type.Literal('night')], { description: 'By day (05:00 to 20:00) or by night.' }),
    ),
    day_min: Type.Optional(
      Int(2, 365, 'The valley\'s day has reached this number: day 1 runs from the wake to the first dawn, day 2 from that dawn to the next. A line that waits for the morning after (the ladder\'s Day 2). Never the calendar\'s day (G28).'),
    ),
  },
  { additionalProperties: false, minProperties: 1, description: 'Holds when every condition it names holds.' },
);

export const Remark = Type.Object(
  {
    when: When,
    say: Type.Array(Text, { minItems: 1, maxItems: 2, description: 'One box, two at most (G21).' }),
    priority: Type.Optional(Int(0, 9, 'Higher is said first when more than one remark holds. Left out, 0.')),
  },
  {
    additionalProperties: false,
    description:
      'A standing line that waits for a change in the world and is said once, in place of the standing line. Of the remarks that hold, the highest priority wins, then the one whose condition names the most, then the first in the file.',
  },
);

/** The rooms a home door leads to (DECISIONS 2026-12-21, the owner on Maru's house): one per size and look of a house; `cottage` is the first. */
export const HOME_ROOMS = ['cottage'] as const;

export const NpcBody = Type.Object(
  {
    name: Name,
    sprite: SpriteRef,
    place: Place,
    dialogue: Type.Object(
      {
        stranger: Type.Array(Text, { minItems: 1, maxItems: 6 }),
        acquaintance: Type.Optional(Type.Array(Text, { minItems: 1, maxItems: 6 })),
        friend: Type.Optional(Type.Array(Text, { minItems: 1, maxItems: 6 })),
        family: Type.Optional(Type.Array(Text, { minItems: 1, maxItems: 6 })),
        first: Type.Optional(
          Type.Array(Text, { minItems: 1, maxItems: 8, description: 'Said the first time the player talks to them, before anything else.' }),
        ),
      },
      { additionalProperties: false },
    ),
    remarks: Type.Optional(Type.Array(Remark, { maxItems: 16 })),
    topics: Type.Optional(
      Type.Array(
        Type.Object(
          {
            ask: Type.String({ minLength: 1, maxLength: 40, description: 'The question the player can pick, for example "About the mist".' }),
            lines: Type.Array(Text, { minItems: 1, maxItems: 6 }),
            when: Type.Optional(When),
          },
          { additionalProperties: false },
        ),
        {
          maxItems: 8,
          description:
            'Things the player can ask about: always, or once the topic\'s `when` holds (G21). The menu shows four at most, the ones not yet asked first.',
        },
      ),
    ),
    shop: Type.Optional(Id),
    treat: Type.Optional(
      Type.Object(
        {
          item: { ...Id, description: 'The food given, one of it: a dish that heals and never hurts.' },
          offer: { ...Text, description: 'Said while it still waits for the player: that it is free, that it is one, and that the next has a price.' },
          given: { ...Text, description: 'Said as the player eats it.' },
          full: { ...Text, description: 'Said in place of the offer while the player\'s health is full: it waits for them.' },
        },
        {
          additionalProperties: false,
          description:
            'One free dish, once for each player: eaten where it is given, so it never enters the bag and cannot be sold. A player whose health is full keeps the offer.',
        },
      ),
    ),
    home: Type.Optional(
      Type.Object(
        {
          room: Type.Union(
            HOME_ROOMS.map((r) => Type.Literal(r)),
            { description: 'The room behind the door: one room per size and look of a house, shared by every house of that size and look.' },
          ),
          door: Type.Tuple([Int(0, 1023), Int(0, 1023)], {
            description: 'The tile of the door, [x, y]: a solid house tile, entered from the tile below it (the step) by pushing up. It is the house\'s door and not the character\'s place: the character stands beside the step.',
          }),
          when: Type.Optional(When),
          hours: Type.Optional(
            Type.Tuple([Int(0, 23), Int(1, 24)], {
              description:
                'When the character is at home, from (inclusive) to (exclusive), game hours; a later from than to runs over midnight. In these hours they are inside while `when` holds for the player, and at their place in the open the rest of the time. Left out: 20 to 5, the night.',
            }),
          ),
          locked: Type.Optional(Type.String({ minLength: 1, maxLength: 60, description: 'The one line told at the door while `when` does not hold. Left out: "It is locked."' })),
          bed: Type.Optional(
            Type.Boolean({
              description:
                'The house has a bed the player may sleep in (DECISIONS 2026-12-21, the cellar Maru gives): lying down in it is the `sleep` action, taken from the step of the door while `when` holds, from 19:00 to dawn, in a safe place; the night passes, health comes back to full and the player wakes at 05:00. Left out: no bed.',
            }),
          ),
          note: Type.Optional({
            ...Text,
            description:
              'A line shown when the player looks at the thing hung in the room, such as a map or a picture, in the character\'s own voice and never the narrator\'s (STORY.md S1-S6): the same meaning as a map prop\'s `note`. At most 80 characters (G14, checked in the build). The room draws the piece and shows the line; a room with no such piece shows nothing.',
          }),
        },
        {
          additionalProperties: false,
          description:
            'The character\'s house, a room the player walks into (DECISIONS 2026-12-21). The door opens while `when` holds (left out: always), by the key a quest gave, for one. It has no keeper behind a counter: the room is the player\'s.',
        },
      ),
    ),
  },
  { additionalProperties: false },
);

/** The highest price a shop offer may carry, in milli-gold: a written price and the one the build computes alike. */
export const SHOP_PRICE_MAX_MG = 100_000_000;

export const ShopBody = Type.Object(
  {
    sells: Type.Array(
      Type.Object(
        {
          item: Id,
          price_mg: Type.Optional(
            Int(
              1,
              SHOP_PRICE_MAX_MG,
              'Price in milli-gold (1000 = 1 gold). Left out, the build sets it to the lowest price R8 allows, `r_mg_per_value_ms` times the item\'s value, so no price is typed by hand; an item with no value cannot be left unpriced.',
            ),
          ),
        },
        { additionalProperties: false },
      ),
      { maxItems: 40 },
    ),
    buys: Type.Boolean({ description: 'Whether the shop buys anything that has a value.' }),
    interior: Type.Optional(
      Type.Union([Type.Literal('food')], {
        description:
          'The room its keeper trades in (DECISIONS.md, 2026-10-11, the shop interior). With it, the keeper stands inside: their place is the door, the player walks in, and the trade opens by talking across the counter. `food`: worn planks, a runner to the counter, a lit stove in a brick chimney. Left out, the keeper trades in the open.',
      }),
    ),
  },
  { additionalProperties: false },
);

/** The palette of docs/design/GAME_RULES.md section 3: the kind of question a quest asks. */
export const QUEST_TYPES = [
  'investigation',
  'discovery',
  'fetch_twist',
  'dilemma',
  'skill',
  'collection',
  'tending',
  'riddle',
  'mastery',
  'gamble',
  'persuasion',
  'errand',
  'maze',
  'stealth',
] as const;
export const QuestType = Type.Union(
  QUEST_TYPES.map((k) => Type.Literal(k)),
  {
    description:
      'The kind of question the quest asks: one of the fourteen in docs/design/GAME_RULES.md section 3. Two quests of one type never follow each other in a chain (G17). Optional in the schema so an old file still reads; the check refuses a quest without one since the core content declared it (GRUNT P-3, 8.10).',
  },
);

const Clue = Type.String({
  minLength: 1,
  maxLength: 240,
  description: 'What the journal shows for this step: something to notice or work out. Never the answer, never a count.',
});

export const RiddleAnswer = Type.Union(
  [
    Type.Object(
      { kind: Type.Literal('dig'), treasure: Id },
      { additionalProperties: false, description: 'Solved by digging at this dig spot, whatever comes up.' },
    ),
    Type.Object(
      { kind: Type.Literal('visit'), slot: Id, at: Type.Union([Type.Literal('day'), Type.Literal('night')]) },
      { additionalProperties: false, description: 'Solved by standing in this slot by day (05:00 to 20:00) or by night.' },
    ),
  ],
  { description: 'What solves the riddle. The kernel completes the step on that event and on nothing else.' },
);

export const QuestStep = Type.Union([
  Type.Object({ kind: Type.Literal('bring'), item: Id, qty: Int(1, 99) }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal('make'), recipe: Id }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal('restore'), restore: Id }, { additionalProperties: false }),
  Type.Object(
    {
      kind: Type.Literal('build'),
      camp: Id,
      where: Type.Optional(
        Type.String({ minLength: 1, maxLength: 80, description: 'Where the camp part is built, in the words after "build a Campfire": "by the mill, south of the road". What a player can see from there, no name nobody told them.' }),
      ),
    },
    { additionalProperties: false },
  ),
  Type.Object({ kind: Type.Literal('visit'), slot: Id }, { additionalProperties: false }),
  Type.Object(
    { kind: Type.Literal('tend'), fire: Type.Union([Id, Type.Literal('own')]) },
    {
      additionalProperties: false,
      description: 'Keep this fire burning without a gap from dusk through dawn. "own" is the fire the player kindled outside the town (G30, G48).',
    },
  ),
  Type.Object(
    { kind: Type.Literal('find'), item: Id, clue: Clue },
    {
      additionalProperties: false,
      description: 'Bring one of an item that is found, not farmed: only digging gives it, or one timed plant (a resource with hours) that nothing else gives, makes or sells. The journal shows the clue, not a count, until the item is in the bag.',
    },
  ),
  Type.Object(
    {
      kind: Type.Literal('riddle'),
      clue: Clue,
      props: Type.Array(Id, {
        minItems: 1,
        maxItems: 4,
        description: 'Ids of the map props the riddle reads: the inscriptions it pays for (G8).',
      }),
      answer: RiddleAnswer,
    },
    { additionalProperties: false, description: 'A catch and a reveal (G6): the journal shows the clue, the world holds the answer.' },
  ),
]);

export const QuestBody = Type.Object(
  {
    giver: Type.Optional(Id),
    pocket: Type.Optional({
      ...Id,
      description: "Offered to a character who woke in this wake pocket only: the pocket's own first task. Left out: every character. Never a race: no quest is gated by race.",
    }),
    type: Type.Optional(QuestType),
    summary: Text,
    steps: Type.Array(QuestStep, { minItems: 1, maxItems: 6 }),
    requires: Type.Optional(Type.Array(Id, { maxItems: 4 })),
    shut_until: Type.Optional({
      ...Text,
      description:
        'Shut until what is named here exists (a place drawn, a track done): nobody offers the quest and nothing starts it, and `pnpm check` names it. A save that already took it keeps it and can finish it. Left out: open.',
    }),
    talk: Type.Optional(
      Type.Object(
        {
          offer: Type.Optional(Type.Array(Text, { minItems: 1, maxItems: 3, description: 'The giver asks. Left out, the summary.' })),
          waiting: Type.Optional(
            Type.Array(Text, { minItems: 1, maxItems: 2, description: 'The giver, while the player is on it. Left out, the summary.' }),
          ),
          done: Type.Optional(Type.Array(Text, { minItems: 1, maxItems: 3, description: 'The giver, when the player hands it in.' })),
          done_bitten: Type.Optional(
            Type.Array(Text, {
              minItems: 1,
              maxItems: 3,
              description: 'The giver, at the hand-in, when a predator bit the player while the task was open, on an outing that came home. Left out, done.',
            }),
          ),
          variants: Type.Optional(
            Type.Array(
              Type.Object(
                {
                  when: When,
                  offer: Type.Optional(Type.Array(Text, { minItems: 1, maxItems: 3 })),
                  waiting: Type.Optional(Type.Array(Text, { minItems: 1, maxItems: 2 })),
                  done: Type.Optional(Type.Array(Text, { minItems: 1, maxItems: 3 })),
                },
                { additionalProperties: false },
              ),
              {
                minItems: 1,
                maxItems: 4,
                description:
                  'Other words for the same task while a condition holds, for example `when.race`: the first variant that holds and names that part replaces it. The steps and the reward never change.',
              },
            ),
          ),
        },
        {
          additionalProperties: false,
          description: 'What the giver says, in the giver\'s voice. "{name}" in a line is the player\'s name.',
        },
      ),
    ),
    reward: Type.Object(
      {
        rep: Int(0, 100, 'Reputation with the giver. Never traded, so it can be generous.'),
        gold_mg: Type.Optional(Int(1, 10_000_000)),
        items: Type.Optional(Type.Array(RewardStack, { maxItems: 4 })),
        recipes: Type.Optional(Type.Array(Id, { maxItems: 4 })),
        opens: Type.Optional(
          Type.Array(Id, {
            maxItems: 2,
            description: 'Ids of restores the quest opens when it is done: a place reward, the way a restore opens by hand.',
          }),
        ),
      },
      { additionalProperties: false },
    ),
    maze: Type.Optional(
      Type.Object(
        {
          tier: Int(1, 4, 'The rung of help at the entrance: 1 a peek from above with a faint line of the route and the landmarks, 2 the peek with the landmarks lit a moment, 3 the peek of the shape alone, 4 no peek.'),
          area: { ...Id, description: 'The map area that frames the whole maze: stepping into it from outside is the entrance, and the peek fits it on the screen.' },
          landmark: Type.Optional({ ...SpriteRef, description: 'The sprite of the props inside the area that mark the way; tiers 1 and 2 light them in the peek.' }),
        },
        { additionalProperties: false, description: 'A maze quest only: where its shape is drawn and how much the entrance shows of it (DECISIONS 2026-10-11).' },
      ),
    ),
  },
  { additionalProperties: false },
);

export const ExpeditionBody = Type.Object(
  {
    place: Id,
    window: Type.Object(
      {
        bells: Type.Array(Type.Union([Int(20, 23), Int(0, 4)]), {
          minItems: 2,
          maxItems: 6,
          description: 'Night hours in the order they ring: every 20..23 hour before every 0..4 hour.',
        }),
      },
      { additionalProperties: false },
    ),
    exit: Id,
    chain: Type.Array(Id, { minItems: 3, maxItems: 5 }),
    climax: Type.Object(
      {
        slot: Id,
        lines: Type.Optional(
          Type.Array(Text, {
            minItems: 1,
            maxItems: 3,
            description: 'The narrator\'s boxes at the climax, the same whether the reward opens a way or the player opened it by hand.',
          }),
        ),
      },
      { additionalProperties: false },
    ),
    reward: Type.Object(
      {
        opens: Type.Optional(Type.Array(Id, { maxItems: 2 })),
        items: Type.Optional(Type.Array(RewardStack, { maxItems: 4 })),
      },
      { additionalProperties: false },
    ),
    on_miss: Type.Literal('wait'),
  },
  {
    additionalProperties: false,
    description: 'A place entered under a clock: its giver-less quest chain persists, and a missed window waits for another night (G36).',
  },
);

/** The closed list of what a player does about a sea event: the quest grammar's own step kinds, read aboard (SEA_CROSSING.md section 3). */
export const SEA_ACTS = ['find', 'bring', 'tend', 'riddle'] as const;

const SeaAct = Type.Union(
  [
    Type.Object({ kind: Type.Literal('find') }, { additionalProperties: false, description: 'Catch it as it passes: one answer while the event is open.' }),
    Type.Object(
      { kind: Type.Literal('bring'), item: Id, qty: Int(1, 9) },
      { additionalProperties: false, description: 'Someone aboard asks for something the player carries: the answer gives it.' },
    ),
    Type.Object(
      { kind: Type.Literal('tend'), times: Int(2, 4, 'Answers on that many segments, one a segment, inside the window.') },
      { additionalProperties: false, description: 'Hold on through it: bail, trim, keep the line.' },
    ),
    Type.Object(
      {
        kind: Type.Literal('riddle'),
        clue: Text,
        choices: Type.Array(Name, { minItems: 2, maxItems: 3, description: 'The ways the player can answer, as buttons.' }),
        answer: Int(0, 2, 'The place in `choices` of the right one. A wrong answer is a miss.'),
      },
      { additionalProperties: false, description: 'Work it out from the clue: steer by the sound, read the water.' },
    ),
  ],
  { description: 'What the player does about the event. A closed list: the step kinds of a quest, so the grammar does not grow for the sea.' },
);

const SeaEvent = Type.Object(
  {
    id: Id,
    title: Name,
    type: QuestType,
    weight: Int(1, 1000, 'Its share of the draw: weights are whole numbers and need not sum to anything.'),
    sign: Type.Array(Text, { minItems: 1, maxItems: 2, description: 'What the player sees or hears one segment before it strikes (warn, then strike).' }),
    window: Int(1, 4, 'How many segments the event stays open to an answer.'),
    act: SeaAct,
    miss: Type.Union([Type.Literal('on'), Type.Literal('back')], {
      description: 'What an unanswered or wrongly answered event does: "on", the crossing goes on; "back", the boat turns back to the jetty it left. Never overboard, never a loss from the bag.',
    }),
    met: Type.Array(Text, { minItems: 1, maxItems: 2, description: 'The narrator\'s boxes when it is answered.' }),
    missed: Type.Array(Text, { minItems: 1, maxItems: 2, description: 'The narrator\'s boxes when it is missed.' }),
    reward: Type.Object(
      {
        gold_mg: Type.Optional(Int(1, 10_000_000)),
        items: Type.Optional(Type.Array(RewardStack, { maxItems: 3 })),
      },
      { additionalProperties: false, description: 'What answering it pays, checked against the crossing\'s time like any pay.' },
    ),
  },
  { additionalProperties: false },
);

export const PassageBody = Type.Object(
  {
    from: { ...Id, description: 'The exit of the map plan the boat leaves from: the jetty, the last tile a foot stands on.' },
    to: Type.Optional({
      ...Id,
      description: 'The exit of the map plan the boat lands at. Left out, the boat crosses and turns back to `from`: the far bank is scenery until its land is built (G55).',
    }),
    hours: Type.Tuple([Int(0, 23), Int(1, 24)], { description: 'When a boat leaves: from (inclusive) to (exclusive), game hours; a later from than to runs over midnight.' }),
    fare: Type.Optional({ ...Stack, description: 'What boarding takes from the bag. Its worth comes from the kernel, never a price written here.' }),
    requires: Type.Optional(
      Type.Array(Id, { maxItems: 4, description: 'The quests that must be done before this boat takes the player: the crossing is part of an opening, never a gate by level. Until then there is no prompt, and the kernel refuses a boarding.' }),
    ),
    segments: Int(4, 16, 'The crossing\'s length: the boat moves one segment per player act, never by time alone.'),
    segment_ms: Int(3000, 20000, 'How long one segment of sailing takes: the player is busy for it.'),
    board: Type.Array(Text, { minItems: 1, maxItems: 2, description: 'The narrator\'s boxes as the boat pulls away.' }),
    land: Type.Array(Text, { minItems: 1, maxItems: 2, description: 'The narrator\'s boxes at the end of the crossing.' }),
    back: Type.Array(Text, { minItems: 1, maxItems: 2, description: 'The narrator\'s boxes when the boat turns back and puts in at the jetty it left.' }),
    events: Type.Array(SeaEvent, {
      minItems: 1,
      maxItems: 8,
      description: 'The table one keyed draw picks from at boarding, one event a crossing (SEA_CROSSING.md section 3).',
    }),
  },
  {
    additionalProperties: false,
    description: 'A way across water: board at a jetty, sail segment by segment, meet the one event drawn for this crossing, land (SEA_CROSSING.md).',
  },
);

/** One thing that stands in the way of a place opened by work: it leaves whole, and stays gone for that player. */
export const WorkStage = Type.Object(
  {
    id: Type.String({ pattern: '^[a-z0-9]+(-[a-z0-9]+)*$', maxLength: 32, description: 'Its name inside this place. A drawing that goes with it names "<restore id>#<this id>".' }),
    x: Int(0, 63, 'Tiles from the left edge of the place\'s slot to where it lies.'),
    y: Int(0, 63, 'Tiles from the top edge of the place\'s slot to where it lies.'),
    w: Int(1, 64, 'How many tiles wide it lies.'),
    h: Int(1, 64, 'How many tiles tall it lies.'),
  },
  { additionalProperties: false },
);

export const RestoreWork = Type.Object(
  {
    kind: Type.Literal('mine', { description: 'Broken with blows, as a mined node: it trains digging, bare hands do it, and a pick or a hammer in the bag makes it faster.' }),
    when: Type.Optional(
      Type.Object(
        {
          at: Type.Union([Type.Literal('day'), Type.Literal('night')]),
          shut: { ...Text, description: 'What the narrator says when it is tried at the other time: a reason felt in the thing itself, now, never what was (STORY.md S1).' },
        },
        { additionalProperties: false, description: 'The only time of day it gives, by the hours a riddle reads: night is 20:00 to 05:00. Left out: any hour.' },
      ),
    ),
    start: Type.Optional({ ...Text, description: 'What the narrator says on the first blow at this place, once and never again.' }),
    clue: { ...Text, description: 'The step in the journal of the quest that asks for it.' },
    stages: Type.Array(WorkStage, {
      minItems: 1,
      maxItems: 8,
      description:
        'What stands in the way, in order from one end to the other. The time of the work is split evenly between them. The end nearest the player goes first (the first of the list on a tie), so nothing goes from behind a thing that still stands. What is gone stays gone. A tile can be walked from the moment the last thing standing on it leaves; a tile of the slot that no thing stands on opens with the whole place.',
    }),
  },
  { additionalProperties: false, description: 'The place is opened by the player\'s own work, with nothing to bring. Left out: it is mended with its inputs, or opens as a quest\'s reward.' },
);

export const RestoreBody = Type.Object(
  {
    place: Place,
    before: SpriteRef,
    after: SpriteRef,
    inputs: Type.Array(Stack, {
      maxItems: 6,
      description: 'What the player brings to restore it. Empty: it opens by its `work`, or with none only as a quest\'s reward.opens.',
    }),
    work: Type.Optional(RestoreWork),
    active_ms: Ms('Time the player is busy restoring it: all of it, for a place opened by work.'),
    passable: Type.Boolean({ description: 'Whether the restored thing can be walked over (a bridge).' }),
    sign: Type.Optional(Name),
    mist: Type.Optional(
      Int(1, 64, "Tiles around the place that the mist leaves clear once it is mended (B2, NEXT 16). Left out: the mend clears none. The kernel does not read it; the client draws it."),
    ),
    stone: Type.Optional(
      Type.Object(
        {
          names: Type.Array(Type.String({ pattern: '^\\S{1,16}$' }), {
            minItems: 6,
            maxItems: 12,
            description: 'Names cut by earlier hands, one word each, top to bottom. Written content: the stone is the speaker of every line on it (STORY.md S2).',
          }),
          default_name: Type.String({
            pattern: '^[A-Za-z0-9 _-]{1,16}$',
            description: 'The name cut for a player who types none. The kernel\'s name rule: 1 to 16 letters, digits, spaces, "_" or "-".',
          }),
          purse: Type.Array(Text, {
            minItems: 1,
            maxItems: 2,
            description: 'What the stone says after the mend, in its own voice: never who left the purse or when (STORY.md S1, S2).',
          }),
        },
        {
          additionalProperties: false,
          description: 'The mended place is a returners\' stone (NEXT 16 e): the written names above a line the player carves. Left out: the place keeps the plain "Mended by" sign.',
        },
      ),
    ),
    done: Type.Optional(
      Type.Array(Text, {
        minItems: 1,
        maxItems: 2,
        description: 'The narrator, when the place is mended: what is there now, never what was (STORY.md S1). "{name}" is the player\'s name.',
      }),
    ),
  },
  { additionalProperties: false },
);

export const CampBody = Type.Object(
  {
    slot: Type.Union([Type.Literal('fire'), Type.Literal('storage'), Type.Literal('workshop'), Type.Literal('shelf')]),
    inputs: Type.Array(Stack, { minItems: 1, maxItems: 6 }),
    active_ms: Ms('Time the player is busy building it.'),
    sprite: SpriteRef,
    provides: Type.Optional(Station),
    tier: Type.Optional(
      Int(1, 20, 'Tier of the station this part provides, 1 when left out. A recipe needs a station of at least its own tier.'),
    ),
    bag_rows: Type.Optional(Int(1, 8, 'Small rows this part adds to the bag grid (DECISIONS.md, 2026-12-09, 2026-12-19), a storage chest.')),
    upgrades: Type.Optional({
      ...Id,
      description:
        'The camp part this one is built over, in the same slot: that part stands first, and this one replaces it. It gives at least what that part gave.',
    }),
  },
  { additionalProperties: false },
);

const Tile = (description: string) =>
  Type.Object({ x: Int(0, 1023), y: Int(0, 1023) }, { additionalProperties: false, description });

/** Six attribute points, each 0 to 5. */
const AttributeSet = Type.Object(
  {
    might: Int(0, 5, 'Bag places; heavy work; later combat. Was "carry".'),
    senses: Int(0, 5),
    agility: Int(0, 5),
    luck: Int(0, 5),
    stamina: Int(0, 5),
    spirit: Int(0, 5),
  },
  { additionalProperties: false },
);

/**
 * What a race's body does beyond its six numbers (DECISIONS.md, 2026-10-23): a closed list, read by the kernel.
 * rest_mend_permille: what a rest by a fire mends, against everyone's 1000; food_fill_permille: what food fills,
 * against 1000; pace_load_permille: how much of the load counts for the walking pace, against 1000; bag_columns:
 * columns added to the grid of any bag on the back (never to bare hands).
 */
export const BODY_EFFECTS = ['rest_mend_permille', 'food_fill_permille', 'pace_load_permille', 'bag_columns'] as const;
export const BodyEffect = Type.Union(BODY_EFFECTS.map((k) => Type.Literal(k)), {
  description: 'What the body changes: the mend of a rest by a fire, the fill of food, the share of the load that counts for pace, or the columns of any bag.',
});

/**
 * A race (DECISIONS.md, 2026-10-22): chosen at the title, the player's fixed profile, the two home
 * attributes each world grades, and what it wears on the first morning. The race never gates a quest
 * step; a line may differ by race (`when.race`).
 */
export const RaceBody = Type.Object(
  {
    name: Name,
    about: { ...Text, description: 'Who they are, in one or two present-tense sentences, shown on the title card.' },
    attributes: { ...AttributeSet, description: 'The fixed profile: no free points at the title. The check holds every race to one total.' },
    home: Type.Array(AttributeName, {
      minItems: 2,
      maxItems: 2,
      uniqueItems: true,
      description: 'The two home attributes: a world that is strong for the race lifts each by one, a weak world lowers each by one (never below 0).',
    }),
    grades: Type.Optional(
      Type.Record(WorldId, Type.Union(WORLD_GRADES.map((g) => Type.Literal(g))), {
        description: 'How each world takes the race. A world left out is "normal". The valley is neutral to every race.',
      }),
    ),
    outfit: Type.Optional(
      Type.Array(Stack, {
        maxItems: 3,
        description: 'What the race wears on the first morning: put in the bag and worn at once. Never a weapon, never the pocket\'s tool.',
      }),
    ),
    body: Type.Optional(
      Type.Object(
        {
          name: Name,
          about: { ...Text, description: 'The body fact in one plain sentence: the good side and its cost.' },
          effects: Type.Array(
            Type.Object({ effect: BodyEffect, value: Int(1, 5000, 'Permille for the three rates, a count for bag_columns.') }, { additionalProperties: false }),
            { minItems: 1, maxItems: 2, description: 'One or two effects, each named once: the good side and, when the body pays for it here, the cost.' },
          ),
        },
        {
          additionalProperties: false,
          description:
            'One body fact per race, equal in size (DECISIONS.md, 2026-10-23): a weakness always matched by a real advantage. It never opens or closes a place (G70).',
        },
      ),
    ),
    sprite: { ...SpriteRef, description: 'The figure the race is drawn with. Until the race\'s own art comes, an existing sheet.' },
    sprite_alt: Type.Optional(
      Type.String({
        pattern: SPRITE_PATTERN,
        maxLength: 120,
        description: 'Another look of the same race (for example a woman instead of a man), offered by one toggle on the character screen. Same sprite sizes and directions as `sprite`.',
      }),
    ),
  },
  { additionalProperties: false },
);

/**
 * A wake pocket (DECISIONS.md, 2026-10-22): one of the places a new game wakes in, drawn by the
 * world's seed, never chosen. It adds nothing to the attributes. Its tools lie on the ground by the
 * wake tile, found by hand; they are never in the bag at the start.
 */
export const PocketBody = Type.Object(
  {
    name: Name,
    wake: Tile('The tile the character wakes on.'),
    pocket: Type.Optional(
      Int(1, 32, "Tiles of the mist's clear pocket around the wake tile (B2, NEXT 16). Left out: 5. The kernel does not read it; the client draws it."),
    ),
    pocket_grown: Type.Optional(
      Int(1, 32, "Tiles of that pocket once the pocket's first task is done. Left out: 7. Never less than `pocket`."),
    ),
    intro: Type.Optional(
      Type.Array(Text, {
        minItems: 1,
        maxItems: 4,
        description: "What the narrator says as the character wakes, one box a line. Left out: the game's own waking lines.",
      }),
    ),
    ground: Type.Array(Stack, {
      minItems: 1,
      maxItems: 3,
      description:
        "What lies on the ground by the wake tile: each stack is given by one of the pocket's own spots (a treasure whose `pocket` names this pocket, picked up by hand). A reward's `instead` reads it.",
    }),
  },
  { additionalProperties: false },
);

// ---------------------------------------------------------------- reactions

/**
 * A world reaction (docs/design/REACTIONS.md): a rule the kernel reads and never runs. It hangs on
 * one kind of thing, holds while every condition it names holds, and has one effect. Its answer is a
 * pure function of the content, the state of the one entity it hangs on, the tick and the seed, so
 * nothing runs off screen and a replay gives the same answer. The lists are closed: a new condition
 * or effect is a kernel release.
 */
export const CUES = ['birds_lift', 'fish_rise'] as const;
export const Cue = Type.Union(CUES.map((k) => Type.Literal(k)), {
  description: 'A sign the client draws at a tile, with a shape and a sound and never a number or a word: birds lift from cover, fish rise on the water.',
});

export const REACTION_SIDES = ['here', 'above', 'below', 'left', 'right'] as const;

/** The weather of a region for one game day, decided from the world's seed (REACTIONS.md, phase B). */
export const WEATHERS = ['clear', 'rain', 'fog'] as const;
export const Weather = Type.Union(WEATHERS.map((k) => Type.Literal(k)), {
  description: 'The sky over a region for a whole game day: clear, rain or fog. The same for every player in the region and on every replay.',
});

const ReactionOn = Type.Union(
  [
    Type.Object({ resource: Type.Union([Id, Type.Literal('*')]) }, { additionalProperties: false }),
    Type.Object({ treasure: Type.Union([Id, Type.Literal('*')]) }, { additionalProperties: false }),
    Type.Object({ tag: TileTag }, { additionalProperties: false }),
  ],
  { description: 'What it hangs on: every node of a resource, every spot of a treasure ("*": of every one), or every tile of a ground tag.' },
);

const ReactionWhen = Type.Object(
  {
    hours: Type.Optional(
      Type.Tuple([Int(0, 23), Int(1, 24)], { description: 'Game hours it holds, [from, to), as a node\'s `hours`.' }),
    ),
    night: Type.Optional(Type.Boolean({ description: 'true: only at night (20:00 to 05:00); false: only by day.' })),
    ready_for_ms: Type.Optional(Ms('The node it hangs on has stood ready, untouched, for at least this long, in game ms.')),
    on_tag: Type.Optional({ ...TileTag, description: 'The tile of the node or spot it hangs on carries this ground tag.' }),
    player_within: Type.Optional(Int(1, 8, 'The player stands within this many tiles (the larger of the two distances).')),
    unseen: Type.Optional(
      Type.Literal(true, { description: 'The spot it hangs on lies beyond the player\'s sense reach, so the find does not show yet.' }),
    ),
    chance_pct: Type.Optional(
      Int(1, 100, 'It holds on this many days in a hundred, drawn once a game day for each thing it hangs on, the same on every replay.'),
    ),
    weather: Type.Optional({ ...Weather, description: 'The day\'s weather in the region of the thing it hangs on is this one.' }),
  },
  { additionalProperties: false, minProperties: 1, description: 'Holds when every condition it names holds.' },
);

const AppearNode = Type.Object(
  {
    output: Id,
    yield: Int(1, 20, 'Units the node gives before it is out: one each work interval, the node\'s time shared out among them (QUARRYING 10).'),
    active_ms: Ms('Time the player is busy gathering it once.'),
    respawn_ms: Ms('Time before it can show again once taken, while its condition still holds. Waiting is never paid.'),
    level: Int(1, 20, 'Foraging level required.'),
    tool: Type.Optional(ToolKind),
    game: Type.Optional(
      Type.Union([Type.Literal('timing'), Type.Literal('strike'), Type.Literal('pick'), Type.Literal('snap')], {
        description: 'Retired, as a resource\'s `game`: accepted and ignored.',
      }),
    ),
    sprite: SpriteRef,
    at: Type.Union(REACTION_SIDES.map((k) => Type.Literal(k)), {
      description: 'The tile it shows on: the tile of the thing it hangs on, or the one next to it on that side.',
    }),
  },
  {
    additionalProperties: false,
    description:
      'A node that exists only while the condition holds, with the id "<reaction id>@<node id>". It is a source of its own in the value table, priced as any node (R6, R7).',
  },
);

const ReactionThen = Type.Union(
  [
    Type.Object({ appear: AppearNode }, { additionalProperties: false }),
    Type.Object(
      { wait: Int(500, 2000, 'Scales the respawn of the node it hangs on, in permille. Waiting is never paid, so no value moves.') },
      { additionalProperties: false },
    ),
    Type.Object(
      {
        cue: Cue,
        spread: Type.Optional(Int(0, 2, 'The cue shows on a tile drawn within this many tiles of the thing, so it marks an area and not the tile. Left out: 0.')),
      },
      { additionalProperties: false },
    ),
  ],
  { description: 'Its one effect: a node that appears, a slower or quicker respawn, or a sign for the eyes and ears.' },
);

export const ReactionBody = Type.Object(
  { on: ReactionOn, when: ReactionWhen, then: ReactionThen },
  { additionalProperties: false },
);

export const EFFECTS = [
  'see_ripe',
  'second_hint',
  'rare_find_pct',
  'craft_speed_pct',
  'meal_fill_pct',
  'gather_speed_pct',
  'dig_speed_pct',
  'craft_chance_pct',
] as const;
export const Effect = Type.Union(EFFECTS.map((k) => Type.Literal(k)), {
  description:
    'What a technique does. A closed list: the kernel knows how to apply each one. A craft effect of a technique (craft_speed_pct, craft_chance_pct) helps the recipes of its own profession.',
});

export const ProfessionBody = Type.Object(
  {
    name: Name,
    verb: Type.Union([Type.Literal('gather'), Type.Literal('fell'), Type.Literal('dig'), Type.Literal('fish'), Type.Literal('craft')]),
    stations: Type.Optional(
      Type.Array(Station, {
        minItems: 1,
        maxItems: 4,
        uniqueItems: true,
        description: 'A craft profession only: the stations whose recipes it gates when a recipe names no profession. One profession per station.',
      }),
    ),
    xp_levels: Type.Array(Int(1, 10_000_000), {
      minItems: 1,
      maxItems: 20,
      description: 'Total experience (active seconds) needed for level 2, 3, ...',
    }),
    techniques: Type.Array(
      Type.Object(
        { level: Int(2, 20), name: Name, effect: Effect, value: Int(0, 100), text: Text },
        { additionalProperties: false },
      ),
      { maxItems: 10 },
    ),
     families: Type.Optional(
      Type.Array(Word('A craft family.'), {
        minItems: 1,
        maxItems: 12,
        uniqueItems: true,
        description: 'A craft profession only: the families its recipes are sorted into, by use (SKILL_FAMILIES 2.1). A recipe or a tree node of this profession names one of them; when a family grows into its own school, its recipes name that profession instead.',
      }),
    ),
  },
  { additionalProperties: false },
);

/**
 * The growth frame (docs/design/GROWTH.md section 4; DECISIONS.md 2026-10-22 "The tree" and "No
 * percentages on screen"): a school is one wing of the tree, tied to a profession; its nodes are bought
 * with skill points by choice, never handed out by level. A small node moves one number and is always
 * on; a major node changes a verb or teaches a technique; a corner node is where the race (the trunk)
 * meets the school, one per race and school; a keystone is always on and changes how a whole school
 * plays. The tree is data, not layout: it carries hundreds of nodes in many wings, each wing laid out
 * from its paths (or from places it gives), grouped in clusters and joined to other wings by needs.
 */
export const NODE_SIZES = ['small', 'major', 'corner', 'keystone'] as const;
export const NodeSize = Type.Union(NODE_SIZES.map((k) => Type.Literal(k)));
const NodeId = Type.String({
  pattern: '^[a-z0-9]+(-[a-z0-9]+)*$',
  maxLength: 40,
  description: 'The node\'s name inside its school, for example "steady". A learned node is kept as "<school id>/<node id>".',
});
const NodeRef = Type.String({
  pattern: '^([a-z0-9]+(-[a-z0-9]+)*/[a-z0-9]+(-[a-z0-9]+)*/)?[a-z0-9]+(-[a-z0-9]+)*$',
  maxLength: 120,
  description: 'A node of the same school by its id ("steady"), or of another school by "<school id>/<node id>" ("core/digging-school/steady").',
});
/** The colour families of the core palette a wing may be drawn in (tools/src/kit/palette.ts; the kit theme maps each to its colours). */
export const TREE_TINTS = ['green', 'wood', 'skin', 'red', 'water', 'plum', 'fire', 'grey'] as const;
const AttributeKey = Type.Object(
  {
    might: Type.Optional(Int(1, 10)),
    senses: Type.Optional(Int(1, 10)),
    agility: Type.Optional(Int(1, 10)),
    luck: Type.Optional(Int(1, 10)),
    stamina: Type.Optional(Int(1, 10)),
    spirit: Type.Optional(Int(1, 10)),
  },
  {
    additionalProperties: false,
    description: 'Keys: the attribute pips the node asks for, for example { "senses": 3 }. A key opens the node; it is never spent.',
  },
);

export const SchoolNode = Type.Object(
  {
    id: NodeId,
    name: { ...Name, description: 'A thing the player knows how to do, for example "Depth sense".' },
    text: { ...Text, description: 'One sentence in words, never a number or a percentage (the number stays in the code).' },
    size: NodeSize,
    needs: Type.Optional(
      Type.Array(NodeRef, {
        maxItems: 3,
        uniqueItems: true,
        description: 'The nodes learned before this one, all of them: its place on the path. Most are of the same school; a node of another school joins the two wings.',
      }),
    ),
    cost: Type.Optional(
      Int(1, 20, 'Its price in skill points, inside the band of its size (params growth.cost, min to max). Left out: the size\'s price.'),
    ),
    key: Type.Optional(AttributeKey),
    effect: Effect,
    value: Int(0, 100, 'The number the effect moves. Shown only on a long press, never on the tree.'),
    slot: Type.Optional(
      Type.Boolean({
        description: 'A technique: it works only while it sits in an active slot of the build. Left out: always on once learned. Never on a small node.',
      }),
    ),
    race: Type.Optional({ ...Id, description: 'A corner node only: the race whose node this is. Only a player of that race sees and learns it.' }),
    icon: Type.Optional({ ...Id, description: 'An item whose sprite pictures the node on the tree.' }),
    family: Type.Optional(
      Word('A craft node only: it helps only the recipes of this family, one its school\'s profession declares (SKILL_FAMILIES 2.2). Left out, a craft node helps every recipe of its profession.'),
    ),
    gate: Type.Optional(
      Type.Union(GATES.map((g) => Type.Literal(g)), {
        description:
          '"combat": closed while the fight is off (params combat.enabled 0, G35). The tree shows it and refuses a point for it, so no point goes to a node whose recipes nobody can make yet (CLOTHING 6.1).',
      }),
    ),
    cluster: Type.Optional({ ...NodeId, description: 'The cluster of its school it belongs to (the school\'s `clusters`): nodes that stand together.' }),
    pos: Type.Optional(
      Type.Object(
        { x: Int(-400, 400), y: Int(-400, 400) },
        {
          additionalProperties: false,
          description: 'Where it stands on the tree, in steps from the trunk (x to the right, y down). A school gives every node a place or none; with none, the screen lays the school out from its paths.',
        },
      ),
    ),
  },
  { additionalProperties: false },
);

export const SchoolBody = Type.Object(
  {
    name: Name,
    profession: { ...Id, description: 'The profession whose wing this is. The profession keeps its levels; the school is what the points buy.' },
    nodes: Type.Array(SchoolNode, {
      minItems: 1,
      maxItems: 400,
      description: 'The paths and the corners. At most `growth.nodes_max` nodes for each race (the paths and that race\'s corner).',
    }),
    tint: Type.Optional(
      Type.Union(TREE_TINTS.map((k) => Type.Literal(k)), { description: 'The colour family of the core palette the wing is drawn in. Left out: wood.' }),
    ),
    angle: Type.Optional(
      Int(0, 359, 'The direction the wing grows from the trunk, in degrees clockwise from the right. Left out: the wings share the circle in the order of their ids.'),
    ),
    clusters: Type.Optional(
      Type.Array(Type.Object({ id: NodeId, name: Name }, { additionalProperties: false }), {
        maxItems: 40,
        description: 'Named groups of the school\'s nodes, for example "the trowel". A node names its cluster.',
      }),
    ),
  },
  { additionalProperties: false },
);

const Bounded = Type.Object(
  {
    value: Type.Integer(),
    min: Type.Integer(),
    max: Type.Integer(),
    step: Type.Integer({ minimum: 0, description: 'Largest change one decision may make.' }),
  },
  { additionalProperties: false },
);

const LiftableNumber = (max: number, description: string) => Type.Object(
  { value: Int(0, max), min: Int(0, max), max: Int(0, max), step: Bounded.properties.step },
  { additionalProperties: false, description },
);

/** Rule R12: every constant has bounds, a step and lives in one file. */
const LightKey = Type.Object(
  {
    at: Type.String({ pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$', description: 'The hour and minute the wash is at its own strength, for example "16:30".' }),
    tint: Type.String({ pattern: '^#[0-9a-f]{6}$', description: 'The colour the scene is multiplied by at that hour.' }),
    pct: Int(0, 100, 'How strong the wash is at that hour, in whole percent. The hours between two keys step evenly.'),
  },
  { additionalProperties: false },
);

/** One hour of the sun's shear (STYLE section 4): the shadow leans right and away from the viewer by these shares of the caster's height. */
const SunKey = Type.Object(
  {
    at: Type.String({ pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$', description: 'The hour and minute the sun is at its own shear, for example "16:30".' }),
    right: Int(-200, 200, 'How far the shadow leans right, in percent of the caster\'s height; negative in the morning, positive in the evening.'),
    down: Int(-100, 100, 'How far the shadow leans toward the viewer, in percent of the caster\'s height; negative when the sun stands south (STYLE section 4: the shadow falls up-screen, away from the viewer, behind the caster).'),
  },
  { additionalProperties: false },
);

/** The light block in params: the hour's wash and the sun's shear (ART_SYSTEM section 2, STYLE sections 4 and 5). */
export const LightParams = Type.Object(
  {
    keys: Type.Array(LightKey, {
      minItems: 2,
      maxItems: 12,
      description:
        'The hours the valley is washed in a colour (ART_SYSTEM section 2, LIGHTING.md section 5): one shade that the scene multiplies in, the dusk and the night alike. Its strength steps evenly between keys, in whole percent; its colour is the next key\'s, so every minute is a palette colour. The owner\'s pick of 30.10: 16:30 #eda83a 12%, 17:30 28%, 19:00 #e2533f 40%, the night #172a52 at STYLE 5\'s 92%.',
    }),
    read: Type.Optional(
      Type.Object(
        {
          floor: Int(0, 100, 'The night kept readable (the owner, 30.10): inside a light\'s pool and in the ring of three tiles around the player, the meadow\'s middle green keeps at least this luma, in whole percent.'),
          fog: Int(0, 100, 'The most a fog bank may cover at full night, in whole percent, so fog cannot stack on the night\'s shade past the floor.'),
        },
        { additionalProperties: false },
      ),
    ),
    sun: Type.Optional(
      Type.Object(
        {
          alpha: Int(0, 100, 'How dark the cast shadow is, in whole percent (STYLE section 4: 30).'),
          cap: Int(0, 200, 'The longest a shadow may be, in percent of the caster\'s height (STYLE section 4: 110).'),
          keys: Type.Array(SunKey, {
            minItems: 2,
            maxItems: 12,
            description:
              'The sun\'s shear by hour (STYLE section 4): the shadow leans right and toward the viewer by these shares of the caster\'s height, so a negative `down` is the sun in the south and the shadow falling away, up-screen. The hours between two keys step evenly; outside the first and the last the sun is down.',
          }),
        },
        { additionalProperties: false },
      ),
    ),
  },
  { additionalProperties: false },
);

/** Five numbers, one for each band of five levels (PROGRESSION 3.3), from band 1. */
const Band5 = (min: number, max: number, description: string) =>
  Type.Array(Type.Integer({ minimum: min, maximum: max }), { minItems: 5, maxItems: 5, description });

/** One whole number for each ceiling category of PROGRESSION 4.7. */
const PerCategory = (max: number, description: string) =>
  Type.Object(
    Object.fromEntries(['work', 'move', 'carry', 'health', 'sustain', 'find', 'sense', 'place'].map((k) => [k, Type.Integer({ minimum: 0, maximum: max })])),
    { additionalProperties: false, description },
  );

/** The one internal difficulty scale (DECISIONS 2026-10-09) and the knobs of the difficulty reckoning (NEXT 19 b). The tool reads them; the kernel does not yet. */
const DifficultyParams = Type.Object(
  {
    ratio_permille: {
      ...Bounded,
      description: 'Each step of the scale multiplies effort and the health a hazard takes by this, in permille (9.10: 1500). The growth curve of a school uses the same ratio (PROGRESSION 3.2).',
    },
    hazard_bp: {
      ...Bounded,
      description: 'How often a hazard shows grows by this per step of d: the chance in a game minute after dark or in the mist is hazard_bp * d basis points (SETTLEMENT 3.5). A spawn model; today hazards are authored.',
    },
    grind_passes_max: {
      ...Bounded,
      description: 'The reckoning: how many times a player is assumed to work each nearer node on the way (each pass waits for the node to grow back).',
    },
    quest_share_pct: {
      ...Bounded,
      description: 'The reckoning: the share of the next level\'s active time a place\'s quests should pay, in percent; the rest is grinding.',
    },
    quest_minutes_max: { ...Bounded, description: 'The reckoning: the longest active time one recommended quest asks, in real minutes.' },
    quests_max: { ...Bounded, description: 'The reckoning: the most quests it recommends at one place.' },
  },
  { additionalProperties: false, description: 'The difficulty reckoning (pnpm map:difficulty): it recommends, never places.' },
);

/** The balance model of PROGRESSION 4.7 and BODY_CLOCKS 5-7, as numbers the balance prover (pnpm balance) reads. */
const BalanceParams = Type.Object(
  {
    t1_ms: {
      ...Bounded,
      description: 'A school\'s first step, in active milliseconds; step i takes t1 * ratio^(i-1) (PROGRESSION 3.2). The bounds are the owner\'s range, 25 to 30 seconds.',
    },
    school_steps: { ...Bounded, description: 'Steps from level 1 to mastery (PROGRESSION 3.2: twenty, so mastery is level 21).' },
    band_size: { ...Bounded, description: 'Levels in one band (PROGRESSION 3.3).' },
    catalogue_hours_min: { ...Bounded, description: 'The fewest active hours that master every school of the catalogue (PROGRESSION 3.2: 800).' },
    mentor_bonus_pct: { ...Bounded, description: 'The one experience source beside the work itself: the mentor\'s bonus, in percent (PROGRESSION 3.7, red line B).' },
    group_share_max_permille: { ...Bounded, description: 'The most a newcomer takes from the experience the other members already earned, in permille of the newcomer\'s own: a split, never new experience (PROGRESSION 3.7, Q7).' },
    loop_profit_max_mg: { ...Bounded, description: 'The most gold any buy, craft and sell cycle at a vendor may make, in milligold (red line A: 0).' },
    ceilings: Type.Object(
      {
        work: Band5(0, 100, 'Time off a school\'s work, all sources, in percent.'),
        move: Band5(0, 100, 'Time off a step, a crossing or an oar stroke, in percent.'),
        carry: Band5(0, 100, 'The weight limit above might\'s and the bag\'s, in percent.'),
        health: Band5(0, 200, 'The health cap above the attributes\' cap, in percent.'),
        sustain: Band5(0, 100, 'Health back a game hour while a place drains, regen and food together, in points of the base cap of 100 (the drain\'s unit).'),
        find: Band5(0, 100, 'Rare-find points.'),
        sense: Band5(0, 20, 'Tiles of sight in the dark or of a trail.'),
        place: Band5(0, 4, 'Answer steps on one condition: garment, master step and dish together.'),
      },
      { additionalProperties: false, description: 'Each category\'s ceiling by the wearer\'s band (PROGRESSION 4.7): every source adds and the sum stops here. Never falls with the band.' },
    ),
    raise_step: PerCategory(100, 'What one ceiling raiser adds to its category\'s top-band ceiling (PROGRESSION 4.7).'),
    raisers_max: PerCategory(10, 'How many raisers of each category exist (PROGRESSION 4.7: ten in all today).'),
    wall_margin_bp: { ...Bounded, description: 'A wall\'s witness ends with at least this share of the health cap and of the timer to spare, in basis points.' },
    wall_cheese_gap: { ...Bounded, description: 'Nothing from this many bands below a wall\'s band passes it (PROGRESSION 4.7: 2).' },
    top_builds_n: { ...Bounded, description: 'How many strongest builds a band the prover lists (a warning, never a failure).' },
    top_over_median_max_permille: { ...Bounded, description: 'The strongest build of a band warns when its score stands more than this above the band\'s median, in permille.' },
    proof_enum_max: { ...Bounded, description: 'Combinations walked in full; above it the proof walks each slot\'s Pareto front.' },
    rarity_effects_max: Type.Array(Type.Integer({ minimum: 0, maximum: 4 }), {
      minItems: 4,
      maxItems: 4,
      description: 'The most effects a thing carries by rarity, common, uncommon, rare, legendary (PROGRESSION 5.7); a trait and a dish effect count.',
    }),
    rarity_band_permille: Type.Array(Type.Array(Type.Integer({ minimum: 0, maximum: 1000 }), { minItems: 2, maxItems: 2 }), {
      minItems: 4,
      maxItems: 4,
      description: 'Each rarity\'s share of the tier\'s full strength, low and high, in permille (PROGRESSION 5.7); common is the smallest step, read as 0 here.',
    }),
    trait_strength_by_tier: Type.Array(Type.Integer({ minimum: 0, maximum: 4 }), {
      minItems: 1,
      maxItems: 10,
      description: 'A garment trait\'s strength by the tier it counts as, from tier 1 (BODY_CLOCKS 6.2).',
    }),
    master_step: { ...Bounded, description: 'What a master piece adds to its trait (BODY_CLOCKS 6.2).' },
    dish_place_step: { ...Bounded, description: 'What a dish of the same condition adds; only one dish counts (BODY_CLOCKS 6.2).' },
    dish_slots: { ...Bounded, description: 'How many dishes act at once (BODY_CLOCKS 7).' },
    grade_walk_permille: Type.Array(Type.Integer({ minimum: 1000, maximum: 5000 }), {
      minItems: 5,
      maxItems: 5,
      description: 'The slow of a remaining grade 0 to 4, in permille of a step\'s time (BODY_CLOCKS 5.2).',
    }),
    grade_drain_pct: Type.Array(Type.Integer({ minimum: 0, maximum: 100 }), {
      minItems: 5,
      maxItems: 5,
      description: 'The drain of a remaining grade 0 to 4, in points of the base cap of 100 a game hour, the same for every cap (BODY_CLOCKS 5.2).',
    }),
  },
  { additionalProperties: false, description: 'The balance model (PROGRESSION 4.7): two red lines, rising ceilings, walls proven both ways. Read by tools only, until the kernel reads it.' },
);

export const ParamsBody = Type.Object(
  {
    k_permille: Bounded,
    light: Type.Optional(LightParams),
    k_craft_permille: {
      ...Bounded,
      description:
        'What the trader pays for a made good, an item whose value comes from a recipe, per mille of r * V; k_permille holds for the rest. At least k_permille and always below 1000, so the trader never pays what the shop charges (DECISIONS.md, 2026-10-09: the crafting economy).',
    },
    r_mg_per_value_ms: Bounded,
    t_min_ms: Bounded,
    max_action_ms: Bounded,
    effort_permille: Type.Object(
      { easy: Bounded, medium: Bounded, craft: Bounded, hard: Bounded },
      { additionalProperties: false },
    ),
    power_cap_permille: Type.Array(Type.Integer({ minimum: 1000, maximum: 10_000 }), {
      minItems: 1,
      maxItems: 40,
      description: 'P(level): the clamp on any rate multiplier, by character level (1-based).',
    }),
    rarity_budget_permille: Bounded,
    open_tiers: {
      ...Bounded,
      description: 'The highest item tier the world has opened. A stage or a new town opens the next one.',
    },
    tier_min_level: Type.Array(Type.Integer({ minimum: 1, maximum: 20 }), {
      minItems: 1,
      maxItems: 20,
      description:
        'The lowest level of each tier, from tier 1. A recipe of tier t needs a level from entry t up to one below entry t + 1 (up to 20 for the last), and a node that gives tier 3 or above needs at least entry t, or a slow respawn. Starts at 1 and rises with every tier; one entry for every open tier at least.',
    }),
    template_max_recipes: {
      ...Bounded,
      description: 'The most recipes one recipe template may make.',
    },
    craft_chance_bp: Type.Array(Type.Integer({ minimum: 1000, maximum: 10_000 }), {
      minItems: 1,
      maxItems: 20,
      description:
        'The chance a craft succeeds at exactly its level, in basis points, by the recipe\'s tier from tier 1; the last entry holds for the tiers above it. Never rises with the tier; 10000 is a sure craft.',
    }),
    craft_level_step_bp: {
      ...Bounded,
      description: 'What each level of the recipe\'s profession above the recipe\'s level adds to the craft chance, in basis points.',
    },
    craft_luck_max_permille: {
      ...Bounded,
      description:
        'The largest part of the gap to a sure craft that luck and luck items close, in permille: skill decides, luck tilts (G40).',
    },
    craft_miss_keep_pct: {
      ...Bounded,
      description: 'Part of each input a missed craft keeps when the recipe names no share, rounded down.',
    },
    wear_effect_max_pct: Type.Array(Type.Integer({ minimum: 0, maximum: 100 }), {
      minItems: 1,
      maxItems: 20,
      description:
        'The largest value of one effect on a worn item, by the item\'s tier from tier 1; the last entry holds for the tiers above it. Never falls with the tier.',
    }),
    wear_req_level: Type.Array(Type.Integer({ minimum: 1, maximum: 100 }), {
      minItems: 1,
      maxItems: 20,
      description:
        'The level a worn piece of each tier asks in its `req`, from tier 1; the last entry holds for the tiers above it. Never falls with the tier (PROGRESSION 5.6; CLOTHING 7.4).',
    }),
    attr_bonus_max: Type.Array(Type.Integer({ minimum: 0, maximum: 100 }), {
      minItems: 1,
      maxItems: 20,
      description: 'The largest attribute bonus a worn piece of each tier gives, from tier 1. Never falls with the tier (PROGRESSION 5.6).',
    }),
    attr_bonus_step: {
      ...Bounded,
      description: 'Past the attr_bonus_max table, what each further tier adds to the largest attribute bonus (PROGRESSION 5.6: then +2 a tier).',
    },
    rarity_bonus_ms: Type.Object(
      { common: Type.Integer(), uncommon: Type.Integer(), rare: Type.Integer(), legendary: Type.Integer() },
      { additionalProperties: false },
    ),
    drift_budget_permille: Bounded,
    find_chance_max_bp: Type.Optional({
      ...Bounded,
      description: 'The highest chance a node\'s rare find may have, in basis points, luck and skills counted (docs/design/COLLECTING.md 2). Defaults to 1000.',
    }),
    first_find_acts: Type.Optional({
      ...Bounded,
      description: 'A character\'s first rare find comes by this many units taken from nodes that hold one, whatever the rolls say. Once a character. Defaults to 150.',
    }),
    tool_speed_permille: Type.Optional(
      Type.Array(Type.Integer({ minimum: 0, maximum: 2000 }), {
        minItems: 1,
        maxItems: 20,
        description:
          'What a tool the work asks for adds to its speed, in permille, by the tool\'s tier from tier 1; the last entry holds for the tiers above it. Never falls with the tier. Defaults to 0, 300, 500 (docs/design/COLLECTING.md 3).',
      }),
    ),
    helper_speed_permille: Type.Optional(
      Type.Array(Type.Integer({ minimum: 0, maximum: 2000 }), {
        minItems: 1,
        maxItems: 20,
        description:
          'The same for a pick or a hammer on a mined node, which bare hands also break. Never falls with the tier. Defaults to 150, 300, 500.',
      }),
    ),
    hp_cap: {
      ...Bounded,
      description: 'The health bar\'s base top in whole points; each point of stamina adds per_point.stamina. Nothing drains it by the clock (G28).',
    },
    day_length_ms: Bounded,
    walk_step_ms: {
      ...Bounded,
      description: 'Milliseconds the player takes to walk one tile. The client walks at this pace; the kernel checks a position report against it (DECISIONS.md, 2026-10-10: health and hazards).',
    },
    move_reach_max: Type.Optional({
      ...Bounded,
      description: 'The maximum number of tiles a movement report may cover after the walk-time allowance (G56). Defaults to 32.',
    }),
    pay_gap_ms: Type.Optional({
      ...Bounded,
      description:
        'Pillar 1\'s ceiling: the longest a walk may go without a pay, in game milliseconds. The pay-gap check (G62, docs/design/OPEN_WORLD.md 1.5) allows floor(pay_gap_ms / (2 x walk_step_ms)) + pay_sight_tiles steps from any walkable tile to the nearest pay. Defaults to 90000.',
    }),
    pay_sight_tiles: Type.Optional({
      ...Bounded,
      description: 'How many tiles away a pay is already on screen, added to the pay-gap check\'s allowance (G62). Defaults to 5.',
    }),
    hp_low_pct: {
      ...Bounded,
      description: 'Work takes half as long again while health is at or below this share of its cap, in percent. 0 slows it only when health is empty (G32).',
    },
    fire: Type.Object(
      {
        cap: { ...Bounded, description: 'Most logs of burn time a fire may hold ahead of the game tick.' },
        log_ms: { ...Bounded, description: 'Game milliseconds one wood item adds to a fire.' },
        warn_min: { ...Bounded, description: 'Game minutes before a burning fire goes out when its warning is shown.' },
        safe_tiles: { ...Bounded, description: "How far from the player's own fire, in tiles, the ground is safe while it burns: 1 is its tile and the ring around it (G30)." },
        burn_pct_per_d: { ...Bounded, description: "How much faster a log of the player's own fire burns for each step of the area's danger d, in percent (G30, G48)." },
        touch_full_ms: Type.Optional({
          ...Bounded,
          properties: { ...Bounded.properties, value: Type.Integer({ minimum: 1 }) },
          description: 'Game milliseconds of continuous contact with a flame that take a full health bar (G32).',
        }),
        flicker: Type.Optional(
          Type.Object(
            {
              band_pct: { ...Bounded, description: "How far a fire's light moves around the lighting ladder's value, in percent: its strength by this much either way, its pool's radius by half of it." },
              step_min_ms: { ...Bounded, description: "The shortest wait before a fire's flicker takes a new value, in milliseconds of the wall clock." },
              step_max_ms: { ...Bounded, description: "The longest wait before a fire's flicker takes a new value, in milliseconds of the wall clock." },
              frame_jitter_pct: { ...Bounded, description: "How far each of a flame's frame times moves around its base, in percent, drawn per frame from the fire's own seed." },
              start_spread_ms: { ...Bounded, description: "The longest delay before a fire's first frame step, drawn from its own seed, so two fires never start as one." },
              ember_per_s: { ...Bounded, description: 'Embers a full fire lets drift up a second; a settled or low fire fewer.' },
              spark_gap_min_s: { ...Bounded, description: 'The shortest wait between two sparks that pop from a burning fire, in seconds.' },
              spark_gap_max_s: { ...Bounded, description: 'The longest wait between two sparks that pop from a burning fire, in seconds.' },
            },
            {
              additionalProperties: false,
              description: 'A living fire (GRUNT CR-110): how a burning fire moves, flickers and crackles. Read by the client only; the kernel decides every burn.',
            },
          ),
        ),
      },
      { additionalProperties: false, description: 'A tended fire uses the game tick, which pauses while the player is away.' },
    ),
    hazard: Type.Object(
      {
        predator: Type.Object(
          {
            reach: { ...Bounded, description: 'Tiles from its footprint within which a predator notices the player, unless the prop says otherwise.' },
            pace_ms: { ...Bounded, description: 'Game milliseconds a predator on a round takes to walk one tile.' },
            eyes: { ...Bounded, description: 'Tiles ahead watched by a predator on a round.' },
            catch_ms: { ...Bounded, description: 'From the start of a chase to the first bite.' },
            bite_ms: { ...Bounded, description: 'Between one bite and the next.' },
            bite_pct: { ...Bounded, description: 'What one bite takes, in percent of the health cap.' },
            refill_bp: {
              ...Bounded,
              description:
                'How high a hunt outrun to a safe place lifts health, in basis points of the health cap: it gives back what its bites took, up to this share. It never lowers health.',
            },
            telegraph: Type.Optional(
              Type.Object(
                {
                  howl_tiles: { ...Bounded, description: 'From this many tiles on, a predator\'s far howl is not heard; nearer it is louder, and above 0 at 12 tiles.' },
                  howl_pct: { ...Bounded, description: 'The far howl\'s level beside its cause, in percent of the effect\'s whole level.' },
                  howl_gap_min_s: { ...Bounded, description: 'The shortest wait between two far howls, in seconds of the wall clock.' },
                  howl_gap_max_s: { ...Bounded, description: 'The longest wait between two far howls, in seconds of the wall clock.' },
                  near_tiles: { ...Bounded, description: 'Inside this many tiles of a predator the rising layer (breath, a twig, a padding) is heard; 0 beyond.' },
                  near_pct: { ...Bounded, description: 'The rising layer\'s level beside the predator, in percent of the bed\'s whole level.' },
                  near_curve: { ...Bounded, description: 'How steeply the rising layer grows as the player comes closer: its level is the share of `near_tiles` closed, to this power.' },
                  dash_ms: { ...Bounded, description: 'The fastest a drawn predator runs to stand beside the player by the next bite, in game milliseconds a tile.' },
                  lunge_ms: { ...Bounded, description: 'How long a drawn bite\'s lunge lasts, in milliseconds.' },
                  lunge_px: { ...Bounded, description: 'How far the predator lunges at the player, in game pixels.' },
                  flinch_ms: { ...Bounded, description: 'How long the player\'s flinch at a bite lasts, in milliseconds.' },
                  flinch_px: { ...Bounded, description: 'How far the player flinches back, in game pixels.' },
                  hit_ms: { ...Bounded, description: 'How long the health meter shows a bite, in milliseconds.' },
                },
                {
                  additionalProperties: false,
                  description:
                    'The threat telegraph (NEXT.md 12 c): how a predator is heard far off and near, and how its bite is drawn. Read by the client only; the kernel decides every sight, bite and safe place.',
                },
              ),
            ),
          },
          { additionalProperties: false },
        ),
        pit: Type.Object({ harm_pct: { ...Bounded, description: 'What stepping into a pit takes, in percent of the health cap.' } }, { additionalProperties: false }),
        trap: Type.Object({ harm_pct: { ...Bounded, description: 'What stepping on a trap takes, in percent of the health cap.' } }, { additionalProperties: false }),
        deep_water: Type.Object({ harm_pct: { ...Bounded, description: 'What stepping into deep water takes, in percent of the health cap.' } }, { additionalProperties: false }),
      },
      { additionalProperties: false, description: 'How hard each kind of hazard hits (G30, G34). A hazard is a rule, not a roll.' },
    ),
    bag_grid: Type.Object(
      {
        columns: { ...Bounded, description: 'Small columns of the grid with nothing on the back: hands and belt (DECISIONS.md, 2026-10-23, 2026-12-09, 2026-12-19).' },
        rows: { ...Bounded, description: 'Rows of that grid. A bag on the back gives its own `wear.grid` instead.' },
      },
      { additionalProperties: false },
    ),
    place_stack: {
      ...Bounded,
      description: 'Things of one kind that share one footprint (a thing that fits in 2 x 2 small cells stacks): a stack holds up to this many (DECISIONS.md, 2026-10-23, 2026-12-19). Weight still counts every unit.',
    },
    load: Type.Object(
      {
        base: { ...Bounded, description: 'The weight limit before might: the limit is this plus `per_point.might` for each point, plus a frame bag\'s `load_bonus`.' },
        light_permille: { ...Bounded, description: 'Up to this share of the limit the pace is light; up to the whole limit it is steady; above it, heavy.' },
        max_permille: { ...Bounded, description: 'Beyond this share of the limit nothing more is picked up.' },
        light_step_ms: { ...Bounded, description: 'Milliseconds a tile at the light pace. The steady pace is `walk_step_ms`.' },
        slow_walk_step_ms: { ...Bounded, description: 'Milliseconds a tile at a slow walk under light load. Other loads keep the same ratio to their normal pace.' },
        heavy_step_ms: { ...Bounded, description: 'Milliseconds a tile at the heavy pace.' },
        heavy_breath_permille: { ...Bounded, description: 'How fast breath (stamina) refills in a fight while heavy, against 1000.' },
      },
      {
        additionalProperties: false,
        description:
          'Weight and pace (DECISIONS.md, 2026-10-23): every item weighs, and the load against a limit from might sets one of three walking paces.',
      },
    ),
    gait: Type.Object(
      {
        run_div: { ...Bounded, description: 'A run takes the pace the load allows divided by this: 2 is half the time a tile. Every pace divides evenly.' },
        sneak_mul: { ...Bounded, description: 'A sneak takes the pace the load allows times this: 2 is twice the time a tile.' },
        noise_still: { ...Bounded, description: 'Tiles within which a creature that listens turns its head at a player standing still.' },
        noise_sneak: { ...Bounded, description: 'The same, at a sneak.' },
        noise_slow_walk: { ...Bounded, description: 'The same, at a slow walk.' },
        noise_walk: { ...Bounded, description: 'The same, at the normal pace.' },
        noise_run: { ...Bounded, description: 'The same, at a run.' },
      },
      {
        additionalProperties: false,
        description:
          'Walk is the normal pace the load allows, run is faster, and slow_walk and sneak are slower. The hunting rules share the gait noise table, from still to run.',
      },
    ),
    jump: Type.Object(
      {
        up_levels: { ...Bounded, description: 'The most levels one jump climbs: 1 is a low rock or ledge. A face higher than this is climbed by a crossing (G68). A jump down has no limit.' },
        breath_cost: { ...Bounded, description: 'Breath points one jump costs, the same points as a fight\'s breath (`combat.breath_base`, `breath_per_stamina`; a dodge costs `dodge_breath`). Outside a fight nothing else spends them.' },
        breath_refill_per_s: { ...Bounded, description: 'Breath points won back each second outside a fight, up to the same cap a fight uses.' },
        air_ms: { ...Bounded, description: 'Game milliseconds a jump keeps the player busy: the hop in the air and the landing. A walk report goes through; another work action or jump waits.' },
        fall_two_bp: { ...Bounded, description: 'Basis points of the health cap a fall of two levels takes. One level takes nothing.' },
        fall_three_bp: { ...Bounded, description: 'Basis points of the health cap a fall of three levels takes.' },
        death_levels: { ...Bounded, description: 'A fall of this many levels or more is death (G33): the body lies where it landed.' },
      },
      {
        additionalProperties: false,
        description: 'The jump and the fall (DECISIONS.md, 2026-11-22): up one level, down any height, across a one-tile gap of water; a little breath each; the fall hurts by its height, up to death. All integers; the first night is measured with jumps (G71).',
      },
    ),
    liftables: Type.Record(
      Id,
      Type.Object(
        {
          name: Name,
          class: Type.Union([Type.Literal('hand'), Type.Literal('arms'), Type.Literal('push'), Type.Literal('fixed')]),
          weight: LiftableNumber(90, "Weight in the bag's unit. A hand entry uses its id as an item id and matches that item's weight."),
          throw_range: LiftableNumber(6, 'Tiles flown at full power. Zero for push and fixed entries.'),
          roll: LiftableNumber(4, 'Tiles rolled after landing at full power. Zero for push and fixed entries.'),
          sprite: SpriteRef,
        },
        { additionalProperties: false },
      ),
      { additionalProperties: false, description: 'Loose object kinds by stable id. Hand goes in the bag, arms occupies both hands, push moves along the ground and fixed stays in place.' },
    ),
    torch: Type.Optional(
      Type.Object(
        {
          burn_ms: {
            ...Bounded,
            properties: { ...Bounded.properties, value: Type.Integer({ minimum: 1 }) },
            description: 'Game milliseconds a thrown torch burns where it fell; then nothing is left of it.',
          },
          flies_as: { ...Id, description: 'The hand liftable whose range, roll and flight a thrown torch takes, so the two land on the same tile.' },
        },
        {
          additionalProperties: false,
          description: 'The torch (DECISIONS.md, 2026-11-12): an item whose tool kind is `torch` lights at any burning fire, is held in one hand and burns where it is thrown.',
        },
      ),
    ),
    stones: Type.Object(
      {
        area_tiles: { ...Bounded, description: 'Side, in tiles, of the square an area is: the map is cut in a grid of these and each square holds at most `area_cap` loose stones.' },
        area_cap: { ...Bounded, description: 'The most loose stones one area holds at once (those still lying at their spots, those set down and those thrown), so a world shared by many is not flooded. A throw or a set-down that would pass it is refused.' },
        return_ms: { ...Bounded, description: 'Game milliseconds a thrown stone lies where it landed before it goes back to its own spot.' },
        pile_max: { ...Bounded, description: 'The most stones set down on one tile. A pile is counted by number and never climbed.' },
        lift_ms: { ...Bounded, description: 'Game milliseconds lifting a stone keeps the player busy.' },
        throw_ms: { ...Bounded, description: 'Game milliseconds a throw keeps the player busy: the wind-up, the flight and the landing.' },
        throw_min_power: { ...Bounded, description: 'The power a tap gives, in thousandths of the full throw: the least a throw flies. Always under full (1000), so a held press charges farther (DECISIONS.md, 2026-11-22, the charged throw).' },
        throw_charge_ms: { ...Bounded, description: 'Game milliseconds a held press takes to charge from `throw_min_power` to full power.' },
        throw_hold_ms: { ...Bounded, description: 'Game milliseconds a charge may be held past full before the throw leaves on its own at full power, so a charge cannot be held for ever.' },
      },
      {
        additionalProperties: false,
        description: 'Loose stones (DECISIONS.md, 2026-11-22): lifted at the map\'s stone spots, carried (a large one over the head, at the pace its weight sets), thrown to a landing that runs on, set down and piled. All integers; the charged throw rides the throw action\'s power.',
      },
    ),
    hunt: Type.Object(
      {
        throw_item: { ...Id, description: 'Hand liftable thrown at small game; the charged throw (#870) takes it.' },
        hit_tiles: { ...Bounded, description: 'How many tiles from the animal the thrown stone may touch or come to rest and still take it (#923): 0 is the tile it stands on, 1 the ring around. Wider is easier; a node of the proposed Hunting school widens it (PROGRESSION 4).' },
        dress_step_ms: { ...Bounded, description: 'Game milliseconds one dressing step takes: a small animal takes 6 steps, a medium one 12, a large one 24 (HUNTING section 6), six steps to a part and one action a part, so six steps stay inside max_action_ms (the check).' },
        meat_spoil_d: { ...Bounded, description: 'Game days a carcass keeps its meat (its goods of kind "food"): dressed later, the meat is gone and the rest remains.' },
        hide_spoil_d: { ...Bounded, description: 'Game days a carcass keeps anything: dressed later, nothing is left of it.' },
        tan_cure_d: { ...Bounded, description: 'Game days a scraped hide cures on a tanning rack.' },
        grade2_bp: { ...Bounded, description: 'Basis points of animals that appear fine (grade 2).' },
        grade3_bp: { ...Bounded, description: 'Basis points of animals that appear true (grade 3). With grade2_bp at most 10000; the rest are plain.' },
      },
      {
        additionalProperties: false,
        description:
          'Dressing a taken animal (docs/design/HUNTING.md sections 5-6): the time a step takes, how long a carcass keeps, and how often an animal is finer than plain. Nothing here prices a hunt: the hunt verb takes the effort weight of its tier like every verb (R6).',
      },
    ),
    wild: Type.Object(
      {
        tick_ms: { ...Bounded, description: 'Game milliseconds of one world pulse (COMBAT section 4.9). Every fight and animal duration is stated in milliseconds and becomes ceil(duration / tick_ms) pulses.' },
        think_ms: { ...Bounded, description: 'Game milliseconds between two think steps of one animal, staggered by its id (HUNTING section 1): 800 ms.' },
        wake_tiles: { ...Bounded, description: 'An animal is stepped only while a player is within this many tiles; beyond it its group is kept as an anchor and a count (HUNTING section 1).' },
        awake_max: { ...Bounded, description: 'The most animals stepped round one player at once (BESTIARY section 1).' },
        catchup_max_steps: { ...Bounded, description: 'A gap longer than this many think steps settles each animal to its rest pose at once instead of stepping it, so one action never pays for an hour of the wild.' },
        flee_avoid_steps: { ...Bounded, description: 'Think steps a fled animal keeps away from the tile it fled (HUNTING section 2, FLEE); a flushed burrower comes back to its den after them (HUNT_FAMILIES section 3.1).' },
        refill_clear_tiles: { ...Bounded, description: 'A lost member comes back to its anchor only with no player within this many tiles (HUNTING section 8).' },
        spread_tiles: { ...Bounded, description: 'ALERT spreads to the group members within this many tiles, and a member that sees one of its group in FLEE this close flees too (HUNTING section 2; CREATURE_BEHAVIOUR section 5.1.3).' },
        print_ring: { ...Bounded, description: 'Tiles of fresh prints a fleeing animal leaves behind it on ground that holds prints, its last tiles, oldest first out (HUNT_FAMILIES section 3.1, the line home).' },
        print_fade_ms: { ...Bounded, description: 'Game milliseconds a fresh print stays readable (one game hour is day_length_ms / 24).' },
        den_stay_steps: { ...Bounded, description: 'Think steps a burrower stays in its den after a flight once no player is near the mouth, then WANDER (CREATURE_BEHAVIOUR section 1, flight burrow; HUNT_FAMILIES section 3.1, inside while watched).' },
        bolt_min_tiles: { ...Bounded, description: 'The nearest a den\'s bolt hole lies to its mouth, by the squared distance (HUNT_FAMILIES section 3.1: 64 <= d2 <= 100). Far enough that a flusher beside the mouth stands beyond a burrower\'s sight of the bolt hole (the check).' },
        bolt_max_tiles: { ...Bounded, description: 'The farthest a den\'s bolt hole lies from its mouth, by the squared distance.' },
        throw_ms: { ...Bounded, description: 'Game milliseconds a thrown stone takes to leave the hand (HUNTING section 5, T0).' },
        strike_noise: { ...Bounded, description: 'Tiles within which a strike is heard (HUNTING section 4; COMBAT section 4.9).' },
        work_noise: { ...Bounded, description: 'Tiles within which a blow of an axe on a tree or a pick on a rock is heard, the animal\'s ear added (HUNTING section 4). Over a weapon\'s strike and always under 8, the noise that starts a flight: the trunk coming down makes that one.' },
        fire_keep_day: { ...Bounded, description: 'Tiles a prey kind keeps from a burning fire on the ground by day (CREATURE_BEHAVIOUR section 2).' },
        fire_keep_night: { ...Bounded, description: 'The same by night: a lit circle nothing grazes in. At least the fire\'s safe ring and one tile more (the check).' },
        town_keep_day: { ...Bounded, description: 'Tiles a wild kind keeps from the town\'s cobbles by day (CREATURE_BEHAVIOUR section 2).' },
        town_keep_night: { ...Bounded, description: 'The same at night, when the lamps push the wall out; never under the day\'s (the check).' },
      },
      {
        additionalProperties: false,
        description:
          'The wild (docs/design/HUNTING.md sections 1-4 and 8; CREATURE_BEHAVIOUR sections 1-2 and 5.1; HUNT_FAMILIES section 3.1): the clock an animal thinks on, how far round a player animals are stepped, how long a flight, a den stay and a print last, where a den\'s bolt hole may lie, and the distances kept from a fire and the town. A kind\'s own character is its `behaviour`; these are the numbers every kind shares.',
      },
    ),
    combat: Type.Object(
      {
        enabled: { ...Bounded, description: "Whether fights exist at all: 0 in the demo (G35). With 0 nothing engages and the wild brain keeps its bluff." },
        swing_quick_ms: { ...Bounded, description: "Game milliseconds of a quick hand's whole swing, wind-up to the next strike (COMBAT 4.9, memo 4). Bare hands swing quick." },
        swing_standard_ms: { ...Bounded, description: "Game milliseconds of a standard hand's swing." },
        swing_heavy_ms: { ...Bounded, description: "Game milliseconds of a heavy hand's swing." },
        swing_floor_ms: { ...Bounded, description: "Game milliseconds of the fastest hand swing, whatever its tier or a technique." },
        bare_windup_ms: { ...Bounded, description: "Game milliseconds from a bare-handed strike's start to its landing." },
        bare_base: { ...Bounded, description: "Points a strike of the bare hand takes from a foe; a foe's tier is counted in these (T1 falls in 2)." },
        tool_strike_permille: { ...Bounded, description: "A tool-only hand's share of bare-hand strike harm, against 1000 (WEAPONS 17 question 3, owner 12.11)." },
        windup_min_ms: { ...Bounded, description: "Game milliseconds of the shortest wind-up a foe's move may have (G31: nobody falls unwarned)." },
        windup_max_ms: { ...Bounded, description: "Game milliseconds of the longest wind-up a foe's move may have: no telegraph so slow that hard is easy." },
        active_ms: { ...Bounded, description: "Game milliseconds a foe's move hits whoever stands in its reach, after its wind-up." },
        rehit_ms: { ...Bounded, description: "Game milliseconds before one swing may hit the same target again; one swing hits one target once." },
        bite_div: { ...Bounded, description: "A foe's default harm to a player is the health cap divided by this: six unanswered bites fell a player." },
        behind_permille: { ...Bounded, description: "A strike from the side the target does not face does this share of its harm, against 1000." },
        weak_permille: { ...Bounded, description: "A strike inside a foe's recovery after its weak move does this share of its harm, against 1000." },
        mercy_ms: { ...Bounded, description: "Game milliseconds after a hit on a player in which nothing harms them." },
        stun_ms: { ...Bounded, description: "Game milliseconds after a hit in which the one hit can do nothing." },
        knockback_tiles: { ...Bounded, description: "Tiles a hit pushes the one hit away from its source, never into a solid tile or across a level change." },
        dodge_tiles: { ...Bounded, description: "Tiles a dodge moves the body." },
        dodge_ms: { ...Bounded, description: "Game milliseconds a dodge takes." },
        dodge_cooldown_ms: { ...Bounded, description: "Game milliseconds after a dodge before the next." },
        breath_base: { ...Bounded, description: "The breath bar's base top, in points; stamina adds breath_per_stamina each." },
        breath_per_stamina: { ...Bounded, description: "Points of breath each point of stamina adds." },
        breath_refill: { ...Bounded, description: "Points of breath standing still refills each tick." },
        breath_hold_ms: { ...Bounded, description: "Game milliseconds after any verb but a move in which breath does not refill." },
        attack_breath: { ...Bounded, description: "Breath a strike costs." },
        guard_drain: { ...Bounded, description: "Breath a held guard costs each tick." },
        guard_hit_breath: { ...Bounded, description: "Breath a blow into the guard costs the guard." },
        dodge_breath: { ...Bounded, description: "Breath a dodge costs." },
        breath_stagger_ms: { ...Bounded, description: "Game milliseconds a figure out of breath can neither strike nor guard." },
        guard_stagger_ms: { ...Bounded, description: "Game milliseconds the striker is staggered after a strike into a guard." },
        engage_tiles: { ...Bounded, description: "A foe heeds a player within this many tiles." },
        leash_tiles: { ...Bounded, description: "A foe never goes farther than this from its spot; past it a chase ends and the foe goes home." },
        give_up_ms: { ...Bounded, description: "Game milliseconds out of sense before a chase ends." },
        claim_lock_ms: { ...Bounded, description: "Game milliseconds the first player whose strike lands holds a foe; each hit the holder deals or takes renews it." },
        pay_per_s_mg: { ...Bounded, description: "Milli-gold a second of a foe's pattern may be worth in drops at the trader's price (HUNTING 9)." },
      },
      {
        additionalProperties: false,
        description:
          'The fight (docs/design/COMBAT.md section 4.9): durations are game milliseconds and the kernel turns each into ceil(ms / wild.tick_ms) pulses. Nothing reads it while enabled is 0 (G35). Damage is exact: no chance decides a hit inside a fight (G79).',
      },
    ),
    starting_gold_mg: Bounded,
    attribute_names: Type.Object(
      { might: Type.String(), senses: Type.String(), agility: Type.String(), luck: Type.String(), stamina: Type.String(), spirit: Type.String() },
      { additionalProperties: false, description: 'The one name each attribute goes by on screen, everywhere: the start cards, the level window, the tree and the toasts.' },
    ),
    per_point: Type.Object(
      { might: Bounded, senses: Bounded, agility_pct: Bounded, luck_permille: Bounded, stamina: Bounded, spirit: Bounded },
      {
        additionalProperties: false,
        description:
          'What one point in an attribute adds: weight limit (might), tiles of dig-hint distance (senses), a fifth of a fight blow\'s percent off every work interval, inside the power cap (agility), permille on rare and legendary finds inside the power cap (luck), and fullness (stamina). Spirit is defined and read by no rule yet: its first readers come with the night layer and the tree.',
      },
    ),
    growth: Type.Optional(
      Type.Object(
        {
          cost: Type.Object(
            { small: Bounded, major: Bounded, corner: Bounded, keystone: Bounded },
            {
              additionalProperties: false,
              description: 'Skill points a node costs, by its size (GROWTH section 3.6): the value is the price, and a node that names its own `cost` stays between min and max.',
            },
          ),
          nodes_max: Int(1, 400, 'At most this many nodes a player of one race sees in one school: its paths and that race\'s corner.'),
          slot_levels: Type.Array(Type.Integer({ minimum: 1, maximum: 40 }), {
            minItems: 1,
            maxItems: 8,
            description: 'The character level each active slot of the build opens at, from the first slot, never falling (GROWTH section 3.3: two at level 1, then one more at 5, 10 and 15).',
          }),
        },
        { additionalProperties: false, description: 'The skill tree: what a node costs and when the build\'s slots open. Left out: the tree is closed.' },
      ),
    ),
    difficulty: Type.Optional(DifficultyParams),
    balance: Type.Optional(BalanceParams),
  },
  { additionalProperties: false },
);

/** What a ramp is for. A creator's kit declares at most four of them (ART_SYSTEM section 3). */
export const RAMP_FOR = ['ground', 'vegetation', 'stone', 'wood', 'water', 'cloth', 'skin', 'light'] as const;
export const RampFor = Type.Union(RAMP_FOR.map((f) => Type.Literal(f)));

const RampId = Type.String({
  pattern: '^[a-z0-9][a-z0-9-]*$',
  maxLength: 32,
  description: 'Names the ramp so a sprite of this kit can cite it, for example "meadow" or "wet-stone".',
});
const RampStep = Type.String({ pattern: '^#[0-9a-f]{6}$', description: 'One step of the ramp, dark to light.' });

export const RampBody = Type.Object(
  {
    id: RampId,
    for: Type.Optional(RampFor),
    steps: Type.Array(RampStep, {
      minItems: 5,
      maxItems: 6,
      description:
        'Five or six steps from dark to light, the hue moving between them: a ramp that only changes value is not a ramp and the check says so.',
    }),
  },
  { additionalProperties: false, description: 'A material or region ramp, declared by the kit that draws with it.' },
);

/** The views of a character clip: the right side is the left one flipped, as the walk's is (the front faces the viewer, the back faces away). */
export const CLIP_VIEWS = ['left', 'front', 'back'] as const;
/** The verbs a character clip plays: the fight's outcome kinds (kernel/src/events.ts, #726) and the work actions. Display only. */
export const CLIP_VERBS = ['strike', 'guard', 'dodge', 'hit', 'fell', 'quarry', 'fish', 'pickup', 'dig', 'carry', 'throw', 'push', 'lift', 'jump', 'land', 'land_hard', 'die', 'run', 'sneak', 'idle', 'hit_heavy', 'hit_behind', 'down', 'jog', 'slow_walk'] as const;

/**
 * A named character clip (#742): one sheet that plays one verb for one race in one view. The sheet's `frames` is the clip's
 * frame count; `frame_ms` is its own speed, so changing one clip's time moves that clip only. The figure code finds it by
 * verb + race + view; with none it keeps today's walk sheet or code-drawn motion. A clip is display only: the kernel
 * decides when a strike lands and how long an action takes.
 */
export const ClipBody = Type.Object(
  {
    race: Type.String({ pattern: ID_PATTERN, maxLength: 80, description: 'The race id the clip is drawn for, for example "core/human".' }),
    look_sprite: Type.Optional(Type.String({ pattern: SPRITE_PATTERN, maxLength: 120, description: 'The down walk sheet of the look this clip is drawn for. Left out, the clip belongs to the legacy race body.' })),
    view: Type.Union(CLIP_VIEWS.map((v) => Type.Literal(v)), { description: 'left, front or back; the right side is the left one flipped.' }),
    verb: Type.Union(CLIP_VERBS.map((v) => Type.Literal(v)), { description: 'What the clip plays: strike, guard, dodge, hit, fell, quarry, fish, pickup, dig, carry (a stone over the head, walking), throw (overhand), push (two hands), lift (a large stone from the ground to over the head), jump (the hop: take-off and the air), land (a soft landing), land_hard (a landing that hurt), die (the fall that ends in the town), run, sneak, idle (standing still), hit_heavy (a heavy blow that pushes the figure back), hit_behind (struck from behind) or down (knocked down and getting up).' }),
    take: Type.Optional(
      Int(
        2,
        9,
        'Which take of the same clip this sheet is. A clip with no `take` is the first take; later takes of the same verb, race, view and look carry 2, 3 and so on. Action playback can pick a take at random. The painted rest loop uses the first take.',
      ),
    ),
    frame_ms: Int(1, 5000, 'How long each frame shows, in whole milliseconds: the clip\'s own speed.'),
    lead: Type.Optional(Int(1, 63, 'How many first frames play once on entering painted rest before the idle loops. Less than the sheet\'s frames. Left out, the whole sheet loops.')),
    travel_mpx: Type.Optional(Int(1, 384000, 'Travel per pose of a distance-driven gait loop, in thousandths of an unscaled sheet pixel.')),
    hold_ms: Type.Optional(
      Int(
        12,
        32,
        'The shortest a pose of a front walk (jog or slow_walk) or a side slow_walk of many close drawings stays on screen, in milliseconds. Left out, 33: two frames of a 60 Hz screen. 12 shows a drawing in every frame of a 60 Hz screen and leaves room for a frame that comes early. Shorter only for a sheet whose drawings change little from one to the next: `pnpm check` reads it and the joints file beside it (the sheet\'s name with .joints.json).',
      ),
    ),
    anchor: Type.Tuple([Int(0, 384), Int(0, 384)], { description: 'The point of the ground under the feet, in pixels of the frame: the sprite is drawn with it on the body\'s feet.' }),
    fit_permille: Type.Optional(
      Int(
        100,
        4000,
        'The factor the clip shows at on top of its density\'s base scale (1 / density), in thousandths (the bundle holds whole numbers only): a take drawn larger than the race\'s walk shows smaller, so its figure stands as tall as the walk\'s. Left out, 1000. The feet stay on the anchor whatever the fit.',
      ),
    ),
    hand: Type.Optional(
      Type.Array(Type.Tuple([Int(0, 384), Int(0, 384)]), {
        minItems: 1,
        maxItems: 64,
        description:
          'Where the drawn hand is in each frame, one point a frame from the first, in pixels of the frame (the same grid as `anchor`): the hand that throws, or the middle between the two hands that push or hold a stone. What a thing the figure holds is laid at the point of the frame that shows, and glides in a straight line to the next frame\'s point, so it follows the hand from the first frame to the one that lets it go. Points run from the first frame on, as many as the clip needs the hand for (never more than its frames). Left out, the clip has no hand to hold anything by.',
      }),
    ),
    hand_hidden: Type.Optional(
      Type.Array(Int(0, 63), {
        minItems: 1,
        maxItems: 64,
        uniqueItems: true,
        description: 'The frames, counted from 0, in which the body hides the drawn hand: what the hand holds is hidden with it. Each has its hand point all the same: a light in the hand stays there.',
      }),
    ),
    hand_tool: Type.Optional(
      Type.Array(Type.Tuple([Int(-180, 180), Type.Union([Type.Literal('front'), Type.Literal('behind')])]), {
        minItems: 1,
        maxItems: 64,
        description: 'Completes the hand track for a work tool: one [clockwise angle in degrees from right, layer] per frame, paired with its hand point. Front or behind applies for the whole frame. Left out, no tool is drawn.',
      }),
    ),
  },
  { additionalProperties: false },
);

/** The verbs a creature clip plays: a creature is seen walking, running, standing, grazing, drinking, on alert or biting. Display only; a flee and the like join the list when their sheets are drawn. */
export const CREATURE_CLIP_VERBS = ['walk', 'idle', 'graze', 'drink', 'alert', 'run', 'bite'] as const;

/**
 * A creature's drawn clip (#847): one sheet that plays one verb of one creature in one view. A character clip is keyed by race
 * (`ClipBody`); a creature is not a race, so its clips are keyed by the id of a kind in `map.creatures.kinds` and carry their
 * own block. The sheet's `frames` is the clip's frame count and `frame_ms` its own speed. The world finds it by creature +
 * verb + view (the right side is the left one flipped); with none it keeps the creature's still sprite (`still_of`). A clip is
 * display only: the kernel decides where a creature is, when it moves and what it does.
 */
export const CreatureClipBody = Type.Object(
  {
    creature: Type.String({ pattern: ID_PATTERN, maxLength: 80, description: 'The id of the creature kind the clip is drawn for, a key of `map.creatures.kinds`, for example "core/wolf".' }),
    view: Type.Union(CLIP_VIEWS.map((v) => Type.Literal(v)), { description: 'left, front or back; the right side is the left one flipped.' }),
    verb: Type.Union(CREATURE_CLIP_VERBS.map((v) => Type.Literal(v)), { description: 'What the clip plays: walk (a loop while the creature moves), idle (a loop while it stands), graze (a loop while its head is down to eat), drink (a loop while it drinks), alert (a loop while it stands on guard) run (a loop while it flees or covers more ground than a walk does; left out, the walk plays faster) or bite (one play, from the bite the kernel tells: the creature leaps and bites, then stands where it landed, see `root_dx`).' }),
    frame_ms: Int(1, 5000, 'How long each frame shows, in whole milliseconds: the clip\'s own speed.'),
    lead: Type.Optional(
      Int(1, 63, 'How many first frames play once, as the creature enters the verb (the head coming down to graze), before the loop: the loop then wraps back to the frame after them, not to the first. Less than the sheet\'s `frames`. Left out, the whole sheet loops.'),
    ),
    anchor: Type.Tuple([Int(0, 384), Int(0, 384)], { description: 'The point of the ground under the feet, in pixels of the frame: the sprite is drawn with it on the creature\'s feet.' }),
    fit_permille: Type.Optional(
      Int(100, 4000, 'The factor the clip shows at on top of its density\'s base scale (1 / density), in thousandths. Left out, 1000. One value per sheet: all the sheets of a view share it, and the views of a creature are matched by it so it does not change size as it turns (a view drawn longer or wider than another takes a lower value). The feet stay on the anchor whatever the fit.'),
    ),
    root_dx: Type.Optional(
      Int(-128, 128, 'Root motion of a one-shot clip (bite), in pixels of the frame along its x: how far the creature has moved from its first frame to its last, negative toward the left of the sheet. When the clip ends the world moves the creature by it (mirrored for the flipped right view) and draws the stand there, so the creature does not slide back to where the leap began; the shift eases out once it walks. Left out, 0.'),
    ),
    phase_ms: Type.Optional(
      Type.Object(
        {
          tell: Type.Tuple([Int(100, 2000), Int(100, 2000)], { description: 'The wind-up the player can read, from the clip\'s start to the paws leaving the ground, in whole milliseconds: the shortest and the longest. Each bite takes its own length between them, so no two read alike.' }),
          strike: Int(20, 1000, 'From the paws leaving the ground to the jaws shutting, in whole milliseconds.'),
          recover: Int(20, 2000, 'From the jaws shutting to the end of the clip, in whole milliseconds (the hold at the contact is not counted).'),
        },
        { additionalProperties: false, description: 'The time of each phase of a bite clip. With it the clip is timed by phase and `frame_ms` is not read for the bite. Display only.' },
      ),
    ),
    head: Type.Optional(
      Type.Tuple([Int(0, 384), Int(0, 384)], {
        description: 'Where the face is, in pixels of the frame (the same grid as `anchor`): what the world lays on the head (the glint of the eyes, the mark that it has seen the player). Left out, the world uses the middle of the frame.',
      }),
    ),
  },
  { additionalProperties: false },
);

export const KitBody = Type.Object(
  {
    palette: Type.Optional(
      Type.Array(Type.String({ pattern: '^#[0-9a-f]{6}$' }), {
        minItems: 2,
        maxItems: 32,
        description: 'Only the core kit sets the palette. Every sprite of every kit must use these colors.',
      }),
    ),
    ramps: Type.Optional(
      Type.Array(RampBody, {
        maxItems: 96,
        description:
          'The ramps this kit draws with (ART_SYSTEM section 3). A sprite that names none uses the core palette only, so every kit written before this field stays valid.',
      }),
    ),
    sprites: Type.Record(
      Type.String({ pattern: '^[a-z0-9_-]+/[a-z0-9_/-]+$' }),
      Type.Object(
        {
          file: Type.String({ pattern: '^[a-z0-9_/-]+\\.png$', description: 'PNG next to this file.' }),
          w: Int(
            8,
            384,
            'Frame width in pixels. At density 1 (16 art pixels per tile) tiles/ and items/ are 16, chars/ are 16, a work pose 32 and props up to 64. At density 4 (64 art pixels per tile) tiles/ and items/ are 64, chars/ are 64, a work pose 128 and props up to 384.',
          ),
          h: Int(
            8,
            384,
            'Frame height in pixels. At density 1 tiles/ and items/ are 16, chars/ are 24, a work pose 32 and props up to 64. At density 4 tiles/ and items/ are 64, chars/ are 96, a work pose 128 and props up to 384.',
          ),
          frames: Type.Optional(Int(1, 64, 'Animation frames laid side by side, or in rows when `cols` wraps them. Default 1.')),
          cols: Type.Optional(Int(1, 32, 'Frames per row when the sheet is wrapped into rows (read left to right, then top to bottom): a long clip of 45 frames is too wide for one row (a picture wider than 4096 px is refused). Left out, one row of `frames`.')),
          ramps: Type.Optional(
            Type.Array(Type.String({ pattern: '^[a-z0-9][a-z0-9-]*$', maxLength: 32 }), {
              minItems: 1,
              maxItems: 8,
              description:
                'The ramps of this kit the sprite draws in, in order. The outline is the one-pixel ink line #1b1a2e on every sprite, whatever the ramps. A sprite that names none uses the core palette only.',
            }),
          ),
          density: Type.Optional(
            Type.Union([Type.Literal(1), Type.Literal(4)], {
              description:
                'Art pixels per tile side: 1 means 16 per tile (the 16x16 grid, the default), 4 means 64 per tile (the 64x64 grid, the standard for new art). The size rules of w and h follow it.',
            }),
          ),
          grip: Type.Optional(Type.Object({
            point: Type.Tuple([Int(0, 384), Int(0, 384)], { description: 'Where the hand grips this picture, in frame pixels from the top left.' }),
            rest_deg: Int(-180, 180, 'The direction the picture points as drawn, clockwise degrees from right.'),
          }, { additionalProperties: false })),
          stride: Type.Optional(
            Type.Object(
              {
                travel_mpx: Int(1000, 128000, 'Thousandths of an art pixel (64 per tile) the body walks for one pose of the cycle: the pose shown is the nearest to art pixels walked / (travel_mpx / 1000), so a planted foot is where the ground is.'),
                anchor: Type.Tuple([Int(0, 384), Int(0, 384)], { description: 'The point of the ground under the feet, in pixels of the frame: the sprite is drawn with it on the body\'s feet.' }),
                bob: Type.Optional(
                  Type.Boolean({
                    description:
                      'false when the sheet carries its own head travel and the feel layer\'s code bob is dropped for it (DECISIONS 2026-10-29: the bob is dropped for a clip that carries its own); left out, the bob plays on top of the poses.',
                  }),
                ),
              },
              {
                additionalProperties: false,
                description:
                  'A walk cycle that follows the distance walked (tools/anim). Its frames are the poses of the cycle in order and, last, the standing pose; `frames` is the poses plus one. Left out for a sheet whose frames are time-based.',
              },
            ),
          ),
          clip: Type.Optional(ClipBody),
          creature_clip: Type.Optional(CreatureClipBody),
          sign_pivot: Type.Optional(
            Type.Tuple([Int(0, 384), Int(0, 384)], {
              description: 'The pivot of an isolated, single-frame hanging board, in pixels from the frame’s top-left. For a painted sign, place the board as its own prop with an ID the painting does not claim. The post and arm belong to the fixed scenery. Left out for a fixed picture.',
            }),
          ),
          emitters: Type.Optional(
            Type.Array(
              Type.Object(
                {
                  row: Type.Literal('lamp', { description: 'Which light the point feeds. `lamp`: the night pool at its foot and the glow at its glass.' }),
                  at: Type.Tuple([Int(0, 384), Int(0, 384)], { description: 'The light\'s own point on the glass, in pixels of the frame from its top-left corner.' }),
                  foot: Int(0, 384, 'The row of the frame the light\'s pool falls on, from its top: the frame\'s height for a post that stands on its bottom edge.'),
                },
                { additionalProperties: false },
              ),
              { minItems: 1, maxItems: 4, description: 'The lights this picture draws, as data: every map prop of the sprite gives each of them (a fire and a hazard light by their own rules). A standing piece whose own pixels are a light (a flame, a lit glass) also has its mask beside it, `<name>_e.png` (`pnpm kit:emissive`).' },
            ),
          ),
          still_of: Type.Optional(
            Type.String({
              pattern: ID_PATTERN,
              maxLength: 80,
              description:
                'The id of the creature kind (a key of `map.creatures.kinds`) this still sprite stands for: while the creature\'s clips (`creature_clip`) are loaded the world draws them, and this picture is what shows when they are not.',
            }),
          ),
          scale: Type.Optional(
            Type.Number({
              minimum: 0.1,
              maximum: 40,
              description:
                'The sprite\'s height in characters (NATURE section 1): a person is 1.0, a house 3.5. The check warns when a kind in NATURE section 1 or STYLE 1b falls under its floor. Left out when the sprite has no true size.',
            }),
          ),
          source: Type.Optional(
            Type.Object(
              {
                spec: Type.String({ minLength: 1, description: 'The pnpm kit:gen spec file this sprite was made from, as a path from the repository root.' }),
                manifest: Type.String({ minLength: 1, description: 'The manifest.jsonl line of that run, as <path>:<line number>.' }),
              },
              { additionalProperties: false, description: 'Where a generated sprite came from (ASSET_PATH section 4, item 2). Left out for a hand-drawn one.' },
            ),
          ),
        },
        { additionalProperties: false },
      ),
      { description: 'Sprite name (group/name) to its PNG. Groups: tiles, items, chars, props, ui.' },
    ),
  },
  { additionalProperties: false },
);

const Slot = Type.Object(
  {
    id: Id,
    kind: SlotKind,
    x: Int(0, 1023),
    y: Int(0, 1023),
    w: Int(1, 64),
    h: Int(1, 64),
    tag: Type.Optional(TileTag),
    label: Type.Optional(Name),
    description: Type.Optional(
      Type.String({
        minLength: 1,
        maxLength: 160,
        description: "A building's card words: one line a player reads when they press it, what is there now (never the past). The card shows the label as its name and no maker's name beyond the creator's own.",
      }),
    ),
    danger: Type.Optional(
      Int(0, 9, "The area's danger level d (G64, CR-38): 0 in the town and upward with the walk from it. Only an `area` slot carries it; ground in no area stays at 1. The world shows it (tracks, bones, thicker mist), the screen never does."),
    ),
    safe: Type.Optional(
      Type.Boolean({
        description:
          'A safe area (G30): no hazard acts inside it at any hour, a chase ends when the player stands in it, and what the player carries in is theirs. The cobbles of the town and the camp once a part stands are safe without this.',
      }),
    ),
    reserved: Type.Optional(
      Type.String({
        minLength: 1,
        maxLength: 120,
        description:
          'A slot a decision holds for something named (a character, a stall, a camp), empty on the map but not free for a creator: the DECISIONS heading that reserves it.',
      }),
    ),
  },
  { additionalProperties: false },
);

/** A tile a slot of the map names, and how far beside its middle a character is drawn. */
const SlotTile = Type.Object(
  {
    ...Tile('').properties,
    dx: Type.Optional(
      Type.Integer({
        minimum: -16,
        maximum: 16,
        description: "For a character's tile alone: how far beside the tile's middle they are drawn, in art px (64 a tile), less than 0 to the west. For a place with something drawn close on one side. Only the picture moves: they are spoken to on their tile. Left out: the middle.",
      }),
    ),
  },
  { additionalProperties: false, description: 'A tile inside the slot, in map tiles.' },
);

/** A slot of a whole map, which may name the tiles its nodes or dig spots stand on: they depend on the map's picture, so they live beside it and not in the resource or the treasure. */
const MapSlot = Type.Object(
  {
    ...Slot.properties,
    tiles: Type.Optional(
      Type.Array(SlotTile, {
        minItems: 1,
        maxItems: 8,
        description: "The tiles the slot's nodes to gather or dig spots stand on, one for each of the resource's or treasure's `count`, in the order of their numbers: for a slot whose picture hides some of its ground. Left out, they are laid over the slot by themselves. A character's slot may name one: the tile they stand on, which may be shut ground. Left out, they stand in the slot's middle.",
      }),
    ),
    tiles_for: Type.Optional({
      ...Id,
      description:
        "An extension's resource or treasure the `tiles` belong to, for a slot an extension fills: they hold for it alone and may lie one tile outside the slot, and any other filler, or none, leaves the slot as if it named no tiles. A slot the core fills leaves it out.",
    }),
  },
  { additionalProperties: false },
);

export const CREATURE_LOOKS = ['bird', 'fish', 'rabbit', 'deer', 'canid'] as const;
export const CREATURE_PERCHES = ['ground', 'tree', 'water'] as const;
/** How much of an animal there is to dress (docs/design/HUNTING.md section 6): 6, 12 or 24 steps, in parts of six, one action a part. */
export const CREATURE_SIZES = ['small', 'medium', 'large'] as const;
/** The ways an animal is taken, the client's hunting styles. The kernel reads none of them yet (G35). */
export const HUNT_WAYS = ['stalk', 'snare', 'lure', 'fish', 'fight'] as const;
/** The five goods of the hunt (HUNTING section 6), one class each, declared once in content/core/items/goods.json as `core/<good>`. */
export const GOODS = ['meat', 'hide', 'bone', 'sinew', 'feather'] as const;

/**
 * What a creature gives when it is dressed, and how it is taken (HUNTING sections 5-9). Optional on a kind: without it
 * the kind is ambient only. Nothing here spawns an animal or lets a player strike one; that waits for the combat rules
 * (G35). The fields say what a carcass of this kind yields, how long a fair hunt and the dressing take (the time the
 * value table prices), and the spawn cap the balance check holds.
 */
const Hunt = Type.Object(
  {
    size: Type.Union(CREATURE_SIZES.map((k) => Type.Literal(k)), { description: 'Small dresses in 6 steps, medium in 12, large in 24: parts of six, one action a part, the goods with the last.' }),
    tier: Int(1, 20, 'How far up the ladder it is. Every good it drops sits at this tier or below.'),
    danger: Type.Union([Type.Literal(0), Type.Literal(1), Type.Literal(2)], {
      description: 'What it does when the player comes close (HUNTING section 8): 0 flees, 1 stands and defends, 2 hunts the player. A danger 2 kind is medium or large.',
    }),
    take_s: Int(5, 600, 'Real seconds a fair hunt of it takes, from first sight to the carcass: the active time the value table prices, before the dressing.'),
    drops: Type.Array(
      Type.Object(
        {
          item: Id,
          qty: Int(1, 20, 'Units a carcass gives. A finer animal gives the same count of the finer grade.'),
          share_pct: Int(1, 100, 'Part of the hunt its value carries. Shares of one kind sum to 100.'),
        },
        { additionalProperties: false },
      ),
      { minItems: 1, maxItems: 5, description: 'What dressing it gives: plain goods of the five goods classes, each class once.' },
    ),
    ways: Type.Optional(
      Type.Array(Type.Union(HUNT_WAYS.map((k) => Type.Literal(k))), {
        minItems: 1,
        maxItems: 3,
        uniqueItems: true,
        description: 'How it can be taken, for the client to show. Absent: the client decides.',
      }),
    ),
    spawn: Type.Object(
      {
        cap_per_1000: Int(1, 20, 'The most of this kind alive per 1000 tiles of its habitat (HUNTING section 8: at most 12 at danger 0, 8 at 1, 5 at 2). The kind\'s danger stands for its region\'s band until a spot carries a region.'),
        refill_d: Int(1, 30, 'Game days before a taken animal is replaced at its spot: the respawn the value table counts. The slow clock and the ceiling of `refill_min`.'),
        refill_min: Type.Optional(
          Int(1, 600, 'Minutes of play before a taken animal is replaced at its spot (HUNTING section 8): small game 3 to 5, medium game 6 to 8, a predator 10 to 12. Absent: `refill_d` game days. The kernel reads whole minutes, so no fraction of a day enters.'),
        ),
      },
      { additionalProperties: false },
    ),
  },
  { additionalProperties: false },
);

/** The ear on HUNTING section 3's scale: a noise of radius n is heard within n + ear tiles (dull -2, normal 0, keen +2). */
export const CREATURE_EARS = [-2, 0, 2] as const;
/** How FLEE runs and where it ends (CREATURE_BEHAVIOUR section 1): on the ground, in the air, into water, up a tree or a rock, into the anchor. */
export const CREATURE_FLIGHTS = ['ground', 'fly', 'swim', 'climb', 'burrow'] as const;
/** What an anchor stands on and where the kind goes to ground out of its hours (CREATURE_BEHAVIOUR section 1); the perch list grown. */
export const CREATURE_SLEEPS = ['ground', 'tree', 'water', 'rock', 'reeds', 'den', 'roof'] as const;
/** How a group moves and flees (CREATURE_BEHAVIOUR section 5.1.1). */
export const GROUP_CLASSES = ['solitary', 'herd', 'flock', 'pack'] as const;
/** The four group bands in order, and the members each stands for (CREATURE_BEHAVIOUR section 5.1.1): nothing above 12. */
export const GROUP_BANDS = ['solo', 'pair', 'small', 'large'] as const;
export const GROUP_BAND_SIZES = [
  [1, 1],
  [2, 2],
  [3, 4],
  [5, 12],
] as const;
/** The real year's seasons (NATURE section 3); a group's season row is read by the spawner once seasons are built. */
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
/** A kind's answer to a fire on the ground (CREATURE_BEHAVIOUR section 2). */
export const FIRE_CODES = ['keeps_away', 'holds_edge', 'drawn_to_lamp', 'ignores'] as const;
/** What a water tile is to the kind (CREATURE_BEHAVIOUR section 1). */
export const WATER_CODES = ['wall', 'crosses', 'swims', 'lives_in', 'edge'] as const;
/** A kind's answer to rain and storm (CREATURE_BEHAVIOUR section 2): cover under a tree in rain, roosts in a crown in rain, stays in while it rains, none. */
export const WEATHER_CODES = ['cover', 'roosts', 'stays_in', 'none'] as const;
/** What the town is to the kind (CREATURE_BEHAVIOUR sections 2 and 5): a wall it avoids, its own ground, or nothing. */
export const TOWN_CODES = ['avoids', 'town_kind', 'none'] as const;
/** The eighteen hunt families (HUNT_FAMILIES section 2): one body, one hunting style, one shape of drops each. */
export const HUNT_FAMILIES = [
  'burrowers',
  'deer',
  'wild-goats',
  'pigs',
  'canids',
  'cats',
  'bears',
  'game-birds',
  'perching-birds',
  'waterfowl',
  'raptors',
  'mustelids',
  'fish',
  'reptiles',
  'night-fliers',
  'horned-beasts',
  'spiders',
  'drakes',
] as const;

const literals = <T extends string>(list: readonly T[], description: string) => Type.Union(list.map((k) => Type.Literal(k)), { description });

const Bands = Type.Tuple([Int(0, 100), Int(0, 100), Int(0, 100), Int(0, 100)], {
  description: 'Weights over the bands solo (1), pair (2), small (3 to 4) and large (5 to 12) that sum to 100: how many stand at one anchor, drawn once a group period.',
});

/**
 * A kind's character (docs/design/HUNTING.md sections 2-4 and 8; CREATURE_BEHAVIOUR sections 1-5.1; HUNT_FAMILIES
 * sections 2 and 3.1): its senses, where a quiet state goes, how far it roams, how it flees and where it sleeps, its
 * voice, its group, and what fire, water, rain and the town are to it. Content only: two animals in the same state move
 * differently by these numbers, never by a branch in the code. Optional on a kind; without it the kind stays cosmetic:
 * no row reads it, and no client draws a kind yet.
 */
const Behaviour = Type.Object(
  {
    sight: Int(1, 12, 'Tiles it sees in its cone, by the squared distance (HUNTING sections 3 and 8).'),
    ear: Type.Union(
      CREATURE_EARS.map((k) => Type.Literal(k)),
      { description: 'HUNTING section 3\'s ear: -2 dull, 0 normal, +2 keen. A noise of radius n is heard within n + ear tiles.' },
    ),
    smell: Type.Optional(Int(0, 12, 'Its nose (HUNTING section 8). Stored, read by nothing until the wind is built (HUNTING section 11, question 6).')),
    weights: Type.Object(
      { idle: Int(0, 100), graze: Int(0, 100), wander: Int(0, 100) },
      {
        additionalProperties: false,
        description: 'Shares of 100 for where a quiet state goes when it ends (CREATURE_BEHAVIOUR section 1): a heron stands (60/30/10), a fox ranges (10/20/70). For a hunter GRAZE is the rest at its den.',
      },
    ),
    roam: Int(6, 14, 'Tiles round its anchor WANDER picks in, and how far RETURN walks (HUNTING section 2).'),
    flight: literals(CREATURE_FLIGHTS, 'How FLEE runs and ends: ground runs the distance map, fly lands sight + 4 away, swim ends under water, climb up a tree or a rock, burrow into its anchor (CREATURE_BEHAVIOUR section 1).'),
    sleeps: literals(
      CREATURE_SLEEPS,
      'What its anchor stands on and where it goes to ground out of its hours: a form in the grass, a perch, the river bed, a warm rock, the reeds, a den, a roof beam. A day kind leaves the map there at night rather than sleeping in view, a few stragglers at most (DECISIONS 2026-10-30: the night empties the day kinds).',
    ),
    alarm: Int(0, 12, 'The noise its ALERT tell makes, in HUNTING section 4\'s table, so other animals hear it; 0 is a silent kind (CREATURE_BEHAVIOUR section 1).'),
    looks_back: Type.Optional(Type.Boolean({ description: 'At FLEE\'s end it takes two steps of ALERT at sight + 2, facing the player, before WANDER: the deer\'s stop and turn. Absent: no.' })),
    drinks: Type.Optional(Type.Boolean({ description: 'This kind can visit the nearest water edge within roam on its drink schedule (CREATURE_BEHAVIOUR section 4). Absent: no.' })),
    drink: Type.Optional(Type.Object(
      {
        hours: Type.Array(Type.Tuple([Int(0, 23), Int(0, 24)]), {
          minItems: 1, maxItems: 2, uniqueItems: true,
          description: 'Drink windows of the game day, start inclusive and end exclusive; a window may wrap midnight.',
        }),
        steps: Int(1, 60, 'Think steps spent drinking after reaching the water edge.'),
      },
      { additionalProperties: false, description: 'The drink schedule for a kind with drinks enabled.' },
    )),
    carrion: Type.Optional(Type.Boolean({ description: 'It comes to a carcass within sight + 4 after 30 think steps (CREATURE_BEHAVIOUR section 2). Absent: no.' })),
    fire: literals(FIRE_CODES, 'A fire on the ground: prey keeps away, a hunter holds at the edge of its safe ring, a moth is drawn to a lamp, or it ignores the fire (CREATURE_BEHAVIOUR section 2).'),
    water: literals(WATER_CODES, 'A water tile: a wall, crossed in the air, swum, lived in, or the edge it lives along (CREATURE_BEHAVIOUR section 1).'),
    weather: literals(WEATHER_CODES, 'Rain and storm: cover under the trees in rain, roost out of sight in a crown in rain (a bird), stay in while it rains, or no change (CREATURE_BEHAVIOUR section 2).'),
    town: literals(TOWN_CODES, 'The town: a wall it never crosses, its own ground (a town kind: the sparrow, the crow, the rat under a roof), or nothing (CREATURE_BEHAVIOUR sections 2 and 5).'),
    habitat: Type.Array(TileTag, {
      minItems: 1,
      maxItems: 8,
      uniqueItems: true,
      description: 'The tile tags it lives on: where the spawner lays it and WANDER picks, and the tiles its spawn cap is read over (CREATURE_BEHAVIOUR section 3). A wild kind never names town.',
    }),
    group: Type.Object(
      {
        class: literals(GROUP_CLASSES, 'solitary: one at its anchor; herd: scatters on FLEE and regroups at the anchor; flock: lifts and lands as one; pack: keeps within 2 of its leader on every move (CREATURE_BEHAVIOUR section 5.1.3).'),
        bands: Bands,
        sentinel: Type.Optional(
          Type.Boolean({ description: 'Only on a herd or a flock: its leader never GRAZEs while the others do, and its ALERT is its alarm noise (CREATURE_BEHAVIOUR section 5.1.1). Absent: no.' }),
        ),
        season: Type.Optional(
          Type.Object(
            { spring: Type.Optional(Bands), summer: Type.Optional(Bands), autumn: Type.Optional(Bands), winter: Type.Optional(Bands) },
            {
              additionalProperties: false,
              minProperties: 1,
              description: 'Bands that replace the plain ones in one season: pairs in spring, larger groups in winter (CREATURE_BEHAVIOUR section 5.1.4). Read by nothing until seasons are built; the cap and the refill never move with it.',
            },
          ),
        ),
      },
      {
        additionalProperties: false,
        description: 'Who goes with whom (CREATURE_BEHAVIOUR section 5.1): the class says how the group moves and flees, the bands how many stand at one anchor. The size is drawn on the server, once a group period, while nobody can see the group.',
      },
    ),
    family: literals(HUNT_FAMILIES, 'Its hunt family (HUNT_FAMILIES section 2): one body, one hunting style, one shape of drops.'),
    flush: Type.Optional(
      Type.Boolean({
        description:
          'Its found den may be flushed (HUNT_FAMILIES section 3.1, the line home): a smoke bundle at the mouth bolts it out of the bolt hole, a second tile 8 to 10 tiles away the server draws once per anchor and never moves. Only a burrower that sleeps in a den at danger 0. Absent: no.',
      }),
    ),
  },
  { additionalProperties: false },
);

/** The hits of a starter hand that fell a foe, by tier (COMBAT 4.9: T1 2, T2 6 to 8, T3 20 and more). */
export const FIGHT_TIER_HITS = { 1: [2, 2], 2: [6, 8], 3: [20, 30] } as const;

const MoveName = Type.String({ pattern: '^[a-z][a-z0-9_-]{0,23}$' });

/** One move of a foe: read before it lands (G31), then a window where it stands open. */
const FightMove = Type.Object(
  {
    id: MoveName,
    windup_ms: Int(100, 2000, 'Game milliseconds the pose shows before the move lands. The check holds it to combat.windup_min_ms and windup_max_ms.'),
    reach: Int(1, 3, 'Tiles in a line in front of the foe the move reaches.'),
    harm_div: Type.Optional(Int(2, 24, 'The move takes the health cap divided by this. Absent: combat.bite_div.')),
    breath: Int(0, 40, 'Breath the move costs the foe.'),
    recover_ms: Int(100, 2000, 'Game milliseconds the foe stands open after the move; a strike that lands then does extra if this is the weak move.'),
    cooldown_ms: Int(0, 20000, 'Game milliseconds before the same move may start again.'),
  },
  { additionalProperties: false },
);

/**
 * What a creature is in a fight (COMBAT section 4.1 and 4.9), as data on the kind: a closed list of moves, patterns
 * that order them, one weakness. Inert while combat.enabled is 0 (G35). A kind without it cannot fight. Its drops are
 * the kind's `hunt` drops: a fallen foe lies as a carcass.
 */
const Fight = Type.Object(
  {
    tier: Type.Union([Type.Literal(1), Type.Literal(2), Type.Literal(3)], { description: 'How many hits of a starter hand fell it: T1 2, T2 6 to 8, T3 20 and more (the check counts hp against combat.bare_base).' }),
    hp: Int(1, 2000, 'Points of health.'),
    breath: Int(1, 200, 'Points of breath; its moves spend it and it refills like a player\'s.'),
    pace_ms: Int(100, 2000, 'Game milliseconds a tile when it walks at a player. Never under the walk: a hunter is escaped by walking (HUNTING 2).'),
    moves: Type.Array(FightMove, { minItems: 1, maxItems: 4 }),
    patterns: Type.Array(Type.Array(MoveName, { minItems: 1, maxItems: 6 }), {
      minItems: 1,
      maxItems: 4,
      description: 'Closed move orders. One is drawn when the foe appears (R4); its moves then repeat in that order. The fight is read, not rolled (G79).',
    }),
    weak: Type.Optional(Type.Object({ after: MoveName }, { additionalProperties: false, description: 'The move after whose recovery a strike lands weak_permille.' })),
  },
  { additionalProperties: false },
);

/** One kind of creature: how it looks, where it sits, how close the player may come, when it is out; with `hunt`, what it gives when taken. */
const CreatureKind = Type.Object(
  {
    look: Type.Union(CREATURE_LOOKS.map((k) => Type.Literal(k)), {
      description: 'The drawing and the way it leaves: a bird takes off, a fish darts, a rabbit bolts, a deer walks off, a canid lopes away.',
    }),
    perch: Type.Union(CREATURE_PERCHES.map((k) => Type.Literal(k)), {
      description: 'What its spots stand on: a non-solid ground tile, a forest tile, or a water tile.',
    }),
    alert_tiles: Int(1, 8, 'It leaves when the player comes within this many tiles.'),
    return_s: Int(5, 600, 'Real seconds before it comes back to its spot once the player is away.'),
    hours: Type.Optional(
      Type.Tuple([Int(0, 23), Int(1, 24)], {
        description: 'The game hours it is out, from (inclusive) to (exclusive); a night kind wraps midnight, from after to (the wolf\'s 20 to 5). Outside them it has gone to ground (BESTIARY section 1). Absent: out at every hour, the night included, as the wild brain\'s `awake` reads it, so a day kind names its hours; every kind of the core does.',
      }),
    ),
    behaviour: Type.Optional(Behaviour),
    hunt: Type.Optional(Hunt),
    fight: Type.Optional(Fight),
    protected: Type.Optional(
      Type.Boolean({ description: 'A pet, a young animal or a person (HUNTING section 10): seen, never taken, never dressed. A protected kind carries no "hunt".' }),
    ),
  },
  { additionalProperties: false },
);

/** A spot's rank: how strong the creatures there are against their kind's norm (DECISIONS 2026-11-08, the generator's five axes). */
export const SPOT_RANKS = ['regular', 'elite', 'rare', 'boss'] as const;
/** A spot's shape: how its creatures stand: alone, as a pack, as a camp with a leader, or on a patrol route. */
export const SPOT_SHAPES = ['lone', 'pack', 'camp', 'patrol'] as const;
const AffixId = Type.String({
  pattern: '^[a-z][a-z0-9_-]{0,23}$',
  description: 'An affix word the fight reads (fast, armoured, venom, ember...): a small change to the kind\'s norm, never a new kind.',
});

/**
 * A creature spot: where a kind sits until the player comes close. The map holds its spots in world tiles, a chunk
 * in its own tiles. The first three fields are the spot; the rest are the generator's five axes (DECISIONS
 * 2026-11-08), every one optional: left out, the spot is a regular one of the kind's own group class.
 */
const CreatureSpot = (max: number) =>
  Type.Object(
    {
      kind: Id,
      x: Int(0, max),
      y: Int(0, max),
      rank: Type.Optional(
        Type.Union(SPOT_RANKS.map((k) => Type.Literal(k)), {
          description: 'How strong the spot\'s creatures are against the kind\'s norm. Left out: regular. At most one boss on a map.',
        }),
      ),
      shape: Type.Optional(
        Type.Union(SPOT_SHAPES.map((k) => Type.Literal(k)), {
          description: 'How they stand: alone, as a pack, as a camp around a leader, or walking a route. Left out: the kind\'s own group class.',
        }),
      ),
      count: Type.Optional(
        Type.Tuple([Int(1, 16), Int(1, 16)], { description: 'How many are drawn at the spot, the fewest then the most. Left out: the kind\'s own band.' }),
      ),
      affixes: Type.Optional(
        Type.Array(AffixId, { maxItems: 3, uniqueItems: true, description: 'The affix words of the spot\'s creatures; a regular spot carries none.' }),
      ),
      leader: Type.Optional({ ...Id, description: 'A camp only: the kind standing at its middle, one of the map\'s kinds.' }),
      route: Type.Optional(
        Type.Array(Type.Tuple([Int(0, 1023), Int(0, 1023)]), {
          minItems: 2,
          maxItems: 64,
          description: 'A patrol only: the tiles it walks, in order, each a path tile four-adjacent to the one before. World tiles, in a chunk too, so a beat may cross a seam.',
        }),
      ),
    },
    { additionalProperties: false },
  );

/** The closed list of climates a region may declare (NATURE section 2). The tables live in content/core/climates.json. */
export const CLIMATES = ['temperate', 'dry', 'cold', 'wet'] as const;

/** What a region of a map plan is for: a place a player stops in, or ground a player passes through. */
export const REGION_PURPOSES = ['stop', 'passage'] as const;

const PlanTile = Type.Tuple([Int(0, 1023), Int(0, 1023)], { description: 'A tile: x, then y.' });

/**
 * The plan block of a hand-composed map (DECISIONS.md, 2026-10-23: the valley map plan in the game): why
 * each place is where it is, written beside the tiles. The map check reads it; the kernel and the
 * clients do not. Every field is optional, so a map without a plan stays valid.
 */
export const MapPlan = Type.Object(
  {
    regions: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: Id,
            purpose: Type.Union(REGION_PURPOSES.map((p) => Type.Literal(p))),
            cells: Type.Array(Type.Tuple([Int(0, 1023), Int(0, 1023), Int(1, 1024), Int(1, 1024)]), {
              minItems: 1,
              maxItems: 8,
              description: 'The rectangles the region covers: x, y, width, height.',
            }),
            height: Type.Optional(Int(0, 9, 'The level the region stands on, read against `levels`.')),
            tags: Type.Optional(Type.Array(Type.String({ pattern: '^[a-z0-9:_-]+$', maxLength: 40 }), { maxItems: 8, uniqueItems: true })),
            cover: Type.Optional(
              Type.Record(SpriteRef, Int(0, 300), { description: 'The scatter line: per mille of the walkable tiles each small prop covers.' }),
            ),
            opens_by: Type.Optional(
              Type.Union([Type.Literal('wake'), Id], {
                description:
                  '"wake": open from the first wake. Otherwise the quest whose reward opens the way in (decision 25 of 22.10); a quest not yet written is a warning, never an error. Left out: ground nobody walks (water, the woods, a mountain band).',
              }),
            ),
          },
          { additionalProperties: false },
        ),
        { maxItems: 64 },
      ),
    ),
    paths: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: Id,
            width: Int(1, 2, '1 for feet, 2 for a barrow or a cart.'),
            via: Type.Array(PlanTile, {
              minItems: 2,
              maxItems: 32,
              description: 'The corners of the path, each pair on one row or one column; every tile between is a path tile or a mended crossing (G69).',
            }),
          },
          { additionalProperties: false },
        ),
        { maxItems: 64 },
      ),
    ),
    routes: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: Id,
            who: Name,
            hours: Type.Tuple([Int(0, 23), Int(1, 24)], { description: 'From (inclusive) to (exclusive), game hours; a later from than to runs over midnight.' }),
            via: Type.Array(PlanTile, { minItems: 1, maxItems: 48, description: 'Points a person walks through, each a tile a foot can stand on.' }),
          },
          { additionalProperties: false },
        ),
        { maxItems: 32 },
      ),
    ),
    rests: Type.Optional(Type.Array(Tile('The top-left tile of a plain 3x3 the scatter leaves empty.'), { maxItems: 32 })),
    wakes: Type.Optional(
      Type.Array(
        Type.Object(
          {
            pocket: { ...Id, description: 'A wake pocket of the pool (content/core/pockets): its file holds the wake tile and the tools on the ground.' },
            quest: { ...Id, description: 'The first task of that pocket: a quest whose `pocket` names it.' },
          },
          { additionalProperties: false },
        ),
        { maxItems: 16, description: 'The spawn pool: every wake the seed may draw, with its first task.' },
      ),
    ),
    exits: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: Id,
            slot: Type.Optional({ ...Id, description: 'The gate: the slot a region quest opens (decision 25). Give this or `at`.' }),
            at: Type.Optional({ ...PlanTile, description: 'A way out with no gate slot (the jetty where the boat waits): the last tile a foot stands on.' }),
            to: { ...Id, description: 'The plan region the way leads into.' },
            min_road_steps: Int(
              1,
              100000,
              'G71: the fewest steps the road beyond this exit must run before the next region\'s ground, so that no wake reaches that ground before the first dusk with every gate open. The daylight in steps at the fastest wake, less its steps to this exit, plus a margin; the check refuses a smaller number and any stitched map whose road beyond is shorter.',
            ),
          },
          { additionalProperties: false },
        ),
        { maxItems: 16, description: 'The ways out of the first region: the first night is held by the length of the road beyond each one, never by the gate (DECISIONS.md, 2026-10-23).' },
      ),
    ),
  },
  { additionalProperties: false },
);

/** One world prop, wherever it stands: on a map, in a chunk or inside a stamped place. Coordinates are tiles inside the file's own grid. */
const Prop = (max: number) =>
  Type.Object(
    {
      id: Type.Optional(PropId),
      sprite: SpriteRef,
      x: Int(0, max, 'Left tile of the footprint.'),
      y: Int(0, max, 'Top tile of the footprint.'),
      w: Int(1, 8, 'Footprint width in tiles. The sprite is drawn bottom-centered on it.'),
      h: Int(1, 8, 'Footprint height in tiles.'),
      solid: Type.Boolean(),
      cover: Type.Optional(
        Type.Boolean({
          description: 'Hides a player standing on this non-solid prop from a predator\'s eyes, but never from an adjacent predator.',
        }),
      ),
      fire: Type.Optional(Type.Literal(true, { description: 'A fire the player may feed by hand. It needs an id.' })),
      crossing: Type.Optional(
        Type.Literal(true, { description: 'Steps or a ramp: the way across a change of level (G68), on the lower tile, facing the face.' }),
      ),
      portal: Type.Optional(
        Type.Object(
          { x: Int(0, 1023), y: Int(0, 1023) },
          {
            additionalProperties: false,
            description:
              'A way through: a player who steps onto this non-solid prop\'s footprint stands on that world tile instead (a cave mouth, a hollow tree, an old well, the way back up). The tile is walkable and the check proves it. It needs an id. A chunk\'s portal names a world tile, not a chunk tile.',
          },
        ),
      ),
      lit_by: Type.Optional({
        ...Id,
        description: 'Id of the fire prop while whose fire burns this prop\'s note and sign may be read.',
      }),
      sign: Type.Optional({ ...Id, description: 'Makes the prop a readable sign that names whoever filled this slot, or says it awaits restoration.' }),
      note: Type.Optional({ ...Text, description: 'A line shown when the player looks at this prop, for example an old inscription.' }),
      hazard: Type.Optional(
        Type.Object(
          {
            kind: Type.Union(HAZARD_KINDS.map((k) => Type.Literal(k)), {
              description: 'A predator hunts the player in its reach. With a round it bites until the player stands somewhere safe; one that keeps its den gives up as they step out of its reach. A pit, a trap or deep water hurts once each time the player steps onto its footprint.',
            }),
            window: Type.Array(Type.Union(HAZARD_WINDOWS.map((k) => Type.Literal(k))), {
              minItems: 1,
              uniqueItems: true,
              description: 'When it acts (G30). Outside its window it is harmless and shows.',
            }),
            reach: Type.Optional(Int(1, 12, 'A predator only: how many tiles from its footprint it notices the player. The params hold the default.')),
            round: Type.Optional(
              Type.Array(Type.Tuple([Int(0, max), Int(0, max)]), {
                minItems: 4,
                maxItems: 64,
                description: 'A predator only: the closed, four-adjacent loop of tiles it walks after dark. The first tile is inside its prop footprint.',
              }),
            ),
            pace_ms: Type.Optional(Int(100, 10_000, 'A predator on a round only: game milliseconds per tile. The params hold the default.')),
            eyes: Type.Optional(Int(1, 12, 'A predator on a round only: how many tiles ahead it sees. The params hold the default.')),
            facing: Type.Optional(
              Type.Union((['left', 'right', 'up', 'down'] as const).map((d) => Type.Literal(d)), {
                description: 'A predator with no round only: which way it looks as it rests in its den. Drawing only: what it notices does not change. Absent: left.',
              }),
            ),
          },
          { additionalProperties: false, description: 'Makes the prop a hazard (G30-G35). It needs an id.' },
        ),
      ),
    },
    { additionalProperties: false },
  );

/** What may drift in a region's air (the owner, 8.11: fireflies and pollen in the elf wood, ash over the undead land). Rain is the weather's, not the air's. */
export const PARTICLE_KINDS = ['fireflies', 'pollen', 'ash', 'embers', 'leaves', 'birds', 'snow'] as const;
const Rgb = Type.Tuple([Int(0, 255), Int(0, 255), Int(0, 255)], { description: 'Red, green, blue.' });

/**
 * A region's air, read by the light layer (DECISIONS 2026-11-04, the engine's layers): the sun's tint, the night's
 * depth and what drifts in the air. The mist stays the weather's (`weather.fog`, `look.fog`): only the valley has
 * it. The owner's three lands (8.11): the human land pastoral under a plain sun, the elf wood bright with shafts,
 * pollen and fireflies, the undead land under a redder sun and a darker night with ash in the air.
 */
const Atmosphere = Type.Object(
  {
    sun: Type.Object(
      { day: Rgb, dusk: Rgb },
      {
        additionalProperties: false,
        description: 'The tint the light layer gives the day and the dusk. [255, 255, 255] by day leaves the valley\'s light as it is; a redder day is the undead land\'s.',
      },
    ),
    night_depth: Int(0, 100, 'How far the night falls: 0 the lightest night the layer draws, 100 its darkest. The valley\'s own night is about 50.'),
    particles: Type.Array(
      Type.Object(
        {
          kind: Type.Union(PARTICLE_KINDS.map((k) => Type.Literal(k))),
          density: Int(1, 10, 'How much of it drifts: 1 a few, 10 a cloud.'),
        },
        { additionalProperties: false },
      ),
      { maxItems: 4, description: 'What drifts in the air, each kind once.' },
    ),
    shafts: Type.Optional(Type.Boolean({ description: 'Sun shafts between the trees by day (the elf wood). Left out: none.' })),
  },
  { additionalProperties: false },
);

/** One dial of a region's air: a share, an hour or a strength in thousandths; each may be left out. */
const Dial = (min: number, max: number, description: string) => Type.Optional(Int(min, max, description));
const Dials = <P extends TProperties>(description: string, properties: P) => Type.Optional(Type.Object(properties, { additionalProperties: false, description }));

/**
 * A region's air as dials (game/src/air.ts reads them; decisions/2026-12-24-air-dials-in-the-card.md). The card the map itself names is
 * the base and holds every dial; another region writes only what differs. Everything is in thousandths, because the bundle holds
 * integers only. The odds and the look of rain and fog are the card's own `weather` and `look`, never written twice.
 */
const AirDials = Type.Object(
  {
    fog: Dials('The low fog of a fog day.', {
      floor: Dial(0, 1000, 'The least a fog day\'s fog falls to, as a share of its dawn weight.'),
    }),
    light: Dials('The share of direct sun that reaches the ground.', {
      overcast: Dial(0, 1000, 'The sun left under a closed deck.'),
      deck: Dial(500, 1000, 'The cloud from which the sky is one deck with no gaps.'),
      fall_from: Dial(0, 1000, 'The cloud from which the sun begins to weaken.'),
    }),
    storm: Dials('Which rain is a storm.', {
      from: Dial(0, 1000, 'How charged the air is when it begins to thunder; a storm\'s charge builds with its rain and peaks at 1000. The game does not read it from a card yet: it thunders from 500 everywhere.'),
      share: Dial(0, 1000, 'The share of rain days that carry a storm.'),
    }),
    night: Dials('How dark the night is.', {
      dark: Dial(0, 1000, 'How dark the night is at its deepest, with no moon.'),
      dusk_sun: Dial(10, 1000, 'The sun\'s height under which the dark begins to fall.'),
    }),
    moon: Dials('What the moon gives.', {
      lift: Dial(0, 300, 'How much of the dark a full moon takes away.'),
    }),
    dim: Dials('What the weather takes from the day.', {
      cloud: Dial(0, 1000, 'What a closed deck takes.'),
      rain: Dial(0, 1000, 'What a full rain takes.'),
      storm: Dial(0, 1000, 'What a storm takes in place of the rain.'),
      cap: Dial(0, 1000, 'The most they take together.'),
    }),
    wind: Dials('The wind: 1000 is the valley\'s gust as drawn today.', {
      strength: Dial(0, 3000, 'The usual strength.'),
      from: Dial(-3142, 3142, 'The way a gust travels, in thousandths of a radian, 0 to the right and rising downward.'),
      front: Dial(0, 3000, 'The strength as a rain front arrives.'),
      storm: Dial(0, 3000, 'The strength as a storm\'s front arrives.'),
      gust: Dial(0, 1000, 'How uneven a calm wind blows.'),
    }),
    clear: Dials('What a clear day may be.', {
      cloudless: Dial(0, 1000, 'The share of clear days with a bare sky.'),
      grey: Dial(0, 1000, 'The share of clear days under a grey sky with no rain.'),
      windy: Dial(0, 1000, 'The share of clear days with a strong wind.'),
    }),
    spell: Dials('A rain spell\'s course: every time in thousandths of a game hour.', {
      gather: Dial(500, 6000, 'The clouds gather this long before the first drop.'),
      wind_lead: Dial(500, 6000, 'The wind rises this long before it.'),
      hush: Dial(100, 750, 'The hush before a storm.'),
      onset_min: Dial(250, 3000, 'The rain takes at least this long to reach its strength.'),
      onset_max: Dial(250, 3000, 'And at most this long.'),
      clear_min: Dial(500, 3000, 'The sky takes at least this long to break after the rain.'),
      clear_max: Dial(500, 3000, 'And at most this long.'),
      dry_min: Dial(1000, 12000, 'The ground takes at least this long to dry.'),
      dry_max: Dial(1000, 12000, 'And at most this long.'),
      deck: Dial(800, 1000, 'The cloud over a spell, as a share of the sky.'),
    }),
    rain: Dials('How hard it rains.', {
      peak_min: Dial(100, 1000, 'The weakest spell\'s peak, as a share of the card\'s own look.'),
    }),
    mist: Dials('The mist a rain leaves.', {
      after_rain: Dial(0, 1000, 'How thick it lies over wet ground on a still night.'),
    }),
    haze: Dials('The dry haze of the far air.', {
      max: Dial(0, 1000, 'How thick it grows after two dry days.'),
    }),
    warm: Dials('The warmth of the air.', {
      day: Dial(0, 2000, 'What a high sun adds.'),
    }),
  },
  { additionalProperties: false },
);

/** The ambience beds a region card may name until the owner's sound pick (#464): the day and night beds the client has. */
export const AMBIENCE_BEDS = ['day', 'night'] as const;
const AmbienceBed = Type.Union(AMBIENCE_BEDS.map((k) => Type.Literal(k)));

/**
 * A region card (FIRST_MAP's table, issue 581): how a region of the first map weathers and sounds. The odds are
 * the core's alone (the map is core-only), so a region's sky is never a creator's lever on value.
 */
export const RegionCard = Type.Object(
  {
    id: { ...WorldId, description: 'The card\'s name, unique on the map; a region (or the map itself) names it in `card`.' },
    title: Type.String({ minLength: 1, maxLength: 60, description: 'The region as docs/design/FIRST_MAP.md names it in its table, word for word.' }),
    climate: Type.Optional(Type.Union(CLIMATES.map((c) => Type.Literal(c)), { description: 'The region\'s climate (NATURE section 2). Left out: temperate.' })),
    weather: Type.Object(
      {
        rain: Int(0, 5000, 'Days of rain, in basis points of the days.'),
        fog: Int(0, 5000, 'Days of fog, in basis points of the days. The rest are clear.'),
      },
      { additionalProperties: false, description: 'The odds of each day\'s sky, drawn per region from the world\'s seed (REACTIONS phase B).' },
    ),
    look: Type.Object(
      {
        rain: Int(0, 2000, 'How much rain is drawn on a rain day, in permille of the decided look (DECISIONS 2026-10-21, "Rain").'),
        fog: Int(0, 2000, 'How thick the banks lie on a fog day, in permille of the day\'s own banks.'),
      },
      { additionalProperties: false, description: 'How the region\'s weather looks: more or less of the drawn rain and mist, never a new kind.' },
    ),
    ambience: Type.Object(
      { day: AmbienceBed, night: AmbienceBed },
      { additionalProperties: false, description: 'The sound bed by day and by night; the existing beds until the owner\'s sound pick (#464).' },
    ),
    atmosphere: Type.Optional({ ...Atmosphere, description: 'The region\'s air: its sun, its night and what drifts in it. Left out: the valley\'s own light, as the layer draws it today.' }),
    air: Type.Optional({ ...AirDials, description: 'How the region\'s weather runs its course: dials in thousandths. The card the map names holds every dial; another region writes only what differs from it.' }),
  },
  { additionalProperties: false },
);

const MapFrameMove = Type.Object(
  {
    dx: Int(-1023, 1023),
    dy: Int(-1023, 1023),
  },
  {
    additionalProperties: false,
    description: 'How far one frame\'s tiles moved into the next frame, in tiles.',
  },
);

const MapFrameSlot = Type.Object(
  {
    id: Id,
    x: Int(0, 1023),
    y: Int(0, 1023),
    w: Int(1, 1024),
    h: Int(1, 1024),
  },
  { additionalProperties: false },
);

const MapFrameRemap = Type.Object(
  {
    slots: Type.Array(MapFrameSlot, {
      minItems: 1,
      description:
        'Where the frame before this step\'s slots lay, by id. A slot in the step\'s target frame with the same id is where its ground went: a saved tile inside one of these lands on the same share of that target slot (the smallest slot holding it wins, ties by order here), and a tile in none moves with the nearest of them.',
    }),
  },
  {
    additionalProperties: false,
    description: 'A frame redrawn rather than moved: saved tiles are carried slot by slot from the frame before it.',
  },
);

export const MapBody = Type.Object(
  {
    climate: Type.Optional(
      Type.Union(CLIMATES.map((c) => Type.Literal(c)), {
        description: 'The climate this region declares (NATURE section 2): which ramp set, densities, kinds, air and sound beds the engine reads. Left out, the region is read as temperate.',
      }),
    ),
    creatures: Type.Optional(
      Type.Object(
        {
          kinds: Type.Record(Id, CreatureKind),
          spots: Type.Array(CreatureSpot(1023), { maxItems: 200 }),
        },
        {
          additionalProperties: false,
          description: 'Ambient life for the client to draw behind ?rich= motion (no client draws it yet): kinds, and the spots where each sits until the player comes close. A spot may carry a rank, a shape, a count, affixes, a leader and a route (the generator\'s axes, DECISIONS 2026-11-08); left out, it is a regular spot of the kind\'s own group class. A kind with "hunt" is the kernel\'s too: it dresses its carcasses and the value table prices its goods, with its spots as the source\'s capacity (HUNTING sections 5-9). A kind with "behaviour" carries its character as content, the fields the wild reads (CREATURE_BEHAVIOUR sections 1 and 5.1); its spots are its anchors, a den\'s mouth for a kind that sleeps in a den (HUNT_FAMILIES section 3.1).',
        },
      ),
    ),
    retired_fires: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: Id,
            x: Int(0, 1023),
            y: Int(0, 1023),
            last_content: Type.String({ minLength: 1, maxLength: 40, description: 'The last release whose map had the fire as a prop, e.g. "0.1.22". Display only: the kernel never reads it.' }),
          },
          { additionalProperties: false },
        ),
        {
          maxItems: 50,
          description:
            'Fire props that left the map (DECISIONS.md, 2026-12-20): a logged `feed` on one of these ids is played again as it was, with the same wood spent and the same burn, so an opening or an account that fed it still replays. A live `feed` on it is refused (there is no fire there), and a retired id is never given to a new prop.',
        },
      ),
    ),
    moved_nodes: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: Type.String({ minLength: 1, maxLength: 160, description: 'The node or the dig spot: a laid one, e.g. "core/berry-bushes#0", or one a reaction makes appear.' }),
            x: Int(0, 1023),
            y: Int(0, 1023),
            last_content: Type.String({ minLength: 1, maxLength: 40, description: 'The last release whose map had the node on this tile, e.g. "0.1.22". Display only: the kernel never reads it.' }),
          },
          { additionalProperties: false },
        ),
        {
          maxItems: 400,
          description:
            'Tiles a node to gather or a spot to dig stood on before it moved (DECISIONS.md, 2026-12-22): a logged `gather` or `dig` beside one of them is played again as it was, so an opening or an account that worked there still replays. A live one there is refused as too far away. A node that moves twice has a row for each tile.',
        },
      ),
    ),
    moved_props: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: { ...Id, description: 'The id of the prop, e.g. "core/hollow-log".' },
            x: Int(0, 1023),
            y: Int(0, 1023),
            last_content: Type.String({ minLength: 1, maxLength: 40, description: 'The last release whose map had the prop on this tile, e.g. "0.1.22". Display only: the kernel never reads it.' }),
          },
          { additionalProperties: false },
        ),
        {
          maxItems: 100,
          description:
            'Tiles a prop that can be searched stood on before it moved: a logged `search` or `take` beside one of them is played again as it was, so an opening or an account that searched it there still replays. A live one there is refused as too far away. A prop that moves twice has a row for each tile.',
        },
      ),
    ),
    moved_people: Type.Optional(
      Type.Array(
        Type.Object(
          {
            npc: { ...Id, description: 'The id of the character, e.g. "core/trader".' },
            x: Int(0, 1023),
            y: Int(0, 1023),
            door: Type.Optional(Type.Tuple([Int(0, 1023), Int(0, 1023)], { description: 'The tile the door of their home stood on then, when it moved too.' })),
            last_content: Type.String({ minLength: 1, maxLength: 40, description: 'The last release whose map had the character on this tile, e.g. "0.1.22". Display only: the kernel never reads it.' }),
          },
          { additionalProperties: false },
        ),
        {
          maxItems: 100,
          description:
            'Tiles a character stood on before they moved, and the door of their home: a logged step made beside one of them (a trade, a dish, a task taken or handed in, a bed, a search at the door) is played again as it was, so an opening or an account that met them there still replays. A live one there is refused as too far away. A character who moves twice has a row for each tile.',
        },
      ),
    ),
    moved_stones: Type.Optional(
      Type.Array(
        Type.Object(
          {
            spot: Type.Integer({ minimum: 0, maximum: 1023, description: 'The place of the spot in `stones.spots`, counted from 0: a save keeps a lifted stone by it, so the list is never sorted.' }),
            x: Int(0, 1023),
            y: Int(0, 1023),
            last_content: Type.String({ minLength: 1, maxLength: 40, description: 'The last release whose map had the stone on this tile, e.g. "0.1.22". Display only: the kernel never reads it.' }),
          },
          { additionalProperties: false },
        ),
        {
          maxItems: 100,
          description:
            'Tiles a loose stone of `stones.spots` lay on before its spot moved: a logged `lift` on one of them takes the stone of that spot, so an opening or an account that lifted it there still replays. A live lift there finds nothing. A spot that moves twice has a row for each tile.',
        },
      ),
    ),
    stones: Type.Optional(
      Type.Object(
        {
          spots: Type.Array(
            Type.Object(
              {
                x: Int(0, 1023),
                y: Int(0, 1023),
                kind: { ...Id, description: 'An entry in params.liftables.' },
              },
              { additionalProperties: false },
            ),
            { maxItems: 200 },
          ),
        },
        {
          additionalProperties: false,
          description: 'Loose stones lying in the world (DECISIONS.md, 2026-11-22): where each lies until a player lifts it. A thrown stone goes back to the first spot a player has emptied. Absent: none. Spots are never props: a stone never changes the walk map.',
        },
      ),
    ),
    width: Int(8, 1024),
    height: Int(8, 1024),
    legend: Type.Record(Type.String({ pattern: '^.$' }), Type.Object(
      { sprite: SpriteRef, solid: Type.Boolean(), tag: TileTag },
      { additionalProperties: false },
    )),
    ground: Type.Array(Type.String(), { minItems: 8 }),
    levels: Type.Optional(
      Type.Array(Type.String({ pattern: '^[0-9]+$', description: 'One level digit (0 to 9) per tile, rows like the ground (STYLE section 6).' }), {
        minItems: 8,
        description: 'The height layer beside the ground layer (STYLE section 6): one digit 0 to 9 per tile, integers only. Absent: every tile is level 0.',
      }),
    ),
    plan: Type.Optional(MapPlan),
    props: Type.Array(Prop(1023)),
    spawn: Type.Object({ x: Int(0, 1023), y: Int(0, 1023) }, { additionalProperties: false }),
    frame: Type.Optional(
      Type.Integer({
        minimum: 1,
        maximum: 99,
        description: 'The frame of the map\'s tiles: 1 until a change moves the authored ground inside a larger map (requirement M5 in docs/design/EXPERIENCE_AUDIT.md). A save made in any earlier frame is carried through `earlier`, then shifted by `moved` or carried slot by slot by `remap` into this frame. Left out: 1.',
      }),
    ),
    moved: Type.Optional(
      Type.Object(MapFrameMove.properties, {
        additionalProperties: false,
        description: 'How far the previous frame\'s tiles moved to reach this frame\'s, in tiles: a tile (x, y) of the frame before is (x + dx, y + dy) now. Owed when `frame` is above 1, and holds the last step into today\'s frame.',
      }),
    ),
    remap: Type.Optional(
      Type.Object(MapFrameRemap.properties, {
        additionalProperties: false,
        description:
          'The last step into today\'s frame when its ground was redrawn rather than moved: tiles are carried slot by slot from the previous frame after any `earlier` steps. Takes the place of `moved` when `frame` is above 1; a map carries one or the other.',
      }),
    ),
    earlier: Type.Optional(
      Type.Array(
        Type.Object(
          {
            frame: Type.Integer({ minimum: 2, maximum: 98, description: 'The frame this older step carries saved tiles into.' }),
            width: Int(8, 1024, 'The width of that frame, whose edge clamps every carried tile.'),
            height: Int(8, 1024, 'The height of that frame, whose edge clamps every carried tile.'),
            moved: Type.Optional(MapFrameMove),
            remap: Type.Optional(MapFrameRemap),
            slots: Type.Optional(
              Type.Array(MapFrameSlot, {
                minItems: 1,
                description: 'With `remap` only: where the slots of this step\'s own target frame lay, by id.',
              }),
            ),
          },
          {
            additionalProperties: false,
            description: 'One older step into the named frame, with that frame\'s own size and, for a remap, its own target slots. Exactly one of `moved` and `remap` is given.',
          },
        ),
        {
          minItems: 1,
          maxItems: 97,
          description: 'The ordered steps into every older frame from 2 up to the frame before today. The map\'s own `moved` or `remap` is the last step, into today.',
        },
      ),
    ),
    world: Type.Optional({
      ...WorldId,
      description: 'The world this map belongs to, for a race\'s grade. Left out: "valley", neutral to every race.',
    }),
    regions: Type.Optional(
      Type.Array(
        Type.Object(
          {
            id: { ...WorldId, description: 'The region\'s name, unique on the map. Its weather is drawn per region.' },
            x: Int(0, 1023),
            y: Int(0, 1023),
            w: Int(1, 1024),
            h: Int(1, 1024),
            world: Type.Optional({ ...WorldId, description: "The world the region belongs to. Left out: the map's world." }),
            card: Type.Optional({ ...WorldId, description: 'The region card (`cards`) it weathers and sounds by. Left out: the map\'s own card.' }),
            title: Type.Optional({
              ...Name,
              description: 'The name the banner shows on the first entry (G63). Left out: the region still counts as found, under its id made readable.',
            }),
            underground: Type.Optional(
              Type.Literal(true, {
                description: 'Below the ground, reached through a portal: no sky over it (no weather, no sun, its card\'s night all day), and the chart draws it only once entered. Left out: open air.',
              }),
            ),
          },
          { additionalProperties: false },
        ),
        {
          maxItems: 32,
          description: 'Named rectangles of the map. A tile in none is the map\'s own region. The first region that holds a tile wins.',
        },
      ),
    ),
    card: Type.Optional({ ...WorldId, description: 'The region card (`cards`) of the tiles in no region. Left out: the kernel\'s fixed odds and the default beds.' }),
    cards: Type.Optional(
      Type.Array(RegionCard, { maxItems: 32, description: 'How each region of the map weathers and sounds (FIRST_MAP\'s table, one card a row).' }),
    ),
    slots: Type.Array(MapSlot),
  },
  { additionalProperties: false },
);

// ---------------------------------------------------------------- the open world's chunks (NEXT section 19 a)

/** One stamped place: a hand-made place (the boathouse, later a creator's) written over a chunk's generated ground at its spot (DECISIONS 2026-10-17; NEXT section 19). */
export const Stamp = Type.Object(
  {
    id: { ...Id, description: 'The place\'s id, unique on the chunk, so a quest or a check can name it.' },
    x: Int(0, 63, 'Left tile of the place inside the chunk.'),
    y: Int(0, 63, 'Top tile of the place inside the chunk.'),
    height: Type.Optional(
      Type.Integer({ minimum: 0, maximum: 9, default: 0, description: 'The level the place sits on (STYLE section 6). Absent: 0.' }),
    ),
    grounds: Type.Optional(
      Type.Array(Type.String({ pattern: '^.{1,64}$', description: 'A row of the place\'s own ground, in the shared legend\'s characters; every row the same length.' }), {
        minItems: 1,
        maxItems: 64,
        description: 'The place\'s hand-made ground, written over the chunk\'s ground at (x, y). Absent: the generated ground stays.',
      }),
    ),
    levels: Type.Optional(
      Type.Array(Type.String({ pattern: '^[0-9]{1,64}$', description: 'A row of level digits for the place\'s tiles, the same shape as the grounds (STYLE section 6).' }), {
        minItems: 1,
        maxItems: 64,
        description: 'The place\'s per-tile levels. Absent: every tile of the place sits at the stamp\'s height.',
      }),
    ),
    props: Type.Optional(
      Type.Array(Prop(63), {
        description: 'The place\'s props, in tiles inside the place: x and y counted from the stamp\'s (x, y).',
      }),
    ),
    slots: Type.Optional(
      Type.Array(Slot, {
        description: 'The place\'s slots (a keeper\'s npc, a building, an area inside it), x and y counted from the stamp\'s (x, y).',
      }),
    ),
  },
  { additionalProperties: false },
);

/** One world chunk: the 64 by 64 block the world is generated, stored and streamed in (OPEN_WORLD G50-G52; NEXT section 19 a). */
export const ChunkBody = Type.Object(
  {
    x: Type.Integer({ minimum: 0, maximum: 1023, multipleOf: 64, description: 'The chunk\'s top-left tile x in the world grid. A multiple of 64: chunks align to the grid\'s corner (G51).' }),
    y: Type.Integer({ minimum: 0, maximum: 1023, multipleOf: 64, description: 'The chunk\'s top-left tile y in the world grid. A multiple of 64 (G51).' }),
    grounds: Type.Array(Type.String({ pattern: '^.{64}$', description: 'A row of 64 ground tiles, in the shared legend\'s characters (G52).' }), {
      minItems: 64,
      maxItems: 64,
      description: 'The chunk\'s ground: 64 rows of 64 tiles. The world has one shared legend; a chunk carries none (G52).',
    }),
    levels: Type.Optional(
      Type.Array(Type.String({ pattern: '^[0-9]{64}$', description: 'A row of 64 level digits, one per tile (STYLE section 6).' }), {
        minItems: 64,
        maxItems: 64,
        description: 'The chunk\'s height layer: one digit 0 to 9 per tile, 64 rows like the grounds. Absent: every tile is level 0.',
      }),
    ),
    props: Type.Array(Prop(63), { description: 'The chunk\'s props, in chunk coordinates.' }),
    stamps: Type.Array(Stamp, { description: 'The hand-made places stamped onto the chunk.' }),
    spawns: Type.Optional(
      Type.Array(CreatureSpot(63), {
        maxItems: 64,
        description: 'The chunk\'s creature spots, in chunk coordinates, each of a kind the map\'s `creatures.kinds` names. The generator writes them (tools/src/gen); no client draws them yet. Absent: none.',
      }),
    ),
  },
  { additionalProperties: false },
);

export const SIGNATURE_STYLES = ['carved', 'painted', 'ink', 'gold', 'moss'] as const;
export const SIGNATURE_GLYPHS = ['none', 'leaf', 'star', 'sun', 'flower', 'key', 'wave'] as const;

export const CreatorBody = Type.Object(
  {
    name: { ...Name, description: 'How the game names you on signs and in the credits.' },
    role: Type.Optional(Type.String({ minLength: 1, maxLength: 40, description: 'A few words under your name, for example "Main developer".' })),
    signature: Type.Optional(
      Type.Object(
        {
          text: Type.String({ minLength: 1, maxLength: 24, description: 'The words of your signature, shown over your signs without a click.' }),
          style: Type.Union(SIGNATURE_STYLES.map((k) => Type.Literal(k)), {
            description: '"carved" (into stone), "painted" (on wood), "ink", "gold" (leaf) or "moss".',
          }),
          glyph: Type.Optional(Type.Union(SIGNATURE_GLYPHS.map((k) => Type.Literal(k)), { description: 'A small mark beside the words.' })),
        },
        { additionalProperties: false },
      ),
    ),
  },
  { additionalProperties: false },
);

// ---------------------------------------------------------------- a story: the generator's input (DECISIONS 2026-11-08)

/** The three worlds a land belongs to (DECISIONS 2026-10-22, decision 11): each has its own ground, trees, creatures and air. */
export const STORY_WORLDS = ['human', 'elf', 'undead'] as const;
/** The sides of a land a road may come in from. */
export const SIDES = ['n', 'e', 's', 'w'] as const;

/** The kinds of settlement a story may ask for, as the big games sort them: from a walled city to a lone tower. */
export const SETTLEMENT_KINDS = ['city', 'town', 'village', 'hamlet', 'farm', 'outpost', 'keep'] as const;

/** One settlement of a land: its kind, and how big within its kind. */
const Settlement = Type.Object(
  {
    kind: Type.Union(SETTLEMENT_KINDS.map((k) => Type.Literal(k)), {
      description:
        'What stands there: a city (walls and gates, a main street, districts of narrow streets), a town (a market square and streets, a wall perhaps), a village (houses round a square), a hamlet (a few houses), a farm (a house, a barn, fields), an outpost (a tower and a fence), a keep (a wall and a hall on a height).',
    }),
    size: Type.Optional(Int(1, 3, 'Within its kind: 1 small, 2 the usual, 3 huge. Left out: 2.')),
  },
  { additionalProperties: false },
);

/**
 * A story: what the owner tells the generator about a land, as data (the owner, 8.11: "I give it a story and it
 * makes a beautiful map"). The generator (tools/src/gen, `pnpm gen`) reads it and writes the land's chunks; the
 * same story gives the same land, always. The envelope's `description` holds the owner's words about the place.
 * Every number is an integer; the words name sets the generator knows, never a sprite.
 */
export const StoryBody = Type.Object(
  {
    seed: Type.String({ minLength: 1, maxLength: 60, description: 'The seed word: the same word gives the same land, always.' }),
    world: Type.Union(STORY_WORLDS.map((w) => Type.Literal(w)), { description: 'Whose land it is: its ground, trees, creatures and air.' }),
    origin: Type.Object(
      { cx: Int(0, 15), cy: Int(0, 15) },
      { additionalProperties: false, description: 'The land\'s top-left chunk in the world grid of 64-tile chunks (G51).' },
    ),
    size: Type.Object({ w: Int(1, 8), h: Int(1, 8) }, { additionalProperties: false, description: 'The land in chunks, wide and high.' }),
    forest: Int(0, 100, 'How much of the land is wood: 0 open meadow, 100 a wall of trees with few glades.'),
    relief: Int(0, 100, 'How much the ground rises: 0 flat, 100 terraces and crags everywhere.'),
    water: Int(0, 100, 'Lakes and streams: 0 none, 100 a wet land.'),
    caves: Int(0, 8, 'How many hidden doors the deep wood holds, each the way down to the land below.'),
    below: Type.Optional(
      Type.Object(
        { cx: Int(0, 15), cy: Int(0, 15) },
        {
          additionalProperties: false,
          description: 'The top-left chunk of the land below: the caves the doors lead down to, one chunk high and one wide per door up to the land\'s width, in a part of the grid no land above uses. Left out: the doors lead nowhere yet, so none is placed.',
        },
      ),
    ),
    entries: Type.Array(Type.Union(SIDES.map((s) => Type.Literal(s))), {
      minItems: 1,
      maxItems: 4,
      uniqueItems: true,
      description: 'The sides a road comes in from.',
    }),
    ruins: Type.Optional(Int(0, 6, 'Small ruins off the roads. Left out: 1.')),
    life: Type.Optional(Int(0, 100, 'How full of creatures the land is, as a share of the kinds\' caps: 0 empty, 100 at the cap. Left out: 25.')),
    settlements: Type.Optional(
      Type.Array(Settlement, {
        maxItems: 8,
        description:
          'The settlements of the land, the largest first: the first stands at the hub where the roads meet, the rest the generator places apart from it and joins by road. Each world builds them its own way (the owner, 8.11: varied, in many sizes, as the big games do; a human city huge in its own right, with great walls, old Dubrovnik). Left out: a clearing at the hub.',
      }),
    ),
  },
  { additionalProperties: false },
);

// ---------------------------------------------------------------- the envelope

const envelope = {
  $schema: Type.Optional(Type.String()),
  format: Type.Literal(FORMAT_VERSION, { description: 'Format version of this file.' }),
  id: Id,
  title: Name,
  creator: Type.String({ pattern: '^[a-z0-9_-]+$', maxLength: 39, description: 'GitHub handle, lowercase.' }),
  description: Type.Optional(Text),
  ai_tools: Type.Optional(
    Type.Array(Type.String({ minLength: 1, maxLength: 60 }), {
      maxItems: 8,
      description: 'AI tools used to make this file or its art. Required when any were used.',
    }),
  ),
  items: Type.Optional(Type.Array(ItemDef, { maxItems: 40 })),
  classes: Type.Optional(Type.Array(ClassDef, { maxItems: 10, description: 'Classes of your own, each under one base class.' })),
};

function record<T extends string, K extends string, B extends TSchema>(type: T, key: K, body: B) {
  const properties = { ...envelope, type: Type.Literal(type), ...({ [key]: body } as Record<K, B>) };
  return Type.Object(properties, { additionalProperties: false, $id: type });
}

export const ResourceFile = record('resource', 'node', ResourceBody);
/** A treasure file holds one dig spot (`dig`) or one searchable (`search`); the check refuses both or neither. */
export const TreasureFile = Type.Object(
  { ...envelope, type: Type.Literal('treasure'), dig: Type.Optional(TreasureBody), search: Type.Optional(SearchBody) },
  { additionalProperties: false, $id: 'treasure' },
);
export const RecipeFile = record('recipe', 'recipe', RecipeBody);
export const SetFile = record('set', 'set', WearSet);
export const TemplateFile = record('template', 'template', TemplateBody);
export const NpcFile = record('npc', 'npc', NpcBody);
export const QuestFile = record('quest', 'quest', QuestBody);
export const ExpeditionFile = record('expedition', 'expedition', ExpeditionBody);
export const PassageFile = record('passage', 'passage', PassageBody);
export const RestoreFile = record('restore', 'restore', RestoreBody);
export const CampFile = record('camp', 'camp', CampBody);
export const RaceFile = record('race', 'race', RaceBody);
export const CreatorFile = record('creator', 'profile', CreatorBody);
export const ReactionFile = record('reaction', 'reaction', ReactionBody);
export const ItemsFile = Type.Object({ ...envelope, type: Type.Literal('items') }, { additionalProperties: false });
// Core-only types: a creator file of these types is refused by the check.
export const ShopFile = record('shop', 'shop', ShopBody);
export const ProfessionFile = record('profession', 'profession', ProfessionBody);
export const ParamsFile = record('params', 'params', ParamsBody);
export const KitFile = record('kit', 'kit', KitBody);
export const MapFile = record('map', 'map', MapBody);
export const ChunkFile = record('chunk', 'chunk', ChunkBody);
export const PocketFile = record('pocket', 'pocket', PocketBody);
export const SchoolFile = record('school', 'school', SchoolBody);
/** A story file is core-only: the generator's input, never in the bundle (the chunks it writes are). */
export const StoryFile = record('story', 'story', StoryBody);

/**
 * What each drawn kind of a kit sounds like (docs/creators/SOUNDS.md). A kind is `<family>/<name>` with its drawings' variant and facing suffixes left off. A moment holds the name of a
 * sound the game plays for the kind, or `silent: <why>`; `silent` alone says it for the whole kind; `same` takes another kind's row. `pnpm check` holds every drawn kind to it.
 */
const SoundWord = Type.String({ minLength: 1, maxLength: 200, description: 'A sound the game plays for this kind (for example "sfx:pluck" or "fire"), or "silent: <why>".' });
const SoundKindKey = '^(creatures|props|items|tiles|moves|bodies|painted|rooms)/[a-z0-9_-]{1,64}$';
export const SoundRow = Type.Object(
  {
    lives: Type.Optional(SoundWord),
    moves: Type.Optional(SoundWord),
    acted: Type.Optional(SoundWord),
    falls: Type.Optional(SoundWord),
    silent: Type.Optional(Type.String({ minLength: 1, maxLength: 200, description: 'Why nothing about this kind makes a sound.' })),
    same: Type.Optional(Type.String({ pattern: SoundKindKey, description: 'Another kind whose row this one takes.' })),
  },
  { additionalProperties: false },
);
const SoundsBody = Type.Record(Type.String({ pattern: SoundKindKey }), SoundRow, { additionalProperties: false });
export const SoundsFile = record('sounds', 'sounds', SoundsBody);

export const CREATOR_TYPES = ['resource', 'treasure', 'recipe', 'template', 'npc', 'quest', 'expedition', 'passage', 'restore', 'camp', 'race', 'items', 'creator', 'reaction', 'set'] as const;
export const CORE_ONLY_TYPES = ['shop', 'profession', 'params', 'kit', 'map', 'pocket', 'school', 'story'] as const;

export const ExtensionFile = Type.Union([
  ResourceFile,
  TreasureFile,
  RecipeFile,
  TemplateFile,
  NpcFile,
  QuestFile,
  ExpeditionFile,
  PassageFile,
  RestoreFile,
  CampFile,
  RaceFile,
  ItemsFile,
  CreatorFile,
  ReactionFile,
  ShopFile,
  ProfessionFile,
  ParamsFile,
  KitFile,
  MapFile,
  PocketFile,
  SchoolFile,
  StoryFile,
  SoundsFile,
]);

export type ClipInfo = Static<typeof ClipBody>;
export type CreatureClipInfo = Static<typeof CreatureClipBody>;
export type ItemDef = Static<typeof ItemDef>;
export type ClassDef = Static<typeof ClassDef>;
export type WearSetDef = Static<typeof WearSet>;
export type ClassInput = Static<typeof ClassInput>;
export type BaseClassName = (typeof BASE_CLASSES)[number];
export type Stack = Static<typeof Stack>;
export type Output = Static<typeof Output>;
export type Find = Static<typeof Find>;
export type ResourceFile = Static<typeof ResourceFile>;
export type TreasureFile = Static<typeof TreasureFile>;
export type RecipeFile = Static<typeof RecipeFile>;
export type TemplateFile = Static<typeof TemplateFile>;
export type NpcFile = Static<typeof NpcFile>;
export type QuestFile = Static<typeof QuestFile>;
export type ExpeditionFile = Static<typeof ExpeditionFile>;
export type PassageFile = Static<typeof PassageFile>;
export type QuestStep = Static<typeof QuestStep>;
export type QuestType = (typeof QUEST_TYPES)[number];
export type RiddleAnswer = Static<typeof RiddleAnswer>;
export type RestoreFile = Static<typeof RestoreFile>;
export type CampFile = Static<typeof CampFile>;
export type RaceFile = Static<typeof RaceFile>;
export type PocketFile = Static<typeof PocketFile>;
export type ItemsFile = Static<typeof ItemsFile>;
export type CreatorFile = Static<typeof CreatorFile>;
export type CreatorProfile = Static<typeof CreatorBody>;
export type ReactionFile = Static<typeof ReactionFile>;
export type Reaction = Static<typeof ReactionBody>;
export type CueName = (typeof CUES)[number];
export type WeatherName = (typeof WEATHERS)[number];
export type ShopFile = Static<typeof ShopFile>;
export type ProfessionFile = Static<typeof ProfessionFile>;
export type ParamsFile = Static<typeof ParamsFile>;
export type ParamsBody = Static<typeof ParamsBody>;
export type KitFile = Static<typeof KitFile>;
export type MapFile = Static<typeof MapFile>;
export type ExtensionFile = Static<typeof ExtensionFile>;
export type Resource = Static<typeof ResourceBody>;
export type Treasure = Static<typeof TreasureBody>;
export type Search = Static<typeof SearchBody>;
export type SearchRow = Static<typeof SearchRow>;
export type Recipe = Static<typeof RecipeBody>;
export type Template = Static<typeof TemplateBody>;
export type Npc = Static<typeof NpcBody>;
export type WhenDef = Static<typeof When>;
export type RemarkDef = Static<typeof Remark>;
export type Quest = Static<typeof QuestBody>;
export type Expedition = Static<typeof ExpeditionBody>;
export type Passage = Static<typeof PassageBody>;
export type SeaEventDef = Static<typeof SeaEvent>;
export type SeaActDef = Static<typeof SeaAct>;
export type Restore = Static<typeof RestoreBody>;
export type Camp = Static<typeof CampBody>;
export type Race = Static<typeof RaceBody>;
export type Pocket = Static<typeof PocketBody>;
export type School = Static<typeof SchoolBody>;
export type SchoolNodeDef = Static<typeof SchoolNode>;
export type NodeSizeName = (typeof NODE_SIZES)[number];
export type TreeTint = (typeof TREE_TINTS)[number];
export type SchoolFile = Static<typeof SchoolFile>;
export type Story = Static<typeof StoryBody>;
export type StoryFile = Static<typeof StoryFile>;
export type SoundRow = Static<typeof SoundRow>;
export type SoundsFile = Static<typeof SoundsFile>;
export type StoryWorld = (typeof STORY_WORLDS)[number];
export type Side = (typeof SIDES)[number];
export type Profession = Static<typeof ProfessionBody>;
export type Shop = Static<typeof ShopBody>;
export type Kit = Static<typeof KitBody>;
export type Ramp = Static<typeof RampBody>;
export type RampPurpose = Static<typeof RampFor>;
export type GameMap = Static<typeof MapBody>;
export type RegionCardDef = Static<typeof RegionCard>;
export type AtmosphereDef = Static<typeof Atmosphere>;
export type ParticleKind = (typeof PARTICLE_KINDS)[number];
export type AmbienceBedName = (typeof AMBIENCE_BEDS)[number];
export type CreatureKindDef = Static<typeof CreatureKind>;
export type CreatureSpotDef = Static<ReturnType<typeof CreatureSpot>>;
export type SpotRank = (typeof SPOT_RANKS)[number];
export type SpotShape = (typeof SPOT_SHAPES)[number];
export type HuntDef = Static<typeof Hunt>;
export type BehaviourDef = Static<typeof Behaviour>;
export type ChunkFile = Static<typeof ChunkFile>;
export type Chunk = Static<typeof ChunkBody>;
export type Stamp = Static<typeof Stamp>;
export type EffectName = (typeof EFFECTS)[number];
export type WornEffectName = (typeof WORN_EFFECTS)[number];
export type WornSlotName = (typeof WORN_SLOTS)[number];
export type BodyEffectName = (typeof BODY_EFFECTS)[number];
export type WearDef = Static<typeof Wear>;
export type WeaponDef = Static<typeof Weapon>;
export type WeaponTempo = (typeof WEAPON_TEMPOS)[number];
export type WornAttrsDef = Static<typeof WornAttrs>;
export type WearReqDef = Static<typeof WearReq>;
export type Trait = (typeof TRAITS)[number];
export type Bind = (typeof BINDS)[number];
export type ToolKind = (typeof TOOL_KINDS)[number];
export type StationKind = (typeof STATIONS)[number];
export type RarityName = (typeof RARITIES)[number];

export const SCHEMAS = {
  extension: ExtensionFile,
  resource: ResourceFile,
  treasure: TreasureFile,
  recipe: RecipeFile,
  set: SetFile,
  template: TemplateFile,
  npc: NpcFile,
  quest: QuestFile,
  expedition: ExpeditionFile,
  passage: PassageFile,
  restore: RestoreFile,
  camp: CampFile,
  race: RaceFile,
  items: ItemsFile,
  creator: CreatorFile,
  reaction: ReactionFile,
  shop: ShopFile,
  profession: ProfessionFile,
  params: ParamsFile,
  kit: KitFile,
  map: MapFile,
  chunk: ChunkFile,
  pocket: PocketFile,
  school: SchoolFile,
  story: StoryFile,
  sounds: SoundsFile,
} as const;

export { validateFile, type SchemaIssue } from './validate';
