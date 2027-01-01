import type { Air } from './air';

/** Smoke seconds in one second of the world: every time below is in smoke seconds, so the pace changes and the picture stays. */
export const SMOKE_PACE = 0.4;
/** Time is in ms at the source and in smoke seconds in flight. Positions and sizes are in world px. */
export const SMOKE_FULL = 20;
export const SMOKE_LITE = SMOKE_FULL / 2;
export const SMOKE_MAX_PUFFS = 64;
export const SMOKE_DRY_MS = 25_000;
export const SMOKE_RAIN_MS = 4000;
export const SMOKE_MIN_ALPHA = 0.012;
const LIFE = 2.9;
const MAX_LIFE = 2.92;
const RISE_TIME = 1.1;
const DRIFT_UP = 4;
/** The share of the wind's own sweep that no old smoke stands short of. */
const LEAST_SWEEP = 0.27;
/** A puff's first radius: wide enough that two births in a row touch as they leave the flame. */
const SEAT = 4.8;
const MAX_RADIUS = 19;
const WIND_PX_PER_LEAN = 42 / 1.65;
const STEADY_WIND = 0.55;
const HISTORY_STEP = 1000 / 30;
/** As long as the oldest puff lives, and a little over. */
const HISTORY_LENGTH = Math.ceil((MAX_LIFE + 0.3) * 1000 / SMOKE_PACE / HISTORY_STEP);
const X = 0, Y = 1, POWER = 2, GIRTH = 3, INK = 4, FEED = 5, WET = 6, WIND = 7, HEAT = 8, FIELDS = 9;

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const bound = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};

export function coolingSmoke(age: number): number {
  if (age < 0) return 1;
  const s = age / 1000;
  return (0.80 * Math.exp(-s / 12) + 0.20 * Math.exp(-s / 3)) * (1 - smooth((s - 10) / 15));
}

type SmokeAir = Pick<Air, 'sun' | 'season' | 'cloud' | 'rain' | 'wind' | 'mist' | 'haze' | 'charge' | 'gloom' | 'wet' | 'warm' | 'dark'>;

const VALLEY_AIR: SmokeAir = {
  sun: 0.86, season: 2, cloud: 0.15, rain: 0, wind: { strength: 0.3, direction: 0, gustiness: 0.36 },
  mist: 0, haze: 0, charge: 0, gloom: 0, wet: 0, warm: 0.64, dark: 0,
};

function newPuff() {
  return { id: 0, x: 0, y: 0, rx: 0, ry: 0, age: 0, progress: 0, alpha: 0, angle: 0, noise: 0, warmth: 0, wet: 0, cover: 1 };
}
export type SmokePuff = ReturnType<typeof newPuff>;

export function newFireSmoke(rng: () => number, camp = false) {
  return {
    camp, air: VALLEY_AIR, x: 0, y: 0, depth: 0,
    seenTall: 7, seenWide: 7, heat: 0.9, flare: 0, flame: 0.5, sink: 0, sinceFeed: Infinity, rain: 0, coolAge: -1, lean: 0,
    hearthX: 0, hearthY: 0, windAtHeight: undefined as ((x: number, y: number, height: number) => number) | undefined,
    /** World px from the root inside the flame to the flame's tip. */
    tipRise: undefined as number | undefined,
    seed: rng() * 2 ** 32 | 0, phase: rng() * 3.15, pigment: mix(-0.10, 0.10, rng()),
    source: new Float64Array(FIELDS), previous: new Float64Array(FIELDS),
    history: new Float64Array(FIELDS * HISTORY_LENGTH),
    puffs: Array.from({ length: SMOKE_MAX_PUFFS }, newPuff),
    puffCount: 0, frame: 0, last: -Infinity, tier: 0, cooling: 1, wet: 0, rootX: 0, rootY: 0,
  };
}
export type FireSmoke = ReturnType<typeof newFireSmoke>;

const slot = (frame: number) => ((frame % HISTORY_LENGTH + HISTORY_LENGTH) % HISTORY_LENGTH) * FIELDS;

