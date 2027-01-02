/**
 * Which drawing a standing node wears, and which node family a drawing belongs to. A node names one drawing (`sprite`) and, if it has them, more of the same thing
 * (`sprite_more`): its family, and `sprite` is the family's name in every table that knows a piece by its picture (its recolour, its size row, its seat, its 3D model).
 * The gathered pictures are a family of their own in the same way: `sprite_empty` is its name, and `sprite_empty_more` holds one for each further drawing, in the same order. They do not
 * join the standing family, since a stump has a stump's size and colours and not the oak's.
 *
 * The pick is a matter of the picture only: no rule of the kernel reads it. It is integer and holds no state. A place's drawing depends on the tiles where the node stands
 * and never on the order they are listed in, so it is the same in every session, on every client and in both doors.
 *
 * Place by place, north to south and west to east, each takes the drawing with the fewest copies already within `TWIN_TILES2` of it, a copy within `CLOSE_TILES2` counting as
 * `CLOSE_COST`; the tile's own hash says which drawing is asked first, so equals are not always settled for the same one. The plain hash alone left two to four times the twins
 * on the valley's oaks (DECISIONS 2026-12-22).
 */
import type { Bundle } from '@game/kernel';
import { firstRow } from './map-shift';
import { hash } from './richground';

/** The square of the distance two equal drawings are kept apart, in whole tiles: 11.5, the screen's diagonal at the game's zoom (tools/src/twins.ts `TWIN_DIAGONAL`), is 132.25. */
export const TWIN_TILES2 = 132;
/** Two copies this close (6 tiles) read as one tree stamped twice: worse than any number of far ones. */
const CLOSE_TILES2 = 36;
const CLOSE_COST = 100;

type NodeArt = Pick<Bundle['resources'][string], 'sprite' | 'sprite_more'>;
type EmptyArt = Pick<Bundle['resources'][string], 'sprite_more' | 'sprite_empty' | 'sprite_empty_more'>;
type Nodes = Pick<Bundle, 'resources' | 'instances'> & { map?: Bundle['map'] };

export interface Spot {
  x: number;
  y: number;
}

/** Every drawing of a standing node, its first one first. */
export const drawingsOf = (r: NodeArt): string[] => [r.sprite, ...(r.sprite_more ?? [])];

/** Every gathered picture of a node, each once, the first drawing's first; none for a node that has no `sprite_empty`. */
export const emptiesOf = (r: EmptyArt): string[] => (r.sprite_empty ? [...new Set([r.sprite_empty, ...(r.sprite_empty_more ?? [])])] : []);

/** The gathered picture of the drawing a node wears: its own from `sprite_empty_more`, else `sprite_empty`. */
export function emptyOf(r: EmptyArt, standing: string): string | undefined {
  if (!r.sprite_empty_more || !r.sprite_empty) return r.sprite_empty;
  return r.sprite_empty_more[r.sprite_more?.indexOf(standing) ?? -1] ?? r.sprite_empty;
}

/** A place and the drawings its node may wear there. */
export interface Place extends Spot {
  drawings: readonly string[];
}

/** For each place, the drawing that stands there, in the order the places came. A place with one drawing wears it, and the others keep away from it too. `first`: the row the hash counts from (map-shift.ts `firstRow`). */
export function pickDrawings(places: readonly Place[], first = 0): string[] {
  const picked = places.map((p) => (p.drawings.length === 1 ? p.drawings[0]! : ''));
  const order = places.map((_, i) => i).filter((i) => !picked[i]).sort((i, j) => places[i]!.y - places[j]!.y || places[i]!.x - places[j]!.x);
  for (const i of order) {
    const { x, y, drawings } = places[i]!;
    const cost = drawings.map((ref) => places.reduce((sum, q, j) => {
      const d2 = (q.x - x) ** 2 + (q.y - y) ** 2;
      return picked[j] !== ref || d2 > TWIN_TILES2 ? sum : sum + (d2 <= CLOSE_TILES2 ? CLOSE_COST : 1);
    }, 0));
    const n = drawings.length;
    const asked = (hash(x, y - first) >>> 8) % n;
    let best = asked;
    for (let k = 1; k < n; k++) {
      const c = (asked + k) % n;
      if (cost[c]! < cost[best]!) best = c;
    }
    picked[i] = drawings[best]!;
  }
  return picked;
}

interface Drawn {
  /** the drawing at each place of a family that has more than one, by instance id */
  worn: Map<string, string>;
  /** each further drawing to the first one of its node */
  family: Map<string, string>;
  /** the answers `familyOf` has given, by texture key: a frame asks for every thing on the screen */
  asked: Map<string, string>;
}

/** Worked out once per bundle, which never changes once it is made. */
const made = new WeakMap<Nodes, Drawn>();

function drawnOf(b: Nodes): Drawn {
  const had = made.get(b);
  if (had) return had;
  const out: Drawn = { worn: new Map(), family: new Map(), asked: new Map() };
  for (const r of Object.values(b.resources)) for (const ref of r.sprite_more ?? []) out.family.set(ref, r.sprite);
  // the pick below keeps standing drawings apart, so the gathered pictures join the names only after it
  // nodes that share a first drawing (three herbs, two berries) are one family: their places keep away from each other as well
  for (const first of new Set(out.family.values())) {
    const ids: string[] = [];
    const places: Place[] = [];
    for (const [id, i] of Object.entries(b.instances)) {
      const r = i.kind === 'resource' ? b.resources[i.source] : undefined;
      // the painting draws its own trees, so no kit drawing has to keep away from one
      if (r?.sprite !== first || r.painted) continue;
      ids.push(id);
      places.push({ x: i.x, y: i.y, drawings: drawingsOf(r) });
    }
    pickDrawings(places, b.map ? firstRow(b.map) : 0).forEach((ref, k) => out.worn.set(ids[k]!, ref));
  }
  for (const r of Object.values(b.resources)) for (const ref of emptiesOf(r)) if (ref !== r.sprite_empty) out.family.set(ref, r.sprite_empty!);
  made.set(b, out);
  return out;
}

/** The drawing the node at this place wears when it stands grown; undefined for a place that is no resource node. */
export function drawingAt(b: Nodes, id: string): string | undefined {
  const inst = b.instances[id];
  if (inst?.kind !== 'resource') return undefined;
  return drawnOf(b).worn.get(id) ?? b.resources[inst.source]?.sprite;
}

/** What a painted land puts before a ref when it makes a copy of the picture (painted-bark.ts, painted-cuts.ts, painted.ts `stoneSkin`). */
export const COPIED = '(?:seat[\\da-f]+:|stone:|bark\\d+:|cut\\d+:|lain:)*';
const COPY = new RegExp(`^${COPIED}`);

/**
 * The node family a drawing or a texture key belongs to: the key as it would read had the node worn its first drawing (`bark3:core/base-kit:props/oak_wide` is
 * `bark3:core/base-kit:props/tree_oak`). A key that is no further drawing of any node comes back as it is. Whatever knows a piece by its name asks here first.
 */
export function familyOf(b: Nodes | undefined, key: string): string {
  if (!b) return key;
  const { family, asked } = drawnOf(b);
  if (family.size === 0) return key;
  let first = asked.get(key);
  if (first === undefined) {
    const copy = COPY.exec(key)?.[0] ?? '';
    const of = family.get(key.slice(copy.length));
    first = of === undefined ? key : copy + of;
    asked.set(key, first);
  }
  return first;
}
