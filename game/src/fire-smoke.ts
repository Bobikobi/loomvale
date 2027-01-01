import type { Air } from './air';

/** Screen-only camp fire smoke. Time is in ms, positions and sizes in world px. */
export const SMOKE_FULL = 17;
export const SMOKE_LITE = 9;
export const SMOKE_DRY_MS = 25_000;
export const SMOKE_RAIN_MS = 4000;
/** The flame, world px over its logs, that the plume's own numbers below stand over: a smaller one has a smaller, thinner plume. */
export const SMOKE_FLAME = { tall: 7, wide: 7 } as const;
/** The least part of that plume a flame that hardly stands leaves: a thread. */
const LEAST = 0.22;
const ART = 4;

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};

export function coolingSmoke(age: number): number {
  if (age < 0) return 1;
  // A long tail of thinner smoke after the first collapse.
  const s = age / 1000;
  return (0.80 * Math.exp(-s / 12) + 0.20 * Math.exp(-s / 3)) * (1 - smooth((s - 10) / 15));
}

type SmokeAir = Pick<Air, 'sun' | 'season' | 'cloud' | 'rain' | 'wind' | 'mist' | 'haze' | 'charge' | 'gloom' | 'wet' | 'warm' | 'dark'>;

const VALLEY_AIR: SmokeAir = {
  sun: 0.86, season: 2, cloud: 0.15, rain: 0, wind: { strength: 0.3, direction: 0, gustiness: 0.36 },
  mist: 0, haze: 0, charge: 0, gloom: 0, wet: 0, warm: 0.64, dark: 0,
};

export const SMOKE_AGE = 2.5;
const HISTORY_STEP = 1000 / 30;
const HISTORY_LENGTH = 100;
const X = 0, Y = 1, POWER = 2, GIRTH = 3, INK = 4, FEED = 5, WET = 6, WIND = 7, ALOFT = 8, FIELDS = 9;
const FULL_AGES = Array.from({ length: SMOKE_FULL }, (_, i) => SMOKE_AGE * (i / (SMOKE_FULL - 1)) ** 1.45);
const LITE_AGES = FULL_AGES.filter((_, i) => i % 2 === 0);
const FLIGHT_SAMPLES = [[0.1127017, 5 / 18], [0.5, 4 / 9], [0.8872983, 5 / 18]] as const;
const bound = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
function riseAt(speed: number, age: number, calm: number): number {
  if (calm === 0) return 3.5 * ((1 + speed * age / 2.625) ** 0.79 - 1);
  // In still air parcels gain more of their height early and climb more slowly above it.
  const q = age / SMOKE_AGE;
  const early = 0.30 * age / (age + 0.19) * (1 - q) ** 5;
  const coast = 0.05 * smooth(q / 0.27) * (1 - smooth((q - 0.27) / 0.40));
  const lift = age + calm * (early + coast + 0.007 * smooth((q - 0.68) / 0.32));
  return 3.5 * ((1 + speed * lift / 2.625) ** 0.79 - 1);
}

function smokeNode() {
  return { x: 0, y: 0, age: 0, width: 0, ink: 0, feed: 0, distance: 0, nx: 1, ny: 0, cover: 1 };
}

/** Display-only history of what left one fire, read by fixed-age sections of its plume. */
export function newFireSmoke(rng: () => number, camp = false) {
  return {
    camp, air: VALLEY_AIR as SmokeAir, x: 0, y: 0, depth: 0,
    seenTall: SMOKE_FLAME.tall as number, seenWide: SMOKE_FLAME.wide as number,
    heat: 0.9, flare: 0, flame: 0.5, sink: 0, sinceFeed: Infinity, rain: 0, coolAge: -1, lean: 0,
    hearthX: 0, hearthY: 0, windAtHeight: undefined as ((x: number, y: number, height: number) => number) | undefined,
    /** World px from the input root inside the flame to the attached body's tip. */
    tipRise: undefined as number | undefined,
    phase: rng() * 3.15, pace: mix(0.39, 1.47, rng()), pigment: mix(-0.10, 0.10, rng()),
    source: new Float64Array(FIELDS), previous: new Float64Array(FIELDS),
    history: new Float64Array(FIELDS * HISTORY_LENGTH),
    nodes: Array.from({ length: SMOKE_FULL }, smokeNode),
    nodeCount: 0, frame: 0, span: 0, last: -Infinity, cooling: 1, glow: 0,
    rootX: 0, rootY: 0, columnX: 0, columnY: 0, wet: 0, mist: 0, calm: 0, stopped: false,
  };
}
export type FireSmoke = ReturnType<typeof newFireSmoke>;

