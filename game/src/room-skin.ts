import { type RoomBox, type RoomGlow, type RoomLight, type Share, glowUnder, shadeUnder } from './room-shade';

/**
 * A person by a room's fire at night. The fire's glow lies over everything in the room and multiplies it, with no limit at white: wood and stone are dark enough to take it, but skin is
 * drawn bright, and it burned to one flat yellow. So a person there is drawn darker by what would have gone past white, one share for all three channels, and the glow brings them back to
 * the top of the light with their own colour and the drawing of their muscles.
 */

/** The brightest red the skin of the people of the rooms and of a human player is drawn in, of 1 (the player's 237, Pell's 238 of 255); red is the first channel to reach white. */
export const SKIN_RED = 238 / 255;
/** And the brightest of any race's: an elf's face and chest (the skeleton's bones 245). */
export const FAIR_RED = 246 / 255;
/** What a player of this race is held by. */
export const skinRed = (race: string): number => (race === 'core/human' ? SKIN_RED : FAIR_RED);
/** The brightest the light may make it: a few steps under white, for the rounding on the way to the screen. */
export const SKIN_CAP = 250 / 255;

/** The point of a body nearest to a light: where that light is strongest on it. */
const nearest = (body: RoomBox, at: { x: number; y: number }): [number, number] => [
  Math.min(body.x + body.w, Math.max(body.x, at.x)),
  Math.min(body.y + body.h, Math.max(body.y, at.y)),
];

/** The room's light over a person: how far the night's shade is laid (0-1), the glows' alpha at the top of the flicker, and whether the glow multiplies what it lights or is added to it. */
export interface RoomNight {
  dark: number;
  glow: number;
  adds: boolean;
}

/**
 * The share of their own colour a person is drawn in: 1 wherever their skin stays under white. Read where the light on their body is strongest, so no part of them passes it, and at the top
 * of the flicker, so the fire still moves on them. `red` is how bright their skin is drawn.
 */
export function skinShare(body: RoomBox, lights: readonly RoomLight[], glows: readonly RoomGlow[], night: RoomNight, red = SKIN_RED): number {
  // by day, and in a room whose flames are out, there is nothing to hold
  if (night.glow <= 0) return 1;
  let shade = 0;
  for (const l of lights) shade = Math.max(shade, shadeUnder(lights, ...nearest(body, l))[0]);
  const kept = lights.length ? 1 - night.dark * (1 - shade) : 1;
  let glow = 0;
  for (const g of glows) glow = Math.max(glow, glowUnder(glows, ...nearest(body, g))[0]);
  glow *= night.glow;
  if (glow <= 0) return 1;
  const share = night.adds ? (SKIN_CAP - glow) / (red * kept) : SKIN_CAP / (red * kept * (1 + glow));
  return Math.min(1, Math.max(0, share));
}

/** The same as a sprite's tint: one grey, so the colour stays. */
export const shareTint = (share: number): number => Math.floor(share * 255) * 0x010101;

/** That tint on one side of a person, brought down channel by channel to what this side keeps (room-air.ts `sideShare`). */
export const sideTint = (share: number, side: Share): number => side.reduce((n, c) => n * 256 + Math.floor(share * c * 255), 0);
