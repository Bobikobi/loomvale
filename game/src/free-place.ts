/**
 * Free motion (the owner, 15.12.2026: "the movements must be free, not in pixels; the experience is 3D, the graphics pixel art").
 * Her PLACE is free at the screen's pixel; her DRAWING stays on the art grid (DECISIONS 2026-12-12: the figure on the world's 3 px grid).
 * No Phaser here, so both rules are tested alone (test/free-place.test.ts).
 */

/** The share of the way the held-stone follow covers in one frame at 60 fps (the feel it had as a per-frame lerp). */
export const FOLLOW_PER_FRAME_60 = 0.12;

/**
 * The world coordinate of a body coordinate (art px, `unit` world px per art px) rounded to a whole DEVICE pixel at the camera's `zoom`
 * (device px per world px): the phone zoom and the figure zoom hold, because the grid is whatever the camera draws on.
 */
export function deviceAt(art: number, unit: number, zoom: number): number {
  return Math.round(art * unit * zoom) / zoom;
}

/**
 * The camera's catch-up share for one frame of `dtMs`, frame-rate free: 1 - exp(-k dt) with k chosen so one 60 fps frame covers FOLLOW_PER_FRAME_60.
 * Frames of any length compose to the same ease (two half frames leave the same distance as one whole one).
 */
export function followLerp(dtMs: number): number {
  if (!(dtMs > 0)) return 0;
  return 1 - Math.pow(1 - FOLLOW_PER_FRAME_60, (dtMs * 60) / 1000);
}

/**
 * Where a MOVING caster's own shadow image lies (cast-layer.ts placeOwn): its place follows the body at the screen pixel, its shape stays on the layer's art grid
 * (the owner, 15.12: the body free, the drawing in art pixels). `left` and `feet` are world px, `base` the shadow's rows under the foot (footRows), `density` the layer's
 * pixels a world px, `zoom` the camera's device px a world px. Standing casters keep the layer's grid: they do not move.
 */
export function ownShadowAt(left: number, feet: number, base: number, density: number, zoom: number): { x: number; y: number } {
  return { x: Math.round(left * zoom) / zoom, y: Math.round(feet * zoom) / zoom + base / density };
}
