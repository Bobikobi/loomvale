/**
 * The light, as numbers rather than as drawing calls (ART_SYSTEM section 2): the hour's night and
 * dusk, what the shade and the dapple are worth at that hour, the frame's look, the night pool,
 * and the lighting ladder the owner picked on 30.10 (LIGHTING.md, C): the pools of lamps, windows and
 * fires and the hour they paint from, the body light, the night's cut and the rule that keeps the
 * night readable. Pure, so a test can pin every number the valley shows and the 3D door can read the
 * same ones instead of writing its own.
 */
import { NIGHT_LOOK } from './look';
import heldTorchData from './held-torch.data.json';
import type { Dir } from './input';
import { SQUASH } from './ring';
import { BANK_NIGHT_LIFT } from './sky';

/** A minute of the day, 0 to 1439. */
export type Minute = number;
/** Minutes in a day: a table of hours is read as a ring of this length. */
const MINUTES = 1440;

/** Warm tint for a person beside a fire whose body is outside the painted pool. */
export const FIRE_SIDE_TINT = 0xf0dcc0;

/**
 * The night's layers over the painted land, back to front: the pool's lift (the scene's glow depth) and the fog over it. The fog is a light added on screen; under the
 * pool it was lifted with the ground (x4.8 left of the camp fire), and where a bank drifted in it burnt the animals there white (#1204, 4b, 08.12). Over the pool it adds its own light only.
 * A wolf's red eye stands over both: the mist hides the wolf's body and never its eye (GAME_RULES G31).
 */
export const NIGHT_LAYERS = { pool: 9600, fog: 9600.5, eye: 9600.6 } as const;

/** The depth of the painted mist quad, over the night's pool. */
export function paintedFogDepth(): number {
  return NIGHT_LAYERS.fog;
}

/**
 * The night pool on a painted land (13.11, round three: the pool is light, not paint).
 * Round two added one flat warm colour over the painting, which read as a sticker; light does not add a colour, it shows the ground's own colours.
 * The light on a flat patch of ground is `base` (the table's ambient plus the sun's flat share, per channel); a lamp adds its own warm `lamp` to it, so
 * the ground inside the pool shows `albedo x (base + lamp x f)`, which is the night's picture times `1 + lamp x f / base`: a gain per channel, the same on every
 * ground, never a colour of its own. The gain is drawn as a multiply-and-add over the scene (dst x (1 + k), see painted-pool.ts), `passes` times because one pass
 * reaches only x2. `f` falls smoothly from the core to nothing (poolGroundLevel: night-pool-smooth, the owner 14.12, "more ceramic, a more natural blend into the space"; it
 * fell in fourteen whole-art-pixel steps with a dithered band at each, which read as rings), and the ground takes it at screen resolution while the bodies stay at their art
 * pixels (painted-pool.ts). The full radius is `radius` art px, a distance in the world (P6, restated 07.12: it was 2.5 figure heights while the figure was 50, and did not grow with her); the figure stands whole in the core.
 */
export const PAINTED_POOL = {
  grain: 4,
  radius: 125,
  /**
   * The ring edges as shares of the full radius and the share of the core's light each ring held while the pool was drawn in steps (round four, 13.11, fourteen steps): kept as
   * the knots of the smooth curve the ground and the bodies take now (poolGroundLevel, night-pool-smooth 14.12): the core's edge is the first edge, and the curve runs through
   * each later ring's level at its middle. No ring, no dither and no wandering boundary is drawn.
   */
  edges: [0.44, 0.4785, 0.5169, 0.5554, 0.5938, 0.6323, 0.6708, 0.7092, 0.7477, 0.7862, 0.8246, 0.8631, 0.9015, 0.94],
  levels: [1, 0.917, 0.791, 0.722, 0.654, 0.589, 0.525, 0.46, 0.395, 0.326, 0.257, 0.188, 0.119, 0.066],
  /** the lamp's own light added to the ground's, per channel (the flat ground's full light at noon is about 1) */
  lamp: [0.72, 0.5, 0.19],
  passes: 4,
  /** the night's flat light the step table is shaped for (any hour's tint is scaled from it) */
  nominalBase: [0.172, 0.195, 0.396],
} as const;

/** The pool's full radius in art pixels. */
export function poolRadiusArt(): number {
  return PAINTED_POOL.radius;
}

/**
 * The distance of texel (x, y) of a square centred on texel `c` from the centre, art px, on the ground: the pool is light lying on the ground, seen at the camera's slant, so a
 * circle on the ground reads SQUASH as tall as it is wide (the camera rule, DECISIONS 2026-12-07, ANGLE_RULER "The range"): a texel's distance down counts 1 / SQUASH and the
 * reach across stays R (P6, a world distance).
 */
export function poolGroundDistance(x: number, y: number, c: number): number {
  return Math.hypot(x + 0.5 - c, (y + 0.5 - c) / SQUASH);
}

/** The share of the core's light the pool holds at texel (x, y) of a square centred on texel `c`: the ground's smooth curve (poolGroundLevel) at its ground distance, 0 outside. `R` the full radius, art px. */
export function paintedPoolTexel(x: number, y: number, c: number, R: number = poolRadiusArt()): number {
  return poolGroundLevel(poolGroundDistance(x, y, c), R);
}

/**
 * The pool's level as a smooth curve of the distance `d` from its centre, for the texels under a sprite lit by its own normal map (painted-pool.ts casters): the steps' levels
 * joined straight from the middle of one ring to the middle of the next (each ring between its nominal edges), with no wander and no dither, so the body takes the light as
 * a slope and not as the ground's rings and checker, and across a ring it keeps the ring's light. 1 at the core, 0 at the outer edge and beyond; `R` the pool's full radius, art px.
 */
export function poolSmoothLevel(d: number, R: number = poolRadiusArt()): number {
  const { edges, levels } = PAINTED_POOL;
  const n = edges.length;
  if (d <= 0) return levels[0]!;
  let prev = 0;
  let prevMid = 0;
  let prevLevel: number = levels[0]!;
  for (let i = 0; i < n; i++) {
    const e = edges[i]! * R;
    const mid = i === 0 ? e / 2 : (prev + e) / 2;
    if (d <= mid) return i === 0 ? levels[0]! : prevLevel + ((levels[i]! - prevLevel) * (d - prevMid)) / Math.max(1e-6, mid - prevMid);
    prev = e;
    prevMid = mid;
    prevLevel = levels[i]!;
  }
  // past the last ring's middle the light runs out as far beyond the last boundary as that middle lies inside it
  const end = Math.min(R, prev + (prev - prevMid));
  if (d >= end) return 0;
  return prevLevel * (1 - (d - prevMid) / Math.max(1e-6, end - prevMid));
}

/**
 * The ground's light in the pool as a smooth curve of the distance `d` on the ground from its centre (night-pool-smooth, the owner 14.12: "a smoother falloff",
 * DECISIONS 2026-12-14; a body takes poolSmoothLevel, its own curve): the full light out to the core's edge (the first edge, unchanged), then straight from there to the middle of each ring after the first and on
 * to the next, with no wander and no dither, so nothing reads as a ring or a checker. The first ring's middle is passed over: it lies 2% of the radius past the core's edge, and the
 * slope to it alone would be the curve's steepest (the manager's bar, at most 0.97% of the light a screen px across for a full-reach light). Past the last ring's middle the light
 * runs out as far beyond the last edge as that middle lies inside it. The whole light is the steps' within 0.3%. 1 at the core, 0 at the end and beyond; `R` the full radius, art px.
 */
export function poolGroundLevel(d: number, R: number = poolRadiusArt()): number {
  const { edges, levels } = PAINTED_POOL;
  const n = edges.length;
  let x0 = edges[0]! * R;
  let y0: number = levels[0]!;
  if (d <= x0) return y0;
  for (let i = 2; i < n; i++) {
    const mid = ((edges[i - 1]! + edges[i]!) / 2) * R;
    if (d <= mid) return y0 + ((levels[i]! - y0) * (d - x0)) / Math.max(1e-6, mid - x0);
    x0 = mid;
    y0 = levels[i]!;
  }
  const last = edges[n - 1]! * R;
  const end = Math.min(R, last + (last - x0));
  if (d >= end) return 0;
  return y0 * (1 - (d - x0) / Math.max(1e-6, end - x0));
}

