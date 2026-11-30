/**
 * The town's lights on the painted valley (valley step F3b, public #1030, the owner's answer of 29.11): the street lamps, the windows and the evening's mist, drawn by the grade pass
 * (painted-grade.ts) in screen space from the hour and the camera. Pure, so a test can pin every number and the fit can read them without a renderer.
 *
 * ONE rule for every street lamp: the `lamp` row of light.ts PAINTED_LIGHTS (its colour, its reach, its strength), no per-lamp numbers; the table (painted-town-light.json) holds only where each
 * lamp and window stands in the painting (art pixels of the land's picture) and the hours. A pool is the lamp's own light added to the ground's (poolGain's rule: the ground shows
 * `albedo x (base + lamp x f)`, a gain per channel on the picture), but its fall is one smooth bump, `(1 - r^2)^3`, never the lantern's seven steps with a dither: the owner asked for a light that blends
 * softly, and STYLE section 5 allows a soft halo (the engine's layers may be continuous). The bump and its slope are both zero at its edge, so no rim can be seen.
 *
 * The hours are the owner's of 30.10 (DECISIONS 2026-10-30, LIGHTING.md): lamps and lit windows from 17:00 at half, full by 19:00, none by day; `on` below is that ring, with the morning's
 * mirror (full until 05:00, half at 06:00, none by 07:00).
 *
 * The mist: the owner's rule of 29.11 for the evening, "if it really is fog, it must always be around the figure and thicken gradually toward the screen's edges; if the figure walks, the focus stays
 * on her". The air is clear out to `clear` screen heights from the figure and thickens to `full` heights, one smoothstep, centred on her and following her, up to `max` of the mist's colour.
 */
import { PAINTED_LIGHTS } from './light';

export interface TownLightData {
  /** where each light stands in a land's picture (art px), by the land's scene id: a lamp is [glass x, glass y, foot y] */
  scenes: Record<string, { lamps: [number, number, number][]; windows: [number, number, number, number][]; /** ids of map props the picture already draws: they keep tile, note and quest, and draw nothing */ drawnIn?: string[] }>;
  /** the ring of [minute, level 0..1] that lamps and windows follow, a straight line between the points, round the clock */
  on: [number, number][];
  /** every street lamp: the pool's radius in art px, and a ring of [minute, share] of the `lamp` row's strength (the row's colour is the rule; the town sets how much of it a street lamp gives at each hour: a little at sunset, where the ground is still bright, the whole of it in the dark), and the least ground light the gain divides by */
  lamp: { radius: number; scale: [number, number][]; floor: number };
  /** the lantern glass of a lamp: the core's radius, art px, and its colour (emissive) */
  glass: { radius: number; colour: [number, number, number] };
  window: {
    /** the glass in the fire ramp (STYLE section 5), per channel 0..1, and how dark the bars between the panes go (a share of it) */
    colour: [number, number, number];
    bars: number;
    /** the soft halo a lit window bleeds into the air: radius in art px, its own light per channel (added to the ground's as a lamp's is), and the strength of it */
    halo: { radius: number; lamp: [number, number, number]; strength: number };
  };
  mist: {
    /** [minute, level 0..1] ring of the evening's mist, the same kind of line as `on` */
    on: [number, number][];
    /** the air is clear out to `clear` screen heights from the figure and full at `full` heights */
    clear: number;
    full: number;
    /** the share of the mist's colour at its thickest */
    max: number;
    colour: [number, number, number];
    /** how much the drift of the banks moves the thickness (a share of it), 0 is an even veil */
    drift: number;
  };
}

/** The level of a ring of [minute, level] points at a minute: a straight line between the two points round it, round the clock. */
export function ringAt(points: readonly (readonly [number, number])[], minute: number): number {
  const n = points.length;
  if (!n) return 0;
  const m = ((minute % 1440) + 1440) % 1440;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (points[k]![0] <= m) i = k;
  const a = points[i]!;
  const b = points[(i + 1) % n]!;
  const span = (b[0] - a[0] + 1440) % 1440 || 1440;
  const t = (((m - a[0]) % 1440) + 1440) % 1440 / span;
  return a[1] + (b[1] - a[1]) * t;
}

/** One lamp's fall at `r2`, the squared distance over the radius (0 at the lamp, 1 at the edge): a bump with no step and no rim, its value and its slope both 0 at the edge. */
export const lampFall = (r2: number): number => (r2 >= 1 ? 0 : (1 - r2) ** 3);

/** The gain per channel of a lamp's core on a flat ground of light `base` at `level` of the lamp's full: the ground shows `base + lamp x strength x level`, so the picture is multiplied by that over `base`. */
export function lampGain(base: readonly number[], level: number, lamp: { scale: number; floor: number } = { scale: 1, floor: 0.02 }, row = PAINTED_LIGHTS.lamp): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const b = Math.max(lamp.floor, base[c]!);
    out[c] = Math.min(8, (row.lamp[c]! * row.strength * lamp.scale * level) / b);
  }
  return out;
}

/** A window's halo gain, the same rule with the window's own light. */
export function haloGain(base: readonly number[], level: number, w: TownLightData['window']): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) out[c] = Math.min(8, (w.halo.lamp[c]! * w.halo.strength * level) / Math.max(0.02, base[c]!));
  return out;
}

