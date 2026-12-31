import type { Air } from './air';

/** Screen-only camp fire smoke. Time is in ms, positions and sizes in world px. */
export const SMOKE_FULL = 16;
export const SMOKE_LITE = 8;
export const SMOKE_DRY_MS = 25_000;
export const SMOKE_RAIN_MS = 4000;
export const WISP_COLUMNS = 6;
export const WISP_COUNT = 30;
export const WISP_WIDTH = 40;
export const WISP_HEIGHT = 56;
/** The flame, world px over its logs, that the plume's own numbers below stand over: a smaller one has a smaller, thinner plume. */
export const SMOKE_FLAME = { tall: 7, wide: 7 } as const;
/** The least part of that plume a flame that hardly stands leaves: a thread. */
const LEAST = 0.22;
const ART = 4;
export const wispFrames = Array.from({ length: WISP_COUNT }, (_, i) => String(i));

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};

export function coolingSmoke(age: number): number {
  if (age < 0) return 1;
  // A long tail of separate scraps after the first collapse.
  const s = age / 1000;
  return (0.80 * Math.exp(-s / 12) + 0.20 * Math.exp(-s / 3)) * (1 - smooth((s - 10) / 15));
}

interface WispShape {
  grain: Float32Array;
  bow: number;
  hook: number;
  fold: number;
  waist: number;
  ragged: number;
  hole: number;
  slant: number;
}

export function smokeShapes(rng: () => number): WispShape[] {
  return wispFrames.map((_, i) => {
    // Narrow rising sheets, rolling folds, then two increasingly torn sheets.
    const family = i % 6;
    const side = rng() < 0.5 ? -1 : 1;
    return {
      grain: Float32Array.from({ length: 16 * 16 }, () => rng()),
      slant: rng() * 0.42 - 0.21,
      bow: side * mix(0.04, 0.24, rng()),
      hook: side * mix(0.04, 0.28, rng()),
      fold: mix(0.07, 0.20, rng()),
      waist: (family < 2 ? 0.67 : 0.85) * mix(0.85, 1.1, rng()),
      ragged: (family >= 4 ? 0.72 : 0.46) * mix(0.8, 1.2, rng()),
      hole: (family >= 4 ? 1.2 : 0.74) * mix(0.68, 1.25, rng()),
    };
  });
}

function noise(grain: Float32Array, x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const u = smooth(x - i), v = smooth(y - j);
  const at = j * 16 + i;
  return mix(mix(grain[at]!, grain[at + 1]!, u), mix(grain[at + 16]!, grain[at + 17]!, u), v);
}

/** Bake diffuse light and shaded folds into one RGBA stamp. No per-pixel work during flight. */
export function smokeTexel(shape: WispShape, x: number, y: number, out: Uint8ClampedArray, at: number): void {
  const up = (1 - y) / 2;
  const large = noise(shape.grain, 2.4 * x + 4, 2.9 * y + 4);
  const fine = noise(shape.grain, 6.6 * x + 7, 7.4 * y + 7.5);
  const curve = shape.slant * y + shape.bow * Math.sin(Math.PI * y) + shape.hook * up ** 4;
  const fold = Math.sin((up * 2.1 + large * 0.7) * Math.PI);
  const local = x - curve - (large - 0.5) * shape.ragged;
  const waist = shape.waist * (0.61 + 0.39 * up) * (1 + shape.fold * fold);
  const edge = 1 - Math.abs(local / waist) ** 1.55 - (y * 1.04) ** 4;
  const pores = clamp(1 - shape.hole * smooth((0.57 - large) / 0.29) * smooth((up - 0.12) / 0.51));
  const density = smooth((edge + (fine - 0.5) * shape.ragged * 0.6 - 0.07) / 0.62);
  const edgeFade = smooth((1 - Math.abs(x)) * 7) * smooth((1 - Math.abs(y)) * 7);
  // Every stamp has a sunward rim, even where the core is nearly black.
  const rim = smooth(0.45 - x * 1.16 + (large - 0.5) * 0.64);
  const light = 0.26 + 0.64 * Math.sqrt(rim) + 0.10 * smooth((fine + large - 0.53) / 0.85);
  out[at] = out[at + 1] = out[at + 2] = light * 255;
  out[at + 3] = 255 * density * pores * edgeFade * mix(0.80, 1, fine);
}

