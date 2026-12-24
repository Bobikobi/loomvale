/**
 * Still water, v10 (look lane, 14.11). The picture's own water is the base: the ground plate under it is lit by the engine's one light like the ground
 * beside it, so its hue and its hour are the world's by construction. The water layers only CHANGE it, with effects snapped to the painted land's grid:
 * a darks pass drawn by MULTIPLY (depth toward the middle, the dark tones of the streaks, the wet band
 * behind the foam and round what stands in the water: it can only take light off) and a lights pass drawn by ADD (the light tones of the streaks, the
 * broken foam, the sun's glints and its warm road: it can only put light on). Nothing replaces a pixel, so nothing is made up that the painting did
 * not draw, and no synthetic bed, tint table or reflection is laid over it (v9 did, and the middle went black).
 *
 * The streaks and the foam are carried along the gust (the table's wind, wind.ts: the one the trees and the grass use) and are read from a hash that has no period,
 * so nothing repeats and nothing restarts. The foam's coverage, its width and its breathing are the numbers of STILL below, taken from the references.
 */
import { DEFAULT_WIND } from './wind';
import { groundLightOf, waterHold, waterHoldTwilight, sparkleOf, warmthOf, type GroundLight } from './look';
import { burnOf } from './fogform';
import { SWEEP } from './painted-shine-core';
import { baseLumaPixels, fieldPixels, fillEdge, rampPixels, waterFieldOf, type Footprint, type WaterField } from './waterfield';
import { addMissedWater, fadeTone, growToShore, seamPixels, toneAtScene } from './waterseam';

/**
 * The side of one effect cell in scene px: one pixel of the plate, which is one art pixel of the painting. The screen's own number
 * (contact.ts PAINTED_SCREEN_PX_PER_ART_PX, 3 screen px to the art pixel) is another unit: taken for this one it made every cell 9 screen px.
 */
export const STILL_CELL = 1;

/** The numbers of the look, in art pixels and seconds. Each says where it was measured (numbers.md of the v10 drop). */
export type StillNumbers = {
  streak: { along: number; across: number; speed: number; dark: number; light: number; darkMul: number; lightAdd: number; fromShore: readonly [number, number] };
  depth: { drop: number; from: number; to: number; deep: number; lift: number; liftTo: number; turn: number; bands: number; pull: { to: number; k: number; max: number }; glare: { from: number; k: number; max: number } };
  /** `clear`: the plate's blue over its red (0 to 1) from which the foam shows at all, and from which it is whole: on murky shallows it stood as white crumbs in the middle of the sand's own colour */
  foam: { lo: number; hi: number; period: number; wave: number; cut: number; add: number; clear: readonly [number, number] };
  /** a small body (a pool, a stream) has no swell: the foam fades in over these strengths of the body (the ramp's green, 0 to 1: the valley's pool .10, its stream .13, its river and lake .70) */
  small: readonly [number, number];
  /** the dashes of light need water that moves: they fade in between the pool's strength, which has none, and the stream's, which keeps them */
  flow: readonly [number, number];
  wet: { width: number; mul: number; thing: number; thingMul: number };
  /** the light's dashes: cell length along the gust, share of cells lit, length range, drift in art px a second, strength, life period in seconds */
  dash: { cell: number; prob: number; minLen: number; maxLen: number; speed: number; add: number; period: number };
  /** the depth's patches: size in art px, drift in art px a second, the noise cut where the water is deeper, what the deeper part leaves of the light, the lift of the shallower part */
  patch: { scale: number; speed: number; cut: number; mul: number; lift: number; soft: number };
  /** where the effect cells start against the plate's pixels, in scene px: 0, so a cell's edge is a pixel's edge (1.333 until 05.12, which put every cell edge one screen px off the painting's) */
  grid: { x: number; y: number };
  /** the layer's work fades in over these texels from the bank */
  edge: readonly [number, number];
  /** what the foam and the dashes keep of their light in the dark: `k` where the ground light's mean is under `from`, all of it from `to` */
  night: { k: number; from: number; to: number };
  /** the shallows in the dark: see STILL.shore */
  shore: { lift: number; to: number; tint: readonly [number, number, number]; mix: number; clear: readonly [number, number]; line: number; edge: number; luma: readonly [number, number]; lineTo: readonly [number, number] };
  /** the darks never push the painting under this encoded brightness (0 to 1, after the hour's light): where it is already that dark they leave it */
  floor: number;
  /** the most the darks may take off at one pixel, in L* (the references' deepest step is 16.24): read from the painting's own brightness, the hour's light and the shade */
  maxStep: number;
};
export const STILL: StillNumbers = {
  /** the streaks: length along the gust, thickness across it, the drift in art px a second, and the tone cuts of the noise (3 tones) */
  streak: { along: 9, across: 1.6, speed: 2.5, dark: 0.32, light: 0.95, darkMul: 0.94, lightAdd: 0.0, fromShore: [1.5, 6] as const },
  /** the depth: how much of the picture's light the middle may lose at most, and the distance from the bank over which it does (the flat body of rounds 12 to 16, kept for `flatwater`).
   * Order v11, the ramp (waterfield.ts rampPixels): `deep` L* off at the deep end of a body of strength 1 (the owner's pond measures 5.4 shallow band to deepest decile, rampref.json), `lift` L* on in the
   * shallows (the bank's first `liftTo` art pixels fade it out: the references' shallow rim is the lightest), `turn` radians of blueward hue at the deep end (the pond's measures +7.5 degrees). */
  depth: { drop: 0.14, from: 2, to: 18, deep: 11.7, lift: 3.6, liftTo: 10, turn: 0.08,
    /** order v11b: the depth ramp's steps (3 before: `bands` equal steps of the ramp, edges dithered): a step of the ramp between two far apart bands read as a blotch (bar F7w) */
    bands: 4,
    /** order v11b: the water's hue family. A painted water bluer than the teal the owner's pond measures (HSV hue 173.6 deg) is pulled toward `to` degrees by `k` of the way (1 = all the way), at most `max` degrees;
     * water at or under `to` is left alone (the painting's own hue stays the base). */
    pull: { to: 172, k: 1, max: 14 },
    /** order v11b: the bright water of the high sun (uNoon, the sun's elevation: 0 at 17:30, 1 at 13:00) takes `k` of the L* it has above `from` off, at most `max` L* (the owner's pond at 13:00 is 5.3 L* lighter than the reference's; the evening is under `from` and untouched).
     * One shift for the whole body, so the depth ramp's shore-to-deep step (bar D1) does not move. */
    glare: { from: 42, k: 0.3, max: 3 } },
  /** the foam: width (breathing between lo and hi), the period of the breath, coverage noise cut, strength of the light it adds */
  foam: { lo: 0.9, hi: 2.1, period: 3.2, wave: 0.011, cut: 0.64, add: 0.4, clear: [0.02, 0.18] as const },
  small: [0.2, 0.5],
  flow: [0.105, 0.12],
  /** the wet band: its width behind the foam and round things, and what it leaves of the light */
  wet: { width: 2.2, mul: 0.93, thing: 2, thingMul: 0.93 },
  dash: { cell: 9, prob: 0.09, minLen: 2, maxLen: 6, speed: 1.2, add: 0.22, period: 6 },
  patch: { scale: 22, speed: 0.5, cut: 0.5, mul: 0.98, lift: 0.03, soft: 0.1 },
  grid: { x: 0, y: 0 },
  edge: [0.5, 2],
  night: { k: 0.22, from: 0.3, to: 0.6 },
  /** the night's shore (nightOf): the water's first `to` art px from the bank are `lift` L* lighter and turn to `tint` by `mix`, only where the painting is `clear` (its blue over its red, 0 to 1), so the light
   * ends in the shallows and not on wet sand. The wave the painter drew at the bank (its luma in `luma`, up to `lineTo` art px off) gets `line` L* more: THE number of a brighter or a darker line.
   * Where the water's field ends, across the painted wave, it gets `edge` at most: with 14 there the field's own steps showed as a torn edge. */
  shore: { lift: 11, to: 14, tint: [0.5, 1.02, 1.16], mix: 0.8, clear: [-0.16, 0.04], line: 7, edge: 7, luma: [0.62, 0.72], lineTo: [2, 5] },
  /** encoded brightness 0.126 is L* 12; the margin is for the light the estimate leaves out (normal map, a cast shadow) */
  floor: 0.19,
  maxStep: 11,
};

/**
 * The cut's dark outline lifted (after V5b, the east channel's vertical line, a painted outline 2 to 4 px wide at luma 0.2 against water at 0.33 to 0.5). The darks can only take light off, so the lights
 * pass adds back what the line lacks: a plate pixel under `hi` (encoded luma; fully lifted under `lo`), beside the seam band or in open water (`clear` art px from the shore and from any standing thing),
 * takes the mean of the plate round it (4 directions at each of `reach` px, pixels under `hi` left out), dimmed by the darks as the water there is. The pale rim the painter left 2 to 3 px off the line
 * (`rim` above the mean round it) is drawn down to that mean in the darks pass. The soft tone shift of the cut stays.
 */
export const OUTLINE_LIFT = { lo: 0.28, hi: 0.36, reach: [2, 5, 8], clear: 4, rim: 0.08, k: 1.0 } as const;

/** within this many texels of the bank the outline and the distances are read smoothly (the foam's widest reach and a texel) */
export const RIM = 5;

/**
 * TRIAL ONLY (trial/water-look, never lands). A water STATE: the look of a body of water as a row of numbers, drawn by the same two passes. `waterlook=<state>` in the page's
 * address draws every body with that state's numbers; `window.__waterLook` (the same shape) replaces them while the page runs, so one page shows any number of rows.
 * Colours are art colours (the plate's own space, before the hour's light and the grade); lengths are art pixels (the figure is 50 tall), speeds art pixels a second.
 * The colour is ONE ramp, shallows to middle to deep, cut into a few close tones; everything the body does (the bed's drop, basins, patches, the ripple net, a wave's back)
 * moves a cell along that ramp, so the water is drawn in its own few tones as a painter would.
 */
