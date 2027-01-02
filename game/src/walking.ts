/**
 * The walk's rules with nothing drawn: how the body moves between tiles (NEXT 22), which tile it may enter,
 * what a tile it lands on tells the kernel, and what a player standing still owes it while a predator watches
 * or a hunt runs (P-5b). The 2D scene and the 3D door both walk by them. Pure apart from the GameSession it is handed, so the walk
 * can be played on the real map without a renderer (game/test/stealth-flow.test.ts).
 */
import { type Bundle, type Gait, type Hazard, type PublicState, type Tile, type makeWalkable, enteringTorchHoop, flameAt, jumpRule, nodeYield, sees, setComplete, setPieces, stepRuleFor, windowOpen } from '@game/kernel';

import { FIGURE_ART_H, FOOT_DIAMETER_PER_HEIGHT } from './contact';
import { DIRS, type Dir } from './input';
import type { GameSession } from './session-surface';
import { nextBiteAt } from './telegraph';
type Walkable = ReturnType<typeof makeWalkable>;

/**
 * The kernel's rule and a rock face's. The pixel walker also treats a ready node as a wall. On painted ground its foot is resolved by the Walker.
 * `nodeAt` holds each node and find by its tile, `x,y`.
 *
 * A step into a four-adjacent tile also asks the kernel's height rule (G68, `stepRuleFor`: built once per bundle, and the very function
 * `walkDistance` reads for the server's check), so a face between levels stops the body as a wall does and a crossing lets it by, and the
 * server never refuses a step the client took. `from` is the tile the body leaves: the player's own (`s.pos`) when none is given, which is what
 * one step asks, and the tile a search expands from when it asks tile by tile. A target that is not four-adjacent to `from` is no step and is
 * judged by its own tile alone.
 */
export function canEnter(
  b: Bundle,
  walkable: Walkable,
  nodeAt: ReadonlyMap<string, string>,
  s: Pick<GameSession, 'pos' | 'tick' | 'state'>,
  x: number,
  y: number,
  from: readonly [number, number] = s.pos,
  kitFeet = false,
): boolean {
  if (!walkable(x, y, s.state.player)) return false;
  if (Math.abs(x - from[0]) + Math.abs(y - from[1]) === 1 && !stepRuleFor(b)(from[0], from[1], x, y)) return false;
  return kitFeet || !nodeStands(b, nodeAt, s, x, y);
}

/** A ready node, or a tree old enough to fell, closes a tile to the pixel walk and to its jump landings; on painted ground (`kitFeet`) it is a foot inside the tile. */
function nodeStands(b: Bundle, nodeAt: ReadonlyMap<string, string>, s: Pick<GameSession, 'tick' | 'state'>, x: number, y: number): boolean {
  const node = nodeAt.get(`${x},${y}`);
  const inst = node ? b.instances[node] : undefined;
  return inst?.kind === 'resource' && nodeYield(b.resources[inst.source]!, s.state.nodes[node!], s.tick) > 0;
}

/** The eight ways a throw can go, by the drawn facing: the four axes and the four diagonals between them. */
const THROW_DIR: Readonly<Record<Facing8, readonly [number, number]>> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
  up_left: [-1, -1],
  up_right: [1, -1],
  down_left: [-1, 1],
  down_right: [1, 1],
};

/** How far the aim tile of a throw is set from the feet: past any throw's reach, so the kernel's range and the ground decide where it lands. */
export const THROW_AIM_TILES = 8;

/** The way a figure drawn facing `look` throws: a step along an axis or a diagonal. */
export function throwDir(look: Facing8): readonly [number, number] {
  return THROW_DIR[look];
}

/**
 * The tile a throw is aimed at (DECISIONS 2026-11-22, loose stones, #831): out from the feet the way the figure is drawn facing,
 * along an axis or a diagonal, as far as the map reaches (at most `THROW_AIM_TILES`). The kernel clips the flight to the size's range;
 * the charged throw will move this tile's distance (the action's `power`), not its direction. Undefined at the map's edge, facing out.
 */
export function throwAim(b: Bundle, s: Pick<GameSession, 'pos' | 'facing'>, look?: Facing8): Tile | undefined {
  const [dx, dy] = THROW_DIR[look ?? s.facing];
  let last: Tile | undefined;
  for (let n = 1; n <= THROW_AIM_TILES; n++) {
    const x = s.pos[0] + dx * n;
    const y = s.pos[1] + dy * n;
    if (x < 0 || y < 0 || x >= b.map.width || y >= b.map.height) break;
    last = [x, y];
  }
  return last;
}

/**
 * The tile the jump key aims at (DECISIONS 2026-11-22, the jump and the fall): ahead, the way the player faces, one tile if a
 * foot can stand there, else two when the tile between is a gap of water. The line and the heights are the kernel's own
 * `jumpRule` (the very function `step` and G71's walk read), so the client never aims at a landing the kernel refuses by shape;
 * breath and the rest are the kernel's to answer. Undefined when there is nothing to land on.
 * With `kitFeet` a ready node does not close its tile, as in `canEnter`: the kernel lets a jump land there.
 * Where on the tile she comes down, clear of the painted land's drawn lines, is `hopLanding`'s (flight.ts).
 */
export function jumpTarget(
  b: Bundle,
  walkable: Walkable,
  nodeAt: ReadonlyMap<string, string>,
  s: Pick<GameSession, 'pos' | 'tick' | 'state' | 'facing'>,
  kitFeet = false,
): Tile | undefined {
  const rule = jumpRule(b);
  const [dx, dy] = DIRS[s.facing];
  for (const len of [1, 2]) {
    const to: Tile = [s.pos[0] + dx * len, s.pos[1] + dy * len];
    if (!rule([s.pos[0], s.pos[1]], to).ok) continue;
    if (!walkable(to[0], to[1], s.state.player) || (!kitFeet && nodeStands(b, nodeAt, s, to[0], to[1]))) continue;
    return to;
  }
  return undefined;
}

/** The last frame of a step: the tile is the player's, and the kernel hears of it. A hazard there may hurt, and a fall moves the player to town. */
export function landStep(s: GameSession, to: Tile, gait: Gait = 'walk'): void {
  const since = s.state.tick;
  const fire = flameAt(s.bundle, s.state, s.pos, s.tick, since) ?? flameAt(s.bundle, s.state, to, s.tick);
  // In a connected session, send the hanging step at once instead of waiting for the walk batch.
  const hangs = s.state.player.torchLit !== undefined && enteringTorchHoop(s.bundle, s.pos, to) !== undefined;
  s.pos = [to[0], to[1]];
  if (fire !== undefined || hangs) s.report(s.pos, false, gait, true);
  else s.report(s.pos, false, gait);
}

/** The facing turns to the other axis only once the motion leads on it by this much, so a walk near 45 degrees does not flicker. */
export const TURN_LEAD = 1.25;
/** The longest piece a frame's motion is walked in, in art pixels: no wall is jumped, and a tile is entered one at a time. */
const PIECE = 8;
/**
 * The most a step round a foot goes across the held way, as a share of the piece it spends: 1.47 art px a 60 Hz frame at the walking pace. A slide along what she meets
 * never crosses by more than half; a step aside and the head of a kept way did by all of it, and read as a jerk. Met head-on she takes about twice the frames to get round.
 */
const ACROSS = 0.5;
/**
 * A slide slower than this share of the pace is a creep: her side walk turns a pose every 11 art px, so under it one pose stays on the screen for more than 12 frames of a 60 Hz second
 * while the body inches along. She stands instead, or goes at ACROSS where the face ends near. She walks on from such a stand only once the slide is faster by the margin.
 */
const CREEP = 0.32;
const CREEP_MARGIN = 0.04;
/** How far along a face its end is near, art px: half a tile, and one piece more to see that she is through. */
const NEAR = 40;

/** The most pieces the look ahead along a face walks: a corner neared in ever smaller steps may not hold the frame. */
const MOST_AHEAD = 16;

/** Two held inputs closer than this (the cosine of about 11 degrees) are one steering: a stick's small shake does not start a walk afresh. */
const SAME_STEER = 0.98;
/** How near (art px) is the same spot, how many moves back a tremble is looked for, and how many turns back are a way round. */
const SAME_SPOT = 0.75;
const STEADY_MOVE = 0.2;
const KEPT = 16;
const TURNS = 2;

/** The facing for a held direction: the axis the motion leads on, kept until the other one leads by `TURN_LEAD`. */
export function facingFor(input: readonly [number, number], current: Dir): Dir {
  const [x, y] = input;
  if (x === 0 && y === 0) return current;
  const [cx, cy] = DIRS[current];
  const along = x * cx + y * cy;
  const across = Math.abs(cx !== 0 ? y : x);
  if (along > 0 && along * TURN_LEAD >= across) return current;
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

/** The tile an action reaches: the one beside the feet's tile, the way the player faces. */
export function facedTile(s: Pick<GameSession, 'pos' | 'facing'>): [number, number] {
  const [fx, fy] = DIRS[s.facing];
  return [s.pos[0] + fx, s.pos[1] + fy];
}

/** Art pixels per tile. The body's place is kept in these units. */
export const ART_PX = 64;
/** The footprint that meets refused tile lines, in art pixels. */
export const BODY_BOX = { w: 28, h: 16 } as const;
const HALF = [BODY_BOX.w / 2, BODY_BOX.h / 2] as const;
export const FOOT_RADIUS = FIGURE_ART_H * FOOT_DIAMETER_PER_HEIGHT / 2;

const EPS = 1e-7;
const GLANCE_INSET = 4;
export const FACE_DISC_RADIUS = 0.5;
const MAX_CONTACTS = 8;

type Point = readonly [number, number];

/** Whether the body may cross from the four-adjacent tile into (x, y). Pass the same tile to check occupancy. */
export type Open = (x: number, y: number, from: Point) => boolean;

/** A round blocker in world art pixels. */
export interface Disc {
  x: number;
  y: number;
  r: number;
  /** Impact material when the drawing names one. */
  material?: 'wood' | 'stone';
  /** On the first circle of a small plant's foot: the x of its last one, in the same row. A walk that would meet that foot leans aside a little before (`leanAside`). */
  lean?: number;
  /** the row the piece it belongs to sorts by, art px (its tile's lower edge, for a tree to fell its drawn foot), for a kit piece; a painted thing has it where its line names one, and a painted trunk at its drawn foot (painted-blocks.ts `front`, `trunkRow`) */
  front?: number;
  /** the edge of something that lies flat (the water): it stops a body, and nobody stands behind it (contact.ts `behindTrunk`) */
  flat?: true;
  /** a foot of a wall no jump goes over (painted-blocks.ts `jump`) */
  high?: true;
  /** the foot of a wall or a house painted into the ground picture: it stops a body and a jump, and nobody stands behind it, since no piece of it is drawn over her (`behindTrunk`) */
  ground?: true;
  /** the piece's drawn foot, for a kit piece: what of her would show through it from behind (contact.ts `footRow`) */
  sill?: Sill;
}

/** The lower edge of a piece's drawn foot, art px: its lowest row, its sides, and for each column of it how far up from that row the drawing ends. */
export interface Sill {
  bottom: number;
  left: number;
  right: number;
  gaps: readonly number[];
}

const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
const at = (p: Point, v: Point, t: number): Point => [p[0] + v[0] * t, p[1] + v[1] * t];
const firstTile = (left: number, cell = ART_PX): number => Math.floor((left + EPS) / cell);
const lastTile = (right: number, cell = ART_PX): number => Math.ceil((right - EPS) / cell) - 1;

interface TileHit {
  time: number;
  normals: Point[];
}

/**
 * Sweep the leading edges of the 28 × 16 box. At each grid line, check the rows or columns the box
 * would span just after crossing, including a simultaneous corner entry. Check each step from the
 * tile behind it and each seam across the newly entered line, as in the axis-aligned tile walk.
 */
function sweepTiles(p: Point, v: Point, open: Open, cell = ART_PX): TileHit {
  let time = 1;
  let normals: Point[] = [];
  for (const axis of [0, 1] as const) {
    const d = v[axis];
    if (Math.abs(d) <= EPS) continue;
    const across = axis === 0 ? 1 : 0;
    const dir = d > 0 ? 1 : -1;
    const leading = p[axis] + dir * HALF[axis];
    const firstLine = d > 0 ? Math.ceil((leading - EPS) / cell) : Math.floor((leading + EPS) / cell);
    for (let line = firstLine; ; line += dir) {
      const t = Math.max(0, (line * cell - leading) / d);
      if (t >= 1 - EPS || t > time + EPS) break;
      const edge = d > 0 ? line : line - 1;
      const side = p[across] + t * v[across];
      // Sample the open intervals to either side of a corner without moving the contact point.
      const nudge = 2 * EPS * Math.sign(v[across]);
      const first = firstTile(side - HALF[across] + nudge, cell);
      const last = lastTile(side + HALF[across] + nudge, cell);
      const permits = (i: number, fromEdge: number, fromSide: number) => axis === 0
        ? open(edge, i, [fromEdge, fromSide])
        : open(i, edge, [fromSide, fromEdge]);
      for (let i = first; i <= last; i++) {
        if (permits(i, edge - dir, i) && (i === first || permits(i, edge, i - 1))) continue;
        if (t < time - EPS) normals = [];
        time = Math.min(time, t);
        normals.push(axis === 0 ? [-dir, 0] : [0, -dir]);
        break;
      }
    }
  }
  return { time, normals };
}

/**
 * A face disc (r 0.5) stands for the lip of a stone face, and the sole bar of the painted faces was drawn for the 28 x 16 box, not the round foot: a round foot put her sole on a face in
 * 2600 of 8560 terrace walks (61 of 8176 with the box), and no one radius both kept the soles off and left the gaps the box walks through open (a column of discs 17 px apart is open
 * to the box and shut to a 29 px circle). So faces keep develop's own piece code (the box slides, then a push-out that may sidestep); trunks, kit feet and every other disc get the round foot.
 */
const isFace = (disc: Disc): boolean => disc.r === FACE_DISC_RADIUS;

/** Whether the body box meets a face disc: the box's nearest point to the disc's centre is closer than its radius. */
function overlapsFace(x: number, y: number, disc: Disc): boolean {
  const dx = Math.max(0, Math.abs(x - disc.x) - HALF[0]);
  const dy = Math.max(0, Math.abs(y - disc.y) - HALF[1]);
  const radius = disc.r - 1e-6;
  return dx * dx + dy * dy < radius * radius;
}

function overlaps(x: number, y: number, disc: Disc): boolean {
  if (isFace(disc)) return overlapsFace(x, y, disc);
  const radius = disc.r + FOOT_RADIUS - EPS;
  const dx = x - disc.x;
  const dy = y - disc.y;
  return dx * dx + dy * dy < radius * radius;
}

/** Whether the round foot clears the discs and the tile box stands entirely on open ground. */
export function boxFree(x: number, y: number, open: Open, discs: readonly Disc[]): boolean {
  if (discs.some((disc) => overlaps(x, y, disc))) return false;
  const left = firstTile(x - HALF[0]);
  const top = firstTile(y - HALF[1]);
  for (let tx = left; tx <= lastTile(x + HALF[0]); tx++) {
    for (let ty = top; ty <= lastTile(y + HALF[1]); ty++) {
      if (!open(tx, ty, [tx, ty])) return false;
      if (tx > left && !open(tx, ty, [tx - 1, ty])) return false;
      if (ty > top && !open(tx, ty, [tx, ty - 1])) return false;
    }
  }
  return true;
}

/**
 * The nearest tile whose middle a body can stand on, for a saved place that lies where a thing now stands (a fence drawn after the save, a closed ring with no gate): rings of
 * tiles round `from`, the nearest first, up to `rings`. `shut` says a body point that is no place to stand although the box is free (inside a closed ring).
 */
export function nearestClearTile(from: readonly [number, number], open: Open, discs: readonly Disc[], shut: (x: number, y: number) => boolean = () => false, rings = 6): [number, number] | undefined {
  const free = (tx: number, ty: number): boolean => {
    const x = tx * ART_PX + ART_PX / 2;
    const y = ty * ART_PX + ART_PX / 2;
    return boxFree(x, y, open, discs) && !shut(x, y);
  };
  for (let r = 0; r <= rings; r++) {
    let best: [number, number] | undefined;
    let bestD = Infinity;
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = from[0] + dx;
        const ty = from[1] + dy;
        const d = dx * dx + dy * dy;
        if (d < bestD && free(tx, ty)) {
          best = [tx, ty];
          bestD = d;
        }
      }
    }
    if (best) return best;
  }
  return undefined;
}