type SmokeAir = Pick<Air, 'sun' | 'season' | 'cloud' | 'rain' | 'wind' | 'mist' | 'haze' | 'charge' | 'gloom' | 'wet' | 'warm' | 'dark'>;

const VALLEY_AIR: SmokeAir = {
  sun: 0.86, season: 2, cloud: 0.15, rain: 0, wind: { strength: 0.3, direction: 0, gustiness: 0.36 },
  mist: 0, haze: 0, charge: 0, gloom: 0, wet: 0, warm: 0.64, dark: 0,
};

function newWisp() {
  return {
    birthX: 0, birthY: 0, windHeight: 0, released: false,
    at: -Infinity, life: 1, speed: 0, drag: 0, lift: 0, curl: 0, twist: 0, wander: 0, phase: 0,
    size: 0, tall: 0, scale: 1, strength: 0, shade: 0, warmth: 0, tear: 0, split: 0, dry: 0, flat: 0, hang: 0,
    density: 1, fragment: false, shape: 0, mirror: false, forked: true, freshFeed: 0,
    x: 0, y: 0, width: 0, height: 0, rotation: 0, alpha: 0, tone: 0, riseRate: 0, load: 0,
  };
}
export type SmokeWisp = ReturnType<typeof newWisp>;

/** A display-only emitter, allocated once per source. Negative cooling age means the fire still has heat. */
export function newFireSmoke(rng: () => number, camp = false) {
  return {
    rng, camp, air: VALLEY_AIR as SmokeAir, x: 0, y: 0, depth: 0,
    /** the flame as it is seen, world px over its logs (flame-outline.ts), and the plume's girth and reach that follow it, 1 over `SMOKE_FLAME` */
    seenTall: SMOKE_FLAME.tall as number, seenWide: SMOKE_FLAME.wide as number, girth: 1, reached: 1,
    heat: 0.9, flare: 0, flame: 0.5, sink: 0, sinceFeed: Infinity, rain: 0, coolAge: -1, lean: 0,
    hearthX: 0, hearthY: 0, windAtHeight: undefined as ((x: number, y: number, height: number) => number) | undefined,
    /** Height from the emitter inside a live flame to the tip, in world px. */
    tipRise: undefined as number | undefined,
    richRoot: 0,
    pace: rng(), mass: rng(), pigment: rng(), bias: rng() * 2 - 1, reach: rng(),
    walk: 0, walkFrom: rng() * 2 - 1, walkTo: rng() * 2 - 1,
    thermal: 0, rainLoad: 0, damp: 0, veil: 0, winter: 0, storm: 0, gustiness: 0, wind: 0,
    flutter: 0, hang: 0, shred: 0, gale: 0, foot: 0, drift: 0, carry: 0, feed: 0, variation: 0,
    wisps: Array.from({ length: SMOKE_FULL }, newWisp),
    rootX: 0, rootY: 0, last: -Infinity, next: 0, cold: 0, glow: 0, cooling: 1, stopped: false,
  };
}
export type FireSmoke = ReturnType<typeof newFireSmoke>;