/**
 * The level of a moment's light (PAINTED_LIGHTS.moment) at the ground distance `d`: strongest at its middle and falling all the way out, with no flat core, so on dark ground it reads as a
 * glow and not as a lit plate with an edge (the look lead, 23.12). 0 at the full radius `R`, art px, and beyond.
 */
export function momentLevel(d: number, R: number): number {
  return Math.max(0, 1 - d / R) ** 1.5;
}

/**
 * Where the pool of a light she holds lies: on the ground under it, at her feet as her sheet stands them (`x`, `soleY`, world px; painted standingSole, held while she walks), on the pool's grid of `gr` steps a world px. A pool is light lying
 * on the ground, so it is centred on the ground point under its light, as a lamp's is on its post's foot; the flame's height is
 * read only by the lit bodies. Centred at her hand (10 world px over her feet) it lay 53 art px above her soles, and at the camera's slant her feet stood outside it (the manager at 1:1, #1204).
 */
export function heldPoolAt(x: number, soleY: number, gr: number): { x: number; y: number } {
  return { x: Math.round(x * gr) / gr, y: Math.round(soleY * gr) / gr };
}

/**
 * The torch she holds (track #1204; DECISIONS 2026-12-14): its light stands where the drawn flame stands (held-torch.data.json, the patches in content/kit/core/chars/*_torch_*), one place a race and view,
 * never a frame (the pool's cache key). Measured from the stand pose of each view: the flame's centre (its foot, FLAME_SEAT under the anchor, less half its height) against her standing sole,
 * sheet px x the sheet's fit (kit.json) = art px (tools/art/held_torch.py). One view shows two of the three ways: front and back show the way out to her side (`out`) and the height, left and right the
 * way ahead of her (`out`) and the height; the third, the depth the picture cannot show, is `HELD_TORCH.forward` (front and back) or `.side` (left and right), which also gives the ground point's height on
 * screen and with it `high`. `shadow` is how long her own shadow from it lies, in her heights. The ground's pool, the lit bodies and the night shadows read it from here.
 */
export const HELD_TORCH = { side: 10, forward: 8, shadow: 1.1 } as const;

/**
 * The drawn flame's place from her standing sole by race and view: `out` art px across the screen (negative to the left), `up` art px over the sole. Made with the patches by
 * tools/art/held_torch.py (held-torch.data.json `light`), so the light moves with the drawing. A race with no patch for a view takes its front's.
 */
export const HELD_FLAME: Readonly<Record<string, Readonly<Record<'front' | 'left' | 'back', { out: number; up: number }>>>> = (() => {
  const lights = heldTorchData.light as Readonly<Record<string, { out: number; up: number }>>;
  const out: Record<string, Record<'front' | 'left' | 'back', { out: number; up: number }>> = {};
  for (const race of ['human', 'elf', 'skeleton']) {
    const front = lights[`${race}_front`]!;
    out[race] = { front, left: lights[`${race}_left`] ?? front, back: lights[`${race}_back`] ?? front };
  }
  return out;
})();

/** Where the torch's foot lies on the ground from her standing sole, art px on screen (down the screen at the camera's slant), by the way she faces, and the flame's height over it. */
export function heldTorchAt(facing: Dir, race = 'human'): { out: readonly [number, number]; high: number } {
  const view = facing === 'down' ? 'front' : facing === 'up' ? 'back' : 'left';
  // the race arrives as the world holds it (`core/elf`) or as the bare name
  const f = (HELD_FLAME[race.split('/').pop()!] ?? HELD_FLAME['human']!)[view];
  const { side, forward } = HELD_TORCH;
  // the ground's depth under the flame is the one the picture cannot show: forward (front, back) or side (left, right)
  const gy = facing === 'down' ? forward * SQUASH : facing === 'up' ? 0 - forward * SQUASH : side * SQUASH;
  // the left view is drawn facing left and shown mirrored for right
  const gx = facing === 'right' ? 0 - f.out : f.out;
  return { out: [gx, gy], high: Math.round((f.up + gy) * 10) / 10 };
}

export const heldTorchOut = (facing: Dir, race = 'human'): readonly [number, number] => heldTorchAt(facing, race).out;

/** A light she holds as its readers take it: its flame's height over the ground and how far in front of its pool's centre the lit bodies read it (art px), and her standing sole as it was laid (world px). */
export interface Hand {
  high: number;
  ahead: number;
  sole: readonly [number, number];
}

/** The torch she holds, from her standing sole (`x`, `soleY`, world px) on the pool's grid of `gr` steps a world px, which are art px: the pool lies on the ground under it (heldPoolAt). */
export function heldLight(facing: Dir, x: number, soleY: number, gr: number, race = 'human'): { x: number; y: number; held: true; hand: Hand } {
  const { out: [dx, dy], high } = heldTorchAt(facing, race);
  const pool = heldPoolAt(x + dx / gr, soleY + dy / gr, gr);
  // her sole as the light was laid: the pool's own place less the flame's offset, so it stands on the pool's art-px grid with the light. Her place is free at the device pixel (fix/free-motion); the raw sole
  // would swing under the grid's rounding, and the turn of her shadow from the torch (her-shadow.ts herSuns, a sixteenth of a turn) would flicker between two bins when she walks up or down.
  const hand = { high, ahead: 0, sole: [pool.x - dx / gr, pool.y - dy / gr] as const };
  return { ...pool, held: true, hand };
}

/**
 * How a sprite with a normal map takes the pool's light (the depth track, #1204; the trial's pick C, DECISIONS 2026-12-07). Each light stands somewhere in three dimensions:
 * a held torch uses its drawn flame height, and a ground light defaults to `groundHigh`. A texel's
 * shade under a light is a half Lambert (its normal's slope times `relief`, so the shade runs smoothly from the far side to the near one and never cuts to nothing on a seam)
 * times the light's fall-off across the body (the square of the body centre's distance to it over the texel's, clamped to `foLow`..`foHigh`). The texel takes the pool's
 * smooth level times 1 + `gain` x (its shade over the body's mean shade, less 1), clamped to `low`..`high`: the body takes the pool's light on the whole (at `mean` of it) wherever the light
 * stands, and the light only adds form on top of the drawing. `high` 1.5 keeps a body's brightest part (the head, nearest a lamp) to about 1.2 x its mean, and `mean` 0.5 is the share of the pool's plain level
 * that a living body's mean takes, which brings a person's gain over noon within 15% of the ground's beside a lamp (#1618: 1.30 at `mean` 1, 1.09-1.14 at 0.4-0.7 on the stills of 21.12). `built` is the two numbers of what is built or lies in the painting (a house, a stall, a post, a log, a stone): #1618 set the living body's on them too, and a house front beside its lamp fell from 92 to 68 of 255 while the wall and the ground beside it kept theirs (22.12).
 */
export const CASTER_LIGHT = { groundHigh: 12, relief: 1.4, gain: 0.75, low: 0.4, high: 1.5, mean: 0.5, foLow: 0.4, foHigh: 2.2, built: { high: 2, mean: 1 } } as const;

/**
 * How much brighter a body is than the ground under it in the dark, by name (the manager's ruling of 20.12 evening, under the owner's word on Maru by the lamp). A body away
 * from every light shows its drawing at the ground's night light times `lift`, the share of the night light the ground gets, so the night stays readable (DECISIONS 2026-10-30)
 * by a number someone chose, not by an accident of how a sprite is drawn (a face floor of 60 luma has no written source: the owner judges the size). On since the owner's pick of 21.12 17:43 on the hub card
 * body-night-light-1221 (C': a soft edge and a faint lit body; he saw little difference, so it is chosen for its form). The size 1.3 stays the owner's to judge on a still. A lamp adds its own light to a
 * body once, as it adds it to the ground, over the body's lifted night light. Drawn by a body's twin (body-twins.ts: an additive copy of the person at `lift` - 1 of its own light, so a body in no pool is lifted too); a body in a pool takes the lamp's light over it once (`bodyMean`).
 */
export const BODY_NIGHT: { on: boolean; lift: number } = { on: true, lift: NIGHT_LOOK.lift };

