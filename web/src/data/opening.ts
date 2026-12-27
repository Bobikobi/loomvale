/**
 * The opening as the site tells it, in one place: the first things a new player does, each tied to the record of
 * content/ that makes it true. The home page's description, its structured data and the living window's alt text are
 * built from these words, and web/test/opening.test.ts reads the records: when the opening changes, it fails here.
 */

/** The first work: a tree of this resource, felled with the axe the wake pocket gives. */
export const FIRST_WORK = { resource: 'core/oak-trees', tool: 'axe', words: 'fell your first tree' } as const;

/** What the tree is for: the camp part this quest asks the player to build. */
export const FIRST_FIRE = { quest: 'core/first-fire', camp: 'core/campfire', words: 'build a fire across the river' } as const;

/** The slot of the bridge between the two. It is whole from the start, so nothing on the site mends it. */
export const BRIDGE_SLOT = 'core/old-bridge';

/** The opening in one clause, for a sentence that begins with "Wake by the river". */
export const OPENING = `wake by the river, ${FIRST_WORK.words} and ${FIRST_FIRE.words}`;

/** What the living window plays (tools/src/site/scene.ts draws it, web/src/styles/scene.css moves it). */
export const SCENE_ALT = 'The river crossing from the game: a player fells the first tree, walks over the old bridge and builds a fire on the far bank';
