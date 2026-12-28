/**
 * How far every sound of the world carries: the one table (docs/design/SOUND.md section 1.4). A sound is whole up to `whole` tiles, then half as loud for each doubling of the distance, fades out over
 * the last third and is gone at `gone`; its highs go little by little on the way. Whoever makes it, a sound has the row of what it is: another player's axe is an axe. Pure numbers, all in this block.
 */
import type { Area } from './areas';
import type { SfxId } from './sfx';

export interface SoundRow {
  whole: number;
  gone: number;
  /** why it stands where it does among its neighbours */
  why: string;
  /** the areas it lives in, for a voice that is not heard from all of them */
  areas?: readonly Area[];
  /** what a house leaves of it, when it is made outside and she is in a room */
  inside: InsideRow;
}

/**
 * What the walls and the roof leave of a sound made outside: `dull`, it comes in quieter and without its highs, from as far as it carries; `near`, the same, but only from the roof or beside the
 * walls (`HOUSE_NEAR`), and farther off it is not heard; `shut`, it is not heard; `same`, no wall stands between, for it is in the room or in no place.
 */
export type Inside = 'dull' | 'near' | 'shut' | 'same';
/** The rule of a sound, and why. */
export type InsideRow = readonly [Inside, string];

/** Tiles, the loudest first. */
export const DISTANCES = {
  bell: { whole: 8, gone: 60, why: 'rung to call a valley', inside: ['dull', 'loud enough for any wall'] },
  howl: { whole: 6, gone: 40, why: 'made to carry at night', inside: ['dull', 'loud enough for any wall'] },
  fall: { whole: 5, gone: 30, why: 'a tree or stone gives', inside: ['dull', 'a tree down shakes walls'] },
  work: { whole: 4, gone: 24, why: 'iron on wood or stone', inside: ['dull', 'iron rings through a wall'] },
  threat: { whole: 4, gone: 24, why: 'a warning, kept as was', inside: ['near', 'a growl at the door'] },
  roe: { whole: 4, gone: 28, why: 'a fawn, thin and shrill', inside: ['near', 'thin, lost past the yard'] },
  owl: { whole: 4, gone: 26, areas: ['wood', 'meadow', 'ruins'], why: 'a hoot over quiet night', inside: ['dull', 'the night is quiet enough'] },
  crow: { whole: 3, gone: 22, why: 'a harsh, loud caw', inside: ['near', 'heard on the roof'] },
  woodpecker: { whole: 3, gone: 20, areas: ['wood'], why: 'a beak on hollow wood', inside: ['near', 'heard on the house itself'] },
  dove: { whole: 2.5, gone: 17, areas: ['town'], why: 'low and soft, carries', inside: ['near', 'heard on the roof'] },
  songbird: { whole: 2.5, gone: 15, areas: ['wood', 'meadow'], why: 'small, but sings from height', inside: ['near', 'heard on the roof'] },
  bigFire: { whole: 2, gone: 14, why: 'logs, a camp around it', inside: ['shut', 'a fire outside stays there'] },
  bigStone: { whole: 2, gone: 14, why: 'a heavy stone comes down', inside: ['shut', 'the water stays outside'] },
  frogs: { whole: 2, gone: 13, why: 'small but shrill, many', inside: ['shut', 'the night stays outside'] },
  bite: { whole: 2, gone: 12, why: 'jaws snapping shut, sharp', inside: ['near', 'jaws at the door'] },
  sparrow: { whole: 1.5, gone: 10, why: 'a thin chirp, near ground', inside: ['near', 'heard on the roof'] },
  crickets: { whole: 2, gone: 10, why: 'tiny but shrill, many', inside: ['shut', 'the night stays outside'] },
  wings: { whole: 2, gone: 12, why: 'three birds at once', inside: ['near', 'up from the roof'] },
  landing: { whole: 2, gone: 10, why: 'paws, a small stone', inside: ['near', 'paws at the door'] },
  brook: { whole: 1.5, gone: 8, why: 'narrow water over stones', inside: ['shut', 'the water stays outside'] },
  smallFire: { whole: 1.5, gone: 8, why: 'a few sticks burning', inside: ['shut', 'a fire outside stays there'] },
  dig: { whole: 1.5, gone: 8, why: 'a trowel in earth', inside: ['near', 'a trowel by the wall'] },
  door: { whole: 1.5, gone: 8, why: 'a house door shutting', inside: ['near', 'a knock, a door'] },
  whisper: { whole: 1.5, gone: 8, why: 'a secret, found close', inside: ['shut', 'nothing haunts a house'] },
  fish: { whole: 1.5, gone: 7, why: 'one plop in water', inside: ['shut', 'the water stays outside'] },
  sign: { whole: 1.5, gone: 6, why: 'a board on its hook', inside: ['shut', 'the wind stays outside'] },
  insects: { whole: 1.5, gone: 6, why: 'a hum in the grass', inside: ['shut', 'the grass stays outside'] },
  hare: { whole: 1, gone: 6, why: 'a thump, light paws', inside: ['near', 'a thump by the wall'] },
  bowl: { whole: 1, gone: 5, why: 'a flame, no logs', inside: ['shut', 'a fire outside stays there'] },
  float: { whole: 1, gone: 5, why: 'a cork on the water', inside: ['shut', 'the water stays outside'] },
  body: { whole: 1, gone: 5, why: 'steps, cloth, a stem', inside: ['near', 'someone at the door'] },
  purr: { whole: 1, gone: 3, why: 'a small cat, asleep', inside: ['same', 'the cat is indoors'] },
} as const satisfies Record<string, SoundRow>;
export type DistanceId = keyof typeof DISTANCES;

