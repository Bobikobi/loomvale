/**
 * The one state of the air: every number the sky hands the world at a moment, worked out from the clock and the days' draws.
 *
 * Nothing is stored. `airAt` is a pure function of the sky's days (the kernel's word and one draw a day), the world's card, the tick
 * and the real date, so a reload, a replay, two players and both doors read the same air. This file is the pure half: no reader
 * takes its numbers yet, and no picture changes (decisions/2026-12-23-one-air.md).
 *
 * The weather day is the kernel's: it turns at noon (`dayOf`, tick 0 is noon). A weather has a course inside it: a spell gathers,
 * the wind rises, the rain comes and leaves, the ground dries. A spell is planned in whole ticks and permille (`spellsOf`), and it
 * may start gathering before its own day and dry after it, which is why four days are read.
 *
 * The promise to the kernel's word, which a rule reads and a player must be able to see: on a rain day the cloud never falls under
 * half and from its first minute on it rains or the ground is wet (the first drop falls as the day turns, so the air has no
 * step there); on a clear or a fog day no drop falls; on a fog day the mist never falls under its floor.
 */
import type { WeatherName } from '@game/schema';

/** A day of the sky as the kernel hands it out: its word, and one 32-bit draw for the region and the day. */
export interface SkyDay {
  readonly word: WeatherName;
  readonly draw: number;
}

/** What `airAt` is given about the sky: the day's length, the land's sun by the minute, and four days round the tick's own. */
export interface Sky {
  readonly dayLengthMs: number;
  /** the land's light table: the sun's height by the minute of the day, the lowest value being the night's */
  readonly rows: readonly { readonly minute: number; readonly elev: number }[];
  /** two days back: the haze needs to know whether yesterday followed rain */
  readonly ago: SkyDay;
  readonly yesterday: SkyDay;
  readonly today: SkyDay;
  readonly tomorrow: SkyDay;
}

type DialRow = readonly [key: string, min: number, max: number, valley: number, from: string];

/** A dial whose strength the owner has not judged yet: it carries a starting number and changes nothing a player sees today. */
const WAITS = 'waits for the strip';

/**
 * Every dial of a world's air: its range, the valley's value, and where that value comes from. A value marked `today` is the
 * game's own number at this moment and a test holds the two together; one marked `decided` is written in a decision or a design
 * page; one marked "waits for the strip" is a starting number nothing reads yet. Times are in game hours, shares in 0 to 1,
 * odds and looks in the units the region card already uses.
 */
export const AIR_DIALS = [
  ['odds.rain', 0, 5000, 2000, 'today: the valley card, weather.rain (basis points of the days)'],
  ['odds.fog', 0, 5000, 1000, 'today: the valley card, weather.fog'],
  ['look.rain', 0, 2000, 1000, 'today: the valley card, look.rain (permille of the drawn rain)'],
  ['look.fog', 0, 2000, 1000, 'today: the valley card, look.fog'],
  ['fog.floor', 0, 1, 0.35, 'today: rain.ts FOG_DAY_FLOOR'],
  ['light.overcast', 0, 1, 0.2, 'today: painted-sun.ts OVERCAST'],
  ['light.deck', 0.5, 1, 0.8, 'today: sky.ts, the heaviest cloud bucket'],
  ['light.fallFrom', 0, 1, 0.55, WAITS],
  ['storm.rain', 0, 2, 1, 'today: nature-schedule.ts THUNDER_RAIN'],
  ['storm.share', 0, 1000, 333, 'decided: one rain day in three as a starting number (the manager, 23.12)'],
  ['night.dark', 0, 1, 0.92, 'decided: NATURE 5, the night rule'],
  ['night.duskSun', 0.01, 1, 0.2, WAITS],
  ['moon.lift', 0, 0.3, 0.04, 'decided: NATURE 5, a full moon takes the night from 92% to 88%'],
  ['dim.cloud', 0, 1, 0.18, WAITS],
  ['dim.rain', 0, 1, 0.3, 'decided: NATURE 4, rain takes 30% of the day'],
  ['dim.storm', 0, 1, 0.4, 'decided: NATURE 4, a storm takes 40%'],
  ['dim.cap', 0, 1, 0.45, WAITS],
  ['wind.strength', 0, 3, 1, 'today: the one wind of every row of the light table, taken as 1'],
  ['wind.from', -3.1416, 3.1416, 0.2426, 'today: the light table, the way the gust travels (0.97, 0.24)'],
  ['wind.front', 0, 3, 1.6, WAITS],
  ['wind.storm', 0, 3, 2.5, WAITS],
  ['wind.gust', 0, 1, 0.3, WAITS],
  ['clear.cloudless', 0, 1000, 500, 'today: sky.ts, half the valley days carry no cloud'],
  ['clear.grey', 0, 1000, 120, WAITS],
  ['clear.windy', 0, 1000, 150, WAITS],
  ['spell.gather', 0.5, 6, 3, WAITS],
  ['spell.windLead', 0.5, 6, 1.5, WAITS],
  ['spell.hush', 0.1, 0.75, 0.5, WAITS],
  ['spell.onsetMin', 0.25, 3, 0.5, WAITS],
  ['spell.onsetMax', 0.25, 3, 2, WAITS],
  ['spell.clearMin', 0.5, 3, 1, WAITS],
  ['spell.clearMax', 0.5, 3, 2, WAITS],
  ['spell.dryMin', 1, 12, 3, WAITS],
  ['spell.dryMax', 1, 12, 10, WAITS],
  ['spell.deck', 0.8, 1, 0.9, WAITS],
  ['rain.peakMin', 100, 1000, 550, WAITS],
  ['mist.afterRain', 0, 1, 0.25, WAITS],
  ['haze.max', 0, 1, 1, WAITS],
  ['warm.day', 0, 2, 0.9, WAITS],
] as const satisfies readonly DialRow[];

