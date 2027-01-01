/**
 * How tall every object placed on a painted land is drawn (track #1553; the owner, 19.12: objects whose size makes no sense beside the figure).
 *
 * The scale is the figure's: `FIGURE_ART_H` (50 art px, DECISIONS 2026-12-16) is a person of 1.75 m, so a metre is 28.6 art px. A row names the thing's real height, the height it is drawn
 * at and where the number comes from. The rule (the manager, 19.12): over 0.5 m the drawn height is within 15% of life; at 0.5 m and under it is between life and twice life, so a small thing
 * still reads. The only way out of the band is the owner's own pick, named by its date. `checkObjectSizes` (in `pnpm check`) refuses a placed prop with no row, or a row outside its band with no pick.
 *
 * "Height" is the rows the drawing covers on the screen, so a thing seen from above (a fire ring, a pit, a heap) counts the depth of its top as the picture draws it.
 * A drawn variant (`_b`, `_c`, `_d`) takes its base's row, and a node's further drawing (`sprite_more`) its first one's: the callers ask nodedrawing.ts `familyOf` for that name. Read by the cast step (cast-scale.ts), which turns each height into the sprite's density.
 */
import { BODY_ART_PX, FIGURE_ART_H, KIT_ART_PX, TOWN_PERSON_HANDLES } from '../../../game/src/contact';

/** The figure's height in metres: the person every real height is measured against. */
export const FIGURE_M = 1.75;

/** Art pixels in one metre on a painted land. */
export const ART_PX_PER_M = FIGURE_ART_H / FIGURE_M;

/** At this real height and under, a thing is small: it may be drawn up to `SMALL_MAX` times life. */
export const SMALL_M = 0.5;
export const SMALL_MAX = 2;
/** Over `SMALL_M`: how far from life the drawn height may be, as a share of life. */
export const TALL_TOLERANCE = 0.15;
/** A drawing has whole rows, so a band's ends give half a row. */
export const HALF_ROW = 0.5;

export interface ObjectSize {
  /** the thing's real height, metres */
  m: number;
  /** the height it is drawn at, art px */
  art: number;
  /** where the real height comes from, and what else the number answers to */
  source: string;
  /** A thing that lies flat on the ground (a fire ring, a dig spot, a pit) is measured by its WIDTH, not by its drawn rows (the manager, 19.12 23:05): its real width in metres and the art px it is drawn across. The band then holds the width; `m` and `art` stay the height the cast step reads. */
  flat?: { m: number; art: number };
  /** the date of the owner's own pick of the drawn height (YYYY-MM-DD): such a row is not held to the band */
  pick?: string;
}

const TWIN = 'the size of its painted twin, which the owner kept smaller than life with the painting (DECISIONS 2026-11-30)';

