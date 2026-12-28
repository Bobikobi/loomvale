/**
 * The painted page's air that is light or gas, not a thing (a medium, DECISIONS 2026-12-12): motes by day, the sun's dust and fireflies
 * at night. Each is drawn smooth at the screen's pixels in the shared ramps, never on the art grid. This half is pure: what a piece is, where it
 * is at a moment and when the next one is born; painted-air.ts puts it on the screen. Where and when each kind shows, how long it lives, how it
 * moves and how many there are follow the classic door's emitters (world.ts `buildAtmosphere` and `buildAir`, counts in ambient.ts).
 *
 * A body (a falling leaf, a butterfly: a thing with its own outline, DECISIONS 2026-12-12) flies on the same terms but is drawn from a kit sprite in art px, never smooth.
 *
 * A piece flies over one point of the ground, chosen at birth: its ground row, which it sorts by under the one depth rule (what stands on a
 * nearer row covers it). What rises from a thing (a fire's smoke and embers, a chimney's smoke, a quest target's glints) keeps that thing's
 * ground row. Distances in world px, times in ms, speeds in world px a second.
 */
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { AIR_PREFIX } from './idle-air';
import type { Rate } from './ambient';
import { across } from './drift';
import { RAMPS } from './light';
import { FIRE_RISE, FIRE_SHARE } from './fires';

type Range = readonly [number, number];

/** A soft round light: a small full core fading through its halo to nothing. */
export interface Glow {
  /** across, in art px */
  across: number;
  /** the share of the radius the full core takes */
  core: number;
  /** the core's and the halo's colours, both steps of a shared ramp */
  ink: readonly [number, number];
  /** added light (a firefly), or laid over */
  add: boolean;
  /** a hot point in the middle, so it reads as a light and not as a blur: across in art px, a step of a shared ramp */
  heart?: { across: number; ink: number };
  /** a soft highlight up and to the left of the middle, so a puff reads as a round volume: a step of a shared ramp */
  sheen?: number;
  /** four thin rays, up, down and to the sides, so it reads as a glint and not as a light in the air: a step of a shared ramp */
  rays?: number;
  /** a few uneven lobes instead of one disc, so smoke does not read as a ball */
  lobes?: boolean;
  /** a hard square of `SPECK_PX` canvas pixels at every zoom, in `ink[0]`: no soft edge, no halo, and `across` is only what that is at the game's own zoom */
  pixel?: boolean;
  /** one thin soft line round an ellipse `ring` times as high as it is wide, instead of a disc: a ring lying on water */
  ring?: number;
}

/** What a flight needs of a kind: how long, how fast, where from and how it fades. Glows (`AirSpec`) and bodies (`BodySpec`) both fly on it. */
export type FlightSpec = Pick<AirSpec, 'life' | 'vx' | 'vy' | 'lift' | 'alpha' | 'spread' | 'ax' | 'ay' | 'size' | 'grow' | 'tints'>;

export interface AirSpec {
  key: `${typeof AIR_PREFIX}${string}`;
  glow: Glow;
  life: Range;
  vx: Range;
  /** down is positive, as on the screen */
  vy: Range;
  /** how high over its ground point a piece is born (a piece that rises from a source is born at the source instead) */
  lift: Range;
  /** opacity through the life, evenly spaced keys */
  alpha: readonly number[];
  /** born at a source: how far to either side of it, and above or below it */
  spread?: readonly [number, number];
  /** a sideways push of its own, chosen at birth (the classic door's wander), and a pull down, world px a second a second */
  ax?: Range;
  ay?: number;
  /** its size at birth against the baked light, and how many times that it is at the end of its life */
  size?: number;
  grow?: number;
  /** each piece takes one of these, a step of a shared ramp, over a texture baked pale */
  tints?: readonly number[];
  /** once the hour's shade is deep: a darker colour and this share of its opacity, so the night's pool does not light a puff into a lamp */
  dusk?: { tint: number; alpha: number };
  /** its colour by day, where the baked one would not show against the ground */
  ink?: number;
  /** it gives light of its own: it is drawn over the night's pool, and hidden where a nearer piece covers it */
  lit: boolean;
  /** how many times the classic door's count and birth rate this kind keeps (1 when unsaid) */
  crowd?: number;
  /** it sorts by its ground's tile row, not its own ground row: many small pieces then share a few depths and draw together */
  byRow?: boolean;
}

