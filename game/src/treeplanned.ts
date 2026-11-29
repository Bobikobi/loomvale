/**
 * What the skill tree screen draws of the tree that is not built yet. DISPLAY ONLY: no rule, no price and no kernel code reads it, and
 * it moves into content when the schools it names are built (public #920, the manager's ruling of 28.11).
 *
 * The built share of a school is counted from its own file (`SchoolDef.nodes`); only the size it grows to is declared here.
 */

/**
 * The nodes a school holds at the first full catalogue: a main line of 12, three race corners, two branches of 8 and one crown
 * (docs/design/PROGRESSION.md 4.3: 12 + 3 + 2 * 8 + 1 = 32). `params.growth.nodes_max` is 20 today; the screen draws 32 as the design's
 * size and does not change that parameter.
 */
export const SCHOOL_NODES = 32;

/**
 * The three combat spokes the tree screen draws closed (PROGRESSION 4.2: Strike, Aim and Guard wait for combat, G35). They are not
 * schools yet, so they carry a name and nothing else.
 */
export const COMBAT_SPOKES: readonly { id: string; name: string }[] = [
  { id: 'strike', name: 'Strike' },
  { id: 'aim', name: 'Aim' },
  { id: 'guard', name: 'Guard' },
];
