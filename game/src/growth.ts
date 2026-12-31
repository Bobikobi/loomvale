/**
 * How a node that grows back looks (DECISIONS.md, 2026-10-09: wood comes from felling trees;
 * 2026-10-10: the axe and the first starts): by the share of its respawn time that has passed,
 * from the stump through the young stages to the grown one. Pure, so the stages can be tested
 * without a scene.
 */
import { regrowthTime, type Bundle, type NodeState } from '@game/kernel';
import { emptyOf } from './nodedrawing';

type NodeArt = Pick<Bundle['resources'][string], 'sprite' | 'sprite_more' | 'sprite_empty' | 'sprite_empty_more' | 'growth' | 'solid' | 'painted' | 'respawn_ms'>;

interface GrowthPose {
  sprite: string;
  previous: string;
  progress: number;
}

/** Each drawing starts at the last drawing's height and grows to its own. */
export function growthPose(r: NodeArt, node: NodeState | undefined, tick: number, standing: string, painted: boolean): GrowthPose | undefined {
  if (!node || tick >= node.readyAt) return undefined;
  const stump = emptyOf(r, standing);
  const [sapling, young] = r.growth ?? [];
  if (!stump || !sapling || !young) return undefined;
  const [elapsed, span] = regrowthTime(node, tick);
  const age = elapsed / span;
  const sprout = 0.08;
  const saplingEnd = SAPLING_END;
  const youngEnd = KIT_YOUNG_END;
  if (age < sprout) return { sprite: stump, previous: stump, progress: 1 };
  if (age < saplingEnd) return { sprite: sapling, previous: stump, progress: (age - sprout) / (saplingEnd - sprout) };
  if (age < (painted ? PAINTED_HANDOFF : youngEnd)) return { sprite: young, previous: sapling, progress: (age - saplingEnd) / (youngEnd - saplingEnd) };
  if (painted) return undefined;
  return { sprite: standing, previous: young, progress: (age - youngEnd) / (1 - youngEnd) };
}

const SAPLING_END = 0.25;
const KIT_YOUNG_END = 0.5;
const PAINTED_HANDOFF = 0.35;
const YOUNG_ADULT = 0.6;
const LATE_ADULT = 0.8;

/** A drawn stage grows from the previous stage's visible height, with the same sole on the ground. */
export function growthSize(previousHeight: number, height: number, progress: number): number {
  return height > 0 ? (previousHeight + (height - previousHeight) * progress) / height : 1;
}

export function paintedGrowth(r: NodeArt, node: NodeState | undefined, tick: number, standing: string, height: number, saplingHeight: number, youngHeight: number): {
  pose?: GrowthPose;
  size: number;
  cover: number;
  birds: boolean;
} {
  const [elapsed, span] = regrowthTime(node, tick);
  const age = elapsed / span;
  if (age >= 1) return { size: 1, cover: 1, birds: true };
  if (age < PAINTED_HANDOFF) {
    const stump = emptyOf(r, standing) ?? standing;
    return {
      pose: growthPose(r, node, tick, standing, true) ?? { sprite: stump, previous: stump, progress: 1 },
      size: 0, cover: 0, birds: false,
    };
  }
  const lastYoung = (PAINTED_HANDOFF - SAPLING_END) / (KIT_YOUNG_END - SAPLING_END);
  const start = saplingHeight + (Math.min(youngHeight, height) - saplingHeight) * lastYoung;
  const sizeAt = (at: number): number => growthSize(start, height, (at - PAINTED_HANDOFF) / (1 - PAINTED_HANDOFF));
  const band = age >= LATE_ADULT ? LATE_ADULT : age >= YOUNG_ADULT ? YOUNG_ADULT : PAINTED_HANDOFF;
  return { size: sizeAt(age), cover: sizeAt(band), birds: age >= LATE_ADULT };
}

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
