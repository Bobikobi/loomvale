/**
 * How far every sound of the world carries: the one table (docs/design/SOUND.md section 1.4). A sound is whole up to `whole` tiles, then half as loud for each doubling of the distance, fades out over
 * the last third and is gone at `gone`; its highs go little by little on the way. Whoever makes it, a sound has the row of what it is: another player's axe is an axe. Pure numbers, all in this block.
 */
import type { SfxId } from './sfx';

export interface SoundRow {
  whole: number;
  gone: number;
  /** why it stands where it does among its neighbours */
  why: string;
}

/** Tiles, the loudest first. */
export const DISTANCES = {
  bell: { whole: 8, gone: 60, why: 'rung to call a valley' },
  howl: { whole: 6, gone: 40, why: 'made to carry at night' },
  fall: { whole: 5, gone: 30, why: 'a tree or stone gives' },
  work: { whole: 4, gone: 24, why: 'iron on wood or stone' },
  threat: { whole: 4, gone: 24, why: 'a warning, kept as was' },
  roe: { whole: 4, gone: 28, why: 'a fawn, thin and shrill' },
  owl: { whole: 4, gone: 26, why: 'a hoot over quiet night' },
  crow: { whole: 3, gone: 22, why: 'a harsh, loud caw' },
  woodpecker: { whole: 3, gone: 20, why: 'a beak on hollow wood' },
  dove: { whole: 2.5, gone: 17, why: 'low and soft, carries' },
  songbird: { whole: 2.5, gone: 15, why: 'small, but sings from height' },
  bigFire: { whole: 2, gone: 14, why: 'logs, a camp around it' },
  bigStone: { whole: 2, gone: 14, why: 'a heavy stone into water' },
  frogs: { whole: 2, gone: 13, why: 'small but shrill, many' },
  bite: { whole: 2, gone: 12, why: 'jaws snapping shut, sharp' },
  sparrow: { whole: 1.5, gone: 10, why: 'a thin chirp, near ground' },
  crickets: { whole: 2, gone: 10, why: 'tiny but shrill, many' },
  wings: { whole: 2, gone: 12, why: 'three birds at once' },
  landing: { whole: 2, gone: 10, why: 'paws on soft ground' },
  brook: { whole: 1.5, gone: 8, why: 'narrow water over stones' },
  smallFire: { whole: 1.5, gone: 8, why: 'a few sticks burning' },
  dig: { whole: 1.5, gone: 8, why: 'a trowel in earth' },
  door: { whole: 1.5, gone: 8, why: 'a latch, one click' },
  whisper: { whole: 1.5, gone: 8, why: 'a secret, found close' },
  fish: { whole: 1.5, gone: 7, why: 'one plop in water' },
  sign: { whole: 1.5, gone: 6, why: 'a board on its hook' },
  insects: { whole: 1.5, gone: 6, why: 'a hum in the grass' },
  hare: { whole: 1, gone: 6, why: 'a thump, light paws' },
  bowl: { whole: 1, gone: 5, why: 'a flame, no logs' },
  float: { whole: 1, gone: 5, why: 'a cork on the water' },
  body: { whole: 1, gone: 5, why: 'steps, cloth, a stem' },
  purr: { whole: 1, gone: 3, why: 'a small cat, asleep' },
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
  rain: 'falls all around her', wind: 'blows all around her', leaves: 'follows the wind', music: 'not in the world',
  prowl: 'a warning, on its own curve', hearth: 'fills its room',
} as const;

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