export type Dial = (typeof AIR_DIALS)[number][0];
/** A world's air, complete: every dial has a value. */
export type AirCard = Readonly<Record<Dial, number>>;

/**
 * A world's card from what it writes: the valley's values with the world's own laid over. An unknown dial or a value outside
 * its range is refused by name, and a world that writes nothing gets the valley's air.
 */
export function airCard(over: Readonly<Record<string, number>> = {}): AirCard {
  const card: Record<string, number> = {};
  for (const [key, , , valley] of AIR_DIALS) card[key] = valley;
  for (const [key, value] of Object.entries(over)) {
    const row = (AIR_DIALS as readonly DialRow[]).find((r) => r[0] === key);
    if (!row) throw new Error(`air card: no dial is called "${key}"`);
    if (typeof value !== 'number' || !(value >= row[1] && value <= row[2])) throw new Error(`air card: "${key}" is ${String(value)}, outside ${row[1]} to ${row[2]}`);
    card[key] = value;
  }
  return card as AirCard;
}

/** The valley's own card: the base every other world is laid over. */
export const VALLEY_AIR: AirCard = airCard();

/** A rain spell inside its weather day, in whole ticks from the day's start; `peak` in permille of the card's look. */
export interface Spell {
  readonly first: number;
  readonly onset: number;
  readonly body: number;
  readonly clearing: number;
  readonly dry: number;
  readonly peak: number;
  readonly charged: boolean;
}

/** One of many 16-bit picks out of a day's draw. */
function pick(draw: number, salt: number): number {
  let h = (draw ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) % 65536;
}