const PAPER = RAMPS[0]![5]!;
const CREAM = RAMPS[2]![4]!;
const YELLOW = RAMPS[5]![2]!;
const LEAF_LIGHT = RAMPS[1]![4]!;
const GREY = RAMPS[0]![3]!;
const GREY_PALE = RAMPS[0]![4]!;
const GOLD = RAMPS[5]![1]!;
const GOLD_DEEP = RAMPS[5]![0]!;

/**
 * The side of a speck of the day's air in canvas pixels, the smallest the screen can draw (the owner's order of 28.12: at 8 screen px
 * with a soft edge they read as white circles floating in the air). Two is the most it may be; a test holds every speck drawn by day to it.
 */
export const SPECK_PX = 1;
const SPECK: Glow = { across: SPECK_PX / PAINTED_SCREEN_PX_PER_ART_PX, core: 1, ink: [PAPER, CREAM], add: false, pixel: true };

/**
 * The day's pollen: a speck laid over the ground, as the dust is, no halo and no light of its own (the owner, 19.12: "fireflies by day". It was a gold glow 8 art px across,
 * added as light at 0.9, and next to the firefly cut to 4.5 it read as one). One canvas pixel (`SPECK_PX`).
 */
export const MOTE: AirSpec = {
  key: 'fx-air-mote',
  glow: SPECK,
  life: [4000, 7000],
  vx: [-3, 3],
  vy: [-6, -2],
  lift: [4, 28],
  alpha: [0, 0.9, 0],
  lit: false,
};

/**
 * The specks of a dry morning's haze (morning-haze.ts; the picture picked on card one-air-b-1224 had about ninety in a view): the pollen's own picture and way, many more of them and half as
 * strong, sorted by the tile row so they draw together. They are born where light falls and drift to where light falls (bothEndsLit), none in a piece's, a crown's or a cloud's shade, as in that picture.
 */
export const HAZE_MOTE: AirSpec = { ...MOTE, alpha: [0, 0.5, 0.5, 0], crowd: 5.5, byRow: true };

export const DUST: AirSpec = {
  key: 'fx-air-dust',
  // a speck and no halo, laid over so the ground under it cannot turn it green: never to be taken for a firefly
  glow: SPECK,
  life: [2500, 4500],
  vx: [0.3, 1],
  vy: [-0.6, 0.2],
  lift: [6, 24],
  alpha: [0, 1, 1, 0],
  lit: false,
  crowd: 6,
  byRow: true,
};

/**
 * The firefly: a small light, the whole glow `FLY_ACROSS` art px (the owner, 19.12: at 12 it was as wide as a person's head, a quarter of her height), its white heart two screen px (`FLY_HEART` art px: three screen px to an art px, `PAINTED_SCREEN_PX_PER_ART_PX`; a test holds the product).
 * The widest glow of a firefly is held to `FLY_MAX_SHARE` of the figure's height by a test (air-core.test.ts), so it cannot grow back.
 */
export const FLY_ACROSS = 4.5;
export const FLY_MAX_SHARE = 0.1;
export const FLY_HEART = 2 / 3;
/**
 * The widest a flying body of the air (a leaf, a butterfly: a kit sprite flown over the world) may be, as a share of the player's drawn height (`FIGURE_ART_H`, contact.ts). The owner, 19.12: "a giant butterfly". It was 24 art px,
 * about her shoulders (48% of her height); the manager's pick on the sheet, after the owner's word, is 9 (18%), and at 11 (22%) it was still as wide as a forearm. The glows (fireflies, motes, dust, glints) are not bodies and are outside this.
 */
export const BODY_MAX_SHARE = 0.2;
/** The darkness from which the air gives the night's fireflies (and takes the day's motes): 20:33 in the evening (darkness 0.775; at 20:18, 0.65, the light still reads as day) until the dawn minute `nightAt` falls under it (light.ts). The owner, 19.12, saw "fireflies by day" at 20:00, darkness one half; the minute is the manager's judgement of two stills. Never below it. */
export const FIREFLY_DARKNESS = 0.77;
/** A butterfly rests before dusk: none is born once the darkness is at this (about 19:37 in the evening), and the ones in the air leave the normal way. Well under FIREFLY_DARKNESS, so no hour has both. */
export const BUTTERFLY_REST_DARKNESS = 0.3;
export const FLY: AirSpec = {
  key: 'fx-air-fly',
  glow: { across: FLY_ACROSS, core: 0.3, ink: [YELLOW, LEAF_LIGHT], add: true, heart: { across: FLY_HEART, ink: PAPER } },
  life: [3000, 5000],
  vx: [-5, 5],
  vy: [-5, 5],
  lift: [6, 22],
  alpha: [0, 1, 0.2, 1, 0],
  lit: true,
};

