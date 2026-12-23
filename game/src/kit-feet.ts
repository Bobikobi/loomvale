/** Ground contact for standing kit sprites on the painted walk. */
import { isKitFootProp, type Bundle } from '@game/kernel';
import { nodeLook } from './growth';
import { drawingAt, emptyOf } from './nodedrawing';
import { mirroredAt } from './plantlook';
import type { GameSession } from './session-surface';
import { ART_PX, FOOT_DRAWN, type Disc } from './walking';

export interface Foot {
  /** The contact interval relative to the sprite's centre, in world art pixels. */
  left: number;
  right: number;
  /** Transparent padding below the contact row, in world art pixels. */
  below: number;
}

/** The opaque base across the last four art pixels of a frame (one row on a legacy 16 px tile). */
export function footOf(pixels: ArrayLike<number>, w: number, h: number, scale: number): Foot | undefined {
  let bottom = -1;
  let left = w;
  let right = 0;
  // a kit sheet shown at its native size on a painted land is 3/4 of an art pixel a pixel (06.12): 4 / scale is then not whole, and its last bit of float is not a row
  const rows = Math.max(1, Math.ceil(4 / scale - 1e-9));
  for (let y = h - 1; y >= 0 && (bottom < 0 || bottom - y < rows); y--) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] !== 255) continue;
      if (bottom < 0) bottom = y;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
    }
  }
  return bottom < 0 ? undefined : { left: (left - w / 2) * scale, right: (right - w / 2) * scale, below: (h - 1 - bottom) * scale };
}

/** A round foot, or a row of discs for a broad base. Limit front-to-back contact to a quarter tile. */
function discsAt(foot: Foot | undefined, x: number, bottom: number, flip: boolean): Disc[] {
  if (!foot) return [];
  const left = x + (flip ? -foot.right : foot.left);
  const right = x + (flip ? -foot.left : foot.right);
  const y = bottom - foot.below - FOOT_DRAWN;
  const r = Math.min((right - left) / 2, ART_PX / 8);
  const count = Math.ceil((right - left) / r) - 1;
  return Array.from({ length: count }, (_, i) => ({
    x: count === 1 ? (left + right) / 2 : left + r + (i * (right - left - 2 * r)) / (count - 1),
    y,
    r,
  }));
}

/** Measure each used frame once and place its foot with the same origin and flip as its drawing. `onPainting` says which nodes of the painting's trees the painting really draws. */
export function kitFeetOf(b: Bundle, read: (ref: string) => Foot | undefined, onPainting: (id: string) => boolean = () => true) {
  const measured = new Map<string, Foot | undefined>();
  const measure = (ref: string) => {
    if (!measured.has(ref)) measured.set(ref, read(ref));
    return measured.get(ref);
  };
  const place = (ref: string, x: number, y: number, w: number, h: number, facingRef = ref) =>
    discsAt(measure(ref), (x + w / 2) * ART_PX, (y + h) * ART_PX, mirroredAt(facingRef.split('/').pop() ?? facingRef, x, y));
  const props = b.map.props
    .filter(isKitFootProp)
    .flatMap((p) => place(p.sprite, p.x, p.y, p.w, p.h));
  const nodes = Object.entries(b.instances).flatMap(([id, inst]) => {
    const resource = inst.kind === 'resource' ? b.resources[inst.source] : undefined;
    // a tree of the painting stands on the painting's own trunk circle, grown or cut; one the painting has no piece for is a kit tree, with a kit tree's foot
    if (!resource || (resource.painted && onPainting(id))) return [];
    const standing = drawingAt(b, id)!;
    const refs = [standing];
    const empty = emptyOf(resource, standing);
    if ((resource.solid || resource.painted) && empty) refs.push(empty, ...(resource.growth ?? []));
    const stages = new Map(refs.map((ref) => [ref, place(ref, inst.x, inst.y, 1, 1, resource.sprite)]));
    return [{ id, resource, standing, stages }];
  });
  return (s: Pick<GameSession, 'tick' | 'state'>, trunks: readonly Disc[] = []): Disc[] => {
    const discs = [...trunks, ...props];
    for (const { id, resource, standing, stages } of nodes) {
      const look = nodeLook(resource, (s.state.nodes[id]?.readyAt ?? 0) - s.tick, standing);
      const foot = look.flat ? undefined : stages.get(look.sprite);
      if (foot) discs.push(...foot);
    }
    return discs;
  };
}