/** A whole number from `lo` to `hi`, both ends in. */
const between = (draw: number, salt: number, lo: number, hi: number): number => lo + Math.floor((pick(draw, salt) * (hi - lo + 1)) / 65536);
const unit = (draw: number, salt: number): number => pick(draw, salt) / 65535;
const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
/** 0 before `a`, 1 after `b`, eased between. */
function ramp(x: number, a: number, b: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/**
 * The spells of a day. A rain day holds one long spell or two short ones, the first starting with the day so that the word is
 * true from its first minute; a clear or a fog day holds none. Each spell keeps the ground wet until the next one or until the
 * day has turned.
 */
export function spellsOf(day: SkyDay, card: AirCard, dayLengthMs: number): readonly Spell[] {
  if (day.word !== 'rain') return NO_SPELLS;
  const hour = Math.floor(dayLengthMs / 24);
  const h = (hours: number): number => Math.round(hours * hour);
  const d = day.draw;
  const two = pick(d, 1) % 2 === 0;
  const storm = pick(d, 2) % 1000 < card['storm.share'];
  const second = pick(d, 3) % 2 === 0;
  const spell = (first: number, salt: number, bodyLo: number, bodyHi: number, onsetHi: number, charged: boolean): Spell => ({
    first,
    onset: between(d, salt, h(card['spell.onsetMin']), h(Math.max(card['spell.onsetMin'], onsetHi))),
    body: between(d, salt + 1, h(bodyLo), h(bodyHi)),
    clearing: between(d, salt + 2, h(card['spell.clearMin']), h(Math.max(card['spell.clearMin'], card['spell.clearMax']))),
    dry: between(d, salt + 3, h(card['spell.dryMin']), h(Math.max(card['spell.dryMin'], card['spell.dryMax']))),
    peak: charged ? 1000 : between(d, salt + 4, card['rain.peakMin'], 1000),
    charged,
  });
  const stretch = (s: Spell, until: number): Spell => ({ ...s, dry: Math.max(s.dry, until - (s.first + s.onset + s.body)) });
  if (!two) return [stretch(spell(0, 10, 9, 13, card['spell.onsetMax'], storm), dayLengthMs + hour)];
  const a = spell(0, 10, 4, 7, card['spell.onsetMax'], storm && !second);
  const b = spell(between(d, 20, h(13), h(14.5)), 21, 4, 6, 1, storm && second);
  // the first keeps the ground wet until the second has wetted it, the second until the day has turned
  return [stretch(a, b.first + hour), stretch(b, dayLengthMs + hour)];
}
const NO_SPELLS: readonly Spell[] = [];

/** The cloud and the wind a day carries apart from its spells: four keys a day, eased from one to the next across the turn of a day. */
function cloudKey(day: SkyDay, card: AirCard, i: number): number {
  const u = unit(day.draw, 30 + i);
  if (day.word === 'rain') return 0.55 + 0.4 * u;
  if (day.word === 'fog') return card['light.deck'] + (1 - card['light.deck']) * 0.75 * u;
  const kind = pick(day.draw, 4) % 1000;
  if (kind < card['clear.cloudless']) return 0.12 * u;
  if (kind < card['clear.cloudless'] + card['clear.grey']) return 0.6 + 0.35 * u;
  return 0.15 + 0.4 * u;
}
function windKey(day: SkyDay, card: AirCard, i: number): number {
  const u = unit(day.draw, 40 + i);
  if (day.word === 'fog') return (0.05 + 0.15 * u) * card['wind.strength'];
  if (day.word === 'rain') return (0.5 + 0.5 * u) * card['wind.strength'];
  const windy = pick(day.draw, 5) % 1000 < card['clear.windy'];
  return (windy ? 0.9 + 0.6 * u : 0.15 + 0.75 * u) * card['wind.strength'];
}
const veerKey = (day: SkyDay, _card: AirCard, i: number): number => unit(day.draw, 50 + i) - 0.5;
const fogKey = (day: SkyDay, _card: AirCard, i: number): number => unit(day.draw, 60 + i);

function keyed(key: (day: SkyDay, card: AirCard, i: number) => number, today: SkyDay, tomorrow: SkyDay, card: AirCard, x: number, dayLengthMs: number): number {
  const span = dayLengthMs / 4;
  const i = Math.min(3, Math.floor(x / span));
  const a = key(today, card, i);
  const b = i < 3 ? key(today, card, i + 1) : key(tomorrow, card, 0);
  return a + (b - a) * ramp(x, i * span, (i + 1) * span);
}

/** How far the haze has built by the end of a day: none after rain, half after one dry day, whole after two. */
const hazeBy = (day: SkyDay, before: SkyDay): number => (day.word === 'rain' ? 0 : before.word === 'rain' ? 0.5 : 1);

/** The sun's height at a minute of the day, 0 at the night's level and 1 at the day's top, read from the land's rows. */
export function sunOf(rows: Sky['rows'], minute: number): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rows) {
    lo = Math.min(lo, r.elev);
    hi = Math.max(hi, r.elev);
  }
  if (!(hi > lo)) return 0;
  let a = rows[rows.length - 1]!;
  let b = rows[0]!;
  let from = a.minute - 1440;
  let to = b.minute;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.minute <= minute) {
      a = r;
      from = r.minute;
      b = rows[i + 1] ?? rows[0]!;
      to = rows[i + 1] ? b.minute : b.minute + 1440;
    }
  }
  const t = to > from ? clamp((minute - from) / (to - from)) : 0;
  return clamp((a.elev + (b.elev - a.elev) * t - lo) / (hi - lo));
}