/**
 * The tile a body set down in a block steps out to: the nearest clear tile that a walk of two steps, four ways, reaches from hers, each step one `open` lets by. Two such
 * steps are the least one report to the kernel may cover (`walkDistance`, the server's check), so the step out is never refused and asked again: a clear tile across a face
 * between levels is passed over, though it lies beside her.
 */
export function stepOutTile(from: readonly [number, number], open: Open, discs: readonly Disc[], shut: (x: number, y: number) => boolean): [number, number] | undefined {
  const walked = (tx: number, ty: number): boolean => {
    const dx = tx - from[0];
    const dy = ty - from[1];
    const far = Math.abs(dx) + Math.abs(dy);
    if (far <= 1) return far === 0 || open(tx, ty, from);
    if (far !== 2) return false;
    // two steps: straight through the tile between, or round the corner by either side
    const vias: [number, number][] = dx === 0 || dy === 0 ? [[from[0] + dx / 2, from[1] + dy / 2]] : [[tx, from[1]], [from[0], ty]];
    return vias.some(([vx, vy]) => open(vx, vy, from) && open(tx, ty, [vx, vy]));
  };
  return nearestClearTile(from, open, discs, (x, y) => shut(x, y) || !walked(Math.floor(x / ART_PX), Math.floor(y / ART_PX)), 2);
}

/** A round foot's radial push out, for inspecting placement overlap. Walking can leave a save or regrown foot under its own motion. */
export function pushOutOfDiscs(x: number, y: number, discs: readonly Disc[]): [number, number] {
  for (const disc of discs) {
    if (isFace(disc) || !overlaps(x, y, disc)) continue;
    const dx = x - disc.x;
    const dy = y - disc.y;
    const distance = Math.hypot(dx, dy);
    const radius = disc.r + FOOT_RADIUS;
    x = disc.x + (distance === 0 ? radius : dx * radius / distance);
    y = disc.y + (distance === 0 ? 0 : dy * radius / distance);
  }
  return [x, y];
}

interface DiscHit {
  time: number;
  disc: Disc;
  offset: number;
}

function nearerDisc(a: Disc, b: Disc): boolean {
  return (a.x - b.x || a.y - b.y || a.r - b.r) < 0;
}

function sweepDiscs(p: Point, v: Point, discs: readonly Disc[]): DiscHit | undefined {
  const reach = Math.hypot(...v);
  if (reach <= EPS) return undefined;
  const ux = v[0] / reach;
  const uy = v[1] / reach;
  let hit: DiscHit | undefined;
  for (const disc of discs) {
    const radius = disc.r + FOOT_RADIUS;
    const x = p[0] - disc.x;
    const y = p[1] - disc.y;
    if (Math.abs(x) > radius + reach || Math.abs(y) > radius + reach) continue;
    const inward = -x * ux - y * uy;
    // A save or regrowth can begin inside a disc. Allow only motion that increases its clearance.
    if (inward <= EPS) continue;
    const offset = x * -uy + y * ux;
    const cross = radius * radius - offset * offset;
    if (cross <= EPS) continue;
    const time = Math.max(0, inward - Math.sqrt(cross)) / reach;
    if (time > 1 || (hit && (time > hit.time || (time === hit.time && !nearerDisc(disc, hit.disc))))) continue;
    hit = { time, disc, offset };
  }
  return hit;
}

function nearby(p: Point, reach: number, discs: readonly Disc[]): Disc[] {
  return discs.filter((d) => Math.abs(p[0] - d.x) <= d.r + FOOT_RADIUS + reach + EPS
    && Math.abs(p[1] - d.y) <= d.r + FOOT_RADIUS + reach + EPS);
}

/** The route walker asks the same geometry for every candidate segment. */
export function segmentFree(p: Point, to: Point, open: Open, discs: readonly Disc[]): boolean {
  const v: Point = [to[0] - p[0], to[1] - p[1]];
  // A face is met by the box, as the walker meets it: a segment shorter than the box's height cannot slip through one, so the end is the only place to look (the start is free by the caller).
  return sweepTiles(p, v, open).time === 1
    && (sweepDiscs(p, v, discs.filter((d) => !isFace(d)))?.time ?? 1) === 1
    && !discs.some((d) => isFace(d) && overlapsFace(to[0], to[1], d));
}

function contactNormals(p: Point, discs: readonly Disc[]): Point[] {
  const normals: Point[] = [];
  for (const disc of discs) {
    const dx = p[0] - disc.x;
    const dy = p[1] - disc.y;
    const distance = Math.hypot(dx, dy);
    if (distance > EPS && distance <= disc.r + FOOT_RADIUS + EPS) normals.push([dx / distance, dy / distance]);
  }
  return normals;
}

/** In two dimensions the closest allowed velocity is free, on one of the tangents, or zero at a pinch. */
function project(v: Point, normals: readonly Point[]): Point {
  const permits = (step: Point) => normals.every((n) => dot(step, n) >= -EPS);
  if (permits(v)) return v;
  let best: Point = [0, 0];
  let error = dot(v, v);
  for (const n of normals) {
    const along = dot(v, n);
    const tangent = at(v, n, -along);
    const cost = along * along;
    if (!permits(tangent)) continue;
    if (cost < error || (cost === error && (tangent[0] - best[0] || tangent[1] - best[1]) < 0)) {
      best = tangent;
      error = cost;
    }
  }
  return best;
}

function detour(p: Point, v: Point, hit: DiscHit, normal: Point, open: Open, discs: readonly Disc[]): Point {
  const side = hit.offset < -EPS ? -1 : 1;
  for (const sign of [side, -side]) {
    // The opposite side's perpendicular may point inward on a slightly off-centre hit.
    const step = project([-sign * v[1], sign * v[0]], [normal]);
    if (Math.hypot(...step) > EPS && segmentFree(p, at(p, step, 1), open, discs)) return step;
  }
  return [0, 0];
}

/** A contiguous authored foot shares one exposed boundary. */
function joined(disc: Disc, others: readonly Disc[]): boolean {
  return others.some((other) => {
    if (other === disc) return false;
    const radii = disc.r + other.r;
    return Math.hypot(disc.x - other.x, disc.y - other.y) <= radii + EPS;
  });
}

/** How many face centres inside the box make a chain pushed out in one move (fewer are pushed out one by one, as develop does). */
const CHAIN_MIN = 6;

/** Develop's push-out: the box leaves each face disc it overlaps by the nearest point of its own edge, and the first disc that caused it. */
function resolveFaces(x: number, y: number, faces: readonly Disc[], again = true): [number, number, Disc?] {
  const [hw, hh] = HALF;
  let px = x;
  let py = y;
  let hit: Disc | undefined;
  let chained = false;
  for (const d of faces) {
    if (Math.abs(d.x - px) > hw + d.r || Math.abs(d.y - py) > hh + d.r) continue;
    const nx = Math.min(px + hw, Math.max(px - hw, d.x));
    const ny = Math.min(py + hh, Math.max(py - hh, d.y));
    const vx = nx - d.x;
    const vy = ny - d.y;
    const dist = Math.hypot(vx, vy);
    if (dist >= d.r) continue;
    hit ??= d;
    if (dist === 0) {
      // The disc's centre lies inside the box: the box leaves by one face for all the centres inside it, the face that takes the least,
      // so a chain of discs is left in one push and not shoved on by each disc in turn.
      const inside = faces.filter((e) => Math.abs(e.x - px) <= hw && Math.abs(e.y - py) <= hh);
      if (inside.length < CHAIN_MIN) {
        // a few centres: each leaves as develop's push leaves it, by the nearer face
        const left = d.x - (px - hw);
        const right = px + hw - d.x;
        const up = d.y - (py - hh);
        const down = py + hh - d.y;
        const nearest = Math.min(left, right, up, down);
        if (nearest === left || nearest === right) px += (nearest === left ? 1 : -1) * (nearest + d.r);
        else py += (nearest === up ? 1 : -1) * (nearest + d.r);
        continue;
      }
      let least = Infinity;
      let ax = 0;
      let ay = 0;
      for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        // the push along (sx, sy) that clears every centre inside the box
        const need = Math.max(...inside.map((e) => (sx !== 0 ? (sx > 0 ? e.x - (px - hw) : px + hw - e.x) : sy > 0 ? e.y - (py - hh) : py + hh - e.y) + e.r));
        if (need < least) {
          least = need;
          ax = sx;
          ay = sy;
        }
      }
      px += ax * least;
      py += ay * least;
      chained = true;
      continue;
    }
    px += (vx / dist) * (d.r - dist);
    py += (vy / dist) * (d.r - dist);
  }
  // A chain's push may end against a disc the pass had already gone by: once more, from there (the second pass is develop's own).
  if (chained && again) {
    const [qx, qy] = resolveFaces(px, py, faces, false);
    return [qx, qy, hit];
  }
  return [px, py, hit];
}

/** An all-or-nothing move over checked tile edges, the first axis then the other. Gives the point between the axes and the end, or nothing when the tiles stop it short. */
function slideAcross(p: Point, to: Point, first: 0 | 1, open: Open): { mid: Point; end: Point } | undefined {
  const step: Point = [to[0] - p[0], to[1] - p[1]];
  const second = first === 0 ? 1 : 0;
  const along = (from: Point, axis: 0 | 1): Point | undefined => {
    if (Math.abs(step[axis]) <= EPS) return from;
    const v: Point = axis === 0 ? [step[0], 0] : [0, step[1]];
    return sweepTiles(from, v, open).time === 1 ? at(from, v, 1) : undefined;
  };
  const mid = along(p, first);
  const end = mid && along(mid, second);
  return mid && end ? { mid, end: to } : undefined;
}

