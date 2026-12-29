/**
 * The one state of the air: every number the sky hands the world at a moment, worked out from the clock and the days' draws.
 *
 * Nothing is stored. `airAt` is a pure function of the sky's days (the kernel's word and one draw a day), the world's card, the tick
 * and the real date, so a reload, a replay, two players and both doors read the same air (decisions/2026-12-23-one-air.md).
 *
 * The readers stand on `steadyAir` first: the same names holding what the game draws today, one weather from noon to noon. Each number
 * then goes over to `airAt`, one change at a time, and its readers stay as they are.
 *
 * The weather day is the kernel's: it turns at noon (`dayOf`, tick 0 is noon). A weather has a course inside it: a spell gathers,
 * the wind rises, the rain comes and leaves, the ground dries. A spell is planned in whole ticks and permille (`spellsOf`), and it
 * may start gathering before its own day and dry after it, which is why four days are read.
 *
 * The promise to the kernel's word, which a rule reads and a player must be able to see: on a rain day the cloud never falls under
 * half and from its first minute on it rains or the ground is wet (the first drop falls as the day turns, so the air has no
 * step there); on a clear or a fog day no drop falls; on a fog day the mist never falls under its floor.
 */
import type { RegionCardDef, WeatherName } from '@game/schema';

import { OVERCAST } from './painted-sun';
import { FOG_DAY_FLOOR } from './rain';
import { CLOUD_BUCKETS, cloudBucket, cloudCover } from './sky';
import { seasonOf } from './season';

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

type AirDef = NonNullable<RegionCardDef['air']>;
/** A dial's name: its group and its own word in the region card's `air`, and the card's `look` beside them. */
export type Dial = { [G in keyof AirDef]-?: `${G}.${Extract<keyof NonNullable<AirDef[G]>, string>}` }[keyof AirDef] | 'look.rain' | 'look.fog';
/** A region's air, complete, as `airAt` reads it: shares 0 to 1, times in game hours, the wind's direction in radians. */
export type AirCard = Readonly<Record<Dial, number>>;

/**
 * A region's air from the cards of the map: the base card's dials (the card the map itself names; `pnpm check` holds that it writes
 * every one) with the region's own laid over, and the region's own `look`. The cards write thousandths, since the bundle holds
 * integers only; the ranges and the names are the schema's (`RegionCard.air`). The odds of a day's word stay the kernel's.
 */
export function airCard(base: RegionCardDef, own: RegionCardDef = base): AirCard {
  const card: Record<string, number> = { 'look.rain': own.look.rain / 1000, 'look.fog': own.look.fog / 1000 };
  for (const { air } of [base, own]) for (const [group, dials] of Object.entries(air ?? {})) for (const [key, value] of Object.entries(dials)) card[`${group}.${key}`] = value / 1000;
  return card as AirCard;
}

/** A share out of a thousand draws. */
const permille = (share: number): number => Math.round(share * 1000);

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
 * The spells of a day. A rain day holds one long spell or two short ones, the first coming on from the day's first minute;
 * between two and after the last it is dry under the day's cloud; a clear or a fog day holds none. Each spell keeps the ground wet until the next one or until the
 * day has turned.
 */
export function spellsOf(day: SkyDay, card: AirCard, dayLengthMs: number): readonly Spell[] {
  if (day.word !== 'rain') return NO_SPELLS;
  const hour = Math.floor(dayLengthMs / 24);
  const h = (hours: number): number => Math.round(hours * hour);
  const d = day.draw;
  const two = pick(d, 1) % 2 === 0;
  const storm = pick(d, 2) % 1000 < permille(card['storm.share']);
  const second = pick(d, 3) % 2 === 0;
  const spell = (first: number, salt: number, bodyLo: number, bodyHi: number, onsetHi: number, charged: boolean): Spell => ({
    first,
    onset: between(d, salt, h(card['spell.onset_min']), h(Math.max(card['spell.onset_min'], onsetHi))),
    body: between(d, salt + 1, h(bodyLo), h(bodyHi)),
    clearing: between(d, salt + 2, h(card['spell.clear_min']), h(Math.max(card['spell.clear_min'], card['spell.clear_max']))),
    dry: between(d, salt + 3, h(card['spell.dry_min']), h(Math.max(card['spell.dry_min'], card['spell.dry_max']))),
    // most rains are light or strong; the few near the top and every storm are the downpours
    peak: charged ? 1000 : Math.round(permille(card['rain.peak_min']) + (1000 - permille(card['rain.peak_min'])) * unit(d, salt + 4) ** 1.5),
    charged,
  });
  const stretch = (s: Spell, until: number): Spell => ({ ...s, dry: Math.max(s.dry, until - (s.first + s.onset + s.body)) });
  if (!two) return [stretch(spell(0, 10, 9, 13, card['spell.onset_max'], storm), dayLengthMs + hour)];
  const a = spell(0, 10, 4, 7, card['spell.onset_max'], storm && !second);
  const b = spell(between(d, 20, h(13), h(14.5)), 21, 4, 6, 1, storm && second);
  // the first keeps the ground wet until the second has wetted it, the second until the day has turned
  return [stretch(a, b.first + hour), stretch(b, dayLengthMs + hour)];
}
const NO_SPELLS: readonly Spell[] = [];

