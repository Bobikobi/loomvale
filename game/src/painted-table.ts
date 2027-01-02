/**
 * The light table, pure (no Phaser, no browser): the rows of a world's day (painted-light.json), the rows a land takes from its world, and the light at a minute between two rows.
 * Moved out of painted.ts (round 5, 21.11) so a test can run the rules of the figure's presence on a generated map without a renderer. The row types stay in painted.ts (the private exporter reads them from its text) and come in here as types only.
 */
import type { WeatherName } from '@game/schema';

import lightTables from './painted-light.json';
import { dayLit, dayWeight } from './day-light';
import { waterHoldTwilight } from './look';
import { coverDeep } from './painted-cover';
import { placeOf, SEASON_ENDS, turnOf, wetness } from './evening';
import { gradeBetween, gradeOf, type GradeRow } from './grade-shader';
import type { LightRow, Lit } from './painted';
import type { Season } from './season';
import { WIND_SEASON, windBetween, type Wind } from './wind';

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mix3 = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [mix(a[0]!, b[0]!, t), mix(a[1]!, b[1]!, t), mix(a[2]!, b[2]!, t)];

const NO_WARM: readonly number[] = [1, 1, 1];

/** The least red a shadow keeps beside its green: the painted pale rock's shaded faces over its lit ones are .49 / .49 / .53 (the manager's ruling of 22.12) */
export const SHADE_RED = 1.02;

/** What a shadow leaves of the light on a flat surface, per channel: what the standard's `albedo x (ambient + sun x visible)` gives. */
export function shadeTint(l: Lit, v: number): [number, number, number] {
  const n = l.elev;
  // the evening's warmth rides on the share of the sun a shadow takes away (none where v = 1), never on the light the ground is lit by
  const s = Math.min(1, Math.max(0, 1 - v));
  const f = (c: 0 | 1 | 2): number => (l.amb[c] + l.sun[c] * n * v) / (l.amb[c] + l.sun[c] * n);
  const g = f(1);
  // the sun takes mostly red away, which turns pale stone green under a shadow: the shade keeps a little more red than green (SHADE_RED), as the painter's own shaded stones do. Its green, and so
  // its depth, is the light table's; a lit surface and the night (no sun to take) come out as before
  // the step over green fades out as the shade itself does (under a quarter of depth), so a faint shade near white does not swing its hue from one minute to the next
  // a row with `cool` lets the red fall to what the sky gives: that shade has more blue than green, so pale stone turns blue under it, not green
  const red = mix(Math.max(f(0), g * (1 + (SHADE_RED - 1) * Math.min(1, 4 * (1 - g)))), f(0), l.cool);
  const warm = (c: 0 | 1 | 2): number => 1 + (l.warm[c] - 1) * s;
  return [red * warm(0), g * warm(1), f(2) * warm(2)];
}

/** The evening warmth of red (`LightRow.warm`) from which a shaded leaf has its own tint whole: the river's 19:30 row. Under it the leaf goes back to `shadeTint` by degrees. */
export const LEAF_WARM = 0.03;

/**
 * What a shadow leaves on leaves. In the evening: the light table's own share per channel, with the evening's warmth on red and blue and never red past green by it, because `shadeTint` turned a shaded
 * green tree brown among its neighbours at 18:30. At an hour with no warmth (every morning, and a world whose table has none) it is `shadeTint`, as before.
 */
export function leafShadeTint(l: Lit, v: number): [number, number, number] {
  const ground = shadeTint(l, v);
  const e = Math.min(1, Math.max(0, (l.warm[0] - 1) / LEAF_WARM));
  if (e === 0) return ground;
  const f = (c: 0 | 1 | 2): number => (l.amb[c] + l.sun[c] * l.elev * v) / (l.amb[c] + l.sun[c] * l.elev);
  const s = Math.min(1, Math.max(0, 1 - v));
  const warm = (c: 0 | 2): number => 1 + (l.warm[c] - 1) * s;
  return mix3(ground, [Math.max(f(0), Math.min(f(1), f(0) * warm(0))), f(1), f(2) * warm(2)], e);
}

/** The world a land belongs to (its hourset through the aliases): the key of its table in painted-light.json */
export function worldOf(scene: { hourset?: string }): string {
  return (lightTables.aliases as Record<string, string>)[scene.hourset ?? 'river'] ?? scene.hourset ?? 'river';
}