/** The factor a body's night light takes over the ground's (BODY_NIGHT): its `lift` when on, else 1. */
export function bodyNightLift(n: { on: boolean; lift: number } = BODY_NIGHT): number {
  return n.on ? n.lift : 1;
}

/**
 * The share of the pool's plain level a body's mean takes: CASTER_LIGHT.mean over the body's night lift `twin` (`twinLift`): a body drawn `twin` times brighter by its twin
 * (body-twins.ts) takes the pool's light over that, so the lamp adds its own light to it once, as it adds it to the ground (BODY_NIGHT). 1 for a body with no twin.
 * A `built` thing of the painting (painted-wind.ts GROWN) takes the pool whole, as the wall and the ground beside it do: a lamp lights the wall it stands at.
 */
export function bodyMean(twin = 1, built = false): number {
  return (built ? CASTER_LIGHT.built.mean : CASTER_LIGHT.mean) / twin;
}

/** The most a pixel turned to the light takes over the pool's level there: a living body's head is capped lower than a wall (CASTER_LIGHT, `built` as bodyMean). */
export function bodyHigh(built = false): number {
  return built ? CASTER_LIGHT.built.high : CASTER_LIGHT.high;
}

/**
 * The factor a person's night light is lifted by (BODY_NIGHT, body-twins.ts): `lift` of the way in at full night (`night` 1), none by day, kept under the noon light: never
 * past the lowest channel of the noon light over the ground's light now (`base`, `noon`, painted.ts groundLight / noonLight). In steps of 0.01 (down, never past the room); 1 when BODY_NIGHT is off.
 */
export function twinLift(night: number, base: readonly number[], noon: readonly number[], n: { on: boolean; lift: number } = BODY_NIGHT): number {
  if (!n.on) return 1;
  const want = 1 + (n.lift - 1) * Math.min(1, Math.max(0, night));
  let room = Infinity;
  for (let c = 0; c < 3; c++) if (base[c]! > 1e-6) room = Math.min(room, noon[c]! / base[c]!);
  // down to the step, never up past the room: a rounded lift could carry a channel over the noon light (1e-9 keeps 1.15 from reading 1.149999...)
  return Math.floor(Math.max(1, Math.min(want, room)) * 100 + 1e-9) / 100;
}

/**
 * How a light lights its own body (a lamp its post and frame; the owner 13.12 23:0x: it lights its own body as it lights the others, within sensible bounds): its level there
 * falls off from the flame, not from the pool's centre at the foot, as the smooth level over `reach` x the flame's height, so the head is lit and the foot takes none of it.
 * A lit window lights its house so under its glass's top and `side` x its glass's half width to each side at most, so the roof over and beside a gable window keeps the ground's
 * light (queue 413).
 */
export const OWN_LIGHT = { reach: 1, side: 2 } as const;

/**
 * A lamp's lit glass by night (pool-casters.ts glassTexel): its painted lightness times `gain` at the light's colour, so a glass painted near white and one painted amber read as one
 * lit glass; its palest `core` share of pixels (each glass's own, painted.ts glassOf) keeps its painted colour, the flame's hot heart (the 14.12 probe: tinted whole, the town lamps'
 * white heart went one flat yellow).
 */
export const GLASS = { gain: 1, core: 0.2 } as const;

/**
 * The gain one pass gives per channel (0 to 1, the tint of each pass) for a flat ground of light `base` and a lamp at `strength` (0 to 1, its hour's share):
 * the pool's core takes the ground from `base` to `base + lamp x strength`, so the whole stack of `passes` passes must make that ratio: (1 + t)^passes. With `top`,
 * never past `top` (the owner's bar of 20.12: the ground under a lamp never passes its noon brightness).
 */
export function poolGain(base: readonly number[], strength: number, lamp: readonly number[] = PAINTED_POOL.lamp, top?: readonly number[]): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const b = Math.max(0.02, base[c]!);
    // the core never lights the ground past `top` (the flat ground's light at noon): a lamp lit in a bright evening adds only what is left under it
    const ratio = Math.min((b + lamp[c]! * strength) / b, top ? Math.max(1, top[c]! / b) : Infinity);
    out[c] = Math.min(1, ratio ** (1 / PAINTED_POOL.passes) - 1);
  }
  return out;
}

/**
 * How a lamp's light falls on still water, against its own green: at most `red` of it in red, at least `blue` of it in blue. A flame has next to no blue, so blue water by a torch or a lantern came
 * out green; the water keeps its own colour in the light and only grows brighter. A light that is already within the two is left as it is.
 */
export const WATER_LAMP = { red: 1.4, blue: 0.9 } as const;

/**
 * The gain a light of `gain` (poolGain over the ground light `base`) gives still water: WATER_LAMP's bounds on the light the whole stack of passes adds. With `top`, the blue given back never
 * takes the water past it, as the ground is held to its noon light (poolGain).
 */
export function waterGain(gain: readonly number[], base: readonly number[], top?: readonly number[]): [number, number, number] {
  const b = base.map((v) => Math.max(0.02, v));
  const added = gain.map((g, c) => b[c]! * ((1 + g) ** PAINTED_POOL.passes - 1));
  const of = (c: number, light: number): number => Math.min(1, (1 + light / b[c]!) ** (1 / PAINTED_POOL.passes) - 1);
  const red = WATER_LAMP.red * added[1]!;
  const blue = Math.min(WATER_LAMP.blue * added[1]!, top ? top[2]! - b[2]! : Infinity);
  return [added[0]! > red ? of(0, red) : gain[0]!, gain[1]!, added[2]! < blue ? of(2, blue) : gain[2]!];
}

/**
 * The 0..1 value the pool's texture holds for a step of share `f` of the core's light, shaped so the stack's lift (the lift of the picture's light over the night's)
 * keeps `f` of the core's lift on the green channel at the night's own light: ((1 + f x (F - 1))^(1/passes) - 1) / ((F)^(1/passes) - 1), F the core's ratio there.
 */
export function poolTexelValue(f: number, cap = true): number {
  const g = poolGain(PAINTED_POOL.nominalBase, 1)[1];
  const F = (1 + g) ** PAINTED_POOL.passes;
  const t = ((1 + f * (F - 1)) ** (1 / PAINTED_POOL.passes) - 1) / g;
  return cap ? Math.min(1, Math.max(0, t)) : Math.max(0, t);
}

/**
 * The kinds of light a painted land carries (13.11, round four, order 3): ONE table, and every light on a painted land reads its row, a torch (held or on the
 * ground), a lamp, a fire (a camp's or one on the ground), and the dev test light. A row is the light's own `lamp` colour (what it adds to the ground's flat light, per channel: the torch's warm and the lamp's
 * paler), its `reach` (a share of the table's full radius), its `strength` (a share of the night's depth) and its `flicker`: `strength` and `radius` the shares the flame moves them by, together,
 * and `every` the milliseconds of the game clock one step of the flame lasts (0 = steady). There is no second code path per kind.
 */
export type PaintedLightKind = 'elf' | 'torch' | 'lamp' | 'fire' | 'window' | 'moment';
export interface PaintedLightRow {
  lamp: readonly [number, number, number];
  reach: number;
  strength: number;
  flicker: { strength: number; radius: number; every: number };
}
/** A lit window's pool across, a share of the night pool's full radius: one tile (16 world px, 4 art px each), as the light layer's window pool (POOL_RADIUS.window). */
export const POOL_WINDOW_REACH = (16 * 4) / PAINTED_POOL.radius;
export const PAINTED_LIGHTS: Readonly<Record<PaintedLightKind, PaintedLightRow>> = {
  // the elf's own light on the ground about the feet: weak, pale and steady
  elf: { lamp: [0.7, 0.72, 0.46], reach: 0.6, strength: NIGHT_LOOK.own, flicker: { strength: 0, radius: 0, every: 0 } },
  torch: { lamp: [0.95, 0.46, 0.1], reach: NIGHT_LOOK.reach, strength: 1.1 * NIGHT_LOOK.power, flicker: { strength: 0.06, radius: 0.05, every: 120 } },
  lamp: { lamp: [0.78, 0.58, 0.3], reach: 0.9, strength: 0.9, flicker: { strength: 0, radius: 0, every: 0 } },
  // a camp fire or a fire on the ground: the torch's warmth, stronger and slower, its ring the safe ring and a little more (the depth track, #1204)
  fire: { lamp: [1, 0.5, 0.12], reach: 1, strength: 1.2, flicker: { strength: 0.07, radius: 0.04, every: 150 } },
  // a lit window (track #1204): its pool on the ground in front of its wall, a tile across as the light layer's was (POOL_RADIUS.window), and like every night pool at the camera's
  // slant; the colour its lit glass shows (WINDOW.lit), steady, and weaker than a lamp's open glass
  window: { lamp: [0.93, 0.66, 0.23], reach: POOL_WINDOW_REACH, strength: 0.3, flicker: { strength: 0, radius: 0, every: 0 } },
  // a new level (moment-light.ts): gold on the ground for under a second, on its own curve (momentLevel).
  // The brighter of two lights shows, so beside a lit torch it adds little
  moment: { lamp: [0.95, 0.75, 0.2], reach: 0.8, strength: 0.7, flicker: { strength: 0, radius: 0, every: 0 } },
};
/**
 * The lamp colour of the torch she holds: redder than a painted torch's row (blue 0.04 against 0.1) (track #1204, DECISIONS 2026-12-15).
 * Only the held torch takes it: a painted torch emitter keeps the row's colour as it shipped, whether those should take it too is for the owner.
 */