/**
 * Develop's shove for the face discs: a box left overlapping a face by the piece's slides is pushed out when that gives useful motion, and otherwise sidestepped across the move (the
 * offset's side first, then the other), by at most the piece's reach, from where the piece began. The path the foot took is `via` then `to`; `replaced` says the forward attempt was
 * replaced or cancelled (the piece's lane easing is then skipped).
 */
function shoveFaces(landing: Point, before: Point, motion: Point, open: Open, near: readonly Disc[], left: Tile | undefined, kept: Point | undefined, shut: readonly Flat[]): { via: Point[]; to: Point; replaced: boolean; hit: boolean; side?: Point } {
  const [nx, ny, hit] = resolveFaces(landing[0], landing[1], near.filter(isFace));
  if (!hit) return { via: [], to: landing, replaced: false, hit: false };
  // A push or a sidestep may not end on a trunk's round foot either, nor in the notch of a joined pair: the pair's flat would slide her back onto the face, turn about.
  const clear = (x: number, y: number) => !near.some((d) => overlaps(x, y, d));
  const free = (x: number, y: number) => clear(x, y) && !shut.some((e) => offFlat([x, y], e) < -TOUCH && inNotch([x, y], e));
  // Another foot or a wall can prevent the push from clearing the overlap.
  const push = free(nx, ny) ? (slideAcross(landing, [nx, ny], 0, open) ?? slideAcross(landing, [nx, ny], 1, open)) : undefined;
  const [mx, my] = motion;
  const reach = Math.hypot(mx, my);
  if (push && Math.hypot(nx - before[0], ny - before[1]) >= reach / 4) return { via: [push.mid], to: push.end, replaced: false, hit: true };
  // The perpendicular points clockwise in screen space from the input. On dead centre, take that side.
  const sideX = -my;
  const sideY = mx;
  const offset = (before[0] - hit.x) * sideX + (before[1] - hit.y) * sideY;
  // The side she last stepped along this face goes first, so a pocket the nearer side ends in is not paced back and forth; the offset's side decides the first step.
  const side = kept ? (kept[0] * sideX + kept[1] * sideY < 0 ? -1 : 1) : offset < -1e-6 * reach ? -1 : 1;
  const [tx, ty] = [Math.floor(before[0] / ART_PX), Math.floor(before[1] / ART_PX)];
  let backtrack: { via: Point[]; to: Point; side: Point } | undefined;
  for (const s of [side, -side]) {
    // A way she has been stepping along the face is not turned back on: at its end she stands (a pocket's two ends are no beat to pace).
    if (kept && s * (kept[0] * sideX + kept[1] * sideY) < 0) continue;
    const across = slideAcross(before, [before[0] + s * sideX, before[1] + s * sideY], 0, open);
    if (across && free(...across.end)) {
      const [nextX, nextY] = [Math.floor(across.end[0] / ART_PX), Math.floor(across.end[1] / ART_PX)];
      if (nextX === left?.[0] && nextY === left[1] && ((nextX - tx) * mx < 0 || (nextY - ty) * my < 0)) {
        backtrack ??= { via: [before, across.mid], to: across.end, side: [s * sideX, s * sideY] as Point };
        continue;
      }
      return { via: [before, across.mid], to: across.end, replaced: true, hit: true, side: [s * sideX, s * sideY] };
    }
  }
  // A diagonal sidestep that stays on course avoids bouncing over the same tile edge.
  if (backtrack) return { ...backtrack, replaced: true, hit: true };
  if (push) return { via: [push.mid], to: push.end, replaced: false, hit: true };
  // A save or regrowth can place the body inside a foot. Let the player walk out.
  if (!clear(...before)) return { via: [], to: landing, replaced: false, hit: true };
  return { via: [], to: before, replaced: true, hit: true };
}

/** How far before a small plant's foot a walk starts to lean aside, art px: half a tile, so she turns by about 25 degrees at most and not at the leaves. */
const LEAN_FROM = ART_PX / 2;
/** The widest lean, as the share of her pace that still goes the held way (35 degrees): a walk that starts right beside the plant is not swung sideways, it slides. */
const LEAN_KEEPS = 0.82;
/** Her least pace while she steps round a row that lies across her way from so close that the lean would be wider: the slide has nothing to go by on a flat row, and she would stand there for good. */
const STEP_ROUND = 0.5;

/**
 * The motion turned just enough to pass a small plant's foot (a short row of circles) on the side she already leans to, or on the other when that one is shut, at her whole pace. Meeting such a
 * foot dead centre and sliding round it took her pace down to a fifth for a few frames, which reads as a hitch of the game. The foot stays closed: with no free way past, the motion is left alone
 * and the slide of `walkRoundPiece` answers, as at every other foot.
 */
export function leanAside(p: Point, motion: Point, open: Open, discs: readonly Disc[]): Point {
  const pace = Math.hypot(...motion);
  if (pace <= EPS) return motion;
  const ux = motion[0] / pace;
  const uy = motion[1] / pace;
  let near: { disc: Disc; last: number; far: number; middle: number; half: number } | undefined;
  for (const disc of discs) {
    if (disc.lean === undefined) continue;
    const last = disc.lean;
    const dy = disc.y - p[1];
    // to the nearest place of the row, which runs from left to right
    const far = Math.hypot(Math.max(disc.x - p[0], 0, p[0] - last), dy);
    const radius = disc.r + FOOT_RADIUS;
    if (far > LEAN_FROM || (near && far >= near.far)) continue;
    // the row seen along the held way: ahead of her, its middle to her side, and half its breadth across her way
    const [first, second] = [disc.x - p[0], last - p[0]];
    if (Math.max(first * ux, second * ux) + dy * uy <= 0) continue;
    const middle = ((first + second) / 2) * uy - dy * ux;
    const half = Math.abs((second - first) * uy) / 2;
    if (Math.abs(middle) < radius + half - EPS) near = { disc, last, far, middle, half };
  }
  if (!near) return motion;
  const side = near.middle < -EPS ? -1 : 1;
  return pastRow(p, [ux, uy], pace, side, near, open, discs) ?? pastRow(p, [ux, uy], pace, -side, near, open, discs) ?? motion;
}

/** The motion past one side of a small plant's row (`leanAside`), or undefined when that way is too wide or not free. */
function pastRow(p: Point, [ux, uy]: Point, pace: number, side: number, { disc, last, far: gap, middle, half }: { disc: Disc; last: number; far: number; middle: number; half: number }, open: Open, discs: readonly Disc[]): Point | undefined {
  // a hair wider than the foot, so the way past never counts as a touch
  const radius = Math.min(gap, disc.r + FOOT_RADIUS + 0.01);
  // past the end that asks for the wider turn: the other one then lies inside it
  let turn = -Infinity;
  let way: Point = [ux, uy];
  let end = disc.x;
  let length = 0;
  for (const x of [disc.x, last]) {
    const far = Math.hypot(x - p[0], disc.y - p[1]);
    const sin = (side * radius) / far;
    const cos = Math.sqrt(1 - sin * sin);
    const cx = (x - p[0]) / far;
    const cy = (disc.y - p[1]) / far;
    const to: Point = [cx * cos - cy * sin, cx * sin + cy * cos];
    const wide = side * Math.atan2(ux * to[1] - uy * to[0], to[0] * ux + to[1] * uy);
    if (wide > turn) [turn, way, end, length] = [wide, to, x, far * cos];
  }
  const keeps = way[0] * ux + way[1] * uy;
  // too wide for a lean: only a row that lies across her way and that she would meet on its flat is stepped round
  if (keeps < LEAN_KEEPS && (keeps < -EPS || 2 * half < FOOT_RADIUS || Math.abs(middle) > half + radius / 2)) return undefined;
  // the way to the plant's side, the place beside it and the straight way on are all free: she is never led into a notch between the plant and its neighbour
  const beside: Point = [end - side * uy * radius, disc.y + side * ux * radius];
  if (!segmentFree(p, at(p, way, Math.max(pace, length)), open, discs) || !boxFree(beside[0], beside[1], open, discs) || !segmentFree(beside, at(beside, [ux, uy], 2 * radius + Math.abs(last - disc.x)), open, discs)) return undefined;
  const kept = keeps < LEAN_KEEPS ? pace * Math.max(STEP_ROUND, keeps) : pace;
  return [way[0] * kept, way[1] * kept];
}

/** Spend one piece of motion, calling visit in order only for the segments the foot actually walks. */
export function walkRoundPiece(start: Point, motion: Point, open: Open, discs: readonly Disc[], visit: (p: Point) => void): boolean {
  const near = nearby(start, Math.hypot(...motion), discs.filter((d) => !isFace(d)));
  let p = start;
  let v = motion;
  let walls: Point[] = [];
  let metDisc = false;
  for (let i = 0; i < MAX_CONTACTS && Math.hypot(...v) > EPS; i++) {
    const tile = sweepTiles(p, v, open);
    const round = sweepDiscs(p, v, near);
    const time = Math.min(tile.time, round?.time ?? 1);
    if (time > 0) {
      p = at(p, v, time);
      visit(p);
      if (time > EPS) walls = [];
    }
    if (time === 1) break;

    const rest: Point = [v[0] * (1 - time), v[1] * (1 - time)];
    const hit = round && round.time <= tile.time + EPS ? round : undefined;
    const normals = contactNormals(p, near);
    if (tile.time <= time + EPS) walls.push(...tile.normals);
    const canDetour = !metDisc && hit && normals.length === 1 && walls.length === 0
      && (Math.abs(hit.offset) <= EPS || Math.abs(hit.offset) < Math.max(0, hit.disc.r - GLANCE_INSET) - EPS)
      && !joined(hit.disc, near);
    metDisc ||= hit !== undefined;
    if (canDetour) {
      const step = detour(p, rest, hit, normals[0]!, open, near);
      if (Math.hypot(...step) > EPS) visit(at(p, step, 1));
      break;
    }
    v = project(rest, [...walls, ...normals]);
  }
  return metDisc;
}

/** How near a flat of the outline counts as touching it (art px). */
const TOUCH = 1e-6;
/** What a bucket of the outline holds round its own cell (art px): a piece is at most 8 px, and a chord of the look-ahead is under 8 px. */
const REACH = 12;

/** A list with nothing in it, for every list that has nothing. */
const NO_DISCS: readonly Disc[] = [];

/** A flat wall of the joined outline: an outer tangent of two feet her foot cannot pass between, its normal out of the pair. */
interface Flat {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  nx: number;
  ny: number;
  len: number;
  a: Disc;
  b: Disc;
  ra: number;
  rb: number;
  /** which side of the line from `a` to `b` this tangent lies on */
  side: number;
}

/** The two outer tangents of two feet, each grown by her foot's radius. None when one round lies inside the other. */
function tangents(a: Disc, b: Disc): Flat[] {
  const ra = a.r + FOOT_RADIUS;
  const rb = b.r + FOOT_RADIUS;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d <= Math.abs(ra - rb) + 1e-9) return [];
  const ux = dx / d;
  const uy = dy / d;
  const k = (ra - rb) / d;
  const s = Math.sqrt(Math.max(0, 1 - k * k));
  return [1, -1].map((side) => {
    const nx = k * ux - side * s * uy;
    const ny = k * uy + side * s * ux;
    const [ax, ay, bx, by] = [a.x + ra * nx, a.y + ra * ny, b.x + rb * nx, b.y + rb * ny];
    return { ax, ay, bx, by, nx, ny, len: Math.hypot(bx - ax, by - ay), a, b, ra, rb, side };
  });
}

/** How far along a flat, from its first end, a point stands. */
const alongFlat = (x: number, y: number, e: Flat): number => ((x - e.ax) * (e.bx - e.ax) + (y - e.ay) * (e.by - e.ay)) / e.len;
/** How far out of a flat's line a point stands; under nothing is behind it. */
const offFlat = (p: Point, e: Flat): number => (p[0] - e.ax) * e.nx + (p[1] - e.ay) * e.ny;

/**
 * Whether she stands in the notch a flat closes: behind its line, within its length, on the flat's own side of the line through the two centres, outside both rounds.
 * A foot's round lies a hair behind its own tangent everywhere but at the one point they share, so a body sliding along the round arrives here by a millionth of a pixel:
 * the flat holds her from there too, as a disc holds a body that begins inside it.
 */
function inNotch(p: Point, e: Flat): boolean {
  const along = alongFlat(p[0], p[1], e);
  if (along < -TOUCH || along > e.len + TOUCH) return false;
  if (((e.b.x - e.a.x) * (p[1] - e.a.y) - (e.b.y - e.a.y) * (p[0] - e.a.x)) * e.side <= 0) return false;
  return Math.hypot(p[0] - e.a.x, p[1] - e.a.y) >= e.ra - 1e-6 && Math.hypot(p[0] - e.b.x, p[1] - e.b.y) >= e.rb - 1e-6;
}

