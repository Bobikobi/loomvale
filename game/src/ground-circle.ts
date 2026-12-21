/**
 * The ground circle (DECISIONS 2026-12-16, the owner: "a grey, semi-transparent circle on the ground under each figure, only to mark it"; tracker #1446).
 *
 * A marker. It says nothing about the race, the health or a fight, and it replaces neither the cast shadow nor the night pool: it is drawn beside them. Its size, grey and alpha are open (a detail
 * inside the direction): they are tried at the game's own frame (1920 x 1080, the figure about 153 px, 50 art px) beside the shadow, and the owner judges them by eye. The numbers here are the first
 * trial's; a query moves them without a build (it is off unless asked: `circle=1` puts it on, `circle=WIDTH[,GREY[,ALPHA]]` sets the width in art px across, the grey 0 to 255 and the alpha 0 to 1).
 *
 * It lies on the ground, so its place in the order of who covers whom is its own north edge (as the target ring's, target-ring.ts `ringDepth`): a thing that stands in front of it (its foot further south
 * than the circle's north edge) is drawn over it, the figure is drawn over it, and nothing behind it is ever covered by a figure standing in front: the circle is never above a tree that stands in front of her
 * (memory figure-never-above-trees). The picture is plain art pixels on the art grid (one texel one art pixel), a flat grey with one alpha, lit by the world's light as the ground under it is (a flat grey over the night's dark ground glows).
 *
 * Pure: no Phaser here, so the numbers and the rules are tested alone (test/ground-circle.test.ts); painted.ts `stepCircle` draws it.
 */
import { SQUASH } from './ring';

/** Half the width in art px (the figure stands 50 art px, so the circle is about two thirds of her height across), the grey level and the alpha. The grey and the alpha are picked by the measure of 17.12 (DECISIONS 2026-12-17): the figure is darker than the ground, so only a grey lighter than the lit ground lifts her figure/ground gap; 160 at 0.5 lifts it on cobble and on grass at day and at night and still reads as a grey mark, not a pale disc. */
export const GROUND_CIRCLE = {
  rx: 16,
  grey: 160,
  alpha: 0.5,
} as const;

/** The least and the most half-width the query may ask for, art px: under 4 it is a speck, over 40 it is wider than the figure is tall. */
export const GROUND_CIRCLE_LIMITS = { rx: [4, 40], grey: [0, 255], alpha: [0, 1] } as const;

export interface GroundCircleLook {
  on: boolean;
  /** half the width across, art px; the height is SQUASH of it (the game's slant) */
  rx: number;
  ry: number;
  /** one grey level 0 to 255 for the three channels */
  grey: number;
  alpha: number;
  /** whether the world's light (the ambient, the sun, a lantern's pool) lights it as it lights the ground under it; `circlelit=0` for the trial's flat before */
  lit: boolean;
}

const clamp = (v: number, [lo, hi]: readonly [number, number] | readonly number[]): number => Math.min(hi!, Math.max(lo!, v));

/** The half-height of a circle `rx` art px wide on each side: SQUASH of it, at least 1. */
export const ryOf = (rx: number): number => Math.max(1, Math.round(rx * SQUASH));

/**
 * The circle a query asks for: OFF unless asked (DECISIONS 2026-12-19: the owner meant an option, not the default); `circle=1` turns it on at the trial numbers, `circle=WIDTH[,GREY[,ALPHA]]` with the
 * width in art px across (odd widths are the exact ones: 2 rx + 1) turns it on at that size; `circle=0` and no `circle` leave it off. A value that is not a number leaves the default.
 */
export function circleOf(search: string): GroundCircleLook {
  const raw = new URLSearchParams(search).get('circle');
  const look: GroundCircleLook = { on: raw === '1', rx: GROUND_CIRCLE.rx, ry: ryOf(GROUND_CIRCLE.rx), grey: GROUND_CIRCLE.grey, alpha: GROUND_CIRCLE.alpha, lit: new URLSearchParams(search).get('circlelit') !== '0' };
  if (!raw || raw === '0' || raw === '1') return look;
  const [w, g, a] = raw.split(',').map((s) => (s.trim() === '' ? NaN : Number(s)));
  if (w !== undefined && Number.isFinite(w) && w > 0) look.on = true; // a width asks for it; a leading 0 (`circle=0,160,0.5`) or a non-number leaves it off, never a speck
  if (w !== undefined && Number.isFinite(w) && w > 0) look.rx = Math.round(clamp((w - 1) / 2, GROUND_CIRCLE_LIMITS.rx));
  look.ry = ryOf(look.rx);
  if (g !== undefined && Number.isFinite(g)) look.grey = Math.round(clamp(g, GROUND_CIRCLE_LIMITS.grey));
  if (a !== undefined && Number.isFinite(a)) look.alpha = clamp(a, GROUND_CIRCLE_LIMITS.alpha);
  return look;
}

/** Whether the texel (x, y), counted from the middle, is inside the ellipse: the contact patch's own rule (contact patch, painted.ts), so the two read as one family. */
export const insideCircle = (x: number, y: number, rx: number, ry: number): boolean => (x / (rx + 0.5)) ** 2 + (y / (ry + 0.5)) ** 2 <= 1;

/** The texture's key: a look draws its picture once. The grey and the alpha are the image's tint and alpha, not the texture's, so a trial of them draws nothing new. */
export const circleKey = (rx: number, ry: number): string => `painted:ground-circle-${rx}-${ry}`;

/**
 * The depth of the circle for a figure whose feet sort on the world row `foot`: its own north edge, `ry` art px (ART art px a world unit) above the middle, a hair under the figure's own depth. Never above
 * the figure's depth, so the figure is always drawn over it, and never lower than the north edge, so what stands in front of it in the circle's own footprint is drawn over it.
 */
export function circleDepth(foot: number, ry: number, art: number): number {
  return foot - Math.max(0.01, ry / art);
}