/**
 * A tended fire's smoke: soft round puffs that grow as they rise (the classic door's rise, life and fade). Unlit, so it takes the night.
 * The built camp fire's smoke is the same puff, smaller and fainter (the manager, 13.12).
 */
export const SMOKE: AirSpec = {
  key: 'fx-air-smoke',
  glow: { across: 10, core: 0.4, ink: [GREY_PALE, GREY], add: false, sheen: PAPER, lobes: true },
  life: [2200, 3800],
  vx: [-3, 3],
  vy: [-9, -4],
  lift: [0, 0],
  alpha: [0, 0.6, 0.38, 0],
  lit: false,
  grow: 2.5,
  dusk: { tint: GREY, alpha: 0.6 },
};

export const CAMP_SMOKE: AirSpec = { ...SMOKE, alpha: [0, 0.45, 0.3, 0], size: 0.85 };

/**
 * The thread over a fire that has ended (embers and out), in a tended fire's flight: born on the ring (`lift` over its ground), one column that widens upward, each puff touching the
 * next at FIRE_ANSWER_LOOK.threadEveryMs, at most six in the air; darker than the grass by day, paler than the ground at night.
 */
export const THREAD_SMOKE: AirSpec = { ...SMOKE, life: [3800, 3900], vx: [-0.6, 0.6], vy: [-9, -8], lift: [5, 5], alpha: [0, 0.9, 0.7, 0], size: 1.3, grow: 1.7, ink: RAMPS[0]![2]!, dusk: { tint: GREY_PALE, alpha: 0.75 } };

/** A chimney's thread: the classic door's slower rise, drifting one way. */
export const CHIMNEY_SMOKE: AirSpec = { ...SMOKE, life: [2500, 4000], vx: [1, 3], vy: [-7, -3], alpha: [0, 0.65, 0.45, 0], size: 0.7, grow: 2.2 };

/** A tended fire's embers, drifting up and wandering. */
export const EMBER: AirSpec = {
  key: 'fx-air-ember',
  glow: { across: 5, core: 0.35, ink: [PAPER, PAPER], add: true },
  life: [1100, 2100],
  vx: [-5, 5],
  vy: [-11, -4],
  lift: [0, 0],
  alpha: [0.95, 0],
  lit: true,
  spread: [1.5, 1],
  ax: [-6, 6],
  grow: 0.6,
  tints: [YELLOW, GOLD, GOLD_DEEP],
};

/** The built camp fire's embers: quicker and shorter. */
export const CAMP_EMBER: AirSpec = { ...EMBER, life: [400, 800], vx: [-4, 4], vy: [-14, -5], ax: [0, 0], alpha: [1, 0], tints: [YELLOW, GOLD] };

/** A spark that pops now and then, quick and bright, and falls back. */
export const POP: AirSpec = {
  ...EMBER,
  life: [300, 560],
  vx: [-18, 18],
  vy: [-46, -26],
  ax: [0, 0],
  ay: 40,
  alpha: [1, 0],
  grow: 1,
  tints: [PAPER, YELLOW],
};

/** The quest marker's glints over a target: four-point stars laid over, so they are not taken for a fire's embers or for fireflies. */
export const GLINT: AirSpec = {
  key: 'fx-air-glint',
  glow: { across: 10, core: 0.1, ink: [YELLOW, GOLD], add: false, heart: { across: 1.3, ink: PAPER }, rays: YELLOW },
  life: [600, 1000],
  vx: [-2, 2],
  vy: [-10, -5],
  lift: [0, 0],
  alpha: [0, 1, 1, 0],
  lit: true,
  spread: [6, 2],
};