type V4 = readonly [number, number, number, number];
export type WaterState = {
  /** the ramp's light end (the shallows), and how much of the painting it covers at the bank (0 = the painter's shallows and bed show whole) */
  shal: V4;
  /** the ramp's middle, and the cover in open water */
  mid: V4;
  /** the ramp's dark end (the deep), and how many tones the ramp is cut into */
  deep: V4;
  /** from the bank: the cover rises between the first two; the bed drops from the shallows to the deep between the last two */
  depth: V4;
  /** where on the ramp the shallows sit and the deep (0 light, 1 dark); how far the patches tear the drop's line; the grain at a tone's edge, in tones */
  ramp: V4;
  /** basins (they stand still): their size and their step on the ramp; the fine mottle's step; the drift, art px a second */
  body: V4;
  /** patches (they ride the drift): their size along x and y, how crisp their edge is, their step on the ramp */
  patch: V4;
  /** the ripple net, thin lines that run ahead of the patches: a mesh's size along x and y, a line's width (0 to 1), its step on the ramp toward the light (below 0: dark lines) */
  net: V4;
  /** the net's own mottle on the ramp, how far its plane is bent, its speed against the drift's, how fast it changes shape */
  net2: V4;
  /** the light tone: a crest's colour; with a share above 0, mats of it lie on the patches' tops, ragged and grained (a swamp's scum) */
  top: V4;
  /** the shore: the foam's strength against today's; the lines that roll in to the bank: from how far, the distance between two, their speed (0 reach = none) */
  shore: V4;
  /** open-water waves (0 length = none), in ground units (an art px across the screen, half of one up it): the distance between two crests, their speed, the width of a strip of arcs, a foamed front's thickness */
  wave: V4;
  /** a wave's step on the ramp (a light back behind its front, half of it as a dark trough before), the back's length in wave lengths, the share of arcs that show on a light patch, the share of those that carry foam */
  swell: V4;
  /** the marks of light: their count against today's, how many times more on the patches' tops, the patch level that counts as a top, their brightness against today's */
  marks: V4;
  /** the drift's direction (0, 0 = the wind's), a rolling line's light, how much of the drift the grain rides (0 = it stands still) */
  flow: V4;
  /** how far the painting's own light and dark move a cell on the ramp, the plate brightness that counts as none, and the least and most it may do */
  grain: V4;
  /** rain's rings: the share of cells that carry one, a cell's size, a ring's widest radius, its life in seconds */
  rain: V4;
  /** the weave, thin wisps on a slant that ride the drift (step 0 = none; a row with it has no patches' look): a wisp's length and thickness, its step on the ramp, its slant in radians */
  weave: V4;
  /** the second set that crosses the first: length, thickness, slant; and the fine mottle's step */
  weave2: V4;
  /** a second tone at the first one's brightness that takes turns with it in wide soft fields, and how much of it */
  tint: V4;
  /** chains of small specks instead of the level dashes (0 = the dashes): the share of places that carry one, half its length, its slant, its light */
  chain: V4;
  /** the rolling line broken (0 = as before): a gap's length, the share of a stretch that shows, how far the line strays from the bank's own curve, the share of the bank that has a line at all */
  broke: V4;
  /** the lighter threads where two wisps meet: their step on the ramp; three spare */
  thread: V4;
  /** a river's current, where the land's flow map has one (G and B of the still base, 128 = still): its speed in the channel's middle, how long a mark is carried in seconds, how far the wisps are turned in it, its chains against the lake's (0 speed = none) */
  current: V4;
};
export const WATER_STATES: Readonly<Record<string, WaterState>> = {
  /** the valley's lake on a still day: the tones of the 25.10 frame (DECISIONS 2026-10-31) as today's noon shows them, the bed's drop near the bank as that frame has it, a body woven of thin slanting wisps in two near tones, a few chains of specks in groups, a shore line that breaks */
  calm: {
    shal: [0.426, 0.584, 0.542, 0.25], mid: [0.256, 0.451, 0.429, 1], deep: [0.127, 0.339, 0.345, 16], depth: [6, 22, 4, 11], ramp: [0.42, 0.75, 3, 1],
    body: [170, 0.04, 0.05, 2.2], patch: [52, 30, 8, 0.05], net: [14, 7, 0.24, 0], net2: [0, 5, 1.6, 0.11], top: [0.34, 0.6, 0.6, 0],
    shore: [1.2, 22, 10, 2], wave: [0, 0, 18, 1], swell: [0, 2, 0, 0], marks: [1.6, 1, 0.65, 3], flow: [0, 0, 0.9, 0], grain: [0.12, 0.38, 0.7, 1.6], rain: [0, 16, 5, 0.7],
    weave: [19, 3, 0.15, 0.42], weave2: [12, 2.5, -0.3, 0.16], tint: [0.258, 0.39, 0.412, 0.75], chain: [1, 8, 0.45, 1.6], broke: [37, 0.55, 5, 0.6], thread: [0.2, 0, 0, 0], current: [30, 5, 1.1, 1.6],
  },
  /** the same lake under a wind: a little deeper and bluer, a swell in trains, crests as arcs with foam on some, lines rolling in to the bank */
  waves: {
    shal: [0.4, 0.57, 0.57, 0.45], mid: [0.23, 0.43, 0.44, 1], deep: [0.115, 0.32, 0.345, 6], depth: [2, 12, 14, 40], ramp: [0.14, 0.62, 9, 0.7],
    body: [170, 0.14, 0.1, 5], patch: [64, 34, 8, 0.18], net: [16, 8, 0.22, 0.06], net2: [0.06, 5, 1.6, 0.14], top: [0.8, 0.92, 0.92, 0],
    shore: [1.3, 18, 9, 6], wave: [24, 9, 40, 1.2], swell: [0.4, 0.4, 0.9, 0.18], marks: [1.2, 6, 0.75, 2], flow: [1, 0.25, 0.8, 1], grain: [0.15, 0.38, 0.7, 1.6], rain: [0, 16, 5, 0.7],
    weave: [15, 3, 0, 0.42], weave2: [12, 2.5, -0.3, 0], tint: [0.28, 0.4, 0.4, 0], chain: [0, 8, 0.45, 1.6], broke: [0, 0.5, 5, 0.6], thread: [0, 0, 0, 0], current: [0, 5, 0, 1],
  },
  /** a stormy sea: slate and dark, a heavy swell, long foamed crests, rain rings; few marks (no sun) */
  storm: {
    shal: [0.4, 0.49, 0.5, 0.6], mid: [0.27, 0.37, 0.38, 1], deep: [0.15, 0.24, 0.26, 6], depth: [2, 10, 10, 30], ramp: [0.2, 0.66, 10, 1],
    body: [150, 0.16, 0.14, 9], patch: [80, 40, 6, 0.2], net: [18, 9, 0.24, 0.06], net2: [0.08, 6, 1.6, 0.2], top: [0.8, 0.86, 0.88, 0],
    shore: [1.6, 18, 10, 10], wave: [44, 16, 84, 2.4], swell: [0.6, 0.4, 0.65, 0.6], marks: [0.3, 5, 0.7, 1.5], flow: [1, 0.2, 1, 1], grain: [0.2, 0.38, 0.7, 1.6], rain: [0.55, 16, 5, 0.7],
    weave: [15, 3, 0, 0.42], weave2: [12, 2.5, -0.3, 0], tint: [0.28, 0.4, 0.4, 0], chain: [0, 8, 0.45, 1.6], broke: [0, 0.5, 5, 0.6], thread: [0, 0, 0, 0], current: [0, 5, 0, 1],
  },
  /** a swamp: olive murk that hides the bed at once, almost still, ragged mats of scum on the patches' tops, no foam, hardly a mark */
  swamp: {
    shal: [0.42, 0.4, 0.21, 0.85], mid: [0.3, 0.3, 0.145, 1], deep: [0.18, 0.2, 0.12, 5], depth: [1, 6, 8, 24], ramp: [0.25, 0.62, 5, 0.8],
    body: [110, 0.1, 0.12, 0.35], patch: [56, 34, 7, 0.1], net: [14, 7, 0.22, 0], net2: [0.1, 5, 1.6, 0.05], top: [0.43, 0.43, 0.22, 0.24],
    shore: [0, 0, 9, 0], wave: [0, 0, 18, 1], swell: [0, 2, 0, 0], marks: [0.15, 5, 0.72, 1], flow: [0, 0, 0, 1], grain: [0.4, 0.38, 0.7, 1.6], rain: [0, 16, 5, 0.7],
    weave: [15, 3, 0, 0.42], weave2: [12, 2.5, -0.3, 0], tint: [0.28, 0.4, 0.4, 0], chain: [0, 8, 0.45, 1.6], broke: [0, 0.5, 5, 0.6], thread: [0, 0, 0, 0], current: [0, 5, 0, 1],
  },
  /** two probes of the trial, never a look: the calm ramp and a grey ramp as flat tones by the bank's distance, to read what the hour's light and the grade make of a colour */
  probe: {
    shal: [0.426, 0.584, 0.542, 1], mid: [0.256, 0.451, 0.429, 1], deep: [0.127, 0.339, 0.345, 6], depth: [0.1, 0.2, 0, 150], ramp: [0, 1, 0, 0],
    body: [170, 0, 0, 0], patch: [52, 30, 8, 0], net: [14, 7, 0.24, 0], net2: [0, 5, 1.6, 0], top: [0.34, 0.6, 0.6, 0],
    shore: [0, 0, 9, 0], wave: [0, 0, 18, 1], swell: [0, 2, 0, 0], marks: [0, 5, 0.72, 1], flow: [0, 0, 0, 0], grain: [0, 0.38, 0.7, 1.6], rain: [0, 16, 5, 0.7],
    weave: [15, 3, 0, 0.42], weave2: [12, 2.5, -0.3, 0], tint: [0.28, 0.4, 0.4, 0], chain: [0, 8, 0.45, 1.6], broke: [0, 0.5, 5, 0.6], thread: [0, 0, 0, 0], current: [0, 5, 0, 1],
  },
  grey: {
    shal: [0.9, 0.9, 0.9, 1], mid: [0.5, 0.5, 0.5, 1], deep: [0.1, 0.1, 0.1, 8], depth: [0.1, 0.2, 0, 150], ramp: [0, 1, 0, 0],
    body: [170, 0, 0, 0], patch: [52, 30, 8, 0], net: [14, 7, 0.24, 0], net2: [0, 5, 1.6, 0], top: [0.5, 0.5, 0.5, 0],
    shore: [0, 0, 9, 0], wave: [0, 0, 18, 1], swell: [0, 2, 0, 0], marks: [0, 5, 0.72, 1], flow: [0, 0, 0, 0], grain: [0, 0.38, 0.7, 1.6], rain: [0, 16, 5, 0.7],
    weave: [15, 3, 0, 0.42], weave2: [12, 2.5, -0.3, 0], tint: [0.28, 0.4, 0.4, 0], chain: [0, 8, 0.45, 1.6], broke: [0, 0.5, 5, 0.6], thread: [0, 0, 0, 0], current: [0, 5, 0, 1],
  },
};

