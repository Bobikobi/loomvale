/**
 * Scale, the floors of NATURE section 1 and STYLE 1b, worked out without the disk so it can be
 * tested: which kind a sprite is by its name, the height in characters that kind may not fall
 * under, and what the check says about a sprite's `scale`.
 *
 * A number is a floor and the size of the common one; bigger is open (STYLE 1b). Where a page
 * gives a range, the floor is its low end; where STYLE 1b picked one number on the owner's look
 * (20.10), that number rules.
 */

/** One kind of thing with a floor, and the words of a sprite's name that make a sprite that kind. */
export type ScaleKind = {
  kind: string;
  floor: number;
  /** The top of a range where NATURE gives one (a door 1.3 to 1.5); left out, bigger is open. Read by `pnpm art:scale`, not by the check. */
  ceil?: number;
  words: readonly (readonly string[])[];
  /** Words in the name that take it out of this kind ("door_mat" is a mat, not a door). */
  not?: readonly string[];
};

/**
 * The kinds, most specific first: the first whose words all stand in the sprite's name wins, so
 * "young_tree" is a young tree before it is a tree. Words are the name's last part split on "_"
 * and "-". A kind with no `scale` on the sprite says nothing; the floors only hold a declared size.
 */
export const SCALE_KINDS: readonly ScaleKind[] = [
  // people (STYLE 1b, the owner's pick of 20.10; NATURE 1)
  { kind: 'child', floor: 0.65, ceil: 0.7, words: [['child'], ['kid']] },
  { kind: 'elder', floor: 0.9, words: [['elder']] },
  // animals (STYLE 1b where picked, NATURE 1 for the rest)
  { kind: 'bird', floor: 0.1, ceil: 0.15, words: [['bird'], ['sparrow'], ['crow']] },
  { kind: 'fish', floor: 0.1, ceil: 0.3, words: [['fish']] },
  { kind: 'hen', floor: 0.25, words: [['hen'], ['hare'], ['cat']] },
  { kind: 'dog', floor: 0.45, ceil: 0.5, words: [['dog']] },
  { kind: 'fox', floor: 0.4, ceil: 0.5, words: [['fox']] },
  { kind: 'sheep', floor: 0.5, words: [['sheep'], ['goat'], ['pig']] },
  { kind: 'wolf', floor: 0.55, words: [['wolf']] },
  { kind: 'deer', floor: 0.9, words: [['deer']] },
  { kind: 'bear', floor: 1, words: [['bear']] },
  { kind: 'cow', floor: 1.1, ceil: 1.4, words: [['cow'], ['ox']] },
  { kind: 'horse', floor: 1.25, words: [['horse']] },
  // trees and plants (STYLE 1b; pines and palms NATURE 1)
  // a sapling is no young tree: it reaches a person's height, no more (NATURE 1 gives it no row; the owner may set it)
  { kind: 'sapling', floor: 1, words: [['sapling']], not: ['pine'] },
  { kind: 'young tree', floor: 2, words: [['young', 'tree']] },
  { kind: 'dead tree', floor: 2.5, words: [['dead', 'tree']] },
  // a pine on its way up and a pine's stump are no grown pine: object-sizes.ts holds their heights, beside the painting's own small pines; a cut end is a part of a trunk, as wide as the trunk it lies on
  { kind: 'pine', floor: 4, ceil: 5, words: [['pine'], ['fir']], not: ['young', 'sapling', 'stump', 'cut'] },
  { kind: 'palm', floor: 3, ceil: 4, words: [['palm'], ['cypress']] },
  // the glade fig is a tree to the owner (31.10: "the fig tree is the size of the character"), and a small one: a fig kept low for picking is 2.8 m,
  // which the size table of 19.12 (object-sizes.ts, newer than the grown tree's floor) draws at 80 art px, 1.6 of today's figure of 50. A floor here is
  // in another unit, the sheet's rows over the adult sheet's (about 67): 80 rows read 1.19, the oak's 104 read 1.55.
  { kind: 'small fruit tree', floor: 1.2, words: [['fig', 'bush'], ['fig', 'tree']] },
  { kind: 'oak', floor: 3, words: [['oak'], ['tree']], not: ['cut', 'stump'] },
  { kind: 'bush', floor: 0.5, words: [['bush']] },
  { kind: 'tall grass', floor: 0.25, words: [['grass'], ['reeds'], ['flowers']] },
  // built things (STYLE 1b; towers and doors NATURE 1)
  { kind: 'tower', floor: 6, ceil: 10, words: [['tower'], ['church'], ['keep']] },
  { kind: 'house', floor: 3, words: [['house']] },
  { kind: 'door', floor: 1.3, ceil: 1.5, words: [['door']], not: ['mat'] },
  { kind: 'market stall', floor: 2, words: [['stall']] },
  { kind: 'street lamp', floor: 2, words: [['lantern', 'post'], ['lamp']] },
  { kind: 'standing stone', floor: 1.5, words: [['standing', 'stone'], ['pillar'], ['totem'], ['statue']], not: ['head'] },
  { kind: 'boulder', floor: 0.5, ceil: 1.5, words: [['boulder']] },
];

