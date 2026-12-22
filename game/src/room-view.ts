/**
 * The room's view (scenes/room.ts): how large a room is drawn, and where the camera stands over it. The owner's pick of 22.12 (decisions/2026-12-22-rooms-look-and-size.md): a
 * room at twice the size it had on a 1080 screen, the view following the player up and down and looking ahead into the room. Pure, so the tests pin it.
 */
import { cameraZoom } from './view';

/**
 * Canvas pixels per world unit in a room of `roomW` x `roomH` units: the valley's own step for this screen (`cameraZoom`), so a body is near the size it has outside, held to the
 * widest whole step at which the room's full width shows (the view only follows up and down). Never smaller than the step that shows the whole room, which is what it was before.
 */
export function roomZoom(w: number, h: number, roomW: number, roomH: number): number {
  const wide = Math.floor(w / (roomW * 4));
  const whole = Math.min(wide, Math.floor(h / (roomH * 4)));
  return 4 * Math.max(1, whole, Math.min(wide, cameraZoom(Math.min(w, h)) / 4));
}

/** How far the view looks ahead of the player, up into the room, as a share of its height: at a shop's counter the back wall shows to its top (the owner's size frame). */
const AHEAD = 0.24;

/**
 * The world y the camera is centred on for a player whose feet are at `feet`: ahead of them by `AHEAD`, in whole units so nothing falls between two pixels, and held so that no more is
 * shown past the room's `top` and `bottom` than there must be; the room's middle when all of it shows.
 */
export function roomCentreY(feet: number, viewH: number, top: number, bottom: number): number {
  if (bottom - top <= viewH) return (top + bottom) / 2;
  return Math.max(top + viewH / 2, Math.min(bottom - viewH / 2, feet - Math.ceil(viewH * AHEAD)));
}
