/**
 * What kind of thing a drawing is, for the sound table (docs/creators/SOUNDS.md): a kind is `<family>/<name>`, and every drawing of one thing
 * (its variants, its facings, its sheets) is one kind. A creature is its creature, a body's clip is both its body and its move.
 */

export interface SoundSprite {
  clip?: { race: string; verb: string };
  creature_clip?: { creature: string };
  still_of?: string;
}

export const MOMENTS = ['lives', 'moves', 'acted', 'falls'] as const;
export type Moment = (typeof MOMENTS)[number];

/** The id without its creator: `core/roe` -> `roe`. */
const local = (id: string): string => id.slice(id.indexOf('/') + 1);

/** A prop's drawings differ by a letter or a number (`bush_berry_c`, `torch_flame_18`). */
const PROP_VARIANT = /(_[a-d]|_\d+)+$/;
/** A tile's differ by a number or a side (`grass_2`, `bank_e`, `bridge_north`). */
const TILE_VARIANT = /(_\d+|_(n|e|s|w|north|south))+$/;

/** A body's sheet that walks: `human_down`, `elf_w_left`, `human_reed-walker_up`, `pell_walk_left`. */
const WALK_SHEET = /^[^_]+(_w|_[a-z]+-[a-z]+)?_(down|up|left)$|_walk_/;

/** The kinds a sprite of a kit is (its name is `<folder>/<stem>`). */
export function kindsOfSprite(name: string, s: SoundSprite): string[] {
  const cut = name.indexOf('/');
  const folder = name.slice(0, cut);
  const stem = name.slice(cut + 1);
  if (s.creature_clip) return [`creatures/${local(s.creature_clip.creature)}`];
  if (s.still_of !== undefined) return [`creatures/${local(s.still_of)}`];
  if (s.clip) return [`bodies/${local(s.clip.race)}`, `moves/${s.clip.verb}`];
  if (folder === 'chars') return [`bodies/${stem.split('_')[0]!}`];
  if (folder === 'items') return [`items/${stem}`];
  if (folder === 'tiles') return [`tiles/${stem.replace(TILE_VARIANT, '')}`];
  if (folder === 'creatures') return [`creatures/${stem.replace(PROP_VARIANT, '')}`];
  return [`props/${stem.replace(PROP_VARIANT, '')}`];
}

/** Whether a sprite is a sheet on which a body walks. */
export const isWalkSheet = (name: string, s: SoundSprite): boolean => !s.clip && name.startsWith('chars/') && WALK_SHEET.test(name.slice('chars/'.length));

/** A room object's kind: `herb_bunch_b` and `candle:low_wall` are `herb_bunch` and `candle`. */
export const roomKind = (id: string): string => `rooms/${id.replace(/:.*$/, '').replace(/_[a-d]$/, '')}`;