const slot = (frame: number) => ((frame % HISTORY_LENGTH + HISTORY_LENGTH) % HISTORY_LENGTH) * FIELDS;

function recordSource(s: FireSmoke, time: number, gap: number, entered: boolean): void {
  const a = s.air, src = s.source;
  s.previous.set(src);
  const follow = entered ? 1 : -Math.expm1(-gap / 200);
  const windFollow = entered ? 1 : -Math.expm1(-gap / 680);
  const live = s.coolAge < 0;
  const tall = Math.max(LEAST, s.seenTall / SMOKE_FLAME.tall);
  const girth = Math.max(LEAST, (tall * s.seenWide / SMOKE_FLAME.wide) ** 0.62);
  const columnFollow = entered ? 1 : -Math.expm1(-gap / 1150);
  const power = tall ** 1.27 * (0.83 + 0.17 * s.heat);
  src[POWER] = mix(src[POWER]!, power, columnFollow);
  src[GIRTH] = mix(src[GIRTH]!, girth, follow);
  src[X] = mix(src[X]!, s.x, follow);
  src[Y] = mix(src[Y]!, s.y, follow);
  s.rootX = src[X]!;
  s.rootY = src[Y]!;
  const rain = s.wet = mix(s.wet, clamp(s.rain), windFollow);
  if (live && s.tipRise !== undefined) {
    const tip = s.y - s.tipRise;
    // The moving flame can outrun the ease. Keep the joint within its
    // upper third, closer to the tip when rain slows the first rise.
    const wetJoint = smooth((rain - 0.55) / 0.37);
    s.rootX = mix(bound(s.rootX, s.x - 0.20, s.x + 0.20), s.x, wetJoint);
    s.rootY = bound(s.rootY, tip + s.seenTall * mix(0.12, 0.035, wetJoint),
      tip + s.seenTall * mix(1 / 3, 0.075, wetJoint));
  }
  s.columnX = mix(s.columnX, src[X]!, entered ? 1 : -Math.expm1(-gap / 1550));
  s.columnY = mix(s.columnY, s.rootY, windFollow);
  s.glow = mix(s.glow, s.heat, follow);
  const mist = s.mist = mix(s.mist, clamp(a.mist + 0.65 * a.haze), windFollow);
  const feed = live ? Math.max(s.flare, 0.73 * smooth(s.sinceFeed / 240) * (1 - smooth((s.sinceFeed - 540) / 1100))) : 0;
  src[FEED] = feed;
  src[WET] = rain;
  const foot = bound(s.lean / 1.65, -1.5, 1.5);
  const aloft = s.windAtHeight?.(s.hearthX, s.hearthY, s.seenTall * ART + 38) ?? s.lean;
  src[WIND] = mix(src[WIND]!, foot, windFollow);
  src[ALOFT] = mix(src[ALOFT]!, bound(aloft / 1.65, -1.5, 1.5), windFollow);
  const strength = 1 + (0.5 - s.flame) * 1.78 + 1.66 * s.sink + 0.20 * (1 - s.glow);
  const ink = strength * (1 + 0.12 * mist) * (1 - 0.49 * rain)
    * Math.min(1.12, 0.26 + 0.80 * src[GIRTH]!) * (s.camp ? 1 : 0.9)
    * bound(0.82 + 0.18 * power / src[POWER]!, 0.90, 1.14)
    * (live ? s.cooling : 0.60 * s.cooling);
  src[INK] = mix(src[INK]!, ink, follow);

  const frame = Math.floor(time / HISTORY_STEP);
  if (entered) {
    for (let i = 0; i < HISTORY_LENGTH; i++) s.history.set(src, i * FIELDS);
  } else {
    for (let i = s.frame + 1; i <= frame; i++) {
      const f = clamp((i * HISTORY_STEP - (time - gap)) / gap);
      const at = slot(i);
      for (let k = 0; k < FIELDS; k++) s.history[at + k] = mix(s.previous[k]!, src[k]!, f);
    }
  }
  s.frame = frame;
  s.span = time - frame * HISTORY_STEP;
}