function recordSource(s: FireSmoke, time: number, gap: number, entered: boolean): void {
  const src = s.source;
  s.previous.set(src);
  const follow = entered ? 1 : -Math.expm1(-gap / 180);
  const airFollow = entered ? 1 : -Math.expm1(-gap / 380);
  const live = s.coolAge < 0;
  // the flame's tip jumps from drawing to drawing: where and how hard smoke leaves it follows slowly, so births stay one column
  const slow = entered ? 1 : -Math.expm1(-gap / 900);
  const tall = bound(s.seenTall / 7, 0.18, 1.5);
  const girth = bound((tall * s.seenWide / 7) ** 0.43, 0.34, 1.22);
  const rain = s.wet = mix(s.wet, clamp(s.rain), airFollow);
  s.cooling = live ? mix(s.cooling, 1, follow) : coolingSmoke(s.coolAge);
  src[POWER] = mix(src[POWER]!, tall ** 0.69 * (0.77 + 0.23 * s.heat) * (0.42 + 0.58 * s.cooling), slow);
  src[GIRTH] = mix(src[GIRTH]!, girth, follow);
  const tip = s.y - (s.tipRise ?? 0);
  s.rootX = s.x;
  s.rootY = live && s.tipRise !== undefined
    ? Math.max(s.y, tip + s.seenTall * mix(0.25, 0.12, rain))
    : s.y;
  src[X] = mix(src[X]!, s.rootX, follow);
  src[Y] = mix(src[Y]!, s.rootY, slow);
  const feed = live ? Math.max(s.flare, 0.73 * smooth(s.sinceFeed / 240) * (1 - smooth((s.sinceFeed - 540) / 1100))) : 0;
  src[FEED] = mix(src[FEED]!, feed, follow);
  src[WET] = rain;
  src[HEAT] = mix(src[HEAT]!, s.heat, follow);
  // in the open the air over the ground moves between the gusts too: the weather's own wind leans the smoke, a gust adds to it
  const wind = s.windAtHeight
    ? STEADY_WIND * s.air.wind.strength * Math.cos(s.air.wind.direction) + 0.7 * s.windAtHeight(s.hearthX, s.hearthY, s.seenTall * 4 + 38)
    : s.lean;
  src[WIND] = mix(src[WIND]!, bound(wind * WIND_PX_PER_LEAN, -64, 64), airFollow);
  const mist = clamp(s.air.mist + 0.65 * s.air.haze);
  const fuel = bound(1 + (0.5 - s.flame) * 0.3 + 0.65 * s.sink, 0.62, 1.55);
  const ink = fuel * (1 + 0.16 * mist) * (1 - 0.39 * rain) * (0.58 + 0.42 * src[GIRTH]!)
    * (s.camp ? 1 : 0.93) * (live ? s.cooling : 0.74 * s.cooling);
  src[INK] = mix(src[INK]!, ink, airFollow);

  const frame = Math.floor(time / HISTORY_STEP);
  if (entered) {
    for (let i = 0; i < HISTORY_LENGTH; i++) s.history.set(src, i * FIELDS);
  } else {
    for (let i = s.frame + 1; i <= frame; i++) {
      const f = clamp((i * HISTORY_STEP - s.last) / gap);
      const at = slot(i);
      for (let k = 0; k < FIELDS; k++) s.history[at + k] = mix(s.previous[k]!, src[k]!, f);
    }
  }
  s.frame = frame;
}

function sample(s: FireSmoke, time: number, field: number): number {
  const frame = Math.min(s.frame, Math.floor(time / HISTORY_STEP));
  const start = frame * HISTORY_STEP;
  const a = s.history[slot(frame) + field]!;
  const newest = frame === s.frame;
  const b = newest ? s.source[field]! : s.history[slot(frame + 1) + field]!;
  return mix(a, b, clamp((time - start) / (newest ? s.last - start || HISTORY_STEP : HISTORY_STEP)));
}

function hash(n: number): number {
  n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
  n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
  return (n ^ (n >>> 15)) >>> 0;
}

