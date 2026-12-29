import type { Air } from './air';

/** Screen-only camp fire smoke. Time is in ms, positions and sizes in world px. */
export const SMOKE_FULL = 10;
export const SMOKE_LITE = 5;
export const SMOKE_DRY_MS = 25_000;
export const SMOKE_RAIN_MS = 4000;
export const WISP_COLUMNS = 6;
export const WISP_COUNT = 30;
export const WISP_WIDTH = 40;
export const WISP_HEIGHT = 56;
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
  return (0.88 * Math.exp(-s / 16) + 0.12 * Math.exp(-s / 4)) * (1 - smooth((s - 10) / 15));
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
    // Thread, hook, S, roll, torn sheet, puff. The stamp varies within each family.
    const family = i % 6;
    const side = rng() < 0.5 ? -1 : 1;
    return {
      grain: Float32Array.from({ length: 16 * 16 }, () => rng()),
      slant: rng() * 0.42 - 0.21,
      bow: side * (family === 2 ? mix(0.28, 0.48, rng()) : mix(0.02, 0.18, rng())),
      hook: side * (family === 1 ? mix(0.32, 0.53, rng()) : mix(0.02, 0.16, rng())),
      fold: family === 3 ? mix(0.3, 0.49, rng()) : mix(0.06, 0.25, rng()),
      waist: (family === 0 ? 0.48 : family >= 3 ? 0.82 : 0.7) * mix(0.88, 1.1, rng()),
      ragged: (family === 4 ? 0.62 : 0.31) * mix(0.7, 1.25, rng()),
      hole: family === 4 ? mix(0.34, 0.91, rng()) : mix(0.04, 0.32, rng()),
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
  const fold = Math.sin((up * 2.5 + large * 0.55) * Math.PI);
  const local = x - curve - (large - 0.5) * shape.ragged * up;
  const waist = shape.waist * (0.62 + 0.38 * up) * (1 + shape.fold * fold);
  const edge = 1 - (local / waist) ** 2 - (y * 1.03) ** 4;
  const pores = 1 - shape.hole * smooth((0.54 - large) / 0.25) * smooth((up - 0.3) / 0.35);
  const density = smooth((edge + (fine - 0.5) * shape.ragged * up - 0.11) / 0.82);
  const edgeFade = smooth((1 - Math.abs(x)) * 8) * smooth((1 - Math.abs(y)) * 8);
  const light = 0.51 + 0.49 * smooth(0.65 - local / waist * 0.75 + (large - 0.5) * 0.8);
  out[at] = out[at + 1] = out[at + 2] = light * 255;
  out[at + 3] = 255 * density * pores * edgeFade * mix(0.68, 1, fine);
}

type SmokeAir = Pick<Air, 'sun' | 'season' | 'cloud' | 'rain' | 'wind' | 'mist' | 'haze' | 'charge' | 'gloom' | 'wet' | 'warm' | 'dark'>;

const VALLEY_AIR: SmokeAir = {
  sun: 0.86, season: 2, cloud: 0.15, rain: 0, wind: { strength: 0.3, direction: 0, gustiness: 0.36 },
  mist: 0, haze: 0, charge: 0, gloom: 0, wet: 0, warm: 0.64, dark: 0,
};

function newWisp() {
  return {
    at: -Infinity, life: 1, speed: 0, drag: 0, lift: 0, curl: 0, twist: 0, wander: 0, phase: 0,
    size: 0, tall: 0, strength: 0, shade: 0, warmth: 0, tear: 0, split: 0, dry: 0, flat: 0, hang: 0,
    density: 1, fragment: false, shape: 0, mirror: false, forked: true,
    x: 0, y: 0, width: 0, height: 0, rotation: 0, alpha: 0, tone: 0, riseRate: 0,
  };
}
export type SmokeWisp = ReturnType<typeof newWisp>;

