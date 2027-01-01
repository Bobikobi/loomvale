/**
 * What a room's window shows, as numbers (the owner, 23.12): the hours, day and night, and the valley's weather pass in it. Pure, so a test holds the rule; house-room.ts draws it. Every number is read
 * from where the valley reads its own: the hour's light from the land's light table (painted-light.json, painted-table.ts), its grade (grade-shader.ts), the day's sky from rain.ts
 * and the mist from the places the valley leaves clear. No colour of an hour is written here.
 */
import type { LightRow } from './painted';
import { lightRowsOf, litAt } from './painted-table';
import { type GradeRow, applyGrade, gradeAt } from './grade-shader';
import { rainAnswer, type SteadyAir } from './air';
import { OVERCAST, isOvercast, sunStrength } from './painted-sun';
import { BANK_RGB, fogStrength } from './sky';
import { RAIN_RGB, bankFog } from './rain';
import { afternoonLit } from './day-light';
import { STORM_LAMP, STORM_PANE, stormGrade, stormLit } from './storm-light';
import { WINDOW } from './light';
import type { Opening } from './painted-openings';
import { leanOf } from './rain-core';
import { MIST_INK } from './room-mist';

/** What the valley has outside at this moment (scenes/world.ts `outsideNow`). */
export interface Outside {
  minute: number;
  /** 0 by day, 1 at night (light.ts nightAt) */
  night: number;
  /** the share of direct sun, 1 under a clear sky (air.ts `light`) */
  light: number;
  /** the rain's share of the decided look, 0 on a dry day */
  rain: number;
  windX?: number;
  /** how thick the banks lie, 0 to 1 */
  fog: number;
  /** how thick the valley's own mist lies before the window, 0 to 1 */
  mist: number;
  /** the painted grade's morning haze; left out, none */
  haze?: number;
  /** how deep a passing cloud's shade lies over the house, 0 to 1 (painted-cloud-shade.ts depthAt); left out, none */
  cloud?: number;
  /** how dark a storm makes the day, in twentieths (storm-light.ts dayGloom); left out, none */
  gloom?: number;
  dim?: number;
  moonLift?: number;
  /** how much mist a cold rain leaves on a window with a fire behind it, 0 to 1 (day-air.ts `misted`); left out, none */
  misted?: number;
}

export interface WindowLook {
  /** what the painted noon in the panes is multiplied by */
  glass: number;
  /** the mist over the panes: its colour, and how much of them it hides */
  veil: number;
  veilTint: number;
  /** streaks of rain on the glass now, and their colour */
  drops: number;
  dropTint: number;
  dropLean?: number;
  /** the mist on the inside of the glass: how much of it shows, and its colour */
  mist: number;
  mistTint: number;
  /** the sun's patch on the floor and on the window's own wood, 0 to 1: none at night, under an overcast sky or in thick mist */
  sun: number;
}

type Rgb = readonly [number, number, number];

/** What a room's own light leaves of the view at night, by channel: a small cold blue beside the warm room, a little dimmer than the land outside is. */
const PANE_COLD: Rgb = [0.8, 0.92, 1.06];

/** The most streaks a window holds. */
export const DROPS = 8;
/** The most of the view the mist hides: the shape of the land stays. */
const VEIL_MOST = 0.86;
/** The hour the panes were painted at, in a clear sky. */
const PAINTED_AT = 13 * 60;
/** A middle tone, to read the light on. */
const TONE = 0.55;

/** The colour a middle tone of the land has at a minute, under this sky, as the valley's own light and grade give it. */
export function landTone(rows: readonly LightRow[], minute: number, light: number, gloom = 0): Rgb {
  const l = stormLit(afternoonLit(litAt(rows, minute), minute, gloom), gloom);
  const sun = l.elev * light;
  const lit = [0, 1, 2].map((c) => Math.min(1, TONE * (l.amb[c]! + l.sun[c]! * sun))) as [number, number, number];
  return applyGrade(lit, stormGrade(gradeAt(rows as readonly { minute: number; grade?: Partial<GradeRow> }[], minute), gloom));
}