function followAir(s: FireSmoke, gap: number, entered: boolean): void {
  const a = s.air;
  const ease = entered ? 1 : 1 - Math.exp(-gap / 680);
  const rain = s.rain;
  s.thermal = mix(s.thermal, clamp(a.sun * (0.37 - 0.26 * a.cloud) + Math.max(0, a.warm) * 0.72 - a.dark * 0.12), ease);
  s.rainLoad = mix(s.rainLoad, rain, ease);
  s.damp = mix(s.damp, clamp(0.74 * a.wet + 0.42 * a.mist + 0.46 * Math.max(rain, a.rain)), ease);
  s.veil = mix(s.veil, clamp(a.mist + a.haze * 0.65), ease);
  s.winter = mix(s.winter, 0.5 + 0.5 * Math.cos(a.season * Math.PI / 2), ease);
  s.storm = mix(s.storm, clamp(0.72 * a.charge + 0.48 * a.gloom), ease);
  s.wind = mix(s.wind, a.wind.strength, ease);
  s.gustiness = mix(s.gustiness, a.wind.gustiness, ease);
  s.feed = Math.max(s.flare, smooth(s.sinceFeed / 240) * (1 - smooth((s.sinceFeed - 900) / 4200)));
  s.foot = s.lean;
  const dying = (1 - smooth((s.heat - 0.18) / 0.56)) * (1 - smooth(s.wind / 0.55));
  s.richRoot = Math.max(s.feed, 0.64 * dying) * (1 - s.rainLoad);
  s.drift = mix(s.drift, s.foot, entered ? 1 : 1 - Math.exp(-gap / mix(400, 150, s.gustiness)));
  s.carry = Math.cos(a.wind.direction) * s.wind * 0.50;

  const tall = s.seenTall / SMOKE_FLAME.tall;
  const grow = entered ? 1 : 1 - Math.exp(-gap / 700);
  s.reached = mix(s.reached, Math.max(LEAST, tall), grow);
  s.girth = mix(s.girth, Math.max(LEAST, Math.sqrt(tall * s.seenWide / SMOKE_FLAME.wide)), grow);

  const local = Math.abs(s.foot);
  s.shred = 1 - (1 - smooth((local - 0.22) / 1.15)) * (1 - smooth((s.wind - 0.49) / 1.6));
  // wind tears smoke early, and only a gale lays it down
  s.gale = smooth((local - 1.8) / 0.8);
  s.hang = (1 - smooth((s.thermal + 0.48 * local) / 0.71)) * (1 - s.shred) * (1 - s.rainLoad) * (1 - 0.42 * s.damp);
  s.variation = clamp(s.thermal * 1.05 + s.gustiness * (0.13 + 0.65 * local) + s.storm * 0.28);
  // A continuous seeded walk. The surroundings set both its rate and its reach.
  s.walk += Math.min(gap, 160) / 1000 * mix(0.075, 1.5, clamp(0.48 * s.thermal + 0.51 * s.gustiness + 0.34 * s.storm));
  if (s.walk >= 1) {
    s.walk -= 1;
    s.walkFrom = s.walkTo;
    s.walkTo = s.rng() * 2 - 1;
  }
  s.flutter = mix(s.walkFrom, s.walkTo, smooth(s.walk)) * s.variation;
}

/** The middle and typical width move with the air. The tails still reach both pigments. */
function shade(draw: number, middle: number, width: number): number {
  const core = clamp(middle + (2 * draw - 1) * width);
  return mix(mix(0, core, smooth(draw / 0.06)), 1, smooth((draw - 0.94) / 0.06));
}