/** The wind of a world at a minute of the day (its table's field, wind.ts): what the classic door reads, which has no land of its own to take rows from. */
export function windOfWorld(world: string, minute: number, season: string = WIND_SEASON): Wind {
  const worlds = lightTables.worlds as unknown as Record<string, { rows: LightRow[] }>;
  return litAt((worlds[world] ?? worlds['river']!).rows, minute, false, season).wind;
}

/** A row's shadow as the shear the cast pass reads: art px right and toward the viewer per art px of height, in hundredths. The painted land's sun table is these over the rows with a sun. */
export function shearOf(h: { sq: number; sl: number }): { right: number; down: number } {
  return { right: Math.round(h.sq * h.sl * 1.9 * 100), down: Math.round(-h.sq * 100) };
}

/**
 * The land's dawn: the first row of its light table whose ambient has left the night's level, after a row at it (06:30 on every world today: the first daylit row, ambient luma
 * 0.21 to 0.64 on the river table, 0.18 to 0.29 on the undead one). The night's level is the table's darkest ambient. The houses' last windows are out by then (light.ts houseLit;
 * the owner, 13.12: "by the sunrise, when there is enough light for the players"; the manager: the moment the light is enough, not the sun-up row), so they follow the table if
 * its morning moves. undefined for a table with no such turn.
 */
export function dawnOf(rows: readonly { minute: number; amb: readonly number[] }[]): number | undefined {
  const luma = (r: { amb: readonly number[] }): number => 0.299 * r.amb[0]! + 0.587 * r.amb[1]! + 0.114 * r.amb[2]!;
  const byMinute = [...rows].sort((a, b) => a.minute - b.minute);
  const n = byMinute.length;
  if (!n) return undefined;
  const night = Math.min(...byMinute.map(luma)) + 0.005;
  // a morning only: a rise found outside DAWN_WINDOW (a table whose midnight row is a little above its evening) is no dawn
  for (let k = 0; k < n; k++) {
    const r = byMinute[k]!;
    if (luma(r) > night && luma(byMinute[(k + n - 1) % n]!) <= night && r.minute >= DAWN_WINDOW[0] && r.minute <= DAWN_WINDOW[1]) return r.minute;
  }
  return undefined;
}

/** The minutes a land's dawn may fall in (03:00 to 09:00): dawnOf finds none outside them. */
export const DAWN_WINDOW = [3 * 60, 9 * 60] as const;

/** The rows of a land's light: its world's table, with the fields the land overrides (painted-light.json `overrides`, by land id). */
export function lightRowsOf(scene: { id: string; hourset?: string }): LightRow[] {
  const worlds = lightTables.worlds as unknown as Record<string, { rows: LightRow[] }>;
  const alias = (lightTables.aliases as Record<string, string>)[scene.hourset ?? 'river'] ?? scene.hourset ?? 'river';
  const rows = (worlds[alias] ?? worlds['river']!).rows;
  const over = (lightTables.overrides as Record<string, Partial<LightRow> | string>)[scene.id];
  return over && typeof over === 'object' ? rows.map((r) => ({ ...r, ...over })) : rows;
}

/** A row with the hour it is named by and its grade: the table holds both, and the row's own type (painted.ts) leaves them out. */
export type GradedRow = LightRow & { at: string; grade?: Partial<GradeRow> };

/** The eight evenings of a year, by season and weather (painted-light.json `evenings.year`). */
export const YEAR_EVENINGS = ['spring-dry', 'spring-after-rain', 'summer-dry', 'summer-still-warm', 'autumn-broken-cloud', 'autumn-overcast', 'winter-clear-cold', 'winter-broken-cloud'] as const;
export type YearEvening = (typeof YEAR_EVENINGS)[number];

type Evenings = { year: Record<YearEvening, { grade: Partial<GradeRow> }>; gap: Record<Season, number> };

/** The evenings of a land's world; none for a world whose table names none. */
const eveningsOf = (scene: { hourset?: string }): Evenings | undefined => {
  const worlds = lightTables.worlds as unknown as Record<string, { evenings?: Evenings }>;
  return (worlds[worldOf(scene)] ?? worlds['river']!).evenings;
};

/** A land's rows with one grade on 18:30 and 19:30: an evening is one picture, held between them. */
const withEvening = (scene: { id: string; hourset?: string }, grade: Partial<GradeRow>): GradedRow[] =>
  (lightRowsOf(scene) as GradedRow[]).map((r) => (r.at === '18:30' || r.at === '19:30' ? { ...r, grade } : r));

