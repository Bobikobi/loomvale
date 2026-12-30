/**
 * The day's light on a painted land (the owner's pick B, 08.12): a darker ambient, a stronger and lower sun that comes from straight opposite the cast shadows, a longer shade with a warm
 * soft edge. Pure, so a test pins every number. The light table's rows stay as they are: this is laid over a row by a weight that is whole at 13:00 and nothing from 08:30 down and
 * 17:30 on, so the morning, the evening and the night keep their own look.
 */
import { sunAt, type Sun, type SunTable } from './cast';
import type { Lit } from './painted';

type Rgb = [number, number, number];

export const DAY_LIGHT = {
  /** the world of the light table the pick was made on; another world keeps its rows */
  world: 'river',
  /** shares of the row's ambient and sun at full day */
  amb: 0.55,
  sun: 1.6,
  /** the relief's sun height at full day */
  elev: 0.7,
  /** how much longer the cast shade is at full day; its direction is the sun table's own */
  length: 1.6,
  /** what the tint is multiplied by at the shade's outer soft edge at full day */
  warm: [255, 170, 105] as const,
  /** the row's sun height at which the day starts to count and at which it is whole */
  from: 0.52,
  full: 0.84,
} as const;

/** How much of the day's look a row with this sun height takes, 0 to 1, with no step anywhere. */
export function dayWeight(elev: number): number {
  const t = Math.min(1, Math.max(0, (elev - DAY_LIGHT.from) / (DAY_LIGHT.full - DAY_LIGHT.from)));
  return t * t * (3 - 2 * t);
}

/** The cast sun at weight `w`: the table's direction, the shade longer. */
export function daySun(s: Sun, w: number): Sun {
  if (!s.up || w <= 0) return s;
  const k = 1 + (DAY_LIGHT.length - 1) * w;
  return { ...s, sx: s.sx * k, sy: s.sy * k, length: s.length * k };
}

/**
 * How much of its row's light a clear afternoon keeps, by the minute, a straight line between two: the rows lay up to 1.17 of red on flat ground at 17:00 where noon lays 0.86, and the
 * picture burned (3.6% of it at white, noon 0.3%). Whole up to 13:00 and from 18:30, so noon, the dusk and the night keep their own look.
 */
export const AFTERNOON: readonly (readonly [minute: number, share: number])[] = [[780, 1], [870, 0.95], [960, 0.85], [1020, 0.82], [1050, 0.86], [1110, 1]];

/** The share of the row's light at `minute` in a storm of `gloom`: a dark storm keeps the light it has, and its share comes back as it lifts. */
export function afternoonShare(minute: number, gloom = 0): number {
  const m = ((minute % 1440) + 1440) % 1440;
  const i = AFTERNOON.findIndex(([at]) => at >= m);
  if (i <= 0) return 1;
  const [a, from] = AFTERNOON[i - 1]!;
  const [b, to] = AFTERNOON[i]!;
  return 1 - (1 - from - ((to - from) * (m - a)) / (b - a)) * (1 - Math.min(1, Math.max(0, gloom)));
}

/** The light with the afternoon's share taken: the ambient and the sun together, so the hour keeps its colour and its shadows their depth. */
export function afternoonLit(l: Lit, minute: number, gloom = 0): Lit {
  const k = afternoonShare(minute, gloom);
  return k === 1 ? l : { ...l, amb: [l.amb[0] * k, l.amb[1] * k, l.amb[2] * k], sun: [l.sun[0] * k, l.sun[1] * k, l.sun[2] * k] };
}

/** The mist's two tones with the afternoon's share taken, so it stands on the land as bright as it did. */
export function afternoonMist<T extends { light: Rgb; shade: Rgb }>(tones: T, minute: number, gloom = 0): { light: Rgb; shade: Rgb } {
  const k = afternoonShare(minute, gloom);
  const by = (v: Rgb): Rgb => [v[0] * k, v[1] * k, v[2] * k];
  return k === 1 ? tones : { light: by(tones.light), shade: by(tones.shade) };
}

/** The row's light at weight `w`; the relief's sun turns toward straight opposite the cast shadow `s`. */
export function dayLit(l: Lit, s: Sun, w: number): Lit {
  if (!s.up || w <= 0) return l;
  const mix = (a: number, b: number): number => a + (b - a) * w;
  const amb = mix(1, DAY_LIGHT.amb);
  const sun = mix(1, DAY_LIGHT.sun);
  const elev = mix(l.elev, DAY_LIGHT.elev);
  const row = Math.hypot(l.L3[0], l.L3[1]) || 1;
  const cast = Math.hypot(s.sx, s.sy) || 1;
  const x = mix(l.L3[0] / row, -s.sx / cast);
  const y = mix(l.L3[1] / row, -s.sy / cast);
  const m = Math.hypot(x, y) || 1;
  const flat = Math.sqrt(1 - elev * elev);
  return {
    ...l,
    amb: [l.amb[0] * amb, l.amb[1] * amb, l.amb[2] * amb],
    sun: [l.sun[0] * sun, l.sun[1] * sun, l.sun[2] * sun],
    elev,
    L3: [(x / m) * flat, (y / m) * flat, elev],
  };
}

/** The colour of the shade's outer edge at weight `w`, whole channels; undefined when it is plain white. */
export function warmEdge(w: number): [number, number, number] | undefined {
  if (w <= 0) return undefined;
  const c = (i: 0 | 1 | 2): number => Math.round(255 - w * (255 - DAY_LIGHT.warm[i]));
  const out: [number, number, number] = [c(0), c(1), c(2)];
  return out[1] === 255 && out[2] === 255 ? undefined : out;
}

/** One pixel of the shade at strength `a` (0 to 1) with a warm edge: white where it is half strength or more, the edge's colour as it fades out. */
export function warmPixel(a: number, edge: readonly [number, number, number]): [number, number, number] {
  const core = Math.min(1, 2 * a);
  return [Math.round(edge[0] + (255 - edge[0]) * core), Math.round(edge[1] + (255 - edge[1]) * core), Math.round(edge[2] + (255 - edge[2]) * core)];
}

/**
 * Where the walls' own shade is laid, in art px from the walls: as far as the row's `wall` always laid it, the way the cast shadows fall (one sun). Past the table's first and last hour
 * the sun's last direction is kept, so nothing jumps when it sets.
 */
export function wallOffset(wall: number, table: SunTable, minute: number): [number, number] {
  const first = table.keys[0];
  const last = table.keys[table.keys.length - 1];
  if (!first || !last) return [0, 0];
  const s = sunAt(table, Math.min(last.at - 1, Math.max(first.at, minute)));
  const m = Math.hypot(s.sx, s.sy) || 1;
  const reach = Math.hypot(wall * 0.7 * 3, wall * 3);
  return [Math.trunc((reach * s.sx) / m), Math.trunc((reach * s.sy) / m)];
}