/** The first flat the moving point meets (time 0 to 1 of `v`). A flat stops her only from outside, or out of its notch, and only within its length. */
function sweepFlats(p: Point, v: Point, flats: readonly Flat[]): { time: number; flat: Flat } | undefined {
  let hit: { time: number; flat: Flat } | undefined;
  for (const e of flats) {
    const into = v[0] * e.nx + v[1] * e.ny;
    if (into >= -EPS) continue; // moving along it or away from it
    const off = offFlat(p, e);
    if (off < -TOUCH && !inNotch(p, e)) continue;
    const time = Math.max(0, off) / -into;
    if (time > 1 || (hit && time >= hit.time)) continue;
    const along = alongFlat(p[0] + v[0] * time, p[1] + v[1] * time, e);
    if (along < -TOUCH || along > e.len + TOUCH) continue;
    hit = { time, flat: e };
  }
  return hit;
}

/** The flats she stands on (or in whose notch she stands). Two that cross make a real pocket: both hold. */
function flatsAt(p: Point, flats: readonly Flat[]): Flat[] {
  return flats.filter((e) => {
    const off = offFlat(p, e);
    if (off > TOUCH || (off < -TOUCH && !inNotch(p, e))) return false;
    const along = alongFlat(p[0], p[1], e);
    return along >= -TOUCH && along <= e.len + TOUCH;
  });
}

/** What one tile of the land holds of the outline. */
interface Bucket {
  rounds: Disc[];
  flats: Flat[];
}
const NO_BUCKET: Bucket = { rounds: [], flats: [] };
const NO_FLATS: readonly Flat[] = [];

/**
 * The joined outline of the round feet: the feet themselves and the two outer tangents of every two she cannot pass between, bucketed by tile.
 * Making it for the valley's 2000 feet costs tens of milliseconds, so it is made when the land loads (`Walker.learn`), never in a walking frame;
 * a foot that comes or goes (a felled tree, a fence that opens) remakes only the tangents round it.
 */
class Outline {
  /** the feet in, by the disc itself: the order each came in (a pair is taken from the earlier one) and the last list it was in */
  private readonly feet = new Map<Disc, { n: number; pass: number }>();
  private came = 0;
  private pass = 0;
  private readonly partners = new Map<Disc, Set<Disc>>();
  private readonly pairs = new Map<number, Flat[]>();
  private readonly buckets = new Map<number, Bucket>();
  private seen: readonly Disc[] = [];

  at(x: number, y: number): Bucket {
    return this.buckets.get(Math.floor(x / ART_PX) * 65536 + Math.floor(y / ART_PX)) ?? NO_BUCKET;
  }

  /** Whether another foot stands too near this one for her to pass between. */
  paired(d: Disc): boolean {
    return this.partners.has(d);
  }

  /**
   * Take in the round feet as they are now. The list it took last time costs nothing. In a new one the same disc is the same foot, so whoever makes the lists keeps
   * the discs of the feet that stay (painted.ts `trunkDiscs`, kit-feet.ts); a list of new discs for the same feet is right too, and costs a whole outline.
   */
  learn(rounds: readonly Disc[]): boolean {
    if (rounds === this.seen) return false;
    this.seen = rounds;
    const pass = ++this.pass;
    const come: Disc[] = [];
    for (const d of rounds) {
      const foot = this.feet.get(d);
      if (foot) foot.pass = pass;
      else {
        this.feet.set(d, { n: this.came++, pass });
        come.push(d);
      }
    }
    const gone: Disc[] = [];
    for (const [d, foot] of this.feet) if (foot.pass !== pass) gone.push(d);
    if (come.length === 0 && gone.length === 0) return false;
    // the pairs whose tangents are to be made: the new ones, and those already there among the neighbours of a foot that came or went (a third foot can cover a tangent)
    const fresh = new Set(come);
    const stale = new Map<number, [Disc, Disc]>();
    const mark = (p: Disc, q: Disc) => {
      const pair: [Disc, Disc] = this.feet.get(p)!.n < this.feet.get(q)!.n ? [p, q] : [q, p];
      stale.set(this.pairKey(...pair), pair);
    };
    const among = (near: ReadonlySet<Disc>) => {
      for (const p of near) {
        if (fresh.has(p)) continue;
        for (const q of this.partners.get(p) ?? []) if (near.has(q) && !fresh.has(q)) mark(p, q);
      }
    };
    // a bucket is gone through once, however many of its feet and flats leave: a fence that opens takes a hundred feet from the same few
    const left = new Set(gone);
    const emptied = new Set<Bucket>();
    for (const d of gone) this.over(d, (b) => emptied.add(b));
    for (const b of emptied) b.rounds = b.rounds.filter((o) => !left.has(o));
    const dead = new Set<Flat>();
    const stripped = new Set<Bucket>();
    const drop = (pair: number) => {
      for (const e of this.pairs.get(pair) ?? []) {
        dead.add(e);
        this.overFlat(e, (b) => stripped.add(b));
      }
      this.pairs.delete(pair);
    };
    // every leaving foot is taken out first, and the neighbours are marked after: a fence that opens takes a hundred feet that are each other's neighbours
    const around: Disc[][] = [];
    for (const d of gone) {
      const near = this.partners.get(d);
      if (!near) continue;
      this.partners.delete(d);
      const n = this.feet.get(d)!.n;
      const stay: Disc[] = [];
      for (const p of near) {
        drop(this.feet.get(p)!.n < n ? this.pairKey(p, d) : this.pairKey(d, p));
        const set = this.partners.get(p)!;
        set.delete(d);
        if (left.has(p)) continue;
        if (set.size === 0) this.partners.delete(p);
        else stay.push(p);
      }
      if (stay.length > 1) around.push(stay);
    }
    // only the feet that stay, and each pair of them once
    for (const stay of around) {
      for (let i = 0; i < stay.length; i++) {
        const p = stay[i]!;
        const set = this.partners.get(p);
        if (!set) continue; // a later leaving foot took its last partner
        const n = this.feet.get(p)!.n;
        for (let j = i + 1; j < stay.length; j++) {
          const q = stay[j]!;
          if (!set.has(q)) continue;
          const m = this.feet.get(q)!.n;
          if (!stale.has(n < m ? n * 1e7 + m : m * 1e7 + n)) mark(p, q);
        }
      }
    }
    for (const d of come) {
      const near = new Set<Disc>();
      this.over(d, (b) => {
        for (const o of b.rounds) if (Math.hypot(o.x - d.x, o.y - d.y) < d.r + o.r + 2 * FOOT_RADIUS - 1e-6) near.add(o);
        b.rounds.push(d);
      });
      if (near.size === 0) continue;
      this.partners.set(d, near);
      for (const p of near) {
        let set = this.partners.get(p);
        if (!set) this.partners.set(p, (set = new Set()));
        set.add(d);
        mark(p, d);
      }
      among(near);
    }
    for (const d of gone) this.feet.delete(d);
    // in the order of the pairs, so an outline made from a list is the same every time
    const remade = [...stale].filter(([, [a, b]]) => this.partners.get(a)?.has(b)).sort((p, q) => p[0] - q[0]);
    for (const [pair] of remade) drop(pair);
    for (const b of stripped) b.flats = b.flats.filter((e) => !dead.has(e));
    for (const [, [a, b]] of remade) this.make(a, b);
    return true;
  }

  /** One number for a pair, in the order of its two feet. */
  private pairKey(a: Disc, b: Disc): number {
    return this.feet.get(a)!.n * 1e7 + (this.feet.get(b)?.n ?? 0);
  }

  /** Every bucket a box of the land reaches, made when first asked. */
  private cells(x0: number, y0: number, x1: number, y1: number, visit: (b: Bucket) => void): void {
    for (let cx = Math.floor((x0 - REACH) / ART_PX); cx <= Math.floor((x1 + REACH) / ART_PX); cx++) {
      for (let cy = Math.floor((y0 - REACH) / ART_PX); cy <= Math.floor((y1 + REACH) / ART_PX); cy++) {
        const k = cx * 65536 + cy;
        let b = this.buckets.get(k);
        if (!b) this.buckets.set(k, (b = { rounds: [], flats: [] }));
        visit(b);
      }
    }
  }

  private over(d: Disc, visit: (b: Bucket) => void): void {
    const R = d.r + FOOT_RADIUS;
    this.cells(d.x - R, d.y - R, d.x + R, d.y + R, visit);
  }

  private overFlat(e: Flat, visit: (b: Bucket) => void): void {
    this.cells(Math.min(e.ax, e.bx), Math.min(e.ay, e.by), Math.max(e.ax, e.bx), Math.max(e.ay, e.by), visit);
  }

  private make(a: Disc, b: Disc): void {
    const between = [...this.partners.get(a)!].filter((c) => this.partners.get(b)!.has(c));
    // a tangent that a third foot, paired with both, touches or crosses strictly between its ends is covered by the two shorter ones:
    // a fence chain keeps a tangent a neighbour, not one for every two feet within reach
    const flats = tangents(a, b).filter((e) => !between.some((c) => {
      const along = ((c.x - e.ax) * (e.bx - e.ax) + (c.y - e.ay) * (e.by - e.ay)) / e.len;
      return along > 1e-6 && along < e.len - 1e-6 && Math.abs(offFlat([c.x, c.y], e)) <= c.r + FOOT_RADIUS + 1e-6;
    }));
    this.pairs.set(this.pairKey(a, b), flats);
    for (const e of flats) this.overFlat(e, (bucket) => bucket.flats.push(e));
  }
}

/** The ways round feet she has taken under one held way (`steer`). A turn of the key or its release forgets them. */
interface KeptWays {
  /** the held motion of the last frame: a turn of more than SAME_STEER from one frame to the next starts afresh */
  steer: Point;
  /** the held motion the ways were first kept under: a stick that drifts keeps its side, up to a quarter turn from here */
  from: Point;
  /** the foot and the side taken round it: +1 is the held way turned a quarter */
  sides: Map<Disc, number>;
  /** feet found shut both ways */
  shut: Set<Disc>;
  /** whether this frame walked a kept way: the guard does not count it as a turn-back */
  stepped: boolean;
  /** the way she goes along a face she meets almost square, to its end that is near: kept until the face lets her go, never turned back on. It was looked for from `at` with
   * `held` held, so it is looked for afresh once she is NEAR px from there or the stick has turned to another steering a little at a time */
  face: { way: Point; at: Point; held: Point } | undefined;
  /** whether her last piece ended in a stand against a face with no end near */
  stands: boolean;
  /** whether this is the look ahead along a face (`faceAhead`), which goes along every face it meets */
  looking: boolean;
}

/**
 * Whether the way round foot `d` by one side is open, from where she stands on its round (`n` her unit normal from the foot): the arc to the point where the held way
 * leaves the round on that side, walked as chords of at most 30 degrees (under 8 px, they cut the arc by half a pixel), each free of tiles, other feet, flats and stone
 * faces. Then the held way for one more radius: a wall that turns it back onto this same foot shuts the side (a trunk a few px off a wall: the side point is free, the
 * pocket behind it is not). Asked once for a foot under one held way.
 */
function wayRound(p: Point, d: Disc, n: Point, sign: number, held: Point, open: Open, shape: Outline, faces: readonly Disc[]): boolean {
  const R = d.r + FOOT_RADIUS;
  const e: Point = [-sign * held[1], sign * held[0]]; // the side point's normal: the held way turned a quarter to that side
  let phi = -sign * Math.atan2(n[0] * e[1] - n[1] * e[0], dot(n, e)); // the turn to that side, in the sense the walk turns
  if (phi < 0) phi = dot(n, e) > 0 ? 0 : phi + 2 * Math.PI; // already past that side point (a wall turned her onto the foot there): no arc to walk, not nearly a whole one
  const steps = Math.max(1, Math.ceil(phi / (Math.PI / 6)));
  let a = p;
  for (let i = 1; i <= steps; i++) {
    const turn = (phi * i) / steps;
    const [c, t] = [Math.cos(turn), Math.sin(turn)];
    const b: Point = [d.x + R * (n[0] * c + sign * n[1] * t), d.y + R * (n[1] * c - sign * n[0] * t)];
    const chord: Point = [b[0] - a[0], b[1] - a[1]];
    const local = shape.at(a[0], a[1]); // a chord is shorter than a bucket's reach
    if (sweepTiles(a, chord, open).time < 1 || (sweepDiscs(a, chord, local.rounds.filter((o) => o !== d))?.time ?? 1) < 1
      || sweepFlats(a, chord, local.flats) || faces.some((f) => overlapsFace(b[0], b[1], f))) return false;
    a = b;
  }
  const tile = sweepTiles(a, [held[0] * R, held[1] * R], open);
  if (tile.time < 1) {
    const q: Point = at(a, held, R * tile.time);
    const turned = project(held, tile.normals);
    const size = Math.hypot(...turned);
    if (size > 1e-6 && sweepDiscs(q, [(turned[0] / size) * 2 * R, (turned[1] / size) * 2 * R], [d])) return false;
  }
  return true;
}

/**
 * Whether her straight steps across the held way have room on one side of a foot met nearly head-on: the line from where she stands to the head-on zone's edge and one
 * piece more, free of tiles, other feet and flats. A step lands her at most ACROSS of a piece past the edge: the rest of the piece is margin, kept on purpose.
 */
