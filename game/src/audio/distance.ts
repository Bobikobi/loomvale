/**
 * How far every sound of the world carries: the one table (docs/design/SOUND.md section 1.4). A sound is whole up to `whole` tiles, then half as loud for each doubling of the distance, fades out over
 * the last third and is gone at `gone`; its highs go little by little on the way. Whoever makes it, a sound has the row of what it is: another player's axe is an axe. Pure numbers, all in this block.
 */
import type { Area } from './areas';
import type { SfxId } from './sfx';

/** Where a sound is made and may be heard: under the sky, in a house, or in both, with the reason. No sound of a place goes through a wall, in or out. */
export type Where = 'outside' | 'house' | { both: string };

/** How far a sound carries. */
export interface Reach {
  whole: number;
  gone: number;
}
export interface SoundRow extends Reach {
  /** a row without it does not compile */
  where: Where;
  /** the areas it is heard from, when not all of them */
  areas?: readonly Area[];
  /** why it stands where it does among its neighbours */
  why: string;
}

/** Tiles, the loudest first. */
export const DISTANCES = {
  bell: { whole: 8, gone: 60, where: 'outside', why: 'rung to call a valley' },
  howl: { whole: 6, gone: 40, where: 'outside', why: 'made to carry at night' },
  fall: { whole: 5, gone: 30, where: 'outside', why: 'a tree or stone gives' },
  work: { whole: 4, gone: 24, where: { both: 'she works at a bench too' }, why: 'iron on wood or stone' },
  threat: { whole: 4, gone: 24, where: 'outside', why: 'a warning, kept as was' },
  roe: { whole: 4, gone: 28, where: 'outside', why: 'a fawn, thin and shrill' },
  owl: { whole: 4, gone: 26, where: 'outside', areas: ['wood', 'meadow', 'ruins'], why: 'a hoot over quiet night' },
  crow: { whole: 3, gone: 22, where: 'outside', why: 'a harsh, loud caw' },
  woodpecker: { whole: 3, gone: 20, where: 'outside', areas: ['wood'], why: 'a beak on hollow wood' },
  dove: { whole: 2.5, gone: 17, where: 'outside', areas: ['town'], why: 'low and soft, carries' },
  songbird: { whole: 2.5, gone: 15, where: 'outside', areas: ['wood', 'meadow'], why: 'small, but sings from height' },
  bigFire: { whole: 2, gone: 14, where: 'outside', why: 'logs, a camp around it' },
  bigStone: { whole: 2, gone: 14, where: 'outside', why: 'a heavy stone into water' },
  frogs: { whole: 2, gone: 13, where: 'outside', why: 'small but shrill, many' },
  bite: { whole: 2, gone: 12, where: 'outside', why: 'jaws snapping shut, sharp' },
  sparrow: { whole: 1.5, gone: 10, where: 'outside', why: 'a thin chirp, near ground' },
  crickets: { whole: 2, gone: 10, where: 'outside', why: 'tiny but shrill, many' },
  wings: { whole: 2, gone: 12, where: 'outside', why: 'three birds at once' },
  landing: { whole: 2, gone: 10, where: 'outside', why: 'paws on soft ground' },
  brook: { whole: 1.5, gone: 8, where: 'outside', why: 'narrow water over stones' },
  smallFire: { whole: 1.5, gone: 8, where: { both: 'she cooks at a stove too' }, why: 'a few sticks burning' },
  dig: { whole: 1.5, gone: 8, where: 'outside', why: 'a trowel in earth' },
  door: { whole: 1.5, gone: 8, where: { both: 'a latch has two sides' }, why: 'a latch, one click' },
  whisper: { whole: 1.5, gone: 8, where: 'outside', why: 'a secret, found close' },
  fish: { whole: 1.5, gone: 7, where: 'outside', why: 'one plop in water' },
  sign: { whole: 1.5, gone: 6, where: 'outside', why: 'a board on its hook' },
  insects: { whole: 1.5, gone: 6, where: 'outside', why: 'a hum in the grass' },
  hare: { whole: 1, gone: 6, where: 'outside', why: 'a thump, light paws' },
  bowl: { whole: 1, gone: 5, where: 'outside', why: 'a flame, no logs' },
  float: { whole: 1, gone: 5, where: 'outside', why: 'a cork on the water' },
  body: { whole: 1, gone: 5, where: { both: 'she walks in both' }, why: 'steps, cloth, a stem' },
  purr: { whole: 1, gone: 3, where: 'house', why: 'a small cat, asleep' },
} as const satisfies Record<string, SoundRow>;
export type DistanceId = keyof typeof DISTANCES;

/** Water up to so many tiles wide is a brook, and sounds. The wide river is calm and has no sound of its own (the owner, 26.12). */
export const BROOK_WIDTH = 2;
/** Thunder, in metres: the nearest lightning there is and the farthest. It is heard everywhere in the valley. */
export const THUNDER_METRES = [50, 2_200] as const;
/** The share of the way after which a sound also fades to nothing, and the highs left where it is whole and where it is gone, Hz. */
const FADE_FROM = 2 / 3;
export const HIGHS = [14_000, 1_200] as const;

/** The world's sounds that come from no one place, each with its reason: no distance changes them. */
export const NO_PLACE = {
  rain: { why: 'falls all around her', where: { both: 'dull, through the roof' } },
  thunder: { why: 'the whole sky, by its metres', where: { both: 'dull, through the roof' } },
  wind: { why: 'blows all around her', where: 'outside' },
  leaves: { why: 'follows the wind', where: 'outside' },
  prowl: { why: 'a warning, on its own curve', where: 'outside' },
  hearth: { why: 'fills its room', where: 'house' },
  music: { why: 'not in the world', where: { both: 'not in the world' } },
} as const satisfies Record<string, { why: string; where: Where }>;

/** Whether a sound of this row is heard at all, by which side of the wall it is made on and which side she is on. */
export function heardAcross(where: Where, madeInside: boolean, indoors: boolean): boolean {
  return madeInside === indoors && (typeof where === 'object' || (where === 'house') === indoors);
}

/** The row of each effect when its caller names none; null for one that is no sound of a place: the menu's, the purse's, a talk's. A new effect without a row does not compile. */
export const ROW_OF: Readonly<Record<SfxId, DistanceId | null>> = {
  strike: 'work', crack: 'work', thud: 'work', dig: 'dig', pluck: 'body', step: 'body',
  sizzle: 'smallFire', bell: 'bell', howl: 'howl', growl: 'threat', snarl: 'threat', whisper: 'whisper', plop: 'fish', latch: 'door',
  stoneplop: 'fish', boulderplop: 'bigStone', fishrise: 'fish', floatplop: 'float',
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