export const HELD_TORCH_LAMP = NIGHT_LOOK.torch as unknown as readonly [number, number, number];
/** The colour a light's pool adds: its row's lamp, and for the torch she holds `HELD_TORCH_LAMP`. */
export const lampOf = (kind: PaintedLightKind, held?: boolean): readonly number[] => (held === true && kind === 'torch' ? HELD_TORCH_LAMP : PAINTED_LIGHTS[kind].lamp);
/** Every kind of the night pool's table, for the dev hooks that read a kind by name. */
export const PAINTED_LIGHT_KINDS = Object.keys(PAINTED_LIGHTS) as PaintedLightKind[];

/** The five levels a flame stands at, from -2 (low) to 2 (high); a steady light stands at 0. */
export const FLAME_LEVELS = 2;

const hash32 = (n: number): number => {
  let h = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};

/**
 * The flame's level now, -2 to 2, a whole number, one value per step of the game clock: a slow wander (value noise, a random value on every fourth step, eased between them) and a quick one (a random
 * value of its own on every step), cut to five levels, so the flame moves on most steps and never by more than two levels at a time. Deterministic: the clock `ms` and the light's `seed` decide,
 * nothing is drawn at random per frame. A steady row stands at 0.
 */
export function flameLevel(row: PaintedLightRow, ms: number, seed: number = 0): number {
  const every = row.flicker.every;
  if (!every) return 0;
  const step = Math.floor(ms / every);
  const u = step / 4;
  const i = Math.floor(u);
  const f = u - i;
  const a = hash32(i * 2 + seed * 7919) / 0xffffffff;
  const b = hash32((i + 1) * 2 + seed * 7919) / 0xffffffff;
  const e = f * f * (3 - 2 * f);
  const slow = (a + (b - a) * e) * 2 - 1;
  const quick = (hash32(step * 5 + seed * 104729 + 1) / 0xffffffff) * 2 - 1;
  return Math.max(-FLAME_LEVELS, Math.min(FLAME_LEVELS, Math.round((0.5 * slow + 0.5 * quick) * 1.1 * FLAME_LEVELS)));
}

/** A light's radius (art px) and strength (a share of the lamp's colour at the night's full depth) at a flame level: the table's reach and strength, moved together by the flicker. */
export function lightNow(row: PaintedLightRow, level: number, weatherReach = 0): { radius: number; strength: number } {
  const q = level / FLAME_LEVELS;
  const reach = poolRadiusArt() * row.reach;
  const radius = Math.round(reach * (1 + row.flicker.radius * q));
  let shorter = radius;
  // Use the torch's existing stamps and stay within 5% after rounding.
  for (let i = 1; i <= weatherReach && level - i >= -FLAME_LEVELS; i++) {
    const trim = (level - i) / FLAME_LEVELS;
    const candidate = Math.round(reach * (1 + row.flicker.radius * trim));
    if (candidate >= radius * 0.95) shorter = candidate;
  }
  return { radius: shorter, strength: row.strength * (1 + row.flicker.strength * q) };
}

/** A pool box's fill key, including its position where it lights standing pieces. */
export function lightBoxKey(kind: PaintedLightKind, radius: number, gain: readonly number[], x: number, y: number, standing: boolean, share: string, lean = 0): string {
  return `${kind},${radius},${gain.map((g) => Math.round(g * 255)).join('.')},${standing ? `${x},${y}` : 0},${lean};${share}`;
}

/** Dark from 21:00 to 04:00, fading over two hours on each side (STYLE section 5). */
export const NIGHT = { from: 21, to: 4, fade: 2 } as const;

/** The two hours the gold wash comes up, and how strong it is at its peak. */
export const DUSK = { hours: [20, 5.5] as readonly number[], peak: 0.4, halfWidth: 0.75, shoulder: 0.5 } as const;

/** What the night's shade is multiplied in at, and what the dapple is worth by day. */
export const SHADE = { night: 0.5, dapple: 0.08 } as const;

/** How far the frame tightens at night, with and without the light layer. */
export const FRAME = { strengthDay: 0.3, strengthNight: 0.45, strengthPlain: 0.3, radiusDay: 0.8, radiusNight: 0.15 } as const;

/** How dark it is at a minute of the day, 0 by day to 1 at full night. */
export function nightAt(minute: Minute): number {
  const hour = minute / 60;
  if (hour >= NIGHT.from || hour < NIGHT.to) return 1;
  if (hour >= NIGHT.from - NIGHT.fade) return (hour - (NIGHT.from - NIGHT.fade)) / NIGHT.fade;
  if (hour < NIGHT.to + NIGHT.fade) return ((NIGHT.to + NIGHT.fade) - hour) / NIGHT.fade;
  return 0;
}

/** One key of the hour table: the wash's colour and strength at an hour of the day. */
export interface LightKey {
  /** minutes of the day, 0 to 1439 */
  at: number;
  tint: number;
  /** strength at that hour, in whole percent */
  pct: number;
}

/** Reads `params.light.keys` into minutes of the day, sorted, so the scene needs no parsing. */
export function tableOf(keys: readonly { at: string; tint: string; pct: number }[]): LightKey[] {
  return keys
    .map((k) => {
      const [h, m] = k.at.split(':').map(Number) as [number, number];
      return { at: h * 60 + m, tint: Number.parseInt(k.tint.slice(1), 16), pct: k.pct };
    })
    .sort((a, b) => a.at - b.at);
}

/**
 * The wash at a minute of the day: the strength steps evenly between the two keys around the hour, and the
 * colour is the next key's (LIGHTING section 6), so every minute's wash is a palette colour and never a mix
 * of two. Before the first key and after the last, the table is read as a ring across midnight.
 */
export function washAt(table: readonly LightKey[], minute: Minute): { tint: number; alpha: number } {
  if (table.length === 0) return { tint: 0, alpha: 0 };
  const first = table[0]!;
  if (table.length === 1) return { tint: first.tint, alpha: first.pct / 100 };
  const last = table[table.length - 1]!;
  // the table is a ring: a stretch may cross midnight, so the minutes before the first key are read as the
  // hours after the last one, and the two ends are the same stretch as any pair in between (the first key again, a day on, closes it)
  const m = minute < first.at ? minute + MINUTES : minute;
  for (let i = 0; i < table.length; i += 1) {
    const a = table[i]!;
    const b = i + 1 < table.length ? table[i + 1]! : first;
    const bAt = i + 1 < table.length ? b.at : first.at + MINUTES;
    if (m < a.at || m > bAt) continue;
    const span = bAt - a.at;
    const t = span === 0 ? 0 : (m - a.at) / span;
    // on a key the key's own colour; past it, the colour the stretch is heading to
    return { tint: m === a.at ? a.tint : b.tint, alpha: Math.round(a.pct + (b.pct - a.pct) * t) / 100 };
  }
  return { tint: last.tint, alpha: last.pct / 100 };
}