function birth(s: FireSmoke, p: SmokeWisp, time: number): void {
  const r = s.rng;
  const { damp, thermal, rainLoad: rain, hang, shred, gale, variation, cold, feed } = s;
  const embers = smooth((0.68 - s.glow) / 0.4) * (1 - cold);
  const steam = rain * smooth(s.glow / 0.8);
  const spread = mix(0.045, 1, variation);
  const mass = (mix(s.mass, r(), 0.21) - 0.5) * spread;
  const pace = (mix(s.pace, r(), 0.17) - 0.5) * spread;
  p.at = time;
  p.alpha = 0;
  p.birthX = s.rootX;
  p.birthY = s.rootY;
  p.windHeight = (s.seenTall - (s.tipRise ?? 0)) * ART;
  p.released = false;
  p.freshFeed = s.camp ? feed : 0;
  const family = Math.floor(mix(r() * 5.99 * mix(1, 0.52, hang), 4 + 1.99 * r(), Math.max(shred, 0.5 * steam)));
  p.shape = family + WISP_COLUMNS * Math.floor(r() * (WISP_COUNT / WISP_COLUMNS));
  // In daylight the valley is lit from the left. Keep the rim on that side of every fold.
  p.mirror = r() < 0.5 * s.air.dark;
  p.size = Math.max(0.60, mix(1.04, 1.28, thermal) + 1.12 * mass + 0.75 * damp + 0.45 * feed)
    * (1 - 0.48 * embers) * (1 - 0.22 * steam);
  p.speed = Math.max(4, mix(10.9, 9.3, thermal) + 12 * pace * (1 - 0.5 * shred) + 1.1 * s.flutter + 6.0 * feed)
    * (1 - 0.44 * damp) * (1 - 0.35 * gale) * (1 + 0.4 * rain) * (1 - 0.41 * embers);
  p.life = (mix(6100, 4200, thermal) + 2300 * pace + 1170 * s.veil + 1350 * damp + 130 * s.flutter)
    * (1 - 0.36 * rain) * (1 - 0.3 * shred) * (s.camp ? 0.76 : 1);
  p.drag = mix(0.14, 0.52, hang) + 0.20 * spread * r() + 0.24 * damp;
  p.lift = mix(0.34, 0.065, hang) * (1 - gale);
  p.flat = 0.62 * gale;
  p.hang = hang;
  p.phase = (2.5 * time / 1000 + s.bias * Math.PI) % (2 * Math.PI) + (r() - 0.5) * mix(2 * Math.PI, 0.95, hang);
  p.curl = (1.7 + 3 * spread * mix(s.reach, r(), 0.4)) * (1 + 0.42 * thermal) * (1 - 0.63 * shred) * (1 - 0.4 * rain);
  p.twist = (2 * r() - 1) * mix(0.12, 0.52, variation) * (1 - 0.71 * shred);
  p.wander = (s.bias * 0.56 + (2 * r() - 1) * 0.44) * spread * (0.8 + 0.2 * s.storm) + s.flutter * s.storm * 0.5;
  const middle = clamp(0.70 + 0.48 * damp + 0.06 * s.winter + 0.12 * rain + 0.13 * cold - 0.04 * shred - feed * (0.67 - 0.62 * damp));
  p.shade = shade(mix(s.pigment, r(), 0.18 * spread), middle, mix(0.06, 0.68, variation) * (1 - 0.72 * feed));
  p.tall = mix(1.22, 0.94, thermal) * (1 + (r() - 0.5) * 0.46 * spread);
  p.strength = (0.68 + 0.12 * thermal + 0.19 * damp + 0.25 * shred + 0.30 * feed + 0.67 * mass + 0.06 * s.flutter)
    * (1 - 0.35 * embers) * (s.camp ? 1.4 : 1.15)
    * mix(mix(0.77, 0.6, damp), 0.41, hang) * mix(0.52, 1, Math.max(1 - damp, shred));
  // The flame over it burns its own smoke: a strong one leaves little, thin and dark, a weak one much and pale, and one that sinks lets go a puff.
  const weak = 0.5 - s.flame;
  p.size *= 1 + 0.28 * weak + 0.12 * s.sink;
  p.strength *= 1 + mix(0.37, 1.12, 1 - hang) * weak + 0.64 * s.sink;
  p.speed *= 1 - mix(0.14, 0.53, 1 - hang) * weak;
  p.shade = clamp(p.shade + mix(0.24, 0.51, 1 - hang) * weak);
  // The flame that is seen sets how wide, how high and how thick the column stands.
  p.scale = s.girth;
  p.size = Math.min(1.75, p.size) * s.girth * (s.camp ? 1.3 - 0.25 * rain : 1);
  p.speed *= Math.pow(s.reached, 0.7);
  p.life *= Math.pow(s.reached, 0.3);
  p.strength *= (1 + 1.7 * s.richRoot + (s.camp ? 1.2 * feed : 0)) * Math.min(1, 0.8 + 0.2 * s.girth) * (1 + Math.max(0.35 * rain, 0.3 * shred * (1 - rain)));
  // steam is grey over any ground, and never white
  p.shade = mix(p.shade, 0.72, 0.8 * rain);
  p.warmth = mix(-0.24, 0.30, r()) * spread - 0.47 * embers - 0.5 * rain;
  p.tear = clamp(mix(0.79, 0.43, thermal) - 0.25 * shred + (r() - 0.5) * spread * 0.26);
  p.split = mix(0.19, 0.45, r());
  p.dry = mix(0.92, 1.24, r());
  p.density = 1;
  p.fragment = false;
  p.forked = r() > clamp(0.08 + 0.67 * thermal + 0.6 * shred - 0.25 * rain);
}