export function stepFireSmoke(s: FireSmoke, time: number, tier: number): void {
  if (time === s.last && tier === s.tier) return;
  const gap = time - s.last;
  const entered = gap >= 850 || gap < 0;
  if (gap !== 0) recordSource(s, time, gap, entered);
  s.last = time;
  s.tier = tier;
  s.puffCount = 0;
  if (entered && s.coolAge >= SMOKE_DRY_MS) return;

  const lite = tier <= SMOKE_LITE;
  const now = time / 1000 * SMOKE_PACE;
  const first = Math.floor((now - MAX_LIFE) * SMOKE_FULL);
  const last = Math.ceil(now * SMOKE_FULL);
  // Old births composite first. Every second birth is shared by both tiers.
  for (let id = lite ? first + (first & 1) : first; id <= last; id += lite ? 2 : 1) {
    const key = Math.imul(id, 0x9e3779b1) ^ s.seed;
    const birthBits = hash(key);
    const born = (id + ((birthBits & 255) / 255 - 0.5) * 0.4) / SMOKE_FULL;
    const age = now - born;
    const life = Math.min(MAX_LIFE, LIFE * (0.75 + 0.5 * ((birthBits >>> 8) & 255) / 255));
    if (age <= 0 || age >= life) continue;
    const birth = born * 1000 / SMOKE_PACE;
    const sourceInk = sample(s, birth, INK);
    if (sourceInk < 0.022) continue;

    const wind = sample(s, birth, WIND);
    const windy = clamp(Math.abs(wind) / 42);
    const wetAtBirth = sample(s, birth, WET);
    const wet = mix(wetAtBirth, sample(s, birth + age * 550 / SMOKE_PACE, WET), 0.48);
    const feed = sample(s, birth, FEED);
    const shape = ((birthBits >>> 16) & 255) / 255;
    const size = 0.72 + 0.56 * shape;
    const girth = sample(s, birth, GIRTH) * (1 + 0.15 * feed);
    const flight = Math.max(0, age - 0.135);
    const rising = Math.exp(-flight / RISE_TIME);
    const heightScale = 101 * sample(s, birth, POWER) * (1 + 0.18 * feed) * (1 - 0.57 * wetAtBirth)
      / (1 + Math.abs(wind) / 15);
    const rise = heightScale * (1 - rising) + DRIFT_UP * flight;
    const expand = 7.9 * flight * (1 + 0.12 * windy);
    const radius = (SEAT * girth * (0.9 + 0.2 * shape) + expand * size) * (lite ? 1.13 : 1);
    // in still air a puff is drawn out upward, so the puffs of a column melt into one another
    const ry = Math.min(MAX_RADIUS, radius * mix(1 + 0.5 * smooth(flight / 0.3) * (1 - smooth((flight - 0.5) / 1.3)), 1 - 0.27 * smooth(flight / 0.55), windy));
    // Wind holds the rising stem narrow before the puffs open into the body.
    const rx = Math.min(MAX_RADIUS, radius * (1 + windy * mix(-0.48, 0.44, smooth(flight / 0.82))));
    const progress = age / life;
    const beatTime = born + s.phase;
    const beat = 1 + 0.12 * Math.sin(5.65 * beatTime + 1.3 * Math.sin(2.32 * beatTime)) + 0.07 * Math.sin(14.45 * beatTime);
    const speed = (rising + DRIFT_UP * RISE_TIME / heightScale) / (1 + DRIFT_UP * RISE_TIME / heightScale);
    const fade = 1 - smooth((progress - 0.68) / 0.32);
    const alpha = (lite ? 0.47 : 0.31) * sourceInk * (1 + 0.71 * feed) * beat * speed
      * Math.sqrt(SEAT * girth / rx) * smooth(age / 0.14) * fade * (1 - 0.36 * Math.max(0, wet - wetAtBirth));
    if (alpha < SMOKE_MIN_ALPHA) continue;

    const details = hash(key ^ 0x35c24e79);
    const angle = (details & 1023) / 1024 * 2 * Math.PI;
    // spread evenly over the births in a row, not by chance: a chance run of puffs in one place reads as a ball
    // (wind tears the body apart anyway, so there chance stays)
    const sideways = mix((id * 0.6180339887 + ((details >>> 10) & 255) / 1275) % 1, ((details >>> 10) & 255) / 255, windy) - 0.5;
    const loft = mix((id * 0.7548776662 + ((details >>> 18) & 255) / 1275) % 1, ((details >>> 18) & 255) / 255, windy) - 0.5;
    const swept = flight / (1 + flight / 0.95);
    const carriedWind = mix(wind, sample(s, birth + 1000 * swept / SMOKE_PACE, WIND), 0.55);
    const carry = 1.63 * (1 - rising + 0.18 * Math.expm1(-flight / 0.18));
    // Neighbours leave the same root, then spread at different speeds and heights.
    const loose = smooth(flight / 0.87);
    // and a still column opens into a wide head as it slows
    const wander = loose * ((29 + 34 * smooth((flight - 0.5) / 1.5) * (1 - windy)) * sideways * (1 - rising) + 0.16 * rise * Math.sin(angle + 2.2 * (1 - rising)));
    const seated = 1 - (1 - smooth((age - 0.08) / 0.18)) * (1 - smooth(s.coolAge / 180));
    const p = s.puffs[s.puffCount++]!;
    p.id = id;
    const sweep = carriedWind * carry;
    const swing = sweep * (1 + (0.31 + (sideways > 0 ? 1.78 : 1.24) * windy * loose) * sideways) + wander;
    // However slow its own air, smoke that has left the fire stands downwind of it.
    const downwind = sweep < 0 ? -1 : 1;
    const short = Math.max(0, LEAST_SWEEP * Math.abs(sweep) - downwind * swing) * windy * loose;
    p.x = mix(s.rootX, sample(s, birth, X), seated) + swing + downwind * short + sideways * seated;
    p.y = mix(s.rootY, sample(s, birth, Y), seated) - rise * (1 + loft * (0.29 + 0.54 * windy) * loose * seated);
    p.rx = rx;
    p.ry = ry;
    p.age = age;
    p.progress = progress;
    p.alpha = Math.min(0.8, alpha);
    p.angle = angle + (details >>> 31 ? -0.3 : 0.3) * age;
    p.noise = (birthBits >>> 24) / 256;
    p.warmth = sample(s, birth, HEAT) * (1 - smooth(flight / 0.66));
    p.wet = wet;
    p.cover = 1;
  }
}