/** The mist's share at `d` screen heights from the figure: 0 inside `clear`, `max` from `full`, a smoothstep between (so it thickens without a step). */
export function mistShare(d: number, m: Pick<TownLightData['mist'], 'clear' | 'full' | 'max'>): number {
  const t = Math.min(1, Math.max(0, (d - m.clear) / (m.full - m.clear)));
  return m.max * t * t * (3 - 2 * t);
}

/** What the pass needs for a frame, in screen-height units (x scaled by the frame's width over its height, y up from the bottom) so a circle stays a circle. */
export interface TownFrame {
  /** lamps: the glass's x and y, how far the lamp's foot lies below it, the pool's radius (height units); the unused ones have radius 0. The pool lies at the foot, the lit glass at the head. */
  lamps: [number, number, number, number][];
  /** the lit glass's radius, height units */
  glassR: number;
  /** windows: x, y, half width and half height in ART pixels (the shader scales by `artH`), centre in height units */
  windows: [number, number, number, number][];
  lampLevel: number;
  windowLevel: number;
  lampGain: [number, number, number];
  haloGain: [number, number, number];
  /** one art pixel in height units, the halo's radius in art px, the window's bars (share) */
  artH: number;
  haloRadius: number;
  bars: number;
  glass: [number, number, number];
  windowColour: [number, number, number];
  /** the mist's share at its thickest now: the hour's level times `max` */
  mist: number;
  mistClear: number;
  mistFull: number;
  mistDrift: number;
  mistColour: [number, number, number];
}

export const MAX_LAMPS = 8;
export const MAX_WINDOWS = 10;

export const NO_TOWN: TownFrame = {
  lamps: [],
  glassR: 0,
  windows: [],
  lampLevel: 0,
  windowLevel: 0,
  lampGain: [0, 0, 0],
  haloGain: [0, 0, 0],
  artH: 0,
  haloRadius: 0,
  bars: 0,
  glass: [1, 1, 1],
  windowColour: [1, 1, 1],
  mist: 0,
  mistClear: 0.3,
  mistFull: 1,
  mistDrift: 0,
  mistColour: [0.5, 0.5, 0.5],
};

/** True when the frame draws something: the pass must run even where its colour grade is off (the night). */
export const townDraws = (t: TownFrame): boolean => t.lampLevel > 0 || t.windowLevel > 0 || t.mist > 0;

/**
 * The frame's lights at `minute`. `toUv` maps a point of the land's picture (art px) to the frame (0..1, y up); `heightArt` is the frame's height in art px; `aspect` its width over its height;
 * `base` the light on a flat patch of ground now (painted.groundLight()).
 */
export function townFrame(
  data: TownLightData,
  sceneId: string,
  minute: number,
  base: readonly number[],
  toUv: (x: number, y: number) => [number, number],
  heightArt: number,
  aspect: number,
): TownFrame {
  const scene = data.scenes[sceneId];
  const level = ringAt(data.on, minute);
  const mist = ringAt(data.mist.on, minute) * data.mist.max;
  if (!scene) return NO_TOWN;
  if (level <= 0) return { ...NO_TOWN, mist, mistClear: data.mist.clear, mistFull: data.mist.full, mistDrift: data.mist.drift, mistColour: data.mist.colour };
  const artH = 1 / heightArt;
  const lamps: TownFrame['lamps'] = [];
  const windows: TownFrame['windows'] = [];
  if (level > 0) {
    // only what can touch the frame is sent: a light whose pool, glass or halo lies wholly outside it costs every pixel its slot's work, and the slots are few (frame heights: x 0..aspect, y 0..1)
    const reach = (x: number, y: number, r: number): boolean => x + r >= 0 && x - r <= aspect && y + r >= 0 && y - r <= 1;
    const glassR = data.glass.radius * artH;
    const R = data.lamp.radius * artH;
    for (const [x, y, foot] of scene.lamps) {
      if (lamps.length >= MAX_LAMPS) break;
      const [u, v] = toUv(x, y);
      const down = (foot - y) * artH;
      if (!reach(u * aspect, v, glassR) && !reach(u * aspect, v - down, R)) continue;
      lamps.push([u * aspect, v, down, R]);
    }
    const haloR = data.window.halo.radius * artH;
    for (const [x, y, w, h] of scene.windows) {
      if (windows.length >= MAX_WINDOWS) break;
      const [u, v] = toUv(x + w / 2, y + h / 2);
      if (!reach(u * aspect, v, haloR)) continue;
      windows.push([u * aspect, v, w / 2, h / 2]);
    }
  }
  return {
    lamps,
    glassR: data.glass.radius * artH,
    windows,
    lampLevel: level,
    windowLevel: level,
    lampGain: lampGain(base, level, { scale: ringAt(data.lamp.scale, minute), floor: data.lamp.floor }),
    haloGain: haloGain(base, level, data.window),
    artH,
    haloRadius: data.window.halo.radius,
    bars: data.window.bars,
    glass: data.glass.colour,
    windowColour: data.window.colour,
    mist,
    mistClear: data.mist.clear,
    mistFull: data.mist.full,
    mistDrift: data.mist.drift,
    mistColour: data.mist.colour,
  };
}