function readWisp(smoke: FireSmoke, p: SmokeWisp, time: number, cooling: number): number {
  const s = (time - p.at) / 1000;
  const age = s * 1000 / p.life;
  const loose = smooth((age - p.tear) / 0.29);
  const slowdown = 1 + p.drag * s;
  const rise = p.speed * (p.lift * s + (1 - p.lift) * s / slowdown);
  p.riseRate = p.speed * (p.lift + (1 - p.lift) / (slowdown * slowdown));
  const height = rise * ART;
  let attached = p.released ? 0 : 1 - smooth(height / 24);
  const up = Math.max(0, rise - 1.1 * smoke.flutter * smoke.storm * smooth(s / 0.62));
  const rootY = smoke.tipRise === undefined ? smoke.rootY : Math.min(smoke.rootY, p.birthY);
  p.y = mix(p.birthY, rootY, attached) - smoke.rootY - up;
  if (!p.released && smoke.tipRise !== undefined && -p.y > smoke.tipRise) {
    // Freeze the origin the wisp actually left from, including any motion while concealed.
    p.birthX = mix(p.birthX, smoke.rootX, attached);
    p.birthY = mix(p.birthY, rootY, attached);
    p.released = true;
    attached = 0;
  }
  const near = smooth(rise / (2.1 * p.scale + 0.54 * p.speed));
  const wave = Math.sin(p.phase + (2.5 + Math.abs(p.twist) * 2.1) * s);
  const carry = smoke.drift + smoke.carry * p.flat;
  const local = smoke.windAtHeight?.(smoke.hearthX, smoke.hearthY, p.windHeight + height);
  const wind = local === undefined ? mix(smoke.foot, carry + smoke.flutter * smoke.storm * 0.25, p.released ? 1 : smooth(s / 0.66))
    : mix(local + smoke.carry * p.flat, smoke.foot, attached * (1 - smooth(s / 0.66)));
  const flatten = Math.max(p.flat, p.hang * smooth((age - 0.41) / 0.31));
  const flight = mix(rise * (0.3 + 0.3 * smooth(rise / (16 * p.scale))), 14 * s, p.flat) * mix(1, 0.22 + 0.78 * smooth(s / 1.04), p.flat);
  p.x = (p.curl * wave + p.wander * s) * near * p.scale + wind * flight + (p.birthX - smoke.rootX) * (1 - attached);
  // an upright stamp leans with the wind, a flat one lies along the way it climbs
  p.rotation = (p.twist + p.curl * wave * 0.07) * near + Math.atan(wind * mix(0.74, -0.16, smooth(flatten / 0.55))) * smooth(s / 0.34);
  const bloom = smooth(s / mix(1.9, 3.9, p.hang));
  const youngWidth = smoke.camp ? mix(3.8, 3.35, smoke.rainLoad) : 2.7;
  const width = mix(youngWidth, mix(8.4, 3.6, p.hang), bloom) + 9 * flatten + 1.3 * loose;
  p.width = p.size * width;
  p.height = p.size * p.tall * mix(8.2, 8.6, bloom) * mix(1, 0.44, flatten);
  if (smoke.camp) p.height *= mix(0.72, 1, smooth(s / 0.85));
  p.tone = mix(p.shade, mix(0.89, 0.76, smoke.rainLoad), (0.08 + 0.38 * loose) * age);
  // The hot root fills promptly. As a camp puff opens out, the same smoke is spread across more air.
  const carried = Math.max(0.66 * smoke.rainLoad, 0.60 * smoke.shred * smooth((p.scale - 1) / 0.6));
  const dilution = smoke.camp ? mix((youngWidth + 9 * flatten) / (width * (1 + rise / (3.2 * p.scale)) ** 1.65), 1, carried) : 1;
  const fedRoot = 1 + 0.35 * p.freshFeed * (1 - smooth(height / 24));
  const envelope = smooth(s / (smoke.camp ? 0.09 : 0.3)) * fedRoot * dilution * (1 - 0.82 * smooth(rise / (15 * p.scale))) * (1 - smooth((age - p.tear * 0.53) / (1 - p.tear * 0.53)));
  p.alpha = Math.min(mix(0.57 + 0.18 * p.freshFeed, 0.36, smoke.rainLoad), p.strength * p.density * envelope * cooling ** p.dry * (1 - 0.25 * loose));
  return age;
}