/** How long the wind takes to change side inside a rain, in game hours (an hour is 50 real seconds). Proposal of 27.12, judged on the film. */
export const TURN_HOURS = 1;

/** Whether the rain of this day turns the wind to the other side: half the rain days, by the day's draw. */
const turnsLeft = (draw: number): boolean => pick(draw, 6) % 2 === 0;

/**
 * How far a spell has turned the wind to the other side at `at` ticks of its day, 0 to 1: once its rain has come on whole, over TURN_HOURS, held while it rains, and back while the cloud leaves,
 * so a dry day blows the valley's own way.
 */
function turnOf(s: Spell, draw: number, at: number, hour: number): number {
  if (!turnsLeft(draw)) return 0;
  const from = s.first + s.onset;
  const end = from + s.body;
  return ramp(at, from, from + TURN_HOURS * hour) * (1 - ramp(at, end, end + s.clearing));
}

/** The wind a day's rain brings: `strength` over still air (0 when no rain is near) and how far it has turned to the other side. */
export interface RainWind {
  strength: number;
  turn: number;
}

/**
 * The wind of a day's spells at `at` ticks of that day (under 0 for a rain still to come), added into `out`: it rises to the front's before the first drop, as strong as the rain is hard, holds
 * while it rains and leaves with the cloud. A storm's own strength goes by its dark (day-air.ts).
 */
export function rainWindInto(out: RainWind, spells: readonly Spell[], draw: number, card: AirCard, at: number, dayLengthMs: number): void {
  const hour = dayLengthMs / 24;
  for (const s of spells) {
    const end = s.first + s.onset + s.body;
    const come = ramp(at, s.first - card['spell.wind_lead'] * hour, s.first - 0.25 * hour) * (1 - ramp(at, end, end + s.clearing));
    out.strength = Math.max(out.strength, (1 + (card['wind.front'] - 1) * (s.peak / 1000)) * come);
    out.turn = Math.max(out.turn, turnOf(s, draw, at, hour));
  }
}

/** How hard a spell of a rain day falls at `at` ticks of that day, as a share of the card's look: it comes, swells and slackens, and goes. */
function fallOf(s: Spell, draw: number, at: number, hour: number): number {
  const end = s.first + s.onset + s.body;
  if (at <= s.first || at >= end) return 0;
  const swell = 0.75 + 0.25 * Math.sin((2 * Math.PI * 2 * (at - s.first)) / s.body + (pick(draw, 70) / 65536) * 2 * Math.PI);
  return (s.peak / 1000) * ramp(at, s.first, s.first + s.onset) * (1 - ramp(at, end - 0.75 * hour, end)) * swell;
}

/** the pieces a spell is cut into for the ground */
const SLICES = 12;

/**
 * The rain of a day as the ground takes it (wet-core.ts): each spell in even pieces of one strength, in ms from the day's start, 1 being the approved rain. Between two spells and after the
 * last nothing falls. The spells of a day do not overlap (day-air.test.ts).
 */
export function fallsOf(day: SkyDay, card: AirCard, dayLengthMs: number): { from: number; to: number; strength: number }[] {
  const hour = dayLengthMs / 24;
  return spellsOf(day, card, dayLengthMs).flatMap((s) => {
    const ms = s.onset + s.body;
    const cut = (i: number): number => s.first + Math.round((ms * i) / SLICES);
    return Array.from({ length: SLICES }, (_, i) => {
      const strength = (card['look.rain'] * fallOf(s, day.draw, (cut(i) + cut(i + 1)) / 2, hour)) / FULL_RAIN;
      return { from: cut(i), to: cut(i + 1), strength };
    });
  });
}

