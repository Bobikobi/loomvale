/** Ground contact for standing kit sprites on the painted walk. */
import { type Bundle, campTile, isKitFootProp } from '@game/kernel';
import { T } from './config';
import { FIRE_LOOKS, type FireLook } from './fires';
import { growthPose, growthStep, nodeLook } from './growth';
import { firstRow } from './map-shift';
import { drawingAt, emptyOf } from './nodedrawing';
import { mirroredAt } from './plantlook';
import { resourceRow, rowRise } from './prop-depth';
import type { GameSession } from './session-surface';
import { rootedKit } from './tree-seat-core';
import { ART_PX, FOOT_RADIUS, FOOT_TALL, SOLE_DRAWN, type Disc } from './walking';

const NONE: readonly Disc[] = [];

export interface Foot {
  /** The contact interval relative to the sprite's centre, in world art pixels. */
  left: number;
  right: number;
  /** Transparent padding below the contact row, in world art pixels. */
  below: number;
  /** How far up from the contact row a thing that lies on the ground reaches (a fire's ring of stones), in world art pixels; read only when asked for. */
  deep?: number;
  /**
   * The whole ragged edge the feet of someone behind it show under, wider than the contact interval: every column drawn within `GAP` of the contact row (a root that leaves the ground sideways).
   * `gaps` is how far up the lowest drawn pixel is for each art px column from `left`; 0 where nothing is drawn or it ends over `GAP`.
   */
  hem: { left: number; right: number; gaps: readonly number[] };
}

/** The highest gap under a piece's foot that is one, art px: a drawing that ends higher is a crown or an arm, and her legs are seen under it. */
const GAP = 12;

