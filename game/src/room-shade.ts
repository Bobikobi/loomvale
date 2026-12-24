import type Phaser from 'phaser';

/**
 * A room at night (the owner's light note L13, 15.11: at night the light comes from a source). One dark picture laid over the whole room by MULTIPLY: floor, walls, goods and people go down
 * together, and it opens, smooth and warm, around the room's one fire or lamp. The picture is made once a page for each room and kept; the night only moves its alpha.
 */

/** The shade lies over the outer wall too (scenes/room.ts `shell`, 5000) and under the storm's flash (5001); the glows of the fire and the lamp follow it at `GLOW_DEPTH`, one after another. */
export const SHADE_DEPTH = 5000.5;
export const GLOW_DEPTH = 5000.6;

/** What is left of a thing's colour far from the light: about four tenths, cooler, so the darkest piece still reads (L5, 10.11: no black). */
export const SHADE_FAR = [0.4, 0.4, 0.52] as const;
/** And at the light's heart: all of it, a little warm. */
export const SHADE_NEAR = [1, 0.92, 0.76] as const;
/** The floor is seen from above and the wall from the front: the light's reach down the room is a quarter longer than across it. */
const DOWN = 0.8;

/** Where a room's light stands, how far from it the full light holds (`heart`) and how far it reaches, in room units. */
export interface RoomLight {
  x: number;
  y: number;
  heart: number;
  reach: number;
}

/** The shop's: the fire in the stove's mouth. */
export const STOVE_LIGHT: RoomLight = { x: 49, y: 38, heart: 0, reach: 92 };

/** A cellar's: the light that comes down its stairs, at the gap in the front wall. */
export const CELLAR_LIGHT: RoomLight = { x: 56, y: 144, heart: 0, reach: 120 };

/** The share of its own colour a thing at (x, y) keeps at full night, by channel. */
export function shadeAt(l: RoomLight, x: number, y: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, (Math.hypot(x - l.x, (y - l.y) * DOWN) - l.heart) / (l.reach - l.heart)));
  const near = 1 - t * t * (3 - 2 * t);
  return [0, 1, 2].map((c) => SHADE_FAR[c]! + (SHADE_NEAR[c]! - SHADE_FAR[c]!) * near) as [number, number, number];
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

/** The part of a glow's square picture (`size` texels, laid `span` units across around x, y) that falls inside the box, in its own texels: no light past the beams. */
export function glowCrop(at: { x: number; y: number }, span: number, size: number, box: RoomBox): RoomBox {
  const k = size / span;
  const left = Math.max(at.x - span / 2, box.x);
  const top = Math.max(at.y - span / 2, box.y);
  const right = Math.min(at.x + span / 2, box.x + box.w);
  const bottom = Math.min(at.y + span / 2, box.y + box.h);
  return { x: (left - at.x + span / 2) * k, y: (top - at.y + span / 2) * k, w: (right - left) * k, h: (bottom - top) * k };
}

/** The room's shade at one texel a unit over the box (x, y, w, h), under `key`; made on the first visit, used again on every later one. */
export function roomShade(scene: Phaser.Scene, key: string, l: RoomLight | readonly RoomLight[], box: RoomBox): string | undefined {
  if (scene.textures.exists(key)) return key;
  const lights = 'x' in l ? [l] : l;
  const tex = scene.textures.createCanvas(key, box.w, box.h);
  if (!tex) return undefined;
  const g = tex.getContext();
  const img = g.createImageData(box.w, box.h);
  for (let y = 0; y < box.h; y++) {
    for (let x = 0; x < box.w; x++) {
      const [r, gr, b] = shadeUnder(lights, box.x + x + 0.5, box.y + y + 0.5);
      img.data.set([Math.round(255 * r), Math.round(255 * gr), Math.round(255 * b), 255], (y * box.w + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  tex.refresh();
  // after the upload, which sets the game's own nearest filter again (0 is Phaser.Textures.FilterMode.LINEAR; this file loads no Phaser, so a unit test reads it)
  tex.setFilter(0);
  return key;
}
