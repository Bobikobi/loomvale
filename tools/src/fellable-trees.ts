import type { TreePiece } from '../../game/src/painted-fall';

const OPAQUE = 128;
const MATURE_KINDS = new Set(['oak', 'pine']);
const FRAGMENT_KINDS = new Set(['rock', 'bush', 'snag']);

export interface TreePixels {
  id: string;
  object: TreePiece & { river?: boolean };
  at(x: number, y: number): number;
}

type Foot = readonly [x: number, y: number, radius: number];

export interface TreeGround {
  width: number;
  height: number;
  cell: number;
  feet: readonly Foot[];
  canReach(x: number, y: number): boolean;
}

export type TreeSize = 'small' | 'middle' | 'great';
export type TreeVerdict = { verdict: 'whole' } | { verdict: 'unreachable'; reason: string } | { verdict: 'shared'; other: string; reason: string };
export type TreeProposal = {
  piece: string;
  parts: string[];
  kind: string;
  x: number;
  y: number;
  size: TreeSize;
} & TreeVerdict;

export type TreeReview = { parts?: string[]; tile?: [number, number] } & (Exclude<TreeVerdict, { verdict: 'unreachable' }> | { verdict?: undefined });

function opaque(p: TreePixels, x: number, y: number): boolean {
  const { x0, y0, w, h } = p.object;
  return x >= x0 && y >= y0 && x < x0 + w && y < y0 + h && p.at(x - x0, y - y0) >= OPAQUE;
}

function trunkIn(p: TreePixels, [x, y, r]: Foot): boolean {
  const { y0, h } = p.object;
  if (r <= 1 || y < y0 + h * 0.6 || y >= y0 + h + 2) return false;
  // The exporter puts a foot at the ground contact. Confirm bark above it, allowing a narrow lean.
  for (let dx = -3; dx <= 3; dx++) {
    if (opaque(p, x + dx, y - 3) && opaque(p, x + dx, y - 8)) return true;
  }
  return false;
}

function drawnTop(p: TreePixels): number {
  const { x0, y0, w, h } = p.object;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) if (opaque(p, x, y)) return y;
  }
  return y0 + h;
}

/** A loose cut can meet the crown or the trunk and roots within three pixels of the shipped alpha. */
function touchesTree(tree: TreePixels, fragment: TreePixels): boolean {
  const t = tree.object;
  const f = fragment.object;
  if (f.river || f.w > t.w) return false;
  const crown = f.fy < t.y0 + t.h * 0.48 && f.fy >= t.y0 - 4 && f.h <= t.h * 0.65;
  const trunk = Math.abs(f.fx - t.fx) <= 16 && f.fy >= t.y0 + t.h * 0.65 && f.fy <= t.fy + 4 && f.h <= 24 && f.w <= 22;
  if (!crown && !trunk) return false;
  const left = Math.max(crown ? t.x0 - 3 : t.fx - 19, f.x0);
  const right = Math.min(crown ? t.x0 + t.w + 3 : t.fx + 20, f.x0 + f.w);
  const top = Math.max(t.y0 - 3, f.y0);
  const bottom = Math.min(t.y0 + t.h + 3, f.y0 + f.h);
  let contacts = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      if (opaque(fragment, x, y) && (opaque(tree, x, y) || opaque(tree, x, y + 3) ||
        opaque(tree, x, y - 3) || opaque(tree, x - 3, y) || opaque(tree, x + 3, y))) {
        if (++contacts === 8) return true;
      }
    }
  }
  return false;
}

export function proposeFellableTrees(pieces: readonly TreePixels[], ground: TreeGround, reviewed: Readonly<Record<string, TreeReview>> = {}): TreeProposal[] {
  const trees = pieces.filter(({ object }) => MATURE_KINDS.has(object.kind));
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const candidateParts = new Map<string, string[]>();
  for (const p of pieces) {
    if (!FRAGMENT_KINDS.has(p.object.kind)) continue;
    const owners = trees.filter((t) => touchesTree(t, p));
    for (const owner of owners) {
      const parts = candidateParts.get(owner.id) ?? [];
      parts.push(p.id);
      candidateParts.set(owner.id, parts);
    }
  }
  const partsOf = (t: TreePixels): string[] => reviewed[t.id]?.parts ?? candidateParts.get(t.id) ?? [];
  const tile = (p: TreePiece): [number, number] => [Math.floor(p.fx / ground.cell), Math.floor(p.fy / ground.cell)];
  return trees.map((t) => {
    const o = t.object;
    const review = reviewed[t.id];
    const [x, y] = review?.tile ?? tile(o);
    const parts = partsOf(t);
    const painted = [t, ...parts.map((id) => {
      const p = byId.get(id);
      if (!p) throw new Error(`Unknown piece ${id} in tree ${t.id}`);
      return p;
    })];
    const height = o.fy + 1 - Math.min(...painted.map(drawnTop));
    const size = height < 75 ? 'small' : height < 115 ? 'middle' : 'great';
    const row = { piece: t.id, parts, kind: o.kind, x, y, size } as const;
    if (review?.verdict === 'whole' && review.tile) return { ...row, verdict: 'whole' };
    if (review?.verdict === 'shared') return { ...row, verdict: 'shared', reason: review.reason, other: review.other };
    if (!ground.canReach(x, y)) return { ...row, verdict: 'unreachable', reason: 'Far bank, cliff, or no standable tile beside the trunk' };
    if (review?.verdict === 'whole') return { ...row, verdict: 'whole' };
    const neighbour = trees.find((p) => p !== t && (p.object.fx !== o.fx || p.object.fy !== o.fy) &&
      ground.feet.some((foot) => foot[0] === p.object.fx && foot[1] === p.object.fy && trunkIn(t, foot)));
    if (neighbour) return { ...row, verdict: 'shared', other: neighbour.id, reason: 'Solid pixels above a second trunk foot' };
    const sameTile = trees.find((p) => {
      const [px, py] = reviewed[p.id]?.tile ?? tile(p.object);
      return p !== t && px === x && py === y;
    });
    if (sameTile) return { ...row, verdict: 'shared', other: sameTile.id, reason: 'Two trunks on one placement tile' };
    const sharedPart = trees.find((p) => p !== t && partsOf(p).some((id) => parts.includes(id)));
    if (sharedPart) return { ...row, verdict: 'shared', other: sharedPart.id, reason: 'Both trees touch the same loose piece' };
    if (o.y0 === 0 || o.x0 === 0 || o.x0 + o.w >= ground.width || o.y0 + o.h >= ground.height) {
      return { ...row, verdict: 'shared', other: t.id, reason: 'The plate cuts through the piece at its edge' };
    }
    return { ...row, verdict: 'whole' };
  });
}