/** How close an hour is to one of the dusk's two, 0 to 1: flat within half an hour of the centre, then falling away over the shoulder. */
export function warmth(hour: number, centre: number): number {
  return Math.max(0, Math.min(1, 1 - Math.max(0, Math.abs(hour - centre) - DUSK.shoulder) / DUSK.halfWidth));
}

/** How strong the gold wash is at a minute of the day, before its peak. */
export function duskAt(minute: Minute): number {
  const hour = minute / 60;
  return DUSK.peak * Math.max(...DUSK.hours.map((centre) => warmth(hour, centre)));
}

/** The night shade's alpha. */
export function shadeAt(night: number): number {
  return SHADE.night * night;
}

/** The leaf dapple's alpha: it fades out as the night comes in. */
export function dappleAt(night: number): number {
  return SHADE.dapple * (1 - night);
}

/** The frame's vignette at an hour, the same numbers world.ts drew by hand. */
export function frameAt(night: number, rich: boolean): { strength: number; radius: number } {
  return {
    strength: FRAME.strengthDay + (rich ? FRAME.strengthNight : FRAME.strengthPlain) * night,
    radius: FRAME.radiusDay - FRAME.radiusNight * night,
  };
}

/**
 * The frame's ink alpha (0..1) at a distance `d` from the middle of the screen, in screen widths and heights (0.5 is
 * the middle of an edge). The curve is the vignette's own, a sine of the distance toward ink. By night it is whole,
 * the dark the owner asked for; by day it is held at nothing until the outer ~15% of the way to the edge, so the frame
 * is an edge and not a veil over the whole phone (the grass at 40% of the way out keeps its own colour).
 */
export function frameAlpha(d: number, look: { strength: number; radius: number }, night: number): number {
  const curve = d <= look.radius ? Math.max(0, Math.sin((d / look.radius) * 3.14 * look.strength)) : 1;
  const t = Math.min(1, Math.max(0, (d - FRAME_EDGE.from) / (FRAME_EDGE.to - FRAME_EDGE.from)));
  const edge = t * t * (3 - 2 * t);
  return curve * (night + (1 - night) * edge);
}

/** Where the day's frame begins and is whole, as a distance from the middle (the middle of an edge is 0.5). */
const FRAME_EDGE = { from: 0.36, to: 0.48 };

/** The hour a minute of the day falls in, 0 to 23. */
export function hourAt(minute: Minute): number {
  return Math.floor(minute / 60);
}

// ------------------------------------------------------------ the lighting ladder (LIGHTING.md, the owner's C of 30.10)

/** One step of a light's pool: up to this share of the radius, this colour added at this strength (whole percent). */
export interface PoolStep {
  edge: number;
  tint: number;
  pct: number;
}

/** The added-light steps for windows and fires (LIGHTING section 3 B). Standing lamps keep the first step's centre colour. */
export const POOL_STEPS: readonly PoolStep[] = [
  { edge: 0.25, tint: 0xf8de62, pct: 24 },
  { edge: 0.5, tint: 0xeda83a, pct: 18 },
  { edge: 0.75, tint: 0xeda83a, pct: 12 },
  { edge: 1, tint: 0xb8661f, pct: 8 },
];

/** The checker at a step's edge, as a share of the radius on each side (STYLE 2: dither only where two steps meet). */
export const POOL_DITHER = 0.03;

/** What gives light, and so how big its pool is and the hour it paints from. */
export type LightKind = 'lamp' | 'window' | 'fire';

/**
 * A pool's radii in tiles, across and down: a lamp 1.5, a fire 2, a lit window an ellipse on the ground in front of its wall, as tall as the
 * game's slant makes a circle on the ground (ring.ts SQUASH, the engine's 0.5: it was 0.625, a slant of 38.7 degrees no other ellipse in the game keeps).
 */
export const POOL_RADIUS: Readonly<Record<LightKind, readonly [number, number]>> = { lamp: [1.5, 1.5], fire: [2, 2], window: [1, SQUASH] };

/** The standing lamp's warm light and shade relief share one falloff. `d` is a fraction of the pool radius. */
export function lampPoolWeight(d: number): number {
  const core = 0.125;
  const t = Math.max(0, Math.min(1, (1 - d) / (1 - core)));
  return t * t * (3 - 2 * t);
}

/**
 * A lamp's head: three small steps of `#f8de62` added, in art px from the head: 30% within 6, 20% within 9, 12% within 12.
 * The lantern's own glass is already the brightest thing in the frame, so the centre stays low (the owner, 06.12: the old 75% centre washed the head out
 * and its edge read as a flat yellow circle, and his pick of the softer centre); the halo a little stronger than the first soft trial (24/16/10, one quarter more: the manager, 06.12 16:4x).
 */
export const HEAD_GLOW = { tint: 0xf8de62, steps: [{ r: 6, pct: 10 }, { r: 9, pct: 8 }, { r: 12, pct: 12 }] } as const;

/** where a painted lamp head's smooth glow ends, art px from the head: past the last step by as much as the last step's ring is wide */
export function headGlowEnd(): number {
  const s = HEAD_GLOW.steps;
  const last = s[s.length - 1]!.r;
  return last + (last - s[s.length - 2]!.r);
}

/**
 * A painted land's lamp head glow as one smooth curve of the distance `d` from the head, art px, in percent of `HEAD_GLOW.tint` (night-pool-smooth, the owner 14.12: no
 * circle round a lamp). The steps are drawn over each other, so each inner disc replaces the outer ones: the head shows the first step's level at its centre (kept low, the
 * glass is the brightest thing) and a brighter ring outside it, the circle. The curve keeps that centre level, flat out to `a`, then falls straight to 0 at `headGlowEnd`,
 * with `a` chosen so the light it adds over its disc equals the steps' (a^2 + a end + end^2 = 3 E / p). No ring, the same light, the same centre. The classic door keeps the steps.
 */
export function headGlowPct(d: number): number {
  const s = HEAD_GLOW.steps;
  const p: number = s[0]!.pct;
  const end = headGlowEnd();
  // the light the steps show, each ring at its own step's level (an inner disc covers the outer ones): sum of pct x (r^2 - r_inner^2), pi left out
  let e = 0;
  let r0 = 0;
  for (const q of s) {
    e += q.pct * (q.r * q.r - r0 * r0);
    r0 = q.r;
  }
  const k = (3 * e) / p - end * end;
  const a = (-end + Math.sqrt(end * end + 4 * k)) / 2;
  if (d <= a) return p;
  if (d >= end) return 0;
  return (p * (end - d)) / (end - a);
}

/** A lamp in the world: `x`, `y` the post's foot, where its pool lies; `head` the lit glass's height above the foot. World px. */
export interface Lamp {
  x: number;
  y: number;
  head: number;
}

/**
 * The lamps painted into a land's ground, with no map prop of their own: its lamp heads (derived from its pieces' emitters, painted-emitters.ts: x, y of the lit glass and the
 * post's foot row, in scene px, 4 to a world px) set in the world from the land's corner `ox`, `oy`. One list, read by the night pool and by the light layer's glow.
 */
export function paintedLamps(heads: readonly (readonly [number, number, number])[], ox: number, oy: number): Lamp[] {
  return heads.map(([x, y, foot]) => ({ x: ox + x / 4, y: oy + foot / 4, head: (foot - y) / 4 }));
}

/**
 * The night pool's lamp lights now: a pool at each lamp's foot, its light at the head's height for the bodies it lights, at the hour's share (GATES.lamp, in steps of 1/20, so the dusk lights the pieces again a few times
 * and not every minute), none by day, and none for a lamp whose pool cannot reach the view (a world rectangle).
 */
export function lampLights(
  lamps: readonly Lamp[],
  minute: Minute,
  view: { x: number; y: number; width: number; height: number },
  seed: number = 41,
  kind: 'lamp' | 'window' = 'lamp',
  storm: number = 0,
): { x: number; y: number; kind: 'lamp' | 'window'; seed: number; share: number; high: number; of?: number; glass?: readonly [number, number] }[] {
  const share = Math.round(poolAt(minute, kind, storm) * 20) / 20;
  if (share <= 0) return [];
  // the pool's radius at the flame's widest (a lamp's glass holds it still today), art px to world px
  const reach = lightNow(PAINTED_LIGHTS[kind], FLAME_LEVELS).radius / 4;
  const out: { x: number; y: number; kind: 'lamp' | 'window'; seed: number; share: number; high: number }[] = [];
  for (const [k, l] of lamps.entries()) {
    const near = l.x > view.x - reach && l.x < view.x + view.width + reach && l.y > view.y - reach && l.y < view.y + view.height + reach;
    if (near) out.push({ x: l.x, y: l.y, kind, seed: seed + k, share, high: l.head });
  }
  return out;
}