/** The groups that are not seen standing in the world: seamless ground and inventory icons. */
export const NOT_WORLD: readonly string[] = ['tiles', 'items'];

/** Sprites that are fully transparent on purpose, markers a map names for a rule and the picture draws: no ink, so no height to declare or to hold to a floor (`props/crossing_mark`, the steps and ramps of the painted valley). */
export const INKLESS: readonly string[] = ['props/crossing_mark'];

/** The bodies the painted valley's air flies (a butterfly, a leaf): drawn at their own size, which `BODY_MAX_SHARE` holds to her height (game/src/air-core.ts); a speck's height is under the schema's floor of 0.1 characters, so no scale is declared. */
export const AIR_BODIES: readonly string[] = ['props/air_butterfly', 'props/air_leaf'];

/** A character sprite that is no child and no elder is an adult, the measure (NATURE 1). */
export const ADULT: ScaleKind = { kind: 'adult', floor: 1, words: [] };

/** The group a creature's sprites live in. No kit has one yet; the first creature kit opens it. */
export const CREATURE_GROUP = 'creatures';

/** A drawn height this much under its floor is still in range: art is drawn by hand and a pixel is 1.4% of a character (owner's manager, 31.10). */
export const SCALE_TOLERANCE = 0.1;

/** The lowest height that passes for a floor: the floor less the tolerance. */
export const passes = (floor: number): number => floor * (1 - SCALE_TOLERANCE);

/** The kind a sprite is by its name, or undefined when no floor speaks for it. */
export function scaleKindOf(name: string): ScaleKind | undefined {
  const [group = '', ...rest] = name.split('/');
  const words = new Set((rest.at(-1) ?? '').split(/[_-]/));
  const found = SCALE_KINDS.find((k) => k.words.some((all) => all.every((w) => words.has(w))) && !k.not?.some((w) => words.has(w)));
  if (found) return found;
  return group === 'chars' ? ADULT : undefined;
}

/**
 * What the check says about one sprite's `scale`, as warnings (NATURE 7): a height under its kind's
 * floor, and a world sprite (anything outside `tiles/` and `items/`) with no height at all. A creature is exempt from the floors - a monster
 * declares its own grade (NATURE section 1) - so it owes the height and nothing more. NATURE 1 asks
 * for one decimal, but STYLE 1b's picks (a dog at 0.45, a child at 0.65, a horse at 1.25) carry two,
 * so the check reads the number as given. A clip sheet (`clip` on the sprite, #742) owes no floor: it shows at its fit as tall as
 * its race's walk, and that walk is the sprite the floor holds. Its `scale` is still declared, measured at its fit.
 */
export function scaleProblems(name: string, scale: number | undefined, isClip = false): string[] {
  if (isClip) return [];
  if (name.startsWith(`${CREATURE_GROUP}/`)) {
    return scale === undefined
      ? ['a creature declares its "scale", its height in characters (NATURE section 1)']
      : [];
  }
  if (scale === undefined) {
    if (INKLESS.includes(name) || AIR_BODIES.includes(name)) return [];
    // Every sprite a player sees in the world declares its drawn height, so the floors hold all of them
    // (the scale audit, 31.10); ground and inventory icons have no height to hold.
    return NOT_WORLD.includes(name.split('/')[0] ?? '') ? [] : ['declare "scale", the sprite\'s drawn height in characters: `pnpm art:scale --declare` measures and writes it'];
  }
  const kind = scaleKindOf(name);
  return kind && scale < passes(kind.floor)
    ? [`scale ${scale} is under the floor for ${kind.kind}, ${kind.floor} characters (NATURE section 1, STYLE 1b; a tenth under still passes); bigger is open`]
    : [];
}
