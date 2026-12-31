import type { Air } from './air';
import { WISP_AGES, WISP_SEEDS } from './fire-smoke-atlas';

/** Screen-only camp fire smoke. Time is in ms, positions and sizes in world px. */
export const SMOKE_FULL = 8;
export const SMOKE_LITE = 4;
export const SMOKE_DRY_MS = 25_000;
export const SMOKE_RAIN_MS = 4000;
/** The flame, world px over its logs, that the plume's own numbers below stand over: a smaller one has a smaller, thinner plume. */
export const SMOKE_FLAME = { tall: 7, wide: 7 } as const;
/** The least part of that plume a flame that hardly stands leaves: a thread. */
const LEAST = 0.22;
const ART = 4;
const MAX_FLIGHT_STEP = 0.064;
const LITE_LIFE = 0.73;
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

type SmokeAir = Pick<Air, 'sun' | 'season' | 'cloud' | 'rain' | 'wind' | 'mist' | 'haze' | 'charge' | 'gloom' | 'wet' | 'warm' | 'dark'>;

const VALLEY_AIR: SmokeAir = {
  sun: 0.86, season: 2, cloud: 0.15, rain: 0, wind: { strength: 0.3, direction: 0, gustiness: 0.36 },
  mist: 0, haze: 0, charge: 0, gloom: 0, wet: 0, warm: 0.64, dark: 0,
};