/**
 * A thing with its own outline that flies: drawn in art px from a kit sprite (`ref`, `frames` cells of `cell` art px side by side), moved as its
 * flight says, with no creature in it: no sight, no fleeing (the owner, 15.12: cheap and simple, an air speck with a flutter and a drift).
 */
export interface BodySpec extends FlightSpec {
  /** the air's own texture, baked from the kit sprite `ref` (its texture key: the kit's id, a colon, the sprite's name; the `fx-air-` prefix keeps the painted page's lists from reading it as a body that stands) */
  key: `${typeof AIR_PREFIX}${string}`;
  ref: string;
  frames: number;
  cell: readonly [number, number];
  /** where it is born: the grove's tiles or the meadow's, and whether only by day (the classic door's emitters) */
  zone: 'meadow' | 'grove';
  day: boolean;
  /** none is born once the darkness is at this (a butterfly rests before dusk) */
  restDarkness?: number;
  /** a leaf turns over as it falls: the frames in turn `hz` times a second, the last of four turns the second one over */
  tumble?: { hz: number };
  /** a butterfly's wings: its width goes from full to `min` and back `hz` times a second */
  flap?: { hz: number; min: number };
  /** it rises and sinks about its path by `amp` world px, `hz` times a second */
  bob?: { amp: number; hz: number };
}

/**
 * A leaf falling from the grove, as the classic door's: 3 to 5 s, a drift of a few px a second either way, falling 5 to 11. Its sheet is a straw leaf (linen and fire steps)
 * face-on, tilted, and a dark russet one (bark) flat: it flickers light and dark as it turns, and stands off the grove's greens (a green one was camouflage at 1:1, 15.12).
 */
export const LEAF: BodySpec = {
  key: 'fx-air-leaf',
  ref: 'core/base-kit:props/air_leaf',
  frames: 3,
  cell: [8, 8],
  zone: 'grove',
  day: false,
  life: [3000, 5000],
  vx: [-5, 5],
  vy: [5, 11],
  ax: [-4, 4],
  lift: [14, 40],
  alpha: [0, 1, 1, 0],
  tumble: { hz: 4 },
};

/**
 * A butterfly over the meadow by day: 4 to 7 s, no more than 6 of them. Nine art px wide (the manager's pick after the owner's word "giant", 19.12; it was 24), so its numbers went down with it: it wanders about 8 px a second (it was 12,
 * five of its own widths a second at the new size), bobs 0.6 px (it was 1.5, a third of its old height) and its wings close to 0.3 (3 of 9 art px).
 */
export const BUTTERFLY: BodySpec = {
  key: 'fx-air-butterfly',
  ref: 'core/base-kit:props/air_butterfly',
  frames: 1,
  cell: [9, 8],
  zone: 'meadow',
  day: true,
  restDarkness: BUTTERFLY_REST_DARKNESS,
  life: [4000, 7000],
  vx: [-8, 8],
  vy: [-5, 5],
  ax: [-4, 4],
  lift: [6, 20],
  alpha: [0, 1, 1, 1, 0],
  flap: { hz: 4, min: 0.3 },
  bob: { amp: 0.6, hz: 1.1 },
};

/** One thing something rises from: where, over which ground row, which kind and how often. */
/** A source's rate; `look`: pieces born now take it, born `lift` over their ground and carried by half the wind's drift. */
export type SourceRate = Rate & { look?: AirSpec };

export interface AirSource {
  /** its own for as long as it stands, so its pieces stay with it */
  key: string;
  spec: AirSpec;
  rate: SourceRate;
  x: number;
  y: number;
  ground: number;
  /** whether it gives off now; what is already in the air lives out either way */
  emitting: boolean;
  /** a burst of `n` at once, told apart from the last by `seq` */
  burst?: { seq: number; n: number };
  /** Fire weather changes the existing flight's drift, opacity and shape at the same birth rate. */
  drift?: number;
  gain?: number;
  steam?: number;
}

/** A tended fire as the air reads it: where its sprite stands, what its wood still does, and the last spark that popped. */
export interface FireNow {
  id: string;
  x: number;
  y: number;
  /** its smoke rises (full, steady, low) */
  smokes: boolean;
  /** how far over its foot each part starts, for a fire that is its own piece (fires.ts FIRE_LOOKS); the ring's when left out */
  rise?: { smoke: number; sparks: number; pop: number };
  /** its embers rise (not the last embers, not out) */
  sparks: boolean;
  /** ms between embers at this burn */
  emberEvery: number;
  /** the wind's push on the fire's column, world px */
  lean: number;
  popSeq: number;
  popN: number;
}

