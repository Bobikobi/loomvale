import { type RoomBox, type RoomLight, shadeUnder } from './room-shade';

/**
 * A person by a room's fire at night. The fire's glow lies over everything in the room and multiplies it, with no limit at white: wood and stone are dark enough to take it, but skin is
 * drawn bright, and it burned to one flat yellow. So a person there is drawn darker by what would have gone past white, one share for all three channels, and the glow brings them back to
 * the top of the light with their own colour and the drawing of their muscles.
 */

/** The brightest red the skin of our people is drawn in, of 1 (the player's 237, Pell's 238 of 255); red is the first channel to reach white. */
export const SKIN_RED = 238 / 255;
/** The brightest the light may make it: a few steps under white, for the rounding on the way to the screen. */
export const SKIN_CAP = 250 / 255;

/** A round glow: full at its heart, nothing at `r` units from it, level at both ends (made-light.ts `madeLightAt`). `red` is what it adds to red at the heart, before the night's alpha. */
export interface RoomGlow {
  x: number;
  y: number;
  r: number;
  red: number;
}

/** What the glows give red at a place: the strongest of them, never their sum. */
export function glowAt(glows: readonly RoomGlow[], x: number, y: number): number {
  let most = 0;
  for (const g of glows) {
    const t = Math.min(1, Math.hypot(x - g.x, y - g.y) / g.r);
    most = Math.max(most, g.red * (1 - t * t * (3 - 2 * t)));
  }
  return most;
}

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
 * of the flicker, so the fire still moves on them.
 */
export function skinShare(body: RoomBox, lights: readonly RoomLight[], glows: readonly RoomGlow[], night: RoomNight): number {
  let shade = 0;
  for (const l of lights) shade = Math.max(shade, shadeUnder(lights, ...nearest(body, l))[0]);
  const kept = lights.length ? 1 - night.dark * (1 - shade) : 1;
  let glow = 0;
  for (const g of glows) glow = Math.max(glow, glowAt(glows, ...nearest(body, g)));
  glow *= night.glow;
  if (glow <= 0) return 1;
  const share = night.adds ? (SKIN_CAP - glow) / (SKIN_RED * kept) : SKIN_CAP / (SKIN_RED * kept * (1 + glow));
  return Math.min(1, Math.max(0, share));
}

/** The same as a sprite's tint: one grey, so the colour stays. */
export const shareTint = (share: number): number => Math.floor(share * 255) * 0x010101;