/** The rows of a land on one of the eight evenings as it was picked. A world with no evenings of its own keeps its rows. */
export function yearEveningRowsOf(scene: { id: string; hourset?: string }, name: YearEvening): GradedRow[] {
  const own = eveningsOf(scene);
  return own ? withEvening(scene, own.year[name].grade) : (lightRowsOf(scene) as GradedRow[]);
}

/** The rows of a land on a day's own evening (evening.ts): between its season's two ends by the day and its weather, and between two seasons while one turns to the next. `season` is the real year's number (season.ts), `day` the world's. */
export function eveningRowsOf(scene: { id: string; hourset?: string }, season: number, day: number, sky: WeatherName | undefined, cloud: number, moment?: number): GradedRow[] {
  const own = eveningsOf(scene);
  if (!own) return lightRowsOf(scene) as GradedRow[];
  const wet = moment ?? wetness(sky, cloud);
  const of = (s: Season): GradeRow => {
    const [dry, rainy] = SEASON_ENDS[s];
    return gradeBetween(gradeOf(own.year[dry]), gradeOf(own.year[rainy]), placeOf(s, own.gap[s], day, wet));
  };
  const [from, to, turned] = turnOf(season);
  return withEvening(scene, turned <= 0 ? of(from) : turned >= 1 ? of(to) : gradeBetween(of(from), of(to), turned));
}

/** What a row gives the still water by its own light at its own minute, the day's look laid over it as the frame has it: the side of a line that names none. */
const twilightOf = (r: LightRow): [number, number, number] => waterHoldTwilight(dayLit(litAt([r], r.minute), { up: true, sx: 1, sy: 0, length: 1, alpha: 1 }, dayWeight(r.elev)));

/** The world's light at a minute of the day: a straight line between the two rows around it, round the clock (the last row to the first over midnight). `hold` keeps the first and last row outside them instead (the standard's old two hours, a measure's lever). */
export function litAt(rows: readonly LightRow[], minute: number, hold = false, season: string = WIND_SEASON): Lit {
  const n = rows.length;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (rows[k]!.minute <= minute) i = k;
  const a = rows[i]!;
  const b = rows[(i + 1) % n]!;
  let t: number;
  if (hold) t = n < 2 || b.minute === a.minute ? 0 : Math.max(0, Math.min(1, (minute - a.minute) / (b.minute - a.minute)));
  else {
    const span = (b.minute - a.minute + 1440) % 1440 || 1440;
    t = (((minute - a.minute) % 1440 + 1440) % 1440) / span;
  }
  const lx = mix(a.L[0] / Math.hypot(...a.L), b.L[0] / Math.hypot(...b.L), t);
  const ly = mix(a.L[1] / Math.hypot(...a.L), b.L[1] / Math.hypot(...b.L), t);
  const m = Math.hypot(lx, ly) || 1;
  const elev = mix(a.elev, b.elev, t);
  const hc = Math.sqrt(1 - elev * elev);
  return {
    amb: mix3(a.amb, b.amb, t),
    sun: mix3(a.sun, b.sun, t),
    L3: [(lx / m) * hc, (ly / m) * hc, elev],
    elev,
    sl: mix(a.sl, b.sl, t),
    sq: mix(a.sq, b.sq, t),
    al: mix(a.al, b.al, t),
    wall: mix(a.wall, b.wall, t),
    spec: mix(a.spec, b.spec, t),
    fill: mix(a.fill, b.fill, t),
    shift: mix(a.shift, b.shift, t),
    // a row with no number takes the rule's at its own height, so a line between a named row and an unnamed one is a line between two numbers
    cover: a.cover === undefined && b.cover === undefined ? undefined : mix(a.cover ?? coverDeep(a.elev), b.cover ?? coverDeep(b.elev), t),
    warm: mix3(a.warm ?? NO_WARM, b.warm ?? NO_WARM, t),
    cool: mix(a.cool ?? 0, b.cool ?? 0, t),
    waterTwilight: a.waterTwilight || b.waterTwilight ? mix3(a.waterTwilight ?? twilightOf(a), b.waterTwilight ?? twilightOf(b), t) : undefined,
    wind: windBetween(a.wind, b.wind, t, season),
  };
}
