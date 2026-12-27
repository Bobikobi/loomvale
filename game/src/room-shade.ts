import type Phaser from 'phaser';

/**
 * A room at night (the owner's light note L13, 15.11: at night the light comes from a source). One dark picture laid over the whole room by MULTIPLY: floor, walls, goods and people go down
 * together, and it opens, smooth and warm, around each fire, lamp and candle of the room, small and cold by its window. Over it one picture
 * of the flames' glows (`roomGlowPicture`) brightens what stands by them. Both are made once a page for each room and kept; the night only moves their alpha.
 */

/** The shade lies over the outer wall too (scenes/room.ts `shell`, 5000) and under everything that lights the room: the glows of its flames at `GLOW_DEPTH`, then a strike's light from the window. */
export const SHADE_DEPTH = 5000.5;
export const GLOW_DEPTH = 5000.6;
export const STRIKE_DEPTH = 5000.7;

/** The share of each colour channel. */
export type Share = readonly [r: number, g: number, b: number];

/** What is left of a thing's colour far from every light: about a quarter, cooler, so the corners are dark and the darkest piece still reads (L5, 10.11: no black). One number for every room. */
export const SHADE_FAR: Share = [0.23, 0.24, 0.35];
/** And at the light's heart: all of it, a little warm. */
export const SHADE_NEAR: Share = [1, 0.92, 0.76];
/** By a window at night: a small cold blue on the wall around it. */
export const WINDOW_COLD: Share = [0.3, 0.4, 0.66];
/** The ways out are no lamps, and are still found at once: the floor inside the door, and the head of the stairs, a little cooler. */
export const DOOR_SHARE: Share = [0.44, 0.42, 0.44];
export const STAIRS_SHARE: Share = [0.36, 0.36, 0.46];
/** The floor is seen from above and the wall from the front: the light's reach down the room is a quarter longer than across it. */
const DOWN = 0.8;

/** Where a room's light stands, how far from it the full light holds (`heart`) and how far it reaches, in room units. */
export interface RoomLight {
  x: number;
  y: number;
  heart: number;
  reach: number;
  /** what a thing at its heart keeps, where that is not a flame's (`SHADE_NEAR`) */
  near?: Share;
}

/** A window's pool on its wall, a door's inside the way out and the stairs' at their head: every room has them by one measure, the place alone is the room's. */
export const windowPool = (x: number, y: number): RoomLight => ({ x, y, heart: 2, reach: 13, near: WINDOW_COLD });
export const doorPool = (x: number, y: number): RoomLight => ({ x, y, heart: 9, reach: 22, near: DOOR_SHARE });
export const stairsPool = (x: number, y: number): RoomLight => ({ x, y, heart: 10, reach: 26, near: STAIRS_SHARE });

/** A round glow around a flame: what it adds to each channel at its heart, of the colour a thing has there, and nothing at `r` units from it, level at both ends. */
export interface RoomGlow {
  x: number;
  y: number;
  r: number;
  add: Share;
}

/** The warm yellow of a flame's light on what stands by it (made-light.ts), and the most of it a glow of strength 1 adds. */
const FLAME: Share = [244 / 255, 205 / 255, 86 / 255];
const GLOW_FULL = 0.42;

/** A glow of `strength` (1: a light laid whole), of a flame's own yellow or another colour. */
export const roomGlow = (x: number, y: number, r: number, strength: number, of: Share = FLAME): RoomGlow => ({ x, y, r, add: [of[0] * strength * GLOW_FULL, of[1] * strength * GLOW_FULL, of[2] * strength * GLOW_FULL] });

/** What the glows add at a place: channel by channel the strongest of them, never their sum. */
export function glowUnder(glows: readonly RoomGlow[], x: number, y: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (const g of glows) {
    const t = Math.min(1, Math.hypot(x - g.x, y - g.y) / g.r);
    const near = 1 - t * t * (3 - 2 * t);
    for (let c = 0; c < 3; c++) out[c] = Math.max(out[c]!, g.add[c]! * near);
  }
  return out;
}

/** The plain shop's: the fire in the stove's mouth. */
export const STOVE_LIGHT: RoomLight = { x: 49, y: 38, heart: 6, reach: 60 };

/** A cellar's: the light that comes down its stairs, at the gap in the front wall. */
export const CELLAR_LIGHT: RoomLight = { x: 56, y: 144, heart: 0, reach: 120 };

/** The share of its own colour a thing at (x, y) keeps at full night, by channel. */
export function shadeAt(l: RoomLight, x: number, y: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, (Math.hypot(x - l.x, (y - l.y) * DOWN) - l.heart) / (l.reach - l.heart)));
  const near = 1 - t * t * (3 - 2 * t);
  const full = l.near ?? SHADE_NEAR;
  return [0, 1, 2].map((c) => SHADE_FAR[c]! + Math.max(0, full[c]! - SHADE_FAR[c]!) * near) as [number, number, number];
}

/** The share kept under several lights: at each place the strongest of them, channel by channel, so two lights never add up to more than the day. */
export function shadeUnder(lights: readonly RoomLight[], x: number, y: number): [number, number, number] {
  const out: [number, number, number] = [...SHADE_FAR];
  for (const l of lights) {
    const s = shadeAt(l, x, y);
    for (let c = 0; c < 3; c++) out[c] = Math.max(out[c]!, s[c]!);
  }
  return out;
}

