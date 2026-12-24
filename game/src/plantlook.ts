import { hash } from './richground';

/**
 * How one tuft of tall grass stands, fixed by its tile: a random flip, a few pixels off the tile's middle, and a lean that
 * is the wind's - one dominant way with a small spread, not a spray. The bank's tufts were one sprite on one tile in a row
 * (the owner, 31.10: "too orderly, in a row, and lacking direction"). Pure; the sprites keep their art.
 */
export interface PlantLook {
  flip: boolean;
  /** degrees, clockwise: a positive angle leans the top to the right (east, the way the river's wind blows) */
  angle: number;
  /** art pixels from the tile's middle and from its foot */
  dx: number;
  dy: number;
}

/** The names that stand as tufts. */
export const TUFTS: readonly string[] = ['grass_tall', 'grass_tall_b', 'grass_tall_c'];
/** The dominant lean, in degrees, and how far a tuft strays from it. */
export const LEAN = 8;
export const LEAN_SPREAD = 4;

export function plantLook(x: number, y: number): PlantLook {
  const h = hash(x * 7 + 3, y * 13 + 5);
  const spread = ((h >>> 3) % 7) - 3; // -3..3
  return {
    flip: (h & 1) === 1,
    angle: LEAN + (spread * LEAN_SPREAD) / 3,
    dx: ((h >>> 8) % 25) - 12,
    dy: ((h >>> 14) % 7) - 3,
  };
}

/** A tuft's look beside solid things: a shift toward one goes the other way, so the thing's picture never hides the tuft (a cover the player could not see). */
export function tuftLook(x: number, y: number, solid: (x: number, y: number) => boolean): PlantLook {
  const look = plantLook(x, y);
  return look.dx !== 0 && solid(x + Math.sign(look.dx), y) ? { ...look, dx: -look.dx } : look;
}

/**
 * The natural things that may stand either way round: their art has no lit side (the left half and the right half of the drawn sprite differ by less than
 * 7.5 of 255 in mean luminance). Signs, buildings and anything with text or a meaningful side are not here.
 */
export const MIRRORED: readonly string[] = [
  'dead_tree', 'rock_stones', 'log_mossy',
  'mushroom_patch', 'mushrooms_small', 'glow_mushrooms',
];
/**
 * The natural things drawn lit from the left (the left half brighter by 7.5 to 46 of 255): the valley's sun is on the left, so these never stand mirrored.
 * A mirrored one showed its light on the right and its shade on the left, the opposite of the painted land and of the shadow the cast layer throws (the owner, 06.12:
 * "the trees in the picture have a reversed shadow", "the right side looks shaded, like another sun direction").
 */
export const LIT_LEFT: readonly string[] = [
  'tree_oak', 'young_tree', 'sapling', 'stump',
  'bush_berry', 'bush_berry_b', 'bush_berry_c', 'bush_empty',
  'fig_tree', 'fig_tree_b', 'fig_tree_c', 'fig_tree_empty', 'fig_tree_empty_b', 'fig_tree_empty_c',
  'rock_mossy', 'log_fallen',
];
/** The natural things drawn lit from the right (by 8.3): they always stand mirrored, so their light is on the left too. */
export const LIT_RIGHT: readonly string[] = ['rock_small'];

/**
 * The picture each node a reaction makes appear is drawn with, by slot id: its sprite's drawn variants (`_b`, `_c`, `_d`, those the kit holds) dealt in turn over the slots that
 * share the sprite, in the bundle's order, so two neighbours are never the same drawing. The same for every player and every reload. Only the drawing changes.
 */
export function appearPictures(slots: Iterable<{ id: string; def: { sprite: string } }>, has: (ref: string) => boolean): Map<string, string> {
  const out = new Map<string, string>();
  const dealt = new Map<string, number>();
  for (const { id, def } of slots) {
    const drawn = [def.sprite, ...['_b', '_c', '_d'].map((v) => def.sprite + v).filter(has)];
    const n = dealt.get(def.sprite) ?? 0;
    dealt.set(def.sprite, n + 1);
    out.set(id, drawn[n % drawn.length]!);
  }
  return out;
}

/** Which way a picture's light falls, as the lists above have it; undefined for one they do not name. */
export const litSide = (name: string): 'left' | 'right' | 'none' | undefined =>
  LIT_LEFT.includes(name) ? 'left' : LIT_RIGHT.includes(name) ? 'right' : MIRRORED.includes(name) ? 'none' : undefined;

/** Whether the thing of this name on this tile is drawn mirrored, fixed by the tile: the same for every player and every reload. Only the drawing changes. */
export function mirroredAt(name: string, x: number, y: number): boolean {
  if (LIT_LEFT.includes(name)) return false;
  if (LIT_RIGHT.includes(name)) return true;
  return MIRRORED.includes(name) && ((hash(x * 9 + 7, y * 9 + 9) >>> 8) & 1) === 1;
}
