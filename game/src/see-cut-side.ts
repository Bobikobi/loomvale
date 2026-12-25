/**
 * Pieces of the painted land that were cut from the painting along a square side. The see-through window opens only when what stands before the figure hides her (see-hidden.ts), so a piece that
 * covers less than half of her is drawn over her whole; where that piece ends in a straight upright line with nothing beside it, the line cuts her from the face to the thigh (scene 944,1480).
 * For these pieces alone the window opens also while that line crosses her. A leafy edge, a trunk, a wall, a column and a post are right as they are and stay off the list.
 * It goes, entry by entry, when a piece is cut again without the line: game/test/see-cut-side.test.ts fails on an entry whose side is straight no more. Pure, no Phaser.
 */
import { type Pieces, pieceOf } from './painted-pieces';
import type { PointBox } from './see-box';

/** A straight side: which side of the piece's box, and its first and last row in the box, art px. */
export type CutSide = readonly [side: 'left' | 'right', top: number, bottom: number];

/** By picture id (painted-pieces.ts), which stays when the land is cut again. */
export const CUT_SIDES: Readonly<Record<string, readonly CutSide[]>> = {
  '6800b6377f8e': [['left', 10, 43]],   // a bush at the wood's edge, 944,1480
  '589dca75aba3': [['right', 1, 19]],   // grass and moss
  'bafd128a87b2': [['right', 26, 41]],  // a bush
  '743b9bd96d4a': [['left', 50, 82]],   // a bush under a trunk
  '5b1019c5bcea': [['right', 6, 18]],   // a small dark tree
  '479bcab0c1ef': [['right', 1, 13]],   // a tuft
  '88b4373c7400': [['left', 26, 48]],   // a pine
  '692a7ed257e8': [['right', 0, 61]],   // an oak's crown
  'ae0c9a7838a0': [['left', 5, 24], ['right', 8, 22]],  // the plants on both sides of a stump
  '3efb90a5a6ff': [['left', 1, 20]],    // a strip of grass
};

/** art px: the line counts once it is this far inside her outline (`in`), over this many of its rows (`rows`); once the window is open, until it has left her or crosses fewer than `keep` rows */
export const CUT = { in: 2, rows: 12, keep: 8 } as const;

/** The listed pieces of a land by scene number; none for a land without a pieces file. */
export function cutSidesOf(pieces: Pieces | undefined): ReadonlyMap<number, readonly CutSide[]> {
  const out = new Map<number, readonly CutSide[]>();
  for (const i of Object.keys(pieces?.pieces ?? {})) {
    const id = pieceOf(pieces, Number(i));
    if (id !== undefined && Object.hasOwn(CUT_SIDES, id)) out.set(Number(i), CUT_SIDES[id]!);
  }
  return out;
}

/** Whether a straight side of a piece crosses her: `box` holds her sampled points, the piece's corner is (left, top) in the same units, `w` art px wide, `art` px to the unit; `open`: its window is open now. */
export function cutSideCrosses(sides: readonly CutSide[], box: PointBox, left: number, top: number, w: number, art: number, open: boolean): boolean {
  const inside = open ? 0 : CUT.in;
  const rows = open ? CUT.keep : CUT.rows;
  for (const [side, first, last] of sides) {
    const x = left * art + (side === 'left' ? 0 : w);
    if (x <= box.left * art + inside || x >= box.right * art - inside) continue;
    if (Math.min(box.bottom * art, top * art + last + 1) - Math.max(box.top * art, top * art + first) >= rows) return true;
  }
  return false;
}