/** A box in room units. */
export interface RoomBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What the night may touch of a room `w` x `h` with an outer wall `rim` thick: up to the beams' outer edge. The wall's last unit is ink in the page's own colour and stays as it is by day. */
export function nightBox(w: number, h: number, rim: number): RoomBox {
  const beam = rim - 1;
  return { x: -beam, y: -beam, w: w + 2 * beam, h: h + 2 * beam };
}

/** The part of the box the glows add anything in, in whole units, so the glow's picture is no larger than its light and none of it passes the beams. */
export function glowBox(glows: readonly RoomGlow[], box: RoomBox): RoomBox {
  const left = Math.max(box.x, Math.floor(Math.min(...glows.map((g) => g.x - g.r))));
  const top = Math.max(box.y, Math.floor(Math.min(...glows.map((g) => g.y - g.r))));
  const right = Math.min(box.x + box.w, Math.ceil(Math.max(...glows.map((g) => g.x + g.r))));
  const bottom = Math.min(box.y + box.h, Math.ceil(Math.max(...glows.map((g) => g.y + g.r))));
  return { x: left, y: top, w: Math.floor(right - left), h: Math.floor(bottom - top) };
}

/** The room's shade at one texel a unit over the box (x, y, w, h), under `key`; made on the first visit, used again on every later one. */
export function roomShade(scene: Phaser.Scene, key: string, l: RoomLight | readonly RoomLight[], box: RoomBox): string | undefined {
  const lights = 'x' in l ? [l] : l;
  return roomPicture(scene, key, box, (x, y) => [...shadeUnder(lights, x, y), 1]);
}

/**
 * All the glows of a room in one picture over `box` (`glowBox`), under `key`: what it adds is its colour times its alpha, so the blend that brightens a thing in its own colour and the one that
 * adds light both read it. The night and the fire's flicker move only its alpha.
 */
export function roomGlowPicture(scene: Phaser.Scene, key: string, glows: readonly RoomGlow[], box: RoomBox): string | undefined {
  return roomGainPicture(scene, key, box, (x, y) => glowUnder(glows, x, y));
}

/** A picture of light over `box`, under `key`, from what `at` adds to each channel at each texel's middle. `texel`: how many units a texel spans, about; the picture is then laid at the box's own size. */
export function roomGainPicture(scene: Phaser.Scene, key: string, box: RoomBox, at: (x: number, y: number) => Share, texel = 1): string | undefined {
  return roomPicture(scene, key, box, (x, y) => {
    const [r, g, b] = at(x, y);
    const a = Math.max(r, g, b);
    return a > 0 ? [r / a, g / a, b / a, a] : [0, 0, 0, 0];
  }, texel);
}

/** A picture of one texel a unit (or every `texel` of them), smooth between them, from what `at` gives at each texel's middle. */
function roomPicture(scene: Phaser.Scene, key: string, box: RoomBox, at: (x: number, y: number) => readonly [number, number, number, number], texel = 1): string | undefined {
  if (scene.textures.exists(key)) return key;
  const [w, h] = [Math.ceil(box.w / texel), Math.ceil(box.h / texel)];
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return undefined;
  const g = tex.getContext();
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      img.data.set(at(box.x + ((x + 0.5) * box.w) / w, box.y + ((y + 0.5) * box.h) / h).map((v) => Math.round(255 * v)), (y * w + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  tex.refresh();
  // after the upload, which sets the game's own nearest filter again (0 is Phaser.Textures.FilterMode.LINEAR; this file loads no Phaser, so a unit test reads it)
  tex.setFilter(0);
  return key;
}

type Point = readonly [x: number, y: number];
/** Four corners, round from the top left. */
type Quad = readonly [Point, Point, Point, Point];

/** The shop window's glass as `props/shop_window` draws it on the wall: its two columns of panes, the row the glass ends on and the sill's lower edge, in room units. */
export const WINDOW_GLASS = { columns: [[5.5, 11.5], [12.5, 19.3]], foot: 27.5, sill: 31.5 } as const;
/** The rows of the floor its light lies on: from just under the wall, two panes deep. */
export const SUN_PATCH = { near: 49.5, pane: 8, bar: 2 } as const;
/** The row the patch ends on, for the dust that drifts in it. */
export const SUN_PATCH_FAR = SUN_PATCH.near + 2 * SUN_PATCH.pane + SUN_PATCH.bar;

/** How far the sun's light moves right for each unit it falls: long in the morning, short toward evening. */
export const sunLean = (hour: number): number => (6 + Math.max(0, Math.min(14, 18 - hour))) / 38;

/**
 * The daylight of a room's window: the four panes on the floor and the beam that joins them to the sill. Every side lies on a line from the glass itself, so the patch is where
 * the window throws it at every hour. `grow` widens each shape, for an edge laid in soft steps.
 */
export function windowLight(hour: number, grow = 0): { panes: Quad[]; beam: Quad } {
  const { columns, foot, sill } = WINDOW_GLASS;
  const { near, pane, bar } = SUN_PATCH;
  const lean = sunLean(hour);
  const at = (x: number, y: number): Point => [x + lean * (y - foot), y];
  const quad = (x0: number, x1: number, y0: number, y1: number): Quad => [at(x0 - grow, y0), at(x1 + grow, y0), at(x1 + grow, y1), at(x0 - grow, y1)];
  const rows = [near, near + pane + bar];
  return {
    panes: columns.flatMap(([x0, x1]) => rows.map((y) => quad(x0, x1, y - grow, y + pane + grow))),
    beam: quad(columns[0][0], columns[1][1], sill, SUN_PATCH_FAR),
  };
}