/** What the puffs laid over each other may hide at most, as an optical depth: hardly more than half of the ground. */
const STACK_DRY = 0.95, STACK_RAIN = 0.69;

/** Puffs that lie over each other share one depth, so a crowd of them stays smoke and never closes to a wall. */
function thinStack(smoke: FireSmoke): void {
  const { wisps } = smoke;
  const most = mix(STACK_DRY + 0.48 * smoke.richRoot, STACK_RAIN, smoke.rainLoad);
  for (const p of wisps) p.load = 0;
  // the puff that covers goes outside, so its turn and its depth are worked out once and not for every pair
  for (const q of wisps) {
    if (!(q.alpha > 0)) continue;
    const cos = Math.cos(q.rotation), sin = Math.sin(q.rotation), depth = Math.log(1 - q.alpha);
    // read wider than it is, for the thickest point lies between two middles
    const wide = 0.62 * q.width, tall = 0.62 * q.height;
    for (const p of wisps) {
      if (!(p.alpha > 0)) continue;
      const dx = p.x - q.x, dy = p.y - q.y;
      const across = (dx * cos + dy * sin) / wide, along = (dy * cos - dx * sin) / tall;
      p.load -= depth * Math.max(0, 1 - across * across - along * along);
    }
  }
  for (const p of wisps) if (p.load > 0) p.alpha *= (1 + (p.load / most) ** 2) ** (-1 / 2);
}

/** Retire the slots at the cooling deadline, even when no renderer visits the source again. */
export function stopFireSmoke(smoke: FireSmoke, time: number): void {
  smoke.last = smoke.next = time;
  smoke.cooling = 0;
  smoke.stopped = true;
  for (const p of smoke.wisps) {
    p.at = -Infinity;
    p.alpha = 0;
  }
}