/** The share of the moon's face that is lit on a real date, 0 at a new moon and 1 at a full one. */
export function moonFace(dateMs: number): number {
  const NEW_MOON_MS = 947182440000; // 6 January 2000, 18:14 UTC
  const MONTH_MS = 29.530588853 * 86_400_000;
  const age = (((dateMs - NEW_MOON_MS) % MONTH_MS) + MONTH_MS) % MONTH_MS;
  return (1 - Math.cos((2 * Math.PI * age) / MONTH_MS)) / 2;
}

/** The air at a moment. Every number is 0 to 1 unless its line says otherwise. */
export interface Air {
  /** the sun's height, 0 below the rim */
  sun: number;
  /** moonlight reaching the ground: the moon's face by the night, less the cloud */
  moon: number;
  /** where the real year stands, 0 to 4; 0 until the seasons are built */
  season: number;
  /** the share of the sky that is covered; from the card's deck up it is one deck with no gaps */
  cloud: number;
  /** water falling now, up to the card's look */
  rain: number;
  /** strength: 0 still, 1 the valley's gust as drawn, 2.5 a storm; direction: the way a gust travels, in radians; gustiness: how uneven */
  wind: { strength: number; direction: number; gustiness: number };
  /** water hanging in the low air */
  mist: number;
  /** the dry thickness of the far air */
  haze: number;
  /** how near the sky is to a strike */
  charge: number;
  /** how wet the world is, as a mean */
  wet: number;
  /** the warmth of the air, -1 to 1 */
  warm: number;
  /** the share of direct sun on the ground: 1 under a clear sky, the card's overcast under a deck, in steps of 1/20 */
  light: number;
  /** how dark the picture is: the night's own level, and by day what cloud and rain take */
  dark: number;
  /** the evening's four weights; they sum to 1 */
  evening: { calm: number; grey: number; afterRain: number; haze: number };
}

export const newAir = (): Air => ({
  sun: 0, moon: 0, season: 0, cloud: 0, rain: 0, wind: { strength: 0, direction: 0, gustiness: 0 }, mist: 0, haze: 0, charge: 0, wet: 0, warm: 0,
  light: 1, dark: 0, evening: { calm: 1, grey: 0, afterRain: 0, haze: 0 },
});

/**
 * The air at `tick`, written into `out` (one reused object, no allocation a call beyond a rain day's spell plan).
 * `sky.today` is the weather day the tick falls in; `dateMs` is the real date, for the moon.
 */
