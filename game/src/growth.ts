/**
 * How a node that grows back looks (DECISIONS.md, 2026-10-09: wood comes from felling trees;
 * 2026-10-10: the axe and the first starts): by the share of its respawn time that has passed,
 * from the stump through the young stages to the grown one. Pure, so the stages can be tested
 * without a scene.
 */
import type { Bundle } from '@game/kernel';
import { emptyOf } from './nodedrawing';

type NodeArt = Pick<Bundle['resources'][string], 'sprite' | 'sprite_more' | 'sprite_empty' | 'sprite_empty_more' | 'growth' | 'solid' | 'painted' | 'respawn_ms'>;

export interface NodeLook {
  sprite: string;
  alpha: number;
  /** gathered, and the way over it open: no trunk to walk round (kit-feet.ts), and the 3D view lays its picture on the ground. How it sorts is prop-depth.ts's, not this. */
  flat: boolean;
}

/** The stage a node that is not yet ready shows, `left` ms before it is: the bare ground first, the young stages as it grows. `standing`: the drawing it wears when it stands (nodedrawing.ts `drawingAt`). */
export function growthSprite(r: NodeArt, left: number, standing = r.sprite): string {
  const empty = emptyOf(r, standing);
  if (!empty) return standing;
  const stages = [empty, ...(r.growth ?? [])];
  const span = Math.max(1, r.respawn_ms);
  const grown = Math.min(span, Math.max(0, span - left));
  return stages[Math.min(stages.length - 1, Math.floor((grown * stages.length) / span))]!;
}

/**
 * What a node shows `left` ms before it is ready (0 or less: it is). A gathered node is faded and
 * `flat`, since the way over it is open; a solid one, a tree, keeps its full colour at every stage
 * because it stays in the way, and so does a tree of the painting, whose painted trunk is what stops the player. `standing` is the drawing it wears at its place (nodedrawing.ts `drawingAt`), its first one when left out.
 */
export function nodeLook(r: NodeArt, left: number, standing = r.sprite): NodeLook {
  if (left <= 0) return { sprite: standing, alpha: 1, flat: false };
  if (!r.sprite_empty) return { sprite: standing, alpha: 0.3, flat: true };
  const sprite = growthSprite(r, left, standing);
  return r.solid === true || r.painted === true ? { sprite, alpha: 1, flat: false } : { sprite, alpha: 0.8, flat: true };
}