/** A display-only emitter, allocated once per source. Negative cooling age means the fire still has heat. */
export function newFireSmoke(rng: () => number, camp = false) {
  return {
    rng, camp, air: VALLEY_AIR as SmokeAir, x: 0, y: 0, depth: 0,
    heat: 0.9, flare: 0, flame: 0.5, sink: 0, sinceFeed: Infinity, rain: 0, coolAge: -1, lean: 0,
    pace: rng(), mass: rng(), pigment: rng(), bias: rng() * 2 - 1, reach: rng(),
    walk: 0, walkFrom: rng() * 2 - 1, walkTo: rng() * 2 - 1,
    thermal: 0, rainLoad: 0, damp: 0, veil: 0, winter: 0, storm: 0, gustiness: 0, wind: 0,
    flutter: 0, hang: 0, shred: 0, foot: 0, drift: 0, feed: 0, variation: 0,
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
  s.drift = mix(s.drift, s.foot, entered ? 1 : 1 - Math.exp(-gap / mix(400, 150, s.gustiness)));

  const local = Math.abs(s.foot);
  s.shred = 1 - (1 - smooth((local - 0.37) / 1.4)) * (1 - smooth((s.wind - 1) / 1.5));
  s.hang = (1 - smooth((s.thermal + 0.54 * local) / 0.75)) * (1 - s.shred) * (1 - s.rainLoad);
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
  const { damp, thermal, rainLoad: rain, hang, shred, variation, cold, feed } = s;
  const embers = smooth((0.68 - s.glow) / 0.4) * (1 - cold);
  const steam = rain * smooth(s.glow / 0.8);
  const spread = mix(0.045, 1, variation);
  const mass = (mix(s.mass, r(), 0.21) - 0.5) * spread;
  const pace = (mix(s.pace, r(), 0.17) - 0.5) * spread;
  p.at = time;
  const family = Math.floor(mix(r() * 5.99 * mix(1, 0.53, hang), 4 + 1.99 * r(), Math.max(shred, steam)));
  p.shape = family + WISP_COLUMNS * Math.floor(r() * (WISP_COUNT / WISP_COLUMNS));
  p.mirror = r() < 0.5;
  p.size = Math.max(0.36, mix(0.76, 1.16, thermal) + 1.86 * mass + 0.41 * damp + 0.64 * feed)
    * (1 - 0.54 * embers) * (1 - 0.27 * steam);
  p.speed = Math.max(2.1, mix(4.1, 8.4, thermal) + 11.4 * pace + 0.9 * s.flutter + 0.9 * s.glow)
    * (1 - 0.33 * damp) * (1 - 0.80 * shred) * (1 - 0.44 * rain) * (1 - 0.43 * embers);
  p.life = (mix(5250, 3600, thermal) + 2450 * pace + 1650 * s.veil + 950 * damp + 130 * s.flutter)
    * (1 - 0.53 * rain) * (1 - 0.49 * shred);
  p.drag = mix(0.18, 1.02, hang) + 0.27 * spread * r() + 0.25 * damp;
  p.lift = mix(0.27, 0.025, hang) * (1 - shred);
  p.flat = Math.max(shred, steam * 0.58);
  p.hang = hang;
  p.phase = (2.5 * time / 1000 + s.bias * Math.PI) % (2 * Math.PI) + (r() - 0.5) * mix(2 * Math.PI, 0.95, hang);
  p.curl = (2.45 + 2.75 * spread * mix(s.reach, r(), 0.55)) * (1 - 0.62 * shred);
  p.twist = (2 * r() - 1) * mix(0.12, 0.62, variation);
  p.wander = (s.bias * 0.56 + (2 * r() - 1) * 0.44) * spread * (1.2 + 2.3 * s.storm) + s.flutter * s.storm * 1.8;
  const middle = clamp(0.59 - 0.09 * s.glow + 0.28 * damp + 0.13 * s.winter + 0.17 * rain + 0.2 * cold - feed * (0.24 - 0.34 * damp));
  p.shade = shade(mix(s.pigment, r(), 0.095 * spread), middle, mix(0.075, 0.79, variation) * (1 - 0.35 * feed));
  p.tall = mix(1.26, 0.96, thermal) * (1 + (r() - 0.5) * 0.44 * spread) * mix(0.83, 1, smooth(p.shade / 0.25));
  p.strength = (0.64 + 0.15 * thermal + 0.55 * damp + 0.57 * feed + 0.84 * mass + 0.08 * s.flutter)
    * (1 - 0.18 * s.glow) * (1 - 0.37 * embers) * (1 - 0.14 * steam) * (s.camp ? 0.88 : 1);
  // The flame over it burns its own smoke: a strong one leaves little, thin and dark, a weak one much and pale, and one that sinks lets go a puff.
  const weak = 0.5 - s.flame;
  p.size *= 1 + 0.3 * weak + 0.38 * s.sink;
  p.strength *= 1 + 0.46 * weak + 0.5 * s.sink;
  p.speed *= 1 - 0.3 * weak;
  p.shade = clamp(p.shade + 0.34 * weak);
  p.warmth = mix(-0.24, 0.30, r()) * spread - 0.47 * embers;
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
  p.y = -Math.max(0, rise - 1.1 * smoke.flutter * smoke.storm * smooth(s / 0.62));
  const near = smooth(rise / (2.1 + 0.54 * p.speed));
  const wave = Math.sin(p.phase + (2.5 + Math.abs(p.twist) * 2.1) * s);
  const wind = mix(smoke.foot, smoke.drift + smoke.flutter * smoke.storm * 0.62, smooth(s / 0.8));
  p.x = (p.curl * wave + p.wander * s) * near + wind * s * mix(1.9, 10.2, p.flat);
  p.rotation = (p.twist + p.curl * wave * 0.10) * near + Math.atan(wind * mix(0.85, 0.19, p.flat)) * smooth(s / 0.34);
  const flatten = Math.max(p.flat, p.hang * smooth((age - 0.19) / 0.52) * 0.58);
  p.width = p.size * (mix(1.3, 5.2, smooth(s / 2.8)) + 1.55 * flatten + 0.5 * loose);
  p.height = p.size * p.tall * mix(5.2, 4.1, smooth(s / 2.4)) * mix(1, 0.57, flatten);
  p.tone = mix(p.shade, 0.88, loose * 0.06);
  const envelope = smooth(s / 0.48) * (1 - smooth((age - p.tear * 0.61) / (1 - p.tear * 0.61)));
  const dispersed = 1 - 0.20 * loose * smooth((p.size - 1.35) / 0.85);
  p.alpha = Math.min(0.92, p.strength * p.density * envelope * cooling ** p.dry * dispersed);
  return age;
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
  smoke.rootX = mix(smoke.rootX, smoke.x, Math.min(1, gap / 240));
  smoke.rootY = mix(smoke.rootY, smoke.y, Math.min(1, gap / 240));
  smoke.cold = mix(smoke.cold, cold, Math.min(1, gap / 800));
  smoke.glow = mix(smoke.glow, smoke.heat, Math.min(1, gap / 360));
  followAir(smoke, gap, entered && !smoke.stopped);
  const interval = (mix(530, 395, Math.max(smoke.damp, smoke.shred, smoke.feed))
    + (smoke.mass - 0.5) * 275 * smoke.variation + 60 * smoke.flutter)
    * mix(1.25, 1, cap / SMOKE_FULL) * (smoke.camp ? 1.15 : 1) * (1 - 0.35 * smoke.sink);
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
    if (!p.forked && age >= p.tear) {
      p.forked = true;
      tearing ??= p;
    }
  }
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
  const warm = heat * darkness * (1 - smooth(-p.y / 7)) * tone;
  const grey = tone * (255 - 90 * darkness);
  const r = Math.round(Math.min(255, Math.max(0, grey + 19 * tint + 28 * warm)));
  const g = Math.round(Math.min(255, Math.max(0, grey + 3 * tint + 11 * warm)));
  const b = Math.round(Math.min(255, Math.max(0, grey - 24 * tint - 6 * warm)));
  return (r << 16) | (g << 8) | b;
}