function roomAcross(p: Point, d: Disc, sign: number, offset: number, held: Point, open: Open, shape: Outline): boolean {
  let a = p;
  for (let rest = Math.min(d.r + FOOT_RADIUS, Math.max(0, d.r - GLANCE_INSET) + PIECE) - sign * offset; rest > EPS; ) {
    const hop = Math.min(PIECE, rest);
    const b: Point = [a[0] - sign * held[1] * hop, a[1] + sign * held[0] * hop];
    const local = shape.at(a[0], a[1]);
    if (!segmentFree(a, b, open, local.rounds.filter((o) => o !== d)) || sweepFlats(a, [b[0] - a[0], b[1] - a[1]], local.flats)) return false;
    a = b;
    rest -= hop;
  }
  return true;
}

/**
 * What the face she slides along holds for her in the next NEAR px: 1 when it ends there, by letting her go (one piece gains half of itself on the held way) or in the corner she
 * comes to rest in; else the share of the pace it gives on the whole;
 * 0 when she cannot go along it at all. It is the same slide run ahead from where she stands, a piece at a time; it changes nothing of hers.
 */
function faceAhead(p: Point, held: Point, open: Open, shape: Outline, faces: readonly Disc[], ways: KeptWays): number {
  const ahead: KeptWays = { ...ways, sides: new Map(ways.sides), shut: new Set(ways.shut), stands: false, looking: true };
  const stones = nearby(p, NEAR + 2 * PIECE + BODY_BOX.w, faces);
  const piece: Point = [held[0] * PIECE, held[1] * PIECE];
  let q = p;
  let gone = 0;
  for (let n = 0; n < MOST_AHEAD && gone < NEAR; n++) {
    const from = q;
    slidePiece(from, piece, open, shape, stones, (to) => (q = to), ahead);
    const step: Point = [q[0] - from[0], q[1] - from[1]];
    const far = Math.hypot(...step);
    if (far <= EPS) return gone > EPS ? 1 : 0;
    gone += far;
    if (stones.some((d) => overlapsFace(q[0], q[1], d))) break;
    if (dot(step, held) >= ACROSS * PIECE) return 1;
  }
  return gone > 0 ? dot([q[0] - p[0], q[1] - p[1]], held) / gone : 0;
}

/**
 * One piece of the walk among round feet. `motion` is the held way, or its lean before a small plant (`leanAside`), times the piece's length and never changes inside the piece. Four rules:
 * 1. She travels along the projection of the HELD motion (never of what an earlier contact left of it) onto everything she touches now: the tile walls the held motion
 *    presses on, the feet she touches, the flats of the joined pairs. When nothing forward is left she stands. A slide never steps back.
 * 2. A LONE foot the slide cannot pass (met nearly head-on, or met while a wall turns her onto it): the first time, she looks which way round it is open (the side she
 *    is on first; met nearly head-on, the side where her step across has room first), takes it and KEEPS it while the same way is held: a straight step across where
 *    it fits, else along the foot's own round, until she is past its middle. A side is never chosen twice under one hold; a foot shut both ways is remembered.
 * 3. Two feet her foot cannot pass between are one shape: their two outer tangents are walls from outside, and the notch behind a tangent is shut. A paired foot met
 *    head-on in the open is stepped aside from; it is never walked round by the long way.
 * 4. A slide slower than half the pace (a face met almost square) is not left to its projection, which would inch her along with her legs still: where the face ends
 *    within NEAR px she goes along it at half the pace to its end; with no end near, and a face that gives less than CREEP, she stands.
 * Says whether anything but a tile was met (the lane easing is then skipped).
 */
function slidePiece(start: Point, motion: Point, open: Open, shape: Outline, faces: readonly Disc[], visit: (p: Point) => void, ways: KeptWays): boolean {
  const length = Math.hypot(...motion);
  const local = shape.at(start[0], start[1]);
  const near = nearby(start, length, local.rounds);
  const flats = local.flats;
  const perp: Point = [-motion[1], motion[0]]; // the held way turned a quarter: side +1
  const offsetOf = (p: Point, d: Disc) => ((p[0] - d.x) * perp[0] + (p[1] - d.y) * perp[1]) / length; // how far she is off the foot's middle, across the held way
  /** where a piece's share `left` along the foot's own round takes her from `p` (`n` her unit normal from it): a shorter arc where the whole one would cross too much */
  const along = (p: Point, d: Disc, n: Point, sign: number, left: number): Point => {
    const R = d.r + FOOT_RADIUS;
    const most = ACROSS * left * length;
    let turn = (left * length) / R;
    for (let tries = 0; ; tries++) {
      const [c, t] = [Math.cos(turn), Math.sin(turn)];
      const step: Point = [d.x + R * (n[0] * c + sign * n[1] * t) - p[0], d.y + R * (n[1] * c - sign * n[0] * t) - p[1]];
      const across = Math.abs(dot(step, perp)) / length;
      if (across <= most + EPS || tries === 3) return step; // the arc stays on the round: it is shortened, never cut as a chord into the foot
      turn *= most / across;
    }
  };
  const clearRound = (p: Point, step: Point, d: Disc) => sweepTiles(p, step, open).time === 1
    && (sweepDiscs(p, step, near.filter((o) => o !== d))?.time ?? 1) === 1;

  // Her kept way round a foot comes before the held way. Past a quarter turn from the head-on point the held way no longer presses on the foot: it would take her off
  // the round and back to the wall she came along, and the next frame would turn her round again.
  for (const d of ways.sides.size > 0 ? near : []) {
    const kept = ways.sides.get(d);
    const dx = start[0] - d.x;
    const dy = start[1] - d.y;
    const distance = Math.hypot(dx, dy);
    if (!kept || distance <= EPS || distance > d.r + FOOT_RADIUS + EPS || kept * offsetOf(start, d) >= 0) continue; // not on its round, or short of its middle
    const step = along(start, d, [dx / distance, dy / distance], kept, 1);
    if (clearRound(start, step, d) && !sweepFlats(start, step, flats)) {
      ways.stepped = true;
      visit(at(start, step, 1));
    }
    return true; // (a way that shut after all: she stands)
  }

  let p = start;
  let v = motion; // the way she travels now: the held motion, or its projection
  let left = 1; // the share of the piece not yet walked
  let walls: Point[] = []; // the tile walls she presses on here
  let met = false;
  const stood = ways.stands;
  ways.stands = false;
  for (let i = 0; i < MAX_CONTACTS && left > EPS; i++) {
    const step: Point = [v[0] * left, v[1] * left];
    if (Math.hypot(...step) <= EPS) break;
    const tile = sweepTiles(p, step, open);
    const round = sweepDiscs(p, step, near);
    const flat = sweepFlats(p, step, flats);
    const time = Math.min(tile.time, round?.time ?? 1, flat?.time ?? 1);
    if (time > 0) {
      p = at(p, step, time);
      visit(p);
      if (time > EPS) walls = [];
    }
    if (time === 1) {
      if (i === 0) ways.face = undefined; // nothing met: the face is behind her
      break;
    }
    left *= 1 - time;
    if (tile.time <= time + EPS) walls.push(...tile.normals);
    met ||= (round !== undefined && round.time <= time + EPS) || (flat !== undefined && flat.time <= time + EPS);

    // rule 1: everything the held motion meets here
    const pressed = sweepTiles(p, motion, open);
    if (pressed.time <= EPS) walls.push(...pressed.normals);
    const touched: Disc[] = [];
    const normals: Point[] = [];
    for (const d of near) {
      const dx = p[0] - d.x;
      const dy = p[1] - d.y;
      const distance = Math.hypot(dx, dy);
      if (distance > EPS && distance <= d.r + FOOT_RADIUS + EPS) {
        touched.push(d);
        normals.push([dx / distance, dy / distance]);
      }
    }
    const on = flatsAt(p, flats);
    const next = project(motion, [...walls, ...on.map((e): Point => [e.nx, e.ny]), ...normals]);

    // rule 2: one round foot stands in the way
    if (touched.length === 1) {
      const d = touched[0]!;
      const n = normals[0]!;
      const offset = offsetOf(p, d);
      const lone = !shape.paired(d);
      const pressing = dot(motion, n) < -EPS * length; // the held way presses on it
      const walking = (ways.sides.get(d) ?? 0) * offset < 0; // she is on her kept way round it, not yet past its middle
      const turnedOnto = !pressing && lone && walls.length > 0 && dot(project(motion, walls), n) < -EPS * length; // a wall turns her onto it
      if (pressing || walking || turnedOnto) {
        const zone = pressing && (Math.abs(offset) <= EPS || Math.abs(offset) < Math.max(0, d.r - GLANCE_INSET) - EPS); // nearly head-on
        let kept = ways.sides.get(d) ?? 0;
        if (lone && !kept && !ways.shut.has(d)) { // the first time under this hold: which way round is open
          const side = offset < -EPS ? -1 : 1;
          const held: Point = [motion[0] / length, motion[1] / length];
          const stones = nearby([d.x, d.y], d.r + FOOT_RADIUS + 16, faces); // the faces a body on this foot's round can reach
          // met nearly head-on the two ways round are about as long: the side where her straight step has room comes first
          const first = zone && !roomAcross(p, d, side, offset, held, open, shape) && roomAcross(p, d, -side, offset, held, open, shape) ? -side : side;
          kept = wayRound(p, d, n, first, held, open, shape, stones) ? first : wayRound(p, d, n, -first, held, open, shape, stones) ? -first : 0;
          if (kept) ways.sides.set(d, kept);
          else ways.shut.add(d);
        }
        let tries: number[] = [];
        if (ways.shut.has(d)) tries = []; // shut both ways: the slide goes as far as it goes and she stands
        else if (kept) tries = zone || kept * offset < 0 ? [kept] : []; // the kept side, until she is past the middle and out of the head-on zone
        else if (zone && walls.length === 0 && on.every((e) => e.a === d || e.b === d)) {
          // a paired foot met head-on in the open: a step aside, her own side first, and never along the pair's own tangent (that side is the pair)
          const leaves = (sign: number) => on.every((e) => {
            const [fx, fy] = Math.hypot(e.ax - p[0], e.ay - p[1]) > Math.hypot(e.bx - p[0], e.by - p[1]) ? [e.ax, e.ay] : [e.bx, e.by];
            return sign * ((fx - p[0]) * perp[0] + (fy - p[1]) * perp[1]) < 0;
          });
          tries = (offset < -EPS ? [-1, 1] : [1, -1]).filter(leaves);
        }
        if (tries.length > 0) {
          const fits = (step: Point, free: boolean) => Math.hypot(...step) > EPS && free && !sweepFlats(p, step, flats);
          for (const sign of tries) {
            // on her side of the middle, still nearly head-on: straight across the held way
            let aside: Point | undefined = zone && sign * offset >= 0 ? [sign * ACROSS * perp[0] * left, sign * ACROSS * perp[1] * left] : undefined;
            if (aside && !fits(aside, segmentFree(p, at(p, aside, 1), open, near))) aside = undefined;
            if (!aside) { // along the foot's own round, landing on it, so the held motion finds her touching it next frame; also where the straight step has no room
              const round = along(p, d, n, sign, left);
              if (!fits(round, clearRound(p, round, d))) continue;
              aside = round;
            }
            ways.sides.set(d, sign);
            ways.stepped = true;
            visit(at(p, aside, 1));
            return true;
          }
          return true; // no side is free: she stands
        }
      }
    }
    if (dot(next, motion) <= 1e-9 * length * length) break; // nothing forward is left: she stands
    v = next;

    // rule 4: a face met almost square. A lone foot's round turns away by itself, so there only a creep is mended.
    const share = Math.hypot(...next) / length;
    const lone = touched.length === 1 && on.length === 0 && walls.length === 0 && !shape.paired(touched[0]!);
    const least = CREEP + (stood ? CREEP_MARGIN : 0);
    if (share >= (lone ? least : ACROSS)) ways.face = undefined;
    else {
      const held: Point = [motion[0] / length, motion[1] / length];
      if (ways.face && (Math.hypot(p[0] - ways.face.at[0], p[1] - ways.face.at[1]) > NEAR || dot(ways.face.held, held) < SAME_STEER)) ways.face = undefined;
      let ahead = 1;
      if (ways.face) ahead = dot(ways.face.way, next) >= 0 ? 1 : 0;
      else if (!ways.looking) ahead = faceAhead(p, held, open, shape, faces, ways);
      if (share < least && ahead < least) {
        ways.stands = true;
        break;
      }
      if (ahead === 1) ways.face = { way: next, at: ways.face?.at ?? p, held: ways.face?.held ?? held };
      const pace = Math.max(share, Math.min(ACROSS, ahead)); // a face that is no creep on the whole carries her over its square spots at its own pace
      v = [(next[0] * pace) / share, (next[1] * pace) / share];
    }
  }
  return met;
}

/** How far (art px) the figure's drawn feet stand under the body's point: the world draws the sprite's foot half a tile under it (world.ts drawBody, T / 2 world px). */
export const FOOT_DRAWN = ART_PX / 2;

