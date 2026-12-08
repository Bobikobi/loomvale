/**
 * What the camera does for an event, and how a success is marked instead (DECISIONS.md, 2026-10-18 "A success never
 * shakes the screen"). The jolt and the red flash belong to danger: a wound flashes and shakes, being seen jolts (left
 * out under reduced motion). A quest done, a mend, a build or a level moves no camera and flashes nothing; the jingle
 * and a soft light on the thing made carry it. A tree landing is an impact, not a success, and keeps its own small shake.
 */
import type { GameEvent } from '@game/kernel';

export interface Jolt {
  shake?: { ms: number; intensity: number };
  flash?: { ms: number; rgb: readonly [number, number, number] };
}

/**
 * Phaser throws the picture `intensity * width * zoom * zoom` screen px: the shake's offset is scaled by the zoom, and then applied
 * inside the zoomed view. At the game's close zoom (12 on a desktop screen) the whole view jumped some tiles at each bite. Divided by
 * the zoom twice, a shake moves the picture by the share of the screen its intensity names. The picture moves in whole game px, so a
 * shake that names less than one is raised to one, or it would not be seen at all.
 */
export function shakeIntensity(intensity: number, zoom: number, width: number): number {
  return zoom > 0 && width > 0 ? Math.max(intensity / (zoom * zoom), 1 / (width * zoom)) : intensity;
}

/**
 * The red of a wound is an edge tint, never a full-screen flash (the manager's check after the leap bite, 07.12): clear in the middle,
 * rising toward the corners to at most `peak`, for `ms`. `edgeAlpha` is its curve over the distance from the middle of the screen
 * (0 at the middle, about 0.71 at a corner, in shares of the screen's width and height).
 */
export const HURT_EDGE = { peak: 0.35, clear: 0.3, corner: Math.SQRT1_2 } as const;

/** The edge tint's alpha at distance `d` from the middle of the screen: 0 inside `clear`, then a smooth rise to `peak` at the corner. */
export function edgeAlpha(d: number): number {
  const t = Math.min(1, Math.max(0, (d - HURT_EDGE.clear) / (HURT_EDGE.corner - HURT_EDGE.clear)));
  return HURT_EDGE.peak * t * t * (3 - 2 * t);
}

const HURT: Jolt = { flash: { ms: 140, rgb: [168, 48, 47] }, shake: { ms: 140, intensity: 0.005 } };
const SEEN: Jolt = { shake: { ms: 180, intensity: 0.004 } };

/** The camera's answer to one event, or nothing; `motion` is false when the player asked for reduced motion. */
export function joltOf(e: GameEvent, motion: boolean): Jolt | undefined {
  if (e.e === 'hurt') return HURT;
  if (e.e === 'seen' && motion) return SEEN;
  return undefined;
}

/** The soft light on a thing just made: it rises, holds and fades within this many ms, and is gone after. */
export const SUCCESS_LIGHT = { rise: 250, hold: 200, fade: 450, alpha: 0.85 } as const;

/** The whole life of the success light, in ms. */
export const SUCCESS_LIGHT_MS = SUCCESS_LIGHT.rise + SUCCESS_LIGHT.hold + SUCCESS_LIGHT.fade;