function aged(s: FireSmoke, frame: number, fraction: number, field: number): number {
  const a = s.history[slot(frame) + field]!;
  const b = frame === s.frame ? s.source[field]! : s.history[slot(frame + 1) + field]!;
  return mix(a, b, fraction);
}

function windAt(s: FireSmoke, time: number, height: number): number {
  const frame = Math.min(s.frame, Math.floor(time / HISTORY_STEP));
  const f = clamp((time - frame * HISTORY_STEP) / (frame === s.frame ? s.span || HISTORY_STEP : HISTORY_STEP));
  const couple = smooth(height / 42);
  return (0.33 + 0.67 * couple) * mix(aged(s, frame, f, WIND), aged(s, frame, f, ALOFT), couple);
}

/** Retire the strip at the cooling deadline, even when the camera is elsewhere. */
export function stopFireSmoke(smoke: FireSmoke, time: number): void {
  smoke.last = time;
  smoke.cooling = 0;
  smoke.nodeCount = 0;
  smoke.stopped = true;
}

export function stepFireSmoke(s: FireSmoke, time: number, cap: number): void {
  const gap = time - s.last;
  if (s.coolAge >= SMOKE_DRY_MS) {
    stopFireSmoke(s, time);
    return;
  }
  const entered = gap >= 850 || gap < 0;
  const age = s.coolAge;
  s.cooling = age >= 0 ? Math.min(s.cooling, coolingSmoke(age))
    : entered && !s.stopped ? 1 : mix(s.cooling, 1, -Math.expm1(-Math.max(0, Math.min(gap, 1000)) / 1200));
  recordSource(s, time, Math.max(0, gap), entered || s.stopped);
  s.last = time;
  s.stopped = false;

  const ages = cap <= SMOKE_LITE ? LITE_AGES : FULL_AGES;
  s.nodeCount = ages.length;
  const spread = 0.060 + 0.040 * clamp((s.pace - 0.39) / 1.08);
  const ember = 0.36 + 0.64 * s.cooling;
  const src = s.source;
  const calm = s.calm = (1 - smooth((Math.abs(src[ALOFT]!) - 0.009) / 0.045)) * smooth((s.glow - 0.28) / 0.47);
  const speed = 88 * src[POWER]! * s.pace * ember
    * (1 + 0.58 * smooth(Math.abs(src[ALOFT]!)) + 0.12 * src[FEED]!) * (1 - 0.58 * s.wet);
  const jointReach = riseAt(speed, 0.30, calm);
  const jointX = s.rootX - s.columnX;
  // A moving tip can spend only part of the joint's climb.
  const jointY = bound(s.rootY - s.columnY, -0.39 * jointReach / ART, 0.58 * jointReach / ART);
  let flowX = s.columnX, flowY = s.rootY - jointY;
  let flowHeading = 0, heading = 0, lastRise = 0;
  for (let i = 0; i < ages.length; i++) {
    const elapsed = ages[i]!, q = elapsed / SMOKE_AGE;
    const node = s.nodes[i]!;
    const born = time - elapsed * 1000;
    const frame = Math.floor(born / HISTORY_STEP);
    const fraction = clamp((born - frame * HISTORY_STEP) / (frame === s.frame ? s.span || HISTORY_STEP : HISTORY_STEP));
    const wet = aged(s, frame, fraction, WET);
    const feed = aged(s, frame, fraction, FEED);
    const wind = aged(s, frame, fraction, ALOFT);
    // Every age travels on the same rising curve. The air slows as it climbs.
    const rise = riseAt(speed, elapsed, calm);
    const joint = smooth(rise / jointReach);
    const delayed = 470 * q ** 2;
    const flicker = mix(src[GIRTH]!, aged(s, frame, fraction, GIRTH), 0.42 + 0.14 * joint);
    const foot = 8 * flicker * (1 + 0.36 * feed) * mix(0.55, 1, ember) * (1 - 0.29 * wet);
    const spreadAloft = smooth((q - 0.20) / 0.40) * (1 - smooth((q - 0.72) / 0.28));
    const room = (0.88 + 0.40 * calm) * smooth((q - 0.05) / 0.23) * (1 - smooth((q - 0.54) / 0.37));
    const parcelWidth = (foot + spread * rise * (mix(0.80, 1.38, smooth((q - 0.24) / 0.60))
      + 0.26 * calm * spreadAloft + room)) / ART;
    const billowRoom = smooth((q - 0.18) / 0.31) * (1 - smooth((q - 0.71) / 0.27));
    const width = parcelWidth * (1 + (0.43 + 0.29 * calm) * (1 - wet) * billowRoom);
    const ink = (foot / (parcelWidth * ART)) ** 0.76 * aged(s, frame, fraction, INK) * (1 + 3.5 * feed);
    if (i === 0) {
      node.x = s.rootX;
      node.y = s.rootY;
      node.distance = 0;
      node.width = width;
      node.ink = ink;
    } else {
      let travel = 0;
      for (const [q, weight] of FLIGHT_SAMPLES) {
        travel += weight * windAt(s, born + 160 * q * elapsed - delayed, riseAt(speed, elapsed * q, calm));
      }
      const wave = smooth(elapsed / 0.62) * (1 - 0.52 * smooth(Math.abs(wind)));
      const beat = born / 1000 + s.phase;
      const eddy = wave * (3.0 * Math.sin(2.4 * beat + 1.6 * elapsed) + 1.35 * Math.sin(4.4 * beat - 1.1 * elapsed));
      const wander = calm * smooth((q - 0.05) / 0.34)
        * (10.5 * Math.sin(1.9 * beat + 2.1 * elapsed) + 4.6 * Math.sin(0.83 * beat - 2.4 * elapsed));
      const last = s.nodes[i - 1]!;
      const flight = (rise - lastRise) / ART;
      const drift = 4.8 * travel * (1 - 0.82 * wet);
      const wantX = s.columnX + (rise * drift / Math.sqrt(1 + drift * drift) + eddy + wander) / ART;
      const sideLimit = lastRise < jointReach ? 0.75 : 0.95;
      const wanted = Math.asin(bound((wantX - flowX) / flight, -sideLimit, sideLimit));
      // Keep the radius of a bend larger than the strip's half-width.
      const turn = Math.min(0.38, 0.51 * flight / Math.max(last.width, width));
      flowHeading = i === 1 ? wanted : flowHeading + bound(wanted - flowHeading, -turn, turn);
      flowX += flight * Math.sin(flowHeading);
      flowY -= flight * Math.cos(flowHeading);
      node.x = flowX + jointX * (1 - joint);
      node.y = flowY + jointY * (1 - joint);
      const dx = node.x - last.x, up = last.y - node.y;
      const length = Math.hypot(dx, up);
      const previousHeading = heading;
      heading = Math.atan2(dx, up);
      node.distance = last.distance + length;
      node.width = last.width + bound(width - last.width, -0.19 * length, 0.19 * length);
      node.ink = last.ink + bound(ink - last.ink, -0.22 * length, 0.22 * length);
      const normal = i === 1 ? heading : (previousHeading + heading) * 0.5;
      last.nx = Math.cos(normal);
      last.ny = Math.sin(normal);
    }
    node.age = elapsed;
    node.feed = feed;
    node.cover = 1;
    lastRise = rise;
  }
  const crown = s.nodes[ages.length - 1]!;
  crown.nx = Math.cos(heading);
  crown.ny = Math.sin(heading);
}