/**
 * The night pool's lit windows now (track #1204): a lit window is one more kind of the night pool, read as a lamp is (GATES.window, none by day), its pool on the ground in front of
 * its wall and its light at the glass's height. Drawn under the sprites like every night pool, so a body standing in it is lit by its own normal map and the pool is not painted over it.
 */
export function windowLights(windows: readonly Lamp[], minute: Minute, view: { x: number; y: number; width: number; height: number }, storm: number = 0): ReturnType<typeof lampLights> {
  return lampLights(windows, minute, view, 71, 'window', storm);
}

/**
 * A painted land's lit windows now (track #1204, L13): each window is its house's, and its pool takes the hour's window gate times its house's own share (houseLit), in steps of
 * 1/20, so a house going dark fades its pool with its pane. A house lit by the one who lives there brings its share itself (`own`, home-hours.ts homeLamp). None for a dark house, by day, or for a window whose pool cannot reach the view.
 */
export function houseWindowLights(
  windows: readonly (Lamp & { house: string; rank?: HouseRank; own?: number; piece?: number; glass?: readonly [number, number] })[],
  minute: Minute,
  view: { x: number; y: number; width: number; height: number },
  seed: number,
  dawn: number = HOUSE_NIGHT.dawn,
  storm: number = 0,
): ReturnType<typeof lampLights> {
  if (poolAt(minute, 'window', storm) <= 0) return [];
  const reach = lightNow(PAINTED_LIGHTS.window, FLAME_LEVELS).radius / 4;
  const out: ReturnType<typeof lampLights> = [];
  for (const [k, l] of windows.entries()) {
    const share = Math.round(houseShare(l.house, minute, seed, l.rank, dawn, storm, l.own) * 20) / 20;
    if (share <= 0) continue;
    const near = l.x > view.x - reach && l.x < view.x + view.width + reach && l.y > view.y - reach && l.y < view.y + view.height + reach;
    // `of`: the house that draws the window, which its light lights as its own, bounded (pool-casters.ts readyLights), below its glass's top (`glass`, its half size)
    if (near) out.push({ x: l.x, y: l.y, kind: 'window', seed: 91 + k, share, high: l.head, ...(l.piece === undefined ? {} : { of: l.piece }), ...(l.glass === undefined ? {} : { glass: l.glass }) });
  }
  return out;
}

/** A lit window: the glass pixels of the building's own sprite in the fire ramp, the light pane the brighter (STYLE 5). */
export const WINDOW = { glass: [0x8f94a8, 0xc6cad6], lit: [0xeda83a, 0xf8de62] } as const;

/**
 * When a kind of light paints (the owner, 30.10, question 2): lamps and lit windows from 17:00 at half strength,
 * full by 19:00, none by day; a burning fire from 16:30, rising from nothing as the sun goes down
 * (at half strength it lay a yellow pool on the sunlit grass). The morning is the evening backwards: full until `fade`,
 * down to `from` by `off`, then out. Minutes of the day.
 */
export const GATES: Readonly<Record<LightKind, { on: number; full: number; fade: number; off: number; from: number }>> = {
  lamp: { on: 17 * 60, full: 19 * 60, fade: 5 * 60, off: 7 * 60, from: 0.5 },
  window: { on: 17 * 60, full: 19 * 60, fade: 5 * 60, off: 7 * 60, from: 0.5 },
  fire: { on: 16 * 60 + 30, full: 18 * 60 + 30, fade: 5 * 60 + 30, off: 7 * 60 + 30, from: 0 },
};

/**
 * How deep a light's pool is drawn, 0 to 1, its share included. A lamp, a lit window and a fire keep their own hours (GATES), which their producers carry in `share` (lampLights,
 * windowLights, houseWindowLights, world.ts fireLights), so a lamp whose glass is lit lays its pool from 17:00. The lights she holds, and any light that carries no share (a dev light,
 * a painted torch), follow the night (`night`, nightAt). Until 20.12 every pool was also multiplied by the night, so a lamp laid none before 19:00 and half at 20:00 (the owner's
 * eye on the evening pair, 20.12).
 */
export function lightDepth(l: { kind: PaintedLightKind; held?: boolean; share?: number }, night: number): number {
  const ownHours = l.held !== true && l.share !== undefined && (l.kind === 'lamp' || l.kind === 'window' || l.kind === 'fire');
  return ownHours ? l.share! : night * (l.share ?? 1);
}

/** How far past its noon light a fire may take the bright ground in red and green, and the share of its own strength it always keeps. */
export const FIRE_TOP = { noon: 1.45, least: 0.45 } as const;

/**
 * The gain of a light on the ground (poolGain) by its kind. A lamp and a window stop at the ground's noon light, channel by channel. A fire on pale ground in the evening
 * is weakened as one light instead: a bound for each channel would hold its red first and turn what is left green, and with none the ground burns out to a flat yellow.
 */
export function groundGain(kind: PaintedLightKind, base: readonly number[], strength: number, lamp: readonly number[], noon?: readonly number[]): [number, number, number] {
  if (kind !== 'fire' || !noon) return poolGain(base, strength, lamp, noonBound(kind) ? noon : undefined);
  const room = Math.min(...[0, 1].map((c) => (FIRE_TOP.noon * noon[c]! - Math.max(0.02, base[c]!)) / lamp[c]!));
  return poolGain(base, Math.min(strength, Math.max(FIRE_TOP.least, room)), lamp);
}

/**
 * Whether a light's pool is bound by the ground's noon brightness (poolGain's `top`): a street lamp and a lit window, the owner's bar of 20.12 ("the ground under a street lamp does not
 * pass its noon brightness"). A fire's and a torch's cores pass noon at night as they shipped (fire 1.37, torch 1.22 on red against noon's 0.91); whether they too are bound is the owner's.
 */
export function noonBound(kind: PaintedLightKind): boolean {
  return kind === 'lamp' || kind === 'window';
}

/** How strongly a kind of light paints its pool at a minute of the day, 0 by day to 1 at night; `storm` is the share a dark storm by day lights it with (storm-light.ts stormShare). */
export function poolAt(minute: Minute, kind: LightKind, storm: number = 0): number {
  return Math.max(storm, gateAt(minute, kind));
}
function gateAt(minute: Minute, kind: LightKind): number {
  const g = GATES[kind];
  const m = ((minute % MINUTES) + MINUTES) % MINUTES;
  if (m >= g.full || m < g.fade) return 1;
  if (m >= g.on) return g.from + ((1 - g.from) * (m - g.on)) / (g.full - g.on);
  if (m < g.off) return 1 - ((1 - g.from) * (m - g.fade)) / (g.off - g.fade);
  return 0;
}

/** Whether any of the night's own lights (GATES) has its hour now, from the fires' 16:30 to their 07:30, or a dark storm by day lights them. */
export function poolHour(minute: Minute, storm: number = 0): boolean {
  return storm > 0 || (Object.keys(GATES) as LightKind[]).some((kind) => poolAt(minute, kind) > 0);
}

/**
 * A house's windows by night (track #1204, the owner's light note L13 of 15.11 and his word of 29.11): every house lights from sunset, then each goes dark at its own minute through
 * the night, some light again for a spell after midnight, and all are dark by the land's dawn. Each house's minutes come from its
 * piece id and the world's seed, so every player sees the same house lit. The evening is long: every house is lit from two minutes past 18:00 to 22:27, then they go out one by one, about three in ten lit at 01:00. A change of
 * light is a fade of `fade` minutes, never a flicker. Minutes of the day; a night runs from `lit` to the land's dawn across midnight. The last window is out by the dawn: the
 * first row of the land's light table whose ambient leaves the night's level (painted-table.ts dawnOf, 06:30 today), the owner's word of 13.12, "by the sunrise, when there is
 * enough light for the players". A relight spell may run up to it less the fade, so a few windows may still burn in the grey dawn.
 */