/**
 * How far (art px) the lowest row of the standing figure's drawn feet lies under the body's point: the sheets draw the soles about 12 art px under the ground point they name
 * (the human's three views; `game/test/camp-feet.test.ts` holds every race seen from behind).
 */
export const SOLE_DRAWN = FOOT_DRAWN + 12;
/** How high (art px) a bare foot is drawn, seen from behind: a figure whose sole stands this far under a thing's lowest row has no foot on the thing. */
export const FOOT_TALL = 9;

/**
 * A painted land's trunk discs in the world's art px, from its `feet` ([x, y, r] in scene px, at the painted trunk's foot) and the land's tile origin. Each disc is kept where the body's point stands
 * when the drawn feet stand on the trunk's foot, FOOT_DRAWN over it: a disc at the drawn foot itself stopped a walk north half a tile short of the bark and let a walk south tread over the trunk's foot
 * (private #44 H1w, the trunk bars' frames).
 */
export function trunkDiscsOf(feet: readonly (readonly [number, number, number])[], x0: number, y0: number): Disc[] {
  return feet.map(([x, y, r]) => ({ x: x0 * ART_PX + x, y: y0 * ART_PX + y - FOOT_DRAWN, r }));
}

/** The eight directions a held key or a stick's snap can walk, as unit steps. */
const ROUTE_STEPS: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * Search centres on an art-pixel grid from `start` to the first centre in `goal`.
 * Each route edge uses the walker's swept geometry. Return the corners of the route as held directions.
 */
function latticeRoute(
  start: Point,
  goal: { tile: Tile },
  open: Open,
  discs: readonly Disc[],
  grid = 8,
  limit = 200_000,
): { x: number; y: number; dir: Point }[] | undefined {
  const free = (x: number, y: number) => boxFree(x, y, open, discs);
  const mid: [number, number] = [goal.tile[0] * ART_PX + ART_PX / 2, goal.tile[1] * ART_PX + ART_PX / 2];
  const inGoal = (x: number, y: number): boolean => Math.floor(x / ART_PX) === goal.tile[0] && Math.floor(y / ART_PX) === goal.tile[1];
  const key = (i: number, j: number): string => `${i},${j}`;
  const at = (i: number, j: number): [number, number] => [start[0] + i * grid, start[1] + j * grid];
  const h = (i: number, j: number): number => {
    const [x, y] = at(i, j);
    return Math.hypot(x - mid[0], y - mid[1]);
  };
  const g = new Map<string, number>([[key(0, 0), 0]]);
  const from = new Map<string, [number, number] | null>([[key(0, 0), null]]);
  const closed = new Set<string>();
  const heap: { f: number; i: number; j: number }[] = [{ f: h(0, 0), i: 0, j: 0 }];
  const push = (n: { f: number; i: number; j: number }): void => {
    heap.push(n);
    for (let c = heap.length - 1; c > 0; ) {
      const p = (c - 1) >> 1;
      if (heap[p]!.f <= heap[c]!.f) break;
      [heap[p], heap[c]] = [heap[c]!, heap[p]!];
      c = p;
    }
  };
  const pop = (): { f: number; i: number; j: number } => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let c = 0; ; ) {
        let m = c;
        for (const k of [2 * c + 1, 2 * c + 2]) if (k < heap.length && heap[k]!.f < heap[m]!.f) m = k;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c]!, heap[m]!];
        c = m;
      }
    }
    return top;
  };
  let steps = 0;
  while (heap.length > 0 && steps++ < limit) {
    const { i, j } = pop();
    const k = key(i, j);
    if (closed.has(k)) continue;
    closed.add(k);
    const [x, y] = at(i, j);
    if (inGoal(x, y) && (i !== 0 || j !== 0 || free(x, y))) {
      const cells: [number, number][] = [];
      for (let c: [number, number] | null | undefined = [i, j]; c; c = from.get(key(c[0], c[1]))) cells.unshift(c);
      const out: { x: number; y: number; dir: readonly [number, number] }[] = [];
      for (let n = 1; n < cells.length; n++) {
        const dir: [number, number] = [Math.sign(cells[n]![0] - cells[n - 1]![0]), Math.sign(cells[n]![1] - cells[n - 1]![1])];
        const [px, py] = at(cells[n]![0], cells[n]![1]);
        const prev = out[out.length - 1];
        if (prev && prev.dir[0] === dir[0] && prev.dir[1] === dir[1]) {
          prev.x = px;
          prev.y = py;
        } else out.push({ x: px, y: py, dir });
      }
      return out;
    }
    for (const [dx, dy] of ROUTE_STEPS) {
      const ni = i + dx;
      const nj = j + dy;
      const nk = key(ni, nj);
      if (closed.has(nk)) continue;
      const [nx, ny] = at(ni, nj);
      if (!free(nx, ny) || !segmentFree([x, y], [nx, ny], open, discs)) continue;
      if (dx !== 0 && dy !== 0 && (!free(...at(i + dx, j)) || !free(...at(i, j + dy)))) continue;
      const cost = (g.get(k) ?? 0) + (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1) * grid;
      if (cost >= (g.get(nk) ?? Infinity)) continue;
      g.set(nk, cost);
      from.set(nk, [i, j]);
      push({ f: cost + h(ni, nj), i: ni, j: nj });
    }
  }
  return undefined;
}

/** How far (art px) a held direction is tried from a start that touches a foot; a leg shorter than the e2e's close-enough (2.5) would end at once. */
const ESCAPE = 8;
/** The least ground (art px) a slid escape must gain along its held direction to count. */
const ESCAPE_GAIN = 3;

/**
 * The route from `start` to `goal` (`latticeRoute`), and when the grid finds none, from the places the walker itself slides to out of a contact. A body that stands against
 * two feet closer than her foot rests at the notch's apex, where the moves that gain ground lie in a wedge that holds none of the eight grid directions (the wolf ring, stealth e2e):
 * the walker slides out along the foot, so the search is begun again from where each held direction takes it (`walkRoundPiece`, a plain slide round the feet), the escape being the first leg.
 */
export function boxRoute(
  start: Point,
  goal: { tile: Tile },
  open: Open,
  discs: readonly Disc[],
  grid = 8,
  limit = 200_000,
): { x: number; y: number; dir: Point }[] | undefined {
  const direct = latticeRoute(start, goal, open, discs, grid, limit);
  if (direct || contactNormals(start, discs).length === 0) return direct;
  const mid: Point = [goal.tile[0] * ART_PX + ART_PX / 2, goal.tile[1] * ART_PX + ART_PX / 2];
  const escapes: { x: number; y: number; dir: Point; left: number }[] = [];
  for (const dir of ROUTE_STEPS) {
    const length = Math.hypot(dir[0], dir[1]);
    let end: Point = start;
    walkRoundPiece(start, [(dir[0] / length) * ESCAPE, (dir[1] / length) * ESCAPE], open, discs, (p) => (end = p));
    if (((end[0] - start[0]) * dir[0] + (end[1] - start[1]) * dir[1]) / length < ESCAPE_GAIN) continue;
    escapes.push({ x: end[0], y: end[1], dir, left: Math.hypot(end[0] - mid[0], end[1] - mid[1]) });
  }
  for (const escape of escapes.sort((a, b) => a.left - b.left)) {
    const rest = latticeRoute([escape.x, escape.y], goal, open, discs, grid, limit);
    if (!rest) continue;
    const leg = { x: escape.x, y: escape.y, dir: escape.dir };
    // the held direction goes on: one leg, not two
    return rest[0] && rest[0].dir[0] === leg.dir[0] && rest[0].dir[1] === leg.dir[1] ? rest : [leg, ...rest];
  }
  return undefined;
}

/**
 * Walk in art pixels with a round foot against discs and a box against refused tile lines.
 * The tile under the centre is the player's. Report only the tiles entered along committed motion.
 */
export class Walker {
  /** the feet's centre, in art pixels */
  x: number;
  y: number;
  /** art pixels walked since the body was placed: the stride moves one leg per tile */
  walked = 0;
  /** whether the body moved in the last frame; standing still is a frame with no motion */
  moving = false;
  /** Recent moves under the held input, and whether a repeated reversal stopped it. */
  /** The tile left at the last report, so a sidestep around a face can avoid bouncing back across that edge. */
  private previousTile: Tile | undefined;
  /** The way she last stepped along a stone face, kept while she is against it. */
  private faceSide: { way: Point; steer: Point } | undefined;
  private held: { steer: readonly [number, number]; move: readonly [number, number]; turns: boolean[]; spots: Point[]; stalled: boolean } | undefined;
  /** The joined outline of the round feet, and the ways round them she keeps while the same way is held. */
  private readonly outline = new Outline();
  private ways: KeptWays | undefined;
  /** The last list of discs, split: a list handed over again is not looked through again. */
  private split: { of: readonly Disc[]; faces: readonly Disc[]; rounds: readonly Disc[] } = { of: NO_DISCS, faces: NO_DISCS, rounds: NO_DISCS };

  private sort(discs: readonly Disc[]): { faces: readonly Disc[]; rounds: readonly Disc[] } {
    if (discs.length === 0) return { faces: NO_DISCS, rounds: NO_DISCS };
    if (discs !== this.split.of) {
      const faces = discs.filter(isFace);
      this.split = { of: discs, faces, rounds: faces.length === 0 ? discs : discs.filter((d) => !isFace(d)) };
    }
    return this.split;
  }

  /** Take in a land's feet before she walks on it: the outline of its round feet is made here, not in the first walking frame. */
  learn(discs: readonly Disc[]): void {
    this.outline.learn(this.sort(discs).rounds);
  }

  /** `cell`: the side of a tile of the walk map, in art pixels. A house's own map is finer (room-house.ts); it blocks whole cells only and gives `frame` no discs. */
  constructor(private readonly cell = ART_PX) {
    this.x = cell / 2;
    this.y = cell / 2;
  }

  /** Stand in the middle of a tile. */
  place(tile: readonly [number, number]): void {
    this.x = tile[0] * this.cell + this.cell / 2;
    this.y = tile[1] * this.cell + this.cell / 2;
    this.moving = false;
    this.previousTile = undefined;
    this.faceSide = undefined;
    this.held = undefined;
    this.ways = undefined;
  }

  /** The tile under the feet's centre. */
  tile(): [number, number] {
    return [Math.floor(this.x / this.cell), Math.floor(this.y / this.cell)];
  }

  /** The session moved the player elsewhere (a load, a fall, the server's tile taken back): the body stands there. True when it moved. */
  follow(pos: readonly [number, number]): boolean {
    const [tx, ty] = this.tile();
    if (tx === pos[0] && ty === pos[1]) return false;
    this.place(pos);
    return true;
  }