const LOOK = typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('waterlook') ?? '');
/** whether this page draws the water from a state */
export const STATE_ON = Object.prototype.hasOwnProperty.call(WATER_STATES, LOOK);
/** the state's numbers now: the page's own row, or the one a look at the page put in its place */
export function waterStateNow(): WaterState {
  return (globalThis as unknown as { __waterLook?: WaterState }).__waterLook ?? WATER_STATES[LOOK]!;
}
export const STATE_UNIFORMS = ['shal', 'mid', 'deep', 'depth', 'ramp', 'body', 'patch', 'net', 'net2', 'top', 'shore', 'wave', 'swell', 'marks', 'flow', 'grain', 'rain', 'weave', 'weave2', 'tint', 'chain', 'broke', 'thread', 'current'] as const;
const uName = (k: string): string => `uW${k[0]!.toUpperCase()}${k.slice(1)}`;
export const stateUniformName = uName;

/** the fragment shader of both passes; `uPass` 0 writes the darks (a multiplier), 1 the lights (an addend) */
export function stillFs(S: StillNumbers): string {
  const DARK = `    // round 16: what stands in the water does not light a ring round it. The depth counted things like the bank, so the open water was darkened and the water within 16 art px of a rock was not: that was the ring.
    // Things now count at 1.7 times their distance and for a third of it, the shore as before; on the shadow side the thing counts as the shore, so the ring is broken there
    float ringK = mix(0.65, 1.0, smoothstep(0.1, 0.6, shade));
    float depth = (1.0 - uRamp) * ${S.depth.drop.toFixed(3)} * mix(smoothstep(${S.depth.from.toFixed(1)}, ${S.depth.to.toFixed(1)}, min(dS, dT * 1.7)), smoothstep(${S.depth.from.toFixed(1)}, ${S.depth.to.toFixed(1)}, dS), ringK);
    float m = 1.0 - depth;
    m *= 1.0 - (1.0 - ${S.streak.darkMul.toFixed(2)}) * darkS;
    m *= 1.0 - (1.0 - ${S.patch.mul.toFixed(2)}) * deepP;
    m *= 1.0 - (1.0 - ${S.wet.mul.toFixed(2)}) * wetS * (1.0 - foam);
    m *= 1.0 - (1.0 - ${S.wet.thingMul.toFixed(2)}) * wetT;
    // never into the dark: the painting's own brightness here, times the hour's light, is the most the darks may take off
    float lit = texture2D(uBase, uvA).r * toneY * (uLight.x + uLight.y + uLight.z) / 3.0 * dim;
    m = max(m, min(1.0, ${S.floor.toFixed(3)} / max(lit, 0.001)));
    // and never a step deeper than maxStep in L*: with the lightness of this pixel as L = 116 * Y^(1/3) - 16 and Y = lit^2.2, the darks scale Y by m^2.2
    float lcube = 116.0 * pow(max(lit, 0.001), 2.2 / 3.0);
    if (rip < 0.0) m *= max(pow(max(1.0 + rip / lcR, 0.0), 3.0 / 2.2), min(1.0, ${S.floor.toFixed(3)} / max(lit, 0.001))); // darker ripples keep the floor
    if (uRamp > 0.5) {
      // order v11: depth by geometry only (uBody: R the depth 0..1 from the bank to the body's own reach, G its strength, waterfield.ts rampPixels), in three bands with dithered edges.
      // The deep end takes deep x strength L* off the light and turns the hue a little toward blue; the shallows are lifted in the lights pass. The streaks' and patches' darks keep the shipped step cap, the depth is added to them.
      vec4 bd = texture2D(uBody, uvA);
      float dk = floor(bd.r * ${S.depth.bands.toFixed(1)} + 0.5 + (fract(52.9829189 * fract(dot(a, vec2(0.06711056, 0.00583715)))) - 0.5) * 0.5) / ${S.depth.bands.toFixed(1)};
      float deepL = ${S.depth.deep.toFixed(2)} * (0.5 + bd.g) * dk;
      vec3 p0 = texture2D(uPlate, utc).rgb; // the pixel's own colour, not its art cell's centre: a cell on a cut holds two tones, and the one tone's turn laid on the other draws a line
      vec3 pc = p0 * texture2D(uTone, utc).rgb; // the seam band (waterseam.ts): the light water takes the dark tone's colour toward the cut (it can only take light off); the depth's turn and drop then run on that colour, as they do on the dark water beside it
      vec3 tc = pc;
      float hh = degrees(atan(1.7320508 * (pc.g - pc.b), 2.0 * pc.r - pc.g - pc.b));
      hh += hh < 0.0 ? 360.0 : 0.0;
      float pull = radians(clamp(${S.depth.pull.k.toFixed(2)} * (hh - ${S.depth.pull.to.toFixed(1)}), 0.0, ${S.depth.pull.max.toFixed(1)}));
      float th = ${S.depth.turn.toFixed(3)} * dk - pull;
      vec3 nn = vec3(0.57735);
      tc = tc * cos(th) + cross(nn, tc) * sin(th) + nn * dot(nn, tc) * (1.0 - cos(th));
      tc *= pow(dot(pow(pc, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)) / max(dot(pow(max(tc, vec3(0.0)), vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)), 0.00001), 1.0 / 2.2); // the turn keeps the luminance (linear light, so L* stays)
      float glareL = uNoon * clamp(${S.depth.glare.k.toFixed(2)} * (lcube - ${S.depth.glare.from.toFixed(1)}), 0.0, ${S.depth.glare.max.toFixed(1)});
      vec3 rc = max(tc, vec3(0.0)) / max(p0, vec3(0.004)) * pow(max(1.0 - (deepL + glareL) / lcube, 0.0), 3.0 / 2.2);
      darkOut = max(vec3(max(m, pow(max(1.0 - ${S.maxStep.toFixed(1)} / lcube, 0.0), 3.0 / 2.2))) * rc, vec3(min(1.0, ${S.floor.toFixed(3)} / max(lit, 0.001))) * texture2D(uTone, utc).rgb) * uHold; // the floor is of the painting's own colour: the seam band's tone is a dark water that already keeps it
    } else {
    m = max(m, pow(max(1.0 - ${S.maxStep.toFixed(1)} / lcube, 0.0), 3.0 / 2.2));
    darkOut = vec3(m) * uHold;
    }
    darkOut = mix(vec3(1.0), darkOut, soft);`;
  return `
#pragma phaserTemplate(shaderName)
precision highp float;
uniform sampler2D uField;
uniform sampler2D uShade;
uniform sampler2D uBase;
uniform sampler2D uBody;
uniform sampler2D uPlate;
uniform sampler2D uTone; // waterseam.ts: the share of the painting's colour the water keeps, per scene pixel (1 everywhere unless two painted tones meet on a hard cut)
uniform float uRamp;
uniform float uNoon; // 0 below sun elevation .5, 1 from .75 (fogform.ts burnOf): the high sun's glare on the bright water
uniform vec2 uSize;
uniform vec2 uGrid;
uniform float uFieldCell; // scene pixels per baked texel
uniform float uArt; // scene pixels per effect cell
uniform float uTime;
uniform float uPass;
uniform vec2 uWind;
uniform vec3 uLight;
uniform float uNightK;
uniform vec3 uHold; // look.ts waterHold: the excess of the night's colour taken back off the water (1 by day)
uniform vec3 uSun;
uniform vec2 uL;
uniform float uSparkle;
uniform float uDash;
uniform float uDashView;
uniform float uWarm;
uniform float uLane;
uniform float uDark;
uniform float uMarks; // uDark without the old specks' switch: where the marks follow the lane and the shore
uniform float uFade;
uniform vec4 uUnit; // the quad's share of the scene in the shader's uv (x, y, w, h; y counted up from the scene's bottom edge): (0, 0, 1, 1) for the whole scene; a streamed land draws one quad per unit (V5b), its plate and tone the unit's own
varying vec2 outTexCoord;
uniform vec4 uRect; // the quad's own part of its unit in the unit's texture coordinate (x, y, w, h, y up): (0, 0, 1, 1) for a quad over the whole unit; a unit's water is drawn as a few tight rectangles of it (water-rects.ts), each reading the unit's plate, tone and shadows at its own place
const float TAU = 6.2831853;
vec2 unitUv(vec2 s) { return clamp((s - uUnit.xy) / uUnit.zw, 0.0, 1.0); }
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// round 14 (switch darkmarks): ripples on dark water, signed L* step (asked 4 to 10, about 3 to 7 comes out on the dark water) of horizontal bands 1 to 3 rows thick; about one row in seven starts one, cut into pieces 15 to 54 long that drift with the gust
// round 15: a piece is 2 to 4 segments (gaps 2 to 6 art px), each fading in and out over its outer third; three in ten pieces step one row up or down once or twice along their length; three neighbouring tones, dithered by art pixel; strength asked 10 to 19 (was 4 to 10: the fades and gaps take about half the marked pixels), short segments (under 9 px) held to 11 so they do not read as specks
float ripSeg(vec2 a, vec2 W, float t, float yy, float d) {
  float x = a.x - W.x * t * 0.4 + 64.0 * hash(vec2(yy, 47.1));
  float cx = floor(x / 64.0);
  vec2 c = vec2(cx, yy);
  float len = 15.0 + floor(hash(c + 5.3) * 40.0);
  float p = x - cx * 64.0 - floor(hash(c + 11.7) * (65.0 - len));
  if (hash(c + 2.9) >= 0.85 || p < 0.0 || p >= len) return 0.0;
  float sg = hash(c + 6.1) < 0.5 ? -1.0 : 1.0;
  if ((hash(c + 4.4) < 0.3 ? sg * (step(len * (0.2 + 0.6 * hash(c + 3.3)), p) - (hash(c + 9.4) < 0.6 ? step(len * (0.2 + 0.6 * hash(c + 8.8)), p) : 0.0)) : 0.0) != d) return 0.0;
  float n = min(2.0 + floor(hash(c + 13.1) * hash(c + 13.7) * 3.0), floor(len / 7.0));
  float gap = min(2.0 + floor(hash(c + 17.3) * hash(c + 17.9) * hash(c + 18.3) * 5.0), floor((len - 5.0 * n) / (n - 1.0)));
  float sl = (len - gap * (n - 1.0)) / n;
  float q = p - floor(p / (sl + gap)) * (sl + gap);
  if (q >= sl) return 0.0;
  float tone = floor(clamp(3.0 * hash(vec2(floor(x / 5.0), yy + cx * 7.0)) + (hash(vec2(floor(x), yy + cx)) - 0.5) * 0.8, 0.0, 2.999));
  return min(10.0 + 9.0 * hash(c + 23.7), sl < 9.0 ? 11.0 : 16.0) * (0.85 + 0.075 * tone) * pow(clamp((min(q, sl - 1.0 - q) + 0.3) / (sl / 3.0), 0.0, 1.0), 1.5) * (hash(c + 31.1) < 0.5 ? -1.0 : 1.0);
}
float ripple(vec2 a, float t, vec2 W) {
  float r = 0.0;
  for (int k = 0; k < 3; k++) for (int d = -1; d <= 1; d++) {
    float yy = a.y - float(k) - float(d);
    if (hash(vec2(yy, 41.3)) < 0.15 && float(k) < 1.0 + step(0.7, hash(vec2(yy, 43.9)))) r += ripSeg(a, W, t, yy, float(d));
  }
  return clamp(r, -16.0, 16.0);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float bspline(float o, float t) {
  // the cubic B-spline's weight of the texel at offset o (-1, 0, 1, 2) from the cell's lower texel, t in [0, 1)
  if (o < -0.5) return (1.0 - t) * (1.0 - t) * (1.0 - t) / 6.0;
  if (o < 0.5) return (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0;
  if (o < 1.5) return (-3.0 * t * t * t + 3.0 * t * t + 3.0 * t + 1.0) / 6.0;
  return t * t * t / 6.0;
}
${STATE_ON ? STATE_UNIFORMS.map((k) => `uniform vec4 ${uName(k)};`).join('\n') : ''}
${STATE_ON ? `// the weave at a place: two sets of thin wisps that cross on a slant and a fine mottle (x, y, z); p rides the drift, q a little against it, both turned by an angle
vec3 weave(vec2 p, vec2 q, float turn, float bend, float t) {
  vec3 n = vec3(0.5);
  if (uNightK < 1.0) {
    vec2 c1 = vec2(cos(uWWeave.w + turn), sin(uWWeave.w + turn));
    vec2 v1 = vec2(dot(p, c1), p.y * c1.x - p.x * c1.y);
    v1.y += 2.2 * sin(v1.x / uWWeave.x * 1.7 + 1.5 * TAU * bend);
    n.x = vnoise(v1 / uWWeave.xy + vec2(11.3, 5.9 + 0.10 * t));
    vec2 c2 = vec2(cos(uWWeave2.z + turn), sin(uWWeave2.z + turn));
    vec2 v2 = vec2(dot(q, c2), q.y * c2.x - q.x * c2.y);
    v2.y += 1.8 * sin(v2.x / uWWeave2.x * 1.9 + 1.1 * TAU * bend + 2.0);
    n.y = vnoise(v2 / uWWeave2.xy + vec2(37.1, 21.7 - 0.08 * t));
  }
  n.z = vnoise(p / vec2(2.1, 1.5) + vec2(3.3, 8.1));
  return n;
}
` : ''}void main () {
  vec2 utc = uRect.xy + outTexCoord * uRect.zw; // the unit's texture coordinate of this pixel (outTexCoord itself for a quad over the whole unit)
  vec2 offset = vec2(${S.grid.x.toFixed(3)}, ${S.grid.y.toFixed(3)});
  vec2 a = floor(((uUnit.xy + utc * uUnit.zw) * uSize + offset) / uArt);
  vec2 centre = (a + 0.5) * uArt;
  // Resolve the existing bake at the centre of each effect cell. The two grids share an origin.
  vec2 uvA = (floor(centre / uFieldCell) + 0.5) / uGrid;
  vec2 uvCell = unitUv((centre - offset) / uSize);
  vec4 fd = texture2D(uField, uvA);
  float ident = uPass < 0.5 ? 1.0 : 0.0;
  // at the waterline the outline is the 0.5 level of the water's coverage taken smoothly over the texels round the cell (a cubic B-spline over 4 x 4), so a stair of blocks
  // reads as the slope it stands for; the distances are the water texels' own, weighted the same way (a corner the stair cut off takes its nearest water texel's). Away from the bank a texel speaks for itself
  vec2 pf = centre / uFieldCell - 0.5;
  vec2 pi = floor(pf);
  vec2 ff = pf - pi;
  bool rim = fd.a >= 0.5 ? fd.b * 255.0 / 4.0 < ${RIM.toFixed(1)}
    : max(max(texture2D(uField, (pi + vec2(0.5, 0.5)) / uGrid).a, texture2D(uField, (pi + vec2(1.5, 0.5)) / uGrid).a), max(texture2D(uField, (pi + vec2(0.5, 1.5)) / uGrid).a, texture2D(uField, (pi + 1.5) / uGrid).a)) >= 0.5;
  if (rim) {
    float cov = 0.0;
    vec4 acc = vec4(0.0);
    float top = -1.0;
    for (int k = 0; k < 16; k++) {
      float kx = mod(float(k), 4.0) - 1.0;
      float ky = floor(float(k) / 4.0) - 1.0;
      float wk = bspline(kx, ff.x) * bspline(ky, ff.y);
      vec2 uvk = (pi + vec2(kx, ky) + 0.5) / uGrid;
      vec4 ck = texture2D(uField, uvk);
      if (ck.a >= 0.5) {
        cov += wk;
        acc += wk * ck;
        if (wk > top) { top = wk; uvA = uvk; }
      }
    }
    if (cov < 0.5) { gl_FragColor = vec4(vec3(ident), 1.0); return; }
    fd = acc / cov;
  } else if (fd.a < 0.5) { gl_FragColor = vec4(vec3(ident), 1.0); return; }
  float dS = fd.r * 255.0 / 4.0;
  float dT = fd.g * 255.0 / 4.0;
  float dA = fd.b * 255.0 / 4.0;
  float soft = smoothstep(${S.edge[0].toFixed(1)}, ${S.edge[1].toFixed(1)}, dS); // what the layer does fades out to the painting's own colour at the bank, so its outline draws no line
  float hour = mix(${S.night.k.toFixed(2)}, 1.0, smoothstep(${S.night.from.toFixed(2)}, ${S.night.to.toFixed(2)}, (uLight.x + uLight.y + uLight.z) / 3.0)); // the foam and the dashes give back less light than the water's own share once the day is gone
  float t = uTime;
  vec2 W = uWind;
  vec2 X = vec2(-W.y, W.x);
  float u = dot(a, W);
  float v = dot(a, X);
${STATE_ON ? `  // a state has no streaks: its body is the patches and the basins below
  float sMid = smoothstep(${S.streak.fromShore[0].toFixed(1)}, ${S.streak.fromShore[1].toFixed(1)}, dA);
  float darkS = 0.0;
  float lightS = 0.0;
` : `  // streaks: two noises long along the gust and thin across it, each carried by the gust, cut into three tones; weaker toward the bank, where the foam is
  float n1 = vnoise(vec2(u / ${S.streak.along.toFixed(1)} - t * ${(S.streak.speed / S.streak.along).toFixed(4)}, v / ${S.streak.across.toFixed(2)}) + 17.3);
  float n2 = vnoise(vec2(u / ${(S.streak.along * 0.55).toFixed(2)} - t * ${((S.streak.speed * 1.7) / (S.streak.along * 0.55)).toFixed(4)}, v / ${(S.streak.across * 0.6).toFixed(2)}) + 91.7);
  float n = 0.62 * n1 + 0.38 * n2;
  float sMid = smoothstep(${S.streak.fromShore[0].toFixed(1)}, ${S.streak.fromShore[1].toFixed(1)}, dA);
  float darkS = (n < ${S.streak.dark.toFixed(2)} ? 1.0 : 0.0) * sMid;
  float lightS = (n > ${S.streak.light.toFixed(2)} ? 1.0 : 0.0) * sMid;
`}  // foam: the width breathes on a swell that rolls along the shore; broken by a noise along it
  float swell = 0.5 + 0.5 * sin(TAU * (t / ${S.foam.period.toFixed(2)} + dot(a, vec2(1.0, 0.8)) * ${S.foam.wave.toFixed(4)}));
  float width = ${S.foam.lo.toFixed(2)} + ${(S.foam.hi - S.foam.lo).toFixed(2)} * swell;
  // a coarse noise places the patches and a fine one tears them; the edges are soft and cut into three tones, so a patch is not a block
  float nf = 0.6 * vnoise(a * 0.42 + vec2(0.0, t * 0.11) + 5.1) + 0.4 * vnoise(a * 0.95 + vec2(31.0, t * 0.17));
  float foam = (1.0 - smoothstep(width - 0.2, width + 1.0, dS)) * smoothstep(${S.foam.cut.toFixed(2)} - 0.08, ${S.foam.cut.toFixed(2)} + 0.08, nf + 0.1 * (swell - 0.5));
  foam = floor(foam * 3.0 + 0.5) / 3.0;
  float strength = uRamp > 0.5 ? texture2D(uBody, uvA).g : 1.0;
  float open = smoothstep(${S.small[0].toFixed(2)}, ${S.small[1].toFixed(2)}, strength); // on a narrow bank the foam reads as crumbs
  float flow = smoothstep(${S.flow[0].toFixed(3)}, ${S.flow[1].toFixed(3)}, strength);
  foam *= open;
  float wetS = (dS > width && dS <= width + ${S.wet.width.toFixed(1)}) ? 1.0 : 0.0;
  float wetT = 1.0 - smoothstep(${(S.wet.thing - 1).toFixed(1)}, ${(S.wet.thing + 1.5).toFixed(1)}, dT); // round 16: the wet band round a thing fades over 2.5 art px instead of ending on a step
${STATE_ON ? `  float deepP = 0.0;
  float liftP = 0.0;
` : `  // patches: slow broad noise cut into steps, carried by the gust; the deeper part takes a little light off, the shallower part gives a little back
  float np = vnoise(a / ${S.patch.scale.toFixed(1)} - W * t * ${(S.patch.speed / S.patch.scale).toFixed(4)} + 41.7);
  // order v11b: the patch edge is a soft step (width soft of the noise), not a cut: a cut patch of 22 art px reads as a dark blotch at midday (bar F7w)
  float deepP = smoothstep(${S.patch.cut.toFixed(2)} - ${S.patch.soft.toFixed(2)}, ${S.patch.cut.toFixed(2)} + ${S.patch.soft.toFixed(2)}, np) * sMid;
  float liftP = (1.0 - smoothstep(${(S.patch.cut - 0.28).toFixed(2)} - ${S.patch.soft.toFixed(2)}, ${(S.patch.cut - 0.28).toFixed(2)} + ${S.patch.soft.toFixed(2)}, np)) * sMid;
`}  // dashes: one art pixel thick, horizontal, 2 to ${S.dash.maxLen} long, drifting with the gust and each on its own slow life
  // round 12 (switch sunlane, uLane 0 = today): at a low sun the dashes crowd into a lane along the sun's screen direction, about the same count (the lane takes up to 1.8 times, the rest 0.1)
  vec2 pnL = (a * uArt - 0.5 * uSize) / uSize.y * vec2(1.0, -1.0); // the quad's y runs up: the sun's screen direction (y down, as the world gives it) needs the flip
  vec2 LsL = normalize(uL);
  float inLane = 1.0 - smoothstep(0.14, 0.22, abs(pnL.x * LsL.y - pnL.y * LsL.x));
  float laneK = 1.0 + uLane * (inLane * 0.8 - (1.0 - inLane) * 0.9);
  // round 13 (switch darkmarks, uMarks 0 = today): bright marks live in the sun's lane (12 art px either side of the line) and at the shore; open water darker than L* 35 gets none
  float perpA = pnL.x * LsL.y - pnL.y * LsL.x;
  float laneD = 1.0 - smoothstep(10.0, 16.0, abs(perpA) * uSize.y / uArt);
  // the painting's brightness here as the seam band leaves it (waterseam.ts): the light water drawn down to the dark tone is judged, for its floor and its depth, as the dark water it now is
  vec3 tone0 = texture2D(uTone, utc).rgb;
  float toneY = dot(tone0, vec3(0.2126, 0.7152, 0.0722));
  float litD = texture2D(uBase, uvA).r * toneY * (uLight.x + uLight.y + uLight.z) / 3.0;
  float markK = mix(1.0, max(max(laneD, 1.0 - smoothstep(4.0, 8.0, dA)), 0.2${STATE_ON ? '' : ' * smoothstep(0.30, 0.40, litD)'}), uMarks); // round 14: open bright water keeps a fifth of the marks, the lane and the edges all of them
${STATE_ON ? `  // THE STATE (trial, version 10): the water's own colour as one ramp of close tones, from the row of numbers in the uW uniforms. Every length of a row is in art px
  // the cover comes first: it is all the darks' pass takes of the state. Under a whole cover nothing of the painting shows, and that pass has nothing to say
  float wGs = hash(a + 5.9);
  // the bank's distance in art px; beyond the smooth rim the field is one texel to 4 art px, so its steps are grained
  float wDS = (dS + (wGs - 0.5) * 1.2 * smoothstep(${(RIM - 1).toFixed(1)}, ${(RIM + 1).toFixed(1)}, dA)) * uFieldCell / uArt;
  vec3 wOwn = texture2D(uPlate, uvCell).rgb;
  // the cover: low at the bank where the painter drew a warm bed under shallow water, whole over painted blue water; stippled, never a soft blend
  float wCv = mix(uWShal.a, uWMid.a, smoothstep(uWDepth.x, uWDepth.y, wDS));
  wCv = mix(max(wCv, uWMid.a * smoothstep(0.0, uWDepth.x + 4.0, wDS)), wCv, smoothstep(-0.02, 0.10, wOwn.r - wOwn.b));
  float wCover = clamp(floor(wCv * 4.0 + fract(wGs * 5.3 + 0.31)) / 4.0, 0.0, 1.0) * smoothstep(0.0, 0.75, dS) * (1.0 - uNightK); // by night the approved shore stays as it is
  if (uPass < 0.5 && wCover >= 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 wWd = dot(uWFlow.xy, uWFlow.xy) > 0.0001 ? normalize(uWFlow.xy) : normalize(W);
  vec2 wXd = vec2(-wWd.y, wWd.x);
  vec2 wDrift = wWd * uWBody.w * t;
  // the current here: read between the flow map's cells, so a wisp is not cut at their edges
  vec2 wVel = vec2(0.0);
  float wK = 0.0;
  float wPhase = 0.0;
  if (uPass > 0.5 && uWCurrent.x > 0.0) {
    vec2 wG0 = mix(texture2D(uBase, (pi + vec2(0.5, 0.5)) / uGrid).gb, texture2D(uBase, (pi + vec2(1.5, 0.5)) / uGrid).gb, ff.x);
    vec2 wGt = mix(texture2D(uBase, (pi + vec2(0.5, 1.5)) / uGrid).gb, texture2D(uBase, (pi + vec2(1.5, 1.5)) / uGrid).gb, ff.x);
    vec2 wGv = mix(wG0, wGt, ff.y);
    if (wGv.x + wGv.y > 0.2) wVel = (wGv * 255.0 - 128.0) / 100.0 * vec2(1.0, -1.0);
    wK = smoothstep(0.08, 0.28, length(wVel));
    wVel *= uWCurrent.x;
    wPhase = t / uWCurrent.y + 0.22 * sin(a.x / 71.0 + 1.3) + 0.25 * sin(a.y / 97.0 + 0.4); // the copies are not renewed everywhere at once
  }
  float wGather = 0.0;
  float wCrest = 0.0;
  float wCap = 0.0;
  float wBas = 0.5;
  vec3 wCol = vec3(0.0);
  if (uPass > 0.5) { // the body, the shore line and the marks are the lights' pass's alone
  // grain: white noise per art px and per two; the one in the tones rides the drift in whole art px, the one at the bank stands still
  vec2 wGa = a - floor(wDrift * uWFlow.w + 0.5);
  float wG = 0.6 * hash(wGa + 3.7) + 0.4 * hash(floor(wGa * 0.5) + 9.1);
  float wG3 = fract(wG * 7.9 + 0.17);
  // basins: the body's own deeps and shoals, two bent sines that stand still (no lookup)
  float wBasin = 0.5 + 0.25 * (sin(TAU * dot(a, vec2(0.83, 0.56)) / uWBody.x + 1.3) + sin(TAU * dot(a, vec2(-0.42, 0.91)) / (uWBody.x * 0.61) + 4.1 + 1.9 * sin(TAU * dot(a, vec2(0.3, 0.2)) / uWBody.x)));
  wBas = wBasin;
  // patches: one lookup that rides the drift, cut near its middle into a crisp light side and dark side
  vec2 wPa = a - wDrift;
  float wPn = vnoise(wPa / uWPatch.xy + 61.3 + 1.7 * vec2(wBasin, -wBasin));
  // the ripple net: the ridge of a second, small lookup on a bent plane; it runs ahead of the patches and changes shape slowly; a row without a net reads nothing
  float wM = 0.5;
  if (uWNet2.x > 0.0 || uWNet.w > 0.0) {
    vec2 wQ = a - wDrift * uWNet2.z;
    vec2 wQ2 = vec2(wQ.x + 0.45 * wQ.y + uWNet2.y * sin(TAU * wQ.y / (uWNet.y * 3.7) + 2.0 * TAU * wPn), wQ.y + 0.5 * uWNet2.y * sin(TAU * wQ.x / (uWNet.x * 2.9) + 1.3));
    wM = vnoise(wQ2 / uWNet.xy + vec2(7.7, 3.3 + uWNet2.w * t));
  }
  float wRidge = smoothstep(1.0 - uWNet.z, 1.0, 1.0 - abs(2.0 * wM - 1.0));
  float wKind = min(1.0, strength / 0.7); // a lake or a river has the whole drop; a stream or a pool stays shallow
  float wIn = smoothstep(0.0, uWDepth.y, wDS);
  float wDrop = smoothstep(uWDepth.z, uWDepth.w, wDS - uWRamp.z * (2.0 * wPn - 1.0)) * wKind; // a light patch is a shoal: the drop comes later under it
  float wZ = mix(uWRamp.x, uWRamp.y, wDrop)
    + (uWNet2.x * (2.0 * wM - 1.0) - uWNet.w * wRidge + uWBody.y * (2.0 * wBasin - 1.0) - uWPatch.w * clamp((wPn - 0.5) * uWPatch.z, -0.5, 0.5) + uWBody.z * (2.0 * nf - 1.0)) * wIn
    - uWGrain.x * (clamp(dot(wOwn, vec3(0.2126, 0.7152, 0.0722)) / uWGrain.y, uWGrain.z, uWGrain.w) - 1.0);
  // the weave: two sets of thin wisps that cross on a slant, one with the drift and one a little against it, and a fine mottle; three small lookups
  float wN2 = 0.5;
  float wN3 = 0.5;
  if (uWWeave.z > 0.0) {
    // in a current the wisps are carried along it: two copies half a cycle apart, each let go before the river's bends pull it out of shape, on a fresh place each time
    vec3 wN = vec3(0.5);
    if (wK < 1.0) wN = weave(a - wDrift, a + 0.35 * wDrift, 0.0, wPn, t);
    if (wK > 0.0) {
      vec2 wPq = fract(vec2(wPhase, wPhase + 0.5));
      vec2 wIq = floor(vec2(wPhase, wPhase + 0.5));
      vec2 wWq = 1.0 - abs(2.0 * wPq - 1.0);
      vec2 wAa = a - wVel * uWCurrent.y * (wPq.x - 0.5) + 37.0 * vec2(fract(wIq.x * 0.618), fract(wIq.x * 0.414));
      vec2 wAb = a - wVel * uWCurrent.y * (wPq.y - 0.5) + 37.0 * vec2(fract(wIq.y * 0.618 + 0.3), fract(wIq.y * 0.414 + 0.7));
      vec3 wNr = 0.5 + (wWq.x * (weave(wAa, wAa, uWCurrent.z, wPn, t) - 0.5) + wWq.y * (weave(wAb, wAb, uWCurrent.z, wPn, t) - 0.5)) / sqrt(dot(wWq, wWq));
      wN = mix(wN, wNr, wK);
    }
    float wN1 = wN.x;
    wN2 = wN.y;
    wN3 = wN.z;
    float wThread = smoothstep(0.80, 1.0, 1.0 - abs(2.0 * wN1 - 1.0)) * smoothstep(0.45, 0.75, wN2);
    wZ -= (2.0 * uWWeave.z * (wN1 - 0.5 + 0.8 * (wN2 - 0.5)) + 2.0 * uWWeave2.w * (wN3 - 0.5) + uWThread.x * wThread) * wIn;
  }
  // open-water waves: short arcs in trains. Each has a light back behind its front and a dark trough before it; some carry foam: a white front and a ragged trail
  float wLine = 0.0;
  if (uWWave.x > 0.0) {
    // the waves lie on the ground, and the camera halves the ground's depth: they are laid out in ground units (x as on the screen, y doubled), so a crest leans as the view does
    vec2 wGd = normalize(vec2(wWd.x, 2.0 * wWd.y));
    float wU = a.x * wGd.x + 2.0 * a.y * wGd.y - t * uWWave.y;
    float wV = 2.0 * a.y * wGd.x - a.x * wGd.y;
    float wTrain = smoothstep(0.30, 0.62, wPn); // the waves come in trains: they stand over the light patches and die out between them
    // each strip across the travel has its own phase, bend and wobble
    float wStrip = floor(wV / uWWave.z);
    float wLv = fract(wV / uWWave.z) - 0.5;
    float wHs = hash(vec2(wStrip + 1.7, 4.4));
    float wPh = wU / uWWave.x + wHs + (0.3 + 0.9 * fract(wHs * 13.3)) * wLv * wLv * uWWave.z / uWWave.x + 0.05 * sin(wLv * 11.0 + wHs * 40.0);
    float wIdx = floor(wPh);
    float wHh = hash(vec2(wStrip + 7.7, wIdx + 3.3));
    float wEnd = abs(wLv) / (0.25 + 0.25 * fract(wHh * 91.1)); // 0 at the arc's middle, 1 at its tips: an arc fills a half to the whole of its strip
    float wOn = (wHh < uWSwell.z * wTrain && wEnd < 1.0) ? wIn : 0.0;
    float wTaper = clamp(1.0 - wEnd * wEnd, 0.0, 1.0);
    float wBack = (0.62 - (wPh - wIdx)) * uWWave.x; // ground units behind the crest's front, which stands at 0.62 of its wave; below 0 is before it
    wZ += uWSwell.x * wOn * wTaper * (wBack >= 0.0 ? -clamp(1.0 - wBack / (uWSwell.y * uWWave.x), 0.0, 1.0) : (wBack > -0.15 * uWWave.x ? 0.5 : 0.0));
    float wThick = uWWave.w * wTaper + 0.5;
    float wFoamy = fract(wHh * 37.7) < uWSwell.w ? wOn : 0.0;
    float wCore = (wBack >= 0.0 && wBack < wThick) ? wFoamy : 0.0;
    float wTrail = (wBack >= wThick && wBack < 4.0 * wThick && wG3 < 0.75 * (1.0 - (wBack - wThick) / (3.0 * wThick))) ? wFoamy : 0.0;
    wLine = wCore;
    wCap = max(wCore, 0.6 * wTrail);
  }
  // rain: a ring to a cell, falling where its own clock says, flattened as the ground is seen
  float wRain = 0.0;
  if (uWRain.x > 0.0) {
    vec2 wRc = floor(a / uWRain.y);
    float wRt = t / uWRain.w + hash(wRc + 2.9) * 17.0;
    float wRk = floor(wRt);
    vec2 wRj = vec2(hash(wRc + wRk * 1.3 + 0.7), hash(wRc.yx + wRk * 2.1 + 4.2));
    vec2 wRd = a + 0.5 - ((wRc + 0.5) * uWRain.y + (wRj - 0.5) * max(uWRain.y - 2.0 * uWRain.z - 2.0, 0.0));
    wRd.y *= 2.0;
    wRain = (abs(length(wRd) - uWRain.z * (wRt - wRk)) < 0.6 ? 1.0 : 0.0) * (1.0 - (wRt - wRk)) * step(hash(wRc + wRk * 3.7 + 9.9), uWRain.x) * wIn;
  }
  // the tone: the place on the ramp cut into the row's few tones, the cut grained
  float wQt = clamp(floor(wZ * uWDeep.a + (wG - 0.5) * uWRamp.w + 0.5) / uWDeep.a, 0.0, 1.0);
  wCol = wQt < 0.5 ? mix(uWShal.rgb, uWMid.rgb, wQt * 2.0) : mix(uWMid.rgb, uWDeep.rgb, wQt * 2.0 - 1.0);
  if (uWTint.a > 0.0) {
    float wHue = smoothstep(0.30, 0.70, 0.55 * wPn + 0.45 * wN2 + 0.10 * (wG - 0.5));
    vec3 wLw = vec3(0.2126, 0.7152, 0.0722);
    wCol = mix(wCol, uWTint.rgb * (dot(wCol, wLw) / max(dot(uWTint.rgb, wLw), 0.001)), uWTint.a * wHue * wIn);
  }
  if (uWTop.a > 0.0) {
    float wMat = smoothstep(1.0 - uWTop.a - 0.02, 1.0 - uWTop.a + 0.02, wPn + 0.30 * (nf - 0.5) + (wG - 0.5) * 0.10) * step(0.22, wG3) * smoothstep(0.0, 6.0, wDS);
    wCol = mix(wCol, uWTop.rgb * (0.9 + 0.2 * wG3), 0.85 * wMat);
  }
  wCol = mix(wCol, uWTop.rgb, max(0.8 * wLine, 0.5 * wRain));
  wCol *= 1.0 - 0.07 * (1.0 - smoothstep(${(S.wet.thing - 1).toFixed(1)}, ${(S.wet.thing + 1.5).toFixed(1)}, dT)); // the wet band round what stands in the water
  // the marks gather on the patches' tops and ride them
  wGather = uWChain.x > 0.0 ? mix(0.04, uWMarks.y, smoothstep(uWMarks.z - 0.05, uWMarks.z + 0.05, 0.5 * wPn + 0.5 * wBasin)) : mix(0.05, uWMarks.y, smoothstep(uWMarks.z - 0.08, uWMarks.z + 0.08, wPn));
  // lines that roll in to the bank (a state with waves), from the bank's own smooth distance inside the rim
  if (uWShore.y > 0.0) {
    float wDb = dS * uFieldCell / uArt;
    float wRp = fract(wDb / uWShore.z + t * uWShore.w / uWShore.z + 0.3 * (nf - 0.5));
    if (uWBroke.x > 0.0) {
      // broken: two bent sines of unlike length cut the gaps, a wide lookup leaves whole stretches of the bank without a line, and the line strays from the bank's curve
      float wG1 = sin(TAU * (a.x * 0.9 + a.y * 1.1) / uWBroke.x + 5.0 * wPn);
      float wG2 = sin(TAU * (a.y - a.x * 0.7) / (0.43 * uWBroke.x) + 1.7 + 9.0 * wPn);
      float wSt = wDb >= uWShore.y ? 0.0 : smoothstep(0.96 - uWBroke.w, 1.04 - uWBroke.w, vnoise(a / vec2(46.0, 30.0) + vec2(71.0, 13.0)));
      wRp = fract((wDb + uWBroke.z * (2.0 * wPn - 1.0) + 1.2 * wG1) / uWShore.z + t * uWShore.w / uWShore.z);
      wCrest = (wRp < 1.3 / uWShore.z && 0.6 * wG1 + 0.4 * wG2 > 1.0 - 2.0 * uWBroke.y && wN3 > 0.36 ? 0.55 + 0.45 * step(0.5, wG3) : 0.0) * wSt
        * (1.0 - smoothstep(0.35 * uWShore.y, uWShore.y, wDb)) * smoothstep(3.0, 7.0, wDb);
    } else wCrest = (wRp < 1.3 / uWShore.z ? 1.0 : 0.0) * (1.0 - smoothstep(0.35 * uWShore.y, uWShore.y, wDb)) * smoothstep(3.0, 7.0, wDb) * smoothstep(${(S.foam.cut - 0.24).toFixed(2)}, ${(S.foam.cut - 0.06).toFixed(2)}, nf);
  }
  }
  vec2 dq = vec2(a.x - wDrift.x, a.y - floor(wDrift.y + 0.5));
` : `  vec2 dq = vec2(a.x - W.x * t * ${S.dash.speed.toFixed(2)}, a.y);
`}  float dcx = floor(dq.x / ${S.dash.cell.toFixed(1)});
  float dh = hash(vec2(dcx, dq.y) + 3.1);
  float dlen = ${S.dash.minLen.toFixed(1)} + floor(hash(vec2(dcx, dq.y) + 9.7) * ${(S.dash.maxLen - S.dash.minLen + 1).toFixed(1)});
  float doff = floor(hash(vec2(dcx, dq.y) + 17.3) * (${S.dash.cell.toFixed(1)} - dlen + 1.0));
  float dpos = dq.x - dcx * ${S.dash.cell.toFixed(1)};
  float dlife = sin(TAU * (t / ${S.dash.period.toFixed(1)} + hash(vec2(dcx, dq.y) + 5.5)));
  float dash = (dh < ${S.dash.prob.toFixed(3)} * laneK * markK${STATE_ON ? ' * uWMarks.x * wGather' : ''} && dpos >= doff && dpos < doff + dlen && dlife > 0.2 ? 1.0 : 0.0) * sMid * flow;
${STATE_ON ? `  if (uPass > 0.5 && uWChain.x > 0.0) {
    // chains: a few specks of 1 and 2 cells along a short slanting arc, as the back of one ripple catches the sun; two sets of places, each chain with its own life
    dash = 0.0;
    vec2 wCs = vec2(34.0, 22.0);
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      // in the current a chain is carried by it for its whole life; each set of places is one of the two copies
      bool wRun = wK > 0.5;
      float wCr = wPhase + 0.5 * fi;
      vec2 wCg = wRun ? wDrift + wVel * uWCurrent.y * (fract(wCr) - 0.5) : wDrift;
      vec2 wCp = a - wCg + fi * 0.5 * wCs;
      vec2 wCc = floor(wCp / wCs);
      float wCt = wRun ? wCr : t / 5.0 + 7.0 * hash(wCc + vec2(5.5 + 31.0 * fi, 5.5));
      float wCk = floor(wCt);
      if (hash(wCc + vec2(wCk * 1.3 + 31.0 * fi, wCk * 2.1 + 3.1)) >= uWChain.x * (wRun ? 0.5 * uWCurrent.w * smoothstep(0.35, 0.6, wBas) : wGather)) continue;
      float wCh = hash(wCc + vec2(wCk * 1.7 + 9.7, 9.7 + 31.0 * fi));
      // the chain's middle rides the drift and falls on whole cells by its own fraction, so no two chains step on the same frame
      vec2 wCd = a - floor((wCc - fi * 0.5 + 0.5 + vec2(0.24 * (wCh - 0.5), 0.2 * (fract(wCh * 17.0) - 0.5))) * wCs + vec2(fract(wCh * 29.0), fract(wCh * 53.0)) + wCg);
      float wCl = uWChain.y * (0.45 + 0.55 * fract(wCh * 41.0));
      float wCm = uWChain.z * (1.7 * fract(wCh * 7.3) - 0.35);
      float wCn = floor(wCd.x * 0.5);
      float wCq = hash(vec2(wCn + wCc.x * 13.0 + 1.1, wCc.y * 7.0 + wCk + 31.0 * fi));
      float wCy = floor(wCm * wCd.x - 0.035 * wCd.x * wCd.x + 0.5 + 1.6 * (wCq - 0.5));
      float wCo = wCd.x - 2.0 * wCn; // 0 or 1: the left or the right cell of a pair
      float wCv2 = pow(max(sin(3.14159 * fract(wCt)), 0.0), 0.5) * (0.45 + 0.75 * fract(wCq * 91.0));
      if (abs(wCd.x) <= wCl && wCd.y == wCy && fract(wCq * 23.0) < 0.62 && !(fract(wCq * 57.0) < 0.55 && wCo > 0.5)) dash = max(dash, wCv2);
      // a fainter speck two cells beside the chain here and there
      if (abs(wCd.x + 1.0) <= 1.2 * wCl && wCd.y == wCy + (fract(wCh * 63.0) > 0.4 ? -2.0 : 2.0) && fract(wCq * 131.0) < 0.30 && wCo < 0.5) dash = max(dash, 0.42 * wCv2);
    }
    dash *= sMid * flow * uWChain.w;
  }
` : ''}  float shade = texture2D(uShade, uvCell).a; // the quad's own copy of the shadows (a unit's, or the whole land's)
  float dim = 1.0 - 0.8 * uFade / 0.45 * shade;
  float rip = ${STATE_ON ? '0.0' : 'ripple(a, t, W)'} * uDark * sMid * (1.0 - smoothstep(0.30, 0.40, litD)); // round 14: only on water darker than about L* 35
  if (rip < 0.0 && litD * dim < ${S.floor.toFixed(3)}) rip = -rip; // the floor forbids darkening this water: that piece is a lighter one
  float lcR = 116.0 * pow(max(litD * dim, 0.001), 2.2 / 3.0);
  vec3 darkOut = vec3(1.0); // what the darks pass leaves of this pixel (a multiplier); the lights pass recomputes it for the outline lift
  if (uPass < 0.5) {
${DARK}
    // the bright pixels the outline's painter left beside it (a pale rim 2 to 3 px off the dark line) are drawn down to the mean of the water round them, so the lift of the dark line does not leave a light seam in its place
    {
      float yo = dot(texture2D(uPlate, utc).rgb, vec3(0.2126, 0.7152, 0.0722));
      float sumY = 0.0;
      float nY = 0.0;
      float darkN = 1.0;
      float bandN = 1.0;
      for (int r = 0; r < 4; r++) {
        float rr = r == 0 ? 3.0 : r == 1 ? ${OUTLINE_LIFT.reach[0].toFixed(1)} + 3.0 : r == 2 ? ${OUTLINE_LIFT.reach[1].toFixed(1)} + 1.0 : ${OUTLINE_LIFT.reach[2].toFixed(1)};
        vec2 st = rr / (uSize * uUnit.zw);
        for (int k = 0; k < 4; k++) {
          vec2 o = st * (k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(-1.0, 0.0) : k == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0));
          float yn = dot(texture2D(uPlate, utc + o).rgb, vec3(0.2126, 0.7152, 0.0722));
          if (r == 0) darkN = min(darkN, yn);
          if (r == 2) { vec3 tn = texture2D(uTone, utc + o).rgb; bandN = min(bandN, min(tn.r, min(tn.g, tn.b))); }
          sumY += yn;
          nY += 1.0;
        }
      }
      float meanY = sumY / nY;
      if (darkN < ${OUTLINE_LIFT.lo.toFixed(2)} + 0.04 && yo > meanY + ${OUTLINE_LIFT.rim.toFixed(2)} && (bandN < 0.99 || (dS > ${OUTLINE_LIFT.clear.toFixed(1)} && dT > ${OUTLINE_LIFT.clear.toFixed(1)}))) darkOut *= clamp(meanY / max(yo, 0.01), 0.55, 1.0);
    }
${STATE_ON ? `    darkOut *= 1.0 - wCover; // the state's colour takes the painting's place by its cover; what is left of the painting keeps its own darks` : ''}
    gl_FragColor = vec4(darkOut, 1.0);
    return;
  }
  // the sun's road across the frame toward the sun, glints in it as art-pixel cells carried by the gust, each on its own slow clock
  vec2 pn = (a * uArt - 0.5 * uSize) / uSize.y * vec2(1.0, 1.0 - 2.0 * uMarks); // darkmarks: the quad's y runs up, the sun's direction is y down
  vec2 Ls = normalize(uL);
  float perp = pn.x * Ls.y - pn.y * Ls.x;
  float road = exp(-pow(perp / 0.32, 2.0)) * (0.55 + 0.45 * smoothstep(-0.6, 0.6, dot(pn, Ls)));
  vec2 ra = a - W * 2.1 * t;
  vec2 cell = floor(ra / vec2(1.0 + 2.0 * uMarks, 1.0)); // darkmarks: a glint is a run of 3 px along the row
  float ph = hash(cell) * 7.0 + t * 0.55;
  float fire = step(1.0 - (0.004 + 0.035 * uSparkle) * laneK * markK, hash(cell + floor(ph) * 3.7)) * sin(3.14159 * fract(ph));
  float mean3 = (uSun.x + uSun.y + uSun.z) / 3.0;
  vec3 glint = vec3(mean3) + (uSun - vec3(mean3)) * mix(0.25, 0.9, uMarks);
  // a dash is lighter than the water it lies on by about the same share on dark water as on bright: what it adds follows the painting's brightness here (on the dark bone-moor water the flat add read as snow)
  float keep = clamp(0.15 + 1.4 * texture2D(uBase, uvA).r * toneY * (uLight.x + uLight.y + uLight.z) / 3.0, 0.0, 1.0);
  vec3 pf0 = ${STATE_ON ? 'wOwn' : 'texture2D(uPlate, uvCell).rgb'};
  foam *= smoothstep(${S.foam.clear[0].toFixed(2)}, ${S.foam.clear[1].toFixed(2)}, pf0.b - pf0.r);