export const OBJECT_SIZES: Readonly<Record<string, ObjectSize>> = {
  // trees: the painting's are smaller than life, so a real height is the tree's own and the pick is the painting's
  // the oak and the statue stand at a whole number of device px a sheet pixel at the 2K camera (x4): the oak at 1 art px a sheet pixel (its 104 rows), the statue at 3/4 (its 153 rows)
  'props/tree_oak': { m: 12, art: 104, pick: '2026-12-06', source: "a grown oak; the owner's pick 'B on 2K'" },
  'props/dead_tree': { m: 7, art: 95, pick: '2026-11-30', source: `a dead standing tree; ${TWIN}` },
  'props/young_tree': { m: 2.3, art: 67, source: 'a young tree a few years old' },
  'props/sapling': { m: 1.9, art: 55, source: "a sapling at a person's height" },
  // the pine's stages for the felling: the painting's grown dark pine stands 59 art px, and each stage is smaller than the next (the look lead, 24.12: a young one 0.65 to 0.7 of the grown)
  'props/young_pine': { m: 1.4, art: 40, source: 'a young pine at the chest' },
  'props/pine_sapling': { m: 0.9, art: 25, source: 'a pine a few years old, at the hip' },
  'props/pine_stump': { m: 0.5, art: 14, source: 'a slim pine cut at the knee' },
  // built and raised things
  'props/town_fire_low_cold': { m: 1.85, art: 52.8, pick: '2026-12-21', source: "the town's fire basket on its legs; the owner's still of 21.12" },
  'props/town_fire_low_base': { m: 1.83, art: 52.4, pick: '2026-12-21', source: 'the same basket with its coals, at the same factor' },
  'props/lantern_post': { m: 2.7, art: 78, pick: '2026-11-29', source: "a lane's lamp post; the owner's own cut" },
  'props/lantern_post_stone': { m: 2.7, art: 78, source: "a stone pillar with its fire bowl, as tall as the lane's lamp post (DECISIONS 2026-10-23: about 1.6 characters)" },
  'props/sign': { m: 1.2, art: 32, pick: '2026-11-29', source: "a low signboard on a post; the owner's own cut, kept for a creator's slot sign (SIGN_SPRITE in world.ts)" },
  'props/sign_town': { m: 1.7, art: 48, source: 'the town sign at the entrance, post and arm, drawn as cut (1 sheet px = 1 art px; the same size it had before this table)' },
  'props/sign_town_board': { m: 0.6, art: 17, source: "the town sign's board on its two hooks, on the post's own frame (1 sheet px = 1 art px)" },
  'props/sign_hanging': { m: 2.5, art: 73, source: 'a hanging sign, cut from the plate at its own size (1 painted px = 1 art px)' },
  'props/sign_hanging_r': { m: 2.5, art: 73, source: 'the hanging sign, mirrored' },
  'props/standing_stone': { m: 2, art: 60, pick: '2026-12-20', source: 'a standing stone a little over a person; the owner picked 60 rows from 75, 60 and 40 at 1:1 (20.12, DECISIONS 2026-12-20)' },
  'props/broken_statue': { m: 3, art: 114.75, pick: '2026-12-06', source: "a statue on its plinth, broken; the owner's pick 'B on 2K'" },
  'props/shelf': { m: 1.5, art: 43, source: 'a free-standing shelf at chest to eye height' },
  'props/chest': { m: 0.7, art: 20, source: 'a travelling chest, its lid seen from above' },
  // bushes: the fruiting bush stands at the height of its emptied twin (the owner, 06.12: "the round bush with the red fruit is too big")
  'props/bush_berry': { m: 1.2, art: 36, pick: '2026-12-06', source: 'a berry bush at the waist' },
  'props/bush_empty': { m: 1.2, art: 36, pick: '2026-12-06', source: 'the berry bush, picked' },
  'props/fig_tree': { m: 2.8, art: 80, source: 'a fig kept low for picking, its crown over a head (1 sheet px = 1 art px)' },
  'props/fig_tree_empty': { m: 2.8, art: 80, source: 'the fig tree, picked' },
  // rocks and heaps
  'props/rock_mossy': { m: 1.1, art: 32, source: 'a boulder at the waist' },
  'props/rock_small': { m: 1, art: 30, source: 'a low boulder' },
  'props/rock_stones': { m: 1, art: 30, source: 'a heap of quarried stones' },
  'props/rubble': { m: 1.2, art: 34, source: 'a heap of fallen masonry, two tiles long' },
  'props/pebbles': { m: 0.14, art: 8, source: 'stones of a fist, scattered' },
  // wood on the ground
  'props/stump': { m: 0.5, art: 19, source: 'an oak cut at the knee' },
  'props/oak_stump': { m: 0.8, art: 26, source: "the grown oak's own foot, cut over its roots: the roots' depth on the ground counts (1 sheet px = 1 art px)" },
  'props/log_fallen': { m: 0.5, art: 28, source: "a felled trunk's thickness" },
  'props/log_mossy': { m: 0.5, art: 28, source: 'an old hollow trunk, its thickness' },
  'props/fallen_branches': { m: 0.4, art: 17, source: 'a knee-high heap of sticks' },
  // what is dug or burnt
  // a fire ring lies flat: measured by its width, which is the painting's own ring (51 art px, 1.8 m), so the built fire covers the painted one (the manager, 19.12 23:05)
  'props/campfire_lit': { m: 0.9, art: 25, flat: { m: 1.8, art: 51 }, source: 'a ring of stones 1.8 m across with its wood and flame, as wide as the painted ring' },
  'props/campfire_unlit': { m: 0.7, art: 19, flat: { m: 1.8, art: 51 }, source: 'the same ring with no flame: as wide as the burning one' },
  'props/burnt_heap': { m: 0.2, art: 15, flat: { m: 1.3, art: 36 }, source: 'the ash of one fire, as wide as the black logs it lay under' },
  'props/burnt_thin': { m: 0.05, art: 9, flat: { m: 1.1, art: 30 }, source: 'the same ash after the wind' },
  'props/burnt_patch': { m: 0.01, art: 8, flat: { m: 1.2, art: 34 }, source: 'the scorched earth under it' },
  'props/dig_spot': { m: 0.3, art: 11, source: 'a low mound of turned earth' },
  'props/hazard_pit': { m: 0.8, art: 23, flat: { m: 1.4, art: 45 }, source: 'a pit a person falls into, its mouth 1.4 m across' },
  // plants
  'props/reeds': { m: 1.8, art: 51, source: 'common reed at the water, a little over a person' },
  'props/grass_tall': { m: 1, art: 31, source: 'meadow grass at the waist' },
  'props/herb_plant': { m: 0.4, art: 22, source: 'a leafy herb at the knee' },
  'props/flowers': { m: 0.4, art: 19, source: 'meadow flowers' },
  'props/flowers_white': { m: 0.4, art: 22, source: 'meadow flowers; placed nowhere, so it keeps its old picture (the manager, 19.12)' },
  'props/flowers_blue': { m: 0.4, art: 22, source: 'meadow flowers' },
  // four berries 12 across and 11 deep, three 11 by 10: each stands at one art px a sheet pixel, so the variant has its own row
  'props/berries_fallen': { m: 0.2, art: 11, source: 'a handful of berries fallen under a bush, the depth of the scatter as seen from above' },
  'props/berries_fallen_b': { m: 0.2, art: 10, source: 'the same, three berries' },
  'props/mushroom_patch': { m: 0.16, art: 8, source: 'a patch of forest mushrooms, at most 9 (the manager, 19.12)' },
  'props/mushrooms_small': { m: 0.15, art: 8, source: 'a single forest mushroom and its small one' },
  'props/glow_mushrooms': { m: 0.16, art: 9, source: 'a cluster of forest mushrooms' },
};

