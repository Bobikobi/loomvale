/**
 * The new trees of the woods sway by the bushes' own mesh (painted-clumps.ts, painted-clump-mesh.ts; painted.ts layClumps). Here is what is the trees' alone: a tree has no leaning pictures, so while
 * the see-through window is open its sprite stands still, and the mesh eases to rest before the window opens and out of it after, so the crown never jumps.
 */
import { CROWN } from './painted-clumps';
import type { BushMesh } from './painted-clump-mesh';
import type { LeanBox } from './painted-wind';

/** how long a full lean takes to ease to rest before the window opens, and to come back, ms: a lean goes over some 8 screen px at most in it */
export const REST_MS = 140;
/** a tree drawn for the land may be this tall or wide, art px: the painting's own oaks keep the mesh's narrower bound */
export const TREE_TO = 140;
/** the trees' own beats start here, clear of the painting's pieces, which go by their number */
export const TREE_BEAT = 10_000;

/** how long the oaks' meshes wait for the ground's tint on their feet, ms */
export const SEAT_WAIT_MS = 10_000;

/** How an oak one can fell stands full grown, as its mesh was cut: its picture, where it stands, its size and which way it faces. */
export interface Stood {
  key: string;
  x: number;
  scaleX: number;
  flipX: boolean;
  /** the alpha and the row last given to the mesh */
  alpha: number;
  depth: number;
}

type OakSprite = { visible: boolean; active: boolean; alpha: number; depth: number; x: number; scaleX: number; flipX: boolean; angle: number; texture: { key: string } };

/** Whether the sprite stands as it did when its mesh was cut: not struck, shaken, falling, a stump, or growing. */
export function standsAs(s: OakSprite, at: Stood): boolean {
  return s.active && s.texture.key === at.key && s.angle === 0 && s.x === at.x && s.scaleX === at.scaleX && s.flipX === at.flipX;
}

export interface TreeSway {
  i: number;
  spr: OakSprite;
  mesh: BushMesh;
  box: LeanBox;
  /** the foot, scene px: the gust is read there */
  foot: readonly [number, number];
  /** its clumps, and how far their tops go, art px */
  n: number;
  lean: number;
  /** the share of the wind's lean it shows, 0 at rest, and whether the window asks it to rest */
  share: number;
  rest: boolean;
  /** whether the sprite was visible when last told to the mesh */
  on: boolean;
  /** an oak one can fell: how it stood when its mesh was cut */
  stood?: Stood;
}

/**
 * An oak's mesh goes with its sprite, which the world changes as the tree is worked: drawn only while the sprite stands as it was cut, at its alpha and its row. Any other way it stands, the sprite is
 * what shows, and the mesh comes back from rest. False while the mesh is not to be drawn.
 */
export function followOak(q: Pick<TreeSway, 'spr' | 'mesh' | 'stood' | 'share' | 'on'>): boolean {
  const { spr, mesh } = q;
  const on = spr.active && spr.visible && standsAs(spr, q.stood!);
  if (on !== q.on) mesh.setVisible((q.on = on));
  if (!on) {
    q.share = 0;
    // off the camera's reach, so the sprite is let go and drawn
    mesh.setReach(false);
    return false;
  }
  const at = q.stood!;
  if (at.alpha !== spr.alpha) mesh.setAlpha((at.alpha = spr.alpha));
  // a depth set sorts the whole list again, so only when it changed
  if (at.depth !== spr.depth) mesh.setDepth((at.depth = spr.depth));
  return true;
}

/** The share a tree shows after `dt` ms more. */
export function shareAfter(share: number, rest: boolean, dt: number): number {
  return rest ? Math.max(0, share - dt / REST_MS) : Math.min(1, share + dt / REST_MS);
}

/** Whether the window may open on a tree now: it is asked to rest, and it does. A tree that is not drawn by its mesh is at rest already. */
export function restsFor(tree: Pick<TreeSway, 'rest' | 'share' | 'mesh'> | undefined): boolean {
  if (!tree) return true;
  tree.rest = true;
  return tree.share === 0 || !tree.mesh.drawn;
}

/** How a tree of the woods file sways: a shrub with leaves to the ground as a bush, a crown from the height its own drawing gives or the file states. */
export function swayOf(t: { sway?: 'bush' | number }): { crown: boolean; hold?: number; to: number } {
  return { crown: t.sway !== 'bush', hold: typeof t.sway === 'number' ? t.sway : undefined, to: Math.max(CROWN.to, TREE_TO) };
}