export const FIRE_SMOKE_EVERY = 550;

/** A fire's smoke, embers and pops, at the classic door's points over its sprite. */
export function fireAir(f: FireNow, amb: { fireSmoke: number; fireEmbers: number }): [AirSource, AirSource, AirSource & { burst: { seq: number; n: number } }] {
  const at = { ground: f.y };
  const rise = f.rise ?? FIRE_RISE;
  return [
    { ...at, key: `smoke:${f.id}`, spec: SMOKE, rate: { every: FIRE_SMOKE_EVERY, cap: amb.fireSmoke }, x: f.x + f.lean * 1.5, y: f.y - rise.smoke, emitting: f.smokes },
    { ...at, key: `ember:${f.id}`, spec: EMBER, rate: { every: f.emberEvery, cap: amb.fireEmbers }, x: f.x + f.lean * 1.2, y: f.y - rise.sparks, emitting: f.sparks },
    { ...at, key: `pop:${f.id}`, spec: POP, rate: { every: 0, cap: 0 }, x: f.x, y: f.y - rise.pop, emitting: false, burst: { seq: f.popSeq, n: f.popN } },
  ];
}

/** The built camp's thinner plume uses two thirds of the tended fire's cap. */
export const campSmokeCap = (fireSmoke: number): number => Math.ceil((fireSmoke * 2) / 3);

/** The built camp fire's smoke, thinner than a tended fire's, and its embers. */
export function campAir(id: string, x: number, y: number, amb: { fireSmoke: number; campEmbers: number }): [AirSource, AirSource] {
  const at = { x, ground: y, emitting: true };
  return [
    { ...at, key: `smoke:${id}`, spec: CAMP_SMOKE, rate: { every: 750, cap: campSmokeCap(amb.fireSmoke) }, y: y - FIRE_RISE.smoke },
    { ...at, key: `ember:${id}`, spec: CAMP_EMBER, rate: { every: 110, cap: amb.campEmbers }, y: y - 10 * FIRE_SHARE },
  ];
}

export function glintAir(x: number, top: number, ground: number, cap: number): AirSource {
  return { key: `glint:${x},${top}`, spec: GLINT, rate: { every: 150, cap }, x, y: top, ground, emitting: true };
}

/** what a wind harder than the valley's own, or one from the other side, adds sideways to what is born into it, world px a second for each strength from 1: nothing on a dry day */
export const WIND_DRIFT = { smoke: 2, leaf: 4 } as const;

/** A chimney's thread at its house's `smoke` (light.ts houseSmoke, 0 to 1): thinner as the fire burns down, no new puff once it is out. */
export function smokeChimney(source: AirSource, smoke: number): void {
  source.gain = smoke;
  source.emitting = smoke > 0;
}

export function chimneyAir(x: number, y: number, ground: number, cap: number): AirSource {
  return { key: `chimney:${x},${y}`, spec: CHIMNEY_SMOKE, rate: { every: 420, cap }, x, y, ground, emitting: true };
}

export interface AirPiece {
  born: number;
  life: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** the ground row under it, fixed at birth */
  ground: number;
  ax?: number;
  tint?: number;
  /** the look it was born with, where its flight's rate named one: it keeps it for its life */
  look?: AirSpec;
}

const between = (rng: () => number, [lo, hi]: Range): number => lo + rng() * (hi - lo);

/** A piece that shows first at (x, y), born at `now`. */
export function birth(rng: () => number, spec: FlightSpec, x: number, y: number, now: number, drift = 0): AirPiece {
  return { born: now, life: between(rng, spec.life), x, y, vx: between(rng, spec.vx) + drift, vy: between(rng, spec.vy), ground: y + between(rng, spec.lift) };
}