${STATE_ON ? `  foam *= uWShore.x;
  float wOwnK = 1.0 - wCover; // the share of the painting's own water that still shows
  keep = mix(keep, clamp(0.15 + 1.4 * dot(wCol, vec3(0.2126, 0.7152, 0.0722)) * (uLight.x + uLight.y + uLight.z) / 3.0, 0.0, 1.0), wCover);` : ''}
  vec3 add = uLight * (${S.streak.lightAdd.toFixed(3)} * lightS + (${S.dash.add.toFixed(3)} * hour * dash${STATE_ON ? ' * uWMarks.w' : ''} + ${S.patch.lift.toFixed(3)} * liftP) * keep + ${S.foam.add.toFixed(3)} * hour * (foam${STATE_ON ? ' + uWFlow.z * wCrest + wCap' : ''})) * dim;
  // the lane's dashes take the hour's sun colour by half (a dash on the sun's road is the sun's light)
  add += uLight * (uSun / max(mean3, 0.001) - 1.0) * 0.5 * ${S.dash.add.toFixed(3)} * dash * keep * dim * uLane;
  add += uLight * (uSun / max(mean3, 0.001) - 1.0) * 0.9 * ${S.dash.add.toFixed(3)} * dash * keep * dim * uMarks; // darkmarks: the dash is the sun's colour
  vec3 own0 = pf0 * tone0; // the water's own colour, as the seam band leaves it
  if (rip > 0.0) add += own0 * uLight * (pow(1.0 + rip / lcR, 3.0 / 2.2) - 1.0) * dim${STATE_ON ? ' * wOwnK' : ''}; // lighter ripples: the water's own colour, brighter by rip L*
  // order v11: the shallows are the lightest part of a body: the bank's own distance (not what stands in the water, round 16's ring) lifts the water's own colour by lift L* x the body's strength, fading out over the first liftTo art px
  if (uRamp > 0.5 && uNightK > 0.0) {
    // the night's shore (STILL.shore): the day's lift would leave the shallows as dark as the deep; the band takes the night's own blue and the painted wave a little light. Through dusk the one turns into the other
    float pl = dot(pf0, vec3(0.2126, 0.7152, 0.0722));
    float up = ${S.shore.lift.toFixed(1)} * (0.5 + strength) * (1.0 - smoothstep(0.0, ${S.shore.to.toFixed(1)}, dS)) * smoothstep(${S.shore.clear[0].toFixed(2)}, ${S.shore.clear[1].toFixed(2)}, pf0.b - pf0.r);
    up += mix(${Math.min(S.shore.edge, S.shore.line).toFixed(1)}, ${S.shore.line.toFixed(1)}, soft) * smoothstep(${S.shore.luma[0].toFixed(2)}, ${S.shore.luma[1].toFixed(2)}, pl) * (1.0 - smoothstep(${S.shore.lineTo[0].toFixed(1)}, ${S.shore.lineTo[1].toFixed(1)}, dS)) * step(2.0, dT);
    float day = ${S.depth.lift.toFixed(2)} * (0.5 + strength) * (1.0 - smoothstep(1.0, ${S.depth.liftTo.toFixed(1)}, dS)) * soft;
    add += mix(own0, vec3(${S.shore.tint.map((v) => v.toFixed(2)).join(', ')}) * pl, ${S.shore.mix.toFixed(2)} * uNightK) * uLight * (pow(1.0 + mix(day, up, uNightK) / lcR, 3.0 / 2.2) - 1.0) * dim${STATE_ON ? ' * wOwnK' : ''};
  } else if (uRamp > 0.5) add += own0 * uLight * (pow(1.0 + ${S.depth.lift.toFixed(2)} * (0.5 + strength) * (1.0 - smoothstep(1.0, ${S.depth.liftTo.toFixed(1)}, dS)) / lcR, 3.0 / 2.2) - 1.0) * dim * soft${STATE_ON ? ' * wOwnK' : ''};
  // the cut's own dark outline (see OUTLINE_LIFT): a pixel of the painting darker than the outline's luma is lifted to the water round it, as the band leaves that water. The darks can only take light off, so the lift is an addend, lit as the ripples are
  {
    vec3 p0 = texture2D(uPlate, utc).rgb;
    float wl = 1.0 - smoothstep(${OUTLINE_LIFT.lo.toFixed(2)}, ${OUTLINE_LIFT.hi.toFixed(2)}, dot(p0, vec3(0.2126, 0.7152, 0.0722)));
    if (wl > 0.0${STATE_ON ? ' && wOwnK > 0.0' : ''}) {
      vec3 sum = vec3(0.0);
      float band = 1.0;
      float n = 0.0;
      for (int r = 0; r < 3; r++) {
        float rr = r == 0 ? ${OUTLINE_LIFT.reach[0].toFixed(1)} : r == 1 ? ${OUTLINE_LIFT.reach[1].toFixed(1)} : ${OUTLINE_LIFT.reach[2].toFixed(1)};
        vec2 st = rr / (uSize * uUnit.zw);
        for (int k = 0; k < 4; k++) {
          vec2 o = st * (k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(-1.0, 0.0) : k == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0));
          vec3 tn = texture2D(uTone, utc + o).rgb;
          if (r > 0) band = min(band, min(tn.r, min(tn.g, tn.b)));
          vec3 pn = texture2D(uPlate, utc + o).rgb;
          float w = step(${OUTLINE_LIFT.hi.toFixed(2)}, dot(pn, vec3(0.2126, 0.7152, 0.0722))); // a neighbour on the outline itself does not count
          sum += pn * tn * w;
          n += w;
        }
      }
      if (n > 0.5 && (band < 0.99 || (dS > ${OUTLINE_LIFT.clear.toFixed(1)} && dT > ${OUTLINE_LIFT.clear.toFixed(1)}))) {
        // the water round the line is dimmed by the darks pass as this pixel is, so what the line lacks is lacked in that dimmed light
        { ${DARK} }
        add += max(sum / n - p0 * texture2D(uTone, utc).rgb, vec3(0.0)) * darkOut * wl * uLight * dim * ${OUTLINE_LIFT.k.toFixed(2)}${STATE_ON ? ' * wOwnK' : ''};
      }
    }
  }
  add += fire * (0.35 + 1.6 * uSparkle) * (0.4 + 0.9 * road) * 0.5 * glint * dim * sMid${STATE_ON ? ' * (uWChain.x > 0.0 ? 0.0 : min(wGather, 1.5))' : ''};
  add += uSun * uWarm * road * 0.03 * dim * sMid;
  // One short dash to a cell, drifting as it fades. Its phase follows the camera relative to the cell's centre, with y counted down from the top of the plate.
  vec2 dashSize = vec2(30.0, 16.0);
  vec2 dc = floor(a / dashSize);
  vec2 dashCentre = (dc + 0.5) * dashSize * uArt - offset;
  float dashOnAxis = (dashCentre.x + ${SWEEP.yWeight.toFixed(1)} * (uSize.y - dashCentre.y)) / (uFieldCell * ${SWEEP.span.toFixed(1)});
  float dk = t * 0.4 + (uDashView - dashOnAxis) * 0.7 + hash(dc) * 9.0;
  vec2 turn = vec2(floor(dk) * 3.1, floor(dk) * 1.7);
  float life = clamp(fract(dk) / 0.55, 0.0, 1.0);
  vec2 mid = (dc + 0.25 + 0.5 * vec2(hash(dc + turn), hash(dc.yx + turn))) * dashSize + vec2(5.0 * life - 2.5, 0.0);
  vec2 off = a + 0.5 - floor(mid); // a sharp line two art px thick, its ends tapered
  float streak = step(abs(off.y), 1.0) * clamp((6.5 - abs(off.x)) / 2.5, 0.0, 1.0);
  float room = 1.0 - 0.6 * clamp(litD, 0.0, 1.0); // brighter water has less room under white
  // and the foam along the banks on the sun's side is lit while the sun is up (the field's red grows from the shore into the water; the quad's y runs up)
  vec2 near = vec2(2.0) / uGrid;
  vec2 into = vec2(texture2D(uField, uvA + vec2(near.x, 0.0)).r - texture2D(uField, uvA - vec2(near.x, 0.0)).r, texture2D(uField, uvA + vec2(0.0, near.y)).r - texture2D(uField, uvA - vec2(0.0, near.y)).r);
  float faces = smoothstep(0.0, 0.5, -dot(normalize(into + 1e-5), normalize(vec2(uL.x, -uL.y))));
  add += foam * faces * uDash * dim * room * 0.25 * glint / max(max(glint.x, glint.y), max(glint.z, 0.001));
  add += streak * step(hash(dc * 1.9 + turn), 0.48) * sin(3.14159 * life) * uDash * dim * sMid * flow * room * 0.7 * glint / max(max(glint.x, glint.y), max(glint.z, 0.001))${STATE_ON ? ' * (uWChain.x > 0.0 ? 0.0 : uWMarks.x * min(wGather, 1.5))' : ''};
