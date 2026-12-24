/**
 * Which way a felled tree goes over, as a value: degrees on the ground, clockwise on the screen from the right (0 right, 90 toward the player's side of the screen, 180 left, 270 away). Today a tree
 * falls away from the one who cut it, so only four values come up; every rule here takes any of them. Pure: no scene.
 */
import type { Dir } from '@game/kernel';

const WAY: Record<Dir, number> = { right: 0, down: 90, left: 180, up: 270 };

/** The way a tree goes when it is cut by someone who looks to `facing`. */
export const fallWay = (facing: Dir): number => WAY[facing];

/** How far of the way lies to the right (`across`, below 0 to the left) and down the screen (`down`, below 0 up it), each from -1 to 1. */
export function wayParts(way: number): { across: number; down: number } {
  const a = (way * Math.PI) / 180;
  // the four straight ways are whole numbers, so nothing leans by a rounding error
  const whole = (v: number): number => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) + 0 : v);
  return { across: whole(Math.cos(a)), down: whole(Math.sin(a)) };
}

/** How much of the tree's height is left on the screen where it goes straight away from the viewer or toward them: it cannot lie across the picture, so it shortens into the ground. */
const SHORT = 0.18;

/** How a standing picture lies at the end of its fall: its turn as a share of the whole one, its height as a share of its own, and the share of the step toward the viewer. */
export function lying(way: number): { turn: number; tall: number; near: number } {
  const { across, down } = wayParts(way);
  return { turn: across, tall: 1 - (1 - SHORT) * Math.abs(down), near: Math.max(0, down) };
}

/** The lying picture is drawn with the crown to the right and mirrored for a fall to the left; nearer to straight up or down than to the side it does not fit, and the standing one shortens. */
export function lyingPicture(way: number): { flip: boolean } | undefined {
  const { across, down } = wayParts(way);
  return Math.abs(across) >= Math.abs(down) ? { flip: across < 0 } : undefined;
}
