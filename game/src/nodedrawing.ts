/**
 * Which drawing a standing node wears, and which node family a drawing belongs to. A node names one drawing (`sprite`) and, if it has them, more of the same thing
 * (`sprite_more`): its family, and `sprite` is the family's name in every table that knows a piece by its picture (its recolour, its size row, its seat, its 3D model).
 *
 * The pick is a matter of the picture only: no rule of the kernel reads it. It is integer and holds no state. A place's drawing depends on the tiles where the node stands
 * and never on the order they are listed in, so it is the same in every session, on every client and in both doors.
 *
 * Place by place, north to south and west to east, each takes the drawing with the fewest copies already within `TWIN_TILES2` of it, a copy within `CLOSE_TILES2` counting as
 * `CLOSE_COST`; the tile's own hash says which drawing is asked first, so equals are not always settled for the same one. The plain hash alone left two to four times the twins
 * on the valley's oaks (DECISIONS 2026-12-22).
 */
import type { Bundle } from '@game/kernel';
import { hash } from './richground';

/** The square of the distance two equal drawings are kept apart, in whole tiles: 11.5, the screen's diagonal at the game's zoom (tools/src/twins.ts `TWIN_DIAGONAL`), is 132.25. */
export const TWIN_TILES2 = 132;
/** Two copies this close (6 tiles) read as one tree stamped twice: worse than any number of far ones. */
const CLOSE_TILES2 = 36;
const CLOSE_COST = 100;

type NodeArt = Pick<Bundle['resources'][string], 'sprite' | 'sprite_more'>;
type Nodes = Pick<Bundle, 'resources' | 'instances'>;

export interface Spot {
  x: number;
  y: number;
}

/** Every drawing of a standing node, its first one first. */
export const drawingsOf = (r: NodeArt): string[] => [r.sprite, ...(r.sprite_more ?? [])];

/** For each place, which of `n` drawings stands there (0 is the first), in the order the places came. */
export function pickDrawings(places: readonly Spot[], n: number): number[] {
  const picked = places.map(() => -1);
  const order = places.map((_, i) => i).sort((i, j) => places[i]!.y - places[j]!.y || places[i]!.x - places[j]!.x);
  for (const i of order) {
    const { x, y } = places[i]!;
    const cost = new Array<number>(n).fill(0);
    places.forEach((q, j) => {
      const d2 = (q.x - x) ** 2 + (q.y - y) ** 2;
      if (picked[j]! >= 0 && d2 <= TWIN_TILES2) cost[picked[j]!]! += d2 <= CLOSE_TILES2 ? CLOSE_COST : 1;
    });
    const first = (hash(x, y) >>> 8) % n;
    let best = first;
    for (let k = 1; k < n; k++) {
      const c = (first + k) % n;
      if (cost[c]! < cost[best]!) best = c;
    }
    picked[i] = best;
  }
  return picked;
}

interface Drawn {
  /** the drawing at each place of a node that has more than one, by instance id */
  worn: Map<string, string>;
  /** each further drawing to the first one of its node */
  family: Map<string, string>;
}

/** Worked out once per bundle, which never changes once it is made. */
const made = new WeakMap<Nodes, Drawn>();

function drawnOf(b: Nodes): Drawn {
  const had = made.get(b);
  if (had) return had;
  const out: Drawn = { worn: new Map(), family: new Map() };
  for (const [source, r] of Object.entries(b.resources)) {
    if (!r.sprite_more) continue;
    const all = drawingsOf(r);
    for (const ref of r.sprite_more) out.family.set(ref, r.sprite);
    const places = Object.entries(b.instances).filter(([, i]) => i.kind === 'resource' && i.source === source);
    pickDrawings(places.map(([, i]) => i), all.length).forEach((k, i) => out.worn.set(places[i]![0], all[k]!));
  }
  made.set(b, out);
  return out;
}

/** The drawing the node at this place wears when it stands grown; undefined for a place that is no resource node. */
export function drawingAt(b: Nodes, id: string): string | undefined {
  const inst = b.instances[id];
  if (inst?.kind !== 'resource') return undefined;
  return drawnOf(b).worn.get(id) ?? b.resources[inst.source]?.sprite;
}

/** What a painted land puts before a ref when it makes a copy of the picture (painted-bark.ts, painted.ts `stoneSkin`). */
const COPY = /^(?:stone:|bark\d+:)+/;

/**
 * The node family a drawing or a texture key belongs to: the key as it would read had the node worn its first drawing (`bark3:core/base-kit:props/oak_wide` is
 * `bark3:core/base-kit:props/tree_oak`). A key that is no further drawing of any node comes back as it is. Whatever knows a piece by its name asks here first.
 */
export function familyOf(b: Nodes | undefined, key: string): string {
  if (!b) return key;
  const { family } = drawnOf(b);
  if (family.size === 0) return key;
  const copy = COPY.exec(key)?.[0] ?? '';
  const first = family.get(key.slice(copy.length));
  return first === undefined ? key : copy + first;
}