/** How near a charged spell is to a strike: it builds over the hush before the rain and through its first part, and is spent before the rain ends. */
function chargeOf(s: Spell, at: number, hush: number): number {
  if (!s.charged) return 0;
  const rise = 0.3 * ramp(at, s.first - hush, s.first) + 0.7 * ramp(at, s.first, s.first + s.onset + s.body / 3);
  return rise * (1 - ramp(at, s.first + s.onset + (2 * s.body) / 3, s.first + s.onset + s.body));
}

/** How dark a storm of this charge makes the land by day: half-way as the thunder begins (nature-schedule.ts THUNDER_CHARGE), whole a little after. */
const gloomOf = (charge: number): number => ramp(charge, 0.3, 0.7);

/**
 * The share of its light a lamp, a lit window and a torch by day burn with in this gloom, as `PoolLight.share`: from half to whole, as the evening brings them (light.ts GATES), and up to that half over the tenth before it, so a window the storm alone lights does not go out in one step as the night overtakes it.
 * A light that has its own hour takes the larger of the two, so the lamps, the windows and the torch come on together and none goes out as the evening meets the storm.
 */
export const gloomShare = (gloom: number): number => (gloom >= 0.5 ? gloom : Math.max(0, gloom - 0.4) * 5);

/** The cloud and the wind a day carries apart from its spells: four keys a day, eased from one to the next across the turn of a day. */
function cloudKey(day: SkyDay, card: AirCard, i: number): number {
  const u = unit(day.draw, 30 + i);
  if (day.word === 'rain') return 0.55 + 0.4 * u;
  if (day.word === 'fog') return card['light.deck'] + (1 - card['light.deck']) * 0.75 * u;
  const kind = pick(day.draw, 4) % 1000;
  if (kind < permille(card['clear.cloudless'])) return 0.12 * u;
  if (kind < permille(card['clear.cloudless'] + card['clear.grey'])) return 0.6 + 0.35 * u;
  return 0.15 + 0.4 * u;
}
function windKey(day: SkyDay, card: AirCard, i: number): number {
  const u = unit(day.draw, 40 + i);
  if (day.word === 'fog') return (0.05 + 0.15 * u) * card['wind.strength'];
  if (day.word === 'rain') return (0.5 + 0.5 * u) * card['wind.strength'];
  const windy = pick(day.draw, 5) % 1000 < permille(card['clear.windy']);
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

/** The day's own wind at a tick counted from its start, as `airAt` reads it before any front: 0 still, 1 the valley's gust as drawn. The wind's sound asks it. */
export function calmWindAt(card: AirCard, today: SkyDay, tomorrow: SkyDay, at: number, dayLengthMs: number): number {
  return keyed(windKey, today, tomorrow, card, Math.max(0, Math.min(dayLengthMs - 1, at)), dayLengthMs);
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

/** The warmth of the air, -1 to 1: the sun brings it, less through a deck, and the rain takes some. */
export const warmOf = (card: Pick<AirCard, 'warm.day'>, sun: number, light: number, rain: number): number => clamp(-0.3 + card['warm.day'] * sun * (0.4 + 0.6 * light) - 0.25 * rain, -1, 1);

/** How cold it is against a window, 0 to 1, from the air's warmth and its season: whole on a wet winter's night, little of it at a winter's noon, and none on any summer's night. */
export const coldOf = (warm: number, season: number): number => ramp(0.35 * Math.cos((season * Math.PI) / 2) - warm, 0.2, 0.6);

/** The air at a moment. Every number is 0 to 1 unless its line says otherwise. */
export interface Air {
  /** the sun's height, 0 below the rim */
  sun: number;
  /** moonlight reaching the ground: the moon's face by the night, less the cloud */
  moon: number;
  /** where the real year stands, 0 to 4 (season.ts): a whole number is the middle of a season, 0 and 4 winter's */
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
  /**
   * how dark a storm makes the land by day, 0 on any other day or rain and 1 at its darkest: the one number the storm's light, the lamps, the lit windows and a torch by day read.
   * It says nothing of the night, which keeps its own hours, and no rule reads it: a dark storm is not a night
   */
  gloom: number;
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
  sun: 0, moon: 0, season: 0, cloud: 0, rain: 0, wind: { strength: 0, direction: 0, gustiness: 0 }, mist: 0, haze: 0, charge: 0, gloom: 0, wet: 0, warm: 0,
  light: 1, dark: 0, evening: { calm: 1, grey: 0, afterRain: 0, haze: 0 },
});

/**
 * The air at `tick`, written into `out` (one reused object, no allocation a call beyond a rain day's spell plan).
 * `sky.today` is the weather day the tick falls in; `dateMs` is the real date, for the moon and the season.
 */
export function airAt(sky: Sky, card: AirCard, tick: number, dateMs: number, out: Air): Air {
  const D = sky.dayLengthMs;
  const hour = D / 24;
  const x = ((tick % D) + D) % D;
  const days = [sky.yesterday, sky.today, sky.tomorrow] as const;
  const gather = card['spell.gather'] * hour;
  const lead = card['spell.wind_lead'] * hour;
  const hush = card['spell.hush'] * hour;

  let deck = 0;
  let rain = 0;
  let front = 0;
  // the fronts and their storms, each weighed by how far its front has come, so two that meet blend
  let fronts = 0;
  let stormy = 0;
  let turn = 0;
  let charge = 0;
  let wet = 0;
  let fog = 0;
  for (let k = 0; k < 3; k++) {
    const day = days[k]!;
    const at = x - (k - 1) * D; // the tick as this day counts it: past its end for yesterday, before its start for tomorrow
    if (day.word === 'fog') {
      const level = Math.min(1, (card['fog.floor'] + (1 - card['fog.floor']) * 0.6 * keyed(fogKey, day, day, card, clamp(at, 0, D - 1), D)) * card['look.fog']);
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
      turn = Math.max(turn, turnOf(s, day.draw, at, hour)); // half the fronts turn the wind to the other side
      rain = Math.max(rain, card['look.rain'] * fallOf(s, day.draw, at, hour));
      charge = Math.max(charge, chargeOf(s, at, hush));
      if (at > s.first) wet = Math.max(wet, ramp(at, s.first, s.first + hour) * (at <= end ? 1 : clamp(1 - (at - end) / s.dry)));
    }
  }

  const cloud = Math.max(keyed(cloudKey, sky.today, sky.tomorrow, card, x, D), deck);
  const sun = sunOf(sky.rows, ((x + D / 2) % D) * (1440 / D));
  const calm = keyed(windKey, sky.today, sky.tomorrow, card, x, D);
  const target = card['wind.front'] + (card['wind.storm'] - card['wind.front']) * (fronts > 0 ? stormy / fronts : 0);
  const strength = calm * (1 - front) + Math.max(calm, target) * front;

  // the sun's share as a level: whole until the cloud closes, the overcast floor under a deck
  const closed = clamp((cloud - card['light.fall_from']) / Math.max(0.001, card['light.deck'] - card['light.fall_from']));
  const light = Math.round((1 - (1 - card['light.overcast']) * closed) * 20) / 20;
  const night = card['night.dark'] * (1 - clamp(sun / card['night.dusk_sun']));
  const dim = Math.min(card['dim.cap'], card['dim.cloud'] * closed + rain * (card['dim.rain'] + (card['dim.storm'] - card['dim.rain']) * charge));

  const start = hazeBy(sky.yesterday, sky.ago);
  const haze = card['haze.max'] * (sky.today.word === 'rain' ? start * (1 - ramp(x, 0, 2 * hour)) : start + (hazeBy(sky.today, sky.yesterday) - start) * (x / D));

  out.sun = sun;
  out.season = seasonOf(dateMs);
  out.cloud = cloud;
  out.rain = rain;
  out.wind.strength = strength;
  out.wind.direction = card['wind.from'] + keyed(veerKey, sky.today, sky.tomorrow, card, x, D) + (Math.PI - 2 * card['wind.from']) * turn;
  out.wind.gustiness = card['wind.gust'] + (0.85 - card['wind.gust']) * front;
  out.mist = Math.max(fog, card['mist.after_rain'] * wet * (1 - clamp(rain * 4)) * (1 - sun) * (1 - clamp(strength)));
  out.haze = haze;
  out.charge = charge;
  out.gloom = gloomOf(charge);
  out.wet = wet;
  out.warm = warmOf(card, sun, light, rain);
  out.moon = moonFace(dateMs) * (1 - ramp(sun, 0, 0.15)) * (1 - cloud);
  out.light = light;
  out.dark = night + (1 - night / Math.max(0.001, card['night.dark'])) * dim;
  out.evening.grey = closed;
  out.evening.afterRain = wet * (1 - closed);
  out.evening.haze = haze * Math.max(0, 1 - out.evening.grey - out.evening.afterRain);
  out.evening.calm = Math.max(0, 1 - out.evening.grey - out.evening.afterRain - out.evening.haze);
  return out;
}

/** The numbers of the air that already have a reader. The others have none, so a day that holds still does not name them. */
export type SteadyAir = Pick<Air, 'cloud' | 'rain' | 'charge' | 'gloom' | 'light' | 'mist'>;

/** The dials a steady day reads. */
export type SteadyCard = Pick<AirCard, 'look.rain' | 'look.fog' | 'fog.floor' | 'light.overcast'>;

/** The steady dials of a map with no region card (an extension's, a test's): the valley's, as the code has them. */
const NO_CARD: SteadyCard = { 'look.rain': 1, 'look.fog': 1, 'fog.floor': FOG_DAY_FLOOR, 'light.overcast': OVERCAST };

/** The steady dials of a region: its own card over the map's base card, and the code's own where neither writes an `air`. */
export function steadyCard(base: RegionCardDef | undefined, own: RegionCardDef | undefined = base): SteadyCard {
  return own ? { ...NO_CARD, ...airCard(base ?? own, own) } : NO_CARD;
}

/** Where the rain as it was approved stands on the air's one scale of 0 to 1; above it the rain grows to a downpour. A rain that is held, or has no plan, stands here. */
export const FULL_RAIN = 0.65;

/** What answers the rain and is not its painted drawing (a fire, a window's streaks, the butterflies): whole from the approved rain on, so a downpour above it takes nothing from them. */
export const rainAnswer = (rain: number): number => clamp(rain / FULL_RAIN);

/** Whether a storm over a region thunders: only where the whole rain falls, as it always was. */
const thunders = (card: Pick<AirCard, 'look.rain'>): boolean => card['look.rain'] >= 1;

export const newSteadyAir = (): SteadyAir => ({ cloud: 0, rain: 0, charge: 0, gloom: 0, light: 1, mist: 0 });

/**
 * The air of a day whose weather holds from noon to noon, written into `out`: under rain or fog the whole sky is one deck and the sun is
 * its overcast floor, on any other day the cloud is the day's own cover and the sun is whole. No word (an old server) is a clear day.
 * `held` is a cloud a still or a test picks (an index of `CLOUD_BUCKETS`); it moves the cloud alone, as it always did.
 */
export function steadyAir(word: WeatherName | undefined, day: number, card: SteadyCard, out: SteadyAir, held?: number): SteadyAir {
  const deck = word === 'rain' || word === 'fog';
  out.cloud = CLOUD_BUCKETS[held ?? (deck ? CLOUD_BUCKETS.length - 1 : cloudBucket(cloudCover(day)))]!;
  out.rain = word === 'rain' ? card['look.rain'] * FULL_RAIN : 0;
  out.charge = word === 'rain' && thunders(card) ? 1 : 0;
  // a held rain stands as it was approved: it thunders, and it is no dark storm
  out.gloom = 0;
  out.light = deck ? card['light.overcast'] : 1;
  out.mist = word === 'fog' ? card['fog.floor'] * card['look.fog'] : 0;
  return out;
}

/**
 * The rain of the moment laid over a steady day: the day's own spells, planned once a day and a card by whoever keeps `spells` (`spellsOf`).
 * The rain and its charge move; the cloud, the light and the mist stay the day's. On a day of no rain it changes nothing.
 */
export function rainNow(spells: readonly Spell[], card: AirCard, draw: number, at: number, dayLengthMs: number, out: SteadyAir): void {
  if (spells.length === 0) return;
  const hour = dayLengthMs / 24;
  out.rain = 0;
  out.charge = 0;
  for (const s of spells) {
    out.rain = Math.max(out.rain, card['look.rain'] * fallOf(s, draw, at, hour));
    if (thunders(card)) out.charge = Math.max(out.charge, chargeOf(s, at, card['spell.hush'] * hour));
  }
  out.gloom = gloomOf(out.charge);
}