/** A thing's ground on the land, in world art pixels: its sides, and its furthest and nearest rows. */
export interface Ground {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Reads a sprite's foot; `lying` asks for its depth on the ground too, `rise` is how far over its lowest drawn row the piece's trunk meets the ground (`trunkRef`). */
export type ReadFoot = (ref: string, lying?: boolean, rise?: number) => Foot | undefined;

/** The opaque base across the last four art pixels of a frame (one row on a legacy 16 px tile). */
export function footOf(pixels: ArrayLike<number>, w: number, h: number, scale: number, lying = false, rise = 0): Foot | undefined {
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
  const gapAt = (x: number) => {
    for (let y = bottom; y >= 0 && (bottom - y) * scale <= GAP + rise; y--) if (pixels[(y * w + x) * 4 + 3] === 255) return (bottom - y) * scale;
    return undefined;
  };
  let [from, to] = [left, right];
  for (let x = 0; x < w; x++) if (gapAt(x) !== undefined) [from, to] = [Math.min(from, x), Math.max(to, x + 1)];
  const gaps = Array.from({ length: Math.ceil((to - from) * scale) }, (_, c) => gapAt(Math.min(to - 1, from + Math.floor(c / scale))) ?? 0);
  const hem = { left: (from - w / 2) * scale, right: (to - w / 2) * scale, gaps };
  if (!lying) return { left: (left - w / 2) * scale, right: (right - w / 2) * scale, below, hem };
  const ground = lyingOn(pixels, w, bottom);
  return { left: (ground.left - w / 2) * scale, right: (ground.right - w / 2) * scale, below, deep: ground.deep * scale, hem };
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

/** An upright camp piece is this deep on its ground, art px: a quarter tile. */
const UPRIGHT_DEEP = ART_PX / 4;
/** The circles of a piece stand no further apart than this, art px, so a walk against the row does not dip between two of them; small ones stand closer. */
const DISC_STEP = 9;

/**
 * The circles that keep the player's drawn feet off a piece's ground. From the south she stops with her feet drawn just under its nearest row; from the north her soles
 * stop at its furthest row, behind the piece.
 */
export function groundDiscs(g: Ground): Disc[] {
  // one art px of ground shows between: a walk against the row dips up to half a px between two circles
  const south = g.bottom + 1 + FOOT_TALL - FOOT_RADIUS;
  const north = Math.min(g.top + FOOT_RADIUS, south - 0.2);
  const r = Math.min((south - north) / 2, (g.right - g.left) / 2);
  const run = g.right - g.left - 2 * r;
  const count = Math.ceil(run / Math.min(Math.max(r, DISC_STEP / 2), DISC_STEP) - 1e-9) + 1;
  return Array.from({ length: count }, (_, i) => ({ x: g.left + r + (count === 1 ? 0 : (i * run) / (count - 1)), y: south - r - SOLE_DRAWN, r }));
}

/** Where the land's own fire ring takes the camp's fire: the foot of the kit's fire on it, or the ground of the painted stones where they stay round the fire; world art pixels. */
export interface Hearth {
  foot?: readonly [number, number];
  ring?: Ground;
}

/**
 * The drawing whose lowest rows are the trunk of the one a node shows at a stage. A tree's further drawings (`sprite_more`) differ in the roots alone, and the lowest rows of a long root are
 * its tip, far from the trunk: every kind meets the ground, stops her and sorts where the first one does, standing and felled. Any other thing is its own.
 */
export function trunkRef(r: Bundle['resources'][string], standing: string, ref: string): string {
  if (!rootedKit(r.sprite)) return ref;
  if (ref === standing) return r.sprite;
  return r.sprite_empty !== undefined && ref === emptyOf(r, standing) ? r.sprite_empty : ref;
}

/**
 * Measure each used frame once and place its foot with the same origin and flip as its drawing. `footed`: the map's props that stop a body at their drawn foot on this land
 * although the map keeps their tile open (painted-rests.ts `feet`).
 */
export function kitFeetOf(b: Bundle, read: ReadFoot, hearth: Hearth = {}, footed: readonly string[] = [], onPainting: (id: string) => boolean = () => false) {
  const measured = new Map<string, Foot | undefined>();
  const measure = (ref: string) => {
    if (!measured.has(ref)) measured.set(ref, read(ref));
    return measured.get(ref);
  };
  // the foot of a piece whose trunk stands over its lowest rows: its ragged edge is read as far up from the trunk as any other's is from its foot
  const measureOver = (ref: string, trunk: Foot | undefined) => {
    const own = measure(ref);
    const rise = own && trunk ? trunk.below - own.below : 0;
    if (rise <= 0) return own;
    const key = `${ref} +${rise}`;
    if (!measured.has(key)) measured.set(key, read(ref, false, rise));
    return measured.get(key);
  };
  // `trunk`: the foot that says where the piece meets the ground, when its own drawing's lowest rows do not
  const upright = (foot: Foot, x: number, front: number, deep: number, flip = false, under = 0, trunk = foot): Disc[] => {
    const bottom = front + under - trunk.below;
    const left = x + (flip ? -trunk.right : trunk.left);
    const right = x + (flip ? -trunk.left : trunk.right);
    const { hem } = foot;
    const sill = { bottom: front - foot.below, left: x + (flip ? -hem.right : hem.left), right: x + (flip ? -hem.left : hem.right), gaps: flip ? [...hem.gaps].reverse() : hem.gaps };
    return groundDiscs({ left, right, top: bottom - deep, bottom }).map((d) => ({ ...d, front, sill }));
  };
  const scaled = (foot: Foot, size: number): Foot => {
    if (size === 1) return foot;
    const left = Math.round(foot.hem.left * size);
    const right = Math.round(foot.hem.right * size);
    const gaps = Array.from({ length: right - left }, (_, i) => Math.round((foot.hem.gaps[Math.floor(i / size)] ?? 0) * size));
    return { ...foot, left: foot.left * size, right: foot.right * size, below: foot.below * size, hem: { left, right, gaps } };
  };
  // a tree, a stone or a prop is a line on the ground, 2 art px under its drawn foot: any deeper or further north, and the way between it and a closed tile right behind it shuts
  const place = (ref: string, x: number, y: number, w: number, h: number, facingRef = ref, look?: FireLook, trunkOf = ref, size = 1) => {
    const trunk = measure(trunkOf);
    const foot = measureOver(ref, trunk);
    const cx = (x + w / 2) * ART_PX + (look?.dx ?? 0) * (ART_PX / T);
    const front = (y + h) * ART_PX + (look?.dy ?? 0) * (ART_PX / T);
    const flip = !look && mirroredAt(facingRef.split('/').pop() ?? facingRef, x, y - firstRow(b.map));
    return foot ? upright(scaled(foot, size), cx, front, 0, flip, 2, scaled(trunk ?? foot, size)) : [];
  };
  const props = b.map.props
    .filter((p) => isKitFootProp(p) || (p.id !== undefined && footed.includes(p.id)))
    .flatMap((p) => place(p.sprite, p.x, p.y, p.w, p.h, p.sprite, FIRE_LOOKS[p.sprite]));
  const nodes = Object.entries(b.instances).flatMap(([id, inst]) => {
    const resource = inst.kind === 'resource' ? b.resources[inst.source] : undefined;
    // a tree of the painting stands on the painting's own trunk circle, grown or cut; one the painting has no piece for is a kit tree, with a kit tree's foot
    if (!resource || (resource.painted && onPainting(id))) return [];
    const standing = drawingAt(b, id)!;
    const refs = [standing];
    const empty = emptyOf(resource, standing);
    if ((resource.solid || resource.painted) && empty) refs.push(empty, ...(resource.growth ?? []));
    const stages = new Map(refs.map((ref) => {
      const trunk = trunkRef(resource, standing, ref);
      const feet = place(ref, inst.x, inst.y, 1, 1, resource.sprite, undefined, trunk);
      // a small plant (a herb, a mushroom patch) has a foot of a quarter tile at most: she leans past it. A trunk, a rock and a wide bush stop her as before.
      const [first, last] = [feet[0], feet.at(-1)];
      const small = !resource.solid && first && last && last.x - first.x + 2 * first.r <= ART_PX / 4;
      if (small) return [ref, [{ ...first, lean: last.x }, ...feet.slice(1)]];
      // its circles name the row its picture sorts by (world.ts refreshNodes)
      return [ref, feet.map((d) => ({ ...d, front: resourceRow(resource.solid === true, d.front!, rowRise(id, measure(trunk)!.below)) }))];
    }));
    return [{ id, resource, standing, stages }];
  });
  const growing = new Map<string, { sprite: string; size: number; readyAt: number; feet: Disc[] }>();
  const growthNodes = new Map(nodes.filter(({ resource }) => resource.growth_days !== undefined).map((node) => [node.id, node]));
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
    if (fire && hearth.ring) return [[id, groundDiscs(hearth.ring)]];
    const [x, y] = (fire ? hearth.foot : undefined) ?? [(tile[0] + 0.5) * ART_PX, (tile[1] + 1) * ART_PX];
    return [[id, upright(foot, x, y, foot.deep ?? UPRIGHT_DEEP)]];
  }));
  const feetAt = (s: Pick<GameSession, 'tick' | 'state'>, trunks: readonly Disc[] = NONE): readonly Disc[] => {
    let same = over === trunks;
    let i = 0;
    for (const { id, resource, standing, stages } of nodes) {
      const node = s.state.nodes[id];
      const left = (node?.readyAt ?? 0) - s.tick;
      const cached = growing.get(id);
      const growth = cached && left > 0 && cached.readyAt === node?.readyAt ? cached : undefined;
      const pose = !growth && resource.growth_days !== undefined ? growthPose(resource, node, s.tick, standing, false) : undefined;
      const look = growth || pose ? undefined : nodeLook(resource, left, standing);
      const foot = growth?.feet ?? (pose ? stages.get(pose.previous) : look && !look.flat ? stages.get(look.sprite) : undefined);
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
  return Object.assign(feetAt, {
    setGrowth(id: string, sprite: string | undefined, scale: number, readyAt: number | undefined): void {
      if (!sprite || readyAt === undefined) {
        growing.delete(id);
        return;
      }
      const tree = growthNodes.get(id);
      if (!tree) return;
      const size = growthStep(scale);
      const old = growing.get(id);
      if (old?.sprite === sprite && old.size === size && old.readyAt === readyAt) return;
      const inst = b.instances[id]!;
      const trunk = trunkRef(tree.resource, tree.standing, sprite);
      const rise = rowRise(id, (measure(trunk)?.below ?? 0) * size);
      const feet = size === 0 ? [] : place(sprite, inst.x, inst.y, 1, 1, tree.resource.sprite, undefined, trunk, size)
        .map((d) => ({ ...d, front: resourceRow(tree.resource.solid === true, d.front!, rise) }));
      growing.set(id, { sprite, size, readyAt, feet });
    },
  });
}