${STATE_ON ? `  add += wCol * wCover * uLight * dim; // the state's own colour, lit as the ground beside it and shaded as the water is` : ''}
  gl_FragColor = vec4(add, 1.0);
}`;
}

/** the fragment shader of both passes with the numbers of STILL */
export const STILL_FS = stillFs(STILL);

/** the facts of a scene the water needs, read from the mount (painted.ts) */
export interface StillScene {
  width: number;
  height: number;
  /** the land's own factor on the depth ramp (scene.json water.slope), absent = 1 */
  water?: { slope?: number };
  objects: readonly { kind: string; river: boolean; x0: number; y0: number; w: number; h: number; sx: number; sy: number }[];
  sheet: { w: number; h: number };
}

/** The field from the scene's water mask (an image whose green is 255 on water) and the opaque pixels of the standing things. */
/** scene pixels along the frame's border that the exporter leaves out of the water bed (measured: 3 on every land) */
export const BED_EDGE = 3;

/** a piece's alpha, `w` x `h` (0 to 255), by its index in the scene's objects: read from the whole sheet (sheetAlphaOf) or from a streamed land's alpha atlas */
export type PieceAlpha = (k: number) => Uint8Array | Uint8ClampedArray;

/** Each piece's alpha read from the whole sheet's RGBA. */
export function sheetAlphaOf(scene: Pick<StillScene, 'objects' | 'sheet'>, sheetRgba: Uint8ClampedArray): PieceAlpha {
  const cache = new Map<number, Uint8Array>();
  return (k) => {
    let a = cache.get(k);
    if (a) return a;
    const o = scene.objects[k]!;
    a = new Uint8Array(o.w * o.h);
    for (let r = 0; r < o.h; r++) for (let c = 0; c < o.w; c++) a[r * o.w + c] = sheetRgba[((o.sy + r) * scene.sheet.w + o.sx + c) * 4 + 3] ?? 0;
    cache.set(k, a);
    return a;
  };
}

export function stillFieldOf(scene: StillScene, bedRgba: Uint8ClampedArray, alphaOf: PieceAlpha, art: number, plate?: Uint8ClampedArray, shore = true): WaterField {
  const mask = new Uint8Array(scene.width * scene.height);
  for (let i = 0; i < mask.length; i++) mask[i] = bedRgba[i * 4 + 1]! >= 128 ? 1 : 0;
  if (plate) {
    addMissedWater(mask, plate, scene.width, scene.height); // a flat patch of painted water the bed left out (waterseam.ts)
    if (shore) growToShore(mask, plate, scene.width, scene.height); // and the shallows up to the painted shore
  }
  fillEdge(mask, scene.width, scene.height, BED_EDGE);
  const things: Footprint[] = [];
  scene.objects.forEach((o, k) => {
    if (!o.river || (o.kind !== 'rock' && o.kind !== 'snag' && o.kind !== 'structure')) return;
    const al = alphaOf(k);
    const opaque = new Uint8Array(o.w * o.h);
    for (let i = 0; i < opaque.length; i++) opaque[i] = (al[i] ?? 0) >= 128 ? 1 : 0;
    things.push({ x0: o.x0, y0: o.y0, w: o.w, h: o.h, opaque });
  });
  return waterFieldOf(mask, scene.width, scene.height, art, things);
}

/** What the still water's passes read, baked once from the whole land (the mount at build, or a streamed land's exporter): the field, the painting's brightness, the depth ramp, and the seam band's tone. */
export interface StillBake {
  field: WaterField;
  /** whether the land has any water */
  any: boolean;
  /** the field, the base and the ramp as the shader reads them, RGBA at the field's grid (field.w x field.h) */
  fieldRgba: Uint8ClampedArray;
  baseRgba: Uint8ClampedArray;
  rampRgba: Uint8ClampedArray;
  /** art pixels on a hard cut between two painted tones (waterseam.ts) */
  seam: number;
  /** the seam band's tone at scene resolution (scene.width x scene.height), when the land has a cut */
  tone?: Uint8ClampedArray;
}

export function stillBake(scene: StillScene, bedRgba: Uint8ClampedArray, alphaOf: PieceAlpha, plate: Uint8ClampedArray, art: number): StillBake {
  const field = stillFieldOf(scene, bedRgba, alphaOf, art, plate);
  const any = field.water.some((v) => v === 1);
  const empty = new Uint8ClampedArray(0);
  if (!any) return { field, any, fieldRgba: empty, baseRgba: empty, rampRgba: empty, seam: 0 };
  const fieldRgba = fieldPixels(field);
  // the painting's own brightness per art pixel (its ground plate, unlit), for the darks' floor
  const baseRgba = baseLumaPixels(plate, scene.width, scene.height, art, field.w, field.h);
  const rampRgba = rampPixels(field, scene.water?.slope ?? 1);
  // the seam band (waterseam.ts): the multiplier is white where no two painted tones meet on a hard cut, so a land without one draws as before
  // looked for in the bed's own water: against the pale shallows of the painted shore the whole bank reads as a cut
  const own = stillFieldOf(scene, bedRgba, alphaOf, art, plate, false).water;
  const toned = seamPixels(plate, scene.width, scene.height, art, own, field.w, field.h);
  const tone = toned.seam ? toneAtScene(toned.rgba, toned.fixed, field.w, plate, scene.width, scene.height, art, STILL.grid) : undefined;
  if (tone) fadeTone(tone, field.water, field.w, art, scene.width, scene.height);
  return { field, any, fieldRgba, baseRgba, rampRgba, seam: toned.seam, tone };
}

const mulHold = (a: readonly number[], b: readonly number[]): [number, number, number] => [a[0]! * b[0]!, a[1]! * b[1]!, a[2]! * b[2]!];

/** How much of the night's shore shows (STILL.shore): 0 by day, 1 where the ground light's mean is under the night's `from`, in steps of 1/64. */
export function nightOf(light: readonly [number, number, number]): number {
  const t = Math.min(1, Math.max(0, ((light[0] + light[1] + light[2]) / 3 - STILL.night.from) / (STILL.night.to - STILL.night.from)));
  return Math.round((1 - t * t * (3 - 2 * t)) * 64) / 64;
}

/** What the passes read of the hour: the flat ground light, the sun, its direction, and the glint's and warm road's strengths (the table's `spec` and the sun's warmth). */
export function stillLightOf(l: GroundLight & { spec: number; L3: readonly number[]; wind?: { x: number; y: number } }): { light: [number, number, number]; hold: [number, number, number]; sun: [number, number, number]; dir: [number, number]; wind: [number, number]; sparkle: number; warm: number; noon: number; lane: number } {
  return { light: groundLightOf(l).flat, hold: mulHold(waterHold(l.amb), waterHoldTwilight(l)), sun: [l.sun[0], l.sun[1], l.sun[2]], dir: [l.L3[0]!, l.L3[1]!], wind: [l.wind?.x ?? DEFAULT_WIND.x, l.wind?.y ?? DEFAULT_WIND.y], sparkle: sparkleOf(l), warm: warmthOf(l), noon: burnOf(l.elev), lane: 1 - Math.min(1, Math.max(0, (l.elev - 0.5) / 0.22)) };
}

export { fieldPixels };