const hex = (c: readonly number[]): number => c.reduce((n, v) => n * 256 + Math.round(255 * Math.min(1, Math.max(0, v))), 0);
const channels = (c: number): Rgb => [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const shadeBack = (o: Outside, shade: Rgb | undefined, c: number): number => shade ? 1 / Math.max(0.05, 1 + (shade[c]! - 1) * o.night) : 1;

/**
 * The banks and the mist a window looks on. `drawn` is how thick the valley's mist lies before it, undefined where the land draws neither mist nor banks (a painted land): then only a day of fog
 * is seen, and never the hour's banks nor the mist of the map's edge, which would stand white in the panes at noon with a clear valley outside the door.
 */
export function hazeOutside(minute: number, air: Pick<SteadyAir, 'mist'>, fogLook: number, drawn: number | undefined): Pick<Outside, 'fog' | 'mist'> {
  return { fog: bankFog(drawn === undefined ? 0 : fogStrength(minute), air.mist, fogLook), mist: drawn ?? 0 };
}

/** How much of the sky before the window is hidden: a pane looks along the banks and not down through them, so the same fog lies twice in its way. */
export function veilOf(o: Pick<Outside, 'fog' | 'mist' | 'haze'>): number {
  const thick = Math.max(1 - (1 - o.fog) ** 2, o.mist) + (o.haze ?? 0);
  return VEIL_MOST * Math.min(1, Math.max(0, thick));
}

/** The share of the sun's patch: the sun table's own measure of the shadows it casts at this hour, gone under an overcast sky and behind mist, and dimmed by a passing cloud as the shadows outside are. */
export function sunPatch(rows: readonly LightRow[], o: Outside): number {
  if (o.dim === undefined && isOvercast(o.light)) return 0;
  const most = Math.max(...rows.map((r) => r.al));
  return most > 0 ? Math.max(0, (litAt(rows, o.minute).al / most) * (1 - o.night) * (1 - veilOf(o) / VEIL_MOST) * sunStrength(1, o.cloud ?? 0) * (o.dim === undefined ? 1 : Math.max(0, (o.light - OVERCAST) / (1 - OVERCAST)))) : 0;
}

/**
 * The window now. `shade` is what the room's night leaves of the wall around the window (room-shade.ts), per channel: the shade lies over the panes too, so they are given back what it will
 * take, and the night outside is dark once and not twice.
 */
export function windowLook(o: Outside, shade?: Rgb, rows: readonly LightRow[] = lightRowsOf({ id: '' })): WindowLook {
  const noon = landTone(rows, PAINTED_AT, 1);
  const now = landTone(rows, o.minute, o.light, o.gloom);
  // a room that lays no night of its own leaves the view as it is outside
  const back = now.map((_, c) => shadeBack(o, shade, c));
  const light = now.map((v, c) => (v * (1 + (o.moonLift ?? 0)) / noon[c]!) * (shade ? 1 + (PANE_COLD[c]! - 1) * o.night : 1));
  const tint = (c: readonly number[]): number => hex(c.map((v, i) => v * Math.min(1, light[i]! * back[i]!)));
  return {
    glass: tint([1, 1, 1]),
    veil: Math.round(veilOf(o) * 100) / 100,
    veilTint: tint(BANK_RGB.body.map((v) => v / 255)),
    drops: Math.round(DROPS * rainAnswer(o.rain)),
    dropTint: tint(channels(RAIN_RGB)),
    dropLean: leanOf(o.windX ?? 0),
    mist: o.misted ?? 0,
    // it lies on the room's side of the glass, so the room's light is on it and not the hour's
    mistTint: hex(MIST_INK.map((v, c) => v * back[c]!)),
    sun: Math.round(sunPatch(rows, o) * 100) / 100,
  };
}

/** One pane of a window, in the window's art pixels. */
export type Pane = readonly [x: number, y: number, w: number, h: number];

type Ground = { x: number; y: number };
export type PanePoint = { house?: string; x: number; y: number; w: number };
export type PaneInk = { tint: number; alpha: number };

/** The lower panes hold the painted land. Leave their edges clear and place nearer lights lower and wider. */
export function panePoints(at: Ground, face: Opening['face'], own: string, windows: readonly (Ground & { house: string })[], lamps: readonly Ground[], panes: readonly Pane[]): PanePoint[] {
  if (face === 'up' || panes.length === 0) return [];
  const side = face === 's' || face === 'n';
  const candidates = [...windows.filter((p) => p.house !== own), ...lamps.map((p) => ({ ...p, house: undefined }))]
    .map((p) => ({ house: p.house, across: side ? p.x - at.x : p.y - at.y, ahead: (side ? p.y - at.y : p.x - at.x) * (face === 's' || face === 'e' ? 1 : -1) }))
    .filter((p) => p.ahead > 0)
    .sort((a, b) => Math.hypot(a.across, a.ahead) - Math.hypot(b.across, b.ahead));
  const chosen = candidates.filter((p, i) => candidates.findIndex((q) => q.house === p.house) === i).slice(0, 3);
  const row = Math.max(...panes.map((p) => p[1]));
  const columns = panes.filter(([, y, w, h]) => y === row && w >= 5 && h >= 9)
    .flatMap((pane) => Array.from({ length: pane[2] - 4 }, (_, i) => ({ pane, x: pane[0] + 1 + i }))).sort((a, b) => a.x - b.x);
  if (columns.length < chosen.length) return [];
  const span = Math.max(1, ...chosen.map((p) => Math.abs(p.across)));
  let previous = -1;
  return chosen.map((p, depth) => ({ ...p, depth })).sort((a, b) => a.across - b.across).map((p, i) => {
    const target = Math.round((0.5 + p.across / (2 * span)) * (columns.length - 1));
    previous = Math.max(previous + 1, Math.min(target, columns.length - chosen.length + i));
    const { x, pane: [, y, , h] } = columns[previous]!;
    return { house: p.house, x, y: y + h - 4 - p.depth * 2, w: p.depth === 0 ? 2 : 1, depth: p.depth };
  }).sort((a, b) => a.depth - b.depth);
}

export function paneInk(o: Outside, shade: Rgb | undefined, share: number, lamp: boolean): PaneInk {
  const rgb = lamp ? STORM_LAMP.heart.map((v) => v / 255) : (o.gloom ?? 0) >= 0.4 ? STORM_PANE.glass[2].map((v) => v / 255) : channels(WINDOW.lit[0]);
  const back = rgb.map((v, c) => v * shadeBack(o, shade, c));
  // the strongest channel is the ceiling and the others come down with it: cut one by one, a warm light turns lemon
  const over = Math.max(1, ...back);
  return { tint: hex(back.map((v) => v / over)), alpha: share * (1 - veilOf(o) / VEIL_MOST) };
}

/** Where streak `i` is at a time, written into `out`: it falls down its own pane from the top edge to the bottom one and is as long as the pane has room for, so nothing of it is outside the glass. */
export function dropAt(panes: readonly Pane[], i: number, ms: number, out: { x: number; y: number; h: number; dx?: number }, lean = 0): void {
  const [x, y, w, h] = panes[i % panes.length]!;
  const long = 5;
  const fall = 520 + 90 * (i % 3);
  const turn = ms / fall + i * 0.37;
  const pass = Math.floor(turn);
  const top = Math.floor((turn - pass) * (h + long)) - long;
  const start = Math.max(0, top);
  const end = Math.min(h, top + long);
  const dx = Math.max(-w + 1, Math.min(w - 1, Math.max(0, end - start) * lean));
  const base = ((i * 5 + pass * 7) % w) + start * lean;
  out.x = x + Math.max(-Math.min(0, dx), Math.min(w - 1 - Math.max(0, dx), base));
  if (out.dx !== undefined) out.dx = dx;
  out.y = y + Math.max(0, top);
  out.h = Math.max(0, Math.min(h, top + long) - Math.max(0, top));
}

/** A shaft of sun in a room's picture, in art pixels: its two sides at the row it leaves the window (`y0`), the row it ends on, and how far it goes right for each row it falls. */
export interface Beam {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  lean: number;
}

/** The motes a shaft holds. */
export const MOTES = 10;

/**
 * Where mote `i` of a shaft hangs at a time, written into `out`, and how much of it shows (0 to 1): it sinks slowly along the shaft, sways a little, comes out of the air at the top and goes back
 * into it before the floor, and never leaves the shaft's sides. The time is all it reads: the same moment always shows the same dust.
 */
export function moteAt(b: Beam, i: number, ms: number, out: { x: number; y: number; a: number }): void {
  const fall = 15000 + 2300 * (i % 4);
  const turn = ms / fall + i * 0.618;
  const pass = Math.floor(turn);
  const t = turn - pass;
  const lane = (i * 0.382 + pass * 0.29) % 1;
  const sway = 0.06 * Math.sin(ms / 2300 + i * 1.7);
  const y = b.y0 + t * (b.y1 - b.y0);
  out.x = b.x0 + (b.x1 - b.x0) * (0.12 + 0.76 * lane + sway) + b.lean * (y - b.y0);
  out.y = y;
  out.a = Math.sin(Math.PI * t) * (0.55 + 0.3 * Math.sin(ms / 1500 + i * 2.3));
}