/** Water up to so many tiles wide is a brook, and sounds. The wide river is calm and has no sound of its own (the owner, 26.12). */
export const BROOK_WIDTH = 2;
/** Thunder, in metres: the nearest lightning there is and the farthest. It is heard everywhere in the valley. */
export const THUNDER_METRES = [50, 2_200] as const;
/** The share of the way after which a sound also fades to nothing, and the highs left where it is whole and where it is gone, Hz. */
const FADE_FROM = 2 / 3;
export const HIGHS = [14_000, 1_200] as const;

/**
 * The world's sounds that come from no one place, each with its reason: no distance changes them. Three have a way of their own that `intoHouse` is not asked for: thunder
 * (`throughWalls`, thunder.ts), wind (`windBedOf`, beds.ts) and music; inside.test.ts holds the first two to their rows.
 */
export const NO_PLACE = {
  rain: { why: 'falls all around her', inside: ['dull', 'falls on the roof'] },
  thunder: { why: 'goes by metres', inside: ['dull', 'by its own walls (thunder.ts)'] },
  wind: { why: 'blows all around her', inside: ['dull', 'low, by its own band (beds.ts)'] },
  leaves: { why: 'follows the wind', inside: ['shut', 'the wind stays outside'] },
  music: { why: 'not in the world', inside: ['same', 'not in the world'] },
  prowl: { why: 'a warning, on its own curve', inside: ['shut', 'nothing haunts a house'] },
  hearth: { why: 'fills its room', inside: ['same', 'the room is its own'] },
} as const satisfies Record<string, { why: string; inside: InsideRow }>;
export type SoundId = DistanceId | keyof typeof NO_PLACE;

const RULES: Readonly<Record<SoundId, { inside: InsideRow }>> = { ...DISTANCES, ...NO_PLACE };

/** How far from her a sound still touches the house she is in, tiles: indoors she is heard from its doorstep, and its roof and walls lie within this of it. */
export const HOUSE_NEAR = 4;

/** The one answer to how a sound made outside comes into a house, `tiles` from its doorstep: through the walls (`dull`), as it is (`same`), or not at all. A sound with no row is `dull`. */
export function intoHouse(id: SoundId | null, tiles: number): 'dull' | 'same' | undefined {
  const rule: Inside = id === null ? 'dull' : RULES[id].inside[0];
  if (rule === 'near') return tiles <= HOUSE_NEAR ? 'dull' : undefined;
  return rule === 'shut' ? undefined : rule;
}

/** The row a caller of the land is chosen by: in a house only as far as it is heard there, so one that is not heard takes no other's turn. */
export function rowInto(id: DistanceId, indoors: boolean): SoundRow {
  const row: SoundRow = DISTANCES[id];
  const rule = row.inside[0];
  return !indoors || (rule !== 'near' && rule !== 'shut') ? row : { ...row, gone: rule === 'shut' ? 0 : Math.min(row.gone, HOUSE_NEAR) };
}

/** The row of each effect when its caller names none; null for one that is no sound of a place: the menu's, the purse's, a talk's. A new effect without a row does not compile. */
export const ROW_OF: Readonly<Record<SfxId, DistanceId | null>> = {
  strike: 'work', crack: 'work', thud: 'work', dig: 'dig', pluck: 'body', step: 'body',
  sizzle: 'smallFire', bell: 'bell', howl: 'howl', growl: 'threat', snarl: 'threat', whisper: 'whisper', plop: 'fish', latch: 'door', cloth: 'body',
  stoneplop: 'fish', boulderplop: 'bigStone', fishrise: 'fish', floatplop: 'float',
  'stone-wood': 'landing', 'stone-stone': 'landing', 'stone-ground': 'landing',
  axe: 'work', branch: 'fall', shovel: 'dig', treebreak: 'fall', treehit: 'fall',
  hammer: 'work', 'hammer-light': 'work', mallet: 'work', pick: 'work', blow: 'work', 'stone-split': 'fall', 'log-drop': 'fall',
  snap: 'bite', wings: 'wings', fishout: 'fish', 'fire-lit': 'smallFire', douse: 'smallFire',
  'lamp-light': 'body', 'lamp-out': 'body', bed: 'body', drawer: 'body', papers: 'body', gather: 'body', 'eat-soft': 'body', 'eat-crisp': 'body', drop: 'body', bag: 'body', 'tool-break': 'body', tug: 'body', swing: 'body',
  map: null, coin: null, pickup: null, ui: null, back: null, miss: null, good: null, perfect: null, click: null, voice: null, safe: null, journal: null,
};

/** Which side a sound comes from, -0.7 left to 0.7 right: the one rule for every sound of a place. `dx` is how far to the right it stands and `far` how far it is, `whole` as in its row: close by it is all around, farther it takes its side. */
export function sideOf(dx: number, far: number, whole: number): number {
  return (0.7 * dx) / (Math.max(Math.abs(dx), far) + whole);
}

/** What is left of a sound `tiles` away: its level, 0 to 1, and its highs in Hz, left out while they are whole. */
export function carried({ whole, gone }: { whole: number; gone: number }, tiles: number): { level: number; highs?: number } {
  if (!(tiles > whole)) return { level: 1 };
  if (tiles >= gone) return { level: 0, highs: HIGHS[1] };
  const from = Math.max(whole, gone * FADE_FROM);
  const left = Math.min(1, (gone - tiles) / (gone - from));
  const way = (tiles - whole) / (gone - whole);
  return { level: (whole / tiles) * left * left * (3 - 2 * left), highs: HIGHS[0] * (HIGHS[1] / HIGHS[0]) ** way };
}