/** A town person's height: picked on 07.12 at a kit factor of 3/4 (hub card people-town-0712b), carried by the kit's factor and the body's (`BODY_ART_PX`, 16.12) so the person keeps their size beside the figure. */
const townPerson = (pickedAtThreeQuarters: number): number => (pickedAtThreeQuarters * KIT_ART_PX * BODY_ART_PX) / (3 / 4);

/**
 * The people who play sheets of their own (game/src/townsfolk.ts) stand at the height they were picked at, through ONE factor each: that height over the rows of their idle drawing
 * (soles to crown, the standing frame of their idle front, measured on the packed sheets), so an arm raised in an action does not shrink them the way a height cut to the tallest drawing of its
 * sheet would. Maru stands as the elder he replaces (46, through `townPerson`) and Pell as the trader (50); Wenna is 47 art px (the owner's pick of look C, DECISIONS 2026-12-20) and Ketil 50
 * (the player's own height: no still of his to match, so open for the owner). Without a row here a sheet of the kit shows one sheet px as one art px, a 65 row person 65 art px tall, a quarter
 * above the player (50). Each sheet's cell has the soles on its bottom row. The handles are contact.ts `TOWN_PERSON_HANDLES`.
 */
export const TOWN_PEOPLE: Readonly<Record<(typeof TOWN_PERSON_HANDLES)[number], { height: number; rows: number }>> = {
  maru: { height: townPerson(46), rows: 65 },
  wenna: { height: 47, rows: 65 },
  ketil: { height: 50, rows: 65 },
  pell: { height: townPerson(50), rows: 96 },
};

/** A sheet still cut at other rows than its person's idle, by its path: Pell's walk keeps the first cut (66 rows) until the walks are drawn again. */
const OWN_ROWS: Readonly<Record<string, number>> = { 'chars/pell_walk_left': 66 };

/** Art px a sheet px of a town person's own sheet stands at, or undefined for any other path. */
export function townPersonFactor(path: string): number | undefined {
  const who = /^chars\/([a-z]+)_/.exec(path)?.[1];
  const row = who === undefined ? undefined : (TOWN_PEOPLE as Readonly<Record<string, { height: number; rows: number } | undefined>>)[who];
  return row === undefined ? undefined : row.height / (OWN_ROWS[path] ?? row.rows);
}