export const HOUSE_NIGHT = {
  /** the first house lights at sunset, the last `litSpread` minutes after */
  lit: 17 * 60,
  litSpread: 60,
  /** the minutes a house's light goes out in: from 22:30 to 02:00 */
  outFrom: 22 * 60 + 30,
  outSpread: 3.5 * 60,
  /** one house in `againOneIn` lights again for a spell: it starts between 00:00 and 03:30 and lasts 20 to 60 minutes */
  againOneIn: 3,
  againFrom: 0,
  againSpread: 210,
  spellMin: 20,
  spellSpread: 40,
  /** the dawn where no light table gives one (a test, a land with no table): the tables' sunrise, 05:30 */
  dawn: 5 * 60 + 30,
  fade: 3,
} as const;

/** A piece id (or any name) and the seed to 32 bits: one string's own hash, so a house keeps its minutes when other houses are added. */
export function houseHash(id: string, seed: number): number {
  let h = 0x811c9dc5 ^ (seed | 0);
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return hash32(h);
}

/**
 * A house's place among its land's houses, for `houseMinutes`: `k` of `n` in the order of their hashes (houseRanks). A land of a few houses drawn each on its own lands far from
 * the profile by chance (under the first hours, 21:00 to 02:00, 8 houses gave none lit at 01:00); with its place, each house goes out inside its own slice of the night, so the land holds the profile.
 */
export type HouseRank = { k: number; n: number };

/** Every house of a land with its place (HouseRank): ids in the order of their hashes, ties by id. The same ids and seed give the same places. */
export function houseRanks(ids: readonly string[], seed: number): Map<string, HouseRank> {
  const uniq = [...new Set(ids)].sort((a, b) => houseHash(a, seed) - houseHash(b, seed) || (a < b ? -1 : a > b ? 1 : 0));
  return new Map(uniq.map((id, k) => [id, { k, n: uniq.length }]));
}

/**
 * A house's own minutes of the night (minutes after the day's start, past midnight as 1440 and more): when it lights, when it goes out, and its spell lit again if it has one.
 * With its place among its land's houses (`rank`), it goes out inside slice k of n of the hours lights go out in; alone, anywhere in them.
 */
export function houseMinutes(id: string, seed: number, rank?: HouseRank, dawn: number = HOUSE_NIGHT.dawn): { on: number; out: number; again?: [number, number] } {
  const N = HOUSE_NIGHT;
  const h = houseHash(id, seed);
  const pick = (salt: number, n: number): number => hash32(h ^ salt) % n;
  const on = N.lit + pick(0x1, N.litSpread);
  // a land whose day comes early: no house is still lit at its dawn, each fades out before it
  const last = MINUTES + dawn - N.fade;
  const out = Math.min(last, rank && rank.n > 0 ? N.outFrom + Math.floor(((rank.k + (hash32(h ^ 0x2) % 1000) / 1000) * N.outSpread) / rank.n) : N.outFrom + pick(0x2, N.outSpread));
  if (pick(0x3, N.againOneIn) !== 0) return { on, out };
  const start = Math.max(out + 2 * N.fade + 10, MINUTES + N.againFrom + pick(0x4, N.againSpread));
  const end = Math.min(start + N.spellMin + pick(0x5, N.spellSpread), last);
  return end > start + 2 * N.fade ? { on, out, again: [start, end] } : { on, out };
}

/** How lit a house's windows are at a minute of the day: 0 dark (shown as painted), 1 lit, a fade of HOUSE_NIGHT.fade minutes between. None by day. */
export function houseLit(id: string, minute: Minute, seed: number, rank?: HouseRank, dawn: number = HOUSE_NIGHT.dawn): number {
  const N = HOUSE_NIGHT;
  const m0 = ((minute % MINUTES) + MINUTES) % MINUTES;
  // the night's clock: after midnight counts on from 1440, so a night is one run of minutes
  const m = m0 < N.lit ? m0 + MINUTES : m0;
  if (m >= MINUTES + dawn) return 0;
  const t = houseMinutes(id, seed, rank, dawn);
  const span = (a: number, b: number): number => Math.max(0, Math.min(1, (m - a) / N.fade, (b - m) / N.fade));
  return Math.max(span(t.on, t.out), t.again ? span(t.again[0], t.again[1]) : 0);
}

/** What a house's windows show at a minute: the hour's window gate times the house's own share (`own`, where the one who lives there gives it), and in a dark storm by day (`storm`) the storm lights the house in proportion to its own share, or in full if it has no owner override. */
export function houseShare(id: string, minute: Minute, seed: number, rank?: HouseRank, dawn: number = HOUSE_NIGHT.dawn, storm: number = 0, own?: number): number {
  const gate = poolAt(minute, 'window');
  return Math.max(storm * (own ?? 1), gate > 0 ? gate * (own ?? houseLit(id, minute, seed, rank, dawn)) : 0);
}

/** The game minutes a sleeping house's fire takes to burn down, and to draw again at the land's dawn (30 are 25 s of play). */
export const HEARTH_FADE = 30;

/**
 * How much smoke a house's chimney gives at a minute of the day, 0 to 1: all of it by day and through the evening, thinner from the minute its windows go out (houseMinutes, the
 * house's one clock), none while it sleeps, and up again from the land's dawn. A spell lit again in the night is a candle: the hearth stays cold.
 */
export function houseSmoke(id: string, minute: Minute, seed: number, rank?: HouseRank, dawn: number = HOUSE_NIGHT.dawn): number {
  const m0 = ((minute % MINUTES) + MINUTES) % MINUTES;
  const m = m0 < HOUSE_NIGHT.lit ? m0 + MINUTES : m0;
  const burnt = 1 - (m - houseMinutes(id, seed, rank, dawn).out) / HEARTH_FADE;
  const drawn = (m - MINUTES - dawn) / HEARTH_FADE;
  return Math.max(0, Math.min(1, Math.max(burnt, drawn)));
}

/**
 * The step of a pool a point falls in: `d` is its distance from the centre as a share of the radius, `odd` the
 * checker's parity at that pixel, so a step's edge is a dither `POOL_DITHER` wide. -1 outside the pool.
 */
export function poolStep(d: number, odd: boolean, steps: readonly { edge: number }[] = POOL_STEPS): number {
  const e = d + (odd ? 1 : -1) * POOL_DITHER;
  for (let i = 0; i < steps.length; i += 1) if (e <= steps[i]!.edge) return i;
  return -1;
}

/**
 * One step's disc as a whole-pixel mask, `rx` by `ry` art px of radius: 1 where the pool's step is this one or
 * brighter, so the steps drawn from the outside in leave each pixel at the brightest step that reaches it.
 */
export function poolDisc(rx: number, ry: number, step: number, steps: readonly { edge: number }[] = POOL_STEPS): { w: number; h: number; mask: Uint8Array } {
  const w = 2 * Math.ceil(rx) + 1;
  const h = 2 * Math.ceil(ry) + 1;
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const s = poolStep(Math.hypot((x - cx) / rx, (y - cy) / ry), (x + y) % 2 === 1, steps);
      if (s >= 0 && s <= step) mask[y * w + x] = 1;
    }
  }
  return { w, h, mask };
}