/** A piece that rises from a source at (x, y) over the source's ground row, born at `now`. */
export function rise(rng: () => number, spec: FlightSpec, x: number, y: number, ground: number, now: number, drift = 0, riseScale = 1): AirPiece {
  const [wide, high] = spec.spread ?? [0, 0];
  const tints = spec.tints;
  return {
    born: now,
    life: between(rng, spec.life),
    x: x + between(rng, [-wide, wide]),
    y: y + between(rng, [-high, high]),
    vx: between(rng, spec.vx) + drift,
    vy: between(rng, spec.vy) * riseScale,
    ground,
    ...(spec.ax ? { ax: between(rng, spec.ax) } : {}),
    ...(tints ? { tint: tints[Math.floor(rng() * tints.length)]! } : {}),
  };
}

/**
 * The tint and the share of its opacity a kind that takes the night shows at this darkness: none of it at 0.15, all of it from 0.5 up,
 * gradual between, so no puff changes at a step of the clock.
 */
export function duskShade(dusk: NonNullable<AirSpec['dusk']>, darkness: number, day = 0xffffff): { tint: number; alpha: number } {
  const k = Math.min(1, Math.max(0, (darkness - 0.15) / 0.35));
  const channel = (shift: number): number => Math.round(((day >> shift) & 0xff) + (((dusk.tint >> shift) & 0xff) - ((day >> shift) & 0xff)) * k) << shift;
  return { tint: channel(16) | channel(8) | channel(0), alpha: 1 + (dusk.alpha - 1) * k };
}

/** A body's turn of the frames (leaf): the four poses of a sheet of three, the last the second turned over. */
const TUMBLE: readonly (readonly [number, boolean])[] = [[0, false], [1, false], [2, false], [1, true]];

/** A body's place and look at one moment: the shape `bodyInto` fills, so a frame writes into one of these and makes no new object. */
export interface BodyNow {
  x: number;
  y: number;
  alpha: number;
  scale: number;
  frame: number;
  flip: boolean;
  wide: number;
}

export const newBodyNow = (): BodyNow => ({ x: 0, y: 0, alpha: 0, scale: 1, frame: 0, flip: false, wide: 1 });

/**
 * Where a body is at `now` and which frame it shows: the flight's own place, a bob about it, the frame its turn or its wings are at. Each piece
 * keeps its own phase, taken from when it was born. False once its life is over. Written into `out`, nothing allocated: it runs for every live body in every frame.
 */
export function bodyInto(out: BodyNow, p: AirPiece, spec: BodySpec, now: number): boolean {
  if (!pieceInto(out, p, spec, now)) return false;
  const t = (now - p.born) / 1000;
  const phase = (Math.abs(Math.floor(p.born)) % 997) / 997;
  if (spec.bob) out.y += spec.bob.amp * Math.sin((t * spec.bob.hz + phase) * Math.PI * 2);
  out.frame = 0;
  out.flip = false;
  if (spec.tumble) {
    const turn = TUMBLE[Math.floor(t * spec.tumble.hz + phase * 4) % 4]!;
    out.frame = turn[0];
    out.flip = turn[1];
  }
  out.wide = spec.flap ? spec.flap.min + (1 - spec.flap.min) * Math.abs(Math.cos((t * spec.flap.hz + phase) * Math.PI)) : 1;
  return true;
}

/** `bodyInto` into a fresh object, or undefined once the body's life is over (for the tests and the one-off reader). */
export function bodyAt(p: AirPiece, spec: BodySpec, now: number): BodyNow | undefined {
  const out = newBodyNow();
  return bodyInto(out, p, spec, now) ? out : undefined;
}

/** Where a piece is at `now`, written into `out` (nothing allocated), or false once its life is over. Never snapped to a grid: a medium moves by the screen's pixels. */
export function pieceInto(out: { x: number; y: number; alpha: number; scale: number }, p: AirPiece, spec: FlightSpec, now: number): boolean {
  const u = (now - p.born) / p.life;
  if (u < 0 || u >= 1) return false;
  const t = (now - p.born) / 1000;
  const half = (t * t) / 2;
  out.x = p.x + p.vx * t + (p.ax ?? 0) * half;
  out.y = p.y + p.vy * t + (spec.ay ?? 0) * half;
  out.alpha = across(spec.alpha, u);
  out.scale = (spec.size ?? 1) * (1 + ((spec.grow ?? 1) - 1) * u);
  return true;
}