/**
 * The height in art pixels the opaque drawing of each hand-set object stands at, by its path in the kit; a path left out follows the kit's factor. The painting is not reduced, so these do not
 * follow the figure's reductions by themselves: the table above answers to her height through its band.
 */
export const CAST_OBJECT_ART_H: Readonly<Record<string, number>> = {
  ...Object.fromEntries(Object.entries(OBJECT_SIZES).map(([path, s]) => [path, s.art])),
  // the basket's flames (#1636), at one factor (0.34 art px a sheet px), so a frame swap keeps the foot and the size
  'props/flame_licking_a': 31.96,
  'props/flame_licking_b': 29.92,
  'props/flame_licking_c': 23.8,
  // the oak's further kinds of root and their stumps, at the first one's 1 art px a sheet px: crown and trunk are the same drawing, so a longer root adds rows and makes no smaller tree
  'props/tree_oak_b': 111,
  'props/tree_oak_c': 110,
  'props/tree_oak_d': 111,
  'props/tree_oak_e': 111,
  'props/tree_oak_f': 109,
  'props/tree_oak_g': 107,
  'props/oak_stump_b': 33,
  'props/oak_stump_c': 32,
  'props/oak_stump_d': 33,
  'props/oak_stump_e': 33,
  'props/oak_stump_f': 31,
  'props/oak_stump_g': 29,
  // the town's people (the owner's pick of 07.12, hub card people-town-0712b): the trader as tall as an adult, the elder an old man a little shorter (88 rows to 96); the figure's edge is drawn round each on a painted land
  'chars/elder': townPerson(46),
  'chars/elder_blink': townPerson(46),
  'chars/trader': townPerson(50),
  'chars/trader_blink': townPerson(50),
};

/** "props/herb_plant_b" -> "props/herb_plant": a drawn variant takes its base's row unless it has its own. */
const basePath = (path: string): string => path.replace(/_[b-d]$/, '');

/** The row of a prop by its path in the kit, its base's for a drawn variant. */
export const sizeOf = (path: string, table: Readonly<Record<string, ObjectSize>> = OBJECT_SIZES): ObjectSize | undefined => table[path] ?? table[basePath(path)];

/** The height a hand-set object is drawn at (`props/sign`, or a drawn variant of a row), or undefined for one that follows the kit's factor. */
export const artHeightOf = (path: string): number | undefined => CAST_OBJECT_ART_H[path] ?? CAST_OBJECT_ART_H[basePath(path)];

/** The drawn heights (art px) a thing of this real height may have. */
export function bandOf(m: number): [number, number] {
  const life = m * ART_PX_PER_M;
  return m <= SMALL_M ? [life, life * SMALL_MAX] : [life * (1 - TALL_TOLERANCE), life * (1 + TALL_TOLERANCE)];
}

/** What is wrong with one prop's size, or undefined. */
export function sizeProblem(path: string, table: Readonly<Record<string, ObjectSize>> = OBJECT_SIZES): string | undefined {
  const row = sizeOf(path, table);
  if (!row) {
    return `is placed on a painted land and has no row in OBJECT_SIZES (tools/src/kit/object-sizes.ts): give it its real height in metres and the art px it is drawn at (${ART_PX_PER_M.toFixed(1)} a metre beside the figure)`;
  }
  if (row.pick !== undefined) return /^20\d\d-\d\d-\d\d$/.test(row.pick) ? undefined : `names an owner's pick with no date: "${row.pick}"`;
  const { m, art } = row.flat ?? row;
  const side = row.flat ? 'wide' : 'tall';
  const [lo, hi] = bandOf(m);
  if (art >= lo - HALF_ROW && art <= hi + HALF_ROW) return undefined;
  return `is drawn ${art} art px ${side} (${(art / FIGURE_ART_H).toFixed(2)} of the figure); ${m} m beside the figure is ${lo.toFixed(0)} to ${hi.toFixed(0)}. Change its row in OBJECT_SIZES (tools/src/kit/object-sizes.ts); only the owner's own pick, with its date, stands outside the band`;
}
