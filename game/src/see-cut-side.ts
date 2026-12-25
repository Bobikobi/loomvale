/**
 * Pieces of the painted land that were cut from the painting along a square side. The see-through window opens only when what stands before the figure hides her (see-hidden.ts), so a piece that
 * covers less than half of her is drawn over her whole; where that piece ends in a straight upright line with nothing beside it, the line cuts her from the face to the thigh (scene 944,1480).
 * For these pieces alone the window opens also once that line crosses her, and stays until she has left the piece's box: she walks past with one opening, whatever hides her on the way. A leafy edge, a trunk, a wall, a column and a post are right as they are and stay off the list.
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

/** art px: her body as drawn (half its width with the arms, its height over the soles); the line counts once it is more than `in` inside it, over `rows` of its rows or more */
export const CUT = { half: 11, tall: 52, in: 1, rows: 12 } as const;

/**
 * The box of her body as she is drawn, in world units: `x` her middle, `sole` her DRAWN sole, `k` her size over the reference figure's, `art` px to the unit. Neither the row she sorts by nor the points sampled
 * on her sheet will do: beside a trunk that row lies over her soles (world.ts sortCap; 8 art px at the stump, 1196,1376), and the sheet's first frame is a step, with nearly no point on her left leg
 * (one covered, where two were asked, at the moss, 264,884): the window stayed shut at both places. A jump's lift is not in it.
 */
export function drawnBody(x: number, sole: number, k: number, art: number): PointBox {
  return { left: x - (CUT.half * k) / art, right: x + (CUT.half * k) / art, top: sole - (CUT.tall * k) / art, bottom: sole };
}

/** The listed pieces of a land by scene number; none for a land without a pieces file. */
export function cutSidesOf(pieces: Pieces | undefined): ReadonlyMap<number, readonly CutSide[]> {
  const out = new Map<number, readonly CutSide[]>();
  for (const i of Object.keys(pieces?.pieces ?? {})) {
    const id = pieceOf(pieces, Number(i));
    if (id !== undefined && Object.hasOwn(CUT_SIDES, id)) out.set(Number(i), CUT_SIDES[id]!);
  }
  return out;
}

/** Whether a straight side of a piece crosses her: `box` is her body as drawn, the piece's corner is (left, top) in the same units, `w` art px wide, `art` px to the unit. */
export function cutSideCrosses(sides: readonly CutSide[], box: PointBox, left: number, top: number, w: number, art: number): boolean {
  for (const [side, first, last] of sides) {
    const x = left * art + (side === 'left' ? 0 : w);
    if (x <= box.left * art + CUT.in || x >= box.right * art - CUT.in) continue;
    if (Math.min(box.bottom * art, top * art + last + 1) - Math.max(box.top * art, top * art + first) >= CUT.rows) return true;
  }
  return false;
}

/**
 * Whether the window of a listed piece is wanted though she is not hidden, for a piece whose box she touches: `open` (it is open, or on its way shut) keeps it so, over the gaps between the leaves too;
 * else a line must cross her. The piece is solid all along its line, so a line inside her covers her. The rest as in cutSideCrosses.
 */
export function cutWindow(sides: readonly CutSide[], open: boolean, box: PointBox, left: number, top: number, w: number, art: number): boolean {
  return open || cutSideCrosses(sides, box, left, top, w, art);
}