/** Where a piece is at `now`, or undefined once its life is over. */
export function pieceAt(p: AirPiece, spec: FlightSpec, now: number): { x: number; y: number; alpha: number; scale: number } | undefined {
  const out = { x: 0, y: 0, alpha: 0, scale: 1 };
  return pieceInto(out, p, spec, now) ? out : undefined;
}

/**
 * The column of a painted piece's own picture under column `lx` of the frame drawn: a swaying frame is padded alike on both sides of the piece.
 * Undefined in the padding. (Its rows also shear by a few art px, which a soft light does not show.)
 */
export function pieceColumn(lx: number, frameWide: number, wide: number, flip: boolean): number | undefined {
  const c = (flip ? frameWide - 1 - lx : lx) - ((frameWide - wide) >> 1);
  return c >= 0 && c < wide ? c : undefined;
}

/** the share of the sun line's width a speck is born in, so its drift keeps it on the line */
const IN_SHAFT = 0.65;

/** A point along the sun's line: somewhere along its centre line (x1, y1)-(x2, y2), and to either side within `width`. */
export function shaftSpot(rng: () => number, [x1, y1, x2, y2]: readonly [number, number, number, number], width: number): [number, number] {
  const along = rng();
  const aside = (rng() - 0.5) * width * IN_SHAFT;
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  return [x1 + (x2 - x1) * along - ((y2 - y1) / len) * aside, y1 + (y2 - y1) * along + ((x2 - x1) / len) * aside];
}

/** Whether both ends of a piece's way lie off the shade (`shaded`): a corner of shade crossed on the way is no matter. */
export const bothEndsLit = (p: AirPiece, shaded: (x: number, y: number) => boolean): boolean => !shaded(p.x, p.y) && !shaded(p.x + (p.vx * p.life) / 1000, p.y + (p.vy * p.life) / 1000);

/** One kind's live pieces, in slots that are reused: one birth each `every` ms while it emits, never more than `cap` alive. */
export class AirFlight {
  readonly slots: (AirPiece | undefined)[] = [];
  private next = 0;

  constructor(
    private readonly spec: FlightSpec,
    public rate: SourceRate,
    private readonly rng: () => number,
    /** whether a piece just born may live, read once from its whole way: one that may not is not there; left out, all may */
    private readonly keep?: (p: AirPiece) => boolean,
  ) {}

  /** `spot` says where the next piece shows first, and with a third number the ground row of the source it rises from; none, and this turn gives no piece. A kind that stops emitting lets its pieces live out. */
  step(now: number, emitting: boolean, spot: () => readonly [number, number, number?] | undefined, drift = 0, riseScale = 1): void {
    this.sweep(now);
    if (!emitting || now < this.next || this.alive_ >= this.rate.cap) return;
    this.next = now + this.rate.every;
    const at = spot();
    if (at) this.put(this.free_, now, at, drift, riseScale);
  }

  /** `n` pieces at once, past the rate and the cap; with a `gap` (ms) each is born that much after the one before it. */
  burst(now: number, n: number, spot: () => readonly [number, number, number?], gap = 0): void {
    for (let i = 0; i < n; i++) {
      this.sweep(now);
      this.put(this.free_, now + i * gap, spot());
    }
  }

  /** Whether anything of this flight is still in the air. */
  alive(now: number): boolean {
    return this.slots.some((p) => p && now - p.born < p.life);
  }

  /** the first free slot (-1: none) and the count alive, left by the last `sweep` (fields, so a frame makes no result object) */
  private free_ = -1;
  private alive_ = 0;

  private sweep(now: number): void {
    let free = -1;
    let alive = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const p = this.slots[i];
      if (p && now - p.born < p.life) alive++;
      else {
        this.slots[i] = undefined;
        if (free < 0) free = i;
      }
    }
    this.free_ = free;
    this.alive_ = alive;
  }

  private put(free: number, now: number, [x, y, ground]: readonly [number, number, number?], drift?: number, riseScale?: number): void {
    const look = ground === undefined ? undefined : this.rate.look;
    const piece = ground === undefined ? birth(this.rng, this.spec, x, y, now, drift) : rise(this.rng, look ?? this.spec, x, look ? ground - look.lift[0] : y, ground, now, look ? (drift ?? 0) / 2 : drift, riseScale);
    if (look) piece.look = look;
    if (!this.keep || this.keep(piece)) this.slots[free < 0 ? this.slots.length : free] = piece;
  }
}