export function airAt(sky: Sky, card: AirCard, tick: number, dateMs: number, out: Air): Air {
  const D = sky.dayLengthMs;
  const hour = D / 24;
  const x = ((tick % D) + D) % D;
  const days = [sky.yesterday, sky.today, sky.tomorrow] as const;
  const gather = card['spell.gather'] * hour;
  const lead = card['spell.windLead'] * hour;
  const hush = card['spell.hush'] * hour;

  let deck = 0;
  let rain = 0;
  let front = 0;
  // the fronts' own turn of the wind and their storms, each weighed by how far its front has come, so two that meet blend
  let fronts = 0;
  let stormy = 0;
  let shift = 0;
  let charge = 0;
  let wet = 0;
  let fog = 0;
  for (let k = 0; k < 3; k++) {
    const day = days[k]!;
    const at = x - (k - 1) * D; // the tick as this day counts it: past its end for yesterday, before its start for tomorrow
    if (day.word === 'fog') {
      const level = Math.min(1, (card['fog.floor'] + (1 - card['fog.floor']) * 0.6 * keyed(fogKey, day, day, card, clamp(at, 0, D - 1), D)) * (card['look.fog'] / 1000));
      fog = Math.max(fog, level * ramp(at, -2 * hour, 0) * (1 - ramp(at, D, D + 2 * hour)));
    }
    if (day.word !== 'rain') continue;
    // a rain day never clears below half, and lets go of its cloud only after it has turned
    deck = Math.max(deck, 0.55 * ramp(at, -gather, 0) * (1 - ramp(at, D, D + 2 * hour)));
    for (const s of spellsOf(day, card, D)) {
      const end = s.first + s.onset + s.body;
      const leaving = 1 - ramp(at, end, end + s.clearing);
      // the deck is whole a while before the first drop, and with a short gathering half-way through it
      deck = Math.max(deck, card['spell.deck'] * ramp(at, s.first - gather, s.first - Math.min(0.75 * hour, gather / 2)) * leaving);
      const e = ramp(at, s.first - lead, s.first - 0.25 * hour) * (1 - 0.4 * ramp(at, s.first, s.first + s.onset)) * leaving;
      front = Math.max(front, e);
      fronts += e;
      if (s.charged) stormy += e;
      shift += e * (pick(day.draw, 6) % 2 === 0 ? 0.7 : -0.7); // a front turns the wind, each day's its own way
      if (at > s.first && at < end) {
        const swell = 0.85 + 0.15 * Math.sin((2 * Math.PI * 2 * (at - s.first)) / s.body + (pick(day.draw, 70) / 65536) * 2 * Math.PI);
        rain = Math.max(rain, (s.peak / 1000) * (card['look.rain'] / 1000) * ramp(at, s.first, s.first + s.onset) * (1 - ramp(at, end - 0.75 * hour, end)) * swell);
      }
      if (s.charged) {
        const rise = 0.3 * ramp(at, s.first - hush, s.first) + 0.7 * ramp(at, s.first, s.first + s.onset + s.body / 3);
        charge = Math.max(charge, rise * (1 - ramp(at, s.first + s.onset + (2 * s.body) / 3, end)));
      }
      if (at > s.first) wet = Math.max(wet, ramp(at, s.first, s.first + hour) * (at <= end ? 1 : clamp(1 - (at - end) / s.dry)));
    }
  }

  const cloud = Math.max(keyed(cloudKey, sky.today, sky.tomorrow, card, x, D), deck);
  const sun = sunOf(sky.rows, ((x + D / 2) % D) * (1440 / D));
  const calm = keyed(windKey, sky.today, sky.tomorrow, card, x, D);
  const target = card['wind.front'] + (card['wind.storm'] - card['wind.front']) * (fronts > 0 ? stormy / fronts : 0);
  const strength = calm * (1 - front) + Math.max(calm, target) * front;

  // the sun's share as a level: whole until the cloud closes, the overcast floor under a deck
  const closed = clamp((cloud - card['light.fallFrom']) / Math.max(0.001, card['light.deck'] - card['light.fallFrom']));
  const light = Math.round((1 - (1 - card['light.overcast']) * closed) * 20) / 20;
  const night = card['night.dark'] * (1 - clamp(sun / card['night.duskSun']));
  const dim = Math.min(card['dim.cap'], card['dim.cloud'] * closed + rain * (card['dim.rain'] + (card['dim.storm'] - card['dim.rain']) * charge));

  const start = hazeBy(sky.yesterday, sky.ago);
  const haze = card['haze.max'] * (sky.today.word === 'rain' ? start * (1 - ramp(x, 0, 2 * hour)) : start + (hazeBy(sky.today, sky.yesterday) - start) * (x / D));

  out.sun = sun;
  out.season = 0;
  out.cloud = cloud;
  out.rain = rain;
  out.wind.strength = strength;
  out.wind.direction = card['wind.from'] + keyed(veerKey, sky.today, sky.tomorrow, card, x, D) + (fronts > 0 ? (front * shift) / fronts : 0);
  out.wind.gustiness = card['wind.gust'] + (0.85 - card['wind.gust']) * front;
  out.mist = Math.max(fog, card['mist.afterRain'] * wet * (1 - clamp(rain * 4)) * (1 - sun) * (1 - clamp(strength)));
  out.haze = haze;
  out.charge = charge;
  out.wet = wet;
  out.warm = clamp(-0.3 + card['warm.day'] * sun * (0.4 + 0.6 * light) - 0.25 * rain, -1, 1);
  out.moon = moonFace(dateMs) * (1 - ramp(sun, 0, 0.15)) * (1 - cloud);
  out.light = light;
  out.dark = night + (1 - night / Math.max(0.001, card['night.dark'])) * dim;
  out.evening.grey = closed;
  out.evening.afterRain = wet * (1 - closed);
  out.evening.haze = haze * Math.max(0, 1 - out.evening.grey - out.evening.afterRain);
  out.evening.calm = Math.max(0, 1 - out.evening.grey - out.evening.afterRain - out.evening.haze);
  return out;
}