/** A step's added light as the bytes a layer stores: the colour times its strength times the hour's gate. */
export function poolColour(step: PoolStep, gate: number): number {
  const k = (step.pct / 100) * Math.max(0, Math.min(1, gate));
  const ch = (shift: number) => Math.round(((step.tint >> shift) & 0xff) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * STYLE 5: windows and fires cut their pools out of the night's shade in two hard steps, no tint inside and half the tint
 * in a ring around it. `inner` is the share of the radius cut clean; to the rim the shade is kept at `ring`.
 */
export const CUT = { inner: 0.5, ring: 0.5 } as const;

/** How much of the hour's shade a pixel keeps at `d` (a share of the radius) from a light, before the hour's gate. */
export function cutAt(d: number, odd: boolean): number {
  const s = poolStep(d, odd, [{ edge: CUT.inner }, { edge: 1 }]);
  return s === 0 ? 0 : s === 1 ? CUT.ring : 1;
}

/** The shade kept inside a cut once the hour's gate is read: a half-lit lamp cuts half as deep. */
export function cutKeep(keep: number, gate: number): number {
  return 1 - (1 - keep) * Math.max(0, Math.min(1, gate));
}

/** Luma, Rec. 709 on the encoded channels, 0 to 1: what the readability floor is measured in. */
export function lumaOf(rgb: number): number {
  return (0.2126 * ((rgb >> 16) & 0xff) + 0.7152 * ((rgb >> 8) & 0xff) + 0.0722 * (rgb & 0xff)) / 255;
}

/**
 * The night kept readable (the owner, 30.10, on question 3): inside a light's pool, and in the ring around the
 * player, the ground keeps at least `floor` luma. `READ.ring` is the ring's radius in tiles; `READ.ground` is
 * the ground the floor is held for, the meadow's middle green; the floor itself and the fog's cap are numbers
 * in `params.light.read`, so the owner can judge them on the live preview.
 */
export const READ = { ring: 3, ground: 0x4c9a3f, floor: 22, fog: 40 } as const;

/**
 * The most a multiply shade of colour `ink` may cover before a ground of luma `ground` falls under `floor`:
 * ground x (1 - a + a x ink) >= floor. 1 when the ground is already at or under the floor's need.
 */
export function readableAlpha(floor: number, ground: number, ink: number): number {
  if (ground <= 0 || floor >= ground) return 0;
  return Math.max(0, Math.min(1, (1 - floor / ground) / (1 - ink)));
}

/** The cloud shade by day, faded with the night: half the night's fade and it is gone (by 20:00, from 05:00). */
export function cloudAt(night: number): number {
  return Math.max(0, 1 - 2 * night);
}

/**
 * A fog bank's alpha: the sky's own curve and the night's lift (sky.ts), and at night no more than `nightCap`,
 * so a bank cannot stack on the night's shade past what the floor allows. By day the lift's own cap holds.
 */
export function bankAt(fog: number, weight: number, night: number, nightCap: number): number {
  const lifted = Math.min(BANK_NIGHT_LIFT.cap, fog * weight * (1 + BANK_NIGHT_LIFT.gain * night));
  const cap = BANK_NIGHT_LIFT.cap + (Math.min(BANK_NIGHT_LIFT.cap, nightCap) - BANK_NIGHT_LIFT.cap) * Math.max(0, Math.min(1, night));
  return Math.min(lifted, cap);
}

// ------------------------------------------------------------ body light (STYLE 4)

/** The shared ramps a sprite is drawn in, dark to light (STYLE 2): a step of body light moves a pixel along its ramp. */
export const RAMPS: readonly (readonly number[])[] = [
  [0x1b1a2e, 0x3a3554, 0x5d6177, 0x8f94a8, 0xc6cad6, 0xf5f4ef],
  [0x1f3d2b, 0x2e6b3b, 0x4c9a3f, 0x84c450, 0xc8e88a],
  [0x3d2618, 0x6e4226, 0x9e6b3c, 0xc99a5e, 0xebd3a2],
  [0x172a52, 0x275a99, 0x3f8fd1, 0x7cc4ec, 0xc4ecf8],
  [0x5e1c28, 0xa8302f, 0xe2533f, 0xf6a07f],
  [0xb8661f, 0xeda83a, 0xf8de62],
  [0xd38c66, 0xf3c7a0],
  [0x5b3373, 0x9a5bb0],
];

/** STYLE 4: 4 art px on each side of a body; none when the sun stands within this share of a height of noon. */
export const BODY = { px: 4, noon: 0.15, ink: 0x1b1a2e, dark: 0.85, light: 1.12 } as const;

/**
 * Whether a body wears this light: the figure and the town's people in the pixel world, nobody on a painted land. There a body takes the hour's light from the renderer and the lamps' from the
 * night pool, and this one is a flat copy that takes neither: at 22:00 it stood round Maru's night-dark front at its daylight strength.
 */
export const wearsBodyLight = (person: boolean, painted: boolean): boolean => person && !painted;

/** The side of a body the light comes from: the sun's shear leans the shadow away from it. */
export function litSide(sx: number): 'left' | 'right' | undefined {
  if (Math.abs(sx) < BODY.noon) return undefined;
  return sx > 0 ? 'left' : 'right';
}

/**
 * A pixel one step lighter (`+1`) or darker (`-1`) on its ramp. The ink outline stays ink. A colour no ramp holds
 * (a drawn rich sprite's own shade) is scaled by `BODY.dark` or `BODY.light` instead, the nearest to a step.
 */
export function bodyStep(rgb: number, step: 1 | -1): number {
  if (rgb === BODY.ink) return rgb;
  for (const ramp of RAMPS) {
    const i = ramp.indexOf(rgb);
    if (i < 0) continue;
    return ramp[Math.max(0, Math.min(ramp.length - 1, i + step))]!;
  }
  const k = step > 0 ? BODY.light : BODY.dark;
  const ch = (shift: number) => Math.min(255, Math.round(((rgb >> shift) & 0xff) * k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * The body light over one frame's pixels (RGBA bytes, `w` wide): in every row, the `BODY.px` solid pixels on the lit
 * side one step lighter and as many on the far side one step darker. Writes into `out`, which starts clear: the
 * result is an overlay of only the pixels that changed.
 */
export function bodyLight(src: Uint8ClampedArray | Uint8Array, w: number, h: number, side: 'left' | 'right', out: Uint8ClampedArray | Uint8Array, px: number = BODY.px): void {
  for (let y = 0; y < h; y += 1) {
    const solid: number[] = [];
    for (let x = 0; x < w; x += 1) if ((src[4 * (y * w + x) + 3] ?? 0) >= 128) solid.push(x);
    if (solid.length === 0) continue;
    const n = Math.min(px, Math.floor(solid.length / 2));
    const lead = solid.slice(0, n);
    const tail = solid.slice(solid.length - n);
    const lit = side === 'left' ? lead : tail;
    const dim = side === 'left' ? tail : lead;
    for (const [xs, step] of [[lit, 1], [dim, -1]] as const) {
      for (const x of xs) {
        const i = 4 * (y * w + x);
        const rgb = ((src[i] ?? 0) << 16) | ((src[i + 1] ?? 0) << 8) | (src[i + 2] ?? 0);
        const c = bodyStep(rgb, step);
        if (c === rgb) continue;
        out[i] = (c >> 16) & 0xff;
        out[i + 1] = (c >> 8) & 0xff;
        out[i + 2] = c & 0xff;
        out[i + 3] = 255;
      }
    }
  }
}

/**
 * A light's sun by night (STYLE 4 "Night"): a body standing in a pool casts away from the light's foot, longer the
 * farther it stands, at the shadow's own alpha times the pool's gate. Undefined outside the pool: nothing casts. `ground`: how far from the light the feet stand on the
 * ground, as the pool reads it (a night pool lies at the camera's slant, light-layer.ts nightSun); the plain distance when left out.
 */
export function poolSun(dx: number, dy: number, radius: number, alpha: number, gate: number, ground?: number): { up: true; sx: number; sy: number; length: number; alpha: number } | undefined {
  const d = ground ?? Math.hypot(dx, dy);
  if (gate <= 0 || d > radius || radius <= 0) return undefined;
  // in whole steps (a sixteenth of a turn, a tenth of a height), so a body walking in a pool reuses a few shadows
  const length = Math.round(10 * (0.3 + 0.8 * (d / radius))) / 10;
  // a body right on the light's foot casts straight back, as under a noon sun
  const turn = d === 0 ? -Math.PI / 2 : Math.round((Math.atan2(dy, dx) / (2 * Math.PI)) * 16) * ((2 * Math.PI) / 16);
  const sx = Math.round(Math.cos(turn) * length * 1000) / 1000;
  const sy = Math.round(Math.sin(turn) * length * 1000) / 1000;
  return { up: true, sx, sy, length, alpha: alpha * gate };
}

/** Whether the classic land draws sun dust at a minute: not with the sun down, on a clear day, under an overcast sky (rain and fog: the sun is behind the weather), or before the late afternoon. */
export function sunDustAt(minute: Minute, sunUp: boolean, cloudy: boolean, overcast: boolean): boolean {
  return sunUp && cloudy && !overcast && minute > 15 * 60 + 30;
}