function newWisp() {
  return {
    flightX: 0, birthY: 0, tip: 0, windHeight: 0, released: false, elapsed: 0, travel: 0, vx: 0, launchVx: 0,
    at: -Infinity, life: 1, speed: 0, drag: 0, lift: 0, curl: 0, twist: 0, wander: 0, phase: 0,
    size: 0, tall: 0, scale: 1, strength: 0, shade: 0, warmth: 0, tear: 0, split: 0, dry: 0, flat: 0, shred: 0,
    fragment: false, stamp: 0, shape: 0, blend: 0, mirror: false, forked: true, partedAt: Infinity, freshFeed: 0,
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

function lifetime(s: FireSmoke, pace: number): number {
  return (mix(6100, 4200, s.thermal) + 2300 * pace + 1170 * s.veil + 1350 * s.damp + 130 * s.flutter)
    * (1 - 0.36 * s.rainLoad) * (1 - 0.3 * s.shred) * (s.camp ? 0.76 : 1)
    * Math.pow(s.reached, 0.3) * mix(1.65 + 0.19 * s.shred, 1.04, s.rainLoad);
}

function birth(s: FireSmoke, p: SmokeWisp, time: number, lifeScale: number): void {
  const r = s.rng;
  const { damp, thermal, rainLoad: rain, hang, shred, gale, variation, cold, feed } = s;
  const embers = smooth((0.68 - s.glow) / 0.4) * (1 - cold);
  const steam = rain * smooth(s.glow / 0.8);
  const spread = mix(0.045, 1, variation);
  const mass = (mix(s.mass, r(), 0.21) - 0.5) * spread;
  const pace = (mix(s.pace, r(), 0.17) - 0.5) * spread;
  p.at = time;
  p.alpha = 0;
  p.flightX = s.rootX;
  p.birthY = s.rootY;
  p.tip = s.tipRise ?? 0;
  p.windHeight = (s.seenTall - p.tip) * ART;
  p.released = false;
  p.elapsed = p.travel = 0;
  p.vx = 0;
  p.freshFeed = s.camp ? feed : 0;
  const family = Math.floor(mix(r() * 5.99 * mix(1, 0.52, hang), 4 + 1.99 * r(), Math.max(shred, 0.5 * steam)));
  p.stamp = (family + Math.floor(r() * WISP_SEEDS)) % WISP_SEEDS;
  // In daylight the valley is lit from the left. Keep the rim on that side of every fold.
  p.mirror = r() < 0.5 * s.air.dark;
  p.size = Math.max(0.60, mix(1.04, 1.28, thermal) + 1.12 * mass + 0.75 * damp + 0.45 * feed)
    * (1 - 0.48 * embers) * (1 - 0.22 * steam);
  p.speed = Math.max(4, mix(10.9, 9.3, thermal) + 12 * pace * (1 - 0.5 * shred) + 1.1 * s.flutter + 6.0 * feed)
    * (1 - 0.44 * damp) * (1 - 0.35 * gale) * (1 + 0.10 * rain) * (1 - 0.41 * embers) * (1 - 0.36 * hang);
  p.life = lifetime(s, pace) * lifeScale;
  p.drag = mix(0.28, 0.36, hang) + 0.04 * spread * r() + 0.06 * damp;
  p.lift = mix(0.37, 0.31, Math.max(hang, gale));
  p.flat = 0.62 * gale;
  p.shred = shred;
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
  p.strength *= 1 + mix(0.37, 1.37, 1 - hang) * weak + 0.64 * s.sink;
  p.speed *= 1 - mix(0.14, 0.53, 1 - hang) * weak;
  p.shade = clamp(p.shade + mix(0.24, 0.51, 1 - hang) * weak);
  // The flame that is seen sets how wide, how high and how thick the column stands.
  p.scale = s.girth;
  p.size = Math.min(1.75, p.size) * s.girth * (s.camp ? 1.3 - 0.25 * rain : 1);
  p.speed *= Math.pow(s.reached, 0.7);
  p.launchVx = s.foot * p.speed * 0.24;
  p.strength *= (1 + 1.7 * s.richRoot + (s.camp ? 1.2 * feed : 0)) * Math.min(1, 0.8 + 0.2 * s.girth) * (1 + Math.max(0.35 * rain, 0.3 * shred * (1 - rain)));
  // steam is grey over any ground, and never white
  p.shade = mix(p.shade, 0.72, 0.8 * rain);
  p.warmth = mix(-0.24, 0.30, r()) * spread - 0.47 * embers - 0.5 * rain;
  p.tear = clamp(mix(0.79, 0.43, thermal) - 0.25 * shred + (r() - 0.5) * spread * 0.26);
  p.split = mix(0.19, 0.45, r());
  p.dry = mix(0.92, 1.24, r());
  p.fragment = false;
  p.partedAt = Infinity;
  p.forked = r() > clamp(0.08 + 0.67 * thermal + 0.6 * shred - 0.25 * rain);
}

function readWisp(smoke: FireSmoke, p: SmokeWisp, cooling: number, dt: number, rootDx: number, lite: boolean): number {
  p.elapsed += dt * 1000;
  const s = p.elapsed / 1000;
  const age = clamp(p.elapsed / p.life);
  const loose = smooth((age - p.tear) / 0.29);
  const climbStep = p.fragment ? 1 - 0.26 * smooth((p.travel - p.partedAt) / 0.43) : 1;
  p.travel += dt * climbStep;
  // The buoyant core leaves the tip promptly. Entrainment brings it toward a
  // slower residual climb over the next few world pixels.
  const brisk = p.tip + 0.75 * p.scale;
  const unbraked = Math.min(p.speed * p.travel, brisk);
  const climb = p.speed * p.travel - unbraked;
  const slowdown = 1 + p.drag * climb / p.scale;
  const rise = unbraked + climb * (p.lift + (1 - p.lift) / slowdown);
  p.riseRate = p.speed * (p.lift + (1 - p.lift) / (slowdown * slowdown)) * climbStep;
  const height = rise * ART;
  const fromTip = Math.max(0, rise - p.tip);
  const open = smooth(fromTip / (10 * p.scale));
  const smallWetFlame = p.tip > 0 ? smoke.rainLoad * (1 - smooth((p.scale - 0.55) / 0.25)) : 0;
  if (!p.released) {
    const attached = 1 - smooth(height / 24);
    p.flightX += rootDx * attached;
    p.birthY = mix(p.birthY, Math.min(smoke.rootY, p.birthY), attached);
    p.released = smoke.tipRise === undefined ? height >= 24 : smoke.rootY - p.birthY + rise > smoke.tipRise;
  }
  const carry = smoke.drift + smoke.carry * p.flat;
  const sampleX = p.flightX + p.vx * dt * 0.5;
  const sampleRise = Math.max(0, rise - p.riseRate * dt * 0.5);
  const local = smoke.windAtHeight?.(sampleX, smoke.hearthY, p.windHeight + sampleRise * ART);
  const wind = local === undefined ? carry + smoke.flutter * smoke.storm * 0.25 : local + smoke.carry * p.flat;
  const aloft = smooth((sampleRise - p.tip) / (5.5 * p.scale));
  const wave = Math.sin(p.phase + 0.16 * (sampleX - smoke.hearthX) + 0.21 * sampleRise + 1.55 * (p.travel - dt * 0.5));
  const eddy = (p.curl * wave + 3 * p.wander) * open * p.scale * (1 + 1.8 * p.shred);
  const strand = smooth((p.travel - p.partedAt) / 0.43);
  const stray = p.fragment ? strand * (p.mirror ? -1 : 1) * (2.2 + 1.8 * smoke.shred) * p.scale : 0;
  const foot = smoke.foot * p.speed * 0.24;
  const target = mix(foot, wind * (4.1 + 4.8 * p.flat) * Math.sqrt(p.scale) * (1 - 0.25 * smallWetFlame), aloft) + eddy + stray;
  // Integrate the easing over this step. An older puff gives a gust longer to
  // turn it, and the gust only affects the distance flown during this step.
  const response = mix(0.075, 0.69, open);
  const ease = -Math.expm1(-dt / response);
  p.flightX += target * dt + (p.vx - target) * response * ease;
  p.vx += (target - p.vx) * ease;
  p.x = p.flightX - smoke.rootX;
  p.y = p.birthY - smoke.rootY - rise;
  const shear = clamp(Math.abs(p.vx - p.launchVx) / p.speed) * aloft;
  // Loose sheets don't turn their whole silhouette with every calm-air eddy.
  const turn = mix(1 - 0.57 * open, 1, p.shred);
  p.rotation = Math.atan2(p.vx * turn, p.riseRate) + p.twist * open * 0.55;
  const youngWidth = smoke.camp ? 1.98 : 2.75;
  const dryAir = 1 - smoke.rainLoad;
  const wetSpread = 0.28 * smoke.rainLoad * smooth((p.scale - 0.7) / 0.6);
  const bloom = smooth(fromTip / (13 * p.scale));
  const calm = 1 - smooth(p.shred / 0.6);
  const spread = (2.52 - 0.62 * p.shred + 0.83 * calm) * dryAir + wetSpread;
  const width = p.size * youngWidth * (1 + 0.20 * p.shred * dryAir * (1 - bloom) + spread * bloom)
    + 0.34 * fromTip * smoke.rainLoad;
  const liteWidth = lite ? 1 + calm * dryAir * mix(-0.18, 0.22, bloom) : 1;
  const baseHeight = p.size * p.tall * (smoke.camp ? 6.5 : 7.4);
  p.width = width * liteWidth * (p.fragment ? Math.max(0.42, p.split) : mix(1, 0.87, strand));
  p.height = (baseHeight * (1 - 0.57 * open) + Math.min(fromTip, 12 * p.scale) * (0.045 + 0.235 * shear))
    * (p.fragment ? 0.62 : 1) * (lite ? 1 - 0.17 * open : 1);
  const evolution = clamp((p.fragment ? 0.16 : 0) + 0.84 * age + 0.16 * open) * (WISP_AGES - 1);
  const frame = Math.min(WISP_AGES - 2, Math.floor(evolution));
  p.shape = p.stamp * WISP_AGES + frame;
  p.blend = evolution - frame;
  p.tone = mix(p.shade, mix(0.89, 0.76, smoke.rainLoad), (0.08 + 0.38 * loose) * age);
  const acrossTip = p.tip > 0 ? smooth(fromTip / (3.2 * p.scale)) : 0;
  const rootInk = smoke.camp ? 1.3 * p.freshFeed + 0.50 * p.flat + 0.56 * smoke.rainLoad : 0;
  const root = (1 + rootInk * (1 - smooth(rise / (5 * p.scale)))) * (1 - 0.60 * smallWetFlame * (1 - acrossTip));
  const steam = (1 + acrossTip * (0.45 + 3.7 * smallWetFlame)) / (1 + rise / (4.3 * p.scale)) ** 1.75;
  // Hold the surviving folds aloft. The atlas opens the gaps between them.
  const dry = mix(1 - 0.35 * p.shred, 0.46 + 0.04 * p.shred, smooth(fromTip / (5 * p.scale)));
  const dilution = smoke.camp ? mix(dry, steam, smoke.rainLoad) : mix(1, 0.65, open * dryAir);
  const fade = mix(0.68, p.tear * 0.53, smoke.rainLoad);
  const entrance = smoke.camp ? mix(0.14, 0.27, p.shred * dryAir) : 0.3;
  const envelope = smooth(s / entrance) * root * dilution * (1 - smooth((age - fade) / (1 - fade)));
  const density = p.fragment ? 0.68 * strand : 1 - 0.24 * strand;
  const crown = smooth(fromTip / (6.5 * p.scale));
  const dryLimit = mix(0.57 + 0.18 * p.freshFeed, 0.266 - 0.09 * p.shred + 0.10 * calm, crown);
  const limit = mix(dryLimit, 0.345, smoke.rainLoad);
  p.alpha = Math.min(limit, p.strength * density * envelope * cooling ** p.dry);
  return age;
}

/** What the puffs laid over each other may hide at most, as an optical depth: hardly more than half of the ground. */
const STACK_DRY = 0.925, STACK_RAIN = 0.48;

/** Puffs that lie over each other share one depth, so a crowd of them stays smoke and never closes to a wall. */
function thinStack(smoke: FireSmoke): void {
  const { wisps } = smoke;
  const most = mix(STACK_DRY + 0.045 * smoke.richRoot - 0.2 * smooth((smoke.wind - 0.4) / 1.1), STACK_RAIN, smoke.rainLoad);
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
  const oldRootX = smoke.rootX;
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
  // Full motion leaves a slot for a physical offshoot. Lite uses the tears
  // in the atlas and spends its slots on keeping smoke over the fire.
  const lite = cap <= SMOKE_LITE;
  const roots = lite ? cap : cap - 1;
  const pace = (smoke.pace - 0.5) * 0.83 * mix(0.045, 1, smoke.variation);
  const lifeScale = lite ? LITE_LIFE : 1;
  const spacing = Math.max(interval, 0.98 * lifetime(smoke, pace) * lifeScale / roots);
  const cadence = 1 - 0.64 * smooth((smoke.coolAge - 6000) / 15_000);
  let reseed = entered && !smoke.stopped;
  if (reseed && time >= was) {
    for (const p of wisps) {
      if (time - p.at >= p.life) continue;
      reseed = false;
      break;
    }
  }
  if (reseed) {
    // When a fire first comes into view, start partway through its current plume.
    for (const p of wisps) {
      p.at = -Infinity;
      p.alpha = 0;
    }
    const previous = Math.min(roots, Math.ceil(7100 / spacing * (0.28 + 0.72 * cooling)));
    for (let i = 0; i < previous; i++) birth(smoke, wisps[i]!, time - spacing * (i + 0.45), lifeScale);
    smoke.next = time + spacing * 0.55;
  }
  if (smoke.stopped) {
    smoke.stopped = false;
    smoke.next = time;
  }
  let free: SmokeWisp | undefined;
  let freeAt = Infinity;
  let branch: SmokeWisp | undefined;
  let tearing: SmokeWisp | undefined;
  for (let i = 0; i < wisps.length; i++) {
    const p = wisps[i]!;
    const dt = reseed ? (time - p.at) / 1000 : Math.min(MAX_FLIGHT_STEP, gap / 1000);
    // The last torn frame is nearly transparent. Schedule the next birth at
    // the end of that slot's life, regardless of which frame frees it.
    const pastEnd = p.elapsed + dt * 1000 - p.life * 0.97;
    if (i >= cap || p.at === -Infinity || pastEnd >= -1e-8) {
      const ended = p.at === -Infinity ? -Infinity : time - Math.max(0, pastEnd);
      p.alpha = 0;
      p.at = -Infinity;
      if (i < roots && ended < freeAt) {
        free = p;
        freeAt = ended;
      } else if (i >= roots && i < cap) branch ??= p;
      continue;
    }
    const age = readWisp(smoke, p, cooling, dt, reseed ? 0 : smoke.rootX - oldRootX, lite);
    if (!p.forked && p.released && age >= p.tear && p.alpha > 0.008) tearing ??= p;
  }
  thinStack(smoke);
  if (free && time >= smoke.next) {
    const at = Math.max(freeAt, smoke.next, time - MAX_FLIGHT_STEP * 1000);
    smoke.next = at + spacing * (1 + (smoke.rng() - 0.5) * (0.10 + 0.38 * smoke.variation)) / cadence;
    birth(smoke, free, at, lifeScale);
    readWisp(smoke, free, cooling, Math.min(MAX_FLIGHT_STEP, (time - at) / 1000), 0, lite);
    if (tearing === free) tearing = undefined;
  }
  if (branch && tearing) {
    // A torn edge strays and fades on its own; it begins transparent inside the parent.
    const old = tearing;
    Object.assign(branch, old);
    old.forked = true;
    old.partedAt = branch.partedAt = old.travel;
    branch.stamp = old.stamp;
    branch.forked = branch.fragment = true;
    branch.alpha = 0;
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
