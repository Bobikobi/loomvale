/**
 * The birds of each area that are not drawn, beside the songbird that sings in every wood and meadow (nature-schedule.ts `birdSchedule`): where each lives, its hours, its rest and its row. The owner
 * approved them by ear for these areas (28.12). Pure: nature-player.ts asks four times a second, and singers.ts says from which spot.
 */
import type { Area } from './areas';
import type { DistanceId } from './distance';
import { DAY_BIRDS_END, dayLevel, wetness } from './nature-schedule';
import type { SingerCard } from './singers';

/** An hour of the day: minutes past midnight, or past the sunrise. */
type When = number | { rise: number };
export interface AreaBird {
  area: Area;
  /** from when to when; one that ends before it begins runs over midnight */
  hours: readonly (readonly [from: When, to: When])[];
  /** the mean seconds between the end of a call and its next, a third more or less */
  rest: number;
  row: DistanceId;
}
const h = (hours: number, minutes = 0): number => hours * 60 + minutes;
const EVENING = [h(17, 30), DAY_BIRDS_END] as const;
const ALL_DAY = [[{ rise: 0 }, DAY_BIRDS_END]] as const;
const MID_DAY = [[{ rise: 60 }, h(17, 30)]] as const;

/** The wood's sing from its drawn trees, the others from the ground of their area (soundscape.ts `perches`). The rests are start values (OPEN: the owner's ear). */
export const AREA_BIRDS = {
  /** the large one, a slow heavy drum */
  woodpecker: { area: 'wood', hours: MID_DAY, rest: 40, row: 'woodpecker' },
  /** a deeper drum */
  'woodpecker-deep': { area: 'wood', hours: MID_DAY, rest: 40, row: 'woodpecker' },
  'song-thrush': { area: 'wood', hours: [[{ rise: 0 }, { rise: 120 }], EVENING], rest: 14, row: 'songbird' },
  skylark: { area: 'meadow', hours: [[{ rise: 30 }, h(17, 30)]], rest: 30, row: 'songbird' },
  'corn-bunting': { area: 'meadow', hours: [[{ rise: 60 }, h(19)]], rest: 20, row: 'songbird' },
  sandpiper: { area: 'shore', hours: ALL_DAY, rest: 25, row: 'songbird' },
  coot: { area: 'shore', hours: ALL_DAY, rest: 30, row: 'songbird' },
  'black-redstart': { area: 'ruins', hours: [[{ rise: 0 }, { rise: 180 }], EVENING], rest: 16, row: 'songbird' },
  'rock-thrush': { area: 'ruins', hours: MID_DAY, rest: 30, row: 'songbird' },
  'wood-pigeon': { area: 'town', hours: [[{ rise: 60 }, h(19)]], rest: 25, row: 'dove' },
  blackbird: { area: 'town', hours: [[{ rise: 0 }, { rise: 90 }], EVENING], rest: 16, row: 'songbird' },
  /** the one of the night: a wolf near silences it, and it and the owl never sing into each other */
  nightingale: { area: 'wood', hours: [[h(21), h(3)]], rest: 35, row: 'songbird' },
} as const satisfies Record<string, AreaBird>;
export type AreaBirdId = keyof typeof AREA_BIRDS;
export const AREA_BIRD_IDS = Object.keys(AREA_BIRDS) as AreaBirdId[];

/** Every voice of a bird that is not drawn, the owl aside, and the row that says how far it carries. */
export type Bird = 'songbird' | AreaBirdId;
export const BIRD_ROW = { songbird: 'songbird', ...Object.fromEntries(AREA_BIRD_IDS.map((id) => [id, AREA_BIRDS[id].row])) } as Readonly<Record<Bird, DistanceId>>;

/** One bird of a kind is heard at once, wherever its others sit. */
export const AREA_SINGERS: SingerCard = { ground: 12, spell: 120_000, most: 1 };
const SPREAD = 0.35;

/** Whether a bird sings at this minute of the day. */
export function singsAt(id: AreaBirdId, minute: number, sunrise: number): boolean {
  const at = (when: When): number => (typeof when === 'number' ? when : sunrise + when.rise);
  return (AREA_BIRDS[id].hours as AreaBird['hours']).some(([a, z]) => {
    const [from, to] = [at(a), at(z)];
    return from <= to ? minute >= from && minute < to : minute >= from || minute < to;
  });
}

/** The least and the most seconds from the start of one call to the next, `longest` the seconds of its longest take: the rest counts from a call's end. In the rain it is longer, as the songbird's. */
export function gapOf(id: AreaBirdId, longest: number, rain: number): readonly [number, number] {
  const rest = AREA_BIRDS[id].rest * (1 + wetness(rain) * 1.5);
  return [rest * (1 - SPREAD) + longest, rest * (1 + SPREAD) + longest];
}

/** The level of a call: by day as the songbird's, the nightingale's whole, and softer in the rain. */
export const levelOf = (id: AreaBirdId, minute: number, sunrise: number, rain: number): number => (id === 'nightingale' ? 1 - wetness(rain) * 0.6 : dayLevel(minute, sunrise, rain));

/** At most so many birds that are not drawn sound together once one of these is among them. */
export const TOGETHER = 2;
/** The silence after a call of a kind before the same kind may call again, from any tree, and between the owl and the nightingale, s. */
export const APART_S = 6;

/** Who of the unseen birds is sounding, so that they take turns: `now` and `until` on the sound's own clock, s. */
export class Chorus {
  private readonly ends = new Map<Bird | 'owl', number[]>();

  begun(id: Bird | 'owl', until: number, now: number): void {
    this.ends.set(id, [...(this.ends.get(id) ?? []).filter((end) => end > now), until]);
  }

  /** How many calls of this kind may begin now. */
  room(id: Bird | 'owl', now: number): number {
    const quiet = (...kinds: (Bird | 'owl')[]): boolean => kinds.every((kind) => (this.ends.get(kind) ?? []).every((end) => end + APART_S <= now));
    if (id === 'owl') return quiet('nightingale') ? Infinity : 0;
    const sounding = (all: boolean): number => [...this.ends].reduce((n, [kind, ends]) => n + (kind === 'owl' || (!all && kind === 'songbird') ? 0 : ends.filter((end) => end > now).length), 0);
    // the songbird sings as it always has while it sings alone
    if (id === 'songbird') return sounding(false) ? Math.max(0, TOGETHER - sounding(true)) : Infinity;
    if (!(id === 'nightingale' ? quiet(id, 'owl') : quiet(id))) return 0;
    return sounding(true) < TOGETHER ? 1 : 0;
  }
}