/** Advance caller-owned storage, including births and optional offshoots, in the same fixed sprite budget. */
export function stepFireSmoke(smoke: FireSmoke, time: number, cap: number): void {
  const was = smoke.last;
  smoke.last = time;
  const gap = Math.min(1000, Math.max(0, time - was));
  if (smoke.coolAge >= SMOKE_DRY_MS) {
    if (!smoke.stopped) stopFireSmoke(smoke, time);
    return;
  }
  const entered = gap >= 850 || time < was;
  const cooling = smoke.cooling = smoke.coolAge >= 0
    ? Math.min(entered ? 1 : smoke.cooling, coolingSmoke(smoke.coolAge))
    : entered && !smoke.stopped ? 1 : mix(smoke.cooling, 1, Math.min(1, gap / 1200));
  const cold = smoke.coolAge >= 0 ? 1 : 1 - clamp(smoke.heat * 1.8);
  const rootStep = entered || smoke.tipRise !== undefined ? 1 : Math.min(1, gap / 100);
  smoke.rootX = mix(smoke.rootX, smoke.x, rootStep);
  smoke.rootY = mix(smoke.rootY, smoke.y, rootStep);
  smoke.cold = mix(smoke.cold, cold, Math.min(1, gap / 800));
  smoke.glow = mix(smoke.glow, smoke.heat, Math.min(1, gap / 360));
  followAir(smoke, gap, entered && !smoke.stopped);
  const interval = (mix(mix(475, 295, Math.max(smoke.damp, smoke.feed)), 190, smoke.shred)
    + (smoke.mass - 0.5) * 192 * smoke.variation + 50 * smoke.flutter)
    * mix(1.33, 1, cap / SMOKE_FULL) * (smoke.camp ? 0.95 : 1)
    * (1 + mix(0.12, 0.40, 1 - smoke.hang) * (smoke.flame - 0.5) - 0.45 * smoke.sink)
    / Math.max(0.8, Math.min(1.25, smoke.reached)) * (smoke.tipRise === undefined ? 1 : 0.51);
  const wisps = smoke.wisps;
  const cadence = 1 - 0.64 * smooth((smoke.coolAge - 6000) / 15_000);
  if (entered && !smoke.stopped) {
    // When a fire first comes into view, start partway through its current plume.
    for (const p of wisps) {
      p.at = -Infinity;
      p.alpha = 0;
    }
    const previous = Math.min(cap, Math.ceil(4650 / interval * (0.28 + 0.72 * cooling)));
    for (let i = 0; i < previous; i++) birth(smoke, wisps[i]!, time - interval * (i + 0.45));
    smoke.next = time + interval * 0.55;
  }
  if (smoke.stopped) {
    smoke.stopped = false;
    smoke.next = time;
  }
  let free: SmokeWisp | undefined;
  let fading: SmokeWisp | undefined;
  let tearing: SmokeWisp | undefined;
  for (let i = 0; i < wisps.length; i++) {
    const p = wisps[i]!;
    if (i >= cap || time - p.at >= p.life) {
      p.alpha = 0;
      p.at = -Infinity;
      if (i < cap) free ??= p;
      continue;
    }
    const age = readWisp(smoke, p, time, cooling);
    if (p.released && p.alpha < 0.015 && age > 0.65 && (!fading || p.at < fading.at)) fading = p;
    if (!p.forked && age >= p.tear) {
      p.forked = true;
      tearing ??= p;
    }
  }
  thinStack(smoke);
  if (smoke.tipRise !== undefined && time >= smoke.next) free ??= fading;
  if (free && time >= smoke.next) {
    smoke.next = time + interval * (1 + (smoke.rng() - 0.5) * (0.12 + 0.66 * smoke.variation)) / cadence;
    birth(smoke, free, time);
  } else if (free && tearing && tearing.alpha > 0.08) {
    // A torn edge strays and fades on its own; it begins transparent inside the parent.
    const old = tearing;
    Object.assign(free, old);
    free.life = old.life * (1 + 0.13 * (1 - old.flat));
    free.shape = (old.shape + 6) % WISP_COUNT;
    free.size *= old.split;
    free.wander += (old.mirror ? -1 : 1) * (0.85 + 1.7 * old.flat);
    free.strength *= 0.78;
    free.forked = free.fragment = true;
    free.density = free.alpha = 0;
  }
  for (const p of wisps) {
    if (p.at === -Infinity) continue;
    if (p.fragment) p.density = Math.min(1, p.density + gap / 530);
  }
}

/** Texture folds supply the darker side. Night dims the same pigment and adds a little warmth low in a live flame. */
export function smokeTint(p: SmokeWisp, darkness: number, heat: number): number {
  const tone = p.tone;
  const day = 1 - darkness;
  const tint = (p.warmth * day - darkness * 0.62) * Math.sin(tone * Math.PI / 2);
  const warm = heat * darkness * (1 - smooth(-p.y / 10));
  const grey = mix(68, 255 - 35 * darkness, tone);
  const r = Math.round(Math.min(255, Math.max(0, grey + 19 * tint + 64 * warm)));
  const g = Math.round(Math.min(255, Math.max(0, grey + 3 * tint + 21 * warm)));
  const b = Math.round(Math.min(255, Math.max(0, grey - 24 * tint - 24 * warm)));
  return (r << 16) | (g << 8) | b;
}