  /**
   * One frame of walking. `input` is the held direction (a length of 1 is full speed, more is cut to 1), `ms` the
   * frame, `stepMs` the time a tile takes at full speed, `open` the tiles the body may cross into. Returns the tiles
   * the feet's centre entered, in order.
   */
  frame(input: readonly [number, number], ms: number, stepMs: number, open: Open, discs: readonly Disc[] = []): [number, number][] {
    const entered: [number, number][] = [];
    const length = Math.hypot(input[0], input[1]);
    const x0 = this.x;
    const y0 = this.y;
    if (discs.length > 0 && this.cell !== ART_PX) throw new Error('discs are read on whole tiles: a finer walk map gives none');
    const left = this.previousTile;
    const { faces, rounds } = this.sort(discs);
    let walked = 0;
    let unimpeded = false;
    if (this.ways) this.ways.stepped = false;
    if (length > 0 && ms > 0) {
      // A slow frame walks at most a cell of the walk map, even on a tab returning from sleep.
      const reach = Math.min(this.cell, (Math.min(1, length) * ART_PX * ms) / stepMs);
      const dx = (input[0] / length) * reach;
      const dy = (input[1] / length) * reach;
      const pieces = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / PIECE));
      const straight: Point = [dx / pieces, dy / pieces];
      let at = this.tile();
      const visit = ([x, y]: Point) => {
        const to: Point = [Math.floor(x / this.cell), Math.floor(y / this.cell)];
        const cross = (axis: 0 | 1, from: number): number => {
          if (at[axis] === to[axis]) return Infinity;
          const edge = at[axis] + Number(to[axis] > at[axis]);
          return (edge * this.cell - from) / ((axis === 0 ? x : y) - from);
        };
        while (to[0] !== at[0] || to[1] !== at[1]) {
          const tx = cross(0, this.x);
          const ty = cross(1, this.y);
          const side: [number, number] = [at[0] + Math.sign(to[0] - at[0]), at[1]];
          // A corner has no unique side tile. Prefer X if that two-edge path is open.
          const across = Math.abs(tx - ty) <= EPS
            ? open(side[0], side[1], at) && open(side[0], at[1] + Math.sign(to[1] - at[1]), side)
            : tx < ty;
          this.previousTile = at;
          at = across ? side : [at[0], at[1] + Math.sign(to[1] - at[1])];
          entered.push(at);
        }
        walked += Math.hypot(x - this.x, y - this.y);
        this.x = x;
        this.y = y;
      };
      // the held way names the steer, never the lean (leanAside): a lean turns one piece and keeps the way
      const [hx, hy] = straight;
      // a kept way lasts while the same way is held, from one frame to the next
      let ways: KeptWays | undefined;
      if (rounds.length > 0) {
        const changed = this.outline.learn(rounds);
        const last = this.ways;
        const same = !!last && dot(last.steer, straight) > SAME_STEER * Math.hypot(hx, hy) * Math.hypot(...last.steer) && dot(last.from, straight) > 0;
        ways = this.ways = same ? last : { steer: straight, from: straight, sides: new Map(), shut: new Set(), stepped: false, face: undefined, stands: false, looking: false };
        ways.steer = straight;
        if (changed) { // a foot came or went: a way found shut may be open now
          ways.shut.clear();
          ways.face = undefined;
        }
      }
      for (let i = 0; i < pieces; i++) {
        const before: Point = [this.x, this.y];
        const motion = leanAside(before, straight, open, discs);
        const [mx, my] = motion;
        let met = false;
        if (ways) met = slidePiece(before, motion, open, this.outline, faces, visit, ways);
        else {
          // Keep the tile-only axis slide, including the 3D door's whole-tile blockers.
          this.slide(0, mx, open, visit);
          this.slide(1, my, open, visit);
        }
        if (faces.length > 0) {
          const same = !!this.faceSide && dot(this.faceSide.steer, straight) > SAME_STEER * Math.hypot(...straight) * Math.hypot(...this.faceSide.steer);
          const shove = shoveFaces([this.x, this.y], before, motion, open, nearby(before, Math.hypot(mx, my) + 2 * FOOT_RADIUS, discs), this.previousTile, same ? this.faceSide?.way : undefined, ways ? this.outline.at(before[0], before[1]).flats : NO_FLATS);
          this.faceSide = shove.hit ? (shove.side ? { way: shove.side, steer: straight } : same ? this.faceSide : undefined) : undefined;
          for (const point of [...shove.via, shove.to]) visit(point);
          if (ways && shove.hit) ways.stepped = false; // the face moved her: not her own kept way, the guard counts this frame
          // a push off a face is not a tile corner to ease round
          if (shove.replaced || shove.hit) continue;
        }
        if (met) continue;
        // A straight walk meeting a tile corner can ease toward its lane: among round feet, no faster across than any other step (ACROSS).
        const flats = ways ? this.outline.at(before[0], before[1]).flats : NO_FLATS;
        const ease = ways ? ACROSS : 1;
        if (my === 0 && Math.abs(before[0] + mx - this.x) > EPS) this.toLane(1, ease * Math.abs(before[0] + mx - this.x), Math.sign(mx), open, discs, flats, visit);
        if (mx === 0 && Math.abs(before[1] + my - this.y) > EPS) this.toLane(0, ease * Math.abs(before[1] + my - this.y), Math.sign(my), open, discs, flats, visit);
      }
      unimpeded = walked > EPS && Math.hypot(this.x - x0 - dx, this.y - y0 - dy) <= EPS;
    } else this.ways = undefined; // the key released
    if (this.trembles(input, length, [x0, y0], rounds.length > 0, unimpeded)) {
      this.x = x0;
      this.y = y0;
      this.previousTile = left;
      entered.length = 0;
      walked = 0;
    }
    if (discs.length === 0) walked = Math.hypot(this.x - x0, this.y - y0);
    this.walked += walked;
    this.moving = walked > 0;
    return entered;
  }

  /**
   * Whether this frame is another reversal under held input, `from` being where the body stood before it. A step aside
   * and back can be a way round. Once she has turned back twice, a frame that turns back without gaining ground, or lands where she has just
   * stood, holds her at the last legal point. A clear path, a new direction or releasing the input starts afresh.
   * A frame that stepped along a kept way round a foot is recorded and never counted: a kept side cannot flip under one held way, so such frames
   * make no loop by themselves, and a slide that comes back against them is still counted.
   */
  private trembles(input: Point, length: number, from: Point, round: boolean, unimpeded: boolean): boolean {
    if (length === 0) {
      this.held = undefined;
      return false;
    }
    const [ux, uy] = [input[0] / length, input[1] / length];
    let held = this.held;
    const last = held?.spots[held.spots.length - 1];
    if (!held || !last || last[0] !== from[0] || last[1] !== from[1] || held.steer[0] * ux + held.steer[1] * uy <= SAME_STEER)
      held = this.held = { steer: [ux, uy], move: [0, 0], turns: [], spots: [from], stalled: false };
    if (held.stalled) {
      if (round && !unimpeded) return true;
      this.held = undefined;
      return false;
    }
    const dx = this.x - from[0];
    const dy = this.y - from[1];
    const stepped = this.ways?.stepped ?? false;
    const turned = !stepped && dx * held.move[0] + dy * held.move[1] < -1e-6;
    if (!stepped && held.turns.filter(Boolean).length >= TURNS) {
      const firstTurn = held.spots[held.turns.indexOf(true)]!;
      const progress = (this.x - firstTurn[0]) * ux + (this.y - firstTurn[1]) * uy;
      const again = Math.hypot(dx, dy) > SAME_SPOT && held.spots.some(([x, y]) => Math.hypot(this.x - x, this.y - y) <= SAME_SPOT);
      const stalled = round ? progress < PIECE : dx * ux + dy * uy < 1e-6;
      if ((turned && stalled) || again) {
        held.stalled = round;
        return true;
      }
    }
    if (dx !== 0 || dy !== 0) {
      if (!round || Math.hypot(dx, dy) > STEADY_MOVE || Math.hypot(...held.move) <= STEADY_MOVE) held.move = [dx, dy];
      held.turns.push(turned);
      held.spots.push([this.x, this.y]);
      if (held.turns.length > KEPT) held.turns.shift();
      if (held.spots.length > KEPT + Number(round)) held.spots.shift();
    }
    return false;
  }

  /** Move along one axis as far as the tile box may go. */
  private slide(axis: 0 | 1, d: number, open: Open, visit: (p: Point) => void): void {
    if (Math.abs(d) <= EPS) return;
    const step: Point = axis === 0 ? [d, 0] : [0, d];
    const { time } = sweepTiles([this.x, this.y], step, open, this.cell);
    if (time > 0) visit([this.x + step[0] * time, this.y + step[1] * time]);
  }

  /**
   * Ease the body across `axis` toward the middle of the line of tiles its feet stand in, by up to `budget` art
   * pixels, when the tile ahead in that line (the way `ahead` points along the other axis) is open.
   */
  private toLane(axis: 0 | 1, budget: number, ahead: number, open: Open, discs: readonly Disc[], flats: readonly Flat[], visit: (p: Point) => void): void {
    const [tx, ty] = this.tile();
    const next = axis === 1 ? open(tx + ahead, ty, [tx, ty]) : open(tx, ty + ahead, [tx, ty]);
    if (!next) return;
    const pos = axis === 0 ? this.x : this.y;
    const middle = (axis === 0 ? tx : ty) * this.cell + this.cell / 2;
    const step = Math.sign(middle - pos) * Math.min(budget, Math.abs(middle - pos));
    if (!discs.length) this.slide(axis, step, open, visit);
    else {
      const to: Point = axis === 0 ? [this.x + step, this.y] : [this.x, this.y + step];
      if (step !== 0 && segmentFree([this.x, this.y], to, open, discs) && !sweepFlats([this.x, this.y], [to[0] - this.x, to[1] - this.y], flats)) visit(to);
    }
  }
}

/**
 * Standing players report when moving eyes first see them, while a hunt runs, or while their feet
 * are in a flame. The kernel settles the harm on the same reports the walk uses.
 */
export class StandingReports {
  /** whether each walking predator saw the standing tile last frame, for a single report on the false-to-true edge */
  private readonly saw = new Map<string, boolean>();
  private sightTick = -1;
  /** the tick of the last report while a hunt runs */
  private chaseTick = 0;
  private fireTick = 0;

  /** A new session is bound: no predator has seen it yet. */
  reset(): void {
    this.saw.clear();
    this.sightTick = -1;
    this.fireTick = 0;
  }

  /**
   * One frame, after the walk. `hazards` are the predators to watch with (those without a round are
   * skipped), `still` is true when no step and no fall is under way, `blocked` when a menu holds the world.
   */
  frame(b: Bundle, s: GameSession, hazards: Iterable<{ rule?: Hazard }>, still: boolean, blocked: boolean): void {
    for (const { rule } of hazards) {
      if (!rule?.round) continue;
      const watched = windowOpen(b, rule, s.tick) && sees(b, rule, s.tick, s.pos);
      const before = this.saw.get(rule.id) ?? false;
      const held = blocked || !still || s.state.player.chase !== null;
      if (watched && !before && !held && this.sightTick !== s.tick) {
        this.sightTick = s.tick;
        s.report(s.pos, true);
        // If that report began a chase, its standing-bite cadence starts on
        // the next tick change rather than reporting this same tick twice.
        this.chaseTick = s.tick;
      }
      // A blocked UI does not consume the edge: closing it while still seen
      // must let the predator notice the standing player.
      this.saw.set(rule.id, held && s.state.player.chase === null ? false : watched);
    }
    // a hunt bites by the clock: while one runs, a player standing still reports again twice a second, and at once when the next bite falls
    // due, so the kernel's `hurt` (the flash, the flinch, the meter) comes with the drawn jaws and not up to half a second after them
    const chase = s.state.player.chase;
    const due = chase ? nextBiteAt(b, chase) : Infinity;
    if (chase && still && (s.tick - this.chaseTick >= 500 || (s.tick >= due && this.chaseTick < due))) {
      this.chaseTick = s.tick;
      s.report(s.pos, true);
    }
    // A standing player keeps reporting to the kernel while there is flame time to settle.
    if (still && !blocked && !s.paused && !s.waiting && s.tick - Math.max(s.state.tick, this.fireTick) >= 1000) {
      this.fireTick = s.tick;
      if (flameAt(b, s.state, s.pos, s.tick, s.state.tick) !== undefined) s.report(s.pos, true, 'walk', true);
    }
  }
}

/**
 * The eight facings a drawn body can show (the rig of 23.10): the four axes and the four diagonals between
 * them. The faced tile stays four-way (`facingFor`, `facedTile`); this is only what the body is drawn as.
 */
export type Facing8 = Dir | 'down_left' | 'down_right' | 'up_left' | 'up_right';

/** The eight facings by angle, clockwise from the right in steps of 45 degrees (y grows down the screen). */
export const EIGHT: readonly Facing8[] = ['right', 'down_right', 'down', 'down_left', 'left', 'up_left', 'up', 'up_right'];

/**
 * How far past a sector's edge the motion leads before the drawn facing turns, in degrees: the four-way pick's
 * own lead (`TURN_LEAD`, 51.3 degrees off the axis against an edge at 45), so both picks hold alike.
 */
export const SECTOR_LEAD_DEG = (Math.atan(TURN_LEAD) * 180) / Math.PI - 45;

/**
 * The drawn facing for a held direction: the nearest of the eight to the motion's angle (sectors of 45
 * degrees), kept while the motion stays inside its sector widened by `SECTOR_LEAD_DEG`, so a walk along a
 * sector's edge does not flicker. No motion keeps the facing it had.
 */
export function facing8For(input: readonly [number, number], current: Facing8): Facing8 {
  const [x, y] = input;
  if (x === 0 && y === 0) return current;
  const deg = (((Math.atan2(y, x) * 180) / Math.PI) % 360 + 360) % 360;
  const held = EIGHT.indexOf(current) * 45;
  const off = Math.abs(((deg - held + 540) % 360) - 180);
  if (off <= 22.5 + SECTOR_LEAD_DEG) return current;
  return EIGHT[Math.round(deg / 45) % 8]!;
}

/** The time a drawn facing takes for one 45-degree step while the body moves (the owner's rule of 08.12: no snap turns; the brief's 50-70 ms). A full reversal is four steps, 240 ms. */
export const TURN_STEP_MS = 60;
/** From rest the turn runs twice as fast (the manager's ruling of 13.12): a half turn is 120 ms, so a tap to face a way is never lost. */
export const TURN_STEP_REST_MS = 30;

/** The unit step of a drawn facing on the ground (y grows down the screen): a diagonal is a unit vector too, so a body walks no faster on it. */
export function lookVector(look: Facing8): [number, number] {
  const a = (EIGHT.indexOf(look) * Math.PI) / 4;
  return [Math.round(Math.cos(a) * 1e9) / 1e9, Math.round(Math.sin(a) * 1e9) / 1e9];
}

/** The angle between two drawn facings, in degrees, 0 to 180. */
export function lookGap(a: Facing8, b: Facing8): number {
  const d = Math.abs(EIGHT.indexOf(a) - EIGHT.indexOf(b)) % 8;
  return Math.min(d, 8 - d) * 45;
}

export type TurnSetting = 'today' | 'sharp' | 'eased';

const TURN_BRAKE_MS = 80;
const TURN_RISE_MS = 88;
const TURN_RISE_LEAD_MS = 40;
const TURN_MIN_SHARE = 0.05;

