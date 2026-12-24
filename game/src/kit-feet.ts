/** Ground contact for standing kit sprites on the painted walk. */
import { type Bundle, campTile, isKitFootProp } from '@game/kernel';
import { nodeLook } from './growth';
import { drawingAt, emptyOf } from './nodedrawing';
import { mirroredAt } from './plantlook';
import type { GameSession } from './session-surface';
import { ART_PX, FOOT_DRAWN, FOOT_RADIUS, FOOT_TALL, SOLE_DRAWN, type Disc } from './walking';

const NONE: readonly Disc[] = [];

export interface Foot {
  /** The contact interval relative to the sprite's centre, in world art pixels. */
  left: number;
  right: number;
  /** Transparent padding below the contact row, in world art pixels. */
  below: number;
  /** How far up from the contact row a thing that lies on the ground reaches (a fire's ring of stones), in world art pixels; read only when asked for. */
  deep?: number;
}

/** A thing's ground on the land, in world art pixels: its sides, and its furthest and nearest rows. */
export interface Ground {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Reads a sprite's foot; `lying` asks for its depth on the ground too. */
export type ReadFoot = (ref: string, lying?: boolean) => Foot | undefined;

/** The opaque base across the last four art pixels of a frame (one row on a legacy 16 px tile). */
export function footOf(pixels: ArrayLike<number>, w: number, h: number, scale: number, lying = false): Foot | undefined {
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
  if (bottom < 0) return undefined;
  const below = (h - 1 - bottom) * scale;
  if (!lying) return { left: (left - w / 2) * scale, right: (right - w / 2) * scale, below };
  const ground = lyingOn(pixels, w, bottom);
  return { left: (ground.left - w / 2) * scale, right: (ground.right - w / 2) * scale, below, deep: ground.deep * scale };
}

/** A lying thing's ground from the contact row up to the last row still over half as wide as the widest (a fire's stones without its flame), and its sides at the widest; sheet pixels. */
function lyingOn(pixels: ArrayLike<number>, w: number, bottom: number): { left: number; right: number; deep: number } {
  const rows = Array.from({ length: bottom + 1 }, (_, y) => {
    let [left, right] = [w, 0];
    for (let x = 0; x < w; x++) if (pixels[(y * w + x) * 4 + 3] === 255) [left, right] = [Math.min(left, x), x + 1];
    return { left, right };
  });
  const half = Math.max(...rows.map((r) => r.right - r.left)) / 2;
  const deep = bottom + 1 - rows.findIndex((r) => r.right - r.left > half);
  return { left: Math.min(...rows.slice(-deep).map((r) => r.left)), right: Math.max(...rows.slice(-deep).map((r) => r.right)), deep };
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

/** An upright camp piece is this deep on its ground, art px: a prop's own limit, a quarter tile. */
const UPRIGHT_DEEP = ART_PX / 4;
/** The circles of a camp piece stand no further apart than this, art px, so a walk against the row does not dip between two of them. */
const CAMP_DISC_STEP = 9;

/**
 * The circles that keep the player's drawn feet off a camp piece's ground. From the south she stops with her feet drawn just under its nearest row; from the north her soles
 * stop at its furthest row, behind the piece.
 */
export function campDiscs(g: Ground): Disc[] {
  // one art px of ground shows between: a walk against the row dips up to half a px between two circles
  const south = g.bottom + 1 + FOOT_TALL - FOOT_RADIUS;
  const north = Math.min(g.top + FOOT_RADIUS, south - 2);
  const r = Math.min((south - north) / 2, (g.right - g.left) / 2);
  const run = g.right - g.left - 2 * r;
  const count = Math.ceil(run / Math.min(r, CAMP_DISC_STEP) - 1e-9) + 1;
  return Array.from({ length: count }, (_, i) => ({ x: g.left + r + (count === 1 ? 0 : (i * run) / (count - 1)), y: south - r - SOLE_DRAWN, r }));
}

/** Where the land's own fire ring takes the camp's fire: the foot of the kit's fire on it, or the ground of the painted stones where they stay round the fire; world art pixels. */
export interface Hearth {
  foot?: readonly [number, number];
  ring?: Ground;
}

/** Measure each used frame once and place its foot with the same origin and flip as its drawing. */
export function kitFeetOf(b: Bundle, read: ReadFoot, hearth: Hearth = {}) {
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
    if (!resource) return [];
    const standing = drawingAt(b, id)!;
    const refs = [standing];
    const empty = emptyOf(resource, standing);
    if (resource.solid && empty) refs.push(empty, ...(resource.growth ?? []));
    const stages = new Map(refs.map((ref) => [ref, place(ref, inst.x, inst.y, 1, 1, resource.sprite)]));
    return [{ id, resource, standing, stages }];
  });
  // the list is joined again only when the trunks, a node's foot or the camp's pieces changed: the walker takes the same list as the same feet, and it is not made anew every frame
  const stood: (Disc[] | undefined)[] = [];
  let over: readonly Disc[] | undefined;
  let discs: readonly Disc[] = [];
  // every piece the camp can have, its circles made here once: a step only takes those of the pieces that stand
  const camp = new Map(Object.entries(b.camps).flatMap(([id, c]): [string, Disc[]][] => {
    const tile = campTile(b, c.slot);
    const fire = c.slot === 'fire';
    const foot = fire ? read(c.sprite, true) : measure(c.sprite);
    if (!tile || !foot) return [];
    if (fire && hearth.ring) return [[id, campDiscs(hearth.ring)]];
    const [x, y] = (fire ? hearth.foot : undefined) ?? [(tile[0] + 0.5) * ART_PX, (tile[1] + 1) * ART_PX];
    const bottom = y - foot.below;
    return [[id, campDiscs({ left: x + foot.left, right: x + foot.right, top: bottom - (foot.deep ?? UPRIGHT_DEEP), bottom })]];
  }));
  return (s: Pick<GameSession, 'tick' | 'state'>, trunks: readonly Disc[] = NONE): readonly Disc[] => {
    let same = over === trunks;
    let i = 0;
    for (const { id, resource, standing, stages } of nodes) {
      const look = nodeLook(resource, (s.state.nodes[id]?.readyAt ?? 0) - s.tick, standing);
      const foot = look.flat ? undefined : stages.get(look.sprite);
      if (stood[i] !== foot) {
        stood[i] = foot;
        same = false;
      }
      i++;
    }
    for (const id of s.state.player.camp) {
      const foot = camp.get(id);
      if (stood[i] !== foot) {
        stood[i] = foot;
        same = false;
      }
      i++;
    }
    if (stood.length !== i) {
      stood.length = i;
      same = false;
    }
    if (same) return discs;
    over = trunks;
    const joined = [...trunks, ...props];
    for (const foot of stood) if (foot) joined.push(...foot);
    return (discs = joined);
  };
}
