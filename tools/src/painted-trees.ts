/**
 * Every tree is its own object with its own foot (the owner, 24.11: "every tree being its own object is fundamental to how we
 * build the map"). A land's `feet` list holds one trunk disc per tree; a piece of `objects` that is not the wood's mass and
 * holds two of those feet is two trees left as one piece with one foot. Pure: a land's scene in, the pieces that break it out.
 */
import { isMassPiece } from '../../game/src/painted-cover';
import type { PaintedScene } from '../../game/src/painted';

/** A trunk stands in the lower part of its piece; a neighbour's foot under the canopy's upper part is not this piece's. */
const TRUNK_BAND = 0.6;

export type TreeAuditScene = Pick<PaintedScene, 'objects' | 'width' | 'height'> & { feet?: PaintedScene['feet'] };

/** The pieces (not the wood's mass) whose rectangle holds two or more trunk feet, with how many each holds. */
export function mergedTreePieces(scene: TreeAuditScene): { i: number; kind: string; feet: number }[] {
  const feet = scene.feet ?? [];
  return scene.objects
    .filter((o) => !isMassPiece(o, scene))
    .map((o) => ({
      i: o.i, kind: o.kind,
      feet: feet.filter(([x, y]) => x >= o.x0 && x < o.x0 + o.w && y >= o.y0 + o.h * TRUNK_BAND && y < o.y0 + o.h).length,
    }))
    .filter((p) => p.feet >= 2);
}