function smoothShare(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return t * t * (3 - 2 * t);
}

/** Ground speed for a wide turn. `sinceArrival` is negative while the facing still has time to go. */
export function turnSpeedShare(setting: TurnSetting, gap: number, sincePress: number, sinceArrival: number, entryShare = 1): number {
  if (setting === 'today') return 1;
  if (setting === 'sharp') return gap === 0 ? 1 : 0.2 * (45 / gap);
  const brake = smoothShare(sincePress / TURN_BRAKE_MS);
  const low = TURN_MIN_SHARE + (entryShare - TURN_MIN_SHARE) * (1 - brake);
  const rise = smoothShare((sinceArrival + TURN_RISE_LEAD_MS) / TURN_RISE_MS);
  return low + (1 - low) * rise;
}

/** One 45-degree step from `look` toward `target` the short way round; a half turn goes clockwise on the screen. */
export function turnToward(look: Facing8, target: Facing8): Facing8 {
  const from = EIGHT.indexOf(look);
  const to = EIGHT.indexOf(target);
  if (from === to) return look;
  const cw = (to - from + 8) % 8;
  return EIGHT[(from + (cw <= 4 ? 1 : 7)) % 8]!;
}

/**
 * The drawn facing's turn, paced: while it is not the way the hands push, one step of 45 degrees comes each `TURN_STEP_MS` (`TURN_STEP_REST_MS` from rest),
 * never two in one frame, so the drawn facing never jumps more than 45 degrees between frames and a full reversal takes four steps. A press commits the
 * turn: the hands letting go does not drop it, she finishes turning to the way pressed (a tap is never lost). A facing changed from outside (an action
 * that faces a tile) drops it. Pure: the scene hands it the frame's time.
 */
export class TurnPace {
  /** ms the facing has waited to take its next step */
  private waited = 0;
  /** the way a press asked for, until the facing has turned to it */
  private target: Facing8 | undefined;
  /** the facing this returned last: a different one coming in was set from outside */
  private last: Facing8 | undefined;
  /** Keep a moving wide turn active until the ground speed has recovered. */
  private wide = false;
  /** A shorter retarget rises from the current share. */
  private rising = false;
  private sincePress = 0;
  private sinceArrival = 0;
  private entryShare = 1;
  private share = 1;
  /** Share used for distance this frame, accounting for when a long frame reaches the last turn step. */
  frameShare = 1;

  constructor(private readonly setting: TurnSetting = 'eased') {}

  /** One frame of `ms`: the facing after it. `want` is the way the hands push (undefined when they push nothing), `rest` whether the body stands still. */
  step(look: Facing8, want: Facing8 | undefined, ms: number, rest = false): Facing8 {
    if (this.last !== undefined && look !== this.last) this.reset();
    if (rest) {
      this.wide = false;
      this.rising = false;
      this.share = 1;
    }
    const startShare = this.share;
    if (want !== undefined) {
      const retargeted = want !== this.target && (want !== look || this.target !== undefined);
      if (retargeted || (!this.wide && !this.rising && this.share < 1)) {
        this.wide = !rest && lookGap(look, want) > 90;
        if (this.wide || !this.rising) {
          this.sincePress = 0;
          this.entryShare = this.share;
        }
        this.rising = !this.wide && this.share < 1;
      }
      this.target = want;
    }
    let next = look;
    if (this.target !== undefined && this.target !== look) {
      this.waited += ms;
      const step = rest ? TURN_STEP_REST_MS : TURN_STEP_MS;
      if (this.waited >= step) {
        this.waited -= step;
        next = turnToward(look, this.target);
        // A long frame cannot bank a facing step. On arrival its surplus time can go into the speed recovery.
        if (next !== this.target && this.waited >= step) this.waited = 0;
      }
    }
    let travelShare: number | undefined;
    if (want !== undefined) {
      if (this.wide) {
        const gap = lookGap(next, want);
        this.sincePress += ms;
        this.sinceArrival = look === want ? this.sinceArrival + ms : this.waited - (gap / 45) * TURN_STEP_MS;
        this.share = turnSpeedShare(this.setting, gap, this.sincePress, this.sinceArrival, this.entryShare);
        if (gap === 0 && look !== want && ms > TURN_STEP_MS && this.setting !== 'today') {
          const after = this.waited;
          const atArrival = turnSpeedShare(this.setting, 0, this.sincePress - after, 0, this.entryShare);
          // The time before the last step still moves at the incoming share. Sample the rise over the time left.
          travelShare = (startShare * (ms - after) + ((atArrival + this.share) / 2) * after) / ms;
        }
        if (gap === 0 && this.share === 1) this.wide = false;
      } else if (this.rising) {
        this.sincePress += ms;
        this.share = this.entryShare + (1 - this.entryShare) * smoothShare(this.sincePress / TURN_RISE_MS);
        if (ms > TURN_STEP_MS) travelShare = (startShare + this.share) / 2;
        if (this.share === 1) this.rising = false;
      } else this.share = 1;
    }
    this.frameShare = travelShare ?? this.share;
    if (this.target === undefined || next === this.target) {
      if (want === undefined) this.wide = false;
      this.target = undefined;
      this.waited = 0;
    }
    return (this.last = next);
  }

  /** Share of the ramp's speed to walk at. Release holds the last share while the ramp eases to rest. */
  get groundShare(): number {
    return this.share;
  }

  /** The way a press asked for that the facing has not reached yet. */
  get pending(): Facing8 | undefined {
    return this.target;
  }

  reset(): void {
    this.waited = 0;
    this.target = undefined;
    this.last = undefined;
    this.wide = false;
    this.rising = false;
    this.sincePress = 0;
    this.sinceArrival = 0;
    this.entryShare = 1;
    this.share = 1;
    this.frameShare = 1;
  }
}

/**
 * The way the body walks a frame in the standard walk. While the drawn facing is still turning to the way pressed (`pending`, or `paced` short of `want`) she walks the way she is drawn;
 * once it has arrived, and in the glide of a stop, she walks `dir`, the stick's own direction at any angle (DECISIONS 2026-10-18, 2026-10-21), so a thumb at 30 degrees walks at 30.
 */
export function driveFor(paced: Facing8, want: Facing8 | undefined, pending: Facing8 | undefined, dir: readonly [number, number]): readonly [number, number] {
  return turningTo(paced, want, pending) ? lookVector(paced) : dir;
}

/** Whether the drawn facing is still turning to the way pressed (the frames in which the body walks the way it is drawn). */
export function turningTo(paced: Facing8, want: Facing8 | undefined, pending: Facing8 | undefined): boolean {
  return pending !== undefined || (want !== undefined && paced !== want);
}

/**
 * The four-way facing (the sheet's view) while the drawn facing is still turning toward `target`: on a diagonal, the axis the target shares, so a body turning from up to down
 * is drawn in the front view from the diagonal on and never the old side view while it steps the new way. A diagonal that shares no axis with the target keeps the usual hysteresis.
 */
export function turningFacing(paced: Facing8, target: Facing8 | undefined, current: Dir): Dir {
  if (target === undefined || !paced.includes('_')) return facingFor(lookVector(paced), current);
  const goal = target.split('_');
  const shared = (paced.split('_') as Dir[]).find((axis) => goal.includes(axis));
  return shared ?? facingFor(lookVector(paced), current);
}

/**
 * The time a frame walks the body: a frame in which the facing is still turning walks at most one turn step, so a slow frame (a busy machine, a tab coming back) does not carry
 * the body four steps of a turn's length along the arc: the arc a reversal draws is the same few pixels at any frame rate.
 */
export function walkMs(delta: number, turning: boolean): number {
  return turning ? Math.min(delta, TURN_STEP_MS) : delta;
}

/** Whether a drawn facing agrees with the four-way facing: the same axis, or a diagonal that leans on it. */
export function agrees(look: Facing8, facing: Dir): boolean {
  return look.startsWith(facing) || look.endsWith(facing);
}

/** What `isWalkSheet` reads of a kit sprite. */
export interface SheetKind {
  stride?: unknown;
  clip?: unknown;
  creature_clip?: unknown;
  /** An optional down-sheet stem for a page's diagonal standing poses. */
  diagonalStandStem?: string;
}

/**
 * Whether the kit sprite `key` is a walk sheet a body whose down sheet is `stem` may be drawn from: never a clip (a move drawn for a verb) or a
 * creature's sheet, and a stride sheet when the down sheet is one (a time-based one when it is not). A clip can carry a walk's name: the human's
 * knocked-down move seen from the left is `chars/human_down_left`, the very name of the down-left diagonal, and the walk drew it (public #1019).
 */
export function isWalkSheet(sprites: Readonly<Record<string, SheetKind>>, key: string, stem: string): boolean {
  const info = sprites[key];
  if (!info || info.clip !== undefined || info.creature_clip !== undefined) return false;
  return (info.stride !== undefined) === (sprites[stem]?.stride !== undefined);
}

/**
 * The diagonal sheet a body is drawn from, and whether it is mirrored, or undefined to draw the four-way
 * facing as before. The rig draws five facings (down, down_left, left, up_left, up) and mirrors the right
 * side; a sheet is named after the look's down sheet with the facing in place of `down`
 * (`chars/forager_down_left`). A diagonal that does not lean on the four-way facing, or whose sheet the look
 * does not have yet, is not drawn.
 */
export function diagonalSheet(stem: string, look: Facing8, facing: Dir, has: (key: string) => boolean, walkSprites?: Readonly<Record<string, SheetKind>>): { key: string; flip: boolean } | undefined {
  if (!look.includes('_') || !agrees(look, facing)) return undefined;
  const mirrored = look.endsWith('_right');
  const diagonalStem = walkSprites?.[stem]?.diagonalStandStem ?? stem;
  const key = diagonalStem.replace(/_down$/, `_${mirrored ? look.replace(/_right$/, '_left') : look}`);
  return key !== diagonalStem && has(key) ? { key, flip: mirrored } : undefined;
}

/**
 * The sheet a body is drawn from for a pose, a four-way facing and the drawn look, and whether it is mirrored; an empty key when a pose other than
 * the walk has no sheet. `base` is the look's down walk sheet (`chars/human_down`); a pose's stem puts the pose before `_down`. The walk takes walk
 * sheets only (`isWalkSheet`), the other poses any sprite of their name.
 */
export function poseSheet(sprites: Readonly<Record<string, SheetKind>>, base: string, pose: string, dir: Dir, look?: Facing8): { key: string; flip: boolean } {
  const stem = pose === 'walk' ? base : base.replace(/_down$/, `_${pose}_down`);
  const of = (d: string) => stem.replace(/_down$/, `_${d}`);
  const has = (k: string) => k in sprites;
  const none = { key: '', flip: false };
  if (pose !== 'walk' && !has(stem)) return none;
  // a walk is drawn from walk sheets only: a clip may carry a walk's name (the knocked-down move from the left is `human_down_left`, public #1019)
  const sheet = pose === 'walk' ? (k: string) => isWalkSheet(sprites, k, stem) : has;
  // the rig's diagonals (23.10) for the walk and the blink; work poses stay four-way
  const diagonal = look && (pose === 'walk' || pose === 'idle') ? diagonalSheet(stem, look, dir, sheet, pose === 'walk' ? sprites : undefined) : undefined;
  if (diagonal) return diagonal;
  if (dir === 'down') return { key: stem, flip: false };
  if (dir === 'right' && !sheet(of('right'))) {
    if (sheet(of('left'))) return { key: of('left'), flip: true };
    return pose !== 'walk' ? none : { key: stem, flip: false };
  }
  if (sheet(of(dir))) return { key: of(dir), flip: false };
  return pose !== 'walk' ? none : { key: stem, flip: false };
}

/**
 * The sheet a worn clothing set is drawn on (public #772): when every piece of a set is worn and the kit holds that set's
 * drawing for this race and view (`chars/human_down` -> `chars/human_reed-walker_down`), the set's sheet; otherwise the
 * stem as it is, the bare figure. Sets are read in id order, so two complete sets always give the same sheet.
 */
let setsQuery: string | undefined;
let setsOn = false;

/**
 * Whether `?sets=1` asks for the clothing sets drawn whole on the 35-degree figure (default: off). The set sheets are
 * the new figure and the race sheets are still the old art, so in the public game a worn set would swap the look.
 * On when the race art on the 35-degree figure lands.
 */
export function setSheetsOn(query: string): boolean {
  if (query !== setsQuery) {
    setsQuery = query;
    setsOn = new URLSearchParams(query).get('sets') === '1';
  }
  return setsOn;
}

export function wornSetSheet(bundle: Bundle, state: PublicState, stem: string, has: (key: string) => boolean, query: string): string {
  if (!setSheetsOn(query)) return stem;
  for (const id of Object.keys(setPieces(bundle)).sort()) {
    if (!setComplete(bundle, state, id)) continue;
    const key = stem.replace(/_down$/, `_${id.slice(id.indexOf('/') + 1)}_down`);
    if (key !== stem && has(key)) return key;
  }
  return stem;
}
